r"""Pythagoras, without words

Four equal triangles leave a square with area $c^2$ uncovered. Slide them to
other places, and the same area is $a^2 + b^2$.

*Does this work for every right triangle? Try the slider.*
"""

from manim import *

a = 2  # @slider(1, 3, step=0.1)
b = 3.4


class Pythagoras(Scene):
    def construct(self):
        side = a + b
        corner = np.array([-side / 2, -side / 2, 0])

        def at(x, y):
            return corner + np.array([x, y, 0])

        # The same triangle in every corner, each time turned by 90 degrees.
        triangle = Polygon(at(0, 0), at(a, 0), at(0, b), color=BLUE, fill_opacity=0.8,
                           stroke_color=WHITE, stroke_width=2)
        corners = VGroup(*[
            triangle.copy().rotate(k * PI / 2, about_point=ORIGIN) for k in range(4)
        ])
        frame = Square(side, color=WHITE)
        c2 = MathTex("c^2", font_size=84, color=YELLOW)
        a2 = MathTex("a^2", font_size=30 * a, color=YELLOW).move_to(at(a / 2, b + a / 2))
        b2 = MathTex("b^2", font_size=30 * b, color=YELLOW).move_to(at(a + b / 2, b / 2))

        self.play(Create(frame), LaggedStart(*[FadeIn(t) for t in corners], lag_ratio=0.2))
        self.play(Write(c2))
        self.wait()
        self.play(FadeOut(c2))
        # Nothing is turned or stretched here, so no area changes.
        self.play(corners[2].animate.shift(b * LEFT + a * DOWN), run_time=1.5)
        self.play(corners[1].animate.shift(b * UP), run_time=1.2)
        self.play(corners[3].animate.shift(a * RIGHT), run_time=1.2)
        self.play(Write(a2), Write(b2))
        self.wait()
