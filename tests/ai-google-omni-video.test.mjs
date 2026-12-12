import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

const scratch = await mkdtemp(join(tmpdir(), "eternyx-omni-test-"));
test.after(() => rm(scratch, { recursive: true, force: true }));
const compiled = new Set();
async function compile(name) {
  if (compiled.has(name)) return;
  compiled.add(name);
  const source = await readFile(new URL("../supabase/functions/_shared/" + name, import.meta.url), "utf8");
  let output = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.ES2022, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  for (const [, dependency] of output.matchAll(/from "\.\/([a-z-]+\.ts)"/g)) await compile(dependency);
  output = output.replaceAll(/from "\.\/([a-z-]+)\.ts"/g, 'from "./$1.mjs"');
  await writeFile(join(scratch, name.replace(/\.ts$/, ".mjs")), output);
}
await compile("ai-google-omni-video-composition.ts");
const { OMNI_MODEL, OMNI_PROVIDER, buildOmniSubmission, createOmniVideoTransport } =
  await import(pathToFileURL(join(scratch, "ai-google-omni-video.mjs")));
const { composeStagedOmniVideo } =
  await import(pathToFileURL(join(scratch, "ai-google-omni-video-composition.mjs")));

const endpoint = "https://generativelanguage.googleapis.com/v1beta/interactions";
const apiKey = "fake_test_key_not_a_secret";
const ownerId = "123e4567-e89b-42d3-a456-426614174000";
const assetId = "123e4567-e89b-42d3-a456-426614174001";
const submission = {
  idempotencyKey: "local-job-01",
  payload: { featureKey: "ai.video.text_to_video", prompt: "A slow push-in", durationSeconds: 6, aspectRatio: "9:16" },
};
const cfg = (fetchImpl, extra) => ({ stagingApproved: true, apiKey, maxOutputBytes: 100, fetchImpl, ...extra });
const mp4 = Buffer.from([0, 0, 0, 16, 102, 116, 121, 112, 105, 115, 111, 109, 0, 0, 0, 0]);
const completed = {
  id: "v1_test", model: OMNI_MODEL, status: "completed", steps: [
    { type: "user_input", content: [] },
    { type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: mp4.toString("base64") }] },
  ],
};

test("staging opt-in and a server key are required even with stub transport", () => {
  assert.throws(() => createOmniVideoTransport(cfg(undefined, { stagingApproved: false })));
  assert.throws(() => createOmniVideoTransport(cfg(undefined, { apiKey: undefined })));
});

test("sends 9:16 text-to-video directly to Google without leaking credentials into URLs or payloads", async () => {
  const { adapter } = createOmniVideoTransport(cfg(async (url, init) => {
    assert.equal(url, endpoint);
    assert.equal(init.redirect, "error");
    assert.equal(init.headers["x-goog-api-key"], apiKey);
    assert.deepEqual(JSON.parse(init.body), {
      model: OMNI_MODEL, input: "A slow push-in", background: true, store: true,
      response_format: { type: "video", duration: "6s", resolution: "720p", aspect_ratio: "9:16" },
    });
    return Response.json({ id: "v1_test", status: "in_progress" });
  }));
  assert.deepEqual(await adapter.submit(submission), {
    outcome: "accepted", state: "processing", providerTaskId: "v1_test",
  });
});

test("image input is resolved with the claimed owner's ID and sent as bytes, not a URL", async () => {
  const imagePayload = {
    ...submission.payload, featureKey: "ai.video.image_to_video", imageAssetId: assetId,
  };
  const prepared = await buildOmniSubmission({
    userId: ownerId, featureKey: imagePayload.featureKey, modelId: OMNI_MODEL,
    providerId: OMNI_PROVIDER, idempotencyKey: submission.idempotencyKey,
    inputPayload: { version: 1, ...imagePayload },
  });
  const { adapter } = createOmniVideoTransport(cfg(async (_, init) => {
    const body = JSON.parse(init.body);
    assert.deepEqual(body.input[0], { type: "image", data: "AQID", mime_type: "image/png" });
    assert.equal(body.input[1].text, submission.payload.prompt);
    assert.doesNotMatch(init.body, new RegExp(ownerId + "|" + assetId));
    return Response.json({ id: "v1_test", status: "in_progress" });
  }, {
    resolveVerifiedReference: async (value) => {
      assert.deepEqual(value, { assetId, userId: ownerId });
      return { bytes: Uint8Array.of(1, 2, 3), contentType: "image/png" };
    },
  }));
  assert.equal((await adapter.submit(prepared)).outcome, "accepted");
});

test("invalid options, URL media and unavailable owner access stop before any Google request", async () => {
  let calls = 0;
  const { adapter } = createOmniVideoTransport(cfg(async () => { calls++; }, {
    resolveVerifiedReference: async () => { throw new Error("not this owner's asset"); },
  }));
  for (const overrides of [
    { durationSeconds: 16 }, { aspectRatio: "1:1" }, { negativePrompt: "no grain" },
    { model: "other" },
    { featureKey: "ai.video.image_to_video", imageAssetId: "https://example.com/input.png", ownerId },
    { featureKey: "ai.video.image_to_video", imageAssetId: assetId, ownerId },
  ]) {
    await assert.rejects(() => adapter.submit({ ...submission, payload: { ...submission.payload, ...overrides } }),
      { kind: "request_rejected" });
  }
  assert.equal(calls, 0);
});

