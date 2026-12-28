// Microsoft TRELLIS.2 Hugging Face Space bridge for Model Maker.
// Auth uses X-HF-Authorization; token is supplied at runtime and never persisted here.
const SPACE='https://microsoft-trellis-2.hf.space';
const auth=token=>({'X-HF-Authorization':`Bearer ${String(token).trim()}`});
const normalName=s=>String(s||'').replace(/^\/+|\/+$/g,'').toLowerCase();

async function checked(response,label){
  if(!response.ok){const body=await response.text().catch(()=> '');throw new Error(`${label} failed (${response.status}). ${body.slice(0,260)}`);}
  return response;
}
function dependencyFor(config,name){return (config.dependencies||[]).find(d=>normalName(d.api_name)===normalName(name));}
function parseBlock(block){
  let event='',data='';
  for(const line of block.split(/\r?\n/)){
    if(line.startsWith('event:'))event=line.slice(6).trim();
    else if(line.startsWith('data:'))data+=line.slice(5).trim();
  }
  if(!data||data==='[DONE]')return null;
  try{return {event,payload:JSON.parse(data)};}catch{return {event,payload:data};}
}
function outputData(payload){const d=payload?.output?.data??payload?.data??payload;return Array.isArray(d)?d[0]:d;}
function toFileData(value){
  if(typeof value==='string')return {path:value,meta:{_type:'gradio.FileData'}};
  if(value&&typeof value==='object'&&value.path)return value;
  if(value&&typeof value==='object'&&value.url)return value;
  throw new Error('TRELLIS.2 returned an unexpected image/file result.');
}

// Parse one Gradio SSE event. A completed event is returned even when it is
// the final unterminated block in the stream (the bug fixed in this version).
function consumeEventBlock(block,{label,onProgress}){
  const item=parseBlock(block);
  if(!item)return null;
  const {event,payload}=item;
  if(event==='heartbeat')return null;
  if(event==='estimation'||event==='process_starts'){
    onProgress?.(label==='generate_glb'?'TRELLIS.2 has started 3D generation…':'Preparing and cleaning the reference image…');
  }
  if(event==='process_generating'||event==='progress'){
    const progress=payload?.progress;
    onProgress?.(progress!==undefined?`${label==='generate_glb'?'Generating 3D model':'Preparing image'}: ${Math.round(Number(progress)*100)}%`:'TRELLIS.2 is processing…');
  }
  if(event==='process_completed'||event==='complete'){
    if(payload?.success===false||payload?.output?.error){
      throw new Error(payload?.output?.error||`${label} did not complete successfully.`);
    }
    return {completed:true,value:outputData(payload)};
  }
  if(event==='error'||event==='process_failed'){
    throw new Error(typeof payload==='string'?payload:JSON.stringify(payload));
  }
  return null;
}

async function queueCall({dependency,data,token,label,onProgress}){
  if(!dependency||dependency.id===undefined)throw new Error(`The TRELLIS.2 ${label} endpoint was not found in the live API configuration.`);
  const sessionHash=globalThis.crypto?.randomUUID?.()||`mm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const joined=await checked(await fetch(`${SPACE}/gradio_api/queue/join`,{
    method:'POST',headers:{...auth(token),'Content-Type':'application/json'},body:JSON.stringify({data,fn_index:dependency.id,session_hash:sessionHash})
  }),`${label} queue submission`);
  const joinResult=await joined.json();
  if(joinResult?.error)throw new Error(joinResult.error);
  const response=await checked(await fetch(`${SPACE}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,{
    headers:{...auth(token),'Accept':'text/event-stream'}
  }),`${label} queue stream`);
  if(!response.body)throw new Error('The TRELLIS.2 progress stream is unavailable in this browser.');

  const reader=response.body.getReader(),decoder=new TextDecoder();
  let buffer='';
  while(true){
    const {value,done}=await reader.read();
    if(done){
      // Flush any decoder-held bytes before processing the final SSE block.
      buffer+=decoder.decode();
      break;
    }
    buffer+=decoder.decode(value,{stream:true});
    const blocks=buffer.split(/\r?\n\r?\n/);
    buffer=blocks.pop()||'';
    for(const block of blocks){
      const result=consumeEventBlock(block,{label,onProgress});
      if(result?.completed){
        try{await reader.cancel();}catch{}
        return result.value;
      }
    }
  }

  // Some Gradio/proxy combinations close the connection immediately after
  // the final event without the normal blank-line SSE terminator. Do not drop it.
  if(buffer.trim()){
    const result=consumeEventBlock(buffer,{label,onProgress});
    if(result?.completed)return result.value;
  }
  throw new Error(`${label} stream ended before a result was returned. No complete result event was received. The Space may have stopped or timed out.`);
}

