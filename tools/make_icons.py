"""Draw the app icon (white dumbbell on blue) with the Python standard library only."""
import pathlib, struct, zlib

OUT = pathlib.Path(__file__).resolve().parent.parent / "docs" / "icons"
BG, FG = (27, 100, 190), (255, 255, 255)
# x, y, width, height, corner radius, as fractions of the icon size
SHAPES = [(.28, .465, .44, .07, 0), (.27, .31, .09, .38, .03), (.64, .31, .09, .38, .03),
          (.18, .38, .07, .24, .025), (.75, .38, .07, .24, .025)]

def inside(px, py):
    for x, y, w, h, r in SHAPES:
        dx = max(x + r - px, px - (x + w - r), 0)
        dy = max(y + r - py, py - (y + h - r), 0)
        if x <= px <= x + w and y <= py <= y + h and dx * dx + dy * dy <= r * r + 1e-12:
            return True
    return False

def draw(size, name, ss=4):
    rows = bytearray()
    for j in range(size):
        rows.append(0)
        for i in range(size):
            hits = sum(inside((i + (a + .5) / ss) / size, (j + (b + .5) / ss) / size)
                       for a in range(ss) for b in range(ss)) / ss ** 2
            rows += bytes(round(b + (f - b) * hits) for b, f in zip(BG, FG))
    chunk = lambda t, d: struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
    (OUT / name).write_bytes(b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
                             + chunk(b"IDAT", zlib.compress(bytes(rows), 9)) + chunk(b"IEND", b""))

for size, name in [(180, "apple-touch-icon.png"), (192, "icon-192.png"), (512, "icon-512.png")]:
    draw(size, name)
