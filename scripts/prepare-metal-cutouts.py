"""Build transparent WebP catalog cutouts from the local source photographs.

Requires numpy, Pillow, opencv-python and onnxruntime. Supply the local U2Net
ONNX model with --model. Original images are never overwritten.
"""
import argparse
import json
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort
from PIL import Image

# Open wire structures need their internal openings removed as well.
WIRE = {3, 4, 5, 6, 7, 8, 9, 12, 13, 19, 20, 21, 24, 25, 26, 27,
        28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42,
        43, 44, 45, 46, 47, 48, 50, 51, 52, 53, 56, 57, 58, 59, 60,
        61, 62, 64, 65, 66, 67, 68, 70, 71, 72, 73, 74, 75, 77, 78,
        83, 85, 86, 88, 89, 90, 91, 92, 99, 102, 104, 105, 110, 111,
        113, 116, 117, 118, 119, 41, 63, 69, 76}
LIT = {28, 29, 30, 32, 35, 39, 47, 50, 51, 52, 53, 61, 62, 64, 66,
       71, 77, 78, 86, 89, 90, 91, 92, 116, 117, 118, 119}
# People in these source photographs are outside the intended sculpture.
EXCLUDE = {
    3: [(0.34, 0.53, 0.70, 0.94)],
    12: [(0.00, 0.21, 0.27, 0.96)],
    20: [(0.72, 0.22, 1.00, 0.95)],
    71: [(0.68, 0.20, 1.00, 0.95)],
    73: [(0.44, 0.49, 0.76, 0.96)],
    83: [(0.07, 0.39, 0.37, 0.90)],
    85: [(0.34, 0.22, 0.66, 0.87)],
    89: [(0.32, 0.37, 0.72, 0.91)],
}


def session_for(model):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 4
    return ort.InferenceSession(str(model), sess_options=options, providers=['CPUExecutionProvider'])


def predict(session, rgb):
    height, width = rgb.shape[:2]
    shape = session.get_inputs()[0].shape
    pixels = cv2.resize(rgb, (shape[3], shape[2]), interpolation=cv2.INTER_AREA).astype(np.float32)
    pixels /= max(float(pixels.max()), 1)
    pixels = (pixels - np.array([.485, .456, .406], np.float32)) / np.array([.229, .224, .225], np.float32)
    tensor = np.ascontiguousarray(pixels.transpose(2, 0, 1)[None])
    mask = session.run([session.get_outputs()[0].name], {session.get_inputs()[0].name: tensor})[0][0, 0]
    mask = (mask - mask.min()) / max(float(mask.max() - mask.min()), 1e-8)
    return cv2.resize(mask, (width, height), interpolation=cv2.INTER_LINEAR)


def guided_mask(gray, mask):
    guide = gray.astype(np.float32) / 255
    mean = lambda x: cv2.boxFilter(x, -1, (13, 13), normalize=True)
    mi, mp = mean(guide), mean(mask)
    a = (mean(guide * mask) - mi * mp) / (mean(guide * guide) - mi * mi + .001)
    b = mp - a * mi
    return np.clip(mean(a) * guide + mean(b), 0, 1)


def bright_ridges(gray):
    """Prefer thin bright lines over broad textured workshop surfaces."""
    gray = gray.astype(np.float32)
    def ridge(sigma):
        blurred = cv2.GaussianBlur(gray, (0, 0), sigma)
        xx = cv2.Sobel(blurred, cv2.CV_32F, 2, 0, ksize=3) / 4
        yy = cv2.Sobel(blurred, cv2.CV_32F, 0, 2, ksize=3) / 4
        xy = cv2.Sobel(blurred, cv2.CV_32F, 1, 1, ksize=3) / 4
        delta = np.sqrt((xx-yy)**2 + 4*xy**2)
        low, high = (xx+yy-delta)/2, (xx+yy+delta)/2
        return np.maximum(0, -low - np.abs(high)*.7)
    return np.maximum(ridge(1), ridge(2)*1.5)


