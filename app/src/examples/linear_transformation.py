r"""Linear transformation

A matrix moves every point of the plane. Its columns say where the two
unit vectors land.

*Which matrices squash the plane onto a line? Try to find one.*
"""

from manim import *

m11 = 1  # @slider(-2, 2, step=0.5, label="First column, x")
m21 = 0.5  # @slider(-2, 2, step=0.5, label="First column, y")
m12 = -1  # @slider(-2, 2, step=0.5, label="Second column, x")
m22 = 1  # @slider(-2, 2, step=0.5, label="Second column, y")


class LinearMap(Scene):
    def construct(self):
        matrix = [[m11, m12], [m21, m22]]
        determinant = m11 * m22 - m12 * m21
        flipped = r"\text{ (mirrored)}" if determinant < 0 else ""
        still = NumberPlane(
            x_range=[-8, 8], y_range=[-5, 5],
            background_line_style={"stroke_color": GRAY, "stroke_opacity": 0.3}, axis_config={"stroke_color": GRAY})
        plane = NumberPlane(x_range=[-20, 20], y_range=[-20, 20], background_line_style={"stroke_opacity": 0.6})
        square = Square(1, color=YELLOW, fill_opacity=0.4, stroke_width=2).move_to([0.5, 0.5, 0])
        i, j = Arrow(ORIGIN, RIGHT, buff=0, color=GREEN), Arrow(ORIGIN, UP, buff=0, color=RED)
        label = VGroup(
            DecimalMatrix(matrix, element_to_mobject_config={"num_decimal_places": 1}).scale(0.7)
            .set_column_colors(GREEN, RED),
            MathTex(rf"\text{{area}} \times {abs(determinant):g}" + flipped, color=YELLOW, font_size=36),
        ).arrange(DOWN).to_corner(UL)
        label.add_background_rectangle(opacity=0.85, buff=0.2)

        self.add(still)
        self.play(Create(plane, lag_ratio=0.02), FadeIn(square), GrowArrow(i), GrowArrow(j))
        self.play(FadeIn(label))
        self.play(
            plane.animate.apply_matrix(matrix), square.animate.apply_matrix(matrix),
            i.animate.put_start_and_end_on(ORIGIN, [m11 or 1e-3, m21, 0]),
            j.animate.put_start_and_end_on(ORIGIN, [m12 or 1e-3, m22, 0]),
            run_time=3,
        )
        self.wait()
