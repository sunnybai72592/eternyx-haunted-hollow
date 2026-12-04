// Configure exact browser origins separately for each deployed environment.
export function withBrowserOrigins(handler, configured = Deno.env.get("BROWSER_ALLOWED_ORIGINS") ?? "") {
  const allowed = new Set(configured.split(",").map(value => value.trim()).filter(value => {
    try {
      const url = new URL(value);
      return url.origin === value && (url.protocol === "https:" ||
        (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)));
    } catch { return false; }
  }));
  return async (request, ...args) => {
    const origin = request.headers.get("Origin");
    if (origin !== null && !allowed.has(origin)) {
      return new Response("Origin denied", { status: 403, headers: { Vary: "Origin" } });
    }
    const response = await handler(request, ...args);
    const headers = new Headers(response.headers);
    headers.delete("Access-Control-Allow-Origin");
    if (origin !== null) headers.set("Access-Control-Allow-Origin", origin);
    headers.append("Vary", "Origin");
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  };
}
