# Architecture rules

- Keep authentication scene colors scoped to the auth-page root via CSS variables, with presentation state separate from authentication handlers, so other routes and account behavior remain unchanged.
- Generate lamp switch audio locally with Web Audio only after interaction, and keep mute and audio failures independent of lamp operation, so sound needs no external service or autoplay permission.- Hosted AI video runs through the `video-generate` edge function (Lovable AI Gateway SDK, signed-in users only); the browser polls status and downloads the result, so no prompt or key reaches the client.
- A daily database job deletes cron/http log rows older than 2 days, because the every-minute job's history filled the free-plan database.
- Eternyx V33 owned video model runs fully in the browser on the CPU (src/lib/ai/eternyxV33.ts), because it must cost no server or AI credits.
- World pages list their tools through src/components/tools/ToolGroupNav.tsx (numbered groups + jump links), so every world shares one uncluttered layout.
