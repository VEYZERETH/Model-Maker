# Model Maker Studio — Full rebuild

A phone-first browser 3D workspace focused on building props and objects, editing meshes, and preparing characters for rigging. This is a clean replacement for the previous Model Maker front end.

## What is included

### Build and edit objects
- Primitives: cube, sphere, cylinder, cone, torus, capsule, plane, rounded box, gear, pipe, rock, stairs, icosphere and torus knot.
- Starter prop kits: table, chair, crate, barrel, sword and practice mannequin.
- Original classic block-avatar starters: Human Male, Human Female and Vanguard Armour. Each is built from separate named, rounded geometry parts; creating one automatically selects the GYLPH Block rig preset. The female base uses a slightly narrower waist and a modestly fuller chest silhouette. Hair, face details, shirt, trousers and armour layers are separate editable meshes.
- Import GLB/GLTF, animated FBX, OBJ and STL. FBX imports include embedded animation clips where supported by the source; a single-file **GLB** remains the most reliable choice for textures and full scene interchange.
- Move, rotate, scale, duplicate, mirror-copy, rename, separate grouped parts and delete.
- Numeric position and size controls, frame/focus selected, front/side/top/perspective views and grid toggle.
- Smooth shading, wireframe, one-step mesh subdivision, push/pull/smooth sculpting.
- PBR colour, roughness and metalness controls, studio lighting presets and image textures for UV-mapped meshes.
- Mesh inspection: mesh parts, vertices, triangles, materials, UV presence, skinning and bone count.

### Rigging
- Starting presets for GYLPH Block Humanoid (22 game-compatible core bone names plus Root), detailed humanoid, quadruped, bird, spider, serpent and simple rigs.
- Local geometry scan that suggests a rig type. It is a shape heuristic, not semantic AI.
- **Guided Whole-Body Rigging:** place named anatomical landmarks by tapping the model, or trace a torso, arm or leg chain in one continuous stroke. Front view stores width/height (X/Y); Side view refines depth (Z). Guided landmark data is saved inside the character's project data, independently of the generated skeleton.
- Optional mesh-surface targeting for guided taps and traces. If a character has separate body, hair and clothing meshes, choose the body mesh; if it is one combined mesh, use all visible surfaces. This is object selection, not AI anatomy recognition.
- Automatic left-to-right landmark mirroring with optional individual right-side corrections, per-landmark undo, clear-selected/clear-all, visible landmark preview markers and a pre-bind skeleton validation check.
- Build guided landmarks into either the detailed Humanoid hierarchy or the GYLPH Block Humanoid. The block preset uses the exact 22 GYLPH animation bone names plus a neutral Root control; it omits finger chains for a lighter, block-style game character.
- Blender-style octahedral bone segments, joint markers, X-ray display, bone list, direct bone selection, frame bone and numeric XYZ positioning. Tap a joint or bone to show a viewport label with its anatomical location and exact rig-bone name; the label follows the selected bone as the view moves.
- **Select entire skeleton** attaches the transform gizmo to Root so all descendants move together. **Centre rig root** places Root near the centre of the model's feet before binding. After binding, moving Root moves the complete skinned character.
- Automatic proximity-based skin weights, bind, rest pose, weight normalization, brush-based weight add/remove and a test bend.
- Humanoid preset includes a palm and five starter finger chains per hand.
- **Guided finger trace:** bind the humanoid rig, choose the hand side and finger, tap **Trace finger**, then drag one stroke from the palm/base along that finger to its tip. The app refines the three-segment chain and paints nearby vertices onto that chain. Retracing the same finger updates its existing chain rather than making duplicate bones.
- Reset Rig restores the session's original unbound model when that backup is still in memory. If a bound project is reopened later, Reset Rig restores the saved rest pose and converts the skinned result back to editable static meshes.

### AI and project safety
- Image-to-3D through Microsoft TRELLIS.2 hosted on Hugging Face. It uses the Hugging Face token entered in the AI panel at runtime only; the token is not stored in the project, autosave or source files.
- Local browser autosave through IndexedDB, manual `.mmproj` backup/restore, and scene undo/redo (last eight snapshots).
- Scene GLB export and selected-character GLB export for meshes, PBR materials, skinning and registered animation clips; OBJ/STL exports are static geometry formats.
- Animated FBX import through Three.js FBXLoader, with imported clips available in the Animation workspace.
- Blender/Roblox hand-off guidance for RBXMonkey, Blender2Roblox and Staticaliza's Blender animation toolkit. These are optional desktop tools; the browser app does not install or run Blender/Studio plug-ins.
- PWA manifest and service worker for installability and caching of the app shell.

