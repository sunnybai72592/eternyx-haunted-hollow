// V45 local-only plan and receipt contracts. No network, storage or execution.
export const modelKinds = Object.freeze({
  40:"cpu_subpixel_regional_horizon_v40",
  41:"cpu_subpixel_regional_horizon_v41",
  42:"cpu_regional_appearance_horizon_v42",
  43:"cpu_temporal_neural_residual_v43",
  44:"cpu_spatiotemporal_neural_residual_v44",
});
export const durations = Object.freeze([16,30,60]);
export const MAX_MODEL = 512*1024;
export const MAX_IMAGE = 8*1024*1024;
export const MAX_VIDEO = 200*1024*1024;
const PLAN="eternyx-local-video-plan-v45";
const RECEIPT="eternyx-local-video-receipt-v45";
const validHash = v => typeof v==="string" && /^[a-f0-9]{64}$/.test(v);
const exact = (o,keys) => o && typeof o==="object" && !Array.isArray(o) &&
  Object.keys(o).sort().join(",")===keys.slice().sort().join(",");
const same = (a,b) => JSON.stringify(a)===JSON.stringify(b);
export async function sha256(bytes) {
  if (!globalThis.crypto?.subtle) throw new Error("Secure local hashing unavailable.");
  const result=await globalThis.crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(result), n=>n.toString(16).padStart(2,"0")).join("");
}
export function readModelHeader(text) {
  if (typeof text!=="string" || text.length>MAX_MODEL) throw new Error("Invalid checkpoint.");
  const m=JSON.parse(text);
  if (!m || !Number.isInteger(m.version) || !Object.hasOwn(modelKinds,m.version) ||
      m.kind!==modelKinds[m.version] || !same(m.shape,[960,192,256,3]) || m.fps!==16 ||
      !same(m.tags,["left","right"]) || (m.version<=41 && text.length>256*1024))
    throw new Error("Select a native V40–V44 checkpoint.");
  return m.version;
}
export function checkPngHeader(bytes) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength<33 || bytes.byteLength>MAX_IMAGE)
    throw new Error("Invalid PNG.");
  const b=new Uint8Array(bytes),v=new DataView(bytes);
  if (![137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n) ||
      v.getUint32(8)!==13 || String.fromCharCode(...b.slice(12,16))!=="IHDR" ||
      v.getUint32(16)!==256 || v.getUint32(20)!==192 || b[24]!==8 ||
      ![2,6].includes(b[25]) || b[26]!==0 || b[27]!==0 || b[28]!==0)
    throw new Error("Select a 256 × 192 noninterlaced RGB/RGBA PNG.");
}
export function validatePlan(p) {
  if (!exact(p,["schema","model_version","model_sha256","source_sha256","seconds","tag","rights_attested"]) ||
      p.schema!==PLAN || !Number.isInteger(p.model_version) || !Object.hasOwn(modelKinds,p.model_version) ||
      !validHash(p.model_sha256) || !validHash(p.source_sha256) ||
      !durations.includes(p.seconds) || !["left","right"].includes(p.tag) || p.rights_attested!==true)
    throw new Error("Invalid local render plan.");
  return {schema:PLAN,model_version:p.model_version,model_sha256:p.model_sha256,
    source_sha256:p.source_sha256,seconds:p.seconds,tag:p.tag,rights_attested:true};
}
export function makePlan(version,modelHash,sourceHash,seconds,tag,rights) {
  return validatePlan({schema:PLAN,model_version:version,model_sha256:modelHash,
    source_sha256:sourceHash,seconds,tag,rights_attested:rights});
}
export function checkReceipt(text,plan) {
  if (typeof text!=="string" || text.length>8192) throw new Error("Invalid receipt.");
  const r=JSON.parse(text),p=validatePlan(plan);
  if (!exact(r,["schema","plan","frames","fps","native_size","playback_size","native_sha256",
      "playback_sha256","raw_sha256","first_frame_sha256","native_rgb_verified","local_only"]) ||
      r.schema!==RECEIPT || !same(validatePlan(r.plan),p) || r.frames!==p.seconds*16 || r.fps!==16 ||
      !same(r.native_size,[256,192]) || !same(r.playback_size,[512,384]) ||
      ![r.native_sha256,r.playback_sha256,r.raw_sha256,r.first_frame_sha256].every(validHash) ||
      r.native_rgb_verified!==true || r.local_only!==true)
    throw new Error("Receipt does not match this plan.");
  return r;
}
export async function verifyPlayback(bytes,receipt) {
  if (!(bytes instanceof ArrayBuffer) || bytes.byteLength<12 || bytes.byteLength>MAX_VIDEO ||
      String.fromCharCode(...new Uint8Array(bytes,4,4))!=="ftyp" ||
      await sha256(bytes)!==receipt.playback_sha256)
    throw new Error("MP4 does not match receipt.");
}
