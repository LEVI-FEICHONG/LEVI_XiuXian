"""Local tasks, major events, and the first breakthrough."""

import errno
import framebuf
import os
from machine import Pin
from time import ticks_diff, ticks_ms

from display_test import WIDTH, framebuffer_color


STATE_PATH = "/cultivation.txt"
DEBOUNCE_MS = 30
DOUBLE_MS = 400
HOLD_MS = 1500
TASK_POINTS = 1
EVENT_POINTS = 3
BREAKTHROUGH_POINTS = 5
HUD_TOP = 14
HUD_HEIGHT = 104
REALM_TOP = 208
TITLE_WIDTH = 34
# Monochrome bitmap for the Chinese title, 修为.
TITLE_ROWS = (
    0x0C1002100, 0x0C2002100, 0x083F81100, 0x0A6180100, 0x1AF100100,
    0x1A9A0FFFF, 0x1A0E00103, 0x3A3380303, 0x3AC4C0343, 0x1A0800262,
    0x1A6100632, 0x1A0600412, 0x1A1840C02, 0x186181802, 0x180603006,
    0x18380607C, 0x18C008000,
)
COMMON_FISH = (
    0x000000400, 0x000000800, 0x0FFC01FF0, 0x0C0C03030, 0x0C0406060,
    0x0C040FFFC, 0x0C040E184, 0x0C8402184, 0x0CC402184, 0x0C4403FFC,
    0x0C6402184, 0x0C2402184, 0x080402184, 0x080463FFC, 0x180442004,
    0x100440000, 0x3006CFFFF, 0x2007C0000,
)
SPIRIT_FISH = (
    0x000000400, 0x000000800, 0x0FFF81FF0, 0x000083030, 0x000086060,
    0x0FFF8FFFC, 0x00008E184, 0x000082184, 0x1FFF82184, 0x000083FFC,
    0x006002184, 0x106082184, 0x0C6302184, 0x04D203FFC, 0x009802004,
    0x030C00000, 0x0E030FFFF, 0x3000C0000,
)
LABEL = framebuffer_color(0x7DF7)
NUMBER = framebuffer_color(0xEFFF)
HINT = framebuffer_color(0x6551)
ERROR = framebuffer_color(0xFBA7)
GOLD = framebuffer_color(0xFE27)
EMPTY = framebuffer_color(0x19C7)


def load_state():
    try:
        with open(STATE_PATH) as source:
            fields = source.read().strip().splitlines()
    except OSError as error:
        if error.args[0] == errno.ENOENT:
            return 0, 0
        raise
    if len(fields) not in (1, 2):
        raise ValueError("Invalid cultivation state")
    points = int(fields[0])
    realm = int(fields[1]) if len(fields) == 2 else 0
    if points < 0 or realm not in (0, 1):
        raise ValueError("Invalid cultivation state")
    return points, realm


def save_state(points, realm):
    temporary = STATE_PATH + ".tmp"
    with open(temporary, "w") as output:
        output.write("%d\n%d\n" % (points, realm))
    os.rename(temporary, STATE_PATH)


