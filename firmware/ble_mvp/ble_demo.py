"""Run manually from REPL after backups; does not install an auto-start entry."""
import time
from fish_ble import FishPeripheral

def run(display=False):
    p = FishPeripheral()
    screen = None
    try:
        if display:
            from fish_display_demo import Display
            screen = Display()
        print('LEVI BLE ready; connect in WeChat')
        last = None
        frame = time.ticks_ms()
        while True:
            p.poll()
            state = p.state()
            stamp = None if state is None else state['rev']
            if stamp != last:
                print('synced: realm=%s xp=%s rev=%s' % (state['realm'], state['xp'], stamp))
                last = stamp
            now = time.ticks_ms()
            if screen is not None and time.ticks_diff(now, frame) >= 50:
                frame = now
                screen.draw(state)
            time.sleep_ms(5)
    finally:
        p.close()
