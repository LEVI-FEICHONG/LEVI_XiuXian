"""Independent optional ST7789V2 display demo, using measured wiring.

Does not replace the existing display_test.py, main.py or cultivation.txt.
Verify the original driver's MADCTL, inversion and offsets before running.
"""
from machine import Pin, SPI
import framebuf
import math
import time

WIDTH = 240
HEIGHT = 320
X_OFFSET = 0
Y_OFFSET = 0
MADCTL = 0x00
INVERT = True
REALMS = ('MORTAL', 'SPIRIT', 'MYSTIC', 'CORE', 'GOLD', 'JIAO', 'SKY', 'DRAGON')
PHASES = ('CULTIVATING', 'CHALLENGE', 'READY', 'ASCENDED')
COLORS = (0xFA20, 0x36BF, 0xA3DF, 0x2F8A, 0xFE40)

def swap(color):
    return ((color & 255) << 8) | (color >> 8)

class Display:
    def __init__(self):
        self.cs = Pin(10, Pin.OUT, value=1)
        self.dc = Pin(9, Pin.OUT, value=0)
        self.rst = Pin(14, Pin.OUT, value=1)
        self.spi = SPI(2, baudrate=10000000, polarity=0, phase=0, sck=Pin(12), mosi=Pin(11))
        self.rst.value(0)
        time.sleep_ms(50)
        self.rst.value(1)
        time.sleep_ms(150)
        self.cmd(0x01)
        time.sleep_ms(150)
        self.cmd(0x11)
        time.sleep_ms(120)
        self.cmd(0x3A, b'\x55')
        self.cmd(0x36, bytes((MADCTL,)))
        self.cmd(0x21 if INVERT else 0x20)
        self.cmd(0x13)
        self.cmd(0x29)
        time.sleep_ms(120)
        black = bytearray(WIDTH * 16 * 2)
        for y in range(0, HEIGHT, 16):
            self.region(0, y, WIDTH, 16, black)
        self.fish = bytearray(WIDTH * 64 * 2)
        self.frame = framebuf.FrameBuffer(self.fish, WIDTH, 64, framebuf.RGB565)
        self.top = bytearray(WIDTH * 48 * 2)
        self.header = framebuf.FrameBuffer(self.top, WIDTH, 48, framebuf.RGB565)
        self.last = None
        self.x = 50
        self.direction = 1
        self.tick = 0

    def cmd(self, c, data=None):
        self.cs.value(0)
        self.dc.value(0)
        self.spi.write(bytes((c,)))
        if data is not None:
            self.dc.value(1)
            self.spi.write(data)
        self.cs.value(1)

    def region(self, x, y, w, h, buf):
        x0, x1 = x + X_OFFSET, x + w - 1 + X_OFFSET
        y0, y1 = y + Y_OFFSET, y + h - 1 + Y_OFFSET
        self.cmd(0x2A, bytes((x0 >> 8, x0 & 255, x1 >> 8, x1 & 255)))
        self.cmd(0x2B, bytes((y0 >> 8, y0 & 255, y1 >> 8, y1 & 255)))
        self.cs.value(0)
        self.dc.value(0)
        self.spi.write(b'\x2c')
        self.dc.value(1)
        self.spi.write(buf)
        self.cs.value(1)

    def status(self, state):
        stamp = None if state is None else state['rev']
        if self.last == (stamp,):
            return
        self.last = (stamp,)
        f = self.header
        f.fill(0)
        if state is None:
            f.text('LEVI / WAIT FOR SYNC', 8, 8, 65535)
        else:
            f.text(REALMS[state['realm']] + '  XP ' + str(state['xp']), 8, 8, 65535)
            f.text(PHASES[state['phase']], 8, 24, swap(0x7FFF))
            f.text('REV ' + str(stamp), 8, 36, 65535)
        self.region(0, 0, WIDTH, 48, self.top)

    def draw(self, state):
        self.status(state)
        self.x += self.direction * 2
        if self.x >= 190:
            self.direction = -1
        elif self.x <= 50:
            self.direction = 1
        self.tick = (self.tick + 1) % 32
        f = self.frame
        f.fill(0)
        realm = 0 if state is None else state['realm']
        practice = 1 if state is None else state['practice']
        tier = 0 if state is None else state['tier']
        c = swap(COLORS[practice]) if realm else swap(0xA514)
        x, d, y = self.x, self.direction, 32
        radius = 25 + min(realm, 4) * 2
        for dy in range(-13, 14):
            half = int(radius * math.sqrt(max(0, 1 - (dy * dy) / 196)))
            f.hline(x - half, y + dy, half * 2 + 1, c)
        tail = x - d * (radius + 13)
        wag = self.tick if self.tick < 16 else 31 - self.tick
        for i in range(-11, 12):
            f.line(x - d * (radius - 5), y, tail, y + i + (wag - 8) // 3, c)
        f.fill_rect(x + d * (radius - 8), y - 5, 3, 3, 0)
        if realm >= 3:
            f.fill_rect(x - 2, y - 2, 5, 5, 65535)
        if realm >= 5:
            f.line(x + d * 12, y - 9, x + d * 8, y - 24, c)
            f.line(x + d * 20, y - 9, x + d * 24, y - 24, c)
        for i in range(tier):
            f.pixel(x - d * (radius + 16 + i * 3), y - i * 5, 65535)
        self.region(0, 128, WIDTH, 64, self.fish)
