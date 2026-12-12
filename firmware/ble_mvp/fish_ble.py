"""MicroPython 1.19.1 BLE peripheral. Call poll() from the animation loop."""
import bluetooth
import os
from fish_sync_core import SnapshotStore, unpack

SERVICE = 'F17A0001-AB12-4E80-91C3-37DCE5291001'
NONCE = 'F17A0002-AB12-4E80-91C3-37DCE5291001'
BODY = 'F17A0003-AB12-4E80-91C3-37DCE5291001'
AUTH = 'F17A0004-AB12-4E80-91C3-37DCE5291001'
ACK = 'F17A0005-AB12-4E80-91C3-37DCE5291001'
KEY_FILE = '/ble_key.bin'

def exists(path):
    try:
        os.stat(path)
        return True
    except OSError as e:
        if e.args and e.args[0] == 2:
            return False
        raise

def provision():
    """Physical serial-console only; never overwrite an existing key or snapshot."""
    if exists(KEY_FILE) or exists('/ble_fish.a') or exists('/ble_fish.b'):
        raise OSError('key or snapshot already exists; do not overwrite')
    key = os.urandom(32)
    with open(KEY_FILE, 'wb') as f:
        f.write(key)
        f.flush()
    if hasattr(os, 'sync'):
        os.sync()
    with open(KEY_FILE, 'rb') as f:
        if f.read() != key:
            raise OSError('key readback failed')
    print('Private device key (keep locally):')
    print(''.join('%02x' % b for b in key))

def read_key():
    with open(KEY_FILE, 'rb') as f:
        key = f.read(33)
    if len(key) != 32:
        raise ValueError('device key invalid')
    return key

def ad_field(kind, data):
    return bytes((len(data) + 1, kind)) + data

class FishPeripheral:
    def __init__(self, key=None, prefix='/ble_fish', automatic_advertising=True):
        self.store = SnapshotStore(key if key is not None else read_key(), prefix)
        self.queue = []
        self.overflow = False
        self.conn = None
        self.body = None
        self.closed = False
        self.automatic_advertising = automatic_advertising
        self.advertising = False
        self.ble = bluetooth.BLE()
        self.ble.active(True)
        self.ble.config(gap_name='LEVI', rxbuf=512)
        self.ble.gap_advertise(None)
        service = (bluetooth.UUID(SERVICE), (
            (bluetooth.UUID(NONCE), bluetooth.FLAG_READ),
            (bluetooth.UUID(BODY), bluetooth.FLAG_WRITE),
            (bluetooth.UUID(AUTH), bluetooth.FLAG_WRITE),
            (bluetooth.UUID(ACK), bluetooth.FLAG_NOTIFY),
        ))
        ((self.nonce_h, self.body_h, self.auth_h, self.ack_h),) = self.ble.gatts_register_services((service,))
        self.ble.gatts_set_buffer(self.body_h, 20)
        self.ble.gatts_set_buffer(self.auth_h, 16)
        self.rotate()
        self.ble.irq(self.irq)
        if self.automatic_advertising:
            self.advertise()

    def advertise(self):
        adv = ad_field(1, b'\x06') + ad_field(7, bytes(bluetooth.UUID(SERVICE))) + ad_field(9, b'LEVI')
        self.ble.gap_advertise(200000, adv_data=adv)
        self.advertising = True

    def stop_advertising(self):
        self.ble.gap_advertise(None)
        self.advertising = False

    def rotate(self):
        self.nonce = os.urandom(16)
        self.body = None
        self.ble.gatts_write(self.nonce_h, self.nonce)

    def irq(self, event, data):
        # IRQ handles only short immutable copies. Storage/HMAC happen in poll().
        if len(self.queue) >= 16:
            self.overflow = True
            return
        if event == 1 or event == 2:
            self.queue.append((event, data[0], None, None))
        elif event == 3:
            conn, handle = data
            if handle in (self.body_h, self.auth_h):
                value = bytes(self.ble.gatts_read(handle))
                self.queue.append((event, conn, handle, value))

    def poll(self):
        if self.closed:
            return
        if self.overflow:
            # Fail closed: restart the BLE service manually after an overflow.
            self.close()
            raise OSError('BLE queue overflow; restart demo')
        for _ in range(16):
            if not self.queue:
                break
            event, conn, handle, value = self.queue.pop(0)
            if event == 1:
                if self.conn is not None and self.conn != conn:
                    self.ble.gap_disconnect(conn)
                else:
                    self.conn = conn
                    self.advertising = False
            elif event == 2:
                if conn == self.conn:
                    self.conn = None
                    self.rotate()
                    if self.automatic_advertising:
                        self.advertise()
            elif conn == self.conn:
                if handle == self.body_h:
                    self.body = value if len(value) == 20 else None
                elif handle == self.auth_h:
                    body, nonce = self.body, self.nonce
                    # Every AUTH consumes this challenge, including a bad tag.
                    self.rotate()
                    if body is not None:
                        response = self.store.receive(nonce, body, value)
                        try:
                            self.ble.gatts_notify(conn, self.ack_h, response)
                        except OSError:
                            # A lost ACK is retried with a new challenge; save is idempotent.
                            pass

    def state(self):
        body = self.store.current
        return unpack(body) if body is not None else None

    def close(self):
        self.closed = True
        try:
            self.stop_advertising()
            if self.conn is not None:
                self.ble.gap_disconnect(self.conn)
        finally:
            self.ble.active(False)
