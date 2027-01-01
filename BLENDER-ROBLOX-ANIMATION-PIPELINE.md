# Blender and Roblox animation hand-off

Model Maker remains the phone-first character creation and preparation workspace. Advanced animation transfer to Roblox Studio is an optional desktop workflow; Blender and Roblox Studio plugins do not run inside this browser app.

## Model Maker hand-off

1. Create or import the character and finish its skeleton placement.
2. Export the selected character as a GLB from the Animate workspace. The export includes registered clips for that character.
3. Open the GLB in Blender and inspect the armature, mesh deformation, rest pose and bone names before making new animations.
4. Save a copy before changing bone names, hierarchy or rest transforms.

Model Maker can also import animated FBX files and exposes supported FBX animation clips in Animate. FBX textures that are stored as external sidecar files may need to be packed/relinked; GLB is usually the safer interchange format for mesh, material and animation together.

## Roblox Studio bridge options

### RBXMonkey

- Roblox Creator Store plugin: https://create.roblox.com/store/asset/16708835782/
- Blender add-on source: https://github.com/Cautioned/Blender-Animations-Plugin
- The Blender and Studio sides communicate using a local bridge/server; the default port documented by the project is 31337.
- Keep the rig in Blender and Studio aligned: same bone set, names, hierarchy, rest pose and scale. The tool's workflow is intended to transfer Blender animation to a matching Studio rig.
- It is a desktop Blender + Roblox Studio workflow. It is not an embedded Model Maker browser feature.

### Blender2Roblox

- Source: https://github.com/nyakuoff/Blender2Roblox
- Its README describes sending animations from Blender to Roblox Studio and support for armatures created with the original Blender Animations plugin, as well as skinned meshes using Roblox Bones.
- Treat this as an alternative bridge to test on a duplicate character, not something to install together without checking compatibility.

### Staticaliza's Blender Animation Tools

- Source: https://github.com/Staticaliza/Staticaliza-Blender-Animation-Tools
- The project describes Roblox animation, posing/rig utilities, IK/dynamic-parent tools and an Impact add-on for animated impact-frame artwork.
- The repository lists support for Blender 4.2 through 5.2 and a GPL-3.0-or-later licence.
- This is an optional, more advanced desktop authoring toolkit, not a replacement for Model Maker's lightweight phone workflow.

## Recommended GYLPH test

Use one duplicate GYLPH Block character and one short motion first. Verify:

- The exported GLB opens in Blender with the skinned mesh and expected bones.
- Animation in Blender moves the intended limbs without twisting or shifting the rest pose.
- The chosen bridge creates/updates a matching rig in Roblox Studio.
- The Studio character has the same height, root orientation and expected bone mapping.
- Walk and jump still work in GYLPH before any replacement animation is committed.

Do not rename or restructure the production GYLPH skeleton until the compatibility test passes. Keep the current working v6 movement rig intact while evaluating the bridge.
