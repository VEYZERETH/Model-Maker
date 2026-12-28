# Model Maker v22 — Phase 2 anatomy scan

This package combines the mobile-first rigging workspace from v21 with the first Phase 2 mesh-anatomy scanner and improved practice mannequins.

## Replace/add these files in the repository root

- Replace `index.html`
- Replace `rig.js`
- Replace `mannequin.js`
- Replace `sw.js`
- Add `anatomy.js`

Leave `app.js`, `fit.js`, `ai.js`, `anim.js`, `trellis.js`, and the other existing modules unchanged.

## What changed

- Adds **Scan mesh & auto-rig** to the Rig drawer.
- The scanner samples the selected unrigged model's 3D geometry in the browser. It does not upload the mesh or require an AI token.
- It suggests a starting rig for humanoid, quadruped, bird/winged, multi-limbed, serpentine, or custom-creature shapes.
- Improves quadruped, bird, spider-like and serpent starting skeleton placement to follow the model's longest horizontal axis.
- Limits the point sample used by the humanoid fitting routine to reduce phone memory and processing load.
- Rebuilds the male and female practice dummies with clearer torso, shoulders, arms, palms, fingers, thighs, knees, calves and feet in a neutral A-pose.
- Keeps the Blender-style octahedral bone display, XYZ movement, numeric joint positioning, and mobile drawers from v21.

## Test sequence

1. Open Model Maker and add a Male dummy or Female dummy from the Model drawer.
2. Open Rig and press **Scan mesh & auto-rig**.
3. Inspect the joints and adjust any that are misplaced.
4. Press Bind only after the skeleton looks right.
5. Test a few limb rotations. Use a duplicate or practice dummy first, not the only copy of an important character.

The scan is a geometry-based first-pass estimator, not a guarantee of perfect semantic anatomy. Unusual creatures, extra arms, unusual tails, or fused meshes may need manual joint and appendage editing before binding. The existing AI joints button remains picture-based and separate from the new mesh scanner.
