"""H03 black-background fish animation for the ESP32-S3 and ST7789V2."""

import framebuf
import gc
from math import pi, sin, sqrt
from time import sleep_ms, ticks_add, ticks_diff, ticks_ms

from display_test import Display, HEIGHT, WIDTH, framebuffer_color


SPRITE_WIDTH = 100
SPRITE_HEIGHT = 56
BAND_HEIGHT = 64
BAND_TOP = (HEIGHT - BAND_HEIGHT) // 2
FRAME_PERIOD_MS = 50
TAIL_POSES = (0, 2, 4, 2, 0, -2, -4, -2)


def rgb(color):
    red = (color >> 19) & 0x1F
    green = (color >> 10) & 0x3F
    blue = (color >> 3) & 0x1F
    return framebuffer_color((red << 11) | (green << 5) | blue)


BODY_COLORS = tuple(rgb(color) for color in (
    0x117AA3, 0x22B8C8, 0x64F5EA, 0x49EAE3, 0x20C8DC,
    0x16A0C7, 0x127DAE, 0x135A92, 0x0E3865,
))


def fill_polygon(surface, points, color):
    edges = tuple(zip(points, points[1:] + points[:1]))
    top = min(y for _, y in points)
    bottom = max(y for _, y in points)
    for y in range(top, bottom):
        columns = []
        for (x1, y1), (x2, y2) in edges:
            if y1 <= y < y2 or y2 <= y < y1:
                columns.append(x1 + (x2 - x1) * (y - y1) // (y2 - y1))
        columns.sort()
        for index in range(0, len(columns), 2):
            left = columns[index]
            surface.hline(left, y, columns[index + 1] - left + 1, color)


def ellipse(surface, cx, cy, rx, ry, colors):
    for dy in range(-ry, ry + 1):
        half = int(rx * sqrt(1 - (dy / ry) ** 2))
        tone = (dy + ry) * len(colors) // (2 * ry + 1)
        surface.hline(cx - half, cy + dy, 2 * half + 1, colors[tone])


def draw_pose(bend):
    right = framebuf.FrameBuffer(bytearray(SPRITE_WIDTH * SPRITE_HEIGHT * 2),
                                 SPRITE_WIDTH, SPRITE_HEIGHT, framebuf.RGB565)
    aqua = rgb(0x27C6E0)
    pale = rgb(0xA1FFF3)
    deep = rgb(0x105789)

    fill_polygon(right, ((38, 24), (19, 18 + bend), (4, 8 + bend),
                         (8, 21 + bend), (14, 27 + bend), (8, 33 + bend),
                         (4, 46 + bend), (20, 36 + bend), (38, 31)), deep)
    fill_polygon(right, ((32, 26), (6, 11 + bend), (12, 25 + bend), (23, 29)), aqua)
    fill_polygon(right, ((32, 30), (12, 29 + bend), (6, 44 + bend)), rgb(0x159FC0))
    right.line(8, 13 + bend, 33, 27, pale)
    right.line(9, 41 + bend, 34, 30, aqua)

    fill_polygon(right, ((38, 17), (52, 6), (63, 2), (76, 7), (82, 18)), rgb(0x176E9E))
    right.line(52, 8, 63, 3, aqua)
    right.line(63, 3, 74, 8, aqua)
    fill_polygon(right, ((43, 35), (48, 50), (63, 46), (74, 36)), rgb(0x167DA4))
    fill_polygon(right, ((21, 27), (37, 18), (48, 26), (37, 36)), rgb(0x169FBE))
    ellipse(right, 62, 27, 34, 18, BODY_COLORS)

    right.hline(52, 16, 20, pale)
    right.hline(47, 18, 9, pale)
    right.line(43, 22, 50, 20, aqua)
    right.line(58, 26, 66, 29, rgb(0x1495AF))
    right.line(65, 22, 69, 25, rgb(0x27DBDA))
    fill_polygon(right, ((62, 30), (53, 35), (50, 42), (65, 37), (72, 31)), rgb(0x1589AF))
    right.line(61, 31, 52, 39, aqua)
    right.line(76, 24, 73, 33, rgb(0x1688AE))
    ellipse(right, 83, 24, 5, 5, (rgb(0xFFF3BA),))
    ellipse(right, 84, 24, 3, 3, (rgb(0x092339),))
    right.pixel(83, 22, rgb(0xFFFFFF))
    right.hline(90, 30, 5, deep)

    left = framebuf.FrameBuffer(bytearray(SPRITE_WIDTH * SPRITE_HEIGHT * 2),
                                SPRITE_WIDTH, SPRITE_HEIGHT, framebuf.RGB565)
    for y in range(SPRITE_HEIGHT):
        for x in range(SPRITE_WIDTH):
            left.pixel(SPRITE_WIDTH - 1 - x, y, right.pixel(x, y))
    return right, left


def run(benchmark_ms=0, overlay=None):
    panel = Display()
    panel.show(bytearray(WIDTH * HEIGHT * 2))
    poses = {bend: draw_pose(bend) for bend in set(TAIL_POSES)}
    bob_offsets = tuple(int(3 * sin(step * 2 * pi / 88)) for step in range(88))
    band_pixels = bytearray(WIDTH * BAND_HEIGHT * 2)
    band = framebuf.FrameBuffer(band_pixels, WIDTH, BAND_HEIGHT, framebuf.RGB565)
    if overlay is not None:
        overlay.draw(panel)
    panel.set_rows(BAND_TOP, BAND_HEIGHT)
    gc.collect()

    inset = 8
    travel = WIDTH - SPRITE_WIDTH - 2 * inset
    frame_number = 0
    longest_interval = 0
    print("CYBER FISH: animation ready")
    last_frame = started = deadline = ticks_ms()

    while True:
        distance = (frame_number * 2) % (2 * travel)
        facing_left = distance >= travel
        x = inset + (2 * travel - distance if facing_left else distance)
        y = (BAND_HEIGHT - SPRITE_HEIGHT) // 2 + bob_offsets[frame_number % len(bob_offsets)]
        bend = TAIL_POSES[(frame_number // 3) % len(TAIL_POSES)]
        band.fill(0)
        band.blit(poses[bend][facing_left], x, y)
        panel.write_pixels(band_pixels)
        if overlay is not None and overlay.poll(ticks_ms()):
            overlay.draw(panel)
            panel.set_rows(BAND_TOP, BAND_HEIGHT)

        frame_number += 1
        if benchmark_ms:
            now = ticks_ms()
            longest_interval = max(longest_interval, ticks_diff(now, last_frame))
            last_frame = now
            elapsed = ticks_diff(now, started)
            if elapsed >= benchmark_ms:
                # UART output can block on this firmware. Report only once,
                # after the measured frames, and resume silent animation.
                print("H03 frames=%d elapsed_ms=%d max_interval_ms=%d free_heap=%d" %
                      (frame_number, elapsed, longest_interval, gc.mem_free()))
                benchmark_ms = 0
                deadline = ticks_ms()

        deadline = ticks_add(deadline, FRAME_PERIOD_MS)
        remaining = ticks_diff(deadline, ticks_ms())
        if remaining > 0:
            sleep_ms(remaining)
        else:
            deadline = ticks_ms()


if __name__ == "__main__":
    run()
