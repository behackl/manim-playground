from manim import *

angle_step = 0.25  # @slider(0, 0.5, step=0.01, label="Angle per dot (rad)")
easing = linear  # @select(linear, smooth, there_and_back)


class Spiral(Scene):
    def construct(self):
        n = 400
        dots = VGroup(*[
            Dot(radius=0.04, color=interpolate_color(ORANGE, PURPLE, i / n))
            for i in range(n)])
        t = ValueTracker(0)
        def place(group):
            for i, d in enumerate(group):
                a = i * angle_step + t.get_value()
                r = 0.012 * i
                d.move_to([r * np.cos(a), r * np.sin(a), 0])
        dots.add_updater(place)
        self.add(dots)
        self.play(t.animate.set_value(TAU), run_time=4, rate_func=easing)
