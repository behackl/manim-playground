r"""Sine from the unit circle

A point runs around a circle with radius $1$. Its height is the sine
of the angle.

*Where is the curve steepest? And what does the point do there?*
"""

from manim import *

turns = 2  # @slider(1, 3)


class UnitCircle(Scene):
    def construct(self):
        angle = ValueTracker(0)
        axes = Axes(
            x_range=[0, turns * TAU, PI], y_range=[-1, 1], x_length=8, y_length=3.6, tips=False
        ).to_edge(RIGHT, buff=0.9)
        circle = Circle(radius=1.8, color=BLUE).to_edge(LEFT, buff=0.6)
        circle.match_y(axes.x_axis)
        curve = axes.plot(np.sin, color=YELLOW)

        def on_circle():
            return circle.point_at_angle(angle.get_value() % TAU)

        def on_curve():
            return axes.c2p(angle.get_value(), np.sin(angle.get_value()))

        radius = always_redraw(lambda: Line(circle.get_center(), on_circle()))
        height = always_redraw(lambda: DashedLine(on_circle(), on_curve(), stroke_width=2, color=GRAY))
        dots = always_redraw(lambda: VGroup(Dot(on_circle()), Dot(on_curve(), color=YELLOW)))
        labels = VGroup(*[
            # On the side where the curve is not.
            MathTex(rf"{k if k > 1 else ''}\pi", font_size=36)
            .next_to(axes.c2p(k * PI, 0), UR if k % 2 else DR, buff=0.12)
            for k in range(1, 2 * turns + 1)
        ])

        self.play(Create(circle), Create(axes), FadeIn(labels))
        self.play(FadeIn(radius, height, dots))
        self.play(angle.animate.set_value(turns * TAU), Create(curve),
                  run_time=3 * turns, rate_func=linear)
        self.wait()
