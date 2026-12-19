# Polyhedra Studio

[Version française](LISEZMOI.md)

A JavaScript web studio (`Three.js` + `manifold-3d` WASM) for designing and sculpting artistic polyhedra from the geometric coordinates of [David I. McCooey](https://dmccooey.com/polyhedra/), with the declarative **Hedra** language (`.hedra`), an interactive visual editor, and exports ready for **Blender** (`.glb`, `.obj`), **3D printing** (`.stl`, fused by Manifold-3D: a raw mesh to check in your slicer before printing) and **image capture** (`.png`).

> **Note**: this software is **vibe-coded with Google Gemini, then Claude**.

---

## Documentation

- **Tutorial**: [public/tutorial.html](public/tutorial.html) (first steps with Hedra, on an example; opened from the interface with `🌼 Tutorial ↗`, and on GitHub Pages: `tutorial.html`)
- **User manual**: [public/user-manual.html](public/user-manual.html) (opened from the interface with `📖 Manual ↗`, and on GitHub Pages: `user-manual.html`)
- **Hedra language reference**: [public/hedra-reference.html](public/hedra-reference.html) (in the Code drawer next to the Cheatsheet, with `Reference ↗`, and on GitHub Pages: `hedra-reference.html`)
- **Design rules** (for contributing to the studio, in French): [docs/regles-de-conception.md](docs/regles-de-conception.md)

---

## Main features

- **Hierarchical Visual Polyhedra catalog (792 polyhedra)**: follows the hierarchy and exact order of the 43 categories of `dmccooey.com/polyhedra/`, with **792 precomputed thumbnails**, instant search, and author credits and references preserved. Imports custom `.txt` / `.html` polyhedra (including irregular ones).
- **Ready-made looks**: buttons in the title of the Faces (colored faces, or extruded matte plastic plates), Edges (tubes) and Vertices (balls) sections, one color per element type. Each replaces only the rules of its section, and can be undone in one click. A polyhedron without any rule for its faces points at them by greying out the rest of the interface.
- **Over a hundred examples** in a window of thumbnails, sorted by group (wood, stone, fabric, paper, trays of polyhedra…), with a search. `node scripts/render-example-thumbs.mjs` renders the thumbnails again.
- **Two-way visual editor ↔ Hedra language (`.hedra`)**:
  - **Faces** (`face(n)`, `face(8/3)` for star faces, `face(*)`, `dual`): `frame`, `extrude`, `twist`, `pyramid`, `dome` (a dome or a hollow that follows the outline of the face, from a spherical cap to a flattened or pointed ellipsoid, up to a mushroom cap), `hollow`, `inset`, `engrave` (3D vector engraving, raised, carved or pierced right through, also on edges and vertices, with a gallery of standard motifs and textures, `.svg` import / export, tiling with the 17 wallpaper symmetries), `corners`, `scatter` (spheres, cones, cylinders or domes scattered at random without overlapping: forests, warts, craters), `open`, rounding and bevels, a top scale for each axis of the face (`scaleX`, `scaleY`: fins, wings, blades).
  - **Edges** (`edges`, `edges(a, b)`, `edges(len: k)`, `edges(all)`): `prism`, `tube`, `beads`, `rings`, `chain`, `spikes` (thorns or icicles), `none`.
  - **Vertices** (`vertices`, `vertices(d)`, `vertices(a, b, c…)`): `sphere`, `frame`, `extrude`, `pyramid`.
  - **Up, down and sides** (`face(up)`, `edges(down)`, `vertices(side)`…): rules limited to elements facing a given way, for snow or icicles for instance. `POLYHEDRA::stand` stands the polyhedron on a face, an edge or a vertex.
  - **Morphing** (`POLYHEDRA::morph = Octahedron, 0.5`): the polyhedron on its way to another convex one, its dual (by cutting its corners: cube, cuboctahedron, octahedron) or any other (by mixing both). The faces stay flat, the rules apply at every moment, and `ease_in_out(0, 1)` in place of the number animates the change.
  - **Unfolding** (`POLYHEDRA::unfold = 0.5`): the polyhedron opened from the top until it lies flat, as a net, from 0 (closed) to 1 (flat). Each face carries its decoration along and becomes a closed plate, which can be printed; `ease_in_out(0, 1)` in place of the number animates the opening, along with a morph if you like.
  - **Stretching** (`POLYHEDRA::scale = 1, 0.7, 2.5`): the polyhedron stretched along x, y and z, for elongated subjects (animals, vehicles, vases). The faces stay flat, and oriented rules follow them.
  - **One face** (`face(5/2, n: 3)`): a rule for numbered faces only, which wins over every other. A click on a face in the 3D view gives its number, and a button creates its rule.
  - **Seeded randomness**: `rand`, `pick`, and `spread`, which distributes colors so that two neighbors always differ if the list is long enough. A selector written several times (`face(4)` twice, with a `weight` if needed) gives several ways to dress an element, drawn at random.
  - **Reusable shapes**: `shape bud { … }` names a list of operations, then `bud()` reuses it in any rule.
  - **Relative lengths**: `0.2e` (a fraction of the edge) or `0.8a` (of the apothem of the face) keep the proportions of a model when the polyhedron changes.
  - **Cutting and combining shapes**: `begin(subtract)` starts again from the face and removes the next shapes from the previous ones, on screen as well as in exports. With `from: all`, they are removed from the whole model, for instance to pierce the vertices.
  - **Several colors on one operation**: stripes, gradients or random layers along the steps (`stepColor`), or one color per vertex, shared by all faces around it (`cornerColor`).
  - **Surface textures**: polystyrene beads (`grain`) and chipped, rusty paint (`chips`, `rust`), wood (`wood`, with its knots, splits and worm holes), stone (`marble`, `granite`), fabric (`weave`, `twill`, `sheen`) and paper (`paper`) on any material. They are kept in the `.glb` and in Blender.
  - **Global and export directives** (CFDG3 syntax `NAMESPACE::key = value`): `POLYHEDRA::base`, `POLYHEDRA::dual`, `VIEW::hide_body/hide_edges/hide_vertices`, `STL::size = 80` (target diameter in mm), `BLENDER::smooth = true` (smooth normals). The **camera** is an element of the language, one per model: `camera(azimuth: 35, elevation: 28, distance: 4.1, roll: -20, focal: 35)` is the framing, tilt and focal length (in mm, as in Blender) included, that the view takes when the model loads and that the film, the photo and the export keep; `position: [x, y, z]` stands in for the angles and the distance; `target: auto` looks at the middle of what was built, from far enough to see it all. The old `CAMERA::*` lines are still read.
  - **Adjusting a colour**, relative to itself as in CFDG: `color(#e8a33d, hue: 30, sat: -0.2, bright: -0.4)`, and `chroma` (saturation at constant lightness, in OKLCH, to go from grey to the colour without lightening). Without a colour, the settings apply to the current one. They also adjust a colour parameter (`innerColor: color(bright: -0.5)`), the colours of stripes and corners (`stepColor: cycle(color(bright: -0.4), color(sat: -0.5))`) and a whole palette (`PALETTE::warm = #e63946, #f4a261, hue: 30`). A colour can also be written as hue, saturation and brightness, `hsb(220, 0.7, 0.84)`, and a gradient mixed that way, `gradient(#e63946, #2f6bd6, space: hsb)`, so that it does not go through grey. In the visual editor, the *HSB* button next to a colour, a palette or a list of colours opens hue, saturation and brightness sliders.
  - **Animation**: the variable `t` goes from 0 to 1 over the animation, in any operation parameter (`height: 0.1e + 0.3e * t`, `linear(…)`, `ease_in(…)`, `ease_out(…)`, `ease_in_out(…)`, `pingpong(…)`, `wave(…)`, colours included), and `ANIM::turn` turns the whole polyhedron on itself, `ANIM::hue` the hue of all its colours (its pedestal and its table keep theirs). `POLYHEDRA::scale = 1, ease_in_out(0.3, 1), 1` unfolds it along an axis. The camera moves too: `camera(azimuth: 35 + 360 * t)` goes round the model, `camera(distance: ease_in_out(6, 3))` comes closer. So do the lights, in direction, intensity and colour (`studio { light(key, azimuth: 360 * t) }`). A draw can sit in the calculation (`rand(1.2e, 2.8e) * ease_in_out(0.02, 1)`), and material settings animate too. In the film player, *✎ Film code* writes the standard film into the model's code, to change it by hand. A time slider under the view shows the model at any moment and plays the animation in the view. Under it, each animated setting of the selection has its **track**: drag its beginning, its end or its values, and the code follows; *⏱* animates a fixed setting in one click. `hedra build model.hedra --render film.mp4` recomputes the model for each image and renders them all in one Blender (`ANIM::frames`, `ANIM::fps`).
  - **Inactive rules**: automatically put “In reserve” when the base polyhedron changes (folded at the end of their section in the designer, below the editor in the Code drawer), then reactivated as soon as they apply again. Examples cover all faces and can optionally be applied while keeping the current polyhedron.
- **Plan on the left, settings on the right**: the left column lists the rules and their operations, one line each. Click one, or a part of the model, to tune it in the right column.
- **Two-way highlighting and multiple 3D tuning windows**:
  - **Two-way Magnifier mode** (Designer ↔ 3D view): click a rule's magnifier, or turn on the magnifier in the 3D view (hover the model, click to lock/unlock, click and drag to rotate).
  - Open **several isolated, movable tuning windows** (`◫`) with **3D handles you drag with the mouse** (gizmos) and extra sliders.
- **MeshLab-style 3D view and physical poses**:
  - Layers: `Vertices`, `Wireframe`, `Faces` / `Smooth faces` (or neither), `Soft tones (AgX)` (softens vivid colours in the view, the photo and the film, as the Blender render always does), `Night` (lit as the Blender night render: the lamps turned down, emissive materials light the model), orthogonal `XYZ Axes`, `Rotate`, `Free rotation` (turns the model every way, rolling included, to bring a detail where you want it; the `.glb` keeps this framing), `Render frame` (shows what the film and the photo will take, in the format of the camera), `⌖ Recenter` (looks at the middle of the model, from far enough to see it whole).
  - **Pedestal and table**, written in the code (`socle { … }`, `table { … }`): the model rests on them, on its most stable side (3D convex hull and center of gravity) or as `POLYHEDRA::stand` says, and casts its shadow there. The designer offers ten ready-made pedestals and sixteen tables. The pedestal takes every face operation and is fused in the STL; the table is in the images, the GLB and Blender.
  - **The studio**, set in the designer or written in the code: `studio(bright) { light(key, temperature: 5600) reflections(0.7) background(#eef2f7) }`. Two ready-made studios, `classic` (the usual one) and `bright` (that of the construction game, much brighter through its reflections); three lamps, `key`, `fill` and `rim`, set by their direction, their distance, their intensity (1 is that of `classic`), their temperature in kelvins or a colour, and the size of their panel (softer shadows in ◉ Photo and Blender); the light that comes from everywhere (`ambient`), what metals and plastics reflect (`reflections`) and the colour behind the model (`background`). A model that writes its studio looks the same whatever the theme of the interface.
  - **A studio box**, put in the designer or written in the code (`studio { box(color: #d9cfc0, walls: 3) }`): the backdrop of photographers, a floor and a wall joined by a curve, with no edge, that fade into the background towards their borders. The model casts its shadow on it, metals reflect it, and the view, the film, ◉ Photo and Blender show it. Its size, the height of its wall, its curve, its material and its sides are set in model radii; its eye in the designer hides it without losing them.
  - **Real places**, chosen from pictures in the designer or written in the code (`studio { place(meadow) }`): a meadow, a chapel, a cave, a greenhouse or a snowy path around the model, or any panorama of [Poly Haven](https://polyhaven.com/hdris) by its address, which light it and are reflected in it, in the view, the film, ◉ Photo and Blender. `place(meadow, turn: 90, light: 1.5, blur: 0.1)` adjusts them, over time too. There, a table is round, on a foot that stands on the ground, or takes the full width of the image, with a rounded edge (`table(wide)`) or a straight one (`table(straight, edge: 3)`), as far behind the model as wanted. The model casts its shadow on its table, or on the ground of the place under a pedestal.
  - **`Hanging`** mode (with an optional **`+ Ring`**), included in STL / GLB / OBJ / PNG exports.
  - **`⬇ STL` export for 3D printing**: a raw mesh, not a file ready to print. Manifold-3D fuses the pieces but does not repair a piece that passes through itself (the body of a star polyhedron, plates on star faces), and the line of facts under the 3D view counts such crossings. Check the file in your slicer, or repair it (MeshLab, Blender), before printing: see the user manual.
  - **`⬇ PNG` image export**: instant high-resolution PNG capture of the current WebGL rendering (keeps the camera angle, theme, active layers and pose).
  - **`◉ Photo`**: the graphics card traces the light ray by ray in the browser (three-gpu-pathtracer): soft shadows, parts reflected in one another, glass seen through glass. The image settles in a few tens of seconds, then Open Image Denoise removes the grain that is left (`PHOTO::samples = 64` in the code sets the samples per pixel), and it saves as PNG at any moment. It needs a graphics card, even an integrated one, and a browser with WebGPU turned on (Chrome on Linux may ask for `chrome://flags/#enable-unsafe-webgpu` and `#enable-vulkan`; in Firefox, if it is off, set `dom.webgpu.enabled` to `true` in `about:config`). Glass does not look exactly as in the Blender render.
  - **Camera**, a part of the designer: `Keep this view` writes the view in the code (`camera(…)`), and the film, the photo, Blender and the model when it is opened again take it; sliders set its angle, height, distance, aim, focal length and tilt, all of which can be animated, and `Format` sets the shape of the film and of the photo; `Render frame`, in the bar of the view, shows what they will take.
  - **`▶ Film`**: the browser makes a short film of the model with the 3D view, in a few seconds and without Blender, plays it in a small player and saves it as MP4 (H.264 or AV1, encoded by the browser). An animated model gives its animation; any other gets the standard film: the bare base polyhedron grows into the model while its colours come round the colour wheel, and an almost flat model assembles from detached faces. In the player, `◉ Photo quality` then makes the same film again with the light of `◉ Photo`, still without Blender: one to a few seconds per image on a graphics card (`FILM::samples = 32` sets the samples per pixel). The film is square, wide (16:9) or vertical (9:16), in 720 or 1080 px (`camera(format: wide)`, `FILM::size = 1080`).
- **Languages and themes**:
  - Interface, manual and reference translated into **10 languages** (French, English, Spanish, Catalan, Portuguese, Italian, Russian, Ukrainian, Chinese, Japanese), detected automatically from the browser.
  - **Dark / light theme**, following the system/OS theme by default, with a manual switch.

---

## Getting started

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
```

### CLI compiler (`hedra`)

A standalone Node.js compiler ([bin/hedra.js](bin/hedra.js)) validates a `.hedra` file (Manifold-3D watertightness) and generates `.stl`, `.glb`, `.obj` or `.hedra` exports from the command line (no browser needed):

```bash
# Check a script (syntax + Manifold-3D, exit code 0/1)
npx hedra check model.hedra --json

# Compile to one or more formats (including .blend + Cycles rendering on an AMD (HIP) or Intel Arc (oneAPI) GPU)
npx hedra build model.hedra -o output.stl
npx hedra build model.hedra -o scene.blend --render preview.png --samples 32
npx hedra build model.hedra --out-dir ./build --stl --glb --obj --blend --smooth

# Render the animation (t, ANIM::*) as a video: .mp4, .webm or .gif (Blender and ffmpeg)
npx hedra build model.hedra --render film.mp4 --frames 96 --fps 24

# Reformat a .hedra file or search the 792 polyhedra
npx hedra fmt model.hedra -w
npx hedra list snub
```

The Blender scene is lit by two area lights and three soft boxes, invisible to the camera, which glass and polished metal reflect. The 3D view of the studio reflects the same soft boxes and the same sky, so that metals look in it as they will in the render. The image is laid on the background of the studio's theme, or that of `studio(…)`, to the exact colour. With `--lighting night`, the lamps become a faint moonlight and the soft boxes dim: what the model emits (lit windows, lamps, neon) lights it.

### Tests and coverage

```bash
npm test                   # Node tests (parser, rules, sliders, 792 polyhedra, exports, MCP, CLI, translations)
npm run test:e2e           # Playwright E2E tests (DOM, WebGL, 3D handle dragging, real downloads)
npm run test:coverage:all  # Combined Node + Playwright V8 coverage (~93% on src/*.js; with -- --uncovered, lists the lines not covered)
```

The E2E tests draw the 3D on the processor. Two environment variables change that: `E2E_ANGLE` uses the graphics card, which is faster (`d3d11` on Windows, `metal` on macOS, `gl` on Linux), and `E2E_CHANNEL` runs an installed browser (`msedge`, `chrome`) instead of Playwright's Chromium.

### MCP server (control by an AI agent)

Polyhedra Studio includes an **MCP** server (`stdio` + live WebSocket bridge on `ws://127.0.0.1:5180`) in [mcp/server.js](mcp/server.js). It lets an AI agent (Antigravity, Claude Desktop, Cursor…) explore the 792 polyhedra, check Manifold watertightness, export STL files, **send Hedra code live to the browser tab**, **capture 3D PNG renders** to iterate visually, read the view's camera and put back an exact one, tilt included, export the tab's model as a `.glb`, exactly as its GLB button does, to render it in Blender, and read the models saved in the browser (*My Models*), to correct them in one go. Several MCP servers can run at once (one per agent session): the first one holds the browser bridge, the others relay through it, and one of them takes it over when it stops.

```json
{
  "mcpServers": {
    "polyhedra-studio": {
      "command": "node",
      "args": ["/path/to/polyhedra-studio/mcp/server.js"]
    }
  }
}
```

Manual start: `npm run mcp`.

### Regenerating the JSON dataset and thumbnails (optional)

If you have a local mirror of `dmccooey.com/polyhedra/` in `public/dmccooey/polyhedra/` (kept out of Git), you can regenerate `public/polyhedra-data/` with:

```bash
node scripts/build-catalog.mjs
```

---

## Credits and geometric data

The geometric coordinates of the 792 polyhedra included in `public/polyhedra-data/` come from the [Visual Polyhedra](https://dmccooey.com/polyhedra/) website by **David I. McCooey**, used with his kind permission. References to third-party authors are shown in the interface for each polyhedron concerned, with their links, and all gathered on a [credits page](public/credits.html).

The photographs of the places (`public/backgrounds/`) come from [Poly Haven](https://polyhaven.com/hdris), in the public domain (CC0): Meadow 2 and Small Cathedral by Sergej Majboroda, Small Cave and Abandoned Greenhouse by Andreas Mischok, Snowy Forest Path 01 by Oliksiy Yakovlyev.
