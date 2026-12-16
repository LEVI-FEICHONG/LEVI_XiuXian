"""Desktop RGB565 checks for the BLE aquarium's animation band."""

from contextlib import ExitStack, redirect_stdout
import gc
import importlib
from io import StringIO
import sys
import time
import unittest
from types import SimpleNamespace
from unittest.mock import patch

from fish_sync_core import THRESHOLDS


class Surface:
    """Small framebuf subset. Reject offscreen writes instead of silently clipping."""
    def __init__(self, data, width, height, _format, stride=None):
        self.width, self.height = width, height
        self.stride = stride or width
        self.pixels = memoryview(data).cast('H')
        assert self.stride >= width and len(self.pixels) >= (height - 1) * self.stride + width

    def pixel(self, x, y, color=None):
        assert 0 <= x < self.width and 0 <= y < self.height, (x, y)
        i = y * self.stride + x
        if color is None:
            return self.pixels[i]
        self.pixels[i] = color

    def fill_rect(self, x, y, w, h, color):
        assert 0 <= x <= self.width - w and 0 <= y <= self.height - h, (x, y, w, h)
        line = memoryview(color.to_bytes(2, sys.byteorder) * w).cast('H')
        for row in range(y, y + h):
            start = row * self.stride + x
            self.pixels[start:start + w] = line

    def fill(self, color):
        self.fill_rect(0, 0, self.width, self.height, color)

    def hline(self, x, y, w, color):
        self.fill_rect(x, y, w, 1, color)

    def line(self, x, y, x1, y1, color):
        dx, dy = abs(x1 - x), -abs(y1 - y)
        error = dx + dy
        while True:
            self.pixel(x, y, color)
            if (x, y) == (x1, y1):
                return
            twice = 2 * error
            if twice >= dy:
                x += 1 if x < x1 else -1
                error += dy
            if twice <= dx:
                y += 1 if y < y1 else -1
                error += dx

    def blit(self, src, x, y):
        assert 0 <= x <= self.width - src.width and 0 <= y <= self.height - src.height, (x, y)
        for row in range(src.height):
            out = (y + row) * self.stride + x
            i = row * src.stride
            self.pixels[out:out + src.width] = src.pixels[i:i + src.width]


def state(realm=0, practice=1, tier=0, rev=42, profile=b'12345678'):
    return dict(realm=realm, practice=practice, tier=tier, rev=rev, profile=profile,
                phase=3 if realm == 7 else 0, xp=THRESHOLDS[realm])


