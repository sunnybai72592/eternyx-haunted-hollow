/** Server-only transport for the Google Gemini Interactions API. No live registration. */
import {
  AIGenerationAdapterError,
  type AIGenerationProviderAdapter,
  type AIGenerationSubmission,
} from "./ai-generation-provider.ts";
import { validateAIVideoGenerationRequest } from "./ai-video-request.ts";
import type { AIClaimedJob } from "./ai-job-claim.ts";

export const OMNI_MODEL = "gemini-omni-1.2-flash";
export const OMNI_PROVIDER = "google_gemini";
const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/interactions";
const ID = /^[A-Za-z0-9_-]{1,255}$/;
const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
const MAX_IMAGE = 4 * 1024 * 1024;
const record = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const reject = () => new AIGenerationAdapterError("request_rejected", true);
const invalid = () => new AIGenerationAdapterError("invalid_response");

type Reference = { readonly bytes: Uint8Array; readonly contentType: string };
type ResolveReference = (request: {
  readonly assetId: string; readonly userId: string;
}) => Promise<Reference>;

function parsePayload(payload: Record<string, unknown>) {
  try {
    const request = validateAIVideoGenerationRequest(payload);
    // First rollout is fixed 720p. No silent degradation or unsupported settings.
    if (request.durationSeconds < 3 || request.durationSeconds > 15 ||
        request.aspectRatio === "1:1" || request.negativePrompt) throw reject();
    return request;
  } catch { throw reject(); }
}

export async function buildOmniSubmission(job: AIClaimedJob): Promise<AIGenerationSubmission> {
  if (job.providerId !== OMNI_PROVIDER || job.modelId !== OMNI_MODEL ||
      job.inputPayload.version !== 1) throw reject();
  const { version: _version, ...payload } = job.inputPayload;
  const request = parsePayload(payload);
  if (request.featureKey !== job.featureKey) throw reject();
  // Owner is taken from the claimed job, not the request body.
  return { idempotencyKey: job.idempotencyKey, payload: { ...request, ownerId: job.userId } };
}

async function readJson(response: Response, limit: number): Promise<unknown> {
  if (Number(response.headers.get("content-length")) > limit) {
    await response.body?.cancel();
    throw invalid();
  }
  const reader = response.body?.getReader();
  if (!reader) throw invalid();
  let count = 0;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  const parts: string[] = [];
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      count += value.byteLength;
      if (count > limit) {
        await reader.cancel();
        throw invalid();
      }
      parts.push(decoder.decode(value, { stream: true }));
    }
    parts.push(decoder.decode());
    return JSON.parse(parts.join(""));
  } catch { throw invalid(); }
  finally { reader.releaseLock(); }
}

function encode(bytes: Uint8Array): string {
  // Avoid passing an entire image as spread arguments.
  const parts: string[] = [];
  for (let offset = 0; offset < bytes.length; offset += 8192) {
    parts.push(String.fromCharCode(...bytes.subarray(offset, offset + 8192)));
  }
  return btoa(parts.join(""));
}

function readVideo(json: Record<string, unknown>, maxBytes: number): Uint8Array {
  const videos = Array.isArray(json.steps)
    ? json.steps.filter(step => record(step) && step.type === "model_output" && Array.isArray(step.content))
      .flatMap(step => step.content as unknown[]).filter(item => record(item) && item.type === "video")
    : [];
  if (videos.length !== 1) throw invalid();
  const video = videos[0] as Record<string, unknown>;
  if (video.mime_type !== "video/mp4" || typeof video.data !== "string" ||
      video.data.length < 16 || video.data.length > Math.ceil(maxBytes / 3) * 4) throw invalid();
  let binary: string;
  try { binary = atob(video.data); } catch { throw invalid(); }
  if (binary.length > maxBytes || binary.length < 12 || binary.slice(4, 8) !== "ftyp") throw invalid();
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}

interface OmniConfig {
  /** Isolated staging only; constructor never reads process secrets or registers routes. */
  stagingApproved: true;
  apiKey: string;
  maxOutputBytes: number;
  /** Must read owner-filtered, verified assets from private input storage. */
  resolveVerifiedReference?: ResolveReference;
  fetchImpl?: typeof fetch;
}