## Phone workflow

### Build an object
1. Open **Create** and add a primitive or prop kit.
2. Select it and open **Object** to rename, move, rotate, scale, duplicate, mirror or separate parts.
3. Use **Subdivide mesh** before detailed sculpting. It adds real geometry; it does not just smooth the display.
4. Use **Sculpt** for small push/pull/smooth edits. Duplicate the object before destructive edits.
5. Add a material or image texture. Image textures require UV coordinates.
6. Save a project backup before large edits.

### Guided whole-body rigging on a phone
1. Import a character mesh or add the practice mannequin. Select the top-level model, open **Rig**, and download a `.mmproj` backup before major rigging work.
2. In **Guided Whole-Body Rigging**, choose the target mesh surface. Use a separate body mesh if the character has separate hair/clothing parts; otherwise leave **All visible mesh surfaces**.
3. Choose **Front view · X/Y**. Select a named landmark, tap **Place selected landmark**, then tap its position on the character. The app advances to the next missing required landmark after each successful tap. Repeat for Root, Hips, Spine, Chest, Neck, Head and the left-side joints.
4. For depth, select the same landmark, choose **Side view · depth**, and tap its profile position. This updates Z while retaining its front-view X coordinate. Front placement and side-depth refinement are separate passes.
5. Fast path: trace **Torso**, **Left arm** and **Left leg** with **Trace chain · Front**, then select each same chain again and use **Trace chain · Side** to refine depth. On phones, starting a tap/trace automatically collapses the Rig drawer to give the viewport the full screen; reopen Rig from the bottom navigation between strokes. Those three chains supply the 14 required landmarks. Alternatively choose and place individual landmarks by tap, or trace the right-side chains for asymmetric characters. A stroke proposes the intermediate landmark positions; it does not understand anatomical semantics.
6. Leave **Mirror left-side landmarks to the right** enabled for a symmetrical first pass. Press **Mirror left → right now** to preview them, then select right-side landmarks individually to correct asymmetry if needed. Use **Undo last landmark** or clear controls if a tap was misplaced.
7. When all 14 required landmarks are placed, press **Build guided skeleton**. The builder creates the full Humanoid skeleton and interpolates intermediate thigh, shin and hand-base bones. It does not create a final bound skin yet.
8. Inspect **Front** and **Side** views. Tap **Check skeleton before binding** and review any warnings. Use **Select entire skeleton** to attach the gizmo to Root and move all bones together. **Centre rig root** is a pre-bind helper that puts Root near the model centre at the feet. Use the bone list and individual labels for smaller corrections.
9. Only when the skeleton is positioned correctly, press **Bind skin**. Binding generates initial proximity-based weights. Save another backup after binding.
10. For fingers, choose **Left/Right** and the finger name, then tap **Trace finger**. On phones the Rig drawer collapses automatically so the full hand stays visible. Zoom in and drag from the palm end toward the fingertip in one continuous line. The finger trace refines the three-segment chain and nearby weights. Repeat for the other fingers that need refinement.
11. Use **Test bend**, **Rest pose** and weight painting to inspect deformation. Export GLB when ready and keep a separate `.mmproj` backup too.

### Automatic rigging remains available
The original **Create / rebuild rig** workflow and non-humanoid presets remain available for quick starting rigs. Guided Whole-Body Rigging is an additional Humanoid-specific workflow, not a replacement.

## Important limitations

- This is a lightweight browser studio, not a full Blender replacement. It does not currently provide advanced retopology, sculpt remeshing, UV unwrapping, Boolean modelling, loop-cut editing or professional heat/voxel skinning.
- Automatic skinning uses distance to bone segments. It is a practical starting point, not a guarantee of production-quality deformation. Inspect every joint and bend before using a character in a game.
- Finger tracing is a **guided single-finger stroke**, not automatic recognition of every finger in an entire hand image. You choose the finger, then trace it. The palm and finger bones are created by the humanoid preset; the stroke refines the selected finger and its weights.
- The trace follows visible mesh intersections. If the hand is occluded, turn the model to expose the finger and trace again. Very low-poly fingers may not have enough vertices to bend smoothly; subdivide the unrigged mesh before creating the rig.
- The anatomy scan estimates shape from geometry. It can misclassify unusual, lying-down, fused or heavily stylized models. Treat its preset as a suggestion and inspect it before binding.
- Guided Whole-Body Rigging does not infer anatomy from pixels. A tap/trace is a geometric surface guide; it cannot know that a surface is hair, clothing or skin. Choosing a separate body mesh improves targeting when the source has separate mesh parts. Joined single-mesh characters may still require careful tapping and manual bone correction.
- Front and side passes are orthographic placement aids. The side pass updates depth and vertical alignment for the selected landmark/chain; it is not a full volumetric scan. Always inspect the built rig in both views, and treat the validation button as a geometric sanity check rather than an anatomy guarantee.
- The guided builder supports both Detailed Humanoid and GYLPH Block Humanoid outputs. The other automatic presets remain unchanged. Finger tracing still happens after skin binding, while whole-body landmarking/tracing happens before binding.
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