def shape(frame):
    points = [(i % 240, i // 240) for i, color in enumerate(frame) if color]
    left = min(x for x, y in points)
    top = min(y for x, y in points)
    return left, frozenset((x-left, y-top) for x, y in points)


class EvolutionTests(unittest.TestCase):
    def setUp(self):
        self.panel = SimpleNamespace()
        self.stack = ExitStack()
        self.addCleanup(self.stack.close)
        self.stack.enter_context(patch.dict(sys.modules, {
            'display_test': SimpleNamespace(WIDTH=240, HEIGHT=320, Display=lambda: self.panel,
                                            framebuffer_color=lambda color: color),
            'framebuf': SimpleNamespace(FrameBuffer=Surface, RGB565=1)
        }))
        self.animation = importlib.import_module('fish_evolution')
        self.band = Surface(bytearray(240 * 64 * 2), 240, 64, 1)

    def draw(self, fish, frame):
        self.band.fill(0)
        fish.draw(self.band, frame)
        return self.band.pixels

    def test_all_realms_have_different_silhouettes(self):
        silhouettes = set()
        for realm in range(8):
            fish = self.animation.Swimmer(state(realm))
            frame = self.draw(fish, 0)
            self.assertTrue(any(frame))
            silhouettes.add(shape(frame)[1])
        self.assertEqual(len(silhouettes), 8)

    def test_practice_and_tier_recolor_the_current_swimmer(self):
        for realm in range(8):
            fish = self.animation.Swimmer(state(realm))
            variants = set()
            for i in range(20):
                fish.update(state(realm, practice=i // 4, tier=i % 4, rev=43+i))
                variants.add(bytes(self.draw(fish, 7)))
            self.assertEqual(len(variants), 20, realm)

    def test_travel_reverses_and_the_pose_changes_within_a_pass(self):
        for realm in (0, 7):
            fish = self.animation.Swimmer(state(realm))
            samples = [shape(self.draw(fish, n)) for n in (0, 5, 11, 50, 100, 150, 200)]
            x = [p[0] for p in samples]
            self.assertTrue(x[0] < x[3] < x[4] > x[5] > x[6])
            self.assertGreater(len({p[1] for p in samples[:3]}), 1)

    def test_breakthrough_plays_once_and_finishes_even_with_repeated_notifications(self):
        for realm in (1, 7):
            fish = self.animation.Swimmer(state(realm - 1))
            new = state(realm, rev=43)
            settled = self.animation.Swimmer(new)
            changed = []
            for n in range(40):
                fish.update(new)
                if bytes(self.draw(fish, n)) != bytes(self.draw(settled, n)):
                    changed.append(n)
            self.assertGreater(len(changed), 1)
            self.assertLess(max(changed), 39)

    def test_first_sync_normal_changes_and_foreign_profiles_do_not_play_effects(self):
        new = state(6, rev=43)
        expected = bytes(self.draw(self.animation.Swimmer(new), 3))
        for previous in (None, state(6, tier=1), state(5, profile=b'abcdefgh'), state(5, rev=43), new):
            fish = self.animation.Swimmer(previous)
            fish.update(new)
            self.assertTrue(bytes(self.draw(fish, 3)) == expected, previous)

    def test_tap_effect_stays_in_band_through_turns_and_returns_to_normal(self):
        for realm in range(8):
            fish = self.animation.Swimmer(state(realm))
            normal = self.animation.Swimmer(state(realm))
            for start in (82, 182):
                fish.tapped_at = start
                poses = fish.poses
                for age in range(33):
                    frame = start + age
                    expected = bytes(self.draw(normal, frame))
                    actual = bytes(self.draw(fish, frame))
                    self.assertEqual(actual != expected, age < 32, (realm, frame))
                    self.assertIs(fish.poses, poses)
                self.assertIsNone(fish.tapped_at)

    def test_repeated_tap_does_not_make_the_fish_slide_backwards(self):
        fish = self.animation.Swimmer(None)
        tail = []
        for frame in range(49):
            if frame in (0, 16):
                fish.tapped_at = frame
            pixels = self.draw(fish, frame)
            # Fish is travelling right. Ignore the ripples below the tail.
            tail.append(next(x for x in range(240) if any(pixels[x:240 * 52:240])))
        self.assertEqual(tail, sorted(tail))

    def test_food_descends_to_the_mouth_without_jumping_across_a_turn(self):
        for realm in (0, 5, 7):
            fish = self.animation.Swimmer(state(realm))
            for start in (16, 89, 189):
                fish.tapped_at = start
                centers = []
                for age in range(13):
                    pixels = self.draw(fish, start + age)
                    # 用左上角的白色反光区分饵珠和真龙自带的龙珠。
                    bead = next(i for i, color in enumerate(pixels)
                                if color == self.animation.GOLD and
                                pixels[i-241] == self.animation.WHITE and
                                pixels[i-3] == pixels[i+3] == self.animation.AMBER)
                    centers.append((bead % 240, bead // 240))
                self.assertLessEqual(max(x for x, _ in centers) - min(x for x, _ in centers), 3)
                heights = [y for _, y in centers]
                self.assertEqual(heights, sorted(heights))
                self.assertLess(heights[0], 8)
                self.assertGreaterEqual(heights[-1], 26)
                self.draw(fish, start + 32)

    def test_skill_is_distinct_from_feeding_and_fades_after_32_frames(self):
        for realm in range(8):
            normal = self.animation.Swimmer(state(realm))
            skill = self.animation.Swimmer(state(realm))
            feed = self.animation.Swimmer(state(realm))
            for start in (84, 184):
                skill.skill_at = feed.tapped_at = start
                for frame in range(start, start + 33):
                    pixels = bytes(self.draw(skill, frame))
                    self.assertEqual(pixels != bytes(self.draw(normal, frame)), frame < start + 32)
                    self.assertEqual(pixels != bytes(self.draw(feed, frame)), frame < start + 32)
                self.assertIsNone(skill.skill_at)
                self.assertIsNone(skill.burst)

    def test_tap_during_ble_poll_plays_next_frame_without_redrawing_hud(self):
        clock, frames, polls, draws = [0], [], [], []
        panel = self.panel
        panel.show_rows = lambda *_: None
        panel.set_rows = lambda top, height: setattr(panel, 'window', (top, height))
        panel.write_pixels = lambda pixels: frames.append(bytes(pixels))

        def poll(now):
            polls.append(now)
            overlay.tapped = now in (50, 150, 1000)
            overlay.skill = now in (450, 1100)
            return False

        def sleep(ms):
            clock[0] += ms
            if clock[0] >= 2900:
                raise KeyboardInterrupt

        overlay = SimpleNamespace(state=None, poll=poll, draw=lambda _: draws.append(clock[0]))
        self.stack.enter_context(patch.multiple(time, create=True, ticks_ms=lambda: clock[0],
                                 ticks_add=lambda t, d: t + d, ticks_diff=lambda a, b: a - b,
                                 sleep_ms=sleep))
        with redirect_stdout(StringIO()), self.assertRaises(KeyboardInterrupt):
            self.animation.run(overlay=overlay)
        self.assertEqual(draws, [0])
        self.assertEqual(panel.window, (128, 64))
        self.assertEqual(polls, list(range(0, 2900, 50)))
        self.assertEqual(len(frames), len(polls))
        normal = self.animation.Swimmer(None)
        changed = [n for n, pixels in enumerate(frames) if pixels != bytes(self.draw(normal, n))]
        self.assertEqual(changed, list(range(2, 55)))
        expected = self.animation.Swimmer(None)
        previous = 0
        for frame in range(2, 55):
            if frame in (2, 4, 21):
                expected.tapped_at, expected.skill_at = frame, None
            elif frame in (10, 23):
                expected.tapped_at, expected.skill_at = None, frame
            self.assertTrue(frames[frame] == bytes(self.draw(expected, frame)), frame)
            self.assertGreaterEqual(expected.last_play_pose, previous)
            previous = expected.last_play_pose

    def test_polling_and_centered_band_continue_through_a_promotion(self):
        clock, frames, polls = [0], [], []
        panel = self.panel
        clears = []
        def clear(top, height, pixels):
            self.assertFalse(any(pixels))
            self.assertEqual(len(pixels), 240 * height * 2)
            clears.append((top, height, id(pixels)))

        panel.show_rows = clear
        panel.set_rows = lambda top, height: setattr(panel, 'window', (top, height))

        def write(pixels):
            self.assertEqual(clears, [(top, 64, id(pixels)) for top in range(0, 320, 64)])
            self.assertEqual(panel.window, (128, 64))
            self.assertEqual(len(pixels), 240 * 64 * 2)
            self.assertLess(len(frames), 4)
            frames.append(bytes(pixels))

        def poll(now):
            polls.append(now)
            if len(polls) == 2:
                overlay.state = state(7, rev=43)
                return True
            return False

        def sleep(ms):
            clock[0] += ms
            if clock[0] >= 200:
                raise KeyboardInterrupt

        panel.write_pixels = write
        overlay = SimpleNamespace(state=state(6), poll=poll, draw=lambda panel: panel.set_rows(14, 72))
        self.stack.enter_context(patch.multiple(time, create=True, ticks_ms=lambda: clock[0],
                                 ticks_add=lambda t, d: t + d, ticks_diff=lambda a, b: a - b,
                                 sleep_ms=sleep))
        self.stack.enter_context(patch.object(gc, 'mem_free', lambda: 1000000, create=True))
        with redirect_stdout(StringIO()) as log, self.assertRaises(KeyboardInterrupt):
            self.animation.run(benchmark_ms=100, overlay=overlay)
        self.assertEqual(polls, [0, 50, 100, 150])
        self.assertEqual(len(frames), 4)
        self.assertTrue(all(any(frame) for frame in frames))
        before = self.animation.Swimmer(state(6))
        self.assertTrue(frames[0] == bytes(self.draw(before, 0)))
        self.assertTrue(frames[3] != bytes(self.draw(before, 3)))
        self.assertEqual(log.getvalue().count('max_interval_ms=50'), 1)
