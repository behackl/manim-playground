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

        names = VGroup(MathTex("a =", color=YELLOW, font_size=64), MathTex("b =", color=TEAL, font_size=64))
        names.arrange(DOWN, buff=0.6, aligned_edge=RIGHT).move_to(RIGHT * 3.6)

        def number(value, row):
            return Integer(value, font_size=64).next_to(names[row], RIGHT, buff=0.3)

        def mark(line):
            return SurroundingRectangle(code.code_lines[line], color=YELLOW, buff=0.09)

        shown_a, shown_b, marker = number(a, 0), number(b, 1), mark(0)
        self.play(FadeIn(code))
        self.play(Create(marker), FadeIn(names, shown_a, shown_b))
        self.play(Transform(marker, mark(1)), run_time=0.6)
        while b > 0:
            a, b = b, a % b
            self.play(Transform(marker, mark(2)), run_time=0.4)
            # The old b becomes a, and the remainder is the new b.
            new_b = number(b, 1)
            self.play(FadeOut(shown_a), shown_b.animate.move_to(number(a, 0)), FadeIn(new_b))
            shown_a, shown_b = shown_b, new_b
            self.play(Transform(marker, mark(1)), run_time=0.6)
        self.play(Transform(marker, mark(3)), run_time=0.6)
        self.play(Circumscribe(VGroup(names[0], shown_a)))
        self.wait()
