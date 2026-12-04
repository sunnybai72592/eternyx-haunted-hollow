import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const page = readFileSync("src/pages/AIVideoStudio.tsx", "utf8");
const app = readFileSync("src/App.tsx", "utf8");
const arsenal = readFileSync("src/pages/AIArsenal.tsx", "utf8");

assert.match(page, /getAIJobStatus/);
assert.match(page, /requestAIJobCancellation/);
assert.match(page, /isTerminalAIJobStatus/);
assert.match(page, /provider_reconciliation_required/);
assert.match(page, /Generation is intentionally unavailable/);
assert.match(page, /does not submit prompts or make paid provider calls/);
assert.match(app, /path="\/ai-arsenal\/video"/);
assert.match(arsenal, /\/ai-arsenal\/video/);
console.log("AI Video Studio job console checks passed.");

assert.match(page, /setTimeout\(refreshStatus, 15_000\)/);
assert.match(page, /clearTimeout\(timeoutId\)/);
assert.match(page, /isTerminalAIJobStatus\(job.status\)/);

/* Hosted code may exist for future review, but no provider action is admitted yet. */
const hosted = readFileSync("supabase/functions/video-generate/index.ts", "utf8");
assert.doesNotMatch(page, /<HostedVideoGenerator\b/);
assert.match(hosted, /const HOSTED_VIDEO_ADMISSION_READY = false;/);
const admission = hosted.indexOf("if (!HOSTED_VIDEO_ADMISSION_READY) return json(");
const create = hosted.indexOf("await generateVideo(");
const status = hosted.indexOf("await getVideo(");
const download = hosted.indexOf("await downloadVideo(");
assert.ok(admission >= 0 && [create, status, download].every(index => index > admission));
assert.match(hosted, /if \(!HOSTED_VIDEO_ADMISSION_READY\) return json\(\{ error: "[^"]+" \}, 503\);/);
