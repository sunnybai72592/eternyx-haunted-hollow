// Dedicated developer guest, independent of the cyber-range exercise images.
// Offline preparation and file verification ONLY; no Firecracker API or launch.
import {createHash} from "node:crypto";
import {constants} from "node:fs";
import {lstat,open,realpath} from "node:fs/promises";
import {join,isAbsolute,resolve,dirname} from "node:path";
const SHA=/^[a-f0-9]{64}$/;
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const MAX={kernel:64*1048576,rootfs:512*1048576};
const fields=["schema","image","architecture","kernelSha256","rootfsSha256","smokeBundleSha256","guestMemoryMiB","vcpus","rootfsReadOnly","network","snapshotting","hostPorts","runtime"];
function need(ok,message){if(!ok)throw Error(message);}
function exact(v,keys){return v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).sort().join("\0")===keys.slice().sort().join("\0");}
export function validateDeveloperGuestManifest(m){
 need(exact(m,fields)&&m.schema==="eternyx-developer-guest-v1"&&m.image==="eternyx-developer-node-smoke-v1"&&m.architecture==="x64"&&m.runtime==="node22-esm-fixed-smoke"&&m.vcpus===1&&m.guestMemoryMiB===128&&m.rootfsReadOnly===true&&m.network==="none"&&m.snapshotting==="disabled"&&m.hostPorts===0,"Unsupported dedicated developer guest manifest.");
 need([m.kernelSha256,m.rootfsSha256,m.smokeBundleSha256].every(s=>typeof s==="string"&&SHA.test(s))&&new Set([m.kernelSha256,m.rootfsSha256,m.smokeBundleSha256]).size===3,"Independent artifact pins required.");
 return Object.fromEntries(fields.map(k=>[k,m[k]]));
}
const smokeFiles=["config.json","main.mjs","math.mjs"];
const hash=v=>createHash("sha256").update(v).digest("hex");
export function developerSmokeBundleDigest(entries){
 need(Array.isArray(entries)&&entries.length===smokeFiles.length,"Incomplete fixed smoke bundle.");
 const ordered=[...entries].sort((a,b)=>a.name<b.name?-1:a.name>b.name?1:0);
 need(ordered.every((e,i)=>exact(e,["name","content"])&&e.name===smokeFiles[i]&&typeof e.content==="string"&&Buffer.byteLength(e.content)<=4096),"Unexpected smoke bundle content.");
 return hash(JSON.stringify(ordered));
}
export function developerGuestBootPlan(id,manifest){
 const m=validateDeveloperGuestManifest(manifest);
 need(typeof id==="string"&&UUID.test(id),"Canonical developer guest UUID required.");
 return {schema:"eternyx-developer-guest-plan-v1",guestId:id,architecture:m.architecture,machine:{vcpu_count:1,mem_size_mib:128,smt:false,track_dirty_pages:false},boot:{kernel_image_path:"/developer-vmlinux.bin",boot_args:"root=/dev/vda ro init=/sbin/init panic=1 reboot=k quiet"},drive:{drive_id:"rootfs",path_on_host:"/developer-rootfs.ext4",is_root_device:true,is_read_only:true},networkInterfaces:0,vsockConfigured:false,snapshotsAllowed:false,hostPorts:0,executionAllowed:false,bootAllowed:false,budgetMicros:0};
}
async function trustedDirectory(dir,uid){
 need(typeof dir==="string"&&isAbsolute(dir)&&resolve(dir)===dir&&dir!=="/"&&await realpath(dir)===dir,"Canonical nonsymlink artifact directory required.");
 for(let p=dir;;p=dirname(p)){
  const s=await lstat(p);
  need(s.isDirectory()&&!s.isSymbolicLink()&&(s.uid===0||s.uid===uid)&&((s.mode&0o022)===0||(p!==dir&&s.uid===0&&(s.mode&0o1000)!==0)),"Untrusted artifact directory or ancestor.");
  if(p===dirname(p))break;
 }
}
function same(a,b){return a.isFile()&&b.isFile()&&a.dev===b.dev&&a.ino===b.ino&&a.size===b.size&&a.uid===b.uid&&a.mode===b.mode&&a.nlink===b.nlink&&a.mtimeMs===b.mtimeMs&&a.ctimeMs===b.ctimeMs;}
async function pinnedFile(path,max,expected,uid){
 const before=await lstat(path);
 need(before.isFile()&&!before.isSymbolicLink()&&(before.uid===0||before.uid===uid)&&before.nlink===1&&before.size>0&&before.size<=max&&(before.mode&0o222)===0,"Artifact must be bounded, immutable and single-link.");
 const handle=await open(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try{
  need(same(before,await handle.stat()),"Artifact identity changed.");
  const digest=createHash("sha256");let bytes=0;
  for await(const chunk of handle.createReadStream({autoClose:false})){
   bytes+=chunk.length;need(bytes<=max,"Artifact grew during verification.");digest.update(chunk);
  }
  need(bytes===before.size&&same(before,await handle.stat())&&same(before,await lstat(path))&&digest.digest("hex")===expected,"Artifact pin or identity mismatch.");
 }finally{await handle.close();}
}
export async function verifyDeveloperGuestArtifacts({directory,manifest,trustedManifestSha256,smokeEntries}){
 const m=validateDeveloperGuestManifest(manifest);
 need(typeof trustedManifestSha256==="string"&&SHA.test(trustedManifestSha256)&&hash(JSON.stringify(m))===trustedManifestSha256,"Manifest must match independently trusted pin.");
 need(developerSmokeBundleDigest(smokeEntries)===m.smokeBundleSha256,"Fixed smoke bundle pin mismatch.");
 need(process.platform==="linux"&&typeof process.getuid==="function","Linux artifact verification required.");
 const uid=process.getuid();
 await trustedDirectory(directory,uid);
 await pinnedFile(join(directory,"developer-vmlinux.bin"),MAX.kernel,m.kernelSha256,uid);
 await pinnedFile(join(directory,"developer-rootfs.ext4"),MAX.rootfs,m.rootfsSha256,uid);
 await trustedDirectory(directory,uid);
 return {schema:"eternyx-developer-guest-artifact-review-v1",manifestPinMatched:true,kernelPinMatched:true,rootfsPinMatched:true,referenceSmokeBundlePinMatched:true,smokeInstalledInRootfsVerified:false,imageBootVerified:false,guestIsolationVerified:false,resourceEnforcementVerified:false,executionAllowed:false,bootAllowed:false,budgetMicros:0,productionCertified:false};
}
