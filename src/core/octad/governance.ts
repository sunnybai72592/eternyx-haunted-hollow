import { engines, type Engine } from './artifacts';

export const OCTAD_GOVERNANCE_LIMITS = Object.freeze({ activeGrants: 64, maxTtlMs: 15 * 60_000 });
export type OctadAction = 'read' | 'write' | 'delete';
export interface OctadAccessRequest {
  scope: string;
  subject: string;
  engine: Engine;
  artifactId: string;
  action: OctadAction;
}
export interface OctadGrantSpec {
  subject: string;
  engine: Engine;
  artifactId: string;
  actions: readonly OctadAction[];
  ttlMs: number;
}
// The object identity is the capability; JSON copies, strings and guessed IDs
// do not carry authority. The issuing controller must stay with trusted code.
declare const capabilityBrand: unique symbol;
export type OctadCapability = Readonly<{ [capabilityBrand]: true }>;
type Grant = {
  subject: string; engine: Engine; artifactId: string;
  actions: ReadonlySet<OctadAction>; expiresAt: number;
};
const token = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const validToken = (v: unknown): v is string => typeof v === 'string' && token.test(v);
const validEngine = (v: unknown): v is Engine => typeof v === 'string' && (engines as readonly string[]).includes(v);
const validAction = (v: unknown): v is OctadAction => v === 'read' || v === 'write' || v === 'delete';

// A local, session-only policy controller. This is not browser isolation,
// authenticated identity, or a server authorization boundary. The caller must
// derive scope/subject from a trusted session, never an imported artifact.
// clock is a trusted monotonic dependency, injectable for deterministic tests.
export function createOctadAuthority(scope: string, ownerId: string, clock: () => number = () => performance.now()) {
  if (!validToken(scope) || !validToken(ownerId)) throw new Error('Invalid authority identity');
  const grants = new Map<OctadCapability, Grant>();
  let closed = false;
  let lastTime = -1;
  function close() { closed = true; grants.clear(); }
  function now(): number {
    if (closed) throw new Error('Authority closed');
    try {
      const t = clock();
      if (!Number.isFinite(t) || t < 0 || t < lastTime) throw new Error('Authority clock invalid');
      lastTime = t;
      return t;
    } catch (error) { close(); throw error; }
  }
  function prune(t: number) {
    for (const [cap, grant] of grants) if (t >= grant.expiresAt) grants.delete(cap);
  }
  function issue(spec: OctadGrantSpec): OctadCapability {
    const t = now();
    prune(t);
    if (!spec || !validToken(spec.subject) || !validEngine(spec.engine) || !validToken(spec.artifactId) ||
        !Array.isArray(spec.actions) || spec.actions.length < 1 || spec.actions.length > 3 ||
        !Number.isSafeInteger(spec.ttlMs) || spec.ttlMs < 1 || spec.ttlMs > OCTAD_GOVERNANCE_LIMITS.maxTtlMs)
      throw new Error('Invalid grant');
    const actions = new Set(spec.actions);
    if (actions.size !== spec.actions.length || [...actions].some(action => !validAction(action))) throw new Error('Invalid grant actions');
    if (grants.size >= OCTAD_GOVERNANCE_LIMITS.activeGrants) throw new Error('Authority grant capacity exceeded');
    const expiresAt = t + spec.ttlMs;
    if (!Number.isFinite(expiresAt) || expiresAt <= t) throw new Error('Invalid grant expiry');
    const cap = Object.freeze(Object.create(null)) as OctadCapability;
    grants.set(cap,{subject:spec.subject,engine:spec.engine,artifactId:spec.artifactId,actions,expiresAt});
    return cap;
  }
  // Checks are synchronous and deny by default; no queued operation may reuse
  // a previous decision as proof of current permission.
  function allows(cap: unknown, request: OctadAccessRequest): boolean {
    if (closed || !request || typeof cap !== 'object' || cap === null) return false;
    let t: number;
    try { t = now(); } catch { return false; }
    prune(t);
    const grant = grants.get(cap as OctadCapability);
    return !!grant && request.scope === scope && request.subject === grant.subject &&
      request.engine === grant.engine && request.artifactId === grant.artifactId &&
      validAction(request.action) && grant.actions.has(request.action);
  }
  return Object.freeze({
    // Descriptive identity only. Holding this controller confers local issuing
    // authority; do not hand it to untrusted engines or imported code.
    identity: Object.freeze({scope,ownerId}),
    issue,
    // Only share the verifier and an explicitly issued capability with clients.
    verifier: Object.freeze({allows}),
    revoke(cap: OctadCapability): boolean { return grants.delete(cap); },
    revokeAll(): void { grants.clear(); },
    close,
  });
}
