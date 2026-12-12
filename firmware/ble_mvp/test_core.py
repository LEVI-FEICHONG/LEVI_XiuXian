import unittest
import tempfile
import os
import struct
from fish_sync_core import *

KEY = bytes([11] * 32)
NONCE = bytes(range(16))
BODY = bytes.fromhex('0103121c7b0000004b0000000123456789abcdef')

def changed(rev=124, xp=76, profile=BODY[12:]):
    return BODY[:4] + struct.pack('<II', rev, xp) + profile

class CoreTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.path = os.path.join(self.tmp.name, 'fish')
        self.store = SnapshotStore(KEY, self.path)
    def tearDown(self):
        self.tmp.cleanup()
    def apply(self, body, mac=None):
        return self.store.receive(NONCE, body, write_tag(KEY, NONCE, body) if mac is None else mac)[0]
    def test_vectors(self):
        self.assertEqual(write_tag(KEY, NONCE, BODY).hex(), 'e576c37c2ed47e40a89c3743420ddf24')
        self.assertEqual(ack(KEY, NONCE, BODY, 0).hex(), '00a0913b8d1d484e98a96f546c35233c29')
    def test_unpack(self):
        self.assertEqual(unpack(BODY)['xp'], 75)
        self.assertEqual(unpack(BODY)['rev'], 123)
    def test_duplicate(self):
        self.assertEqual(self.apply(BODY), 0)
        self.assertEqual(self.apply(BODY), 1)
        self.assertFalse(os.path.exists(self.path + '.b'))
    def test_bad_auth(self):
        self.assertEqual(self.apply(BODY, bytes(16)), 6)
        self.assertIsNone(self.store.current)
    def test_old_conflict(self):
        self.assertEqual(self.apply(BODY), 0)
        self.assertEqual(self.apply(changed(122)), 2)
        self.assertEqual(self.apply(changed(123)), 3)
        self.assertEqual(self.apply(changed(profile=b'12345678')), 3)
    def test_rollback(self):
        self.apply(BODY)
        self.assertEqual(self.apply(changed(xp=74)), 4)
    def test_invalid_state(self):
        invalid = bytes([1, 3, 0, 0]) + BODY[4:]
        self.assertEqual(self.apply(invalid), 4)
    def test_restart(self):
        self.apply(BODY)
        self.apply(changed())
        self.assertEqual(SnapshotStore(KEY, self.path).current, changed())
    def test_recover_one_slot(self):
        self.apply(BODY)
        self.apply(changed())
        with open(self.path + '.b', 'wb') as f:
            f.write(b'bad')
        self.assertEqual(SnapshotStore(KEY, self.path).current, BODY)
    def test_both_invalid_fail_closed(self):
        for suffix in ('.a', '.b'):
            with open(self.path + suffix, 'wb') as f:
                f.write(b'bad')
        with self.assertRaises(OSError):
            SnapshotStore(KEY, self.path)
    def test_save_failure(self):
        self.apply(BODY)
        os.mkdir(self.path + '.b')
        self.assertEqual(self.apply(changed()), 5)
        self.assertEqual(self.store.current, BODY)

if __name__ == '__main__':
    unittest.main()
