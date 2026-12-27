// The examples in the gallery, in order. The source is <id>.py next to this
// file, the thumbnail thumbnails/<id>.webp (pnpm thumbnails), taken at
// `thumbnailAt` (a fraction of the scene's duration; default near the end).
import starter from "./starter.py?raw";

const sources = import.meta.glob("./*.py", { query: "?raw", import: "default", eager: true });
const thumbnails = import.meta.glob("./thumbnails/*.webp", { query: "?url", import: "default", eager: true });

// `needs`: a prototype, and what it takes to run it elsewhere. Everything else
// must work in Manim's main branch, and says so in its code if it is a prototype.
const BRANCH = "Experimental branch", PLAYGROUND = "Only in the playground";
const LIST = [
  { id: "shapes_and_transforms", title: "Shapes and transforms", tag: "Basics",
    description: "Create, rotate and transform a square into a circle.", thumbnailAt: 0.45 },
  { id: "sine_from_the_unit_circle", title: "Sine from the unit circle", tag: "Classic",
    description: "A point runs around a circle and draws a wave.", thumbnailAt: 0.6 },
  { id: "area_under_a_curve", title: "Area under a curve", tag: "Classic",
    description: "Ever thinner rectangles approach an integral.", thumbnailAt: 0.42 },
  { id: "tangent_and_slope", title: "Tangent and slope", tag: "Classic",
    description: "Follow a tangent and watch the derivative appear.", thumbnailAt: 0.72 },
  { id: "pythagoras", title: "Pythagoras, without words", tag: "Classic",
    description: "Move four triangles to see that a² + b² = c².", thumbnailAt: 0.32 },
  { id: "linear_transformation", title: "Linear transformation", tag: "Classic",
    description: "Choose a matrix and see what it does to the plane." },
  { id: "equations", title: "Solving an equation", tag: "Classic",
    description: "From a quadratic to its formula, line by line.", thumbnailAt: 0.86 },
  { id: "text", title: "Text", tag: "Text",
    description: "Text with colored words, a slanted line and a counter." },
  { id: "step_through_code", title: "Step through code", tag: "Code",
    description: "Euclid’s algorithm, line by line, with its variables.", thumbnailAt: 0.53 },
  { id: "searching_a_graph", title: "Searching a graph", tag: "Code",
    description: "Find the shortest ways through a maze, step by step.", thumbnailAt: 0.7 },
  { id: "drawing_with_circles", title: "Drawing with circles", tag: "Classic",
    description: "Turning circles draw a star: a Fourier series.", thumbnailAt: 0.55 },
  { id: "graph_with_an_updater", title: "Graph with an updater", tag: "Basics",
    description: "Change a wave’s damping and move the dot along the graph.", thumbnailAt: 0.6 },
  { id: "many_dots", title: "Many dots", tag: "Basics",
    description: "Reshape a spiral of 400 dots and change how it turns.", thumbnailAt: 0.5 },
  { id: "3d_surface", title: "3D surface", tag: "3D",
    description: "Adjust a lit surface’s color and roughness, or stop the camera." },
  { id: "interactive_drag_the_dot", title: "Drag the dot", tag: "Interactive",
    description: "Drag a dot on a plane; c changes its color." },
  { id: "interactive_orbit_a_surface", title: "Orbit a surface", tag: "Interactive",
    description: "Orbit, zoom and pan around a 3D surface." },
  { id: "interactive_follow_the_mouse", title: "Follow the mouse", tag: "Interactive",
    description: "A trail of dots that chases the pointer." },

  { id: "prototype_lorenz_attractor", title: "Lorenz attractor", tag: "3D", needs: BRANCH,
    description: "60,000 points on the attractor, colored by speed." },
  { id: "prototype_ball_to_torus", title: "From a ball to a torus", tag: "3D", needs: BRANCH,
    description: "10,000 small spheres change places.", thumbnailAt: 0.6 },
  { id: "prototype_metal_torus", title: "Metal", tag: "3D", needs: BRANCH,
    description: "A smooth twisted torus: set how rough and metallic it is." },
  { id: "physics_balls_in_a_ring", title: "Balls in a ring", tag: "Physics", needs: PLAYGROUND,
    description: "Balls bounce in a springy ring until it cracks open.", thumbnailAt: 0.3 },
  { id: "interactive_throw_balls", title: "Throw balls", tag: "Interactive", needs: PLAYGROUND,
    description: "Drag to throw balls, g flips gravity, r clears." },
];

export const EXAMPLES = LIST.map((example) => ({
  ...example,
  source: sources[`./${example.id}.py`],
  thumbnail: thumbnails[`./thumbnails/${example.id}.webp`] ?? null,
  interactive: example.tag === "Interactive",
}));

export const exampleById = (id) => EXAMPLES.find((example) => example.id === id);

/** A new scene's code; its class gets a name none of `taken` has. */
export function starterCode(taken = []) {
  let name = "MyScene";
  for (let n = 2; taken.includes(name); n++) name = `MyScene${n}`;
  return starter.replace("class MyScene(", `class ${name}(`);
}
