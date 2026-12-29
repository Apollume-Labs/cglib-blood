"""Compares the Blood command line tool with OpenCV. Usage:
compare_with_opencv.py CGLIB_BINARY PHOTO_FOLDER [COUNT] [--check]

COUNT is the number of computed photos for each row. With --check it fails when the results get worse than the limits."""
import glob
import json
import os

os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")

import subprocess
import sys
import tempfile
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import cv2
import numpy as np

from render import board_points, project, random_pose, render

NAMES = ["fx", "fy", "cx", "cy", "k1", "k2", "p1", "p2", "k3"]
TIGHT = (cv2.TERM_CRITERIA_EPS + cv2.TERM_CRITERIA_COUNT, 1000, 1e-15)


def tool(binary, *args):
    return subprocess.run([binary, *map(str, args)], capture_output=True, text=True)


def corners(binary, cols, rows, files):
    found = {}
    for line in tool(binary, "corners", cols, rows, 1, *files).stdout.splitlines():
        if line:
            name, x, y = line.rsplit(" ", 2)
            found.setdefault(name, []).append((float(x), float(y)))
    return {k: np.array(v) for k, v in found.items()}


def opencv_corners(path, cols, rows, window):
    img = cv2.imread(path, 0)
    if window == "SB":
        ok, c = cv2.findChessboardCornersSB(img, (cols, rows), None, cv2.CALIB_CB_ACCURACY)
        return c.reshape(-1, 2).astype(float) if ok else None
    ok, c = cv2.findChessboardCorners(img, (cols, rows), None)
    if not ok:
        return None
    return cv2.cornerSubPix(img, c, (window, window), (-1, -1), (3, 100, 1e-4)).reshape(-1, 2).astype(float)


def opencv_camera(views, cols, rows, size):
    obj = np.c_[board_points(cols, rows), np.zeros(cols * rows)].astype(np.float32)
    views = [v.astype(np.float32).reshape(-1, 1, 2) for v in views]
    rms, K, d, _, _ = cv2.calibrateCamera([obj] * len(views), views, size, None, None, criteria=TIGHT)
    return rms, np.r_[K[0, 0], K[1, 1], K[0, 2], K[1, 2], d.ravel()[:5]]


def show(label, rms, cam):
    print(f"  {label:34s} rms {rms:.4f}  " + " ".join(f"{n} {v:.4f}" for n, v in zip(NAMES, cam)))


def real_photos(binary, folder):
    problems = []
    print("REAL PHOTOS (OpenCV samples, 9x6 inner corners, 640x480)")
    for side in ("left", "right"):
        files = sorted(glob.glob(f"{folder}/{side}[0-9][0-9].jpg"))
        ours = json.loads(tool(binary, 9, 6, 1, *files).stdout)
        cam = np.array([ours[n] for n in NAMES])
        found = corners(binary, 9, 6, files)
        print(f" {side}: Blood found {len(found)} of {len(files)} boards")
        show("Blood corners, Blood math", ours["rms"], cam)
        rms, other = opencv_camera([found[f] for f in files if f in found], 9, 6, (640, 480))
        show("Blood corners, OpenCV math", rms, other)
        pixels, lens = np.abs(cam - other)[:4].max(), np.abs(cam - other)[4:].max()
        print(f"  largest difference in the math: focal and centre {pixels:.2e} px, lens {lens:.2e}")
        if not files or len(found) < len(files):
            problems.append(f"{side}: board found in {len(found)} of {len(files)} photos")
        if not (pixels < 0.001 and lens < 0.0001):
            problems.append(f"{side}: the math differs from OpenCV")
        for window in (11, 5, "SB"):
            views = [opencv_corners(f, 9, 6, window) for f in files]
            good = [v for v in views if v is not None]
            show(f"OpenCV corners {window}, found {len(good)}", *opencv_camera(good, 9, 6, (640, 480)))
    return problems


