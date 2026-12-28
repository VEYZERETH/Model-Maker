// Microsoft TRELLIS.2 Hugging Face Space bridge for Model Maker.
// The final partial SSE event is flushed at EOF so completed GLBs are not discarded.
const SPACE='https://microsoft-trellis-2.hf.space';
const auth=token=>({'X-HF-Authorization':`Bearer ${String(token).trim()}`});
const normalName=s=>String(s||'').replace(/^\/+|\/+$/g,'').toLowerCase();
async function checked(response,label){if(!response.ok){const body=await response.text().catch(()=> '');throw new Error(`${label} failed (${response.status}). ${body.slice(0,260)}`);}return response;}
function dependencyFor(config,name){return (config.dependencies||[]).find(d=>normalName(d.api_name)===normalName(name));}
function parseBlock(block){let event='',data=[];for(const line of block.split(/\r?\n/)){if(line.startsWith('event:'))event=line.slice(6).trim();else if(line.startsWith('data:'))data.push(line.slice(5).trimStart());}if(!data.length)return null;const raw=data.join('\n');if(!raw||raw==='[DONE]')return null;try{return {event,payload:JSON.parse(raw)};}catch{return {event,payload:raw};}}
function outputData(payload){const d=payload?.output?.data??payload?.data??payload;return Array.isArray(d)?d[0]:d;}
function toFileData(value){if(typeof value==='string')return {path:value,meta:{_type:'gradio.FileData'}};if(value&&typeof value==='object'&&(value.path||value.url))return value;throw new Error('TRELLIS.2 returned an unexpected image/file result.');}
async function queueCall({dependency,data,token,label,onProgress}){
  if(!dependency||dependency.id===undefined)throw new Error(`The TRELLIS.2 ${label} endpoint was not found in the live API configuration.`);
  const sessionHash=globalThis.crypto?.randomUUID?.()||`mm-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  const joined=await checked(await fetch(`${SPACE}/gradio_api/queue/join`,{method:'POST',headers:{...auth(token),'Content-Type':'application/json'},body:JSON.stringify({data,fn_index:dependency.id,session_hash:sessionHash})}),`${label} queue submission`);
  const joinResult=await joined.json();if(joinResult?.error)throw new Error(joinResult.error);
  const response=await checked(await fetch(`${SPACE}/gradio_api/queue/data?session_hash=${encodeURIComponent(sessionHash)}`,{headers:{...auth(token),'Accept':'text/event-stream'}}),`${label} queue stream`);
  if(!response.body)throw new Error('The TRELLIS.2 progress stream is unavailable in this browser.');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='';
  const handle=(block)=>{
    const item=parseBlock(block);if(!item)return {done:false};const {event,payload}=item;
    if(event==='heartbeat'||event==='keepalive')return {done:false};
    if(event==='estimation'||event==='process_starts')onProgress?.(label==='generate_glb'?'TRELLIS.2 has started 3D generation…':'Preparing and cleaning the reference image…');
    if(event==='process_generating'||event==='progress'){const progress=payload?.progress;onProgress?.(progress!==undefined?`${label==='generate_glb'?'Generating 3D model':'Preparing image'}: ${Math.round(Number(progress)*100)}%`:'TRELLIS.2 is processing…');}
    if(event==='process_completed'||event==='complete'){
      if(payload?.success===false||payload?.output?.error)throw new Error(payload?.output?.error||`${label} did not complete successfully.`);
      return {done:true,result:outputData(payload)};
    }
    if(event==='error'||event==='process_failed'||event==='queue_full')throw new Error(typeof payload==='string'?payload:JSON.stringify(payload));
    return {done:false};
  };
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done){buffer+=decoder.decode();break;}
      buffer+=decoder.decode(value,{stream:true});
      const blocks=buffer.split(/\r?\n\r?\n/);buffer=blocks.pop()||'';
      for(const block of blocks){const result=handle(block);if(result.done){try{await reader.cancel();}catch{}return result.result;}}
    }
    // Gradio may close immediately after writing the final event without a blank-line delimiter.
    const tail=buffer.trim();if(tail){const result=handle(tail);if(result.done)return result.result;}
  }finally{try{reader.releaseLock();}catch{}}
  throw new Error(`${label} stream ended without a completion event. The Space may have stopped, timed out, or failed during generation.`);
}
async function uploadImage(file,token){const form=new FormData();form.append('files',file,file.name||'model-maker-reference.png');const response=await checked(await fetch(`${SPACE}/gradio_api/upload`,{method:'POST',headers:auth(token),body:form}),'Reference image upload');const result=await response.json(),first=Array.isArray(result)?result[0]:(result?.files?.[0]??result),path=typeof first==='string'?first:first?.path;if(!path)throw new Error('Hugging Face did not return the uploaded image path.');return {path,meta:{_type:'gradio.FileData'},orig_name:file.name||'model-maker-reference.png'};}
function fileUrl(fileData){if(typeof fileData==='string'&&/^https?:\/\//i.test(fileData))return fileData;if(fileData?.url)return fileData.url;const raw=typeof fileData==='string'?fileData:fileData?.path;if(!raw)throw new Error('TRELLIS.2 did not return a downloadable GLB path.');const normalized=String(raw).startsWith('/')?String(raw):`/${raw}`,safePath=normalized.split('/').map((part,i)=>i===0?'':encodeURIComponent(part)).join('/');return `${SPACE}/gradio_api/file=${safePath}`;}

export async function generateTrellis2({file,token,resolution='512',decimationTarget=100000,textureSize=1024,onProgress=()=>{}}){
  if(!(file instanceof Blob))throw new Error('Choose a PNG, JPG or WebP image first.');if(!token?.trim())throw new Error('Enter your Hugging Face access token with Read permission.');
  onProgress('Connecting securely to Microsoft TRELLIS.2…');const headers=auth(token),configResponse=await fetch(`${SPACE}/config`,{headers});await checked(configResponse,'TRELLIS.2 configuration');const config=await configResponse.json();
  const generateDependency=dependencyFor(config,'generate_glb');if(!generateDependency)throw new Error('Could not find generate_glb in the current TRELLIS.2 API. The Space may have changed.');
  onProgress('Uploading your reference image to the temporary Space session…');const uploaded=await uploadImage(file,token);let imageInput=uploaded;const preprocessDependency=dependencyFor(config,'preprocess_image');
  if(preprocessDependency){onProgress('Removing the image background and preparing the subject…');try{imageInput=toFileData(await queueCall({dependency:preprocessDependency,data:[uploaded],token,label:'preprocess_image',onProgress}));}catch(error){console.warn('TRELLIS.2 preprocessing unavailable; continuing with the uploaded image.',error);onProgress('Image cleanup endpoint unavailable; using the uploaded image as supplied…');}}
  else onProgress('No separate preprocessing endpoint was exposed. A clean background is recommended…');
  const seed=Math.floor(Math.random()*2147483647),data=[imageInput,seed,String(resolution),7.5,0.7,12,5.0,7.5,0.5,12,3.0,1.0,0.0,12,3.0,Number(decimationTarget),Number(textureSize)];
  if(data.length!==17)throw new Error('Internal TRELLIS.2 request schema mismatch.');
  onProgress(`Submitting generation request (${resolution}px, ${Number(decimationTarget).toLocaleString()} faces, ${textureSize}px texture)…`);
  const result=await queueCall({dependency:generateDependency,data,token,label:'generate_glb',onProgress});onProgress('Downloading the GLB directly into Model Maker…');
  const glbResponse=await checked(await fetch(fileUrl(result),{headers}),'Generated GLB download'),blob=await glbResponse.blob();if(blob.size<1000)throw new Error('The returned GLB file is empty or incomplete.');
  return new File([blob],'trellis2-generated.glb',{type:'model/gltf-binary'});
}
