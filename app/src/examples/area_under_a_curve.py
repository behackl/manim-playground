r"""Area under a curve

Thin rectangles fill the area better and better. In the limit, their sum is
the integral:

$$\int_{0}^{4} f(x)\,dx \approx \sum_k f(x_k)\,\Delta x$$

*Where do the rectangles stick out, and where do they leave a gap?*
"""

from manim import *

steps = 4  # @slider(1, 6, label="Refinements")


class Area(Scene):
    def construct(self):
        axes = Axes(x_range=[0, 5], y_range=[0, 5], x_length=9, y_length=5.4)
        axes.to_edge(DOWN, buff=0.5)
        f = lambda x: 0.12 * x**3 - 0.6 * x**2 + 0.7 * x + 2.2
        curve = axes.plot(f, x_range=[0, 4.9], color=BLUE)

        def rectangles(dx):
            return axes.get_riemann_rectangles(
                curve, x_range=[0, 4], dx=dx, color=[TEAL, YELLOW], stroke_width=2 * dx)

        def label(dx):
            total = sum(f(x) * dx for x in np.arange(0, 4, dx))
            return MathTex(rf"\Delta x = {dx:g} \qquad \text{{sum}} = {total:.3f}").to_edge(UP)

        self.play(Create(axes), Create(curve))
        bars, text = rectangles(1), label(1)
        self.play(FadeIn(bars, lag_ratio=0.2), Write(text))
        for k in range(1, steps + 1):
            self.wait(0.4)
            self.play(Transform(bars, rectangles(0.5**k)), Transform(text, label(0.5**k)))
        self.wait()
