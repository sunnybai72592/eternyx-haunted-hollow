"""Real Chromium on the built Cloud route; synthetic intercepted API only.

Never use production/staging credentials, send any remote request, or call a
Docker mutation. Auth events emulate two browser sessions, not live Auth proof.
"""
import base64
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from playwright.sync_api import expect, sync_playwright

BASE = "http://127.0.0.1:4173"
FAKE = "offline-cloud.invalid"
KEY = "sb-offline-cloud-auth-token"
A = "11111111-1111-4111-8111-111111111111"
B = "22222222-2222-4222-8222-222222222222"
WORKSPACE = {A: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
             B: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb"}
LABEL = {A: "Cloud browser private A", B: "Cloud browser private B"}
REPORT = Path("test-results/cloud-phase7-browser.json")

def now():
    return datetime.now(timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")

def encode(value):
    return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")

def session(owner):
    user = {"id": owner, "aud": "authenticated", "role": "authenticated",
            "email": ("a" if owner == A else "b") + "@example.invalid",
            "app_metadata": {"provider": "email"}, "user_metadata": {},
            "created_at": now(), "is_anonymous": False}
    expires = int(time.time()) + 3600
    jwt = ".".join((encode({"alg": "HS256", "typ": "JWT"}),
                    encode({"sub": owner, "aud": "authenticated",
                            "role": "authenticated", "exp": expires}), "fixture"))
    return {"user": user, "access_token": jwt, "refresh_token": "fixture-only",
            "expires_at": expires, "expires_in": 3600, "token_type": "bearer"}

class Fixture:
    def __init__(self):
        self.sessions = {owner: session(owner) for owner in (A, B)}
        self.calls = []
        self.mutations = []
        self.failure = False
        self.foreign = False
        self.blocked = 0

    def respond(self, route, body, status=200):
        route.fulfill(status=status, json=body, headers={
            "access-control-allow-origin": BASE,
            "access-control-allow-headers": "*",
            "access-control-allow-methods": "GET, POST, OPTIONS",
            "cache-control": "no-store"})

    def handle(self, route):
        req = route.request
        u = urlsplit(req.url)
        if u.scheme == "http" and u.hostname == "127.0.0.1" and u.port == 4173:
            route.continue_()
            return
        if u.scheme != "https" or u.hostname != FAKE:
            self.blocked += 1
            route.abort()
            return
        if req.method == "OPTIONS":
            self.respond(route, {})
            return
        owner = next((o for o, s in self.sessions.items()
                      if req.headers.get("authorization") == "Bearer " + s["access_token"]), None)
        if u.path == "/auth/v1/user" and req.method == "GET":
            self.respond(route, self.sessions[owner]["user"] if owner else {"message": "denied"}, 200 if owner else 401)
        elif u.path == "/rest/v1/profiles" and req.method == "GET" and owner:
            self.respond(route, {"id": owner, "user_id": owner, "role": "user", "username": "fixture", "full_name": "Browser fixture"})
        elif u.path == "/rest/v1/rpc/is_admin" and req.method == "POST":
            self.respond(route, False)
        elif u.path in ("/functions/v1/docker-enrollment", "/functions/v1/docker-control"):
            if req.method != "POST" or req.post_data_json != {"action": "list"}:
                self.mutations.append("docker-non-list")
                self.respond(route, {"message": "blocked"}, 403)
                return
            self.calls.append((owner, u.path))
            if not owner:
                self.respond(route, {"message": "denied"}, 401)
                return
            if self.failure:
                self.respond(route, {"message": "synthetic outage"}, 503)
                return
            if u.path.endswith("docker-enrollment"):
                self.respond(route, {"workspaces": [{"id": WORKSPACE[owner], "name": LABEL[owner]}],
                    "agents": [], "reports": [], "remoteConnectivityEnabled": False})
            else:
                self.respond(route, {"source": "authenticated_server", "observedAt": now(),
                    "remoteExecutionEnabled": False, "releaseExecutionAuthorized": False,
                    "releaseIndependentApprovalVerified": False,
                    "releaseReviewerIdentityIndependentlyVerified": False,
                    "policy": {"enabled": False, "daily_limit": 5, "incident_hold": False},
                    "dispatchOverview": {"total": 0, "requiresReconciliation": 0, "receiptPending": 0},
                    "requests": [], "incidents": [], "agents": [],
                    "releaseReviews": [], "releaseReviewerAssignments": [],
                    "releaseReviewEvents": [{"id": 1, "owner_id": B if owner == A else A}]
                    if self.foreign else []})
        else:
            # App-shell ancillary traffic is never allowed to reach a backend.
            self.respond(route, {"message": "synthetic route blocked"}, 403)

def switch(page, value):
    # Auth SDK receives the same storage + BroadcastChannel shape as another
    # tab's sign-in/sign-out. No reload or test-only production app hook.
    page.evaluate("""([key, session]) => {
      if (session) localStorage.setItem(key, JSON.stringify(session));
      else localStorage.removeItem(key);
      const channel = new BroadcastChannel(key);
      channel.postMessage({event:session?'SIGNED_IN':'SIGNED_OUT',session});
      setTimeout(()=>channel.close(),1000);
    }""", [KEY, value])

def exercise(browser, label, viewport, checks):
    ctx = browser.new_context(viewport=viewport, reduced_motion="reduce", service_workers="block")
    f = Fixture()
    ctx.route("**/*", f.handle)
    # Never allow real WebSocket connections, including app-shell Realtime.
    ctx.route_web_socket("**/*", lambda ws: ws.close())
    page = ctx.new_page()
    page.set_default_timeout(20000)
    def passed(name):
        checks.append({"viewport": label, "check": name, "result": "passed"})
        print("PASS", label, name, flush=True)
    try:
        page.goto(BASE + "/integrations", wait_until="domcontentloaded")
        panel = page.get_by_role("region", name="Hosted account control center")
        expect(panel.get_by_text("Sign in to load your protected infrastructure records")).to_be_visible()
        assert not f.calls
        passed("anonymous_no_owner_requests")
        switch(page, f.sessions[A])
        expect(panel.get_by_text(LABEL[A], exact=True)).to_be_visible()
        expect(panel.get_by_role("heading", name="Release governance")).to_be_visible()
        expect(panel.get_by_label("Auto-refresh (visible tab)")).not_to_be_checked()
        assert len([x for x in f.calls if x[0] == A]) >= 2
        passed("owner_a_loaded_refresh_off")
        switch(page, f.sessions[B])
        expect(panel.get_by_text(LABEL[B], exact=True)).to_be_visible()
        expect(panel.get_by_text(LABEL[A], exact=True)).to_have_count(0)
        assert page.url == BASE + "/integrations"
        passed("same_document_owner_switch")
        refresh = panel.get_by_role("button", name="Refresh my hosted cloud control records")
        f.failure = True
        refresh.click()
        expect(panel.get_by_role("alert")).to_be_visible()
        expect(panel.get_by_text(LABEL[B], exact=True)).to_have_count(0)
        passed("outage_clears_records")
        f.failure = False
        refresh.click()
        expect(panel.get_by_text(LABEL[B], exact=True)).to_be_visible()
        passed("manual_recovery")
        f.foreign = True
        refresh.click()
        expect(panel.get_by_role("alert")).to_be_visible()
        expect(panel.get_by_text(LABEL[B], exact=True)).to_have_count(0)
        passed("foreign_audit_response_refused")
        f.foreign = False
        refresh.click()
        expect(panel.get_by_text(LABEL[B], exact=True)).to_be_visible()
        page.evaluate("window.dispatchEvent(new Event('offline'))")
        expect(panel.get_by_text(LABEL[B], exact=True)).to_have_count(0)
        page.evaluate("window.dispatchEvent(new Event('online'))")
        expect(panel.get_by_text(LABEL[B], exact=True)).to_be_visible()
        passed("offline_quarantine_online_recovery")
        assert panel.evaluate("(e)=>e.scrollWidth <= e.clientWidth + 2")
        passed("panel_no_horizontal_overflow")
        page.clock.install()
        page.clock.fast_forward(121000)
        expect(panel.get_by_text(LABEL[B], exact=True)).to_have_count(0)
        passed("foreground_expiry")
        switch(page, None)
        expect(panel.get_by_text("Sign in to load your protected infrastructure records")).to_be_visible()
        assert not f.mutations and all(owner in (A, B) for owner, _ in f.calls)
        passed("logout_no_docker_mutations")
    finally:
        ctx.close()

def main():
    checks = []
    ok = False
    try:
        with sync_playwright() as p:
            browser = p.chromium.launch(channel="chrome", headless=True)
            try:
                exercise(browser, "desktop", {"width": 1440, "height": 900}, checks)
                exercise(browser, "mobile", {"width": 390, "height": 844}, checks)
            finally:
                browser.close()
        ok = len(checks) == 20
    finally:
        REPORT.parent.mkdir(exist_ok=True)
        REPORT.write_text(json.dumps({"schema": "eternyx-cloud-phase7-browser-v1",
            "passed": ok, "checks": checks, "synthetic_api": True,
            "hosted_staging_tested": False, "production_modified": False,
            "docker_execution_authorized": False}, indent=2))
    if not ok:
        raise SystemExit(1)

if __name__ == "__main__":
    try:
        main()
    except Exception:
        # No exception payload, credential, trace or browser content in CI.
        print("Cloud browser acceptance failed; see last fixed check label.", flush=True)
        raise SystemExit(1)
