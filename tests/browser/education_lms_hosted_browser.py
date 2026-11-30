"""One existing synthetic LMS course; supervised temporary enrollment, read-only browser."""
import json
import os
import re
from pathlib import Path
from urllib.request import Request, build_opener, HTTPRedirectHandler
from playwright.sync_api import sync_playwright, expect
import education_hosted_readonly as guard

HOST = "mhodwvypfbxafamkrgsk.supabase.co"
URL = "https://" + HOST
TITLE = "ETERNYX synthetic LMS acceptance / 46503361138"
ORIGIN = guard.ORIGIN
EVIDENCE = Path("test-results/education-lms-hosted-browser.json")
READ = {"education_lms_entitlement", "education_lms_catalog", "education_lms_open",
        "education_lms_owned", "education_lms_learner_analytics", "education_lms_instructor_analytics",
        "education_lms_review_queue", "education_lms_admin_published", "education_lms_admin_enrollment"}
guard.READ_RPCS = guard.READ_RPCS | READ
ACCOUNTS = [("rls-education-a@example.com", "ETERNYX_RLS_TEST_A"),
            ("rls-education-b@example.com", "ETERNYX_RLS_TEST_B"),
            ("rls-education-instructor@example.com", "ETERNYX_RLS_INSTRUCTOR"),
            ("rls-education-operator@example.com", "ETERNYX_EDU_FIXTURE_OPERATOR")]
UUID = re.compile(r"^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$")

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

def request(path, token=None, payload=None):
    # Exact origin, no redirect, no raw network errors or responses in logs.
    assert path in ("/auth/v1/token?grant_type=password", "/auth/v1/user", "/auth/v1/logout?scope=local") or path.startswith("/rest/v1/rpc/")
    headers = {"apikey": os.environ["ETERNYX_RLS_STAGING_PUBLISHABLE_KEY"], "Content-Type": "application/json"}
    if token:
        headers["Authorization"] = "Bearer " + token
    req = Request(URL + path, data=None if payload is None else json.dumps(payload).encode(), headers=headers)
    with build_opener(NoRedirect()).open(req, timeout=20) as res:
        body = res.read(1000000)
        return json.loads(body) if body else None

def rpc(token, name, payload=None):
    assert name in READ | {"education_instructor_access", "is_admin", "education_lms_enroll"}
    return request("/rest/v1/rpc/" + name, token, payload or {})

def identity(index):
    expected, prefix = ACCOUNTS[index]
    email, password = os.environ[prefix+"_EMAIL"], os.environ[prefix+"_PASSWORD"]
    assert email == expected and len(password) >= 12
    return email, password

def login_api(index):
    email, password = identity(index)
    data = request("/auth/v1/token?grant_type=password", payload={"email": email, "password": password})
    token = data["access_token"]
    user = request("/auth/v1/user", token)
    assert UUID.fullmatch(user["id"]) and user["id"] == data["user"]["id"] and user["email"] == email
    return token, user["id"]

def context(browser, viewport, index, violations):
    ctx = browser.new_context(viewport=viewport, reduced_motion="reduce", service_workers="block")
    ctx.route("**/*", lambda route: guard.guard_request(route, HOST, violations))
    page = ctx.new_page()
    page.set_default_timeout(20000)
    try:
        guard.login(page, *identity(index))
        return ctx, page
    except Exception:
        ctx.close()
        raise

def navigate(page, path, heading):
    page.goto(ORIGIN + path, wait_until="domcontentloaded")
    expect(page.get_by_role("heading", name=heading, exact=True)).to_be_visible(timeout=20000)

def layout(page):
    assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 2")

def learner(browser, viewport, index, active, violations):
    ctx, page = context(browser, viewport, index, violations)
    try:
        navigate(page, "/education/courses", "Course Studio & Classroom")
        if active:
            expect(page.get_by_text("1 / 2 lessons completed", exact=True)).to_be_visible()
            page.get_by_role("button", name="Open course", exact=True).click()
            expect(page.get_by_text("1 of 2 lessons complete · 50%", exact=True)).to_be_visible()
            expect(page.get_by_role("button", name="Completed", exact=True)).to_be_disabled()
            page.get_by_role("button", name="Continue next incomplete", exact=True).click()
            expect(page.get_by_role("heading", name="Second lesson revised", exact=True)).to_be_visible()
            expect(page.get_by_text("Review the revised synthetic material.", exact=True)).to_be_visible()
            layout(page)
        else:
            expect(page.get_by_text("No active course enrollments.", exact=True)).to_be_visible()
            assert page.get_by_text(TITLE, exact=True).count() == 0
        navigate(page, "/education/courses/analytics", "Learning analytics")
        expect(page.get_by_text("30-day completion history", exact=True)).to_be_visible()
        expect(page.get_by_text("1 / 2", exact=False) if active else page.get_by_text("No enrolled lessons", exact=False)).to_be_visible()
        layout(page)
        navigate(page, "/admin/education/courses", "Course administration")
        expect(page.get_by_text("Administrator access is required.", exact=True)).to_be_visible()
        assert page.get_by_text(TITLE, exact=True).count() == 0
    finally:
        ctx.close()

def instructor(browser, viewport, violations):
    ctx, page = context(browser, viewport, 2, violations)
    try:
        navigate(page, "/education/courses", "Course Studio & Classroom")
        page.get_by_role("button", name="Instructor studio", exact=True).click()
        expect(page.get_by_text(TITLE, exact=True)).to_be_visible()
        layout(page)
        navigate(page, "/education/courses/analytics", "Learning analytics")
        page.get_by_label("Published course").select_option(label=TITLE)
        expect(page.get_by_text("Not enough active learners for progress reporting.", exact=True)).to_be_visible()
        layout(page)
    finally:
        ctx.close()

