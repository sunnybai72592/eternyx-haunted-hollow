import {artifactKey, parseArtifact, type Json} from './artifacts';
export type OctadEventType = 'artifact.created' | 'artifact.updated' | 'artifact.deleted';
export interface OctadEvent { readonly type: OctadEventType; readonly artifactId: string; readonly sequence: number }
const types = new Set(['artifact.created','artifact.updated','artifact.deleted']);
// In-process notification only. No execution authority, network or durable delivery.
export function createOctadChannel(scope: string) {
  artifactKey(scope,'channel');
  const listeners = new Set<(event: OctadEvent)=>void>();
  let sequence = 0, closed = false, publishing = false;
  return {
    subscribe(listener: (event: OctadEvent)=>void) {
      if (closed || typeof listener !== 'function' || listeners.size >= 128) throw new Error('Channel unavailable');
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    publish(type: OctadEventType, artifactId: string) {
      if (closed || publishing || !types.has(type) || sequence >= Number.MAX_SAFE_INTEGER) throw new Error('Event rejected');
      artifactKey(scope,artifactId);
      const event = Object.freeze({type,artifactId,sequence:++sequence});
      let failures = 0;
      publishing = true;
      try {
        for (const listener of [...listeners]) {
          if (closed) break;
          if (!listeners.has(listener)) continue;
          try { void Promise.resolve(listener(event)).catch(()=>{}); } catch { failures++; }
        }
      } finally { publishing = false; }
      return {event,failures};
    },
    close() { closed = true; listeners.clear(); }
  };
}
// Canonical v1 JSON: UTF-16 key ordering, ECMAScript number serialization.
function canonical(value: Json): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  return '{' + Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',') + '}';
}
export async function artifactDigest(raw: string): Promise<string> {
  const validated = parseArtifact(raw);
  const bytes = new TextEncoder().encode('eternyx-artifact-v1\\n'+canonical(validated as unknown as Json));
  const digest = await globalThis.crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
}
// Digest verifies consistency with a trusted expected hash, not authorship.
export async function verifyArtifactDigest(raw: string, expected: string): Promise<boolean> {
  if (typeof expected !== 'string' || !/^[a-f0-9]{64}$/.test(expected)) return false;
  return (await artifactDigest(raw)) === expected;
}
