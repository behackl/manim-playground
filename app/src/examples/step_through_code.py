"""Step through code

Euclid's algorithm finds the greatest common divisor of two numbers.
The marker shows the line that runs, and the numbers beside it change.

*Which two numbers under 50 take the most steps?*
"""

from manim import *

first = 42  # @slider(1, 50)
second = 30  # @slider(1, 50)


class Euclid(Scene):
    def construct(self):
        code = Code(
            code_string="def gcd(a, b):\n    while b > 0:\n        a, b = b, a % b\n    return a",
            language="python",
            background="window",
            paragraph_config={"font_size": 32},
        ).to_edge(LEFT)
        a, b = first, second

        def values():
            return VGroup(*[
                MathTex(name, "=", str(value), font_size=64).set_color_by_tex(name, color)
                for name, value, color in (("a", a, YELLOW), ("b", b, TEAL))
            ]).arrange(DOWN, aligned_edge=LEFT, buff=0.5).move_to(RIGHT * 4.2)

        def mark(line):
            return SurroundingRectangle(code.code_lines[line], color=YELLOW, buff=0.09)

        shown, marker = values(), mark(0)
        self.play(FadeIn(code))
        self.play(Create(marker), Write(shown))
        self.play(Transform(marker, mark(1)), run_time=0.6)
        while b > 0:
            a, b = b, a % b
            self.play(Transform(marker, mark(2)), Transform(shown, values()), run_time=0.8)
            self.wait(0.3)
            self.play(Transform(marker, mark(1)), run_time=0.6)
        self.play(Transform(marker, mark(3)), run_time=0.6)
        self.play(Circumscribe(shown[0]))
        self.wait()
