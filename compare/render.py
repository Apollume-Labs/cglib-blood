"""Renders photos of a board from a known camera, so that the exact corner positions are known."""
import cv2
import numpy as np
from scipy.interpolate import RectBivariateSpline


def project(cam, rvec, tvec, xy):
    K = np.array([[cam[0], 0, cam[2]], [0, cam[1], cam[3]], [0, 0, 1.0]])
    pts = np.c_[xy, np.zeros(len(xy))].astype(float)
    return cv2.projectPoints(pts, rvec, tvec, K, np.array(cam[4:]))[0].reshape(-1, 2)


def board_points(cols, rows):
    return np.array([[c, r] for r in range(rows) for c in range(cols)], float)


def render(cam, rvec, tvec, cols, rows, size, blur, noise, rng, light=0.0, texture=40.0, over=4):
    """`over` samples per pixel side are averaged. The board has a white border one square wide."""
    w, h = size
    K = np.array([[cam[0], 0, cam[2]], [0, cam[1], cam[3]], [0, 0, 1.0]])
    R = cv2.Rodrigues(np.array(rvec, float))[0]
    H = np.linalg.inv(np.c_[R[:, 0], R[:, 1], np.array(tvec, float)])
    total = np.zeros((h, w))
    # The lens is smooth, so it is solved on every 16th pixel and interpolated between them.
    gx, gy = np.arange(-16, w + 32, 16.0), np.arange(-16, h + 32, 16.0)
    p = np.stack(np.meshgrid(gx, gy), 2).reshape(-1, 1, 2)
    u = cv2.undistortPoints(p, K, np.array(cam[4:]), criteria=(3, 60, 1e-12)).reshape(len(gy), len(gx), 2)
    lens = [RectBivariateSpline(gy, gx, u[:, :, k]) for k in range(2)]
    ix = np.tile(np.arange(w), h)
    iy = np.repeat(np.arange(h), w)
    for j in range(over):
        for i in range(over):
            sx, sy = np.arange(w) + (i + 0.5) / over - 0.5, np.arange(h) + (j + 0.5) / over - 0.5
            u = np.stack([f(sy, sx).ravel() for f in lens], 1)
            q = np.c_[u, np.ones(len(u))] @ H.T
            X, Y = q[:, 0] / q[:, 2], q[:, 1] / q[:, 2]
            a, b = np.floor(X).astype(int), np.floor(Y).astype(int)
            squares = (a >= -1) & (a < cols) & (b >= -1) & (b < rows)
            paper = (X >= -2) & (X < cols + 1) & (Y >= -2) & (Y < rows + 1) & (q[:, 2] > 0)
            back = 110 + texture * np.sin(ix / 9.0) * np.cos(iy / 13.0)
            v = np.where(paper, 215.0, back)
            v = np.where(paper & squares & ((a + b) % 2 == 0), 35.0, v)
            total += v.reshape(h, w)
    img = total / over**2
    img *= 1.0 + light * (np.arange(w)[None, :] / w - 0.5)
    if blur > 0:
        img = cv2.GaussianBlur(img, (0, 0), blur)
    img += rng.normal(0, noise, img.shape)
    return np.clip(np.round(img), 0, 255).astype(np.uint8)


def random_pose(rng, cols, rows, far):
    """A tilted pose with the middle of the board near the middle of the image."""
    axis = rng.normal(size=2)
    axis /= np.linalg.norm(axis)
    tilt = np.radians(rng.uniform(5, 45)) * axis
    R = cv2.Rodrigues(np.array([tilt[0], tilt[1], 0.0]))[0] @ cv2.Rodrigues(np.array([0, 0, rng.uniform(-np.pi, np.pi)]))[0]
    mid = np.array([(cols - 1) / 2, (rows - 1) / 2, 0.0])
    t = np.array([rng.uniform(-0.12, 0.12) * far, rng.uniform(-0.08, 0.08) * far, far]) - R @ mid
    return cv2.Rodrigues(R)[0].ravel(), t
