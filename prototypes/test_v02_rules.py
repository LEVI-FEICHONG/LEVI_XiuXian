"""CPython tests for the V0.2 host reference only."""
import unittest
from v02_rules import (
    State, apply_with_save, decode_record, encode_record, from_legacy,
    phase, step,
)


class RulesTests(unittest.TestCase):
    def test_points_only_legacy(self):
        self.assertEqual(from_legacy(1), State(1))
        self.assertEqual(from_legacy(20), State(20))

    def test_current_legacy(self):
        self.assertEqual(from_legacy(8, 1), State(8, 1))
        self.assertEqual(phase(from_legacy(20, 1)), "bottleneck")

    def test_rewards_are_exclusive(self):
        self.assertEqual(step(State(), "normal").state, State(1))
        self.assertEqual(step(State(), "major").state, State(3))

    def test_first_breakthrough(self):
        old = State(4)
        self.assertEqual(step(old, "breakthrough").state, old)
        ready = step(old, "normal").state
        self.assertEqual(phase(ready), "ready")
        self.assertEqual(step(ready, "breakthrough").state, State(5, 1))

    def test_major_crossing_threshold_does_not_qualify(self):
        new = step(State(14, 1), "major").state
        self.assertEqual(new, State(17, 1))
        self.assertEqual(phase(new), "bottleneck")

    def test_exact_threshold_waits_for_new_event(self):
        new = step(State(14, 1), "normal").state
        self.assertEqual(phase(new), "bottleneck")
        self.assertEqual(step(new, "major").state, State(18, 1, True))

    def test_bottleneck_retains_points_and_blocks_breakthrough(self):
        new = step(State(17, 1), "normal").state
        self.assertEqual(new, State(18, 1))
        result = step(new, "breakthrough")
        self.assertEqual(result.state, new)
        self.assertEqual(result.outcome, "bottleneck")

    def test_special_event_and_second_breakthrough(self):
        ready = step(State(17, 1), "major").state
        self.assertEqual(ready, State(20, 1, True))
        self.assertEqual(phase(ready), "ready")
        ready = step(ready, "normal").state
        self.assertEqual(step(ready, "breakthrough").state, State(21, 2))

    def test_qualification_survives_record_round_trip(self):
        ready = State(20, 1, True)
        restored = decode_record(encode_record(ready))
        self.assertEqual(restored, ready)
        self.assertEqual(step(restored, "breakthrough").state, State(20, 2))

    def test_max_realm(self):
        state = decode_record(encode_record(State(20, 2)))
        self.assertEqual(phase(state), "max")
        self.assertEqual(step(state, "breakthrough").state, state)
        self.assertEqual(step(state, "major").state, State(23, 2))

    def test_invalid_records_rejected(self):
        good = encode_record(State(8, 1))
        for bad in (None, {}, dict(good, version=3), dict(good, version=2.0),
                    dict(good, points=-1), dict(good, points=True),
                    dict(good, realm=3), dict(good, event_ready=True),
                    dict(good, extra=0)):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                decode_record(bad)
        with self.assertRaises(ValueError):
            from_legacy(20, 2)

    def test_save_only_on_changed_state(self):
        writes = []
        old = State(8, 1)
        self.assertEqual(apply_with_save(old, "breakthrough", writes.append).state, old)
        self.assertEqual(writes, [])
        new = apply_with_save(old, "normal", writes.append).state
        self.assertEqual(writes, [encode_record(new)])
        self.assertEqual(old, State(8, 1))

    def test_save_failure_does_not_publish_new_state(self):
        def fail(_record):
            raise OSError("mock write failure")
        old = State(20, 1, True)
        current = old
        with self.assertRaises(OSError):
            current = apply_with_save(current, "breakthrough", fail).state
        self.assertIs(current, old)

    def test_unknown_action(self):
        with self.assertRaises(ValueError):
            step(State(), "invalid")

    def test_reachable_state_invariants(self):
        frontier = {State(), State(8, 1)}
        for _ in range(16):
            next_states = set()
            for old in frontier:
                for action in ("normal", "major", "breakthrough"):
                    new = step(old, action).state
                    self.assertGreaterEqual(new.points, old.points)
                    self.assertIn(new.realm - old.realm, (0, 1))
                    self.assertEqual(decode_record(encode_record(new)), new)
                    next_states.add(new)
            frontier = next_states
        self.assertTrue(any(s.realm == 2 for s in frontier))


if __name__ == "__main__":
    unittest.main()
