# Model Maker Studio — Full rebuild

A phone-first browser 3D workspace focused on building props and objects, editing meshes, and preparing characters for rigging. This is a clean replacement for the previous Model Maker front end.

## What is included

### Build and edit objects
- Primitives: cube, sphere, cylinder, cone, torus, capsule, plane, rounded box, gear, pipe, rock, stairs, icosphere and torus knot.
- Starter prop kits: table, chair, crate, barrel, sword and practice mannequin.
- Import GLB/GLTF, OBJ and STL. A single-file **GLB** is the most reliable import format.
- Move, rotate, scale, duplicate, mirror-copy, rename, separate grouped parts and delete.
- Numeric position and size controls, frame/focus selected, front/side/top/perspective views and grid toggle.
- Smooth shading, wireframe, one-step mesh subdivision, push/pull/smooth sculpting.
- PBR colour, roughness and metalness controls, studio lighting presets and image textures for UV-mapped meshes.
- Mesh inspection: mesh parts, vertices, triangles, materials, UV presence, skinning and bone count.

### Rigging
- Starting presets for humanoid, quadruped, bird, spider, serpent and simple rigs.
- Local geometry scan that suggests a rig type. It is a shape heuristic, not semantic AI.
- Blender-style octahedral bone segments, joint markers, X-ray display, bone list, direct bone selection, frame bone and numeric XYZ positioning. Tap a joint or bone to show a viewport label with its anatomical location and exact rig-bone name; the label follows the selected bone as the view moves.
- Automatic proximity-based skin weights, bind, rest pose, weight normalization, brush-based weight add/remove and a test bend.
- Humanoid preset includes a palm and five starter finger chains per hand.
- **Guided finger trace:** bind the humanoid rig, choose the hand side and finger, tap **Trace finger**, then drag one stroke from the palm/base along that finger to its tip. The app refines the three-segment chain and paints nearby vertices onto that chain. Retracing the same finger updates its existing chain rather than making duplicate bones.
- Reset Rig restores the session's original unbound model when that backup is still in memory. If a bound project is reopened later, Reset Rig restores the saved rest pose and converts the skinned result back to editable static meshes.

### AI and project safety
- Image-to-3D through Microsoft TRELLIS.2 hosted on Hugging Face. It uses the Hugging Face token entered in the AI panel at runtime only; the token is not stored in the project, autosave or source files.
- Local browser autosave through IndexedDB, manual `.mmproj` backup/restore, and scene undo/redo (last eight snapshots).
- GLB export for meshes, PBR materials and skinning; OBJ/STL exports are static geometry formats.
- PWA manifest and service worker for installability and caching of the app shell.

## Phone workflow

### Build an object
1. Open **Create** and add a primitive or prop kit.
2. Select it and open **Object** to rename, move, rotate, scale, duplicate, mirror or separate parts.
3. Use **Subdivide mesh** before detailed sculpting. It adds real geometry; it does not just smooth the display.
4. Use **Sculpt** for small push/pull/smooth edits. Duplicate the object before destructive edits.
5. Add a material or image texture. Image textures require UV coordinates.
6. Save a project backup before large edits.

### Rig a character and fingers
1. Import a character mesh or add the practice mannequin. Select the top-level model.
2. Open **Rig**. Use **Analyze model shape** as a suggestion, then choose **Humanoid** for a person.
3. Tap **Create / rebuild rig**. Inspect the bone dots and octahedral bone segments; move any misplaced joints before binding.
4. Tap joints to inspect their anatomical labels and exact rig names. Use the Bone list if a marker is hard to tap; the floating label follows the selected bone.
5. Tap **Bind skin**. This creates the skinned meshes and assigns an initial proximity-based weight distribution.
6. For a finger, choose **Left/Right** and the finger name, then tap **Trace finger**.
7. Zoom in so the finger is clearly visible. Drag from the palm end toward the fingertip in one continuous line. The gesture line appears over the viewport while you trace.
8. Repeat for the other fingers that need refinement. Adjust selection width if too few or too many vertices are affected. Use **Test bend**, **Rest pose** and weight painting to inspect the result.
9. Export GLB when the rig is ready. Keep a separate `.mmproj` backup too.

## Important limitations

- This is a lightweight browser studio, not a full Blender replacement. It does not currently provide advanced retopology, sculpt remeshing, UV unwrapping, Boolean modelling, loop-cut editing, a full keyframe authoring timeline or professional heat/voxel skinning.
- Automatic skinning uses distance to bone segments. It is a practical starting point, not a guarantee of production-quality deformation. Inspect every joint and bend before using a character in a game.
- Finger tracing is a **guided single-finger stroke**, not automatic recognition of every finger in an entire hand image. You choose the finger, then trace it. The palm and finger bones are created by the humanoid preset; the stroke refines the selected finger and its weights.
- The trace follows visible mesh intersections. If the hand is occluded, turn the model to expose the finger and trace again. Very low-poly fingers may not have enough vertices to bend smoothly; subdivide the unrigged mesh before creating the rig.
- The anatomy scan estimates shape from geometry. It can misclassify unusual, lying-down, fused or heavily stylized models. Treat its preset as a suggestion and inspect it before binding.
- OBJ and STL do not preserve rigging. Use GLB for a skinned character. OBJ import does not load a companion MTL file; GLB is preferred for materials and textures. Multi-file GLTF references may not resolve when imported from a single file picker; use GLB when possible.
- TRELLIS.2 is a remote GPU service. Its availability, queue, free GPU allowance and output quality are outside this app's control. Start with a clear image of one isolated object and 512 resolution / 100k faces.
- Local autosave stays in the current browser/device. It does not sync to GitHub. Download `.mmproj` backups regularly. Imported animation clips are not preserved in `.mmproj` backups; export a GLB when you need to keep an imported rig/animation asset together.
- The previous app’s 2.5D photo cut-out/relief builder and local MediaPipe photo-pose estimation are not carried into this clean rewrite. Image-to-3D remains available through TRELLIS.2.
- The browser must be online to download the Three.js runtime from jsDelivr and to use TRELLIS.2. The service worker caches the local app shell, not the third-party Three.js CDN modules.
- This build was statically checked for JavaScript syntax, file references and archive integrity. It has not been exercised on your specific Android phone or real production meshes in a live browser session. Test with the practice mannequin and a duplicate of any important model first.

## Runtime requirements

- Host as a secure HTTPS site (GitHub Pages is suitable).
- A modern browser with WebGL 2, JavaScript modules, IndexedDB and service-worker support.
- Internet access for the Three.js CDN and optional Hugging Face generation.

## Files required in the repository root

`index.html`, `styles.css`, `app.js`, `rig.js`, `anatomy.js`, `trellis.js`, `manifest.json`, `sw.js`, `icon.svg`, `icon-192.png` and `icon-512.png`.

The other Markdown/text files in this package are documentation. The new app does not import the old v22 modules such as `inflate.js`, `fit.js`, `paint.js`, `anim.js`, `project.js`, `views.js`, `strip.js`, `mannequin.js`, `sculpt.js` or `ai.js`; they can be removed from the repository later once the replacement is confirmed working. They are not needed by this build.
