from manim import *

surface_color = BLUE  # @color
roughness = 0.35  # @slider(0, 1, step=0.05)
rotate_camera = True  # @checkbox


class Surface3D(ThreeDScene):
    def construct(self):
        self.set_camera_orientation(phi=65 * DEGREES, theta=-50 * DEGREES)
        surface = Surface(
            lambda u, v: [u, v, 0.6 * np.sin(1.5 * u) * np.cos(1.5 * v)],
            u_range=[-3, 3], v_range=[-3, 3], resolution=(40, 40),
            fill_color=surface_color, material=PbrMaterial(roughness=roughness))
        self.play(FadeIn(surface))
        if rotate_camera:
            self.begin_ambient_camera_rotation(rate=0.4)
        self.wait(4)
