# GYLPH Block Character Pipeline

## Target aesthetic

Create original, clean, low-poly/block-stylised characters for GYLPH. The Roblox-like silhouette is a modelling reference only; do not import ripped Roblox geometry, textures, animations or branded assets.

Prefer readable large shapes, flat or slightly rounded surfaces, simple hands, clear silhouettes and limited material slots. This should remain lightweight on Android and easy to replace with higher-quality assets later.

## Rig options

### GYLPH Block Humanoid
- Use the GYLPH Block Humanoid preset.
- It creates a neutral Root control plus the 22 core bone names from the approved v6 skeleton.
- It intentionally has no finger bones; the block-hand mesh can remain a rigid/simple hand at this stage.
- The guided landmark builder can create this preset from front/side taps and body-chain strokes.
- It is the preferred base for standard biped races that reuse the existing movement animation contract.

### Detailed Humanoid
- Use the existing full Humanoid preset where individually articulated fingers are needed.
- It is larger and more expensive to refine, especially on phone.
- Do not use its non-canonical bone names as a direct substitute for GYLPH core clips without retargeting.

## Core animation preview clips

Model Maker can create short blockout clips: Idle, Walk, Wave, Jump, Fall, Landing, Slash, Dash, Hit and Cast.
These are preview clips, not production animation. They are registered with the character so the existing GLB exporter can include them. After making clips, export a GLB; the .mmproj backup format does not currently preserve the animation clip collection.

## Scale and runtime
GYLPH standard uses 2.15 m visual height, collision radius 0.36 m, collision height 1.95 m and a 1.20 m camera target. The game keeps those values for the existing v6 character. Race-specific profiles have separate settings; use the target race mesh to verify its actual bounds before shipping.

## Clothing and equipment
- Weapons, backpacks, helmets and similar rigid props can be attached to named sockets in the GYLPH runtime.
- Clothing that bends needs its own skinned mesh weighted to the same core bones and bind/rest pose.
- Do not attach flexible clothing as a rigid prop.
- Keep the face in a separate simple design pass: eye and mouth mesh variants or texture/material variants first, morph-target facial animation later.

## Export and validation
1. Save an .mmproj backup.
2. Create the GYLPH Block rig.
3. Bind and test bends.
4. Preview Jump, Fall, Landing, Slash and other needed clips.
5. Export GLB.
6. Inspect that all 22 names remain in the exported skeleton and that all animation tracks target existing names.
7. Check front, side and three-quarter views, feet contact, collision and camera in GYLPH.

## Race-specific rig presets

Model Maker also offers Guided Rig target options for:
- **GYLPH Dwarf:** the same 22-bone core, positioned from the shorter/broader source mesh bounds. The model itself must be authored with dwarf proportions.
- **GYLPH Angel:** the core plus Left/Right WingRoot, WingMid and WingTip joints.
- **GYLPH Snakefolk:** the core plus TailRoot and Tail_01 through Tail_08. The lower tail positions are an initial chain guide; adjust to the actual serpentine mesh.
- **GYLPH Draconic:** the core plus wing chains and TailRoot/Tail_01 through Tail_05.

These are skeleton blueprints, not finished race assets. Snakefolk retains the humanoid core names for shared animation compatibility; its leg branches may be unused or hidden by the final serpentine mesh. It will need its own tail-aware movement and collision system before gameplay.