CASES = [
    # name, size, focal, cols, rows, distance in squares, blur, noise, light
    ("clean", (640, 480), 600, 9, 6, 15, 0.6, 1, 0.0),
    ("noisy", (640, 480), 600, 9, 6, 15, 0.8, 8, 0.0),
    ("blurred", (640, 480), 600, 9, 6, 15, 2.5, 2, 0.0),
    ("far away", (640, 480), 600, 9, 6, 32, 0.6, 2, 0.0),
    ("uneven light", (640, 480), 600, 8, 5, 14, 0.8, 3, 1.2),
    ("square board 7x7", (640, 480), 600, 7, 7, 15, 0.8, 3, 0.0),
    ("large photo", (2400, 1800), 2300, 9, 6, 15, 1.5, 4, 0.0),
]

# The largest mean error in pixels that --check accepts, about a third above the measured one.
LIMITS = {
    "clean": 0.025, "noisy": 0.09, "blurred": 0.05, "far away": 0.045, "uneven light": 0.05,
    "square board 7x7": 0.035, "large photo": 0.07,
}


def same_order(found, truth, cols, rows):
    """The board looks the same from some sides, so the reading order that fits best is compared."""
    g = found.reshape(rows, cols, 2)
    ways = [g, g[::-1, ::-1]]
    if cols == rows:
        ways += [np.rot90(g), np.rot90(g, 3)]
    return min((np.linalg.norm(w.reshape(-1, 2) - truth, axis=1) for w in ways), key=lambda e: e.max())


def one_case(binary, count, case):
    name, size, f, cols, rows, far, blur, noise, light = case
    cv2.setNumThreads(1)
    if size[0] > 1000:
        count = max(1, count // 3)  # these take OpenCV about a second each
    rng = np.random.default_rng(7)
    cam = [f, f * 1.01, size[0] / 2 + 5, size[1] / 2 - 7, -0.2, 0.05, 0.001, -0.0005, 0.0]
    lines, problems = [], []
    with tempfile.TemporaryDirectory() as folder:
        truth = {}
        while len(truth) < count:
            rvec, t = random_pose(rng, cols, rows, far)
            border = project(cam, rvec, t, np.array([[-1, -1], [cols, -1], [cols, rows], [-1, rows]], float))
            if border.min() < 8 or (border[:, 0] > size[0] - 9).any() or (border[:, 1] > size[1] - 9).any():
                continue
            path = f"{folder}/{len(truth):03d}.png"
            over = 2 if size[0] > 1000 else 4
            cv2.imwrite(path, render(cam, rvec, t, cols, rows, size, blur, noise, rng, light, over=over))
            truth[path] = project(cam, rvec, t, board_points(cols, rows))
        files = list(truth)
        finders = {"Blood": corners(binary, cols, rows, files)}
        for window in (5, "SB"):
            finders[f"OpenCV {window}"] = {p: c for p in files if (c := opencv_corners(p, cols, rows, window)) is not None}
        for label, found in finders.items():
            errors = [same_order(found[p], truth[p], cols, rows) for p in found]
            right = [e for e in errors if e.max() <= 2]
            e = np.concatenate(right) if right else np.array([np.nan])
            lines.append(f"  {name:18s} {label:10s} {len(found):3d}/{count} {len(errors) - len(right):3d}   {e.mean():8.4f}   {e.max():8.4f}")
            if label == "Blood" and not (len(right) == count and e.mean() <= LIMITS[name]):
                problems.append(f"{name}: {len(right)} of {count} boards right, mean error {e.mean():.4f} px, limit {LIMITS[name]}")
    return lines, problems


def computed_photos(binary, count):
    problems = []
    print(f"\nCOMPUTED PHOTOS ({count} for each row, a third of that for large photos; the exact corners are known)")
    print("  a board counts as wrong when one corner is more than 2 px off")
    print(f"  {'case':18s} {'finder':10s} found wrong  mean error  largest error (px)")
    with ProcessPoolExecutor(mp_context=get_context("spawn")) as pool:
        for lines, bad in pool.map(one_case, [binary] * len(CASES), [count] * len(CASES), CASES):
            print("\n".join(lines), flush=True)
            problems += bad
    return problems


if __name__ == "__main__":
    args = [a for a in sys.argv[1:] if a != "--check"]
    binary, folder = map(os.path.abspath, args[:2])
    problems = real_photos(binary, folder) + computed_photos(binary, int(args[2]) if len(args) > 2 else 20)
    if "--check" in sys.argv:
        print("\nLIMITS:", "; ".join(problems) or "ok")
        sys.exit(1 if problems else 0)
