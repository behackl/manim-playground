r"""Tangent and slope

The derivative $f'(x)$ is the slope of the tangent at $x$. Below, it is
drawn as a function of its own.

*What happens to $f'$ where the curve above has a hill or a valley?*
"""

from manim import *


class Tangent(Scene):
    def construct(self):
        f = lambda x: 0.3 * x**3 - x
        slope = lambda x: 0.9 * x**2 - 1
        above, below = [
            Axes(x_range=[-3, 3], y_range=y, x_length=9, y_length=3.2, tips=False,
                 axis_config={"color": GRAY})
            for y in ([-2, 2], [-2, 4, 2])
        ]
        VGroup(above, below).arrange(DOWN, buff=0.6)
        names = VGroup(
            MathTex("f(x)", color=BLUE).next_to(above.x_axis, LEFT),
            MathTex("f'(x)", color=YELLOW).next_to(below.x_axis, LEFT),
        )
        x = ValueTracker(-2.2)

        def touch():
            at = x.get_value()
            line = Line(
                above.c2p(at - 1, f(at) - slope(at)), above.c2p(at + 1, f(at) + slope(at)), color=YELLOW
            ).set_length(2.6)
            return VGroup(
                line, Dot(above.c2p(at, f(at))), Dot(below.c2p(at, slope(at)), color=YELLOW),
                DashedLine(above.c2p(at, f(at)), below.c2p(at, slope(at)), color=GRAY, stroke_width=2),
            )

        tangent = always_redraw(touch)
        derivative = below.plot(slope, x_range=[-2.2, 2.2], color=YELLOW)
        self.play(Create(above), Create(below), FadeIn(names))
        self.play(Create(above.plot(f, x_range=[-2.4, 2.4], color=BLUE)))
        self.play(FadeIn(tangent))
        self.play(x.animate.set_value(2.2), Create(derivative), run_time=6, rate_func=linear)
        self.wait()