## GYLPH Block Character authoring

- Choose GYLPH Block Humanoid in Rig preset for a low-complexity game character. It creates the approved GYLPH core names Hips, Spine, Chest, UpperChest, Neck, Head, left/right shoulders and upper/lower arms/hands, and left/right upper/lower legs/feet/toes. A neutral Root control is added above Hips for whole-rig positioning.
- In Guided Whole-Body Rigging, choose GYLPH Block Humanoid as the build target if you want landmark taps and torso/limb traces to position that compatible skeleton. Choose Detailed Humanoid when you need full finger chains.
- Use the new preview clips: Idle, Walk, Wave, Jump, Fall, Landing, Slash, Dash, Hit and Cast. These are short blockout animations. They are saved in the current in-memory character clip collection and included in Export GLB; .mmproj backup does not preserve this animation collection, so export GLB after creating clips.
- These core names are designed to match GYLPH's v6 animation contract. The extra neutral Root is a positioning control; it does not replace or rename Hips or any of the 22 core bones. Inspect the rest pose and exported GLB before integrating it into the game.

 
## Classic block-character and Animation workspace update

The Create panel now includes three original editable starters: Classic Human Male, Classic Human Female and Vanguard Armour. They use rounded block proportions, a larger head, separate limb pieces, C-grip hands, layered hair and a readable face. The female starter uses a narrower waist and a subtly fuller chest silhouette. These are original procedural meshes, not copied Roblox assets.

The bottom navigation now has a dedicated **Animate** workspace:
- Keyframe the selected object's position, rotation and scale on a time slider.
- Add, update, remove and clear keyframes; scrub to preview; save and play a clip.
- Rebuild custom clips from the saved project keyframe data when the object is selected again.
- Character pose previews (Idle, Walk, Sprint, Wave, Jump, Fall, Landing, Slash, Dash, Hit, Cast) are in Animate, not Rig.
- Six editable colour-based FX starters: Blade Slash, Impact Burst, Ground Slam, Beam Attack, Energy Orb and Nova Explosion.
- Apply the selected primary/accent colour to an effect or other selected mesh. Use Object/Material controls for per-part editing.

The first timeline supports transform keyframes for the selected top-level object. Bone-level character motion presets still require a created and bound rig. Export GLB after saving clips to retain the animation.


## R15 modular character workshop

The Character tab now builds an original procedural R15-inspired Human using a named articulated hierarchy. The uploaded reference GLB was used for proportions only; the reference file itself is not bundled or copied into the generated model.

- The starter contains separate torso, pelvis, upper/lower arms, hands, fingers, upper/lower legs, feet, head and hair geometry.
- Body parts are parented to their named bones from the start. This first low-poly style uses rigid articulated pieces with intentional overlap at shoulders, elbows, wrists, hips, knees and ankles. It does not rely on the old proximity-based automatic skin binder.
- The shared core includes Root, Hips, Spine, Chest, UpperChest, Neck, Head, shoulders, upper/lower arms, hands, upper/lower legs, feet and toes, plus three-joint finger chains.
- The Character Workshop exposes Height, Build, Head, Arms and Legs proportion controls.
- The modular parts shelf contains human/wolf heads, horns, ears, wings, a five-segment tail, an extra arm, torso, pelvis, upper arm, forearm, hand, thigh, shin and foot.
- Accessory groups attach to the owning character's named bones, stay independently selectable in the Project tree and can be moved or resized without losing the character's rig.
- The rig system recognises this model as already articulated. **Do not use Bind Skin** on it; use Create/Bind for imported unrigged meshes instead.
- Desktop layout is an optional responsive arrangement of the existing app, not Blender running inside the browser. It is most useful on a wider screen or phone in landscape.

The first R15 workshop is a procedural blockout foundation. It still needs visual checking, proportion tuning and bend testing on the target phone before it should be treated as a production-ready final avatar. For advanced external editing, the Character tab links to Blockbench, Mesh Editor and the Three.js Editor.
