from playwright.sync_api import sync_playwright, expect

ORIGIN = "http://127.0.0.1:4173"
with sync_playwright() as pw:
    browser = pw.chromium.launch(channel="chrome")
    try:
        for width,height in [(390,844),(1440,900)]:
            ctx = browser.new_context(viewport={"width":width,"height":height},reduced_motion="reduce",service_workers="block")
            try:
                ctx.route("**/*",lambda route: route.continue_() if route.request.url.startswith(ORIGIN+"/") else route.abort())
                page=ctx.new_page()
                page.goto(ORIGIN+"/universe")
                expect(page.get_by_role("heading",name="Eternyx Cosmos")).to_be_visible()
                page.get_by_role("button",name="Open local canvas").click(timeout=30000)
                page.get_by_role("button",name="Add node").click()
                page.get_by_label("Node title").fill("First note")
                page.get_by_label("Node content").fill("Local fixture")
                page.get_by_role("button",name="Apply node edit").click()
                page.get_by_role("button",name="Add node").click()
                page.get_by_label("Node title").fill("Second note")
                page.get_by_role("button",name="Apply node edit").click()
                page.get_by_label("Connect to").select_option(label="First note")
                page.get_by_role("button",name="Connect nodes").click()
                page.get_by_role("button",name="Move right").click()
                page.get_by_role("button",name="Zoom in").click()
                expect(page.get_by_text("125%",exact=True)).to_be_visible()
                page.get_by_role("button",name="Save canvas").click()
                expect(page.get_by_text("Saved to this browser.",exact=True)).to_be_visible()
                page.reload()
                page.get_by_role("button",name="Open local canvas").click(timeout=30000)
                expect(page.get_by_text("Saved canvas reopened.",exact=True)).to_be_visible()
                expect(page.get_by_label("Select node").locator("option")).to_have_count(3)
                page.get_by_label("Select node").select_option(label="First note")
                expect(page.get_by_label("Node content")).to_have_value("Local fixture")
                expect(page.get_by_role("button",name="Disconnect",exact=True)).to_have_count(1)
                print(f"Cosmos local canvas acceptance passed {width}x{height}",flush=True)
            finally:
                ctx.close()
    finally:
        browser.close()
