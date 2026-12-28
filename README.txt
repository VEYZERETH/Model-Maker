MODEL MAKER v24 — STAGE 3 STARTER PACKAGE

PACKAGE FILES
- anim.js — complete replacement.
- rig-rebuild-and-bone-selection-patch.txt — exact additions to existing rig.js.
- README.txt — installation and testing.

WHAT STAGE 3 ADDS NOW
1. Shoulder-led Walk motion with a stronger forward/back swing.
2. Idle no longer forces both arms down/inward.
3. A mobile keyframe timeline injected into the existing Animate drawer.
4. New animation, clip name, duration, frame scrubber, frame counter, keyframe capture, build/update clip, playback and JSON export.
5. Created clips are added to the character's animation list and project animation data.
6. Existing GLB animation import/retarget remains.

HOW TO USE THE TIMELINE
1. Bind a character and open Animate.
2. Open "Stage 3 · Animation timeline & keyframes".
3. Enter a clip name and duration; tap New animation.
4. At frame 0, position bones using the existing bone gizmo, then tap Capture keyframe.
5. Move the timeline to another frame (for example frame 15), pose the character differently, and capture another keyframe.
6. Repeat for more poses. Tap Build / update clip, then Play timeline.
7. The clip is added to the animation list. Use Export JSON to save the selected animation separately.

IMPORTANT
- The timeline records the current positions and rotations of all bones, not just the selected bone.
- Capture at least two different frames.
- Stop playback before manually posing the skeleton.
- A new timeline uses the character's current pose as its base/rest pose.

RIG REBUILD
The live rig.js does not yet contain a rebuild control. Apply the included patch. This adds a button that converts the existing bound character back to an editable mesh and creates a fresh unbound rig.
Save a project backup before using it: old bones and weights are replaced, although the visible mesh and materials are retained.

INSTALL ON GITHUB
1. Open VEYZERETH/Model-Maker.
2. Replace the complete anim.js file with the one in this package. Commit.
3. Open rig.js and apply the exact changes in rig-rebuild-and-bone-selection-patch.txt. Commit.
4. Reload the app. If your phone shows the old app, close its tab and reopen the GitHub Pages/app URL.

TEST ORDER
A. Tap Idle: the arms should remain in the character's actual rest pose.
B. Tap the Walk preset button to generate a fresh Walk clip. Watch for shoulder-led forward/back swing.
C. Create a short two-keyframe animation using the timeline.
D. Export the project backup before using Rebuild skeleton from mesh.
E. Rebuild, inspect the new rig in X-ray mode, and bind only after checking the joints.

PHASE 3 STATUS
This is the first working Stage 3 block: shoulder-led starter motion plus a recordable keyframe timeline.
Not yet included: two-bone IK and pole controls, foot/hand controllers, constraints, animation layers, full game animation library or native Roblox animation export.
Those remain Stage 3 work; this package does not claim they are finished.

VALIDATION
The replacement anim.js is JavaScript syntax checked and ZIP integrity checked. It has not been tested in the live browser against the user's exact character model.
