from pathlib import Path

from PIL import Image, ImageDraw


ASSET_DIR = Path(__file__).resolve().parents[1] / "assets"


def draw_icon(size):
    scale = size / 128
    image = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)

    def xy(values):
        return tuple(round(value * scale) for value in values)

    def width(value):
        return max(1, round(value * scale))

    draw.rounded_rectangle(xy((0, 0, 128, 128)), radius=width(24), fill=(22, 119, 232, 255))
    draw.ellipse(xy((88, 14, 116, 42)), fill=(56, 189, 248, 90))

    if size <= 16:
        draw.rounded_rectangle(xy((27, 20, 100, 111)), radius=width(10), fill=(245, 250, 255, 255))
        draw.line([xy((42, 42)), xy((74, 42))], fill=(92, 139, 190, 255), width=width(8))
        draw.line([xy((42, 61)), xy((69, 61))], fill=(92, 139, 190, 255), width=width(8))
        draw.line([xy((42, 80)), xy((56, 80))], fill=(245, 158, 11, 255), width=width(8))
        draw.line([xy((62, 82)), xy((77, 97)), xy((104, 60))], fill=(255, 255, 255, 255), width=width(13))
        draw.line([xy((62, 82)), xy((77, 97)), xy((104, 60))], fill=(22, 163, 74, 255), width=width(8))
        return image

    draw.rounded_rectangle(xy((27, 25, 98, 111)), radius=width(9), fill=(11, 75, 165, 70))
    draw.rounded_rectangle(xy((24, 21, 97, 108)), radius=width(9), fill=(247, 251, 255, 255))

    for y, x2 in [(34, 81), (48, 73), (62, 62)]:
        draw.line([xy((39, y)), xy((x2, y))], fill=(122, 167, 217, 255), width=width(6))

    draw.line([xy((39, 81)), xy((57, 81))], fill=(245, 158, 11, 255), width=width(6))
    draw.line([xy((58, 75)), xy((75, 92)), xy((110, 52))], fill=(255, 255, 255, 255), width=width(15))
    draw.line([xy((58, 75)), xy((75, 92)), xy((110, 52))], fill=(22, 163, 74, 255), width=width(9))
    return image


def main():
    ASSET_DIR.mkdir(exist_ok=True)
    for size in (16, 32, 48, 128):
        draw_icon(size).save(ASSET_DIR / f"icon-{size}.png")


if __name__ == "__main__":
    main()
