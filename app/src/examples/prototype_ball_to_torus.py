"""From a ball to a torus

10,000 small spheres, moved one by one from a ball to a torus.
"""

# Prototype: PointCloud and ValueColors are not in Manim yet, and may change.
from manim import *

count = 10000  # @number(min=1000, max=40000, step=1000, label="Points")


class BallToTorus(ThreeDScene):
    def construct(self):
        self.set_camera_orientation(phi=62 * DEGREES, theta=-45 * DEGREES)
        random = np.random.default_rng(1)
        u = random.uniform(0, TAU, count)
        v = random.uniform(0, TAU, count)
        across = np.arccos(random.uniform(-1, 1, count))
        ball = 2.6 * np.c_[np.cos(u) * np.sin(across), np.sin(u) * np.sin(across), np.cos(across)]
        ring = 2.4 + 0.95 * np.cos(v)
        torus = np.c_[ring * np.cos(u), ring * np.sin(u), 0.95 * np.sin(v)]
        colors = ValueColors([BLUE, PURPLE, PINK, YELLOW], domain=(0, TAU))

        def cloud(points):
            return PointCloud(points, values=u, value_colors=colors, size=0.065, shape="sphere")

        points = cloud(ball)
        self.play(FadeIn(points))
        self.begin_ambient_camera_rotation(rate=0.4)
        self.play(Transform(points, cloud(torus)), run_time=2)
        self.wait()
        self.play(Transform(points, cloud(ball)), run_time=2)
