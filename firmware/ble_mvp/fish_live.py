"""BLE display modes using the H02 driver and eight realm sprites."""

import framebuf
import time

from display_test import WIDTH, framebuffer_color
from fish_evolution import run as animate
from fish_ble import FishPeripheral
from fish_hud_glyphs import GLYPHS, GLYPH_SIZE


REALMS = ('凡鱼', '灵鱼', '玄鱼', '丹鱼', '金鳞', '灵蛟', '天蛟', '真龙')
PHASES = ('修炼中', '瓶颈期', '可突破', '圆满')
PRACTICES = ('炼体诀', '悟道诀', '历世诀', '归元诀', '结缘诀')
PRACTICE_COLORS = tuple(framebuffer_color(c) for c in
                        (0xFA28, 0x3DFF, 0xABDF, 0x3671, 0xFDE8))
LABEL = framebuffer_color(0x7DF7)
WHITE = framebuffer_color(0xFFFF)
DIM = framebuffer_color(0x29C8)
HUD_HEIGHT = 72
DISCOVERY_MS = 60_000
BUTTON_DEBOUNCE_MS = 30
PLAY_GPIO = 4  # 独立常开按键接 GND，设为 None 可禁用。
PLAY_TAP_MIN_MS = 50
PLAY_HOLD_MS = 1000
BOOT_HOLD_MS = 5000
BLE_HINT_TOP = 294
BLE_HINT_HEIGHT = 16


class SnapshotOverlay:
    def __init__(self, peripheral):
        self.peripheral = peripheral
        self.snapshot = peripheral.store.current
        self.state = peripheral.state()
        self.pixels = bytearray(WIDTH * HUD_HEIGHT * 2)
        self.buffer = framebuf.FrameBuffer(self.pixels, WIDTH, HUD_HEIGHT, framebuf.RGB565)
        self.digits = framebuf.FrameBuffer(bytearray(80), 80, 8, framebuf.MONO_HLSB)

    def poll(self, _now):
        self.peripheral.poll()
        snapshot = self.peripheral.store.current
        if snapshot is self.snapshot:
            return False
        self.snapshot = snapshot
        self.state = self.peripheral.state()
        return True

    def draw_label(self, text, top, color):
        left = (WIDTH - len(text) * GLYPH_SIZE) // 2
        for char in text:
            for y, row in enumerate(GLYPHS[char]):
                for x in range(GLYPH_SIZE):
                    if row & (1 << (GLYPH_SIZE - x - 1)):
                        self.buffer.pixel(left + x, top + y, color)
            left += GLYPH_SIZE

    def draw_xp(self, xp):
        text = str(xp)
        width = len(text) * 8
        left = (WIDTH - width * 2) // 2
        self.digits.fill(0)
        self.digits.text(text, 0, 0, 1)
        for y in range(8):
            for x in range(width):
                if self.digits.pixel(x, y):
                    self.buffer.fill_rect(left + x * 2, 44 + y * 2, 2, 2, WHITE)

    def draw(self, panel):
        state = self.state
        self.buffer.fill(0)
        if state is None:
            self.draw_label('等待微信同步', 22, LABEL)
            panel.show_rows(14, HUD_HEIGHT, self.pixels)
            return

        self.draw_label('修为', 8, LABEL)
        self.draw_xp(state['xp'])
        panel.show_rows(14, HUD_HEIGHT, self.pixels)

        self.buffer.fill(0)
        accent = PRACTICE_COLORS[state['practice']]
        self.draw_label(REALMS[state['realm']], 0, accent)
        self.draw_label(PHASES[state['phase']], 24, LABEL)
        self.draw_label(PRACTICES[state['practice']], 48, accent)
        for level in range(3):
            color = accent if level < state['tier'] else DIM
            self.buffer.fill_rect(166 + level * 10, 58, 6, 4, color)
        panel.show_rows(208, HUD_HEIGHT, self.pixels)


