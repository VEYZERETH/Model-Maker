# Model Maker
Phone-friendly 3D modeling PWA: shapes, picture cutout, picture spin, GLB import, GLB/STL export.

## Put it online with GitHub Pages
1. Create a new public repository on github.com.
2. "Add file" > "Upload files": upload everything inside this folder, then commit.
3. Settings > Pages > Deploy from a branch > `main`, `/ (root)` > Save.
4. Open the address shown there. Android Chrome: menu > Install app. iPhone Safari: Share > Add to Home Screen.

## Tips
- Cutout: a flat version of the subject with thickness. Good for coins, signs, weapons, side-view props.
- Spin: for round things photographed from the side (vases, bottles, potions).
- Save before closing. Projects are not kept automatically yet.

## Photo to full 3D (needs a GPU, so not inside this app)
Generate a GLB with one of these, then use Import GLB:
- TripoSR (MIT): https://github.com/VAST-AI-Research/TripoSR
- TRELLIS (MIT): https://github.com/microsoft/TRELLIS
- Hunyuan3D-2 (Tencent license, region limits): https://github.com/Tencent-Hunyuan/Hunyuan3D-2

Built with three.js (MIT): https://threejs.org

Background removal: @imgly/background-removal (AGPL). Keep this repo public and open source, or get a commercial license from IMG.LY.