class Cultivation:
    def __init__(self):
        self.button = Pin(0, Pin.IN, Pin.PULL_UP)
        self.raw_button = self.stable_button = self.button.value()
        self.changed_at = ticks_ms()
        self.pressed_at = None
        self.pending_short_at = None
        try:
            self.points, self.realm = load_state()
        except (OSError, ValueError):
            self.points, self.realm = None, None
        self.save_error = self.points is None
        self.pixels = bytearray(WIDTH * HUD_HEIGHT * 2)
        self.hud = framebuf.FrameBuffer(self.pixels, WIDTH, HUD_HEIGHT, framebuf.RGB565)
        self.glyph = framebuf.FrameBuffer(bytearray(8), 8, 8, framebuf.MONO_HLSB)

    def poll(self, now):
        level = self.button.value()
        if level != self.raw_button:
            self.raw_button = level
            self.changed_at = now
        elif level != self.stable_button and ticks_diff(now, self.changed_at) >= DEBOUNCE_MS:
            self.stable_button = level
            if level == 0:
                self.pressed_at = self.changed_at
            else:
                return self.release_button()

        first_release = self.pending_short_at
        if first_release is None or ticks_diff(now, first_release) < DOUBLE_MS:
            return False

        # Allow an in-window second press to finish, including its debounce.
        second_press = self.pressed_at
        if second_press is None and level == 0:
            second_press = self.changed_at
        if second_press is not None and ticks_diff(second_press, first_release) < DOUBLE_MS:
            return False
        self.pending_short_at = None
        return self.commit(self.points + TASK_POINTS, self.realm)

    def release_button(self):
        pressed_at = self.pressed_at
        self.pressed_at = None
        if pressed_at is None or self.points is None:
            return False

        first_release = self.pending_short_at
        self.pending_short_at = None
        if ticks_diff(self.changed_at, pressed_at) < HOLD_MS:
            if first_release is not None and ticks_diff(pressed_at, first_release) < DOUBLE_MS:
                return self.commit(self.points + EVENT_POINTS, self.realm)
            self.pending_short_at = self.changed_at
            if first_release is not None:
                return self.commit(self.points + TASK_POINTS, self.realm)
            return False

        points = self.points + (TASK_POINTS if first_release is not None else 0)
        if self.realm == 0 and points >= BREAKTHROUGH_POINTS:
            return self.commit(points, 1)
        if points != self.points:
            return self.commit(points, self.realm)
        return False

    def commit(self, points, realm):
        try:
            save_state(points, realm)
        except OSError:
            self.save_error = True
        else:
            self.points = points
            self.realm = realm
            self.save_error = False
        return True

    def draw_title(self, rows, top, color):
        left = (WIDTH - TITLE_WIDTH * 2) // 2
        for row, bits in enumerate(rows):
            for col in range(TITLE_WIDTH):
                if bits & (1 << (TITLE_WIDTH - col - 1)):
                    self.hud.fill_rect(left + col * 2, top + row * 2, 2, 2, color)

    def draw(self, panel):
        self.hud.fill(0)
        self.draw_title(TITLE_ROWS, 5, LABEL)

        number = str(self.points) if self.points is not None else "-"
        scale = max(1, min(4, (WIDTH - 24) // (8 * len(number))))
        left = (WIDTH - len(number) * 8 * scale) // 2
        for digit, char in enumerate(number):
            self.glyph.fill(0)
            self.glyph.text(char, 0, 0, 1)
            for y in range(8):
                for x in range(8):
                    if self.glyph.pixel(x, y):
                        self.hud.fill_rect(left + (digit * 8 + x) * scale,
                                           47 + y * scale, scale, scale, NUMBER)

        hint = "SAVE ERR" if self.save_error else "BOOT 1x+1 2x+3"
        self.hud.text(hint, (WIDTH - len(hint) * 8) // 2, 91, ERROR if self.save_error else HINT)
        panel.show_rows(HUD_TOP, HUD_HEIGHT, self.pixels)

        if self.realm is None:
            return

        self.hud.fill(0)
        if self.realm == 1:
            self.draw_title(SPIRIT_FISH, 22, GOLD)
        else:
            self.draw_title(COMMON_FISH, 7, LABEL)
            ready = self.points >= BREAKTHROUGH_POINTS
            filled = GOLD if ready else LABEL
            for index in range(BREAKTHROUGH_POINTS):
                color = filled if index < self.points else EMPTY
                self.hud.fill_rect(61 + index * 24, 56, 22, 5, color)
            hint = "HOLD BOOT" if ready else "%d/%d" % (self.points, BREAKTHROUGH_POINTS)
            self.hud.text(hint, (WIDTH - len(hint) * 8) // 2, 76, GOLD if ready else HINT)
        panel.show_rows(REALM_TOP, HUD_HEIGHT, self.pixels)
