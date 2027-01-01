# Model Maker Studio rebuild notes

## Studio rebuild
- Replaced the old tab-and-drawer interface with a mobile-first Create / Object / Rig / Material / AI / Project workspace.
- Added more object primitives and prop kits, numeric transforms, mesh inspection, image texturing and one-step geometry subdivision.
- Added safer phone rendering defaults and sculpt pointer throttling.
- Added dedicated rig presets, octahedral bone selection, X-ray display, numeric bone positioning, weight painting, normalization and test bend.
- Added a single-stroke finger workflow that refines one selected finger chain and paints weights near the traced path.
- Added reset-to-unbound recovery for a rigged project that has been reopened without its in-memory backup.
- Added local IndexedDB autosave, project backup/restore, limited undo/redo and GLB/OBJ/STL export.
- Retained the TRELLIS.2 Hugging Face bridge with runtime-only token entry and explicit remote-service error reporting.
- Bumped the service-worker cache to v3.

## 2026-12-30 — Anatomical bone labels
- Added a viewport callout that follows the selected joint and shows its anatomical location plus the exact rig-bone name.
- Added a Bone labels On/Off control in the Rig panel.
- Bumped the service-worker cache version so deployed browsers fetch the updated interface.
- Bone labels work with both viewport marker selection and the Bone list.


## Major update — Guided Whole-Body Rigging

- Added named landmark placement by tap with front-view X/Y and side-view depth passes.
- Added guided centreline, arm and leg tracing to propose named joints along complete body chains.
- Added optional mesh-surface targeting to help avoid hair/clothing meshes when the source character has separate parts.
- Added left-to-right mirroring, optional right-side corrections, landmark preview dots, per-landmark undo and clear controls.
- Added Guided Humanoid build, pre-bind validation checks, Root-based whole-skeleton selection and a pre-bind centre-root helper. The validation summary now reports how many landmarks received side-depth refinement.
- Guided landmarks are stored in the selected character's user data and therefore travel with local autosave and `.mmproj` project serialization.
- Preserved the automatic presets, individual bone editing, X-ray, bone labels, binding, finger tracing, weight tools, animation previews and export workflow. On phones, placement and tracing automatically collapse the Rig drawer so the viewport remains unobstructed.
- Bumped the service-worker cache to v5 so deployed browsers fetch the updated app shell.

## Scope and verification

Guided placements are surface-raycast geometry guides, not semantic AI or volumetric anatomy detection. Front and side passes together improve 3D placement but must still be inspected. JavaScript syntax, UI element references, and archive integrity were checked. A live browser/Android runtime test was not available in this build session.


## GYLPH stylised character authoring update
- Added a **GYLPH Block Humanoid** preset with a neutral Root control and the 22 core bone names used by the approved GYLPH v6 character skeleton.
- Added preview clips for Jump, Fall, Landing, Slash, Dash, Hit and Cast alongside Idle, Walk and Wave.
- Generated preview clips are registered with the selected character so the existing GLB exporter can include them.
- Bumped the service-worker cache to v6.
- These are authoring/blockout tools; final race meshes, face assets, clothing models and production combat animation still require separate asset work.

- Added guided GYLPH race skeleton targets for Dwarf, Angel, Snakefolk and Draconic, with matching wing/tail extension chains.
- Added an original low-poly GYLPH block character starter in the Create panel.
- Changed preview playback so Idle/Walk/Sprint loop while Wave, Jump, Fall, Landing and combat actions play once.
- Added Model Maker GitHub Actions checks for module syntax and key new feature hooks.

 
## Classic block avatars and Animation workspace
- Rebuilt the male/female classic block Human starters with rounded R6-like proportions, layered hair, facial details, segmented limbs and curved C-grip hands; retained an armoured Vanguard example.
- Added a dedicated Animate bottom tab. Moved character motion presets out of Rig.
- Added a transform keyframe timeline for selected objects, with add/update/remove/clear keys, scrubbing, playback and clip saving.
- Added Sprint preview and six colour-editable FX starters: slash, impact burst, ground slam, beam attack, energy orb and nova explosion.
- Fixed single-element querySelector calls incorrectly used with forEach; this stopped panel/control initialization and is the reason the GYLPH Block card could appear to do nothing.
- Bumped the service-worker cache to v9.


## R15 modular character workshop
- Replaced the disconnected-piece R6-like starter with a new R15-inspired procedural Human using a named Root/core hierarchy and articulated body segments.
- Added overlapping shoulder, elbow, wrist, hip, knee and ankle geometry; added articulated C-grip hands with three-joint thumb/index/middle/ring/little chains.
- Added character proportions: height, build, head, arm thickness and leg thickness.
- Added attachable human/wolf heads, horns, ears, wings, segmented tail, extra arms and standalone torso/limb parts.
- Added nested Project-tree selection for attached character accessories and a desktop-style viewport/inspector layout toggle.
- R15 characters are recognised as already articulated; generic proximity-weight Bind Skin and finger trace are intentionally bypassed for this rig type.
- Added Blockbench, Mesh Editor and Three.js Editor as optional external browser-tool links; these are not embedded into Model Maker.
- Bumped offline service-worker cache to v11 and precached the new character workbench module.

 
## R15 joint refinements
- Adjusted the R15 base height closer to the 2.15 m target.
- Increased upper-arm/shoulder and foot/ankle overlap to reduce visible seams while posing.
- Narrowed finger segments slightly so individual digits remain separated instead of reading as a fused mitten.
- Bumped installed-app cache to v12.
