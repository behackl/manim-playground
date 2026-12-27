r"""Pythagoras, without words

Four equal triangles leave a square with area $c^2$ uncovered. Move them, and
the same area is $a^2 + b^2$.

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

        def triangles(*points):
            return VGroup(*[
                Polygon(*[at(*p) for p in three], color=BLUE, fill_opacity=0.8,
                        stroke_color=WHITE, stroke_width=2)
                for three in points
            ])

        s = side
        pieces = triangles(
            [(0, 0), (a, 0), (0, b)], [(s, 0), (s, a), (a, 0)],
            [(s, s), (b, s), (s, a)], [(0, s), (0, b), (b, s)],
        )
        moved = triangles(
            [(0, 0), (a, 0), (0, b)], [(a, b), (0, b), (a, 0)],
            [(s, s), (a, s), (s, b)], [(a, b), (s, b), (a, s)],
        )
        frame = Square(side, color=WHITE)
        c2 = MathTex("c^2", font_size=84, color=YELLOW)
        a2 = MathTex("a^2", font_size=30 * a, color=YELLOW).move_to(at(a / 2, b + a / 2))
        b2 = MathTex("b^2", font_size=30 * b, color=YELLOW).move_to(at(a + b / 2, b / 2))

        self.play(Create(frame), LaggedStart(*[FadeIn(p) for p in pieces], lag_ratio=0.2))
        self.play(Write(c2))
        self.wait()
        self.play(FadeOut(c2))
        for k in (1, 2, 3):
            self.play(Transform(pieces[k], moved[k]), run_time=1.2)
        self.play(Write(a2), Write(b2))
        self.wait()
