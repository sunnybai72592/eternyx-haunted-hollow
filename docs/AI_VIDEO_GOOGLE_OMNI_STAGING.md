# Gemini Omni 1.2 Flash: staging integration

This source-only integration uses Google's direct Gemini API at
`generativelanguage.googleapis.com/v1beta/interactions`. It does not enable the
legacy hosted-video route, change the local video editor, register a provider in
production, schedule jobs, deploy infrastructure or charge customers.

## Supported by this adapter

- Text-to-video and one image reference from an existing, verified owner-bound
  private Studio asset. The storage resolver is injected by the trusted worker.
  Do not pass browser URLs or a resolver that omits the owner filter.
- 3–15 seconds at 720p, in 9:16 or 16:9, with model-generated native audio. The
  prompt can describe camera movement, shot timing and exact dialogue. Voice
  matching across clips and phoneme-accurate lip sync are not guaranteed or
  measured. Negative-prompt, third-party editing, and extension are out of scope.
- Submit once after recording job intent, poll the exact provider interaction,
  and pass the provider MP4 to the existing lease-fenced private output path.
  Network or acknowledgement failures after submit are uncertain, not grounds
  for a blind retry. Remote cancellation is not enabled by this adapter.

## Before enabling in staging

1. Set up a separately authorized paid Gemini project and keep its API key in
   the worker secret store. Restrict the staging project budget and usage. The
   approved initial test should be a single synthetic 5-second 720p clip before
   uploading any episode reference. Google lists about $0.07 per second for
   720p video output, excluding input and other output charges. Do not call that
   a hard spend cap.
2. Use the existing moderation-before-reservation and owner, entitlement,
   rate-limit, and credit reservation gates. The current enqueue route
   intentionally refuses requests until moderation is configured. Wire the
   staged worker to trusted claims pinned to `google_gemini` /
   `gemini-omni-1.2-flash`; do not accept a provider, model, price or owner override
   from a browser. Make the worker's reviewed photo consent and owner-bound
   input resolver explicit. Background mode stores interactions; Google
   documents 55-day retention for paid interactions. Obtain the applicable
   media-transfer consent before any private reference upload.
3. Prove on staging that the exact model supports background mode for this
   project, records a task ID, produces a playable MP4 with native audio, and
   returns it through an owner-only signed download. Check a second account
   cannot read the job or output. Verify insufficient credits, absent
   moderation and replay refuse or reuse without another Google create.
   Verify the usage record, tested byte limit, retention, and ambiguous-submit
   reconciliation before exposing an enabled Studio control.
4. Evaluate an approved Elara warning test separately: natural motion, camera
   push-in, focus, exact words, lip sync, and voice continuity. Do not spend on a
   full episode until that short take passes review.

Sources: [Omni API](https://ai.google.dev/gemini-api/docs/omni),
[background jobs](https://ai.google.dev/gemini-api/docs/background-execution),
[retention](https://ai.google.dev/gemini-api/docs/interactions#data-storage-retention)
and [pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-omni-1.2-flash).

## Run the first real provider smoke locally (not the hosted Studio)

With a server-side or locally supplied staging key in
`ETERNYX_OMNI_STAGING_API_KEY`, use Node 22.13+:

```sh
node --experimental-strip-types scripts/ai-video/omni-smoke.mjs --approve-one-paid-render
```

The argument explicitly authorizes one paid request with a fixed synthetic
prompt. No media is uploaded, and the MP4 is saved locally. At Google's
published 720p output rate this is about $0.35 for video output alone. If the
command prints an interaction ID and then times out, swap the approval argument
for `--resume <interaction-id>`. Resume never starts a new render. Do not share
the key in chat, source, command output, or screenshots.