def remove_specks(alpha, wire):
    binary = np.uint8(alpha > .32)
    joined = cv2.dilate(binary, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    count, labels, stats, _ = cv2.connectedComponentsWithStats(joined, 8)
    if count <= 1:
        return alpha
    areas = stats[1:, cv2.CC_STAT_AREA]
    threshold = max(30, float(areas.max()) * (.008 if wire else .018))
    keep = np.zeros(count, np.uint8)
    keep[1:] = np.uint8(areas >= threshold)
    support = cv2.dilate(keep[labels], np.ones((5, 5), np.uint8))
    return alpha * support


def extract(rgb, mask, page):
    h, w = mask.shape
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    if page in WIRE:
        # Local contrast retains slender rods while suppressing the scenery
        # visible through the sculpture. The model mask limits the search area.
        kernel = 23 if page in {20, 72, 73, 83, 85} else 9
        top = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT,
                              cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (kernel, kernel))).astype(np.float32)
        gate = np.clip((mask - .40) / .30, 0, 1)
        if page in {20, 72, 73, 83, 85}:
            gate = np.zeros_like(mask)
            if page == 20:
                outline = [(.13,.22),(.15,.11),(.22,.04),(.28,.04),(.23,.18),
                           (.43,.19),(.62,.13),(.76,.15),(.72,.30),(.61,.43),
                           (.49,.53),(.47,.59),(.52,.63),(.44,.67),(.49,.77),
                           (.47,.81),(0,.83),(0,.28)]
                cv2.fillPoly(gate, [np.array([(int(x*w),int(y*h)) for x,y in outline], np.int32)], 1)
            elif page == 72:
                points = [(0,.18),(.90,.12),(.96,.36),(.82,.59),(.70,.73),(0,.73)]
                cv2.fillPoly(gate, [np.array([(int(x*w),int(y*h)) for x,y in points], np.int32)], 1)
            elif page == 73:
                outline = [(.22,.035),(.34,.04),(.35,.12),(.25,.13),(.23,.18),
                           (.20,.39),(.22,.49),(.22,.57),(.22,.90),(.17,.90),
                           (.16,.60),(.14,.60),(.14,.89),(.10,.89),(.10,.59),
                           (0,.57),(0,.38),(.08,.30),(.15,.16),(.18,.06)]
                cv2.fillPoly(gate, [np.array([(int(x*w),int(y*h)) for x,y in outline], np.int32)], 1)
            elif page == 83:
                # The white metal letter is a rectangular frame.
                segments = [((.09,.04),(.09,.89)),((.30,.04),(.30,.89)),
                            ((.09,.04),(.67,.04)),((.67,.04),(.67,.20)),
                            ((.09,.21),(.67,.21)),((.30,.31),(.67,.31)),
                            ((.67,.31),(.67,.45)),((.30,.45),(.67,.45)),
                            ((.09,.51),(.30,.51)),((.30,.64),(.66,.64)),
                            ((.66,.64),(.66,.89)),((.09,.80),(.66,.80)),
                            ((.09,.89),(.66,.89))]
                for (x1,y1),(x2,y2) in segments:
                    cv2.line(gate, (int(x1*w),int(y1*h)), (int(x2*w),int(y2*h)), 1, max(12,int(w*.025)))
            else:
                cv2.ellipse(gate, (int(.44*w),int(.47*h)), (int(.49*w),int(.42*h)), 0, 0, 360, 1, -1)
        if page in {3, 12}:
            # The source contains a person in front of the peacock. The model
            # otherwise selects the person and discards much of the metal fan.
            gate = np.zeros_like(mask)
            center = (.54, .42) if page == 3 else (.57, .51)
            radius = (.43, .39) if page == 3 else (.44, .43)
            cv2.ellipse(gate, (int(center[0]*w), int(center[1]*h)),
                        (int(radius[0]*w), int(radius[1]*h)), 0, 0, 360, 1, -1)
            cv2.ellipse(gate, (int(.68*w), int(.59*h)), (int(.19*w), int(.25*h)), 0, 0, 360, 1, -1)
        alpha = np.clip((top - 4) / 20, 0, 1) * gate
        if page in {20, 73, 83}:
            alpha = np.maximum(alpha, np.clip((gray.astype(np.float32)-100)/95, 0, 1) * gate)
        if page == 72:
            ridge = bright_ridges(gray)
            gate[:int(.3*h), int(.88*w):] = 0
            alpha = np.clip((ridge-2)/9, 0, 1) * gate
            # Only the narrow legs extend onto the textured floor.
            floor = np.zeros_like(gate)
            for x in [.02,.10,.26,.34,.49,.62,.75]:
                cv2.rectangle(floor, (int((x-.018)*w),int(.62*h)),
                              (int((x+.018)*w),int(.73*h)), 1, -1)
            alpha[int(.62*h):] *= floor[int(.62*h):]
        if page == 73:
            alpha[:int(.065*h), :int(.20*w)] = 0
        if page in {3, 12}:
            alpha = np.maximum(alpha, np.clip((gray.astype(np.float32) - 70) / 90, 0, 1) * gate)
        if page in LIT:
            high, low = rgb.max(axis=2).astype(np.float32), rgb.min(axis=2).astype(np.float32)
            colored = np.clip((high - low - 18) / 55, 0, 1) * np.clip((high - 55) / 100, 0, 1)
            alpha = np.maximum(alpha, colored * gate)
        if page == 25:
            # Remove the wooden pallet beneath the wire bear.
            r, g, b = [rgb[:, :, i].astype(np.float32) for i in range(3)]
            wood = (r > g * 1.12) & (g > b * 1.10) & (r > 55)
            alpha[int(h * .67):][wood[int(h * .67):]] = 0
            rails = np.zeros_like(gray)
            for start, end in [((.01,.738),(.668,.820)), ((.01,.738),(.227,.688))]:
                cv2.line(rails, (int(start[0]*w), int(start[1]*h)),
                         (int(end[0]*w), int(end[1]*h)), 1, max(5, int(w*.009)))
            pallet = np.zeros_like(gray, dtype=bool)
            pallet[int(h*.72):int(h*.84), :int(w*.53)] = True
            alpha[pallet & (rails == 0)] = 0
    else:
        refined = guided_mask(gray, mask)
        alpha = np.clip((refined - .44) / .34, 0, 1)

    if page == 3:
        person = [( .44,.50),(.51,.49),(.55,.54),(.54,.57),(.60,.59),
                  (.66,.65),(.70,.77),(.70,.83),(.65,.85),(.60,.82),
                  (.58,.85),(.54,.92),(.49,.92),(.48,.88),(.42,.88),
                  (.34,.98),(.27,.99),(.26,.94),(.35,.82),(.38,.74),
                  (.40,.63),(.44,.58),(.43,.56)]
        polygon = np.array([(int(x*w), int(y*h)) for x,y in person], np.int32)
        cv2.fillPoly(alpha, [polygon], 0)
    if page == 12:
        alpha[:, :int(w*.19)] = 0
    if page in {20, 85, 89}:
        # Follow the people rather than cutting a rectangle through the frame.
        outlines = {
            20: [(.65,.25),(.74,.25),(.77,.32),(.84,.35),(.87,.46),(.86,.56),
                 (.92,.85),(.95,.89),(.84,.89),(.76,.67),(.73,.88),(.65,.89),
                 (.65,.64),(.61,.55),(.61,.40)],
            85: [(.37,.28),(.44,.27),(.47,.35),(.50,.37),(.52,.47),(.53,.57),
                 (.52,.75),(.45,.80),(.36,.79),(.34,.66),(.33,.51),(.31,.43),(.35,.35)],
            89: [(.36,.50),(.42,.49),(.45,.52),(.50,.50),(.54,.54),(.54,.68),
                 (.52,.76),(.47,.76),(.45,.70),(.43,.76),(.35,.76),(.33,.65),(.33,.55)]
        }
        polygon = np.array([(int(x*w), int(y*h)) for x,y in outlines[page]], np.int32)
        cv2.fillPoly(alpha, [polygon], 0)
    for x1, y1, x2, y2 in ([] if page in {3, 12, 20, 73, 83, 85, 89} else EXCLUDE.get(page, [])):
        alpha[int(y1*h):int(y2*h), int(x1*w):int(x2*w)] = 0
    # Remove page-number overlays and colored document borders.
    alpha[int(h*.94):, :int(w*.10)] = 0
    alpha[int(h*.94):, int(w*.90):] = 0
    if page in {27, 28, 29, 30}:
        alpha[:, :int(w*.075)] = 0
    return remove_specks(alpha, page in WIRE)


