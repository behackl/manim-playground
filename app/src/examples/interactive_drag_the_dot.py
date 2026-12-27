from manim import *

# Render it, then switch on "interactive": drag the yellow dot,
# press c to change its color, r to reset.
class Drag(Scene):
    def construct(self):
        self.dot = Dot(color=YELLOW, radius=0.18).set_z_index(1)
        plane = NumberPlane(background_line_style={"stroke_opacity": 0.4})
        line = always_redraw(lambda: Line(ORIGIN, self.dot.get_center(), color=BLUE))
        circle = always_redraw(lambda: Circle(
            radius=max(np.linalg.norm(self.dot.get_center()), 0.01),
            color=PINK, stroke_width=3))
        self.play(Create(plane), run_time=1)
        self.play(FadeIn(self.dot), Create(line), Create(circle))

    def on_mouse_drag(self, point, d_point, buttons, modifiers):
        self.dot.move_to(point)

    def on_key_press(self, symbol, modifiers):
        if chr(symbol) == "c":
            self.dot.set_color(random_bright_color())
        elif chr(symbol) == "r":
            self.dot.move_to(ORIGIN)