def operator(browser, viewport, learner_id, active, violations):
    ctx, page = context(browser, viewport, 3, violations)
    try:
        navigate(page, "/admin/education/courses", "Course administration")
        expect(page.get_by_text(TITLE, exact=True)).to_be_visible()
        page.get_by_role("button", name="Manage enrollment", exact=True).click()
        page.get_by_label("Learner Auth UUID").fill(learner_id)
        page.get_by_role("button", name="Check enrollment", exact=True).click()
        expect(page.get_by_text("Access: " + ("active" if active else "revoked") + " · 1 / 2 lessons completed", exact=True)).to_be_visible()
        layout(page)
    finally:
        ctx.close()

def run():
    checks, violations, sessions = {}, [], []
    phase, cleanup_needed, cleanup_verified = "preflight", False, False
    course, aid, op = None, None, None
    EVIDENCE.unlink(missing_ok=True)
    def persist():
        EVIDENCE.parent.mkdir(parents=True, exist_ok=True)
        EVIDENCE.write_text(json.dumps({"schema":1,"suite":"education-lms-hosted-browser",
          "source_sha":os.environ.get("GITHUB_SHA"),"run_id":os.environ.get("GITHUB_RUN_ID"),
          "checks":checks,"violations":sorted(set(violations)),"phase":phase,
          "cleanup_needed":cleanup_needed,"final_revocation_verified":cleanup_verified,
          "production_release_approved":False}, indent=2))
    def passed(name):
        checks[name] = True
        print("PASS "+name, flush=True)
        persist()
    def enrollment(active):
        return rpc(op,"education_lms_enroll",{"p_course":course,"p_student":aid,"p_active":active})
    def receipt(active):
        r=rpc(op,"education_lms_admin_enrollment",{"p_course":course,"p_student":aid})
        assert r["course_id"]==course and r["student_id"]==aid and r["state"]==("active" if active else "revoked") and r["completed_count"]==1
    try:
        assert os.environ["GITHUB_REF"]=="refs/heads/main" and os.environ["GITHUB_REPOSITORY"]=="sunnybai72592/eternyx-haunted-hollow"
        assert os.environ["GITHUB_RUN_ATTEMPT"]=="1" and os.environ["ETERNYX_RLS_STAGING_REF"]=="mhodwvypfbxafamkrgsk"
        assert os.environ["ETERNYX_RLS_STAGING_URL"]==URL and os.environ["ETERNYX_RLS_PRODUCTION_REF"]!="mhodwvypfbxafamkrgsk"
        assert os.environ["ETERNYX_LMS_BROWSER_APPROVAL"]=="I_APPROVE_TEMPORARY_EXISTING_LMS_ENROLLMENT"
        assert not os.environ.get("ETERNYX_EDU_STAGING_SERVICE_ROLE_KEY") and not os.environ.get("ETERNYX_EDU_STAGING_DB_PASSWORD")
        for index in range(4):
            sessions.append(login_api(index))
        (at,aid),(bt,bid),(it,iid),(op,oid)=sessions
        assert len({aid,bid,iid,oid})==4
        for index,(token,_) in enumerate(sessions):
            assert rpc(token,"is_admin")== (index==3)
            assert rpc(token,"education_instructor_access")["approved"]==(index==2)
        owned=rpc(it,"education_lms_owned")
        assert len(owned)==1 and owned[0]["title"]==TITLE and owned[0]["state"]=="published" and owned[0]["lesson_count"]==2
        course=owned[0]["id"]; assert UUID.fullmatch(course)
        receipt(False)
        assert rpc(at,"education_lms_entitlement")=="allowed" and rpc(bt,"education_lms_entitlement")=="allowed"
        assert rpc(at,"education_lms_catalog")==[] and rpc(bt,"education_lms_catalog")==[]
        passed("exact_existing_revoked_fixture")
        with sync_playwright() as p:
            browser=p.chromium.launch(headless=True)
            try:
                phase="temporary_enrollment"
                cleanup_needed=True; persist()
                assert enrollment(True) is True
                receipt(True)
                assert rpc(at,"education_lms_open",{"p_course":course})["completed"]==[1]
                passed("temporary_enrollment_preserved_progress")
                for label,viewport in (("desktop",{"width":1440,"height":900}),("mobile",{"width":390,"height":844})):
                    for role,action in (("student_a",lambda:learner(browser,viewport,0,True,violations)),("student_b",lambda:learner(browser,viewport,1,False,violations)),("instructor",lambda:instructor(browser,viewport,violations)),("operator",lambda:operator(browser,viewport,aid,True,violations))):
                        phase=label+"_"+role; action(); assert not violations; passed(phase)
                phase="restore_revocation"
                assert enrollment(False) is True; receipt(False); cleanup_verified=True
                passed("restored_revocation")
                for label,viewport in (("desktop",{"width":1440,"height":900}),("mobile",{"width":390,"height":844})):
                    phase=label+"_revoked_a"; learner(browser,viewport,0,False,violations); assert not violations; passed(phase)
                phase="complete"
            finally:
                browser.close()
    except Exception:
        print("BLOCKED "+phase, flush=True)
        raise RuntimeError("LMS browser acceptance blocked") from None
    finally:
        try:
            if cleanup_needed and not cleanup_verified:
                # Approved compensating action only on the exact preflight enrollment.
                try:
                    enrollment(False); receipt(False); cleanup_verified=True
                except Exception:
                    print("BLOCKED final_revocation_unverified", flush=True)
            for token,_ in sessions:
                try: request("/auth/v1/logout?scope=local", token, {})
                except Exception: pass
        finally:
            persist()
    assert cleanup_verified and not violations and phase=="complete" and len(checks)==13

if __name__=="__main__":
    run()
