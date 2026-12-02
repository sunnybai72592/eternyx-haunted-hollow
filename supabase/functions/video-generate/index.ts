import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";
import { createClient } from "npm:@supabase/supabase-js@2";
import { z } from "npm:zod@3";
import { downloadVideo, generateVideo, getVideo, GatewayError } from "npm:@lovable.dev/ai-gateway@0.1.19";
import type {} from "../_shared/ai-gateway/models.d.ts";

const Body = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("create"),
    prompt: z.string().trim().min(3).max(2000),
    duration: z.enum(["4", "6", "8"]).default("6"),
    aspect: z.enum(["16:9", "9:16"]).default("16:9"),
    image: z.object({ data: z.string().max(8_000_000), mime_type: z.enum(["image/png", "image/jpeg", "image/webp"]) }).optional(),
  }),
  z.object({ action: z.literal("status"), id: z.string().min(1).max(200) }),
  z.object({ action: z.literal("download"), id: z.string().min(1).max(200) }),
]);

const json = (b: unknown, status = 200) =>
  new Response(JSON.stringify(b), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

// Hard admission lock: no environment flag may bypass the pending owner/billing review.
const HOSTED_VIDEO_ADMISSION_READY = false;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  const auth = req.headers.get("Authorization") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: auth } } });
  const { data: u } = await sb.auth.getUser(auth.replace("Bearer ", ""));
  if (!u?.user) return json({ error: "Please sign in to generate videos." }, 401);

  if (!HOSTED_VIDEO_ADMISSION_READY) return json({ error: "Hosted video generation is pending owner and billing admission review." }, 503);

  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return json({ error: parsed.error.flatten().fieldErrors }, 400);
  const b = parsed.data;
  try {
    if (b.action === "create") {
      const input = b.image
        ? [{ type: "image" as const, data: b.image.data, mime_type: b.image.mime_type }, { type: "text" as const, text: b.prompt }]
        : b.prompt;
      const job = await generateVideo({
        model: "google/gemini-omni-1.1-flash",
        input,
        response_format: { type: "video", duration: `${Number(b.duration)}s`, resolution: "720p", aspect_ratio: b.aspect },
      });
      return json({ id: job.id, status: job.status, progress: job.progress });
    }
    if (b.action === "status") return json(await getVideo(b.id));
    const bin = await downloadVideo(b.id);
    const res = bin.toResponse();
    const h = new Headers(res.headers);
    Object.entries(corsHeaders).forEach(([k, v]) => h.set(k, v));
    return new Response(res.body, { status: res.status, headers: h });
  } catch (e) {
    if (e instanceof GatewayError) {
      const status = e.httpStatus === 402 ? 402 : e.httpStatus === 429 ? 429 : 502;
      const msg = status === 402 ? "AI credits are used up. Add credits to keep generating."
        : status === 429 ? "A video is already being made. Wait for it to finish, then try again."
        : "The video service couldn't complete this request.";
      return json({ error: msg, code: e.code }, status);
    }
    return json({ error: "Unexpected error" }, 500);
  }
});
