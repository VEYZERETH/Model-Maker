# Features and practical limits

| Area | Included | Important limit |
|---|---|---|
| Object creation | 14 primitives and 6 prop kits | Not a full node-based procedural modeller |
| Mesh editing | Transform, duplicate, mirror, separate, smooth shading, subdivision, sculpt | No Boolean tools, retopology or advanced remeshing |
| Materials | PBR colour, roughness, metalness, lighting and UV image textures | No UV unwrap editor |
| Import | GLB/GLTF, OBJ and STL | Single-file GLB recommended; OBJ MTL and external GLTF resources are not bundled |
| Export | GLB, OBJ and STL | OBJ/STL do not carry skeletal animation or skinning |
| Rigging | Human, quadruped, bird, spider, serpent and simple presets | Presets are starting estimates; inspect and adjust before binding |
| Skin weights | Proximity-based automatic weights, weight brush, normalization, test bend | Not professional heat/voxel binding; manual cleanup may be needed |
| Fingers | Palm + five starter chains per hand, drag-to-trace one finger | User chooses each finger and traces it; no full-hand semantic auto-detection |
| Animation | Imported clip playback and simple Idle / Walk / Wave previews | No full custom keyframe timeline editor in this rebuild |
| Project safety | IndexedDB autosave, `.mmproj` backup, undo/redo | Autosave is local to one browser; animation clip library is not included in `.mmproj` |
| AI 3D | TRELLIS.2 Hugging Face bridge | Remote queue, GPU allowance and quality are not guaranteed |

## Suggested order for clean finger deformation

1. Prepare enough mesh geometry around the fingers before rigging. Use Subdivide Mesh on the unrigged model when appropriate.
2. Create a Humanoid starting rig and correct the hand/palm position.
3. Bind the skin once the skeleton placement looks right.
4. Trace the finger from palm to tip, with the hand rotated so the selected finger is clearly visible.
5. Use the width slider to control the screen-space selection band.
6. Bend/test the finger and inspect the weight distribution. Re-trace to replace that finger's current chain placement and weight selection.

The legacy 2.5D photo-cutout/relief builder and MediaPipe photo-pose estimator from the previous app are not part of this clean rebuild; the TRELLIS.2 image-to-3D route remains.

A finger trace creates/refines three connected bone segments. It does not increase mesh resolution automatically. If the finger barely has any vertices, no weighting algorithm can make it bend smoothly without additional topology.


## Guided Whole-Body Rigging (new)

- Tap named landmarks in Front view for X/Y placement, then use Side view to refine Z depth.
- Trace the torso centreline, either arm or either leg in Front and Side passes. The app samples the visible target mesh and interpolates named landmarks along the traced path.
- Choose all visible mesh surfaces or a separate body mesh where available.
- Mirror left-side landmarks to the right, then optionally place right-side corrections.
- Preview guide markers, undo the most recent landmark edit, clear one/all landmarks, build a Humanoid skeleton and run geometric pre-bind checks.
- Select the entire skeleton by selecting Root; the transform gizmo moves all descendants together. Centre rig root is intended for pre-bind alignment.

Limitations: geometry-only tracing does not understand anatomy, hair, clothes or internal bone centres. Front and Side passes are 2.5D guides whose resulting 3D joints require visual inspection. The guided builder targets the Humanoid preset; other rig presets continue to use automatic creation.
