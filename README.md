# BrushNormal

A browser-based painterly texture studio for Blender artists, inspired by Cody Gindy's Object Space Normal Map painting technique.

Upload a **Normal map** (Object Space or Tangent Space) and an optional **Base color** texture, and BrushNormal repaints both using synchronized procedural brush strokes—so every brushstroke on your color map aligns 1:1 with its lighting facet on the normal map.

## Features

- **Synchronized Normal + Color Painting**: Structure-tensor flow field, bilateral-aware Kuwahara faceting, and multi-layer procedural brush stamping (`Flat Oil`, `Impasto Knife`, `Soft Gouache`, `Dry Bristle`).
- **Transition Bleed Control**: Lock brush strokes cleanly at sharp color boundaries (like character eyes) at `0%`, or bleed paint freely across edges at `100%`.
- **Brush Engine & Presets**: 6 presets (`Flat oil`, `Impasto`, `Gouache`, `Dry brush`, `Subtle`, `Chunky`), main controls (`Brush size`, `Color jitter`, `Bristle relief`, `Transition bleed`) plus collapsible **Additional settings** (`Facet flattening`, `Stroke density`, `Follow surface flow`, `Normal tilt jitter`, `Protect edges`, `UV margin pad`).
- **Manual Brush Mode**: Paint linked normal + color strokes directly on the texture (`Alt+click` to sample a facet, `Ctrl+Z` / `Ctrl+Shift+Z` for undo/redo).
- **Clear Upload Slots & Swap**: Labeled `1. Normal map` and `2. Base color` dropzones with a one-click **Swap normal & color** button and automatic mismatch warning.
- **Live 3D Preview**: Orbit around built-in shapes (`Vase`, `Sphere`, `Box`, `Knot`) or load your own `.glb`, `.gltf`, or `.obj` mesh with movable directional lighting and normal strength control.
- **Blender Ready Export**: Lossless PNG downloads (`painted_normal.png`, `painted_color.png`) at original resolution with automatic normal vector re-normalization, UV margin padding, and a copyable `bpy` shader setup snippet.

## Run Locally

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
```

## Blender Shader Setup

1. Load `painted_normal.png` in an **Image Texture** node with Color Space set to **Non-Color**.
2. Connect it to a **Normal Map** node set to **Object Space** (or **Tangent Space** if you baked Tangent Space).
3. Connect **Normal Map → Normal** into **Principled BSDF → Normal**.
4. Load `painted_color.png` with Color Space set to **sRGB** into **Principled BSDF → Base Color**.