export function createOmniVideoTransport(config: OmniConfig) {
  if (config?.stagingApproved !== true || !/^[A-Za-z0-9_-]{20,200}$/.test(config.apiKey ?? "") ||
      !Number.isSafeInteger(config.maxOutputBytes) ||
      config.maxOutputBytes < 12 || config.maxOutputBytes > 24 * 1024 * 1024) {
    throw new AIGenerationAdapterError("configuration");
  }
  const { apiKey, maxOutputBytes, resolveVerifiedReference } = config;
  const fetcher = config.fetchImpl ?? fetch;
  async function request(path: string, body?: unknown) {
    const response = await fetcher(ENDPOINT + path, {
      method: body === undefined ? "GET" : "POST",
      redirect: "error",
      signal: AbortSignal.timeout(25_000),
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json", Accept: "application/json" },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      throw new AIGenerationAdapterError(response.status === 404 ? "not_found" : "provider_unavailable");
    }
    return readJson(response, Math.ceil(maxOutputBytes / 3) * 4 + 512 * 1024);
  }
  async function fetchTask(id: string) {
    if (typeof id !== "string" || !ID.test(id)) throw reject();
    let json: unknown;
    try { json = await request("/" + id); }
    catch (error) {
      if (error instanceof AIGenerationAdapterError) throw error;
      throw new AIGenerationAdapterError("network_uncertain");
    }
    if (!record(json) || json.id !== id || (json.model !== undefined && json.model !== OMNI_MODEL)) throw invalid();
    return json;
  }
  const adapter: AIGenerationProviderAdapter = {
    providerId: OMNI_PROVIDER,
    async submit(submission) {
      if (!submission?.payload || submission.callbackUrl !== undefined ||
          typeof submission.idempotencyKey !== "string" ||
          !/^[A-Za-z0-9][A-Za-z0-9._:-]{7,199}$/.test(submission.idempotencyKey)) throw reject();
      const { ownerId, ...payload } = submission.payload;
      const generation = parsePayload(payload);
      let input: string | Record<string, string>[] = generation.prompt;
      if (generation.featureKey === "ai.video.image_to_video") {
        if (typeof ownerId !== "string" ||
            !/^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(ownerId) ||
            !resolveVerifiedReference) throw reject();
        let image: Reference;
        try { image = await resolveVerifiedReference({ assetId: generation.imageAssetId, userId: ownerId }); }
        catch { throw reject(); }
        if (!(image?.bytes instanceof Uint8Array) || image.bytes.length < 1 ||
            image.bytes.length > MAX_IMAGE || !IMAGE_TYPES.includes(image.contentType)) throw reject();
        input = [
          { type: "image", data: encode(image.bytes), mime_type: image.contentType },
          { type: "text", text: generation.prompt },
        ];
      }
      let json: unknown;
      try {
        json = await request("", {
          model: OMNI_MODEL, input, background: true, store: true,
          response_format: {
            type: "video", duration: generation.durationSeconds + "s",
            resolution: "720p", aspect_ratio: generation.aspectRatio ?? "16:9",
          },
        });
      } catch (error) {
        // Google does not document request idempotency for this create call.
        // Do not retry creates after a timeout, HTTP error or ambiguous response.
        return { outcome: "uncertain", reason: error instanceof AIGenerationAdapterError
          ? "invalid_acknowledgement" : "connection_lost" };
      }
      if (!record(json) || typeof json.id !== "string" || !ID.test(json.id) ||
          (json.model !== undefined && json.model !== OMNI_MODEL) ||
          !["in_progress", "completed", "failed", "cancelled"].includes(String(json.status))) {
        return { outcome: "uncertain", reason: "invalid_acknowledgement" };
      }
      return { outcome: "accepted", providerTaskId: json.id, state: "processing" };
    },
    async getStatus(id) {
      const json = await fetchTask(id);
      switch (json.status) {
        case "in_progress": return { providerTaskId: id, state: "processing" };
        case "cancelled": return { providerTaskId: id, state: "cancelled" };
        case "failed": return { providerTaskId: id, state: "failed", failureCode: "OMNI_GENERATION_FAILED" };
        case "completed":
          readVideo(json, maxOutputBytes);
          return { providerTaskId: id, state: "succeeded", outputReference: "omni_" + id };
        default: throw invalid();
      }
    },
    // No unverified cancellation/refund semantics.
    async cancel() { return "unsupported"; },
  };
  return {
    adapter,
    async downloadProviderOutput(input: { providerId: string; providerTaskId: string; outputReference: string }) {
      if (input.providerId !== OMNI_PROVIDER || input.outputReference !== "omni_" + input.providerTaskId) throw reject();
      const json = await fetchTask(input.providerTaskId);
      if (json.status !== "completed") throw invalid();
      return { bytes: readVideo(json, maxOutputBytes), contentType: "video/mp4" as const };
    },
  };
}
