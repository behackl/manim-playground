r"""See a proof

Add the first odd numbers and you always get a square:

$$1 + 3 + 5 + \dots + (2n - 1) = n^2$$

Before you press **Render**: can you guess what the picture will be?

*How many dots does each new corner add, and why is it always
two more than the last one?*
"""

from manim import *

n = 6  # @slider(2, 8, label="n")


class OddNumbers(Scene):
    def construct(self):
        colors = color_gradient([BLUE, TEAL, YELLOW, ORANGE], n)
        gap = 5.6 / n
        corner = LEFT * 5.6 + DOWN * 2.8 + (RIGHT + UP) * gap / 2

        total = MathTex("0", font_size=72).move_to(RIGHT * 3.4)
        self.add(total)
        for k in range(n):
            # The k-th corner: k dots up, k dots across, and one between them.
            cells = [(k, j) for j in range(k)] + [(k, k)] + [(i, k) for i in reversed(range(k))]
            dots = VGroup(*[
                Dot(corner + (RIGHT * i + UP * j) * gap, radius=gap * 0.36, color=colors[k])
                for i, j in cells
            ])
            step = MathTex(str(k**2), "+", str(2 * k + 1), "=", str((k + 1)**2), font_size=72)
            step[2].set_color(colors[k])
            step.move_to(total)
            self.play(
                LaggedStart(*[GrowFromCenter(dot) for dot in dots], lag_ratio=0.1),
                FadeOut(total, shift=UP * 0.5), FadeIn(step, shift=UP * 0.5),
                run_time=0.9,
            )
            total = step
        sum_ = " + ".join(["1", "3", "5"][:n]) if n < 4 else rf"1 + 3 + \dots + {2 * n - 1}"
        result = MathTex(rf"{sum_} = {n}^2", font_size=60).move_to(total)
        self.play(FadeOut(total, shift=UP * 0.5), FadeIn(result, shift=UP * 0.5))
        self.play(Create(SurroundingRectangle(result, color=YELLOW, buff=0.3)))
        self.wait()
