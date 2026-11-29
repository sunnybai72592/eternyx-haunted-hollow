"""Real Chrome against isolated component fixture, no Supabase or external API."""
from playwright.sync_api import sync_playwright,expect
from urllib.parse import urlsplit

BASE="http://127.0.0.1:4187"
SUBMIT="Submit final assessment"
GRANT="ctf-range-access:issue"
GRADE="ctf-range-assessment:submit"
READ="ctf-range-assessment:read"

def run(browser,viewport):
    context=browser.new_context(viewport=viewport,reduced_motion="reduce")
    outside=[]
    def route(req):
        url=urlsplit(req.request.url)
        if url.hostname=="127.0.0.1" and url.port==4187:
            req.continue_()
        else:
            outside.append(url.hostname)
            req.abort()
    context.route("**/*",route)
    page=context.new_page()
    page.set_default_timeout(10000)
    def reset(mode="normal"):
        page.goto(BASE,wait_until="domcontentloaded")
        expect(page.get_by_text("Hosted grading remains unavailable",exact=False)).to_be_visible()
        expect(page.get_by_role("radio")).to_have_count(0)
        expect(page.get_by_role("button",name=SUBMIT)).to_have_count(0)
        expect(page.get_by_label("Fixture operations")).to_have_text("")
        page.get_by_role("button",name="Open isolated fixture").click()
        page.get_by_label("Fixture response").select_option(mode)
    def fill():
        expect(page.get_by_role("button",name=SUBMIT)).to_be_disabled()
        groups=page.locator("fieldset")
        expect(groups).to_have_count(6)
        for i in range(6):
            groups.nth(i).get_by_role("radio").first.check()
        expect(page.get_by_text("6 of 6 answered",exact=True)).to_be_visible()
        expect(page.get_by_role("button",name=SUBMIT)).to_be_enabled()
    try:
        reset()
        fill()
        page.get_by_role("button",name=SUBMIT).click()
        expect(page.get_by_text("5 / 6",exact=True)).to_be_visible()
        expect(page.get_by_label("Fixture operations")).to_have_text(GRANT+"|"+GRADE)
        expect(page.get_by_role("radio")).to_have_count(0)
        page.get_by_role("button",name="Switch fixture account").click()
        expect(page.get_by_text("5 / 6",exact=True)).to_have_count(0)
        expect(page.get_by_text("0 of 6 answered",exact=True)).to_be_visible()
        reset("lost-reply")
        fill()
        page.get_by_role("button",name=SUBMIT).click()
        expect(page.get_by_text("Submission could not be confirmed",exact=False)).to_be_visible()
        expect(page.get_by_role("button",name=SUBMIT)).to_be_disabled()
        page.get_by_role("button",name="Check saved result").click()
        expect(page.get_by_text("5 / 6",exact=True)).to_be_visible()
        expect(page.get_by_label("Fixture operations")).to_have_text(GRANT+"|"+GRADE+"|"+READ)
        reset("foreign-result")
        page.get_by_role("button",name="Check saved result").click()
        expect(page.get_by_text("No verified result could be retrieved",exact=False)).to_be_visible()
        expect(page.get_by_text("6 / 6",exact=True)).to_have_count(0)
        reset("slow-grant")
        fill()
        page.get_by_role("button",name=SUBMIT).click()
        expect(page.get_by_label("Fixture operations")).to_have_text(GRANT)
        page.get_by_role("button",name="Switch fixture account").click()
        page.wait_for_timeout(1500)
        expect(page.get_by_label("Fixture operations")).to_have_text(GRANT)
        expect(page.get_by_text("0 of 6 answered",exact=True)).to_be_visible()
        reset()
        fill()
        page.get_by_role("button",name="Expire fixture session").click()
        expect(page.get_by_role("button",name=SUBMIT)).to_have_count(0)
        expect(page.get_by_role("button",name="Check saved result")).to_be_visible()
        assert page.evaluate("document.documentElement.scrollWidth <= window.innerWidth+1")
        assert not outside,"Unexpected nonlocal request"
        print("PASS: locked state, submission, owner switch, lost reply, foreign grade, stale grant, expiry and layout",flush=True)
    finally:
        context.close()

with sync_playwright() as p:
    browser=p.chromium.launch(channel="chrome")
    try:
        for viewport in ({"width":1440,"height":900},{"width":390,"height":844}):
            run(browser,viewport)
    finally:
        browser.close()
print("PASS: desktop/mobile synthetic component browser acceptance; hosted runtime not tested")
