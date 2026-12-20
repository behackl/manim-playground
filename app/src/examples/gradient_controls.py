from manim import *

angle = 30  # @slider(0, 360, step=15, label="Angle (°)")
opacity = 0.9  # @slider(0, 1, step=0.05)
start_color = RED  # @color
end_color = TEAL  # @select(TEAL, BLUE, PURPLE, YELLOW)
show_stroke = True  # @checkbox(label="Show outline")
stroke_width = 5  # @number(min=0, step=0.5, label="Outline width")


class GradientControls(Scene):
    def construct(self):
        # Where will the first color appear if you add 180 degrees?
        direction = rotate_vector(RIGHT, angle * DEGREES)
        paint = LinearGradient([start_color, end_color], opacity, direction)
        shapes = VGroup(Circle(radius=2.5), Square(side_length=5))
        shapes.arrange(RIGHT, buff=1)
        shapes.set_fill(paint)
        shapes.set_stroke(WHITE, width=stroke_width if show_stroke else 0)
        self.add(shapes)
        self.wait()
