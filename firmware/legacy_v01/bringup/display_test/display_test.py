"""H02 display test for the KAC 240x320 ST7789V2 module on ESP32-S3."""

import framebuf
import struct
from machine import Pin, SPI
from time import sleep_ms


WIDTH = 240
HEIGHT = 320

# Portrait RGB565 configuration from the KAC module's STM32 example.
PANEL_SETTINGS = (
    (0x36, b"\x00"),
    (0x3A, b"\x05"),
    (0xB2, b"\x0c\x0c\x00\x33\x33"),
    (0xB7, b"\x35"),
    (0xBB, b"\x32"),
    (0xC2, b"\x01"),
    (0xC3, b"\x15"),
    (0xC4, b"\x20"),
    (0xC6, b"\x0f"),
    (0xD0, b"\xa4\xa1"),
    (0xE0, b"\xd0\x08\x0e\x09\x09\x05\x31\x33\x48\x17\x14\x15\x31\x34"),
    (0xE1, b"\xd0\x08\x0e\x09\x09\x15\x31\x33\x48\x17\x14\x15\x31\x34"),
)


def framebuffer_color(rgb565):
    # The framebuffer is little-endian. The panel receives the high byte first.
    return ((rgb565 & 0xFF) << 8) | (rgb565 >> 8)


class Display:
    def __init__(self):
        self.cs = Pin(10, Pin.OUT, value=1)
        self.dc = Pin(9, Pin.OUT, value=0)
        reset = Pin(14, Pin.OUT, value=0)
        self.spi = SPI(2, baudrate=10_000_000, polarity=0, phase=0,
                       sck=Pin(12), mosi=Pin(11), miso=None)
        sleep_ms(100)
        reset.value(1)
        sleep_ms(200)

        self.command(0x11)  # Sleep out
        sleep_ms(120)
        for command, data in PANEL_SETTINGS:
            self.command(command, data)
        self.command(0x21)  # Display inversion, as set by the vendor example
        self.command(0x29)  # Display on

    def command(self, command, data=None):
        if isinstance(command, int):
            command = bytes((command,))
        self.cs.value(0)
        try:
            self.dc.value(0)
            self.spi.write(command)
            if data is not None:
                self.dc.value(1)
                self.spi.write(data)
        finally:
            self.cs.value(1)

    def show(self, pixels):
        self.show_rows(0, HEIGHT, pixels)

    def show_rows(self, top, rows, pixels):
        self.set_rows(top, rows)
        self.write_pixels(pixels)

    def set_rows(self, top, rows):
        self.command(0x2A, struct.pack(">HH", 0, WIDTH - 1))
        self.command(0x2B, struct.pack(">HH", top, top + rows - 1))

    def write_pixels(self, pixels):
        # RAMWR starts at the beginning of the configured window.
        self.command(b"\x2c", pixels)


def main():
    display = Display()
    pixels = bytearray(WIDTH * HEIGHT * 2)
    frame = framebuf.FrameBuffer(pixels, WIDTH, HEIGHT, framebuf.RGB565)
    white = framebuffer_color(0xFFFF)

    for name, rgb565 in (("RED", 0xF800), ("GREEN", 0x07E0),
                         ("BLUE", 0x001F), ("WHITE", 0xFFFF), ("BLACK", 0x0000)):
        print("H02 color:", name)
        frame.fill(framebuffer_color(rgb565))
        display.show(pixels)
        sleep_ms(1000)

    frame.rect(0, 0, WIDTH, HEIGHT, white)
    frame.text("0,0", 8, 8, white)
    frame.text("239,0", WIDTH - 48, 8, white)
    frame.text("0,319", 8, HEIGHT - 16, white)
    frame.text("239,319", WIDTH - 64, HEIGHT - 16, white)
    frame.text("TOP", 108, 111, white)
    frame.line(120, 130, 120, 190, white)
    frame.line(120, 130, 105, 145, white)
    frame.line(120, 130, 135, 145, white)
    display.show(pixels)
    print("H02 pattern ready. Check the border, corners, and upward arrow.")


if __name__ == "__main__":
    main()
