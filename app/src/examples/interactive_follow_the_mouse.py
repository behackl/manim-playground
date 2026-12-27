from manim import *

# Render it, then switch on "interactive" and move the mouse,
# or a finger on a touch screen. At rest, the trail circles.
class Follow(Scene):
    def construct(self):
        n = 24
        self.dots = VGroup(*[
            Dot(radius=0.13 - 0.004 * i, color=interpolate_color(ORANGE, PURPLE, i / n))
            for i in range(n)])
        self.target = ORIGIN
        # Where the trail has been, and when. Dot i shows it a little later than
        # dot i - 1, however many frames there are per second.
        times, places = [-1.0, 0.0], [ORIGIN, ORIGIN]
        head = np.array(ORIGIN)

        def follow(dots, dt):
            nonlocal head
            now = times[-1] + dt
            circle = 0.9 * np.array([np.cos(4 * now), np.sin(4 * now), 0])
            head = head + (self.target + circle - head) * (1 - np.exp(-10 * dt))
            times.append(now)
            places.append(head)
            del times[:-200], places[:-200]
            for i, dot in enumerate(dots):
                dot.move_to([np.interp(now - 0.03 * i, times, [p[k] for p in places]) for k in range(3)])

        self.dots.add_updater(follow)
        self.add(self.dots)
        self.wait(1)

    def on_mouse_motion(self, point, d_point):
        self.target = point

    def on_mouse_drag(self, point, d_point, buttons, modifiers):
        self.target = point
