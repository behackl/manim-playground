r"""Grab the point

Pick any point on a half circle and join it to both ends.
What is the angle $\gamma$ at that point?

1. Press **Render**.
2. Tick **Interactive** below the preview.
3. Drag the yellow point along the circle.

*Thales is said to have proved this about 2600 years ago.
Can you? Hint: draw the line from the center to the point.*
"""

from manim import *

RADIUS = 4.2
CENTER = DOWN * 2.6
A, B = CENTER + LEFT * RADIUS, CENTER + RIGHT * RADIUS


class Thales(Scene):
    def construct(self):
        # Everything follows this angle, so the point never leaves the circle.
        self.angle = ValueTracker(110 * DEGREES)
        point = always_redraw(lambda: Dot(self.point(), color=YELLOW, radius=0.18).set_z_index(1))
        arc = Arc(radius=RADIUS, angle=PI, arc_center=CENTER, color=BLUE)
        base = Line(A, B, color=BLUE)
        sides = always_redraw(self.sides)
        label = always_redraw(self.label)

        self.play(Create(base), Create(arc))
        self.play(Create(sides), FadeIn(point))
        self.play(FadeIn(label))
        for angle in (35, 150, 110):
            self.play(self.angle.animate.set_value(angle * DEGREES), run_time=1.5)
        self.wait()

    def point(self):
        angle = self.angle.get_value()
        return CENTER + RADIUS * np.array([np.cos(angle), np.sin(angle), 0])

    def sides(self):
        p = self.point()
        return VGroup(Line(A, p), Line(p, B)).set_stroke(WHITE, 4)

    def label(self):
        p = self.point()
        a, b = A - p, B - p
        cosine = np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b))
        gamma = np.degrees(np.arccos(np.clip(cosine, -1, 1)))
        return MathTex(rf"\gamma = {gamma:.0f}^\circ", font_size=64).to_edge(UP)

    def on_mouse_drag(self, point, d_point, buttons, modifiers):
        x, y = (point - CENTER)[:2]
        self.angle.set_value(np.clip(np.arctan2(max(y, 0), x), 0.08, PI - 0.08))
