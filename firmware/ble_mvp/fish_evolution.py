"""Eight realm sprites and the 240 x 64 animation loop for LEVI on MicroPython."""

import framebuf
import gc
from math import pi, sin
import time

from display_test import Display, WIDTH, HEIGHT, framebuffer_color


BAND_HEIGHT = 64
BAND_TOP = (HEIGHT - BAND_HEIGHT) // 2
FRAME_PERIOD_MS = 50
SPRITE_HEIGHT = 52
WIDTHS = (84, 108, 112, 116, 124, 144, 160, 184)
WAVE = tuple(round(100 * sin(i * pi / 32)) for i in range(64))


def rgb(value):
    return framebuffer_color(((value >> 8) & 0xf800) |
                             ((value >> 5) & 0x07e0) | ((value >> 3) & 31))


# 每套颜色按暗鳍、背部、主色、反光顺序排列。
PALETTES = tuple(tuple(rgb(c) for c in colors) for colors in (
    (0x701744, 0xc83253, 0xff6260, 0xffc489),
    (0x152e75, 0x1266bb, 0x24bcff, 0x90f6ff),
    (0x482274, 0x793cd1, 0xb687ff, 0xf7c7ff),
    (0x084655, 0x0b8e84, 0x2bd9af, 0xafffc4),
    (0x7b361c, 0xd16b23, 0xffb839, 0xffee9e),
))
INK = rgb(0x08132d)
PEARL = rgb(0xfff7dc)
GOLD = rgb(0xffcf68)
AMBER = rgb(0xe46624)
JADE = rgb(0x4bfadb)
WHITE = rgb(0xffffff)