def canvas(rgb, alpha):
    mask = np.uint8(np.clip(alpha * 255, 0, 255))
    ys, xs = np.where(mask > 45)
    if not len(xs):
        raise ValueError('Empty cutout')
    x1, x2 = max(0, xs.min()-5), min(mask.shape[1], xs.max()+6)
    y1, y2 = max(0, ys.min()-5), min(mask.shape[0], ys.max()+6)
    rgba = Image.fromarray(np.dstack((rgb, mask))[y1:y2, x1:x2], 'RGBA')
    rgba.thumbnail((704, 504), Image.Resampling.LANCZOS)
    # Enlarge small subjects to use the same proportion of each card.
    factor = min(704 / rgba.width, 504 / rgba.height)
    rgba = rgba.resize((round(rgba.width*factor), round(rgba.height*factor)), Image.Resampling.LANCZOS)
    out = Image.new('RGBA', (800, 600))
    out.alpha_composite(rgba, ((800-rgba.width)//2, (600-rgba.height)//2))
    return out


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--model', type=Path, default=Path.home()/'.u2net'/'u2net.onnx')
    parser.add_argument('--output-dir', type=Path, default=Path('public/images/metal-cutouts'))
    parser.add_argument('--pages', type=int, nargs='+')
    args = parser.parse_args()
    items = json.loads(Path('src/data/metal-catalog.json').read_text(encoding='utf8'))
    args.output_dir.mkdir(parents=True, exist_ok=True)
    session = session_for(args.model)
    for item in items:
        page = item['sourcePage']
        if args.pages and page not in args.pages:
            continue
        source = Path('public') / item['image'].lstrip('/')
        rgb = np.asarray(Image.open(source).convert('RGB'))
        alpha = extract(rgb, predict(session, rgb), page)
        if page in WIRE and page not in LIT:
            # Silver wires need contrast on the light catalog surface.
            rgb = np.uint8(np.clip(rgb.astype(np.float32)*.72 + 3, 0, 255))
        output = canvas(rgb, alpha)
        output.save(args.output_dir / source.name, 'WEBP', quality=92, method=5, exact=True)
        print(f'{page}: {source.name}', flush=True)


if __name__ == '__main__':
    main()
