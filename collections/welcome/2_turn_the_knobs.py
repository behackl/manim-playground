r"""Turn the knobs

Can you build a square wave out of smooth ones? Add up sines:

$$f(x) = \frac{4}{\pi} \sum_{k=1}^{n} \frac{\sin((2k-1)x)}{2k-1}$$

Press **Render**, then move the slider for the **number of waves**.
With **Render on change** ticked, the picture follows.

*Look closely at the jumps: does the overshoot ever go away?*

Sliders and color pickers come from the comments in the first lines.
You can add them to your own scenes.
"""

from manim import *

waves = 4  # @slider(1, 25, label="Number of waves")
wave_color = YELLOW  # @color
show_parts = True  # @checkbox(label="Show the single waves")


class SquareWave(Scene):
    def construct(self):
        axes = Axes(x_range=[-7, 7], y_range=[-1.6, 1.6], x_length=13, y_length=6)
        self.add(axes.set_stroke(GRAY, opacity=0.6))

        def part(k):
            return lambda x: 4 / PI * np.sin((2 * k - 1) * x) / (2 * k - 1)

        parts = VGroup(*[
            axes.plot(part(k), color=BLUE, stroke_width=2, stroke_opacity=0.5)
            for k in range(1, waves + 1)
        ])
        total = axes.plot(
            lambda x: sum(part(k)(x) for k in range(1, waves + 1)),
            x_range=[-7, 7, 0.02], use_smoothing=False, color=wave_color, stroke_width=6,
        )
        if show_parts:
            self.play(LaggedStart(*[Create(p) for p in parts], lag_ratio=0.15), run_time=2)
        self.play(Create(total), run_time=2, rate_func=linear)
        self.wait()
