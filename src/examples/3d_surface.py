from manim import *

class Surface3D(ThreeDScene):
    def construct(self):
        self.set_camera_orientation(phi=65 * DEGREES, theta=-50 * DEGREES)
        surface = Surface(
            lambda u, v: [u, v, 0.6 * np.sin(1.5 * u) * np.cos(1.5 * v)],
            u_range=[-3, 3], v_range=[-3, 3], resolution=(40, 40),
            fill_color=BLUE, material=PbrMaterial(roughness=0.35))
        self.play(FadeIn(surface))
        self.begin_ambient_camera_rotation(rate=0.4)
        self.wait(4)
