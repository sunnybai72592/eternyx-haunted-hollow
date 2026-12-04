import test from "node:test";
import assert from "node:assert/strict";
import { videoJobReceipts } from "../supabase/functions/_shared/video-job-receipt.mjs";

test("only the issuing owner can resolve a receipt for its original provider job", async () => {
  const key = "12345678".repeat(4);
  const alice = await videoJobReceipts(key, "a");
  const bob = await videoJobReceipts(key, "b");
  const receipt = await alice.issue("video.job1");
  assert.equal(await alice.read(receipt), "video.job1");
  assert.equal(await bob.read(receipt), null);
  assert.equal(await alice.read(receipt.replace("job1", "job2")), null);
  assert.equal(await alice.read("video.job1"), null);
  await assert.rejects(videoJobReceipts("", "a"));
});
