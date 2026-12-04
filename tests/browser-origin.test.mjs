import assert from "node:assert/strict";
import test from "node:test";
import { withBrowserOrigins } from "../supabase/functions/_shared/browser-origin.mjs";

test("browser origins are checked before invoking the handler, including preflight", async () => {
  let calls = 0;
  const handle = withBrowserOrigins(() => {
    calls++;
    return new Response("ok", { headers: { Vary: "Accept", "Access-Control-Allow-Headers": "authorization" } });
  }, "https://studio.example, http://localhost:8080, *, null");
  for (const origin of ["https://studio.example.evil.test", "null", "*"]) {
    const response = await handle(new Request("https://edge.example", {method:"OPTIONS", headers:{Origin:origin}}));
    assert.equal(response.status, 403);
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
  }
  assert.equal(calls, 0);
  for (const origin of ["https://studio.example", "http://localhost:8080", undefined]) {
    const response = await handle(new Request("https://edge.example", {headers:origin ? {Origin:origin} : {}}));
    assert.equal(await response.text(), "ok");
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin ?? null);
    assert.equal(response.headers.get("Vary"), "Accept, Origin");
    assert.equal(response.headers.get("Access-Control-Allow-Headers"), "authorization");
  }
});
