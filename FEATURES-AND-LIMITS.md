# Features and practical limits

| Area | Included | Important limit |
|---|---|---|
| Object creation | 14 primitives and 6 prop kits | Not a full node-based procedural modeller |
| Mesh editing | Transform, duplicate, mirror, separate, smooth shading, subdivision, sculpt | No Boolean tools, retopology or advanced remeshing |
| Materials | PBR colour, roughness, metalness, lighting and UV image textures | No UV unwrap editor |
| Import | GLB/GLTF, animated FBX, OBJ and STL | GLB recommended; FBX sidecar textures/materials may need relinking; OBJ MTL and external GLTF resources are not bundled |
| Export | Scene GLB and selected-character GLB with registered clips; OBJ and STL | OBJ/STL do not carry skeletal animation or skinning; FBX export is not implemented |
| Rigging | Human, GYLPH Block Humanoid (22 animation-compatible core names + Root control), quadruped, bird, spider, serpent and simple presets | Presets are starting estimates; inspect and adjust before binding |
| Skin weights | Proximity-based automatic weights, weight brush, normalization, test bend | Not professional heat/voxel binding; manual cleanup may be needed |
| Fingers | Palm + five starter chains per hand, drag-to-trace one finger | User chooses each finger and traces it; no full-hand semantic auto-detection |
| Animation | Imported clip playback plus Idle, Walk, Wave, Jump, Fall, Landing, Slash, Dash, Hit and Cast preview clips; generated presets are included in GLB export | No facial animation or full game combat logic; inspect each exported clip on the target rig |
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
- Preview guide markers, undo the most recent landmark edit, clear one/all landmarks, build either a Detailed Humanoid or GYLPH race skeleton and run geometric pre-bind checks.
- Select the entire skeleton by selecting Root; the transform gizmo moves all descendants together. Centre rig root is intended for pre-bind alignment.

Limitations: geometry-only tracing does not understand anatomy, hair, clothes or internal bone centres. Front and Side passes are 2.5D guides whose resulting 3D joints require visual inspection. The guided builder supports Detailed Humanoid, GYLPH Block, GYLPH Dwarf, GYLPH Angel, GYLPH Snakefolk and GYLPH Draconic targets. Other non-GYLPH rig presets continue to use automatic creation.


## GYLPH block-character pipeline

- Choose **GYLPH Block Humanoid** for stylised blocky characters. It creates a neutral Root control plus the 22 core names used by the approved GYLPH v6 skeleton: Hips, Spine, Chest, UpperChest, Neck, Head, shoulders, upper/lower arms, hands, upper/lower legs, feet and toes.
- This preset intentionally omits finger chains to keep the game rig lightweight. Use it for block-style hands; use the regular Humanoid preset where articulated fingers are needed.
- Build and bind the skeleton, preview the short game-style clips, then export GLB. Generated clips are registered with the selected character and are included in GLB export.
- GYLPH's current movement controller still chooses its own embedded Idle/Walk/Sprint/Jump/Fall/Landing reference clips by name. Model Maker previews are an authoring/export tool; they do not automatically replace the live game's clips.

## Animation preview clips

Idle, Walk, Wave, Jump, Fall, Landing, Slash, Dash, Hit and Cast are lightweight preview motions. They are intended as blockout clips for timing and silhouette, not final combat animation. Use a duplicated project/model before editing a character, test on the actual skeleton, and export GLB to preserve the generated clips.

 
## GYLPH race extension skeletons

- GYLPH Dwarf uses the 22-bone core against a shorter/broader source mesh; the model proportions must be created in the mesh itself.
- GYLPH Angel adds Left/Right WingRoot, WingMid and WingTip chains.
- GYLPH Snakefolk adds TailRoot and Tail_01 through Tail_08. It retains the humanoid core names for compatibility; its final serpentine mesh may not use the two leg branches.
- GYLPH Draconic adds both wing chains and TailRoot/Tail_01 through Tail_05.
- These are skeleton templates. They do not create final race meshes or special locomotion/collision systems. Inspect and adjust the extension bones to each race mesh.

 
## GYLPH race extension skeletons

- GYLPH Dwarf uses the 22-bone core against a shorter/broader source mesh; the model proportions must be created in the mesh itself.
- GYLPH Angel adds Left/Right WingRoot, WingMid and WingTip chains.
- GYLPH Snakefolk adds TailRoot and Tail_01 through Tail_08. It retains the humanoid core names for compatibility; its final serpentine mesh may not use the two leg branches.
- GYLPH Draconic adds both wing chains and TailRoot/Tail_01 through Tail_05.
- These are skeleton templates. They do not create final race meshes or special locomotion/collision systems. Inspect and adjust the extension bones to each race mesh.


## R15 modular character workshop (new foundation)

- The R15-inspired Human starter is created from original procedural geometry using the user-supplied reference for proportion guidance only. The uploaded reference mesh is not bundled in Model Maker.
- The character is already articulated: body meshes are parented to named bones. This rigid-part approach avoids running generic proximity-weight skin binding over the blockout body. The R15 starter does not need Bind Skin.
- Arms, hands, fingers, legs and feet each have their own named joint hierarchy; shoulder/elbow/wrist and hip/knee/ankle parts overlap to reduce visible gaps when posed.
- Proportion controls adjust height, build, head size, arm thickness and leg thickness.
- The modular part library contains human/wolf heads, horn and ear pairs, articulated wings, a segmented tail, an extra arm and separate base body parts. Parts attach to named character bones and can be selected independently.
- The desktop-style layout changes the app arrangement only. It cannot run the native Blender desktop application inside Chrome.
- External options linked from Character: Blockbench Web (mobile-capable PWA and keyframe animation), Mesh Editor (touch/browser modelling, sculpting, rigging and animation tools) and Three.js Editor (scene/GLB inspection). They remain separate apps and are not embedded in Model Maker.
- Limit: this first model is a low-poly articulated blockout, not a final high-detail production character or a full smooth-deformation skinned character. Test shoulder, elbow, wrist, hip, knee and ankle bends before producing clothing/armour variants.
