# -*- coding: utf-8 -*-
"""生成 16x16 像素风头部贴图 (PNG) 并导出 base64 data(供 file:// 直接加载)。
运行: python tools/gen_heads.py
输出: assets/heads/*.png  +  assets/heads/heads_data.js
"""
import os, base64, json
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "heads")
os.makedirs(OUT, exist_ok=True)
S = 16


def rect(img, x0, y0, x1, y1, color):
    for y in range(y0, y1 + 1):
        for x in range(x0, x1 + 1):
            if 0 <= x < S and 0 <= y < S:
                img.putpixel((x, y), color)


def px(img, x, y, color):
    if 0 <= x < S and 0 <= y < S:
        img.putpixel((x, y), color)


def base_head(fur, ear_in, muzzle):
    img = Image.new("RGBA", (S, S), fur + (255,))
    # 耳朵
    rect(img, 1, 0, 4, 4, fur + (255,))
    rect(img, 11, 0, 14, 4, fur + (255,))
    rect(img, 2, 1, 3, 3, ear_in + (255,))
    rect(img, 12, 1, 13, 3, ear_in + (255,))
    return img


def face(img, eye_y=6, muzzle_y=10):
    # 眼睛 2x2
    rect(img, 3, eye_y, 4, eye_y + 1, (250, 250, 250, 255))
    rect(img, 11, eye_y, 12, eye_y + 1, (250, 250, 250, 255))
    px(img, 4, eye_y + 1, (20, 20, 20, 255))
    px(img, 11, eye_y + 1, (20, 20, 20, 255))
    # 鼻/嘴区域浅色
    rect(img, 5, muzzle_y, 10, muzzle_y + 3, (245, 235, 225, 255))
    rect(img, 7, muzzle_y, 8, muzzle_y + 1, (60, 40, 45, 255))
    rect(img, 6, muzzle_y + 3, 9, muzzle_y + 3, (120, 80, 80, 255))
    # 胡须
    px(img, 2, muzzle_y + 1, (220, 220, 220, 255))
    px(img, 13, muzzle_y + 1, (220, 220, 220, 255))
    px(img, 2, muzzle_y + 2, (220, 220, 220, 255))
    px(img, 13, muzzle_y + 2, (220, 220, 220, 255))
    return img


def head_hajimi():
    # 哈基米: 橘白猫
    img = base_head((238, 168, 92), (255, 196, 168), (250, 240, 225))
    face(img)
    # 额头条纹
    for x in (6, 8, 10):
        px(img, x, 1, (200, 120, 60, 255)); px(img, x, 2, (200, 120, 60, 255))
    return img


def head_hasheli():
    # 哈猞猁: 深橘 + 耳尖黑簇 + 颊毛
    img = base_head((205, 132, 70), (255, 180, 140), (246, 232, 214))
    face(img)
    rect(img, 3, 0, 3, 1, (30, 26, 24, 255))
    rect(img, 13, 0, 13, 1, (30, 26, 24, 255))
    for x in (5, 7, 9, 11):
        px(img, x, 2, (150, 88, 44, 255))
    # 颊毛
    rect(img, 0, 9, 1, 12, (246, 232, 214, 255))
    rect(img, 14, 9, 15, 12, (246, 232, 214, 255))
    return img


def head_hajihu():
    # 哈基虎: 橘底黑纹白吻
    img = base_head((235, 150, 55), (255, 190, 150), (252, 248, 240))
    face(img)
    for y in (1, 3, 5):
        rect(img, 0, y, 2, y, (26, 22, 20, 255))
        rect(img, 13, y, 15, y, (26, 22, 20, 255))
    for x in (5, 8, 11):
        rect(img, x, 1, x, 4, (26, 22, 20, 255))
    rect(img, 0, 13, 15, 13, (26, 22, 20, 255))
    return img


def head_dog():
    # 大狗: 灰棕, 垂耳, 大吻
    img = Image.new("RGBA", (S, S), (150, 124, 104, 255))
    # 垂耳
    rect(img, 0, 2, 2, 8, (110, 88, 72, 255))
    rect(img, 13, 2, 15, 8, (110, 88, 72, 255))
    # 眼
    rect(img, 4, 5, 5, 6, (250, 250, 250, 255))
    rect(img, 10, 5, 11, 6, (250, 250, 250, 255))
    px(img, 5, 6, (20, 20, 20, 255)); px(img, 10, 6, (20, 20, 20, 255))
    # 吻部
    rect(img, 4, 9, 11, 14, (196, 172, 150, 255))
    rect(img, 7, 9, 8, 10, (40, 32, 30, 255))
    rect(img, 6, 12, 9, 12, (110, 80, 70, 255))
    rect(img, 5, 13, 10, 13, (110, 80, 70, 255))
    # 头顶斑纹
    rect(img, 7, 0, 8, 3, (128, 104, 86, 255))
    return img


HEADS = {
    "hajimi": head_hajimi,        # 一阶段 哈基米
    "hasheli": head_hasheli,      # 二阶段 哈猞猁
    "hajihu": head_hajihu,        # 三阶段 哈基虎
    "dog": head_dog,              # 大狗
}


def main():
    data = {}
    for name, fn in HEADS.items():
        img = fn()
        path = os.path.join(OUT, name + ".png")
        img.save(path)
        raw = open(path, "rb").read()
        data[name] = "data:image/png;base64," + base64.b64encode(raw).decode()
        print("wrote", path, len(raw), "bytes")
    js = "// 自动生成 (tools/gen_heads.py): 头部像素贴图, 内嵌 base64 以便 file:// 直接打开\n"
    js += "window.HEAD_TEXTURES = " + json.dumps(data, indent=1) + ";\n"
    open(os.path.join(OUT, "heads_data.js"), "w", encoding="utf-8").write(js)
    print("wrote heads_data.js")


if __name__ == "__main__":
    main()