async function uploadImage(file,token){
  const form=new FormData();form.append('files',file,file.name||'model-maker-reference.png');
  const response=await checked(await fetch(`${SPACE}/gradio_api/upload`,{method:'POST',headers:auth(token),body:form}),'Reference image upload');
  const result=await response.json(),first=Array.isArray(result)?result[0]:(result?.files?.[0]??result);
  const path=typeof first==='string'?first:first?.path;
  if(!path)throw new Error('Hugging Face did not return the uploaded image path.');
  return {path,meta:{_type:'gradio.FileData'},orig_name:file.name||'model-maker-reference.png'};
}
function fileUrl(fileData){
  if(typeof fileData==='string'&&/^https?:\/\//i.test(fileData))return fileData;
  if(fileData?.url)return fileData.url;
  const raw=typeof fileData==='string'?fileData:fileData?.path;
  if(!raw)throw new Error('TRELLIS.2 did not return a downloadable GLB path.');
  const normalized=String(raw).startsWith('/')?String(raw):`/${raw}`;
  const safePath=normalized.split('/').map((part,i)=>i===0?'':encodeURIComponent(part)).join('/');
  return `${SPACE}/gradio_api/file=${safePath}`;
}

export async function generateTrellis2({file,token,resolution='512',decimationTarget=100000,textureSize=1024,onProgress=()=>{}}){
  if(!(file instanceof Blob))throw new Error('Choose a PNG, JPG or WebP image first.');
  if(!token?.trim())throw new Error('Enter your Hugging Face access token with Read permission.');
  onProgress('Connecting securely to Microsoft TRELLIS.2…');
  const headers=auth(token);
  const [configResponse,infoResponse]=await Promise.all([
    fetch(`${SPACE}/config`,{headers}),
    fetch(`${SPACE}/gradio_api/info`,{headers}).catch(()=>null)
  ]);
  await checked(configResponse,'TRELLIS.2 configuration');
  const config=await configResponse.json();
  // /info is used for diagnostics; older Gradio builds may not expose it.
  if(infoResponse?.ok){try{await infoResponse.json();}catch{}}
  const generateDependency=dependencyFor(config,'generate_glb');
  if(!generateDependency)throw new Error('Could not find generate_glb in the current TRELLIS.2 API. The Space may have changed.');
  onProgress('Uploading your reference image to the temporary Space session…');
  const uploaded=await uploadImage(file,token);
  let imageInput=uploaded;
  const preprocessDependency=dependencyFor(config,'preprocess_image');
  if(preprocessDependency){
    onProgress('Removing the image background and preparing the subject…');
    try{
      const preprocessed=await queueCall({dependency:preprocessDependency,data:[uploaded],token,label:'preprocess_image',onProgress});
      imageInput=toFileData(preprocessed);
    }catch(error){
      console.warn('TRELLIS.2 preprocess_image endpoint was unavailable; continuing with the uploaded image.',error);
      onProgress('Image cleanup endpoint unavailable; using the uploaded image as supplied…');
    }
  }else{
    onProgress('No separate preprocessing endpoint was exposed. A transparent/clean background image is recommended…');
  }

  // Aligned with the current official generate_glb function signature.
  const seed=Math.floor(Math.random()*2147483647);
  const data=[
    imageInput,seed,String(resolution),
    7.5,0.7,12,5.0,
    7.5,0.5,12,3.0,
    1.0,0.0,12,3.0,
    Number(decimationTarget),Number(textureSize)
  ];
  if(data.length!==17)throw new Error('Internal TRELLIS.2 request schema mismatch.');
  onProgress(`Submitting generation request (${resolution}px, ${Number(decimationTarget).toLocaleString()} faces, ${textureSize}px texture)…`);
  const result=await queueCall({dependency:generateDependency,data,token,label:'generate_glb',onProgress});
  onProgress('Downloading the GLB directly into Model Maker…');
  const glbResponse=await checked(await fetch(fileUrl(result),{headers}),'Generated GLB download');
  const blob=await glbResponse.blob();
  if(blob.size<1000)throw new Error('The returned GLB file is empty or incomplete.');
  return new File([blob],'trellis2-generated.glb',{type:'model/gltf-binary'});
}
