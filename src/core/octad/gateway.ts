import { artifactKey, engines, parseArtifact, type Engine } from './artifacts';
import { createOctadAuthority, type OctadCapability, type OctadAction } from './governance';
import { createOctadChannel, type OctadEventType } from './communication';
import { openOctadVault } from './vault';

// The session owner retains the controller; engines receive only a bound client.
// No raw vault, general list, grant issuance or event bus is exposed to clients.
export interface OctadArtifactNotice {
  readonly type: OctadEventType;
  readonly artifactId: string;
}
export async function openOctadGateway(scope: string, ownerId: string, clock?: () => number) {
  const authority = createOctadAuthority(scope,ownerId,clock);
  const vault = await openOctadVault(scope);
  const channel = createOctadChannel(scope);
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    authority.close();
    channel.close();
    vault.close();
  }
  function bind(subject: string, engine: Engine) {
    if (closed || typeof subject !== 'string' || !engines.includes(engine)) throw new Error('Invalid engine client');
    artifactKey(scope,subject);
    function allowed(cap: unknown, artifactId: string, action: OctadAction): boolean {
      return !closed && authority.verifier.allows(cap,{scope,subject,engine,artifactId,action});
    }
    function requireAccess(cap: unknown, id: string, action: OctadAction) {
      if (typeof id !== 'string' || !allowed(cap,id,action)) throw new Error('Octad access denied');
    }
    // Notification delivery is best-effort and happens only after commit.
    // Never turn a committed write into an apparent failure due to a listener.
    function notify(type: OctadEventType, id: string) {
      if (closed) return;
      try { channel.publish(type,id); } catch { /* notification is not durable */ }
    }
    return Object.freeze({
      async get(cap: OctadCapability, id: string) {
        requireAccess(cap,id,'read');
        const value = await vault.get(id,()=>requireAccess(cap,id,'read'));
        // Integrity verification awaits WebCrypto. Recheck before disclosure.
        requireAccess(cap,id,'read');
        return value;
      },
      async put(cap: OctadCapability, raw: string, expectedDigest?: string) {
        if (typeof raw !== 'string') throw new Error('Octad requires raw JSON');
        const artifact = parseArtifact(raw);
        const id = artifact.id;
        requireAccess(cap,id,'write');
        if (artifact.engine !== engine) throw new Error('Octad producer mismatch');
        const result = await vault.put(raw,expectedDigest,prior=>{
          requireAccess(cap,id,'write');
          // Check existing origin in the same transaction as compare-and-swap.
          if (prior && prior.engine !== engine) throw new Error('Octad producer mismatch');
        });
        if (result.changed) notify(expectedDigest === undefined ? 'artifact.created' : 'artifact.updated',id);
        return result;
      },
      async remove(cap: OctadCapability, id: string, expectedDigest: string) {
        requireAccess(cap,id,'delete');
        const result = await vault.remove(id,expectedDigest,()=>requireAccess(cap,id,'delete'));
        if (result) notify('artifact.deleted',id);
        return result;
      },
      subscribe(cap: OctadCapability, id: string, listener: (notice: OctadArtifactNotice)=>void) {
        requireAccess(cap,id,'read');
        if (typeof listener !== 'function') throw new Error('Invalid Octad listener');
        return channel.subscribe(event=>{
          if (event.artifactId !== id || !allowed(cap,id,'read')) return;
          // Do not disclose the shared sequence or activity on other artifacts.
          return listener(Object.freeze({type:event.type,artifactId:id}));
        });
      },
    });
  }
  return Object.freeze({
    identity: authority.identity,
    issue: authority.issue,
    revoke: authority.revoke,
    revokeAll: authority.revokeAll,
    bind,
    close,
  });
}
export type OctadGateway = Awaited<ReturnType<typeof openOctadGateway>>;
export type OctadEngineClient = ReturnType<OctadGateway['bind']>;
