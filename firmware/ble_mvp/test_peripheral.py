"""Host-only Bluetooth and screen mocks for manual and power-on BLE modes."""

import importlib
from pathlib import Path
import sys
from tempfile import TemporaryDirectory
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fish_sync_core import write_tag


KEY = bytes(range(32))
PROFILE = bytes(range(8))
BODY = bytes((1, 3, 0, 1)) + (7).to_bytes(4, 'little') + (4).to_bytes(4, 'little') + PROFILE


class FakeBLE:
    def __init__(self):
        self.advertising = None
        self.enabled = False
        self.values = {}
        self.notifications = []
        self.disconnections = []

    def active(self, enabled):
        self.enabled = enabled

    def config(self, **_options):
        pass

    def gap_advertise(self, interval, adv_data=None):
        self.advertising = None if interval is None else adv_data

    def gap_disconnect(self, conn):
        self.disconnections.append(conn)

    def gatts_register_services(self, _services):
        return ((10, 11, 12, 13),)

    def gatts_set_buffer(self, _handle, _size):
        pass

    def gatts_read(self, handle):
        return self.values[handle]

    def gatts_write(self, handle, value):
        self.values[handle] = value

    def gatts_notify(self, conn, handle, value):
        self.notifications.append((conn, handle, value))

    def irq(self, handler):
        self.handle_irq = handler

    def central_write(self, conn, handle, value):
        self.gatts_write(handle, value)
        self.handle_irq(3, (conn, handle))


class BoundedFrameBuffer:
    def __init__(self, _data, width, height, _format):
        self.width = width
        self.height = height

    def check(self, x, y):
        assert 0 <= x < self.width and 0 <= y < self.height, (x, y)

    def fill(self, _color):
        pass

    def fill_rect(self, x, y, w, h, _color):
        self.check(x, y)
        self.check(x+w-1, y+h-1)

    def pixel(self, x, y, _color=None):
        self.check(x, y)
        return 1

    def text(self, value, x, y, _color):
        self.check(x, y)
        self.check(x + len(value)*8 - 1, y + 7)


