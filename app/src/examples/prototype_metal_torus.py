"""Metal

A smooth surface with a material: how rough it is and how much
like metal it looks.
"""

# Prototype: ParametricSurface is not in Manim yet, and may change.
from manim import *

roughness = 0.25  # @slider(0.05, 1, step=0.05)
metallic = 0.6  # @slider(0, 1, step=0.05)
color = TEAL  # @color
twists = 3  # @slider(0, 6)


class Metal(ThreeDScene):
    def construct(self):
        self.set_camera_orientation(phi=60 * DEGREES, theta=-165 * DEGREES)

        def point(u, v):
            tube = 0.85 + 0.18 * np.cos(4 * v + twists * u)
            ring = 2.5 + tube * np.cos(v)
            return [ring * np.cos(u), ring * np.sin(u), tube * np.sin(v)]

        torus = ParametricSurface(
            point, u_range=[0, TAU], v_range=[0, TAU], resolution=(160, 80),
            color=color, material=PbrMaterial(roughness=roughness, metallic=metallic),
        )
        self.play(FadeIn(torus))
        self.begin_ambient_camera_rotation(rate=0.5)
        self.wait(5)
