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
            'fish_evolution': SimpleNamespace(run=simulate_animation),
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

    def boot_overlay(self, level=1, play_level=1):
        self.peripheral = self.backend.FishPeripheral(
            KEY, self.prefix, automatic_advertising=False
        )
        self.level = level
        self.play_level = play_level
        time_patch = patch.object(self.live, 'time', SimpleNamespace(
            ticks_add=lambda now, delay: now + delay,
            ticks_diff=lambda now, before: now - before,
        ))
        time_patch.start()
        self.addCleanup(time_patch.stop)
        play_button = SimpleNamespace(value=lambda: self.play_level) if play_level is not None else None
        return self.live.BootOverlay(self.peripheral, SimpleNamespace(value=lambda: self.level), play_button)

    def test_power_on_configures_independent_pull_ups(self):
        pins = []

        class Pin:
            IN, PULL_UP = 0, 1

            def __init__(self, number, mode, pull):
                pins.append((number, mode, pull))

            def value(self):
                return 1

        with patch.dict(sys.modules, {'machine': SimpleNamespace(Pin=Pin)}), \
                patch.object(self.live, 'FishPeripheral', return_value=self.peripheral) as create:
            with self.assertRaises(KeyboardInterrupt):
                self.live.run(boot_button=True)
            create.assert_called_once_with(automatic_advertising=False)
        self.assertCountEqual(pins, [(0, Pin.IN, Pin.PULL_UP), (4, Pin.IN, Pin.PULL_UP)])
        self.assertIsInstance(self.animation_calls[0]['overlay'], self.live.BootOverlay)
        self.assertFalse(self.ble.enabled)

    def test_boot_only_setup_cannot_trigger_fish_interactions(self):
        overlay = self.boot_overlay(play_level=None)
        for now, level in ((0, 0), (50, 0), (300, 1), (350, 1)):
            self.level = level
            overlay.poll(now)
            self.assertFalse(overlay.tapped or overlay.skill or self.peripheral.advertising)
        self.release_boot(overlay, 400)
        self.assertTrue(self.peripheral.advertising)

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
        self.assertFalse(overlay.tapped)
        self.assertFalse(overlay.skill)
        return released + 50

    def test_play_button_is_one_shot_and_does_not_redraw_or_write_flash(self):
        self.peripheral.store.save(BODY)
        overlay = self.boot_overlay()
        saved = overlay.state
        with patch.object(self.peripheral.store, 'save') as save:
            start = 0
            for duration in (40, 50, 200, 700, 999, 1000, 2000, 5000, 6000):
                self.play_level = 0
                overlay.poll(start)
                overlay.poll(start + 30)
                if duration > 1000:
                    overlay.poll(start + 1000)
                self.assertFalse(overlay.tapped or overlay.skill)
                self.play_level = 1
                overlay.poll(start + duration)
                self.assertFalse(overlay.tapped or overlay.skill)
                self.assertFalse(overlay.poll(start + duration + 30))
                self.assertEqual(overlay.tapped, 50 <= duration < 1000)
                self.assertEqual(overlay.skill, duration >= 1000)
                self.assertFalse(overlay.poll(start + duration + 80))
                self.assertFalse(overlay.tapped or overlay.skill)
                self.assertIs(overlay.state, saved)
                self.assertIsNone(self.ble.advertising)
                start += duration + 100
            save.assert_not_called()

    def test_buttons_held_at_power_on_bounce_and_timer_wrap(self):
        overlay = self.boot_overlay(level=0, play_level=0)
        period = 1 << 20
        self.live.time.ticks_diff = lambda a, b: (a - b + period // 2) % period - period // 2
        for now, level in ((100, 1), (150, 1), (200, 0), (210, 1), (250, 1),
                           (period - 100, 0), (period - 50, 0), (0, 1), (10, 0), (20, 1)):
            self.level = self.play_level = level
            overlay.poll(now)
            self.assertFalse(overlay.tapped or overlay.skill)
        overlay.poll(50)
        self.assertTrue(overlay.tapped)
        self.assertFalse(overlay.skill)
        self.assertIsNone(overlay.state)
        self.assertIsNone(self.ble.advertising)

    def test_play_during_boot_hold_does_not_reset_discovery_timer(self):
        overlay = self.boot_overlay()
        self.level = 0
        overlay.poll(0)
        overlay.poll(50)
        self.play_level = 0
        overlay.poll(4000)
        overlay.poll(4050)
        self.level = self.play_level = 1
        overlay.poll(5000)
        self.assertFalse(overlay.tapped or overlay.skill or self.peripheral.advertising)
        self.assertTrue(overlay.poll(5050))
        self.assertTrue(overlay.skill)
        self.assertFalse(overlay.tapped)
        self.assertTrue(self.peripheral.advertising)
        self.assertEqual(overlay.search_until, 5050 + self.live.DISCOVERY_MS)
        overlay.poll(5100)
        self.assertFalse(overlay.tapped or overlay.skill)

    def test_taps_preserve_discovery_deadline_and_allow_simultaneous_sync(self):
        overlay = self.boot_overlay()
        opened = self.release_boot(overlay, 50)
        deadline = opened + self.live.DISCOVERY_MS
        for connected in (False, True):
            if connected:
                self.connect()
            self.play_level = 0
            overlay.poll(opened + 100)
            overlay.poll(opened + 150)
            self.play_level = 1
            overlay.poll(opened + 200)
            if connected:
                self.submit()
            self.assertEqual(overlay.poll(opened + 250), connected)
            self.assertTrue(overlay.tapped)
            self.assertEqual(self.peripheral.advertising, not connected)
            self.assertEqual(overlay.search_until, deadline)
            opened += 300
        self.assertEqual(overlay.state['xp'], 4)
        self.assertEqual(self.ble.notifications[-1][2][0], 0)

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
        self.assertFalse(overlay.tapped or overlay.skill)
        self.assertIsNone(self.ble.advertising)

        self.level = 0
        overlay.poll(300)
        overlay.poll(350)
        self.level = 1
        overlay.poll(2300)
        overlay.poll(2350)
        self.assertFalse(overlay.tapped or overlay.skill)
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
