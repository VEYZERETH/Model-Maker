MODEL MAKER v24 — ARM ANIMATION REPAIR + PHASE 2 FOUNDATION

FILES
1. anim.js — replace the full existing file.
2. anatomy.js — replace the full existing file.
3. rig-recovery-patch.txt — exact additions to rig.js so a bound character can be rebuilt safely.

ANIMATION FIX
The previous Idle preset forcibly rotated both upper arms by about 1.3 radians (~75 degrees), pulling the hands down and inward. Walk repeated that large arm rotation while adding swing.
The new presets:
- Keep Idle at the character's real rest pose.
- Pivot walking arm swing at the shoulder joints.
- Remove the large inward arm rotation.
- Preserve leg movement and the existing animation import/retarget code.

PHASE 2 FOUNDATION
The anatomy scanner now profiles 18 vertical mesh bands and estimates upper/lower lateral appendage candidates. It retains the current humanoid, quadruped, bird, spider, serpent and custom-creature template selection.
This is geometry-based assistance, not semantic AI: it cannot reliably understand every detached wing, overlapping limb, clothing piece or unusual anatomy. Inspect the suggested bones before binding.

INSTALL (PHONE / GITHUB)
1. Open VEYZERETH/Model-Maker on GitHub.
2. Replace anim.js with the included anim.js and commit.
3. Replace anatomy.js with the included anatomy.js and commit.
4. Apply rig-recovery-patch.txt to rig.js using the exact insertion points in that file and commit.
5. Reload the app.

TEST ORDER
A. Reopen the character.
B. Open Animate and tap the top Walk preset button to generate a fresh Walk clip. Do not only replay an older saved Walk clip.
C. Tap Idle. Hands should return to the character's original rest/A-pose instead of being forced together.
D. If the character already has a damaged bound skeleton, save a project backup first, then use Rig → Rig recovery & rebuild → Rebuild rig from mesh.
E. Inspect the new arm and leg chains before pressing Bind once.

VALIDATION STATUS
The animation and anatomy files are checked for syntax and packaging. This package has not been tested in your live browser or against the character's actual GLB. The re-rig button is supplied as an exact manual patch, not already present in rig.js.
