# Prototype: `physics` is a small 2D engine that only the playground has.
from manim import *
from physics import World

# Render it, then switch on "interactive": drag to throw a ball (it flies
# the way and as fast as you drag), click to drop one, g to flip gravity,
# r to clear.
class Throw(Scene):
    def construct(self):
        self.world = World(gravity=9.8 * DOWN, rate=300)
        self.world.box(-7, 7, -3.9, 3.9, restitution=0.9)
        self.world.wall([(-3, -1), (0, -2.2), (3, -1)])
        self.add(VMobject(stroke_width=6).set_points_as_corners(
            [[-3, -1, 0], [0, -2.2, 0], [3, -1, 0]]))
        self.add(Rectangle(width=14, height=7.8, stroke_width=6))
        self.world.attach(self)
        self.start, self.balls = None, []
        self.wait(0.5)

    def throw(self, point, velocity):
        r = np.random.uniform(0.15, 0.35)
        dot = Dot(point, radius=r, color=random_bright_color())
        self.world.ball(dot, velocity=velocity, mass=r * r, restitution=0.8)
        self.balls.append(dot)
        self.add(dot)

    def on_mouse_press(self, point, button, modifiers):
        self.start, self.started = point, self.world.time

    def on_mouse_drag(self, point, d_point, buttons, modifiers):
        self.end = point

    def on_mouse_release(self, point, button, modifiers):
        if self.start is None:
            return
        held = max(self.world.time - self.started, 0.05)
        speed = (point - self.start) / held * 0.5
        self.throw(self.start, speed if np.linalg.norm(speed) > 0.5 else ORIGIN)
        self.start = None

    def on_key_press(self, symbol, modifiers):
        if chr(symbol) == "g":
            self.world.gravity *= -1
        elif chr(symbol) == "r":
            self.world.active[:] = False
            self.remove(*self.balls)
            self.balls = []
