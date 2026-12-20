from manim import *

angle = 30  # @param {type: "slider", min: 0, max: 360, step: 15}
opacity = 0.9  # @param {type: "slider", min: 0, max: 1, step: 0.05}
start_color = "#FF785A"  # @param {type: "string"}
show_stroke = True  # @param {type: "boolean"}


class GradientControls(Scene):
    def construct(self):
        # Where will the first color appear if you add 180 degrees?
        direction = rotate_vector(RIGHT, angle * DEGREES)
        paint = LinearGradient([start_color, TEAL], opacity, direction)
        shapes = VGroup(Circle(radius=2.5), Square(side_length=5))
        shapes.arrange(RIGHT, buff=1)
        shapes.set_fill(paint)
        shapes.set_stroke(WHITE, width=5 if show_stroke else 0)
        self.add(shapes)
        self.wait()
