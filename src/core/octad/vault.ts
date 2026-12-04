import { artifactKey, parseArtifact, type EternyxArtifact } from './artifacts';
import { artifactDigest, verifyArtifactDigest } from './communication';

// Local logical namespaces, not an authentication or encryption boundary.
export const OCTAD_VAULT_LIMITS = Object.freeze({
  scopeRecords: 64, scopeBytes: 4 * 1024 * 1024,
  totalRecords: 128, totalBytes: 8 * 1024 * 1024,
  artifactBytes: 262144,
});
const DB_NAME = 'eternyx-octad-vault-v1';
const STORE = 'artifacts';
const hashPattern = /^[a-f0-9]{64}$/;
const encoder = new TextEncoder();
type RecordV1 = { key: string; scope: string; id: string; raw: string; digest: string; bytes: number };
export interface VaultArtifact { artifact: EternyxArtifact; raw: string; digest: string; bytes: number }
export interface VaultWrite { digest: string; changed: boolean }
// Trusted synchronous admission hook, evaluated inside the active IDB transaction.
export type VaultAdmission = (prior: EternyxArtifact | null) => void;
function admit(hook: VaultAdmission | undefined, row?: RecordV1): void {
  if (!hook) return;
  const prior = row ? parseArtifact(row.raw) : null;
  if (row && prior?.id !== row.id) throw new Error('Vault record identity mismatch');
  hook(prior);
}
function validKey(scope: string, id: string): string {
  if (typeof scope !== 'string' || typeof id !== 'string') throw new Error('Invalid vault scope or ID');
  return artifactKey(scope,id);
}
function checkedHash(hash: string): void {
  if (typeof hash !== 'string' || !hashPattern.test(hash)) throw new Error('Invalid expected digest');
}
function checkedRecord(value: unknown): RecordV1 {
  if (!value || typeof value !== 'object') throw new Error('Vault record corrupt');
  const row = value as RecordV1;
  if (typeof row.raw !== 'string' || row.raw.length > OCTAD_VAULT_LIMITS.artifactBytes ||
      row.key !== validKey(row.scope,row.id) || !Number.isSafeInteger(row.bytes) ||
      row.bytes !== encoder.encode(row.raw).length || row.bytes > OCTAD_VAULT_LIMITS.artifactBytes) throw new Error('Vault record corrupt');
  checkedHash(row.digest);
  return row;
}
async function verified(row: RecordV1, scope: string): Promise<VaultArtifact> {
  const v = checkedRecord(row);
  if (v.scope !== scope) throw new Error('Vault scope mismatch');
  const artifact = parseArtifact(v.raw);
  if (artifact.id !== v.id || !(await verifyArtifactDigest(v.raw,v.digest))) throw new Error('Vault integrity mismatch');
  return {artifact,raw:v.raw,digest:v.digest,bytes:v.bytes};
}
function connect(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    if (!globalThis.indexedDB) { reject(new Error('IndexedDB unavailable; nothing was saved')); return; }
    const req = globalThis.indexedDB.open(DB_NAME,1);
    let failed = false;
    req.onblocked = () => { failed = true; reject(new Error('Vault upgrade blocked')); };
    req.onerror = () => reject(req.error ?? new Error('Vault open failed'));
    req.onupgradeneeded = () => {
      if (failed) { req.transaction?.abort(); return; }
      const store = req.result.createObjectStore(STORE,{keyPath:'key'});
      store.createIndex('scope','scope',{unique:false});
    };
    req.onsuccess = () => { if (failed) req.result.close(); else resolve(req.result); };
  });
}
// All write admission, compare-and-swap and quota checks execute in one
// readwrite transaction. Resolve only after oncomplete, not request success.
export async function openOctadVault(scope: string) {
  validKey(scope,'vault');
  const db = await connect();
  let closed = false;
  const close = () => { if (!closed) { closed = true; db.close(); } };
  db.onversionchange = close;
  db.onclose = () => { closed = true; };
  function run<T>(mode: IDBTransactionMode, request: (s: IDBObjectStore)=>IDBRequest,
      action: (value: unknown,s: IDBObjectStore)=>T): Promise<T> {
    return new Promise((resolve,reject)=>{
      if (closed) { reject(new Error('Vault closed')); return; }
      const tx = db.transaction(STORE,mode);
      const store = tx.objectStore(STORE);
      let result: T;
      let reason: unknown;
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(reason ?? tx.error ?? new Error('Vault transaction aborted'));
      try {
        const req = request(store);
        req.onsuccess = () => {
          try { result = action(req.result,store); }
          catch (error) { reason = error; tx.abort(); }
        };
      } catch (error) { reason = error; tx.abort(); }
    });
  }
  const L = OCTAD_VAULT_LIMITS;
  return {
    close,
    // Raw JSON admission avoids lossy serialization of caller-supplied objects.
    // Omit expectedDigest for create-only; identical raw replays are idempotent.
    async put(raw: string, expectedDigest?: string, admission?: VaultAdmission): Promise<VaultWrite> {
      if (typeof raw !== 'string') throw new Error('Vault requires raw JSON');
      if (expectedDigest !== undefined) checkedHash(expectedDigest);
      const artifact = parseArtifact(raw);
      const key = validKey(scope,artifact.id);
      const digest = await artifactDigest(raw);
      const bytes = encoder.encode(raw).length;
      const row: RecordV1 = {key,scope,id:artifact.id,raw,digest,bytes};
      return run('readwrite',s=>s.getAll(undefined,L.totalRecords+1),(value,store)=>{
        const rows = (value as unknown[]).map(checkedRecord);
        if (rows.length > L.totalRecords) throw new Error('Vault capacity exceeded');
        const prior = rows.find(r=>r.key===key);
        admit(admission,prior);
        if (expectedDigest !== undefined) {
          if (!prior || prior.digest !== expectedDigest) throw new Error('Vault write conflict');
        } else if (prior) {
          if (prior.raw === raw && prior.digest === digest) return {digest,changed:false};
          throw new Error('Vault artifact already exists');
        }
        if (prior?.raw === raw && prior.digest === digest) return {digest,changed:false};
        const others = rows.filter(r=>r.key!==key);
        const scoped = others.filter(r=>r.scope===scope);
        if (others.length+1 > L.totalRecords || scoped.length+1 > L.scopeRecords ||
            others.reduce((n,r)=>n+r.bytes,bytes)>L.totalBytes ||
            scoped.reduce((n,r)=>n+r.bytes,bytes)>L.scopeBytes) throw new Error('Vault capacity exceeded');
        store.put(row);
        return {digest,changed:true};
      });
    },
    async get(id: string, admission?: VaultAdmission): Promise<VaultArtifact|null> {
      const key = validKey(scope,id);
      const row = await run('readonly',s=>s.get(key),value=>{
        const found = value === undefined ? undefined : checkedRecord(value);
        if (found && (found.key !== key || found.id !== id || found.scope !== scope)) throw new Error('Vault record identity mismatch');
        admit(admission,found);
        return found;
      });
      if (row === undefined) return null;
      if (row.key !== key || row.id !== id) throw new Error('Vault record identity mismatch');
      return verified(row,scope);
    },
    async list(): Promise<VaultArtifact[]> {
      const rows = await run('readonly',s=>s.index('scope').getAll(scope,L.scopeRecords+1),value=>value as RecordV1[]);
      if (rows.length > L.scopeRecords) throw new Error('Vault capacity exceeded');
      return Promise.all(rows.map(row=>verified(row,scope)));
    },
    async remove(id: string, expectedDigest: string, admission?: VaultAdmission): Promise<boolean> {
      const key = validKey(scope,id);
      checkedHash(expectedDigest);
      return run('readwrite',s=>s.get(key),(value,store)=>{
        if (value === undefined) { admit(admission); return false; }
        const row = checkedRecord(value);
        admit(admission,row);
        if (row.key !== key || row.scope !== scope || row.id !== id || row.digest !== expectedDigest) throw new Error('Vault delete conflict');
        store.delete(key);
        return true;
      });
    },
  };
}
export type OctadVault = Awaited<ReturnType<typeof openOctadVault>>;
