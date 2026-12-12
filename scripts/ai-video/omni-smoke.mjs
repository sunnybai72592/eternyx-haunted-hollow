/** Operator-run smoke only. No uploads, account/credit writes or deployment. */
import { writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import {
  createOmniVideoTransport,
  OMNI_PROVIDER,
} from "../../supabase/functions/_shared/ai-google-omni-video.ts";

const argv = process.argv.slice(2);
const permitSingleCreate = argv.length === 1 && argv[0] === "--approve-one-paid-render";
const inspect = argv.length === 2 && argv[0] === "--resume" && /^[A-Za-z0-9_-]{1,255}$/.test(argv[1]);
if (!permitSingleCreate && !inspect) {
  console.error("Use --approve-one-paid-render for exactly one synthetic 5s 720p render, or --resume <interaction-id> to poll without creating another.");
  process.exitCode = 2;
} else {
  try {
    const { adapter, downloadProviderOutput } = createOmniVideoTransport({
      stagingApproved: true,
      apiKey: process.env.ETERNYX_OMNI_STAGING_API_KEY,
      maxOutputBytes: 12 * 1024 * 1024,
    });
    let taskId = inspect ? argv[1] : null;
    if (permitSingleCreate) {
      const result = await adapter.submit({
        idempotencyKey: "omni-smoke-" + randomUUID(),
        payload: {
          featureKey: "ai.video.text_to_video",
          prompt: 'Vertical live-action close-up of a fictional adult astronaut in a lunar station. She turns her head toward the camera and says exactly: “Can you hear me?” Natural lip movements, quiet room tone, one slow camera push-in, no cuts, no subtitles.',
          durationSeconds: 5,
          aspectRatio: "9:16",
        },
      });
      if (result.outcome !== "accepted") {
        throw new Error("Google did not confirm the submission. Check provider usage before rerunning; the first request may have reached Google.");
      }
      taskId = result.providerTaskId;
    }
    console.log("Interaction:", taskId);
    const outputPath = "omni-staging-" + taskId + ".mp4";
    // A stopped/expired poll never creates a replacement.
    for (let n = 0; n < 36; n++) {
      const status = await adapter.getStatus(taskId);
      if (status.state === "failed" || status.state === "cancelled") {
        throw new Error("Google stopped the render: " + status.state);
      }
      if (status.state === "succeeded") {
        const { bytes } = await downloadProviderOutput({
          providerId: OMNI_PROVIDER, providerTaskId: taskId, outputReference: status.outputReference,
        });
        await writeFile(outputPath, bytes, { flag: "wx", mode: 0o600 });
        console.log("Saved private local MP4:", outputPath);
        break;
      }
      if (n === 35) throw new Error("Still processing. Use --resume with the interaction ID above; do not submit again.");
      await pause(5000);
    }
  } catch (error) {
    // Fixed transport errors only; do not expose upstream messages or a key.
    console.error(error.code === "EEXIST" ? "This output already exists; nothing was overwritten." :
      error.kind ? "Gemini smoke stopped: " + error.kind + ". If an interaction ID was printed, resume it instead of submitting again." :
      error.code ? "Could not write the output MP4." : error.message);
    process.exitCode = 1;
  }
}
