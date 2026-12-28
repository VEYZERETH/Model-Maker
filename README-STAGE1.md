# Model Maker v24 — Stage 1 Rigging Studio

This is a replacement-file update for the existing VEYZERETH/Model-Maker repository. It keeps the current editor architecture and its existing project database. It does not replace or delete your saved models.

## Files in this ZIP

- `rig.js` — Stage 1 armature workspace, hand landmark workflow, finger bone fitting, and weight correction tools.
- `trellis.js` — improved Gradio SSE handling; processes a final completion event even when the stream closes without its usual blank-line delimiter.
- `sw.js` — updates the service-worker cache namespace to `model-maker-v24-stage1`.
- `PHONE-INSTALL.txt` — phone-based installation steps.

## Stage 1 tools included

1. An editable armature group inside the character, with whole-armature Move, Rotate and Scale controls.
2. Frame Character, Fit Armature and Reset Armature actions.
3. Existing human, quadruped, bird, spider, serpent and creature starting rigs retained.
4. Existing octahedral bones, dots, stick display, X-ray, mirrored joint movement, XYZ numeric positioning and depth adjustment retained.
5. Hand focus plus a four-point finger workflow: MCP, PIP, DIP and fingertip.
6. Generate marked finger chains for one finger or all marked fingers on one hand.
7. Automatic bind-time weights retained, plus Normalize Weights, Smooth Weights and Validate Rig tools.
8. Existing Weight Paint brushes remain available.
9. TRELLIS.2 queue stream now flushes and checks the trailing SSE event at stream end.

## Important limits

- Hand Focus is a close-up working view; it does not destructively cut the hand out of a single connected mesh.
- Landmark-based finger fitting requires the user to mark four points per finger on the visible hand surface. It is not yet a no-input semantic hand detector.
- Smooth Weights is limited to indexed meshes with at most 20,000 vertices per mesh for mobile memory safety. Larger meshes can still use the existing Weight Paint Smooth brush.
- Automatic bind weights are distance-based starting weights. Always test the deformation and correct weights where needed.
- The TRELLIS fix handles incomplete final SSE framing. It cannot prevent Microsoft/Hugging Face Space outages, GPU quota limits, or server-side timeouts.

## Files deliberately left unchanged

Do not replace `app.js`, `index.html`, `fit.js`, `paint.js`, `project.js`, `anatomy.js`, `mannequin.js`, `anim.js`, `sculpt.js`, `inflate.js`, `ai.js`, or other existing modules. The new Rigging Studio panel is inserted by `rig.js` into the existing Rig drawer.
