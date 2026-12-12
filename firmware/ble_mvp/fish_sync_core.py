"""BLE wire protocol and independent two-slot snapshot store; no GPIO dependency."""
try:
    import hashlib
except ImportError:
    import uhashlib as hashlib
try:
    import struct
except ImportError:
    import ustruct as struct
import os

THRESHOLDS = (0, 8, 30, 75, 150, 260, 400, 600)


def digest(data):
    return hashlib.sha256(data).digest()


def hmac256(key, data):
    if len(key) > 64:
        key = digest(key)
    key = key + bytes(64 - len(key))
    inner = bytes(bytearray(x ^ 0x36 for x in key))
    outer = bytes(bytearray(x ^ 0x5c for x in key))
    return digest(outer + digest(inner + data))


def equal(a, b):
    if len(a) != len(b):
        return False
    diff = 0
    for i in range(len(a)):
        diff |= a[i] ^ b[i]
    return diff == 0


def unpack(body):
    if len(body) != 20 or body[0] != 1 or body[1] != 3 or body[2] & 224 or body[3] & 224:
        raise ValueError('format')
    realm, phase = body[2] & 7, (body[2] >> 3) & 3
    practice, tier = body[3] & 7, (body[3] >> 3) & 3
    rev, xp = struct.unpack('<II', body[4:12])
    profile = body[12:20]
    if practice > 4 or profile == bytes(8) or xp < THRESHOLDS[realm]:
        raise ValueError('state')
    if realm == 7:
        if phase != 3:
            raise ValueError('max phase')
    elif (xp < THRESHOLDS[realm + 1] and phase != 0) or (xp >= THRESHOLDS[realm + 1] and phase not in (1, 2)):
        raise ValueError('phase')
    return {'realm': realm, 'phase': phase, 'practice': practice, 'tier': tier, 'rev': rev, 'xp': xp, 'profile': profile}


def status_for(old, body):
    try:
        new = unpack(body)
    except ValueError:
        return 4
    if old is None:
        return 0
    prior = unpack(old)
    if new['profile'] != prior['profile']:
        return 3
    if new['rev'] < prior['rev']:
        return 2
    if new['rev'] == prior['rev']:
        return 1 if old == body else 3
    if new['xp'] < prior['xp'] or new['realm'] < prior['realm']:
        return 4
    return 0


def write_tag(key, nonce, body):
    return hmac256(key, b'CF1-WRITE' + nonce + body)[:16]


def ack(key, nonce, body, status):
    code = bytes((status,))
    return code + hmac256(key, b'CF1-ACK' + nonce + body + code)[:16]


class SnapshotStore:
    def __init__(self, key, prefix='/ble_fish'):
        if len(key) != 32:
            raise ValueError('invalid device key')
        self.key = key
        self.paths = (prefix + '.a', prefix + '.b')
        self.current = None
        self.slot = None
        self.broken = False
        self.load()

    def encode(self, body):
        return body + hmac256(self.key, b'CF1-SAVE' + body)[:16]

    def read_slot(self, index):
        try:
            with open(self.paths[index], 'rb') as f:
                record = f.read(37)
        except OSError as e:
            if e.args and e.args[0] == 2:
                return False, None
            return True, None
        if len(record) != 36 or not equal(record, self.encode(record[:20])):
            return True, None
        try:
            unpack(record[:20])
        except ValueError:
            return True, None
        return True, record[:20]

    def load(self):
        a, b = self.read_slot(0), self.read_slot(1)
        good = [(i, r[1]) for i, r in enumerate((a, b)) if r[1] is not None]
        if not good:
            if a[0] or b[0]:
                raise OSError('both snapshot slots invalid; preserve files')
            self.current, self.slot = None, None
            return
        good.sort(key=lambda pair: unpack(pair[1])['rev'])
        if len(good) == 2 and status_for(good[0][1], good[1][1]) not in (0, 1):
            raise OSError('snapshot slots conflict; preserve files')
        self.slot, self.current = good[-1]

    def save(self, body):
        if self.broken:
            raise OSError('snapshot recovery required')
        if status_for(self.current, body) != 0:
            raise ValueError('invalid transition')
        target = 0 if self.slot is None else 1 - self.slot
        try:
            with open(self.paths[target], 'wb') as f:
                f.write(self.encode(body))
                f.flush()
            if hasattr(os, 'sync'):
                os.sync()
            if self.read_slot(target)[1] != body:
                raise OSError('snapshot readback failed')
        except (OSError, ValueError):
            try:
                self.load()
            except OSError:
                self.broken = True
            raise
        self.slot, self.current = target, body

    def receive(self, nonce, body, mac):
        if len(nonce) != 16 or len(body) != 20:
            raise ValueError('packet length')
        if not equal(mac, write_tag(self.key, nonce, body)):
            return ack(self.key, nonce, body, 6)
        status = 5 if self.broken else status_for(self.current, body)
        if status == 0:
            try:
                self.save(body)
            except (OSError, ValueError):
                status = 5
        return ack(self.key, nonce, body, status)
