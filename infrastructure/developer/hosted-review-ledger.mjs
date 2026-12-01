// Trusted offline operator library. No HTTP endpoint, job runner, or auth issuer.
// Database path and key pin must come from independently controlled operator config.
import {createHash,createPublicKey,verify,timingSafeEqual} from "node:crypto";
import {DatabaseSync} from "node:sqlite";
import {verifyHostedDeveloperJob} from "../../src/lib/developerHostedJob.mjs";
export const REVIEW_LIMITS=Object.freeze({ownerPerDay:3,globalPerDay:20,ownerPending:1,globalPending:4,retainedRecords:10000});
const UUID=/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const SHA=/^[a-f0-9]{64}$/;
const keys=["schema","action","environment","ownerId","requestId","packetSha256","issuedAt","expiresAt"];
const sha=value=>createHash("sha256").update(value).digest("hex");
const validTime=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
function exact(value,fields){return value&&typeof value==="object"&&!Array.isArray(value)&&Object.keys(value).sort().join("|")===fields.slice().sort().join("|");}
export function canonicalReviewApproval(approval){
 if(!exact(approval,keys)||approval.schema!=="eternyx-developer-review-approval-v1"||
   !["reserve","cancel"].includes(approval.action)||approval.environment!=="staging-offline"||
   !UUID.test(approval.ownerId||"")||!UUID.test(approval.requestId||"")||
   !SHA.test(approval.packetSha256||"")||!validTime(approval.issuedAt)||!validTime(approval.expiresAt)||
   approval.expiresAt<=approval.issuedAt||approval.expiresAt-approval.issuedAt>300000)
  throw Error("Invalid signed review approval.");
 return Buffer.from(JSON.stringify(Object.fromEntries(keys.map(k=>[k,approval[k]]))),"utf8");
}
export function verifyReviewApproval({approval,signature,publicKeyPem,trustedFingerprint,now}){
 const data=canonicalReviewApproval(approval);
 if(!validTime(now)||now<approval.issuedAt||now>=approval.expiresAt||
   typeof publicKeyPem!=="string"||publicKeyPem.length>2048||!SHA.test(trustedFingerprint||"")||
   typeof signature!=="string"||!/^[A-Za-z0-9_-]{86}$/.test(signature))throw Error("Review approval expired or untrusted.");
 const key=createPublicKey(publicKeyPem),sig=Buffer.from(signature,"base64url");
 if(key.asymmetricKeyType!=="ed25519"||sig.length!==64||sig.toString("base64url")!==signature||
   !timingSafeEqual(Buffer.from(sha(key.export({type:"spki",format:"der"})),"hex"),Buffer.from(trustedFingerprint,"hex"))||
   !verify(null,data,key,sig))throw Error("Review approval signature or key pin invalid.");
 return true;
}
class ReviewDenial extends Error{}
export class HostedReviewLedger{
 #db;#pin;#key;#clock;
 constructor({databasePath,publicKeyPem,trustedFingerprint,clock=Date.now}){
  if(typeof databasePath!=="string"||!databasePath||typeof clock!=="function"||!SHA.test(trustedFingerprint||""))throw Error("Trusted operator configuration required.");
  const key=createPublicKey(publicKeyPem);
  if(key.asymmetricKeyType!=="ed25519"||sha(key.export({type:"spki",format:"der"}))!==trustedFingerprint)throw Error("Review signing key is not pinned.");
  this.#pin=trustedFingerprint;this.#key=publicKeyPem;this.#clock=clock;
  this.#db=new DatabaseSync(databasePath);
  try{
   this.#db.exec("PRAGMA busy_timeout=5000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;");
   this.#db.exec("CREATE TABLE IF NOT EXISTS review_jobs(request_id TEXT PRIMARY KEY,owner_id TEXT NOT NULL,packet_sha TEXT NOT NULL,created_ms INTEGER NOT NULL,expires_ms INTEGER NOT NULL,status TEXT NOT NULL CHECK(status IN ('reserved','cancelled','expired'))) STRICT; CREATE INDEX IF NOT EXISTS review_owner_created ON review_jobs(owner_id,created_ms); CREATE TABLE IF NOT EXISTS review_clock(singleton INTEGER PRIMARY KEY CHECK(singleton=1),last_ms INTEGER NOT NULL) STRICT; INSERT OR IGNORE INTO review_clock VALUES(1,0);");
  }catch(e){this.#db.close();throw e;}
 }
 #transaction(action){
  // Persist trusted clock observations and expiry even when an admission
  // decision denies the request. The inner savepoint isolates action writes.
  // A database/commit failure still aborts the outer transaction.
  this.#db.exec("BEGIN IMMEDIATE");
  let result,rejected=false,rejection;
  try{
   const now=this.#clock();
   if(!validTime(now)||now<this.#db.prepare("SELECT last_ms FROM review_clock WHERE singleton=1").get().last_ms)throw Error("Review clock moved backwards.");
   this.#db.prepare("UPDATE review_clock SET last_ms=? WHERE singleton=1").run(now);
   this.#db.prepare("UPDATE review_jobs SET status='expired' WHERE status='reserved' AND expires_ms<=?").run(now);
   this.#db.exec("SAVEPOINT review_action");
   try{result=action(now);}
   catch(e){
    // Only deliberate policy denials are committed as clock observations;
    // unexpected SQL or programming errors must roll back everything.
    if(!(e instanceof ReviewDenial))throw e;
    this.#db.exec("ROLLBACK TO review_action");
    rejected=true;rejection=e;
   }
   this.#db.exec("RELEASE review_action");
   this.#db.exec("COMMIT");
  }catch(e){try{this.#db.exec("ROLLBACK");}catch{/* SQLite may already have aborted. */}throw e;}
  if(rejected)throw rejection;
  return result;
 }
 #approval(approval,signature,now){
  try{verifyReviewApproval({approval,signature,publicKeyPem:this.#key,trustedFingerprint:this.#pin,now});}
  catch(e){throw new ReviewDenial(e instanceof Error?e.message:"Review approval refused.");}
 }
 async reserve(raw,approval,signature){
  // Validate and snapshot inputs before the transaction; caller cannot mutate
  // the object while verification awaits or inject identity into the job packet.
  const signed=JSON.parse(canonicalReviewApproval(approval).toString("utf8"));
  const request=await verifyHostedDeveloperJob(raw);
  if(signed.action!=="reserve"||signed.requestId!==request.requestId||signed.packetSha256!==sha(raw))throw Error("Approval does not bind this exact job.");
  return this.#transaction(now=>{
   this.#approval(signed,signature,now);
   if(this.#db.prepare("SELECT 1 FROM review_jobs WHERE request_id=?").get(signed.requestId))throw new ReviewDenial("Job replay refused.");
   const day=Math.floor(now/86400000)*86400000;
   const count=(sql,...args)=>this.#db.prepare(sql).get(...args).n;
   if(count("SELECT count(*) AS n FROM review_jobs")>=REVIEW_LIMITS.retainedRecords||
      count("SELECT count(*) AS n FROM review_jobs WHERE created_ms>=?",day)>=REVIEW_LIMITS.globalPerDay||
      count("SELECT count(*) AS n FROM review_jobs WHERE owner_id=? AND created_ms>=?",signed.ownerId,day)>=REVIEW_LIMITS.ownerPerDay||
      count("SELECT count(*) AS n FROM review_jobs WHERE status='reserved'")>=REVIEW_LIMITS.globalPending||
      count("SELECT count(*) AS n FROM review_jobs WHERE owner_id=? AND status='reserved'",signed.ownerId)>=REVIEW_LIMITS.ownerPending)throw new ReviewDenial("Review quota exhausted.");
   this.#db.prepare("INSERT INTO review_jobs VALUES(?,?,?,?,?,'reserved')").run(signed.requestId,signed.ownerId,signed.packetSha256,now,signed.expiresAt);
   return {status:"reserved_for_offline_review",executionAllowed:false,budgetMicros:0,hostVerified:false};
  });
 }
 cancel(approval,signature){
  const signed=JSON.parse(canonicalReviewApproval(approval).toString("utf8"));
  if(signed.action!=="cancel")throw Error("Cancellation approval required.");
  return this.#transaction(now=>{
   this.#approval(signed,signature,now);
   const result=this.#db.prepare("UPDATE review_jobs SET status='cancelled' WHERE request_id=? AND owner_id=? AND packet_sha=? AND status='reserved'").run(signed.requestId,signed.ownerId,signed.packetSha256);
   if(result.changes!==1)throw new ReviewDenial("Cancellation refused.");
   return {status:"cancelled",executionAllowed:false,budgetMicros:0};
  });
 }
 summary(){
  return this.#transaction(now=>{
   const rows=this.#db.prepare("SELECT status,count(*) AS n FROM review_jobs GROUP BY status").all();
   const counts={reserved:0,cancelled:0,expired:0};
   for(const row of rows)counts[row.status]=row.n;
   return {schema:"eternyx-developer-review-ledger-v1",counts,executionAllowed:false,hostVerified:false,budgetMicros:0,productionCertified:false};
  });
 }
 close(){this.#db.close();}
}
