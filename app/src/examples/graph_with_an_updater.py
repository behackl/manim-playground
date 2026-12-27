from manim import *

damping = 0.05  # @slider(0, 0.2, step=0.01)
sample_x = 2  # @number(min=-6, max=6, step=0.1, label="Dot x-coordinate")


class Wave(Scene):
    def construct(self):
        axes = Axes(x_range=[-6, 6], y_range=[-2, 2], x_length=11, y_length=5)
        t = ValueTracker(0)

        def wave(x):
            return np.sin(x + t.get_value()) * np.exp(-damping * x * x)

        graph = always_redraw(lambda: axes.plot(
            wave, x_range=[-6, 5.7], color=interpolate_color(BLUE, PINK, (np.sin(t.get_value()) + 1) / 2)))
        dot = always_redraw(lambda: Dot(axes.c2p(sample_x, wave(sample_x)), color=YELLOW))
        self.play(Create(axes), run_time=1)
        self.add(graph, dot)
        self.play(t.animate.set_value(2 * TAU), run_time=4, rate_func=linear)
