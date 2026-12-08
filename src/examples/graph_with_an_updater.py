from manim import *

class Wave(Scene):
    def construct(self):
        axes = Axes(x_range=[-6, 6], y_range=[-2, 2], x_length=11, y_length=5)
        t = ValueTracker(0)
        graph = always_redraw(lambda: axes.plot(
            lambda x: np.sin(x + t.get_value()) * np.exp(-0.05 * x * x),
            color=interpolate_color(BLUE, PINK, (np.sin(t.get_value()) + 1) / 2)))
        dot = always_redraw(lambda: Dot(axes.c2p(2, np.sin(2 + t.get_value()) * np.exp(-0.2)), color=YELLOW))
        self.play(Create(axes), run_time=1)
        self.add(graph, dot)
        self.play(t.animate.set_value(2 * TAU), run_time=4, rate_func=linear)
