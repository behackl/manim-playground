r"""Drawing with circles

Each circle turns at its own steady speed, and the pen sits on the last one.
With the right sizes and starting angles they draw any closed curve. This is
a Fourier series:

$$z(t) = \sum_k c_k\, e^{2\pi i k t}$$

*How many circles does it take until you recognize the shape?*
"""

from manim import *

circles = 30  # @slider(1, 80)
points = 5  # @slider(3, 8, label="Points of the star")


class Epicycles(Scene):
    def construct(self):
        shape = Star(points, outer_radius=3.2, inner_radius=1.5)
        n = 400
        z = np.array([complex(*shape.point_from_proportion(k / n)[:2]) for k in range(n)])
        size, speed = np.fft.fft(z) / n, np.fft.fftfreq(n, 1 / n)
        largest = np.argsort(-abs(size))[:circles]
        size, speed = size[largest], speed[largest]

        def joints(t):
            """The centers of the circles at time t, and the pen."""
            z = np.concatenate([[0], np.cumsum(size * np.exp(2j * PI * speed * t))])
            return np.c_[z.real, z.imag, 0 * z.real]

        path = VMobject(color=YELLOW, stroke_width=6)
        path.set_points_as_corners([joints(t)[-1] for t in np.linspace(0, 1, 300)])
        time = ValueTracker(0)

        def machine():
            at = joints(time.get_value())
            rings = [Circle(radius=abs(c), color=BLUE, stroke_width=1.5, stroke_opacity=0.7).move_to(p)
                     for c, p in zip(size, at)]
            arms = VMobject(stroke_width=2, joint_type=LineJointType.ROUND).set_points_as_corners(at)
            return VGroup(*rings, arms, Dot(at[-1], radius=0.06))

        arms = always_redraw(machine)
        self.play(FadeIn(arms))
        self.play(time.animate.set_value(1), Create(path), run_time=8, rate_func=linear)
        self.play(FadeOut(arms))
        self.wait()