test("an ambiguous create is quarantinable and never automatically submits twice", async () => {
  for (const reply of [() => Response.json({}, { status: 503 }), () => { throw new Error("connection lost"); }]) {
    let calls = 0;
    const { adapter } = createOmniVideoTransport(cfg(async () => { calls++; return reply(); }));
    assert.equal((await adapter.submit(submission)).outcome, "uncertain");
    assert.equal(calls, 1);
  }
});

test("polling and output delivery bind to one exact task; no URL input or remote media URL is used", async () => {
  const seen = [];
  const { adapter, downloadProviderOutput } = createOmniVideoTransport(cfg(async (url, init) => {
    seen.push([url, init.method]);
    return Response.json(completed);
  }));
  assert.deepEqual(await adapter.getStatus("v1_test"), {
    providerTaskId: "v1_test", state: "succeeded", outputReference: "omni_v1_test",
  });
  assert.equal(await adapter.cancel("v1_test"), "unsupported");
  await assert.rejects(() => adapter.getStatus("../escape"), { kind: "request_rejected" });
  await assert.rejects(() => downloadProviderOutput({
    providerId: OMNI_PROVIDER, providerTaskId: "v1_test", outputReference: "omni_someone_else",
  }), { kind: "request_rejected" });
  const output = await downloadProviderOutput({
    providerId: OMNI_PROVIDER, providerTaskId: "v1_test", outputReference: "omni_v1_test",
  });
  assert.equal(output.contentType, "video/mp4");
  assert.deepEqual(Buffer.from(output.bytes), mp4);
  assert.deepEqual(seen, Array.from({ length: 2 }, () => [endpoint + "/v1_test", "GET"]));
});

test("a foreign ID, malformed video, or oversized result cannot be marked succeeded", async () => {
  const oversized = Buffer.concat([mp4, Buffer.alloc(100)]).toString("base64");
  for (const reply of [
    { ...completed, id: "v1_foreign" }, { ...completed, steps: [] },
    { ...completed, steps: [{ type: "model_output", content: [{ type: "video", mime_type: "video/mp4", data: oversized }] }] },
  ]) {
    const { adapter } = createOmniVideoTransport(cfg(async () => Response.json(reply)));
    await assert.rejects(() => adapter.getStatus("v1_test"), { kind: "invalid_response" });
  }
});

test("the composed worker records submission intent before making the provider call", async () => {
  let calls = 0;
  const run = composeStagedOmniVideo(cfg(async () => { calls++; }), {
    submission: {
      transition: async () => { throw new Error("lease write refused"); },
    },
    reconciliation: {},
    materializer: {
      storageClient: { storage: {} },
      calculateFinalCredits() { return 1; },
    },
  });
  const job = {
    id: assetId, userId: ownerId, featureKey: submission.payload.featureKey, idempotencyKey: submission.idempotencyKey,
    status: "reserved", inputPayload: { version: 1, ...submission.payload },
    providerId: OMNI_PROVIDER, modelId: OMNI_MODEL, providerTaskId: null,
    leaseToken: "test-lease", leaseExpiresAt: new Date(Date.now() + 60_000).toISOString(),
  };
  assert.equal((await run(job)).reason, "submission_intent_not_persisted");
  assert.equal(calls, 0);
});

test("a completed staged job writes private create-only MP4 to the claimed owner before settlement", async () => {
  const events = [];
  const run = composeStagedOmniVideo(cfg(async (url, init) => {
    assert.equal(url, endpoint + "/v1_test");
    assert.equal(init.method, "GET");
    events.push("read");
    return Response.json(completed);
  }), {
    submission: {},
    reconciliation: {
      async renewLease({ jobId }) {
        events.push("lease");
        return { jobId, status: "processing", leaseExpiresAt: new Date(Date.now() + 60_000).toISOString() };
      },
      async finalize(input) {
        assert.equal(input.nextStatus, "succeeded");
        assert.match(input.outputObjectKey, new RegExp("^" + ownerId + "/"));
        assert.equal(input.finalCredits, 1);
        events.push("settle");
      },
    },
    materializer: {
      storageClient: { storage: {
        from(bucket) {
          assert.equal(bucket, "ai-generation-outputs");
          return { async upload(path, blob, { contentType, upsert }) {
            assert.equal(upsert, false);
            assert.equal(contentType, "video/mp4");
            assert.match(path, new RegExp("^" + ownerId + "/"));
            assert.deepEqual(Buffer.from(await blob.arrayBuffer()), mp4);
            events.push("upload");
            return { data: { path }, error: null };
          } };
        },
      } },
      async calculateFinalCredits() { return 1; },
    },
  });
  const result = await run({
    id: assetId, userId: ownerId, featureKey: submission.payload.featureKey, idempotencyKey: submission.idempotencyKey,
    status: "processing", inputPayload: { version: 1, ...submission.payload }, providerId: OMNI_PROVIDER,
    modelId: OMNI_MODEL, providerTaskId: "v1_test", leaseToken: "test-lease",
  });
  assert.equal(result.status, "succeeded");
  assert.deepEqual(events.filter(event => event !== "lease"), ["read", "read", "upload", "settle"]);
  assert.equal(events[events.indexOf("upload") - 1], "lease");
});