class Sprite:
    """Paint both directions together and reuse narrow views for the tail wave."""

    def __init__(self, width):
        self.width = width
        # 多留一行，让最后一块切片仍有完整的 stride × height 缓冲区。
        self.data = [bytearray(width * (SPRITE_HEIGHT + 1) * 2) for _ in range(2)]
        self.right, self.left = [framebuf.FrameBuffer(p, width, SPRITE_HEIGHT, framebuf.RGB565)
                                 for p in self.data]

    def strips(self):
        return tuple(tuple(framebuf.FrameBuffer(memoryview(data)[x * 2:], 4, SPRITE_HEIGHT,
                                                 framebuf.RGB565, self.width)
                           for x in range(0, self.width, 4)) for data in self.data)

    def line(self, x, y, u, v, color):
        end = self.width - 1
        self.right.line(x, y, u, v, color)
        self.left.line(end - x, y, end - u, v, color)

    def path(self, color, *coords):
        x, y = coords[0], coords[1]
        for i in range(2, len(coords), 2):
            u, v = coords[i], coords[i + 1]
            self.line(x, y, u, v, color)
            x, y = u, v

    def ribbon(self, color, *sections):
        # 每个截面为横坐标、上缘、下缘，逐列插值形成弯曲的鱼鳍与龙身。
        x, top, bottom = sections[0]
        for u, upper, lower in sections[1:]:
            span = u - x
            for i in range(span):
                self.line(x + i, top + (upper - top) * i // span,
                          x + i, bottom + (lower - bottom) * i // span, color)
            x, top, bottom = u, upper, lower
        self.line(x, top, x, bottom, color)

    def disc(self, x, y, radius, color):
        for v in range(-radius, radius + 1):
            half = int((radius * radius - v * v) ** 0.5)
            self.line(x - half, y + v, x + half, y + v, color)


def _pearl(p, x, y):
    for r, color in ((6, AMBER), (5, GOLD), (3, PEARL)):
        p.disc(x, y, r, color)
    p.disc(x - 1, y - 2, 1, WHITE)
    p.line(x, y - 9, x, y - 6, PEARL)
    p.line(x, y + 6, x, y + 9, GOLD)
    p.line(x - 8, y, x - 6, y, PEARL)
    p.line(x + 6, y, x + 8, y, GOLD)


def _fish(p, realm, colors):
    dark, deep, vivid, light = colors
    x = p.width - 62
    # 尾鳍。凡鱼短叉尾，灵鱼双飘带，玄鱼燕尾，丹鱼圆尾，金鳞多层凤尾。
    if realm == 0:
        p.ribbon(deep, (2, 10, 10), (8, 14, 20), (14, 17, 27), (26, 24, 27))
        p.ribbon(vivid, (3, 43, 43), (9, 32, 40), (15, 25, 36), (26, 24, 28))
        p.path(light, 2, 10, 14, 17, 24, 25, 12, 36, 3, 43)
        p.path(PEARL, 9, 18, 16, 23, 21, 25)
    elif realm == 1:
        p.ribbon(deep, (2, 9, 9), (16, 5, 10), (27, 7, 18), (39, 17, 24), (50, 25, 28))
        p.ribbon(vivid, (4, 45, 45), (18, 37, 43), (31, 25, 37), (43, 23, 30), (50, 25, 28))
        p.path(light, 2, 9, 14, 5, 25, 6, 38, 16, 46, 24, 30, 32, 17, 42, 4, 45)
        p.path(JADE, 6, 15, 17, 14, 35, 21, 45, 25, 30, 26, 15, 33, 6, 32)
    elif realm == 2:
        p.ribbon(dark, (6, 4, 4), (24, 10, 16), (36, 18, 25), (53, 23, 27))
        p.ribbon(deep, (10, 48, 48), (27, 32, 43), (37, 24, 34), (53, 24, 26))
        p.ribbon(vivid, (18, 23, 23), (35, 20, 30), (51, 24, 26))
        p.path(light, 6, 4, 28, 12, 35, 20, 50, 24, 30, 36, 29, 40, 10, 48)
    elif realm == 3:
        p.ribbon(deep, (11, 23, 29), (16, 10, 42), (26, 5, 47), (40, 13, 38), (58, 23, 28))
        p.ribbon(vivid, (13, 26, 26), (25, 14, 37), (43, 21, 32), (56, 23, 27))
        for y in (10, 18, 26, 34, 42):
            p.line(22, y, 51, 26, light)
        p.path(GOLD, 25, 6, 17, 13, 12, 25, 16, 38, 26, 46)
    else:
        for y in (6, 20, 32, 45):
            edge = 2 if y in (6, 45) else 17
            p.ribbon(deep, (edge, y, y), (30, y - 4, y + 3),
                     (47, 10 + y // 2, 16 + y // 2), (66, 24, 27))
            p.path(GOLD, edge, y, 29, y - 4, 47, 10 + y // 2, 62, 25)
    fin = (9, 7, 1, 4, 2)[realm]
    p.ribbon(deep, (x + 3, 19, 19), (x + 18, fin, 23),
             (x + 30, 6 + fin // 2, 17), (x + 43, 15, 17))
    p.path(light, x + 3, 19, x + 18, fin, x + 30, 6 + fin // 2, x + 44, 16)
    if realm == 2:
        p.ribbon(vivid, (x - 7, 6, 6), (x + 7, 9, 15), (x + 23, 14, 18))
        p.path(light, x - 7, 6, x + 9, 9, x + 22, 16)
    p.ribbon(deep, (x + 5, 44, 44), (x + 13, 34, 43), (x + 26, 33, 36))
    p.ribbon(dark, (x - 7, 24, 27), (x + 8, 18, 34), (x + 24, 12, 40),
             (x + 38, 11, 39), (x + 51, 15, 35), (x + 59, 23, 29))
    body, shine = (GOLD, PEARL) if realm == 4 else (vivid, light)
    p.ribbon(body, (x - 5, 25, 26), (x + 10, 19, 31), (x + 24, 13, 36),
             (x + 38, 12, 36), (x + 50, 16, 32), (x + 58, 23, 27))
    p.ribbon(shine, (x + 5, 23, 23), (x + 24, 14, 18), (x + 40, 13, 18), (x + 53, 19, 20))
    p.path(PEARL, x + 13, 32, x + 27, 37, x + 41, 36, x + 56, 29)
    if realm == 0:
        p.disc(x + 21, 22, 6, PEARL)
        p.disc(x + 29, 18, 5, PEARL)
        p.disc(x + 33, 20, 3, AMBER)
        p.disc(x + 11, 27, 2, WHITE)
    if realm == 1:
        p.path(WHITE, x, 25, x + 12, 25, x + 22, 21, x + 37, 21)
        p.path(JADE, x + 41, 19, x + 35, 24, x + 17, 29, x + 10, 29)
    if realm == 2:
        for i in (0, 9):
            p.path(INK, x + i, 26, x + 11 + i, 25, x + 17 + i, 19, x + 22 + i, 24)
            p.path(WHITE, x + i, 25, x + 11 + i, 24, x + 17 + i, 18, x + 22 + i, 23)
            p.disc(x + 17 + i, 18, 2, WHITE)
    if realm == 3:
        p.disc(x + 23, 24, 10, dark)
        p.disc(x + 23, 24, 9, vivid)
        _pearl(p, x + 23, 24)
    if realm == 4:
        for i in range(0, 24, 6):
            for y in (19, 25, 31):
                u = x + 14 + i + (3 if y == 25 else 0)
                p.path(AMBER, u, y - 3, u - 3, y, u, y + 3)
                p.line(u - 2, y, u + 1, y + 2, PEARL)
    # 胸鳍、鳃、瞳孔高光。
    p.ribbon(deep, (x + 23, 45, 45), (x + 30, 32, 42), (x + 40, 27, 33))
    p.path(light, x + 23, 45, x + 30, 32, x + 40, 27, x + 29, 39)
    p.path(dark, x + 44, 21, x + 41, 26, x + 44, 31)
    p.disc(x + 50, 22, 5, PEARL)
    p.disc(x + 51, 22, 4, INK)
    p.disc(x + 52, 21, 1, WHITE)
    p.path(INK, x + 53, 27, x + 55, 28, x + 59, 26)


def _dragon(p, realm, colors):
    dark, deep, vivid, light = colors
    head = p.width - (46 if realm == 7 else 30)
    trim = GOLD if realm == 7 else light
    # 蛟龙躯干从尾部逐渐变粗，前颈向上弯曲。
    p.ribbon(deep, (2, 9, 9), (15, 13, 23), (28, 29, 32))
    p.ribbon(vivid, (5, 35, 35), (19, 24, 35), (32, 31, 34))
    p.path(trim, 2, 9, 14, 13, 29, 28, 20, 25, 8, 26)
    p.path(light, 5, 35, 17, 33, 25, 29)
    peak = 68 + (head - 114) // 2
    spine = ((21, 23, 27), (34, 34, 41), (44, 36, 45), (53, 31, 41),
             (peak - 6, 18, 29), (peak, 13, 25), (peak + 8, 13, 25),
             (head - 26, 25, 39), (head - 15, 28, 42), (head - 7, 23, 37),
             (head, 15, 31))
    if realm >= 6:
        for x, y, _ in spine[1:-1]:
            p.ribbon(deep, (x - 9, y - 7, y - 7), (x - 3, y - 6, y + 1), (x + 3, y, y + 4))
            p.line(x - 9, y - 7, x - 3, y - 6, trim)
    if realm == 7:
        for x, y in ((55, 35), (head - 10, 36)):
            p.ribbon(deep, (x - 7, y + 4, y + 6), (x - 3, y, y + 10),
                     (x, y - 1, y + 3))
            p.ribbon(vivid, (x - 7, y + 4, y + 6), (x - 1, y + 7, y + 11),
                     (x + 6, y + 8, y + 10))
            p.path(light, x, y - 1, x - 6, y + 4, x - 1, y + 8, x + 6, y + 8)
            for v in (6, 10, 14):
                p.path(GOLD, x + 4, y + 9, x + 8, y + v, x + 11, y + v - 1)
    p.ribbon(dark, *spine)
    p.ribbon(vivid, *((x, top + 1, bottom - 3) for x, top, bottom in spine))
    p.ribbon(trim, *((x, bottom - 3, bottom - 2) for x, _, bottom in spine))
    for i in range(1, len(spine)):
        x, y, _ = spine[i - 1]
        u, v, _ = spine[i]
        p.line(x, y + 1, u, v + 1, light)
        if realm >= 6:
            mid = (u + x) // 2
            p.path(WHITE, x, y + 4, mid, (y + v) // 2 + 3, mid - 1, (y + v) // 2 + 6, u, v + 4)
    x = head
    # 飘动云鬃与分叉角。
    for i in range(realm - 3):
        y = 4 + i * 7
        p.ribbon(deep, (x - 29, y, y), (x - 17, y + 2, y + 8),
                 (x - 7, y, y + 11), (x + 7, 18, 23))
        p.path(trim, x - 29, y, x - 17, y + 2, x - 7, y, x + 5, 18)
    for u in (x + 2, x + 11):
        p.path(GOLD, u, 16, u - 4, 7, u - 13, 2)
        p.path(PEARL, u + 1, 15, u - 3, 7, u - 11, 2)
        if realm >= 6:
            p.path(GOLD, u - 4, 7, u - 4, 3, u - 6, 1)
    p.ribbon(dark, (x - 7, 14, 28), (x + 8, 10, 30), (x + 15, 16, 29), (x + 23, 17, 25))
    p.ribbon(vivid, (x - 6, 15, 26), (x + 6, 11, 26), (x + 14, 17, 25), (x + 22, 17, 23))
    p.path(trim, x - 6, 16, x, 13, x + 4, 12, x + 9, 14)
    p.path(PEARL, x + 3, 28, x + 15, 28, x + 22, 25)
    p.path(INK, x + 9, 22, x + 13, 24, x + 22, 23)
    p.disc(x + 8, 18, 4, PEARL)
    p.disc(x + 9, 18, 3, INK)
    p.disc(x + 10, 17, 1, WHITE)
    p.path(dark, x - 3, 12, x + 3, 12, x + 10, 16, x + 15, 14)
    p.line(x + 18, 19, x + 20, 19, INK)
    p.path(trim, x + 17, 21, x + 25, 24, x + 27, 30, x + 20, 34,
           x + 7, 32, x + 4, 35, x + 9, 38)
    p.path(light, x + 6, 24, x + 1, 26, x - 4, 32, x - 11, 33)
    if realm >= 6:
        p.path(PEARL, x + 10, 27, x + 12, 32, x + 16, 36, x + 12, 41, x + 4, 41)
        p.path(trim, x + 6, 27, x + 10, 34, x + 11, 39, x + 2, 39)
    if realm == 7:
        _pearl(p, x + 36, 17)


def _spark(band, x, y, radius, color):
    if radius <= x < WIDTH - radius and radius <= y < BAND_HEIGHT - radius:
        band.hline(x - radius, y, 2 * radius + 1, color)
        band.line(x, y - radius, x, y + radius, color)
        band.pixel(x, y, WHITE)


def _feed(band, start, age, width, travel):
    # 第 12 帧接住饵珠。提前算好鱼嘴位置，转身时饵珠仍沿原来的轨迹下落。
    catch = start + 12 + WAVE[12] * 7 // 100
    cycle = catch % 200
    left = cycle >= 100
    x = 8 + travel * (200 - cycle if left else cycle) // 100
    inset = 3 if width <= WIDTHS[4] else 8 if width < WIDTHS[7] else 24
    u = x + (inset - 1 if left else width - inset)
    mouth = 6 + WAVE[catch & 63] * 2 // 100 + (26 if width <= WIDTHS[4] else 23)
    v = 4 + (mouth - 4) * age // 12
    band.fill_rect(u - 2, v - 2, 5, 5, AMBER)
    band.hline(u - 3, v, 7, AMBER)
    band.fill_rect(u - 1, v - 1, 3, 3, GOLD)
    band.pixel(u - 1, v - 1, WHITE)
    band.pixel(u, v - 3, PEARL)


def _play(band, x, y, width, left, age, colors):
    # 吃到饵珠后吐出三颗气泡，鱼头在动画区两端仍留有 8 像素余量。
    for delay in (13, 17, 21):
        t = age - delay
        v = y + 26 - t * 2
        if t < 0 or v < 2:
            continue
        drift = 3 + WAVE[(t * 4 + delay) & 63] * 2 // 100
        u = x - drift if left else x + width + drift
        band.hline(u - 1, v - 2, 3, colors[3])
        band.hline(u - 1, v + 2, 3, colors[2])
        band.line(u - 2, v - 1, u - 2, v + 1, colors[3])
        band.line(u + 2, v - 1, u + 2, v + 1, colors[2])
        band.pixel(u - 1, v - 1, WHITE)

    # 两圈水纹逐渐变暗。最大半径 48，最小的凡鱼中心距边界至少 50。
    center = x + width // 2
    for delay in (0, 10):
        t = age - delay
        if not 0 <= t < 22:
            continue
        radius = 6 + t * 2
        height = 1 + t // 8
        color = JADE if t < 7 else colors[2] if t < 14 else colors[1]
        u, v = center, 60 + height
        for angle in range(4, 65, 4):
            a = center + WAVE[angle & 63] * radius // 100
            b = 60 + WAVE[(angle + 16) & 63] * height // 100
            band.line(u, v, a, b, color)
            u, v = a, b


def _skill(band, center, width, age, colors):
    # 三道灵波沿鱼身向两侧扩散。转身处两边的可用空间不同，分别计算半径。
    start = width // 2 + 2
    for delay in (0, 8, 16):
        t = age - delay
        if not 0 <= t < 16:
            continue
        west = start + (center - start) * t // 15
        east = start + (WIDTH - 1 - center - start) * t // 15
        height = 19 + t * 11 // 15
        color = JADE if t < 4 else colors[2] if t < 10 else colors[1]
        u, v = center, 32 + height
        for angle in range(4, 65, 4):
            a = center + WAVE[angle & 63] * (east if angle <= 32 else west) // 100
            b = 32 + WAVE[(angle + 16) & 63] * height // 100
            band.line(u, v, a, b, color)
            if (angle - t * 4) % 16 == 0 and t < 12:
                _spark(band, a, b, 2, colors[3])
            u, v = a, b


class Swimmer:
    def __init__(self, state):
        self.form = None
        self.snapshot = None
        self.burst = None
        self.tapped_at = None
        self.skill_at = None
        self.last_play_pose = 0
        self.update(state)

    def update(self, state):
        old = self.snapshot
        self.snapshot = state
        if not old or not state or old['profile'] != state['profile']:
            self.burst = None
        elif state['rev'] > old['rev'] and state['realm'] > old['realm']:
            self.burst = -1

        self.tier = state['tier'] if state else 0
        form = (state['realm'], state['practice']) if state else (0, 1)
        if form == self.form:
            return
        self.form = form
        realm, practice = form
        self.colors = PALETTES[practice]
        self.sprite = Sprite(WIDTHS[realm])
        if realm < 5:
            _fish(self.sprite, realm, self.colors)
        else:
            _dragon(self.sprite, realm, self.colors)
        self.poses = self.sprite.strips()

    def draw(self, band, frame):
        pose = frame
        started = self.skill_at if self.skill_at is not None else self.tapped_at
        if started is not None:
            play_age = frame - started
            if play_age >= 32:
                self.tapped_at = self.skill_at = None
            else:
                # 先加速再回到正常游动位置，连续短按时避免倒退。
                pose = max(self.last_play_pose, frame + WAVE[play_age] * 7 // 100)
                self.last_play_pose = pose
        # 只让尾部大幅摆动，头部稳定。切片引用同一块像素缓冲，不逐帧复制素材。
        cycle = pose % 200
        left = cycle >= 100
        width = self.sprite.width
        travel = WIDTH - width - 16
        x = 8 + travel * (200 - cycle if left else cycle) // 100
        y = 6 + WAVE[pose & 63] * 2 // 100
        strips = self.poses[left]
        count = len(strips)
        for i in range(count):
            tail = i if left else count - 1 - i
            offset = WAVE[(pose * 2 - tail * 2) & 63] * tail * 4 // (count * 100)
            band.blit(strips[i], x + i * 4, y + offset)

        if self.tapped_at is not None:
            if play_age <= 12:
                _feed(band, self.tapped_at, play_age, width, travel)
            _play(band, x, y, width, left, play_age, self.colors)
        elif self.skill_at is not None:
            _skill(band, x + width // 2, width, play_age, self.colors)
        for i in range(self.tier):
            u = 8 + 13 * i
            v = 12 + i * 17 + WAVE[(frame * 2 + i * 19) & 63] * 4 // 100
            _spark(band, x + (width - u if left else u), v, 2, self.colors[3])
        if self.burst is not None:
            if self.burst < 0:
                self.burst = frame
            age = frame - self.burst
            if age >= 32:
                self.burst = None
                return
            # 环形星芒随境界提升向外散开，主循环仍会轮询 BLE。
            for i in range(0, 64, 4):
                angle = (i + age) & 63
                u = x + width // 2 + WAVE[angle] * (15 + age * 3) // 100
                v = 32 + WAVE[(angle + 16) & 63] * (11 + age) // 100
                _spark(band, u, v, 3 - age // 8, GOLD if i & 4 else self.colors[2])


def run(benchmark_ms=0, overlay=None):
    panel = Display()
    # H02 的 320 行正好分成五段，开机清屏复用动画缓冲，省去整屏分配。
    band_pixels = bytearray(WIDTH * BAND_HEIGHT * 2)
    for top in range(0, HEIGHT, BAND_HEIGHT):
        panel.show_rows(top, BAND_HEIGHT, band_pixels)
    swimmer = Swimmer(overlay.state if overlay else None)
    band = framebuf.FrameBuffer(band_pixels, WIDTH, BAND_HEIGHT, framebuf.RGB565)
    if overlay is not None:
        overlay.draw(panel)
    panel.set_rows(BAND_TOP, BAND_HEIGHT)
    gc.collect()

    frame_number = 0
    longest_interval = 0
    print("CYBER FISH: animation ready")
    last_frame = started = deadline = time.ticks_ms()
    while True:
        band.fill(0)
        swimmer.draw(band, frame_number)
        panel.write_pixels(band_pixels)
        if overlay is not None and overlay.poll(time.ticks_ms()):
            swimmer.update(overlay.state)
            overlay.draw(panel)
            panel.set_rows(BAND_TOP, BAND_HEIGHT)
        if getattr(overlay, 'skill', False):
            swimmer.skill_at = frame_number + 1
            swimmer.tapped_at = None
        elif getattr(overlay, 'tapped', False):
            swimmer.tapped_at = frame_number + 1
            swimmer.skill_at = None

        frame_number += 1
        if benchmark_ms:
            now = time.ticks_ms()
            longest_interval = max(longest_interval, time.ticks_diff(now, last_frame))
            last_frame = now
            elapsed = time.ticks_diff(now, started)
            if elapsed >= benchmark_ms:
                print("H03 frames=%d elapsed_ms=%d max_interval_ms=%d free_heap=%d" %
                      (frame_number, elapsed, longest_interval, gc.mem_free()))
                benchmark_ms = 0
                deadline = time.ticks_ms()

        deadline = time.ticks_add(deadline, FRAME_PERIOD_MS)
        remaining = time.ticks_diff(deadline, time.ticks_ms())
        if remaining > 0:
            time.sleep_ms(remaining)
        else:
            deadline = time.ticks_ms()
