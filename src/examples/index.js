import shapes from "./shapes_and_transforms.py?raw";
import text from "./text.py?raw";
import equations from "./equations.py?raw";
import graph from "./graph_with_an_updater.py?raw";
import surface from "./3d_surface.py?raw";
import dots from "./many_dots.py?raw";
import ring from "./physics_balls_in_a_ring.py?raw";
import throwBalls from "./interactive_throw_balls.py?raw";
import drag from "./interactive_drag_the_dot.py?raw";
import orbit from "./interactive_orbit_a_surface.py?raw";
import follow from "./interactive_follow_the_mouse.py?raw";

export const EXAMPLES = {
  "Shapes and transforms": shapes,
  "Text": text,
  "Equations": equations,
  "Graph with an updater": graph,
  "3D surface": surface,
  "Many dots": dots,
  "Physics: balls in a ring": ring,
  "Interactive: throw balls": throwBalls,
  "Interactive: drag the dot": drag,
  "Interactive: orbit a surface": orbit,
  "Interactive: follow the mouse": follow,
};

export const DEFAULT_EXAMPLE = Object.keys(EXAMPLES)[0];

/** Interactive examples switch on interactive mode after their first run. */
export const isInteractive = (name) => name.startsWith("Interactive");

export const fileName = (name) =>
  name.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "") + ".py";
