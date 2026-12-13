"""Measure letter-vs-plate contrast (WCAG ratio) on the flat faces, at full res and at display size."""
import numpy as np, sys
from PIL import Image, ImageFilter
im = Image.open('/home/claude/work/plates/plates_row.png').convert('RGBA')
mk = Image.open('/home/claude/work/plates/plates_mask.png').convert('L')
def rl(rgb):  # relative luminance from sRGB 0..1
    c = np.where(rgb <= 0.04045, rgb / 12.92, ((rgb + 0.055) / 1.055) ** 2.4)
    return c @ np.array([0.2126, 0.7152, 0.0722])
def measure(img, mask, er):
    a = np.asarray(img).astype(float) / 255; m = np.asarray(mask).astype(float) / 255
    tm = np.asarray(mask.filter(ImageFilter.MinFilter(er))).astype(float) / 255 > 0.9           # letter faces (eroded)
    pm = (np.asarray(mask.filter(ImageFilter.MaxFilter(er * 2 + 1))).astype(float) / 255 < 0.1) & (a[..., 3] > 0.99)  # plate face away from type
    pa = np.asarray(Image.fromarray((a[..., 3] > 0.99).astype(np.uint8) * 255).filter(ImageFilter.MinFilter(er * 2 + 1))) > 0
    pm &= pa
    L_t = rl(a[..., :3][tm]); L_p = rl(a[..., :3][pm])
    lt, lp = np.median(L_t), np.median(L_p)
    hi, lo = max(lt, lp), min(lt, lp)
    return lt, lp, (hi + 0.05) / (lo + 0.05), np.percentile(L_p, 10), np.percentile(L_p, 90)
lt, lp, cr, p10, p90 = measure(im, mk, 5)
print(f'full res: type L={lt:.3f} plate L={lp:.3f} (plate 10-90%: {p10:.3f}-{p90:.3f})  contrast {cr:.2f}:1')
# display size: 34 px tall (17 css px @2x)
bb = im.getbbox(); s = 34 / (bb[3] - bb[1])
sm = im.crop(bb).resize((round((bb[2] - bb[0]) * s), 34), Image.LANCZOS); mm = mk.crop(bb).resize(sm.size, Image.LANCZOS)
lt, lp, cr, p10, p90 = measure(sm, mm, 1)
print(f'display (17px@2x): type L={lt:.3f} plate L={lp:.3f}  contrast {cr:.2f}:1')
