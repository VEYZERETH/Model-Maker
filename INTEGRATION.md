# Model Maker — TRELLIS.2 starter integration

## What this adds

- A new `AI 3D` panel in Model Maker.
- Upload a single character/object reference image.
- Enter your own Hugging Face read token at runtime.
- Submit the image to Microsoft's TRELLIS.2 Space through its API.
- Show progress inside Model Maker (no separate generator page).
- Download the resulting GLB directly into the existing Three.js viewport.

The token is not hard-coded in the source. The UI below keeps it in `sessionStorage` only for the current browser tab session.

## Important free-tier limit

Hugging Face Free ZeroGPU includes **5 minutes of GPU time per 24-hour reset window**, not five generations. Microsoft's current TRELLIS.2 Space decorates its generation function with `@spaces.GPU(duration=240)`, so budget for **at most one full generation on a free account**, and it may fail or use most of the allowance. Do not promise 5–10 daily models.

## 1. Add `trellis.js`

Copy `trellis.js` from this bundle into the root of the repository, beside `app.js`.

## 2. Update `index.html`

In the main navigation, add this button alongside the existing `Project` / `Rig` buttons:

```html
<button data-tab="t3d">AI 3D</button>
```

Add this panel beside the other `<nav id="...">` panels:

```html
<nav id="t3d" hidden style="flex-direction:column;align-items:stretch">
  <strong>AI 3D Generation — TRELLIS.2</strong>
  <label>Character / object image
    <input id="trellisImage" type="file" accept="image/png,image/jpeg,image/webp">
  </label>
  <input id="hfToken" type="password" autocomplete="off"
    placeholder="Hugging Face read token (hf_...)"
    style="min-width:220px;max-width:100%;background:#222a36;color:#e8edf5;border:1px solid #2d3644;border-radius:9px;padding:10px">
  <label style="display:flex;align-items:center;gap:8px">
    <input id="rememberHF" type="checkbox"> Remember token in this browser
  </label>
  <select id="trellisResolution" aria-label="Generation resolution">
    <option value="512">512 — fastest / preview</option>
    <option value="1024" selected>1024 — balanced</option>
    <option value="1536">1536 — highest (more GPU time)</option>
  </select>
  <button id="generate3d" class="on">Generate 3D model</button>
  <span id="trellisStatus">Choose one clear image with the whole subject visible.</span>
</nav>
```

The token field can be left blank if the browser session already has a saved token. The “Remember token” checkbox stores it in localStorage; otherwise it stays in sessionStorage.

## 3. Update `app.js`

Add this import with the other imports at the top:

```js
import {generateTrellis2} from './trellis.js';
```

At the bottom of `app.js`, add:

```js
// TRELLIS.2 image-to-3D generation
const hfTokenInput = $('#hfToken');
const rememberHF = $('#rememberHF');
const savedHF = localStorage.getItem('modelmaker_hf_token');
if (savedHF) {
  hfTokenInput.value = savedHF;
  rememberHF.checked = true;
} else {
  hfTokenInput.value = sessionStorage.getItem('modelmaker_hf_token') || '';
}

rememberHF.onchange = () => {
  if (rememberHF.checked) {
    if (hfTokenInput.value.trim()) localStorage.setItem('modelmaker_hf_token', hfTokenInput.value.trim());
  } else {
    localStorage.removeItem('modelmaker_hf_token');
  }
};
hfTokenInput.onchange = () => {
  const value = hfTokenInput.value.trim();
  if (rememberHF.checked) localStorage.setItem('modelmaker_hf_token', value);
  else sessionStorage.setItem('modelmaker_hf_token', value);
};

$('#generate3d').onclick = async () => {
  const file = $('#trellisImage').files[0];
  const token = hfTokenInput.value.trim() ||
    localStorage.getItem('modelmaker_hf_token') ||
    sessionStorage.getItem('modelmaker_hf_token');
  if (!file) { say('Choose a character or object image first.'); return; }
  const button = $('#generate3d');
  const status = $('#trellisStatus');
  button.disabled = true;
  try {
    const generated = await generateTrellis2({
      file,
      token,
      resolution: $('#trellisResolution').value,
      onProgress: message => { status.textContent = message; say(message); }
    });
    const gltf = await new GLTFLoader().parseAsync(await generated.arrayBuffer(), '');
    const box = new THREE.Box3().setFromObject(gltf.scene);
    const size = box.getSize(new THREE.Vector3());
    const mid = box.getCenter(new THREE.Vector3());
    const scale = 2 / Math.max(size.x, size.y, size.z);
    const wrap = new THREE.Group();
    wrap.name = 'TRELLIS2_Generated_Model';
    clips.set(wrap, gltf.animations || []);
    gltf.scene.scale.multiplyScalar(scale);
    gltf.scene.position.sub(mid).multiplyScalar(scale);
    wrap.add(gltf.scene);
    wrap.position.y = 1;
    add(wrap);
    status.textContent = 'Generated GLB imported. Inspect the mesh, then create and bind its rig.';
    say('TRELLIS.2 model generated and imported. Inspect it before rigging.');
    $('#trellisImage').value = '';
  } catch (error) {
    console.error(error);
    status.textContent = error.message || 'Generation failed.';
    say('AI 3D generation failed: ' + (error.message || 'unknown error'));
  } finally {
    button.disabled = false;
  }
};
```

## 4. Create a Hugging Face token

1. Sign in at https://huggingface.co/settings/tokens
2. Create a token with **Read** access.
3. Paste it into Model Maker's AI 3D panel.
4. Keep it private. Never commit it to GitHub or paste it into `app.js`.

## 5. Good reference-image rules

For the first tests:
- Use one full-body front view, not a four-view reference sheet.
- Show the entire character, including hands and feet.
- Use a plain background or transparent PNG.
- Keep arms slightly away from the torso and fingers visibly separated.
- Avoid text, labels, grids, multiple characters and close-up inset panels.
- Start with 1024. Try 512 only if the free GPU quota is too restrictive.

## Known limitations

- TRELLIS.2 is image-to-3D, not text-to-3D.
- The current integration sends one image. It does not combine front/back/side views into a guaranteed consistent character.
- A good-looking GLB is not automatically rig-ready. Retopology, clean deformation loops, skeleton placement and skin weights remain separate stages.
- The model may be high-poly; the current Space defaults to a 300,000-face decimation target and 2K texture.
- The free quota is controlled by Hugging Face, not Model Maker. The app cannot reset or bypass it.
- The Space/API may change; the integration discovers the `generate_glb` function index from the live Space config instead of hard-coding it.
