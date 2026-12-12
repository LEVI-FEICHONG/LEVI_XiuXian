"""Manual BLE mode with the V0.1 display driver and animation."""

import framebuf

from display_test import WIDTH, framebuffer_color
from fish_animation_test import run as animate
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


def run(benchmark_ms=0):
    """Start from the serial REPL after provisioning and return on Ctrl+C."""
    peripheral = FishPeripheral()
    try:
        animate(benchmark_ms=benchmark_ms, overlay=SnapshotOverlay(peripheral))
    finally:
        peripheral.close()
