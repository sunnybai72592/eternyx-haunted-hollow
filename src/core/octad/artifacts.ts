// Octad v1: inert, bounded JSON artifact transport. No execution or network.
export const engines = ['nexus','cosmos','mnemos','axiom','nomos','regnum','apeiron','genesis'] as const;
export type Engine = typeof engines[number];
export type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
export interface EternyxArtifact {
  version: 1;
  id: string;
  engine: Engine;
  kind: string;
  createdAt: string;
  parentIds: string[];
  payload: Json;
}
const token = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const maxBytes = 262144;
export function parseArtifact(raw: string): EternyxArtifact {
  if (raw.length > maxBytes || new TextEncoder().encode(raw).length > maxBytes) throw new Error('Artifact too large');
  const value = JSON.parse(raw);
  let nodes = 0;
  function check(v: unknown, depth: number): void {
    if (++nodes > 20000 || depth > 32) throw new Error('Artifact complexity limit');
    if (typeof v === 'number' && !Number.isFinite(v)) throw new Error('Nonfinite number');
    if (v !== null && typeof v === 'object') {
      for (const [k, child] of Object.entries(v)) {
        if (['__proto__','constructor','prototype'].includes(k)) throw new Error('Unsafe key');
        check(child, depth + 1);
      }
    }
  }
  check(value, 0);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid envelope');
  const keys = ['version','id','engine','kind','createdAt','parentIds','payload'];
  if (Object.keys(value).length !== keys.length || keys.some(k => !Object.hasOwn(value,k))) throw new Error('Invalid envelope fields');
  const validToken = (v: unknown): v is string => typeof v === 'string' && token.test(v);
  if (value.version !== 1 || !validToken(value.id) || !engines.includes(value.engine) || !validToken(value.kind) ||
      typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
      new Date(value.createdAt).toISOString() !== value.createdAt ||
      !Array.isArray(value.parentIds) || value.parentIds.length > 64 ||
      !value.parentIds.every(validToken) || new Set(value.parentIds).size !== value.parentIds.length ||
      value.parentIds.includes(value.id)) throw new Error('Invalid artifact metadata');
  return value as EternyxArtifact;
}
export function serializeArtifact(artifact: EternyxArtifact): string {
  const raw = JSON.stringify(artifact);
  parseArtifact(raw);
  return raw;
}
// Scope is supplied by the trusted caller, never by an imported artifact.
// This is logical local separation, not an authentication boundary.
export function artifactKey(scope: string, id: string): string {
  if (!token.test(scope) || !token.test(id)) throw new Error('Invalid scope or ID');
  return JSON.stringify(['eternyx-octad-v1',scope,id]);
}
