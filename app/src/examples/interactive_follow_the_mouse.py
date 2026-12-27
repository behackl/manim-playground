from manim import *

# Render it, then switch on "interactive" and move the mouse.
class Follow(Scene):
    def construct(self):
        n = 24
        self.dots = VGroup(*[
            Dot(radius=0.12 - 0.004 * i, color=interpolate_color(ORANGE, PURPLE, i / n))
            for i in range(n)])
        self.target = ORIGIN

        def chase(group, dt):
            lead = self.target
            for d in group:
                d.move_to(d.get_center() + (lead - d.get_center()) * min(1, 12 * dt))
                lead = d.get_center()
        self.dots.add_updater(chase)
        self.add(self.dots)
        self.wait(0.5)

    def on_mouse_motion(self, point, d_point):
        self.target = point
