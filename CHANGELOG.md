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
