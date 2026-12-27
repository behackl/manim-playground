from manim import *

# Render it, then switch on "interactive": drag to orbit,
# scroll to zoom, hold shift and move to pan.
class Orbit(ThreeDScene):
    def construct(self):
        self.set_camera_orientation(phi=65 * DEGREES, theta=-50 * DEGREES)
        surface = Surface(
            lambda u, v: [u, v, 0.6 * np.sin(1.5 * u) * np.cos(1.5 * v)],
            u_range=[-3, 3], v_range=[-3, 3], resolution=(40, 40),
            fill_color=TEAL, material=PbrMaterial(roughness=0.3))
        self.play(FadeIn(surface))
