"""Host checks for the manual H02 screen diagnostic."""

from contextlib import ExitStack, redirect_stdout
import importlib
from io import StringIO
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import Mock, patch


class LCDCheckTests(unittest.TestCase):
    def setUp(self):
        self.frames = []
        self.pixels = bytearray()
        self.spi = Mock()
        panel = SimpleNamespace(show_rows=self.show_rows, spi=self.spi)
        self.driver = SimpleNamespace(WIDTH=240, HEIGHT=320, Display=Mock(return_value=panel))
        self.output = StringIO()
        stack = ExitStack()
        self.addCleanup(stack.close)
        stack.enter_context(patch.dict(sys.modules, {'display_test': self.driver}))
        stack.enter_context(patch('time.sleep_ms', create=True, side_effect=self.pause))
        stack.enter_context(redirect_stdout(self.output))
        self.check = importlib.import_module('lcd_check')

    def show_rows(self, top, rows, pixels):
        self.assertEqual(top * 480, len(self.pixels))
        self.assertEqual(len(pixels), rows * 480)
        self.assertLessEqual(len(pixels), 4096)
        self.assertLessEqual(top + rows, 320)
        self.pixels.extend(pixels)

    def pause(self, ms):
        self.assertGreater(ms, 0)
        self.frames.append(bytes(self.pixels))
        self.pixels.clear()
        if len(self.frames) == 2:
            raise KeyboardInterrupt

    def test_white_repeats_full_frames_until_interrupt(self):
        self.check.run()
        self.assertEqual(self.frames, [b'\xff\xff' * (240 * 320)] * 2)
        self.spi.deinit.assert_called_once()

    def test_color_bars_use_panel_byte_order(self):
        self.check.run('bars')
        row = (b'\xf8\x00' * 48 + b'\x07\xe0' * 48 + b'\x00\x1f' * 48
               + b'\xff\xff' * 48 + b'\x00\x00' * 48)
        self.assertEqual(self.frames, [row * 320] * 2)

    def test_unknown_pattern_does_not_initialize_the_screen(self):
        with self.assertRaises(ValueError):
            self.check.run('invalid')
        self.driver.Display.assert_not_called()

    def test_spi_error_releases_bus_without_announcing_a_sent_frame(self):
        def fail(*_args):
            raise OSError('SPI failed')

        self.driver.Display.return_value.show_rows = fail
        with self.assertRaisesRegex(OSError, 'SPI failed'):
            self.check.run()
        self.assertNotIn('sent', self.output.getvalue())
        self.spi.deinit.assert_called_once()
