/** Server-only, single-flight native libpq transport. No deployment,
 * credential creation or network connection until a valid query is called.
 * Trusted operator owns the config directory and executable installation.
 */
import {spawn} from "node:child_process";
import {createHash} from "node:crypto";
import {lstatSync,readFileSync,realpathSync} from "node:fs";
import path from "node:path";
import {PRIVATE_GRANT_SQL,INGRESS_LOGIN,createStagingCredentialedVerifier} from "./staging-credentialed-verifier.mjs";
export const STAGING_DB_HOST="db.mhodwvypfbxafamkrgsk.supabase.co";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const HEX=/^[a-f0-9]{64}$/;
const OWNER=/^[a-z][a-z0-9-]{2,39}$/;
const reject=()=>{throw Error("Invalid restricted PostgreSQL transport configuration");};
function trustedDirectory(dir){
 if(typeof dir!=="string"||!path.isAbsolute(dir)||realpathSync(dir)!==dir)reject();
 const st=lstatSync(dir);if(!st.isDirectory()||st.uid!==process.getuid()||(st.mode&0o077)!==0)reject();
 // Trusted operator ancestors; no group/world writable non-sticky parents.
 for(let p=path.dirname(dir);;p=path.dirname(p)){
  const a=lstatSync(p);if(!a.isDirectory()||![0,process.getuid()].includes(a.uid)||((a.mode&0o022)!==0&&(a.mode&0o1000)===0))reject();
  if(p===path.dirname(p))break;
 }
}
function file(dir,name,max,privateFile){
 const p=path.join(dir,name),s=lstatSync(p);
 if(!s.isFile()||s.nlink!==1||s.uid!==process.getuid()||s.size<1||s.size>max||
   (s.mode&(privateFile?0o077:0o022))!==0)reject();
 return p;
}
function validateFiles(dir,host,port,caSha256){
 trustedDirectory(dir);
 const ca=file(dir,"root.crt",65536,false),pass=file(dir,"pgpass",512,true);
 if(createHash("sha256").update(readFileSync(ca)).digest("hex")!==caSha256)reject();
 const password=readFileSync(pass,"utf8");
 const prefix=host+":"+port+":postgres:"+INGRESS_LOGIN+":";
 if(!password.startsWith(prefix)||!/^[a-f0-9]{64}\n$/.test(password.slice(prefix.length)))reject();
 return {ca,pass};
}
function validArgs(args){
 return Array.isArray(args)&&args.length===6&&[args[0],args[1],args[4]].every(x=>typeof x==="string"&&UUID.test(x))&&
 typeof args[2]==="string"&&HEX.test(args[2])&&typeof args[3]==="string"&&OWNER.test(args[3])&&args[5]==="cr-"+args[0].replaceAll("-","");
}
function createTransport({host,port,credentialDir,caSha256,psqlPath}){
 if(!Number.isInteger(port)||port<1||port>65535||typeof caSha256!=="string"||!HEX.test(caSha256)||
   typeof psqlPath!=="string"||!/^\/usr\/lib\/postgresql\/(?:16|17|18)\/bin\/psql$/.test(psqlPath)||
   realpathSync(psqlPath)!==psqlPath)reject();
 const bin=lstatSync(psqlPath);
 if(!bin.isFile()||bin.uid!==0||(bin.mode&0o022)!==0||(bin.mode&0o111)===0)reject();
 for(let p=path.dirname(psqlPath);;p=path.dirname(p)){
  const a=lstatSync(p);if(!a.isDirectory()||a.uid!==0||(a.mode&0o022)!==0)reject();
  if(p===path.dirname(p))break;
 }
 validateFiles(credentialDir,host,port,caSha256);
 let running=false;
 return async(sql,args,signal)=>{
  if(running||!signal||signal.aborted||sql!==PRIVATE_GRANT_SQL||!validArgs(args))return {rows:[{authorized:false}]};
  running=true;
  try{
   const {ca,pass}=validateFiles(credentialDir,host,port,caSha256);
   // Strict input alphabet above excludes all psql metacharacters. Native
   // \bind sends actual protocol parameters, not SQL string interpolation.
   const input="SELECT EXISTS(SELECT 1 FROM pg_catalog.pg_stat_ssl WHERE pid=pg_catalog.pg_backend_pid() AND ssl);\n"+
    PRIVATE_GRANT_SQL+" \\bind "+args.join(" ")+" \\g\n";
   const result=await new Promise(resolve=>{
    const child=spawn(psqlPath,["-X","-w","-qAt","-v","ON_ERROR_STOP=1","-f","-"],{
     cwd:credentialDir,env:{LANG:"C",LC_ALL:"C",HOME:"/nonexistent",PGHOST:host,PGPORT:String(port),PGDATABASE:"postgres",
     PGUSER:INGRESS_LOGIN,PGPASSFILE:pass,PGSSLMODE:"verify-full",PGSSLROOTCERT:ca,PGSSLMINPROTOCOLVERSION:"TLSv1.2",
     PGGSSENCMODE:"disable",PGCONNECT_TIMEOUT:"2",PGOPTIONS:"-c statement_timeout=1500 -c lock_timeout=500 -c default_transaction_read_only=on -c search_path=pg_catalog"},
     stdio:["pipe","pipe","ignore"],shell:false});
    let output="",failed=false;
    const stop=()=>{failed=true;child.kill("SIGKILL");};
    const timer=setTimeout(stop,2800);
    signal.addEventListener("abort",stop,{once:true});
    if(signal.aborted)stop();
    child.stdout.setEncoding("utf8");child.stdout.on("data",s=>{output+=s;if(output.length>32)stop();});
    child.stdin.on("error",stop);
    child.on("error",()=>{failed=true;});
    child.once("close",code=>{
     clearTimeout(timer);signal.removeEventListener("abort",stop);
     resolve(!failed&&!signal.aborted&&code===0&&output==="t\nt\n");
    });
    child.stdin.end(input);
   });
   return {rows:[{authorized:result===true}]};
  }catch{return {rows:[{authorized:false}]};}
  finally{running=false;}
 };
}
export function createStagingPgTlsQuery({credentialDir,caSha256,psqlPath="/usr/lib/postgresql/17/bin/psql"}={}){
 return createTransport({host:STAGING_DB_HOST,port:5432,credentialDir,caSha256,psqlPath});
}
// Separate loopback-only factory, for disposable TLS tests; the deployed
// staging constructor never accepts a hostname or port override.
export function createLoopbackPgTlsTestQuery({port,credentialDir,caSha256,psqlPath}={}){
 return createTransport({host:"localhost",port,credentialDir,caSha256,psqlPath});
}
export function createStagingTlsVerifier({binding,publishableKey,credentialDir,caSha256,psqlPath,timeoutMs}={}){
 return createStagingCredentialedVerifier({binding,publishableKey,timeoutMs,query:createStagingPgTlsQuery({credentialDir,caSha256,psqlPath})});
}
