// Immutable, versioned, content-addressed derived environment. No seed-based fallback.
export const ENVIRONMENT_MAX_BYTES=32*1024*1024;
export const MAX_EXPANDED=160*1024*1024;
export const validEnvironmentReference=v=>v?.version===1&&typeof v.sha256==='string'&&/^[a-f0-9]{64}$/.test(v.sha256)&&Number.isSafeInteger(v.bytes)&&v.bytes>0&&v.bytes<=ENVIRONMENT_MAX_BYTES;
export async function environmentHash(bytes){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');}
const types={Uint8Array,Uint16Array,Uint32Array,Int16Array,Int32Array,Float32Array,Float64Array,Int8Array};
function encode(key,value){
 if(ArrayBuffer.isView(value)&&Object.hasOwn(types,value.constructor.name)){
  const bytes=new Uint8Array(value.buffer,value.byteOffset,value.byteLength);
  if(value.length>2_000_000||!value.every(Number.isFinite))throw Error('Invalid environment array values or length');
  const parts=[]; // multiples of three preserve base64 alignment across chunks
  for(let i=0;i<bytes.length;i+=12288)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+12288))));
  const data=parts.join('');if(data.length>24_000_000)throw Error('Environment array is too large');
  return {$array:value.constructor.name,data};
 }
 return value;
}
function decode(key,value){
 if(value&&typeof value==='object'&&Object.hasOwn(value,'$array')){
  if(!Object.hasOwn(types,value.$array)||typeof value.data!=='string'||value.data.length>24_000_000)throw Error('Invalid environment array');
  const binary=atob(value.data),Constructor=types[value.$array];
  if(binary.length%Constructor.BYTES_PER_ELEMENT||binary.length/Constructor.BYTES_PER_ELEMENT>2_000_000)throw Error('Invalid environment array length');
  const bytes=new Uint8Array(binary.length);for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  const array=new Constructor(bytes.buffer);
  if(!array.every(Number.isFinite))throw Error('Invalid environment array values');
  return array;
 }
 return value;
}
async function bounded(stream,limit){
 const reader=stream.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit)throw Error('Environment attachment is too large');parts.push(value);}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 return new Blob(parts);
}
export async function encodeEnvironment(source,result){
 const raw=new Blob([JSON.stringify({version:1,source,result},encode)]);
 if(raw.size>MAX_EXPANDED)throw Error('Environment attachment is too large');
 const blob=await bounded(raw.stream().pipeThrough(new CompressionStream('gzip')),ENVIRONMENT_MAX_BYTES);
 return {reference:{version:1,sha256:await environmentHash(await blob.arrayBuffer()),bytes:blob.size},blob};
}
export async function verifyEnvironmentBlob(reference,blob){
 if(!validEnvironmentReference(reference)||!(blob instanceof Blob)||blob.size!==reference.bytes||await environmentHash(await blob.arrayBuffer())!==reference.sha256)throw Error('Invalid environment attachment');
}
export async function decodeEnvironment(reference,blob,source){
 await verifyEnvironmentBlob(reference,blob);
 const raw=await bounded(blob.stream().pipeThrough(new DecompressionStream('gzip')),MAX_EXPANDED);
 const value=JSON.parse(await raw.text(),decode);
 if(value?.version!==1||value.source!==source||!value.result||typeof value.result!=='object')throw Error('Environment source mismatch');
 return value.result;
}
