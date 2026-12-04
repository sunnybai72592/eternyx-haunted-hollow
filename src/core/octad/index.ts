// Supported Octad SDK surface for trusted local application composition.
// Keep raw storage and internal admission hooks out of engine-facing imports.
export { engines, parseArtifact, serializeArtifact } from './artifacts';
export type { Engine, Json, EternyxArtifact } from './artifacts';
export { artifactDigest, verifyArtifactDigest } from './communication';
export type { OctadCapability, OctadGrantSpec, OctadAction } from './governance';
export { openOctadGateway } from './gateway';
export type { OctadGateway, OctadEngineClient, OctadArtifactNotice } from './gateway';
