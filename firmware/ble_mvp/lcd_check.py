"""Manual REPL diagnostic for the H02 240 x 320 display."""

from time import sleep_ms
from display_test import Display, HEIGHT, WIDTH


def run(pattern='white'):
    """Repeat a white screen or five vertical bars until Ctrl+C."""
    if pattern == 'white':
        row = b'\xff\xff' * WIDTH
    elif pattern == 'bars':
        # 直接发送 RGB565 高字节在前的像素数据。
        colors = (b'\xf8\x00', b'\x07\xe0', b'\x00\x1f', b'\xff\xff', b'\x00\x00')
        row = b''.join([color * (WIDTH // 5) for color in colors])
    else:
        raise ValueError("Use 'white' or 'bars'")

    pixels = row * 8
    panel = Display()
    try:
        first = True
        while True:
            for top in range(0, HEIGHT, 8):
                panel.show_rows(top, 8, pixels)
            if first:
                print('LCD %s SPI frame sent. Check screen visually. Ctrl+C to stop.' % pattern)
                first = False
            sleep_ms(1000)
    except KeyboardInterrupt:
        pass
    finally:
        panel.spi.deinit()