class Button:
    """Debounce an active-low key and report its duration once on release."""

    def __init__(self, button):
        self.button = button
        self.raw_button = self.stable_button = button.value()
        self.changed_at = 0
        self.pressed_at = None

    def released_ms(self, now):
        level = self.button.value()
        if level != self.raw_button:
            self.raw_button = level
            self.changed_at = now
            return 0
        if level == self.stable_button or time.ticks_diff(now, self.changed_at) < BUTTON_DEBOUNCE_MS:
            return 0
        self.stable_button = level
        if not level:
            self.pressed_at = self.changed_at
            return 0

        pressed_at, self.pressed_at = self.pressed_at, None
        if pressed_at is None:  # 上电时已经按住，忽略首次松手。
            return 0
        return time.ticks_diff(self.changed_at, pressed_at)


class BootOverlay(SnapshotOverlay):
    def __init__(self, peripheral, button, play_button=None):
        super().__init__(peripheral)
        self.button = Button(button)
        self.play_button = Button(play_button) if play_button is not None else None
        self.tapped = self.skill = False
        self.search_until = None
        self.hint = 'HOLD BOOT 5S'
        self.drawn_snapshot = None
        self.drew_snapshot = False
        self.hint_pixels = bytearray(WIDTH * BLE_HINT_HEIGHT * 2)
        self.hint_buffer = framebuf.FrameBuffer(
            self.hint_pixels, WIDTH, BLE_HINT_HEIGHT, framebuf.RGB565
        )

    def poll_button(self, now):
        # 两个按键独立计时，喂食和灵波互斥，都只通知动画一帧。
        duration = self.play_button.released_ms(now) if self.play_button else 0
        self.tapped = PLAY_TAP_MIN_MS <= duration < PLAY_HOLD_MS
        self.skill = duration >= PLAY_HOLD_MS
        if self.button.released_ms(now) >= BOOT_HOLD_MS and self.peripheral.conn is None:
            self.peripheral.advertise()
            self.search_until = time.ticks_add(now, DISCOVERY_MS)

    def poll(self, now):
        changed = super().poll(now)
        self.poll_button(now)
        if (self.peripheral.advertising and self.search_until is not None
                and time.ticks_diff(now, self.search_until) >= 0):
            self.peripheral.stop_advertising()

        if self.peripheral.conn is not None:
            hint = 'WECHAT CONNECTED'
        elif self.peripheral.advertising:
            hint = 'LEVI DISCOVERABLE'
        else:
            hint = 'HOLD BOOT 5S'
        if hint == self.hint:
            return changed
        self.hint = hint
        return True

    def draw(self, panel):
        if not self.drew_snapshot or self.snapshot is not self.drawn_snapshot:
            super().draw(panel)
            self.drawn_snapshot = self.snapshot
            self.drew_snapshot = True

        self.hint_buffer.fill(0)
        left = (WIDTH - len(self.hint) * 8) // 2
        self.hint_buffer.text(self.hint, left, 4, LABEL)
        panel.show_rows(BLE_HINT_TOP, BLE_HINT_HEIGHT, self.hint_pixels)


def run(benchmark_ms=0, boot_button=False):
    """Render local progress and optionally wait for BOOT before advertising."""
    peripheral = FishPeripheral(automatic_advertising=not boot_button)
    try:
        if boot_button:
            from machine import Pin
            play_button = Pin(PLAY_GPIO, Pin.IN, Pin.PULL_UP) if PLAY_GPIO is not None else None
            overlay = BootOverlay(peripheral, Pin(0, Pin.IN, Pin.PULL_UP), play_button)
            if overlay.state is not None:
                print('CYBER FISH: saved BLE xp=%d realm=%d' %
                      (overlay.state['xp'], overlay.state['realm']))
        else:
            overlay = SnapshotOverlay(peripheral)
        animate(benchmark_ms=benchmark_ms, overlay=overlay)
    finally:
        peripheral.close()