class PeripheralTests(unittest.TestCase):
    def setUp(self):
        self.temp = TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.prefix = str(Path(self.temp.name) / 'state')
        self.ble = FakeBLE()
        self.animation_calls = []

        def simulate_animation(**kwargs):
            self.animation_calls.append(kwargs)
            raise KeyboardInterrupt

        modules = {
            'bluetooth': SimpleNamespace(BLE=lambda: self.ble, UUID=lambda _: bytes(16),
                                         FLAG_READ=2, FLAG_WRITE=8, FLAG_NOTIFY=16),
            'display_test': SimpleNamespace(WIDTH=240, framebuffer_color=lambda value: value),
            'fish_animation_test': SimpleNamespace(run=simulate_animation),
            'framebuf': SimpleNamespace(FrameBuffer=BoundedFrameBuffer, RGB565=1, MONO_HLSB=2),
        }
        import_patch = patch.dict(sys.modules, modules)
        import_patch.start()
        self.addCleanup(import_patch.stop)
        self.backend = importlib.import_module('fish_ble')
        self.live = importlib.import_module('fish_live')
        self.peripheral = self.backend.FishPeripheral(KEY, self.prefix)

    def connect(self, conn=1):
        if self.peripheral.conn is None:
            self.ble.advertising = None
        self.ble.handle_irq(1, (conn,))

    def submit(self, conn=1):
        p = self.peripheral
        tag = write_tag(KEY, p.nonce, BODY)
        self.ble.central_write(conn, p.body_h, BODY)
        self.ble.central_write(conn, p.auth_h, tag)

    def test_irq_defers_save_and_hud_updates_only_on_new_snapshot(self):
        p = self.peripheral
        overlay = self.live.SnapshotOverlay(p)
        rows = []

        def show_rows(top, height, pixels):
            self.assertEqual(len(pixels), 240 * height * 2)
            rows.append((top, height))

        panel = SimpleNamespace(show_rows=show_rows)
        overlay.draw(panel)
        self.assertEqual(rows, [(14, 72)])
        self.connect()
        self.submit()
        self.assertFalse(Path(p.store.paths[0]).exists())
        self.assertTrue(overlay.poll(0))
        overlay.draw(panel)
        self.assertEqual(rows, [(14, 72), (14, 72), (208, 72)])
        self.assertEqual(overlay.state['xp'], 4)
        self.assertEqual(self.ble.notifications[-1][2][0], 0)
        self.submit()
        self.assertFalse(overlay.poll(50))
        self.assertEqual(self.ble.notifications[-1][2][0], 1)

    def test_other_connection_is_rejected_and_disconnect_restarts_advertising(self):
        p = self.peripheral
        self.connect()
        p.poll()
        previous_nonce = p.nonce
        self.connect(2)
        self.submit(2)
        p.poll()
        self.assertEqual(self.ble.disconnections, [2])
        self.assertIsNone(p.state())
        self.ble.handle_irq(2, (1,))
        p.poll()
        self.assertIsNone(p.conn)
        self.assertNotEqual(p.nonce, previous_nonce)
        self.assertTrue(self.ble.advertising)
        self.connect(3)
        self.submit(3)
        p.poll()
        self.assertEqual(p.state()['rev'], 7)

    def test_irq_queue_overflow_stops_ble_without_saving(self):
        p = self.peripheral
        for _ in range(17):
            self.connect()
        with self.assertRaisesRegex(OSError, 'queue overflow'):
            p.poll()
        self.assertTrue(p.closed)
        self.assertFalse(self.ble.enabled)
        self.assertIsNone(self.ble.advertising)
        self.assertIsNone(p.state())

    def test_all_hud_labels_fit_and_manual_mode_closes_on_interrupt(self):
        p = self.peripheral
        self.connect()
        self.submit()
        p.poll()
        overlay = self.live.SnapshotOverlay(p)
        panel = SimpleNamespace(show_rows=lambda *_args: None)
        for realm in range(len(self.live.REALMS)):
            for phase in range(len(self.live.PHASES)):
                for practice in range(len(self.live.PRACTICES)):
                    overlay.state.update(realm=realm, phase=phase, practice=practice,
                                         tier=3, xp=4294967295)
                    overlay.draw(panel)
        with patch.object(self.live, 'FishPeripheral', return_value=p):
            with self.assertRaises(KeyboardInterrupt):
                self.live.run(benchmark_ms=300000)
        self.assertEqual(self.animation_calls[0]['benchmark_ms'], 300000)
        self.assertIsInstance(self.animation_calls[0]['overlay'], self.live.SnapshotOverlay)
        self.assertFalse(self.ble.enabled)

    def boot_overlay(self):
        self.peripheral = self.backend.FishPeripheral(
            KEY, self.prefix, automatic_advertising=False
        )
        self.level = 1
        time_patch = patch.object(self.live, 'time', SimpleNamespace(
            ticks_add=lambda now, delay: now + delay,
            ticks_diff=lambda now, before: now - before,
        ))
        time_patch.start()
        self.addCleanup(time_patch.stop)
        return self.live.BootOverlay(self.peripheral, SimpleNamespace(value=lambda: self.level))

    def release_boot(self, overlay, start):
        self.level = 0
        overlay.poll(start)
        overlay.poll(start + 50)
        released = start + self.live.BOOT_HOLD_MS
        overlay.poll(released - 1)
        self.assertFalse(self.peripheral.advertising)
        self.level = 1
        overlay.poll(released)
        self.assertFalse(self.peripheral.advertising)
        overlay.poll(released + 50)
        return released + 50

    def test_boot_reads_saved_xp_and_only_a_long_press_opens_discovery(self):
        self.peripheral.store.save(BODY)
        overlay = self.boot_overlay()
        panel = SimpleNamespace(show_rows=lambda *_args: None)

        overlay.draw(panel)
        self.assertEqual(overlay.state['xp'], 4)
        self.assertIsNone(self.ble.advertising)
        self.level = 0
        overlay.poll(50)
        overlay.poll(100)
        self.level = 1
        overlay.poll(200)
        overlay.poll(250)
        self.assertIsNone(self.ble.advertising)

        self.level = 0
        overlay.poll(300)
        overlay.poll(350)
        self.level = 1
        overlay.poll(2300)
        overlay.poll(2350)
        self.assertIsNone(self.ble.advertising)

        opened = self.release_boot(overlay, 2400)
        self.assertTrue(self.ble.advertising)
        self.assertEqual(overlay.hint, 'LEVI DISCOVERABLE')
        overlay.draw(panel)

        expires = opened + self.live.DISCOVERY_MS
        overlay.poll(expires - 1)
        self.assertTrue(self.ble.advertising)
        overlay.poll(expires)
        self.assertIsNone(self.ble.advertising)
        self.assertEqual(overlay.hint, 'HOLD BOOT 5S')

    def test_disconnect_returns_to_hidden_mode_until_another_button_press(self):
        overlay = self.boot_overlay()
        opened = self.release_boot(overlay, 50)
        self.connect()
        overlay.poll(opened + 50)
        self.assertFalse(self.peripheral.advertising)
        self.assertEqual(overlay.hint, 'WECHAT CONNECTED')
        self.submit()
        overlay.poll(opened + 100)
        self.assertEqual(overlay.state['xp'], 4)

        self.ble.handle_irq(2, (1,))
        overlay.poll(opened + 150)
        self.assertIsNone(self.ble.advertising)
        self.assertEqual(overlay.hint, 'HOLD BOOT 5S')
        self.release_boot(overlay, opened + 200)
        self.assertTrue(self.ble.advertising)
