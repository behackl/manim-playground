r"""Lorenz attractor

A simple model of the weather, drawn as 60,000 points. Their color
is their speed:

$$\dot x = 10\,(y - x), \quad \dot y = x\,(\rho - z) - y, \quad \dot z = x y - \tfrac{8}{3} z$$

*What happens for $\rho$ below 24?*
"""

# Prototype: PointCloud and ValueColors are not in Manim yet, and may change.
from manim import *

rho = 28  # @slider(10, 40, label="ρ")


class Lorenz(ThreeDScene):
    def construct(self):
        self.set_camera_orientation(phi=72 * DEGREES, theta=-60 * DEGREES)
        paths, steps, dt = 60, 1000, 0.01
        p = np.random.default_rng(1).normal([1, 1, rho - 1], 6, (paths, 3))

        def velocity(p):
            x, y, z = p.T
            return np.c_[10 * (y - x), x * (rho - z) - y, x * y - 8 / 3 * z]

        points, speeds = [], []
        for step in range(steps + 200):
            k = velocity(p + velocity(p) * dt / 2)
            p = p + k * dt
            if step >= 200:  # by then, all paths are on the attractor
                points.append(p)
                speeds.append(np.linalg.norm(k, axis=1))
        points, speeds = np.concatenate(points), np.concatenate(speeds)

        cloud = PointCloud(
            (points - [0, 0, rho - 3]) * 0.13, size=0.022, values=speeds,
            value_colors=ValueColors([PURPLE, PINK, ORANGE, YELLOW], domain=(0, 200)),
        )
        self.play(FadeIn(cloud))
        self.begin_ambient_camera_rotation(rate=0.6)
        self.wait(6)
