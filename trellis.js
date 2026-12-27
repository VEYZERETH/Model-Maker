// TRELLIS.2 image-to-3D bridge for Model Maker.
// Calls Microsoft's public Hugging Face Space directly; no separate page or iframe.
// The user's HF token is supplied at runtime and is never embedded in source code.

const SPACE = "https://microsoft-trellis-2.hf.space";
const AUTH_HEADER = "X-HF-Authorization";

function auth(token) {
  return { [AUTH_HEADER]: `Bearer ${token.trim()}` };
}

async function checked(response, label) {
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw new Error(`${label} failed (${response.status}). ${body.slice(0, 260)}`);
  }
  return response;
}

function parseSSEBlock(block) {
  let event = "";
  let data = "";
  for (const line of block.split(/\r?\n/)) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    if (line.startsWith("data:")) data += line.slice(5).trim();
  }
  if (!data || data === "[DONE]") return null;
  try { return { event, payload: JSON.parse(data) }; }
  catch { return { event, payload: data }; }
}

async function waitForResult(sessionHash, token, onProgress) {
  const response = await checked(
    await fetch(`${SPACE}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`, {
      headers: auth(token)
    }),
    "TRELLIS.2 queue"
  );

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const blocks = buffer.split(/\r?\n\r?\n/);
    buffer = blocks.pop() || "";

    for (const block of blocks) {
      const item = parseSSEBlock(block);
      if (!item) continue;
      const { event, payload } = item;

      if (event === "heartbeat") continue;
      if (event === "estimation" || event === "process_starts") {
        onProgress?.("TRELLIS.2 is generating the 3D shape…");
      }
      if (event === "progress" || event === "process_generating") {
        onProgress?.("Generating geometry and materials…");
      }
      if (event === "process_completed" || event === "complete") {
        const output = payload?.output?.data ?? payload?.data ?? payload;
        if (payload?.success === false || payload?.output?.error) {
          throw new Error(payload?.output?.error || "TRELLIS.2 could not complete this generation.");
        }
        return Array.isArray(output) ? output[0] : output;
      }
      if (event === "error" || event === "process_failed") {
        throw new Error(typeof payload === "string" ? payload : JSON.stringify(payload));
      }
    }
  }
  throw new Error("The generation stream ended before a GLB result arrived. Please check the Space queue and try again.");
}

async function uploadImage(file, token) {
  const form = new FormData();
  form.append("files", file, file.name || "model-reference.png");
  const response = await checked(
    await fetch(`${SPACE}/gradio_api/upload`, {
      method: "POST",
      headers: auth(token),
      body: form
    }),
    "Image upload"
  );
  const payload = await response.json();
  const uploaded = Array.isArray(payload) ? payload[0] : payload?.files?.[0] ?? payload;
  const path = typeof uploaded === "string" ? uploaded : uploaded?.path;
  if (!path) throw new Error("Hugging Face did not return an uploaded image path.");
  return {
    path,
    meta: { _type: "gradio.FileData" },
    orig_name: file.name || "model-reference.png"
  };
}

function fileUrl(fileData) {
  if (typeof fileData === "string" && /^https?:\/\//i.test(fileData)) return fileData;
  if (fileData?.url) return fileData.url;
  const path = typeof fileData === "string" ? fileData : fileData?.path;
  if (!path) throw new Error("TRELLIS.2 returned no downloadable GLB path.");
  return `${SPACE}/gradio_api/file=${encodeURIComponent(path)}`;
}

export async function generateTrellis2({
  file,
  token,
  resolution = "1024",
  textureSize = 2048,
  decimationTarget = 300000,
  onProgress = () => {}
}) {
  if (!(file instanceof File)) throw new Error("Choose a reference image first.");
  if (!token?.trim()) throw new Error("Enter a Hugging Face access token with read permission.");

  onProgress("Connecting to Microsoft's TRELLIS.2 service…");
  const headers = auth(token);

  const [configResponse] = await Promise.all([
    fetch(`${SPACE}/config`, { headers })
  ]);
  await checked(configResponse, "TRELLIS.2 configuration");
  const config = await configResponse.json();
  const dependency = config.dependencies?.find(d =>
    d.api_name === "generate_glb" || d.api_name === "/generate_glb"
  );
  if (!dependency) {
    throw new Error("The TRELLIS.2 generation endpoint was not found. The Space API may have changed.");
  }

  onProgress("Uploading your reference image…");
  const image = await uploadImage(file, token);
  const sessionHash = (globalThis.crypto?.randomUUID?.() ||
    `mm${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`);

  // Defaults match Microsoft's public Space UI. 1024 is the balanced starting resolution.
  const data = [
    image,
    0, resolution,
    7.5, 0.7, 12, 5.0,
    7.5, 0.5, 12, 3.0,
    1.0, 0.0, 12, 3.0,
    Number(decimationTarget), Number(textureSize)
  ];

  onProgress("Joining the free GPU queue…");
  const joined = await checked(
    await fetch(`${SPACE}/gradio_api/queue/join`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ data, fn_index: dependency.id, session_hash: sessionHash })
    }),
    "TRELLIS.2 queue submission"
  );
  const joinResult = await joined.json();
  if (joinResult?.error) throw new Error(joinResult.error);

  const result = await waitForResult(sessionHash, token, onProgress);
  const url = fileUrl(result);
  onProgress("Downloading the generated GLB into Model Maker…");
  const glbResponse = await checked(await fetch(url, { headers }), "GLB download");
  const blob = await glbResponse.blob();
  if (blob.size < 1000) throw new Error("The generated GLB file looks incomplete.");
  return new File([blob], "trellis2-generated.glb", { type: "model/gltf-binary" });
}
