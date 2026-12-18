"""Exercise the built Eternyx app in Chrome against the local Vite preview."""
import base64
import json
import os
import re
import time
from urllib.parse import urlsplit, quote
from pathlib import Path
from playwright.sync_api import expect, sync_playwright

ORIGIN = "http://127.0.0.1:4173"


def workspace(page):
    page.goto(ORIGIN + "/workspace")
    editor = page.get_by_label("Note", exact=True)
    body = "Field observations\nNorth station readings."
    editor.fill(body)
    page.get_by_role("button", name="Use first line: Field observations").click()
    page.get_by_role("button", name="Save named copy", exact=True).click()
    page.goto(ORIGIN + "/")
    resume = page.get_by_role("link", name=re.compile("Continue my work"))
    expect(resume).to_contain_text("latest scratchpad copy")
    expect(resume).not_to_contain_text("Field observations")
    resume.click()
    expect(editor).to_have_value(body)
    expect(editor).to_be_focused()
    expect(page.get_by_label("Title for saved copies")).to_have_value("Field observations")
    page.get_by_role("button", name="Save draft", exact=True).click()
    page.goto(ORIGIN + "/")
    expect(resume).to_contain_text("scratchpad draft")
    resume.click()
    expect(editor).to_have_value(body)
    page.reload()
    expect(editor).to_have_value(body)
    search = page.locator("#note-search")
    search.fill("north station")
    copy = page.get_by_role("listitem").filter(has_text="Field observations")
    expect(copy).to_have_count(1)
    search.fill("unmatched phrase")
    expect(page.get_by_text("No matching copies.", exact=True)).to_be_visible()
    search.fill("")
    copy.get_by_role("button").first.click()
    with page.expect_download() as pending:
        page.get_by_role("button", name="Download .txt", exact=True).click()
    download = pending.value
    assert download.suggested_filename == "Field observations.txt"
    assert Path(download.path()).read_text() == body


def automation(page, narrow):
    page.goto(ORIGIN + "/automation")
    studio = page.get_by_role("region", name="Build a real local workflow")
    expect(studio.get_by_text("All processing is synchronous in this browser", exact=False)).to_be_visible()
    run = studio.get_by_role("button", name="Run workflow", exact=True)
    assert run.evaluate("el => el.offsetHeight") >= 44
    for name in ["Move step 1 up", "Move step 1 down", "Remove step 1"]:
        control = studio.get_by_role("button", name=name, exact=True)
        assert control.evaluate("el => el.offsetHeight >= 44 && el.offsetWidth >= 44")
    studio.locator("#automation-data").fill("  Alpha  \nBeta\nalpha\n\nBeta")
    expect(studio.locator("#automation-output")).to_have_count(0)
    run.click()
    expect(studio.locator("#automation-output")).to_have_value("Alpha\nBeta")
    expect(studio.get_by_text("Completed in this browser only. No remote task was started.", exact=True)).to_be_visible()
    studio.locator("#automation-data").fill("changed")
    expect(studio.locator("#automation-output")).to_have_count(0)
    expect(page.get_by_role("region", name="Quick list cleaner")).to_be_visible()
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    source = page.locator("#workflow-input")
    result = page.locator("#workflow-output")
    source.fill(" bravo \nALPHA\nBravo\n\n")
    page.get_by_label("Ignore case for duplicates").check()
    page.get_by_label("Order", exact=True).select_option("ascending")
    expect(result).to_have_value("ALPHA\nbravo")
    expect(source).to_have_value(" bravo \nALPHA\nBravo\n\n")
    before = source.bounding_box()
    after = result.bounding_box()
    if narrow:
        assert after["y"] >= before["y"] + before["height"], "Editors should stack"
    else:
        assert after["x"] >= before["x"] + before["width"], "Editors should sit side by side"
    with page.expect_download() as pending:
        page.get_by_role("button", name="Download .json", exact=True).click()
    assert json.loads(Path(pending.value.path()).read_text()) == ["ALPHA", "bravo"]


    page.get_by_text("Save to Digital Workspace", exact=True).click()
    title = page.get_by_label("Saved list title")
    expect(title).to_have_attribute("placeholder", "ALPHA")
    title.fill("Site rounds")
    save = page.get_by_role("button", name="Save cleaned list")
    save.click()
    expect(save).to_be_disabled()
    page.get_by_role("link", name="View saved copies").click()
    page.reload()
    expect(page.locator("#device-note")).to_have_value("Field observations\nNorth station readings.")
    page.locator("#note-search").fill("site rounds")
    match = page.get_by_role("listitem").filter(has_text="Site rounds")
    expect(match).to_have_count(1)
    match.get_by_role("button").first.click()
    expect(page.locator("#device-note")).to_have_value("ALPHA\nbravo")

    clean = match.get_by_role("button", name="Clean list from Site rounds", exact=True)
    page.once("dialog", lambda dialog: dialog.dismiss())
    clean.click()
    expect(page.locator("#device-note")).to_have_value("ALPHA\nbravo")
    page.once("dialog", lambda dialog: dialog.accept())
    clean.click()
    expect(source).to_have_value("ALPHA\nbravo")
    source.fill(" bravo \nALPHA\nbravo\ncharlie")
    expect(result).to_have_value("bravo\nALPHA\ncharlie")
    page.get_by_text("Save to Digital Workspace", exact=True).click()
    expect(title).to_have_value("Site rounds (cleaned)")
    save.click()
    page.get_by_role("link", name="View saved copies").click()
    page.reload()
    page.locator("#note-search").fill("Site rounds")
    copies = page.get_by_role("listitem").filter(has_text="Site rounds")
    expect(copies).to_have_count(2)
    for name, expected in [("Site rounds", "ALPHA\nbravo"), ("Site rounds (cleaned)", "bravo\nALPHA\ncharlie")]:
        row = copies.filter(has=page.get_by_role("button", name="Delete " + name, exact=True))
        if name.endswith("(cleaned)"):
            page.once("dialog", lambda dialog: dialog.accept())
        row.get_by_role("button").first.click()
        expect(page.locator("#device-note")).to_have_value(expected)


def explore_and_inspect(page):
    page.goto(ORIGIN + "/explore")
    search = page.locator("#ecosystem-search")
    search.fill("zz-no-tool")
    expect(page.get_by_text("No matching areas found")).to_be_visible()
    page.get_by_role("button", name="Clear", exact=True).click()
    expect(search).to_be_focused()
    search.press_sequentially("GitHub repository hub")
    expect(search).to_have_value("GitHub repository hub")
    page.reload()
    expect(search).to_have_value("GitHub repository hub")
    page.get_by_role("region", name="Indexed tools").get_by_role("link").click()

    repo = "example/demo"
    def github_response(route):
        path = route.request.url.split("?")[0]
        if path.endswith("/branches"):
            payload = [{"name": name, "protected": protected, "commit": {"sha": "abcdef0"}}
                       for name, protected in [("main", True), ("topic", False)]]
        elif path.endswith("/commits"):
            payload = []
        elif path.endswith("/actions/runs"):
            route.fulfill(status=403, json={"message": "Restricted"})
            return
        elif path.endswith("/" + repo):
            payload = {"full_name": repo, "html_url": "https://github.com/" + repo,
                       "default_branch": "main", "visibility": "public", "archived": False,
                       "stargazers_count": 0, "forks_count": 0, "open_issues_count": 0,
                       "subscribers_count": 0}
        else:
            route.fulfill(status=404, json={"message": "Not Found"})
            return
        route.fulfill(json=payload)

    page.route("https://api.github.com/repos/**", github_response)
    repository = page.get_by_label("GitHub repository", exact=True)
    repository.fill(repo)
    page.get_by_role("button", name="Inspect repository").click()
    expect(page.get_by_role("heading", name=repo)).to_be_visible()
    expect(page.get_by_text("Workflow activity unavailable.", exact=True)).to_be_visible()
    expect(page.get_by_text("No commits returned.", exact=True)).to_be_visible()
    page.get_by_label("Protected only").check()
    expect(page.get_by_text("1 of 2 loaded branches")).to_be_visible()
    page.get_by_label("Find a branch").fill("topic")
    expect(page.get_by_text("No branches match these filters.")).to_be_visible()
    page.get_by_role("link", name="Back to Explore", exact=True).click()
    expect(search).to_have_value("GitHub repository hub")


def storyboard(page):
    # Isolate the test account and all external traffic inside this browser page.
    user = {"id": "00000000-0000-4000-8000-000000000001", "email": "studio@example.invalid",
            "aud": "authenticated", "role": "authenticated", "app_metadata": {}, "user_metadata": {}}
    def encoded(data):
        return base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")
    token = ".".join([encoded({"alg": "HS256", "typ": "JWT"}),
                      encoded({"sub": user["id"], "exp": int(time.time()) + 3600}), "fixture"])
    def service(route):
        url = urlsplit(route.request.url)
        if url.hostname == "127.0.0.1":
            return route.continue_()
        if url.path.endswith("/auth/v1/token"):
            return route.fulfill(json={"user": user, "access_token": token, "refresh_token": "local-fixture",
                                       "token_type": "bearer", "expires_in": 3600})
        if url.path.endswith("/auth/v1/user"):
            return route.fulfill(json=user)
        if url.path.endswith("/rest/v1/profiles"):
            return route.fulfill(json={"id": user["id"], "user_id": user["id"], "role": "user"})
        return route.fulfill(json=[])

    page.route("**/*", service)
    page.goto(ORIGIN + "/auth?redirect=/ai-arsenal/video")
    expect(page.get_by_role("group", name="ETERNYX color palette")).to_have_count(0)
    page.get_by_label("Email address", exact=True).fill(user["email"])
    page.get_by_label("Password", exact=True).fill("local-browser-fixture")
    page.get_by_role("button", name="Sign in to ETERNYX", exact=True).click()
    planner = page.get_by_role("region", name="Storyboard planner")
    editor = planner.get_by_label("Shot descriptions")
    editor.fill("Dawn\nWorkshop")
    planner.get_by_label("Seconds per shot").select_option("3")
    planner.get_by_label("Frame format").select_option("9:16")
    planner.get_by_role("button", name="0:03–0:06 Workshop").click()
    with page.expect_download() as pending:
        planner.get_by_role("button", name="Download storyboard JSON").click()
    assert pending.value.suggested_filename == "eternyx-storyboard.json"
    contents = Path(pending.value.path()).read_bytes()
    assert json.loads(contents)["totalSeconds"] == 6

    with page.expect_download() as csv_download:
        planner.get_by_role("button", name="Export shot timeline CSV").click()
    assert csv_download.value.suggested_filename == "eternyx-shot-timeline.csv"
    csv_content = Path(csv_download.value.path()).read_text(encoding="utf-8")
    assert '"2","3","6","3","9:16","Workshop"' in csv_content

    with page.expect_download() as srt_download:
        planner.get_by_role("button", name="Export shot captions SRT").click()
    assert srt_download.value.suggested_filename == "eternyx-shot-captions.srt"
    srt_content = Path(srt_download.value.path()).read_text(encoding="utf-8")
    assert "00:00:03,000 --> 00:00:06,000" in srt_content
    assert "Workshop" in srt_content
    editor.fill("Another draft")
    file = planner.get_by_label("Open exported storyboard (.json)")
    file.set_input_files({"name": "broken.json", "mimeType": "application/json", "buffer": b"{"})
    expect(planner.get_by_role("alert")).to_be_visible()
    expect(editor).to_have_value("Another draft")
    file.set_input_files({"name": "shots.json", "mimeType": "application/json", "buffer": contents})
    expect(editor).to_have_value("Another draft")
    planner.get_by_role("button", name="Replace current plan").click()
    expect(editor).to_have_value("Dawn\nWorkshop")
    expect(planner.get_by_label("Frame format")).to_have_value("9:16")
    expect(planner.get_by_label("Seconds per shot")).to_have_value("3")
    export = planner.get_by_role("button", name="Export Wan request")
    expect(export).to_be_disabled()
    planner.get_by_label("Frame format").select_option("16:9")
    planner.get_by_label("Seconds per shot").select_option("10")
    expect(export).to_be_disabled()
    planner.get_by_label("Seconds per shot").select_option("3")
    planner.get_by_role("button", name="0:03–0:06 Workshop").click()
    planner.get_by_role("button", name="Create storyboard movie").click()
    movie = planner.get_by_label("Storyboard movie preview")
    expect(movie).to_be_visible(timeout=20000)
    page.wait_for_function("""() => {
        const v = document.querySelector('video[aria-label="Storyboard movie preview"]');
        return v && v.readyState >= 2 && v.videoWidth === 640 && v.videoHeight === 360;
    }""")
    with page.expect_download() as exported_movie:
        planner.get_by_role("link", name="Download storyboard movie").click()
    assert Path(exported_movie.value.path()).stat().st_size > 1000
    review = planner.get_by_role("region", name="Blind video comparison")
    for label in ["Baseline clip", "Candidate clip"]:
        review.get_by_label(label).set_input_files({"name": label + ".webm", "mimeType": "video/webm",
                                                   "buffer": Path(exported_movie.value.path()).read_bytes()})
    review.get_by_label("Quality question").fill("Which clip keeps the framing consistent?")
    review.get_by_role("button", name="Start blind review").click()
    expect(review.get_by_text("Baseline", exact=False)).to_have_count(0)
    review.get_by_role("button", name="Tie", exact=True).click()
    with page.expect_download() as score:
        review.get_by_role("button", name="Download review").click()
    review_data = json.loads(Path(score.value.path()).read_text())
    assert review_data["verdict"] == "Tie" and sorted(review_data["sources"].values()) == ["Baseline", "Candidate"]
    review.get_by_role("button", name="New comparison").click()
    expect(review.get_by_label("Baseline clip")).to_be_visible()
    review.get_by_text("Compare saved verdicts").click()
    legacy = {"version": 1, "question": review_data["question"], "sources": {"A": "Baseline", "B": "Candidate"}, "verdict": "Clip B"}
    reports = review.get_by_label("Review files (.json)")
    def upload(name, data):
        return {"name": name, "mimeType": "application/json", "buffer": json.dumps(data).encode()}
    reports.set_input_files([upload("first.json", review_data), upload("again.json", review_data), upload("older.json", legacy)])
    expect(review.get_by_text("2 counted · 1 duplicate downloads skipped")).to_be_visible()
    expect(review.get_by_text("Candidate wins 1 · Baseline wins 0 · Ties 1")).to_be_visible()
    reports.set_input_files([upload("first.json", review_data), upload("conflict.json", {**review_data, "verdict": "Clip A"})])
    expect(review.get_by_text("Two files disagree", exact=False)).to_be_visible()
    expect(review.get_by_text("Candidate wins", exact=False)).to_have_count(0)
    with page.expect_download() as selected:
        export.click()
    # Exercise the actual inference parser without loading weights or invoking CUDA.
    from runpy import run_path
    parser = run_path(str(Path(__file__).resolve().parents[2] / "gpu-worker" / "wan21_infer.py"))["parse_job"]
    job = parser(Path(selected.value.path()).read_text())
    assert job["prompt"] == "Workshop" and job["num_frames"] == 49
    planner.get_by_role("button", name="Save shot to Workspace").click()
    planner.get_by_role("link", name="Open saved shot in Workspace").click()
    expect(page.get_by_label("Note", exact=True)).to_have_value("Storyboard · Shot 2\n3 seconds · 16:9\nWorkshop")


def settings_palette(page):
    # Reuse the disposable, network-mocked account from the storyboard journey.
    page.goto(ORIGIN + "/settings")
    expect(page.get_by_role("heading", name="Themes", exact=True)).to_be_visible()
    dock = page.get_by_role("group", name="ETERNYX color palette")
    expect(dock).to_be_visible()
    expect(dock.get_by_role("button")).to_have_count(5)
    for name, palette in [("Midnight indigo", "cyan"), ("Cosmic violet", "violet"), ("Blue-green", "emerald"), ("Warm bronze", "bronze"), ("Rose pink", "rose")]:
        button = dock.get_by_role("button", name=name, exact=True)
        button.click()
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(page.locator("html")).to_have_attribute("data-eternyx-palette", palette)
        bounds = button.bounding_box()
        assert bounds["width"] >= 44 and bounds["height"] >= 44
    page.reload()
    expect(dock.get_by_role("button", name="Rose pink", exact=True)).to_have_attribute("aria-pressed", "true")
    page.goto(ORIGIN + "/developer-studio")
    expect(dock).to_have_count(0)
    expect(page.locator("html")).to_have_attribute("data-eternyx-palette", "rose")
    page.evaluate("""() => {
      localStorage.setItem('eternyx-auth-palette-v21', 'bronze');
      window.dispatchEvent(new StorageEvent('storage', {key: 'eternyx-auth-palette-v21', newValue: 'bronze'}));
    }""")
    expect(page.locator("html")).to_have_attribute("data-eternyx-palette", "bronze")
    page.goto(ORIGIN + "/settings")
    expect(dock.get_by_role("button", name="Warm bronze", exact=True)).to_have_attribute("aria-pressed", "true")
    dock.get_by_role("button", name="Midnight indigo", exact=True).click()

    # Use the actual settings buttons, not direct DOM theme mutations.
    root = page.locator("html")
    profile_writes = []
    def observe(request):
        if request.method in ("PATCH", "PUT", "POST") and "/rest/v1/profiles" in request.url:
            profile_writes.append(request.method)
    page.on("request", observe)
    surfaces = set()
    accent = root.evaluate("el => getComputedStyle(el).getPropertyValue('--primary').trim()")
    for name, mode in [("Deep Space", "cyberpunk"), ("Graphite", "dark"), ("Verdant", "matrix")]:
        button = page.get_by_role("button", name=name, exact=True)
        button.click()
        expect(button).to_have_attribute("aria-pressed", "true")
        expect(root).to_have_attribute("data-eter-theme", mode)
        surfaces.add(root.evaluate("el => ['--background','--card','--border','--eternyx-surface-hue'].map(k => getComputedStyle(el).getPropertyValue(k).trim()).join('|')"))
        assert root.evaluate("el => getComputedStyle(el).getPropertyValue('--primary').trim()") == accent
    assert len(surfaces) == 3, "Each surface theme must change actual semantic colors"
    assert not profile_writes, "Cosmetic theme choices must not write profile records"
    page.reload()
    expect(page.get_by_role("button", name="Verdant", exact=True)).to_have_attribute("aria-pressed", "true")
    expect(root).to_have_attribute("data-eter-theme", "matrix")
    page.goto(ORIGIN + "/developer-studio")
    expect(root).to_have_attribute("data-eter-theme", "matrix")
    assert root.evaluate("el => getComputedStyle(el).getPropertyValue('--eternyx-surface-hue').trim()") == "150"
    page.goto(ORIGIN + "/settings")
    page.get_by_role("button", name="Deep Space", exact=True).click()
    expect(root).to_have_attribute("data-eter-theme", "cyberpunk")
    page.remove_listener("request", observe)


def document_search(page):
    page.goto(ORIGIN + "/ai-arsenal/documents")
    source = page.locator("#document-source")
    content = "# Notes\r\nİ🙂 Reading\r\n## Follow-up\r\nSecond READING"
    page.locator("#document-local-file").set_input_files({
        "name": "observations.md", "mimeType": "text/markdown", "buffer": content.encode(),
    })
    page.get_by_role("button", name="Inspect document").click()
    page.get_by_role("button", name="Line 3 · Follow-up").click()
    selected = "e => e.value.slice(e.selectionStart, e.selectionEnd)"
    assert source.evaluate(selected) == "## Follow-up"
    query = page.locator("#document-search")
    query.fill("reading")
    query.press("Enter")
    page.get_by_role("button", name="Go to line 2, column 5").click()
    assert source.evaluate(selected) == "Reading"
    with page.expect_download() as pending:
        page.get_by_role("button", name="Download matches (.json)").click()
    report = json.loads(Path(pending.value.path()).read_bytes())
    assert report["fileName"] == "observations.md" and report["total"] == 2
    assert [m["matchedText"] for m in report["matches"]] == ["Reading", "READING"]
    with page.expect_download() as pending:
        page.get_by_role("button", name="Download matches (.txt)").click()
    assert "Line 4, column 8 · READING" in Path(pending.value.path()).read_text()
    page.once("dialog", lambda dialog: dialog.dismiss())
    page.get_by_role("button", name="Clear workspace").click()
    expect(source).to_have_value(content.replace("\r\n", "\n"))
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Clear workspace").click()
    expect(source).to_have_value("")


def chat(page):
    session = "00000000-0000-4000-8000-000000000002"
    prompt, answer = "Check my field notes", "Fixture reply for the saved conversation."
    turns = []
    submitted = []
    history_attempts = []
    def send(route):
        request = route.request.post_data_json
        submitted.append(request["message"])
        if len(submitted) == 1:
            return route.fulfill(status=402, json={"code": "INSUFFICIENT_CREDITS"})
        assert request["sessionId"] is None and request["message"] == prompt
        for role, content in [("user", prompt), ("assistant", answer)]:
            turns.append({"id": str(len(turns)), "role": role, "content": content,
                          "created_at": f"2026-01-01T00:00:00.{len(turns):03d}Z"})
        route.fulfill(json={"success": True, "sessionId": session, "response": answer})

    def sessions(route):
        route.fulfill(json=[{"id": session, "title": prompt}] if turns else [])

    def history(route):
        history_attempts.append(route.request.url)
        if len(history_attempts) == 1:
            return route.fulfill(status=503, json={"message": "Temporary failure"})
        # Match PostgREST's requested newest-first ordering, including the
        # deterministic ID tie-breaker and bounded history query.
        from urllib.parse import parse_qs, urlsplit
        query = parse_qs(urlsplit(route.request.url).query)
        assert query.get("order") == ["created_at.desc,id.desc"]
        assert query.get("limit") == ["51"]
        route.fulfill(json=sorted(turns, key=lambda row: (row["created_at"], row["id"]), reverse=True))

    page.route("**/functions/v1/eternyx-ai-chat", send)
    page.route("**/rest/v1/conversation_sessions?**", sessions)
    page.route("**/rest/v1/chat_history?**", history)
    page.goto(ORIGIN + "/eternyx-ai")
    draft = page.get_by_role("textbox", name="Message to Eternyx AI")
    draft.fill(prompt)
    page.once("dialog", lambda dialog: dialog.accept())
    draft.press("Enter")
    expect(page.get_by_text("Your account has insufficient chat credits.", exact=False)).to_be_visible()
    expect(draft).to_have_value(prompt)
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Send message").click()
    expect(page.get_by_text(answer, exact=True)).to_be_visible()
    page.reload()
    retry = page.get_by_role("button", name="Retry history")
    expect(retry).to_be_visible()
    draft.fill("Follow-up")
    expect(page.get_by_role("button", name="Send message")).to_be_disabled()
    retry.click()
    expect(page.get_by_text(answer, exact=True)).to_be_visible()
    expect(draft).to_have_value("Follow-up")
    expect(page.get_by_role("button", name="Send message")).to_be_enabled()
    page.get_by_role("button", name="New Chat").click()
    expect(page.get_by_text(answer, exact=True)).to_have_count(0)
    page.get_by_role("button", name=prompt, exact=True).click()
    expect(page.get_by_text(answer, exact=True)).to_be_visible()
    search = page.get_by_label("Find a saved chat")
    search.fill("unmatched search")
    expect(page.get_by_text("No matching chats.", exact=True)).to_be_visible()
    expect(page.get_by_text(answer, exact=True)).to_be_visible()
    page.get_by_role("button", name="Clear", exact=True).click()
    expect(search).to_be_focused()
    search.fill("FIELD")
    expect(page.get_by_role("button", name=prompt, exact=True)).to_have_attribute("aria-pressed", "true")
    with page.expect_download() as pending:
        page.get_by_role("button", name="Download visible messages (.txt)").click()
    assert Path(pending.value.path()).read_text() == f"{prompt}\n\nYou\n{prompt}\n\nEternyx AI\n{answer}\n"
    assert submitted == [prompt, prompt]



def developer_json(page):
    page.goto(ORIGIN + "/developer-studio")
    page.get_by_role("tab", name="JSON").click()
    source = page.get_by_label("JSON input")
    output = page.get_by_label("Formatted JSON")
    source.fill('{"scope":"browser","count":2}')
    page.get_by_role("button", name="Validate & format").click()
    assert json.loads(output.input_value()) == {"scope": "browser", "count": 2}
    assert '\n  "scope"' in output.input_value()
    source.fill('{"broken":}')
    page.get_by_role("button", name="Validate & format").click()
    expect(output).to_have_value("")
    expect(page.get_by_text("Valid JSON. Output formatted successfully.")).to_have_count(0)


def developer_base64(page):
    page.get_by_role("tab", name="Base64").click()
    raw = "ETERNYX سلام 🌙"
    expected = base64.b64encode(raw.encode("utf-8")).decode("ascii")
    page.get_by_label("Text to encode").fill(raw)
    page.get_by_role("button", name="Encode text").click()
    output = page.get_by_label("Result")
    expect(output).to_have_value(expected)
    page.get_by_role("button", name="Decode", exact=True).click()
    page.get_by_label("Base64 to decode").fill(expected)
    page.get_by_role("button", name="Decode Base64").click()
    expect(output).to_have_value(raw)
    page.get_by_label("Base64 to decode").fill("%%%")
    page.get_by_role("button", name="Decode Base64").click()
    expect(output).to_have_value("")
    expect(page.get_by_text("Unable to decode this value.", exact=False)).to_be_visible()


def developer_url(page):
    page.get_by_role("tab", name="URL").click()
    raw = "A B & سلام"
    encoded = quote(raw, safe="~()*!.'-")
    page.get_by_label("Text to encode").fill(raw)
    page.get_by_role("button", name="Encode value").click()
    output = page.get_by_label("Result")
    expect(output).to_have_value(encoded)
    page.get_by_role("button", name="Decode", exact=True).click()
    page.get_by_label("Encoded text to decode").fill(encoded)
    page.get_by_role("button", name="Decode value").click()
    expect(output).to_have_value(raw)
    page.get_by_label("Encoded text to decode").fill("%E0%A4%A")
    page.get_by_role("button", name="Decode value").click()
    expect(output).to_have_value("")
    expect(page.get_by_text("Invalid percent-encoded input.", exact=False)).to_be_visible()


def developer_uuid(page):
    page.get_by_role("tab", name="UUID").click()
    counter = page.get_by_label("Number of UUIDs (1–100)")
    counter.fill("3")
    page.get_by_role("button", name="Generate UUIDs").click()
    output = page.get_by_label("Generated UUIDs")
    ids = output.input_value().splitlines()
    assert len(ids) == len(set(ids)) == 3
    for token in ids:
        assert re.fullmatch(r"[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}", token)
    counter.fill("101")
    page.get_by_role("button", name="Generate UUIDs").click()
    expect(output).to_have_value("")
    expect(page.get_by_text("Enter a whole number from 1 to 100.")).to_be_visible()


def developer_jwt(page):
    page.get_by_role("tab", name="JWT").click()
    def encode(payload):
        return base64.urlsafe_b64encode(json.dumps(payload).encode()).decode().rstrip("=")
    token = ".".join([encode({"alg": "HS256", "typ": "JWT"}), encode({"sub": "fixture", "role": "test"}), "c2ln"])
    editor = page.get_by_label("JWT token")
    editor.fill(token)
    page.get_by_role("button", name="Decode token").click()
    payload = json.loads(page.get_by_label("Decoded header & payload").input_value())
    assert payload["payload"]["sub"] == "fixture"
    assert payload["header"]["alg"] == "HS256"
    expect(page.get_by_text("Decoding is not verification.", exact=False)).to_be_visible()
    editor.fill("a.b")
    page.get_by_role("button", name="Decode token").click()
    expect(page.get_by_label("Decoded header & payload")).to_have_value("")
    expect(page.get_by_text("three dot-separated segments", exact=False)).to_be_visible()


def explore_filters(page):
    page.goto(ORIGIN + "/explore")
    expect(page.get_by_role("heading", name="Master tool registry")).to_be_visible()
    expect(page.get_by_role("heading", name="Explore ETERNYX")).to_be_visible()
    root = page.locator("html")
    catalogue = page.get_by_role("region", name="Explore ETERNYX")
    assert catalogue.evaluate("(el) => getComputedStyle(el).backgroundColor") != "rgba(0, 0, 0, 0)"
    expect(page.get_by_role("group", name="ETERNYX color palette")).to_have_count(0)
    colors = set()
    for palette in ["cyan", "violet", "emerald", "bronze", "rose"]:
        page.evaluate("(palette) => document.documentElement.dataset.eternyxPalette = palette", palette)
        # Allow inherited CSS color transitions to settle, then compare the
        # actual heading color with an independently resolved primary token.
        page.wait_for_function("""() => {
          const heading = document.querySelector('#explore-title span');
          const probe = document.createElement('span');
          probe.style.cssText = 'position:absolute;visibility:hidden;color:hsl(var(--primary));transition:none!important';
          document.body.append(probe);
          const expected = getComputedStyle(probe).color;
          probe.remove();
          return heading && getComputedStyle(heading).color === expected;
        }""")
        colors.add(catalogue.evaluate("(el) => getComputedStyle(el.querySelector('h1 span')).color"))
    assert len(colors) == 5, "Catalogue accents must respond to all five palettes"
    page.evaluate("document.documentElement.dataset.eternyxPalette = 'cyan'")
    for label in ["Filter tools by pillar", "Filter tools by readiness"]:
        assert page.get_by_label(label).bounding_box()["height"] >= 44
    expect(page.get_by_text("0 production-verified", exact=False)).to_be_visible()
    pillar = page.get_by_label("Filter tools by pillar")
    readiness = page.get_by_label("Filter tools by readiness")
    pillar.select_option("developer-studio")
    readiness.select_option("local-foundation")
    assert "pillar=developer-studio" in page.url
    assert "readiness=local-foundation" in page.url
    cards = page.get_by_role("region", name="Indexed tools").get_by_role("link")
    assert cards.count() >= 5
    assert all("Local foundation" in cards.nth(i).inner_text() for i in range(cards.count()))
    search = page.locator("#ecosystem-search")
    search.fill("JWT payload inspector")
    expect(page.get_by_role("region", name="Indexed tools").get_by_role("link")).to_have_count(1)
    page.reload()
    expect(search).to_have_value("JWT payload inspector")
    expect(pillar).to_have_value("developer-studio")
    expect(readiness).to_have_value("local-foundation")
    readiness.select_option("preview-only")
    expect(page.get_by_text("No indexed capabilities match these filters.", exact=False)).to_be_visible()
    readiness.select_option("local-foundation")
    page.get_by_role("button", name="Clear", exact=True).click()
    expect(page.get_by_text("JSON formatter", exact=False).first).to_be_visible()


def subscription_presentation(page):
    page.goto(ORIGIN + "/subscriptions")
    expect(page.get_by_role("heading", name="Subscription hub")).to_be_visible()
    expect(page.get_by_text("Live subscriptions are not for sale.", exact=False)).to_be_visible()
    tabs = page.get_by_role("tablist", name="Subscription sections")
    expect(tabs.get_by_role("tab")).to_have_count(4)
    for label in ["Plans", "Current", "Usage", "Billing"]:
        tab = tabs.get_by_role("tab", name=label, exact=True)
        bounds = tab.bounding_box()
        assert bounds["height"] >= 44
        assert bounds["x"] >= 0 and bounds["x"] + bounds["width"] <= page.viewport_size["width"] + 1
    tabs.get_by_role("tab", name="Billing", exact=True).click()
    expect(page.get_by_text("Billing history and saved payment-method details are not connected yet.", exact=False)).to_be_visible()
    tabs.get_by_role("tab", name="Plans", exact=True).click()
    expect(page.get_by_text("Live subscriptions are not for sale.", exact=False)).to_be_visible()


# Every entry records a real local-preview Chrome journey, never a production
# deployment certification. External API responses in some journeys are mocked.
results = []
report_path = Path(__file__).resolve().parents[2] / "test-results" / "browser-preview-acceptance.json"

def presence(page):
    requests = []
    def data(route):
        requests.append(route.request.post_data_json)
        route.fulfill(json={"total": 7, "countries": [{"code": "SA", "count": 5}],
                            "networkAvailable": True, "gatewayLocated": True})
    path = "**/rest/v1/rpc/visitor_presence"
    page.route(path, data)
    page.add_init_script("""(() => {
        window.testPublicPins = [];
        class PresenceSocket extends EventTarget {
            static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3;
            readyState = 0;
            constructor(url) {
                super();
                this.url = url;
                setTimeout(() => { this.readyState = 1; this.emit('open', new Event('open')); }, 0);
            }
            emit(type, event) {
                this.dispatchEvent(event);
                this['on' + type]?.(event);
            }
            send(raw) {
                const packet = JSON.parse(raw);
                const array = Array.isArray(packet);
                const [join_ref, ref, topic, event, payload] = array ? packet :
                    [packet.join_ref, packet.ref, packet.topic, packet.event, packet.payload];
                if (event === 'presence' && payload.event === 'track') window.testPublicPins.push(payload.payload);
                const reply = {status: 'ok', response: {}};
                const frame = array ? [join_ref, ref, topic, 'phx_reply', reply] :
                    {join_ref, ref, topic, event: 'phx_reply', payload: reply};
                setTimeout(() => this.emit('message', new MessageEvent('message', {data: JSON.stringify(frame)})), 0);
            }
            close() { this.readyState = 3; this.emit('close', new CloseEvent('close')); }
        }
        window.WebSocket = PresenceSocket;
    })()""")
    page.context.set_geolocation({"latitude": 12.34567, "longitude": 32.12345, "accuracy": 8})
    page.context.grant_permissions(["geolocation"], origin=ORIGIN)
    page.goto(ORIGIN + "/")
    panel = page.get_by_role("region", name="Around Eternyx now")
    expect(panel.get_by_text("Saudi Arabia", exact=True)).to_be_visible()
    world = panel.get_by_role("img", name="Live visitor map with country estimates and voluntarily shared device pins")
    expect(world).to_be_visible()
    expect(world.get_by_text("SA · 5")).to_be_visible()
    panel.get_by_text("Share my location on the map", exact=True).click()
    share = panel.get_by_role("button", name="Share my location publicly")
    expect(share).to_be_enabled()
    assert not page.evaluate("window.testPublicPins")
    share.click()
    remove = panel.get_by_role("button", name="Remove my public pin")
    expect(remove).to_be_visible()
    assert page.evaluate("window.testPublicPins") == [{"city": "Shared location", "latitude": 12.34567, "longitude": 32.12345, "accuracy": 8}]
    remove.click()
    expect(share).to_be_enabled()
    expect(panel.get_by_text("7 estimated active networks")).to_be_visible()
    expect(panel.get_by_role("checkbox")).to_be_checked()
    with page.expect_response(lambda response: response.url.endswith("/rpc/visitor_presence") and not response.request.post_data_json["contribute"]):
        panel.get_by_role("checkbox").uncheck()
    assert {"contribute": True} in requests and requests[-1] == {"contribute": False}
    page.reload()
    expect(panel.get_by_role("checkbox")).not_to_be_checked()
    page.unroute(path, data)
    page.route(path, lambda route: route.fulfill(status=503, json={}))
    page.reload()
    expect(panel.get_by_text("Live visitor data is temporarily unavailable.")).to_be_visible()
    expect(panel.get_by_text("Saudi Arabia", exact=True)).to_have_count(0)


def navigation_terminal(page):
    held = []
    pattern = "**/assets/DeveloperStudio-*.js"
    page.route(pattern, lambda route: held.append(route))
    page.goto(ORIGIN + "/developer-studio", wait_until="commit")
    prompt = page.get_by_text("Opening developer studio", exact=False)
    expect(prompt).to_be_visible()
    expect(page.get_by_text("Recent page assets", exact=True)).to_be_visible()
    assert held, "The real route chunk should still be pending"
    for route in held:
        route.continue_()
    page.unroute(pattern)
    expect(prompt).to_have_count(0)


def design_foundation(page):
    page.goto(ORIGIN + "/")
    shell = page.locator(".eternyx-app-shell")
    expect(shell).to_be_visible()
    expect(page.get_by_role("group", name="ETERNYX color palette")).to_have_count(0)
    gradients = set()
    for palette in ["cyan", "violet", "emerald", "bronze", "rose"]:
        page.evaluate("(palette) => document.documentElement.dataset.eternyxPalette = palette", palette)
        gradients.add(shell.evaluate("(el) => getComputedStyle(el).backgroundImage"))
    assert len(gradients) == 5, "The application atmosphere must follow all five palettes"
    assert all("radial-gradient" in value for value in gradients)
    page.evaluate("document.documentElement.dataset.eternyxPalette = 'cyan'")
    assert page.evaluate("getComputedStyle(document.body).animationName") == "none"
    for pseudo in ["::before", "::after"]:
        assert page.evaluate("(pseudo) => getComputedStyle(document.body, pseudo).content", pseudo) in ("none", "normal")
    # Design Evolution 3.0 intentionally replaced Inter with Manrope for UI,
    # Space Grotesk for headings and Fira Code for technical content.
    # Inspect the computed cascade, not merely the declared CSS variables.
    families = page.evaluate("""() => {
      const firstFamily = el => getComputedStyle(el).fontFamily.split(',')[0]
        .trim().replace(/^["']|["']$/g, '');
      const heading = document.createElement('h2');
      const code = document.createElement('code');
      const probe = document.createElement('div');
      probe.style.position = 'absolute';
      probe.style.visibility = 'hidden';
      probe.append(heading, code);
      document.body.append(probe);
      try {
        return {body: firstFamily(document.body), heading: firstFamily(heading),
          code: firstFamily(code)};
      } finally {
        probe.remove();
      }
    }""")
    assert families == {"body": "Manrope", "heading": "Space Grotesk", "code": "Fira Code"}, families
    expect(page.locator("html")).to_have_class(re.compile(r"\beternyx-reduced-motion\b"))
    assert page.evaluate("getComputedStyle(document.documentElement).scrollBehavior") == "auto"
    # Test the actual computed root cascade across the five accents and all
    # three saved surface modes, then restore the untouched guest state.
    assert page.evaluate("""() => {
      const root = document.documentElement;
      const original = {palette: root.dataset.eternyxPalette, mode: root.dataset.eterTheme,
        dark: root.classList.contains('dark'), contrast: root.classList.contains('high-contrast')};
      const token = name => getComputedStyle(root).getPropertyValue(name).trim();
      const restore = (key, value) => value === undefined ? delete root.dataset[key] : root.dataset[key] = value;
      try {
        const colors = new Set();
        const baseline = new Map();
        const lum = value => {
          const [h,s,l] = value.match(/[\\d.]+/g).map(Number);
          const a = s/100 * Math.min(l/100, 1-l/100);
          const rgb = [0,8,4].map(n => {
            const k = (n+h/30)%12;
            const c = l/100-a*Math.max(-1,Math.min(k-3,9-k,1));
            return c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4;
          });
          return rgb[0]*.2126+rgb[1]*.7152+rgb[2]*.0722;
        };
        const contrast = (a,b) => {
          const x = lum(token(a)), y = lum(token(b));
          return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
        };
        for (const palette of ['cyan','violet','emerald','bronze','rose',undefined]) {
          restore('eternyxPalette', palette);
          root.classList.remove('high-contrast');
          root.dataset.eterTheme = 'cyberpunk';
          root.classList.remove('dark');
          const primary = token('--primary');
          // Deep Space (Design Evolution 3.0) retains the five stored IDs.
          // The unset first-paint palette must match the explicit cyan option.
          const expectedPrimary = {"cyan":"185 88% 65%","violet":"270 43% 77%","emerald":"157 36% 72%","bronze":"28 42% 74%","rose":"336 42% 77%"};
          const expected = expectedPrimary[palette ?? 'cyan'];
          if (primary !== expected) throw new Error(`Palette ${palette ?? 'fallback'}: expected ${expected}, got ${primary}`);
          if (palette !== undefined) colors.add(primary);
          const surfaces = new Set();
          for (const mode of ['cyberpunk','dark','matrix']) {
            root.dataset.eterTheme = mode;
            root.classList.toggle('dark', mode === 'dark');
            const check = (name, expected) => {
              const actual = token(name);
              if (actual !== expected) throw new Error(`${palette ?? 'fallback'}/${mode}/contrast=${root.classList.contains('high-contrast')}: ${name} expected ${expected}, got ${actual}`);
            };
            check('--primary', primary);
            check('--popover', token('--card'));
            check('--secondary', token('--muted'));
            surfaces.add(token('--background'));
            const signature = ['--background','--card','--muted','--border','--input'].map(token).join('|');
            if (!baseline.has(mode)) baseline.set(mode, signature);
            else if (baseline.get(mode) !== signature) throw new Error(`Accent unexpectedly tinted ${mode}`);
            for (const surface of ['--background','--card','--muted']) {
              for (const color of ['--foreground','--muted-foreground','--primary']) {
                if (contrast(color,surface) < 4.5) throw new Error(`Contrast failure ${palette}/${mode}: ${color} on ${surface}`);
              }
            }
            if (contrast('--primary','--primary-foreground') < 4.5) throw new Error('Primary button contrast failure');
            root.classList.add('high-contrast');
            check('--background', '0 0% 0%');
            check('--foreground', '0 0% 100%');
            check('--card', '0 0% 4%');
            check('--popover', '0 0% 4%');
            check('--muted', '0 0% 12%');
            check('--secondary', '0 0% 12%');
            check('--input', '0 0% 40%');
            check('--border', '0 0% 68%');
            check('--primary', primary);
            root.classList.remove('high-contrast');
          }
          if (surfaces.size !== 3) throw new Error(`${palette ?? 'fallback'}: expected three distinct account surfaces, got ${[...surfaces]}`);
        }
        delete root.dataset.eternyxPalette;
        root.dataset.eterTheme = 'cyberpunk';
        root.classList.remove('dark');
        return colors.size === 5 && token('--primary') === '185 88% 65%';
      } finally {
        restore('eternyxPalette', original.palette);
        restore('eterTheme', original.mode);
        root.classList.toggle('dark', original.dark);
        root.classList.toggle('high-contrast', original.contrast);
      }
    }""")
    page.goto(ORIGIN + "/developer-studio")
    toolbar = page.locator(".eternyx-page-toolbar")
    expect(toolbar.get_by_role("navigation", name="Page navigation")).to_be_visible()
    expect(page.get_by_role("group", name="ETERNYX color palette")).to_have_count(0)
    assert toolbar.evaluate("(el) => getComputedStyle(el).position") != "fixed"
    # Design Evolution 3.0 moved global search to the shared header.
    # Keep checking both real controls for visibility, containment and overlap.
    back_nav = toolbar.get_by_role("navigation", name="Page navigation")
    main_nav = page.get_by_role("navigation", name="Main navigation", exact=True)
    trigger = main_nav.get_by_role("button", name="Search Eternyx", exact=True)
    expect(main_nav).to_be_visible()
    expect(trigger).to_be_visible()
    expect(page.get_by_role("button", name="Search Eternyx", exact=True)).to_have_count(1)
    expect(toolbar.get_by_role("button", name="Search Eternyx", exact=True)).to_have_count(0)
    back = back_nav.bounding_box()
    search = trigger.bounding_box()
    header = main_nav.bounding_box()
    assert back and search and header, (back, search, header)
    for bounds in (back, search):
        assert bounds["width"] > 0 and bounds["height"] > 0, bounds
        assert bounds["x"] >= -1 and bounds["x"] + bounds["width"] <= page.viewport_size["width"] + 1, bounds
        assert bounds["y"] >= -1 and bounds["y"] + bounds["height"] <= page.viewport_size["height"] + 1, bounds
    assert search["x"] >= header["x"] - 1 and search["x"] + search["width"] <= header["x"] + header["width"] + 1
    assert search["y"] >= header["y"] - 1 and search["y"] + search["height"] <= header["y"] + header["height"] + 1
    assert back["y"] >= header["y"] + header["height"] - 1, (back, header)


def shared_readability(page):
    # Read-only presentation test; never submit a real enquiry.
    page.goto(ORIGIN + "/contact")
    fields = [("Name", "contact-name"), ("Email", "contact-email"), ("Phone", "contact-phone"),
              ("Company", "contact-company"), ("Service Interest", "contact-service"),
              ("Subject", "contact-subject"), ("Message", "contact-message")]
    for name, field_id in fields:
        control = page.locator("#" + field_id)
        expect(control).to_be_visible()
        expect(page.locator('label[for="' + field_id + '"]')).to_contain_text(name)
        metrics = control.evaluate("""el => ({
          size: parseFloat(getComputedStyle(el).fontSize),
          height: el.offsetHeight, left: el.getBoundingClientRect().left,
          right: el.getBoundingClientRect().right
        })""")
        assert metrics["size"] >= 16 and metrics["height"] >= 44, (name, metrics)
        assert metrics["left"] >= -1 and metrics["right"] <= page.viewport_size["width"] + 1, (name, metrics)
    name = page.get_by_label("Name *", exact=True)
    name.fill("Preview only")
    expect(name).to_have_value("Preview only")
    name.clear()
    assert page.get_by_role("button", name="Send Message").evaluate("el => el.offsetHeight") >= 44


def auth_presentation(page):
    page.goto(ORIGIN + "/auth")
    scene = page.locator(".lamp-auth-page")
    form = page.get_by_role("region", name="Your account")
    expect(page.get_by_role("heading", name="Welcome back", exact=True)).to_be_visible()
    expect(page.locator("main")).to_have_count(1)
    expect(scene).to_have_attribute("data-light", "off")
    assert form.evaluate("el => getComputedStyle(el).opacity") == "1"
    assert form.evaluate("el => getComputedStyle(el).filter") == "none"
    expect(page.get_by_role("group", name="ETERNYX color palette")).to_have_count(0)
    email = page.get_by_label("Email address", exact=True)
    email.focus()
    expect(email).to_be_focused()
    assert form.evaluate("el => getComputedStyle(el).opacity") == "1"
    lamp = page.get_by_role("button", name="Turn lamp on", exact=True)
    assert lamp.evaluate("el => el.offsetWidth") >= 44
    lamp.focus()
    lamp.press("Space")
    expect(scene).to_have_attribute("data-light", "on")
    page.get_by_role("button", name="Turn lamp off", exact=True).press("Space")
    expect(scene).to_have_attribute("data-light", "off")
    page.locator("html").evaluate("el => el.classList.add('high-contrast')")
    assert form.evaluate("el => getComputedStyle(el).opacity") == "1"
    assert form.evaluate("el => getComputedStyle(el).filter") == "none"
    page.locator("html").evaluate("el => el.classList.remove('high-contrast')")
    page.get_by_role("button", name="Create account", exact=True).click()
    expect(page.get_by_label("Username", exact=True)).to_be_visible()
    expect(page.get_by_role("heading", name="Create your account", exact=True)).to_be_visible()
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.get_by_role("button", name="Forgot password?", exact=True).click()
    expect(page.get_by_role("heading", name="Reset your password", exact=True)).to_be_visible()
    expect(page.get_by_label("Password", exact=True)).to_have_count(0)
    expect(page.get_by_role("button", name="Send reset link", exact=True)).to_be_enabled()
    page.get_by_role("button", name="Back to sign in", exact=True).click()
    expect(page.get_by_role("heading", name="Welcome back", exact=True)).to_be_visible()
    for control in [email, page.get_by_role("button", name="Show password", exact=True),
                    page.get_by_role("button", name="Mute lamp sound", exact=True)]:
        box = control.bounding_box()
        assert box["height"] >= 43.5 and box["width"] >= 43.5, box
        assert box["x"] >= -1 and box["x"] + box["width"] <= page.viewport_size["width"] + 1, box
    for element in [form, scene.locator(".auth-form-shell"), scene.locator(".lamp-auth-scene"), scene.locator(".auth-lamp")]:
        box = element.bounding_box()
        assert box["x"] >= -1 and box["x"] + box["width"] <= page.viewport_size["width"] + 1, box


def universe_command_search(page):
    page.goto(ORIGIN + "/")
    trigger = page.get_by_role("button", name="Search Eternyx", exact=True)
    expect(trigger).to_be_visible()
    field = page.get_by_role("searchbox", name="Describe your task", exact=True)
    expect(field).to_be_visible()
    field.focus()
    expect(field).to_be_focused()
    page.keyboard.press("Control+k")
    expect(page.get_by_role("dialog", name="Search Eternyx")).to_have_count(0)
    trigger.click()
    dialog = page.get_by_role("dialog", name="Search Eternyx")
    expect(dialog).to_be_visible()
    search = dialog.get_by_role("combobox", name="Search destinations")
    expect(search).to_be_focused()
    # Wait for the entrance transform to settle before measuring painted geometry.
    search.evaluate("el => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
    focus_metrics = search.evaluate("""input => {
      const wrapper = input.closest('[cmdk-input-wrapper]');
      const w = getComputedStyle(wrapper), i = getComputedStyle(input);
      const probe = document.createElement('span');
      probe.style.cssText = 'position:absolute;visibility:hidden;color:hsl(var(--ring));transition:none!important';
      wrapper.append(probe);
      const expected = getComputedStyle(probe).color;
      probe.remove();
      return {
        focused: wrapper.matches(':focus-within'),
        outline: i.outlineStyle, inputShadow: i.boxShadow,
        borders: [w.borderTopColor, w.borderRightColor, w.borderBottomColor, w.borderLeftColor],
        widths: [w.borderTopWidth, w.borderRightWidth, w.borderBottomWidth, w.borderLeftWidth].map(parseFloat),
        styles: [w.borderTopStyle, w.borderRightStyle, w.borderBottomStyle, w.borderLeftStyle],
        expected, radius: parseFloat(w.borderRadius), shadow: w.boxShadow,
        layoutHeight: wrapper.offsetHeight,
        paintedHeight: wrapper.getBoundingClientRect().height
      };
    }""")
    assert focus_metrics["focused"], focus_metrics
    assert focus_metrics["outline"] == "none" and focus_metrics["inputShadow"] == "none", focus_metrics
    assert all(color == focus_metrics["expected"] for color in focus_metrics["borders"]), focus_metrics
    assert all(width >= 1 for width in focus_metrics["widths"]), focus_metrics
    assert all(style == "solid" for style in focus_metrics["styles"]), focus_metrics
    assert focus_metrics["radius"] > 0 and "inset" in focus_metrics["shadow"], focus_metrics
    assert focus_metrics["layoutHeight"] >= 48 and focus_metrics["paintedHeight"] >= 47.5, focus_metrics
    bounds = dialog.bounding_box()
    assert bounds["x"] >= -1 and bounds["y"] >= -1, bounds
    assert bounds["x"] + bounds["width"] <= page.viewport_size["width"] + 1, bounds
    assert bounds["y"] + bounds["height"] <= page.viewport_size["height"] + 1, bounds
    search.fill("zzzznotfound")
    expect(dialog.get_by_text("No matching destinations. Try another search.")).to_be_visible()
    search.fill("Account center")
    expect(dialog.get_by_role("option")).to_have_count(0)
    search.fill("JSON formatter")
    expect(dialog.get_by_role("option", name=re.compile("JSON formatter"))).to_be_visible()
    search.press("Escape")
    expect(dialog).to_have_count(0)
    expect(trigger).to_be_focused()
    page.keyboard.press("Control+k")
    expect(dialog).to_be_visible()
    search.fill("JSON formatter")
    search.press("Enter")
    expect(page).to_have_url(ORIGIN + "/developer-studio")
    expect(dialog).to_have_count(0)
    trigger.click()
    expect(dialog).to_be_visible()
    dialog.get_by_role("button", name="Recent", exact=True).click()
    expect(dialog.get_by_role("option", name=re.compile("JSON formatter"))).to_be_visible()
    dialog.get_by_role("button", name="Save current page", exact=True).click()
    dialog.get_by_role("button", name="Favorites", exact=True).click()
    expect(dialog.get_by_role("option", name=re.compile("Developer Studio"))).to_be_visible()
    dialog.get_by_role("button", name="Remove current page from favorites").click()
    expect(dialog.get_by_text("No favorites yet. Save the current page below.")).to_be_visible()
    dialog.get_by_role("button", name="Recent", exact=True).click()
    dialog.get_by_role("button", name="Clear recent", exact=True).click()
    expect(dialog.get_by_text("No recent command destinations yet.")).to_be_visible()
    dialog.get_by_role("button", name="Save current page", exact=True).click()
    page.reload()
    trigger.click()
    dialog.get_by_role("button", name="Favorites", exact=True).click()
    expect(dialog.get_by_text("No favorites yet. Save the current page below.")).to_be_visible()
    page.goto(ORIGIN + "/auth")
    expect(trigger).to_have_count(0)


def cybersecurity_presentation(page):
    page.goto(ORIGIN + "/cybersecurity")
    expect(page.locator("main")).to_have_count(1)
    domains = page.get_by_role("region", name="Six connected security domains")
    tools = page.get_by_role("region", name="Security workbenches")
    # Count destination cards separately from in-page group navigation.
    cards = tools.get_by_role("link").and_(tools.locator('a[href^="/"]'))
    group_navigation = tools.get_by_role("navigation", name="Jump to a workbench group", exact=True)
    expect(group_navigation.get_by_role("link")).to_have_count(4)
    expect(domains.get_by_role("link")).to_have_count(6)
    expect(cards).to_have_count(28)
    expect(tools.get_by_text("28 of 28 destinations", exact=True)).to_be_visible()
    expect(page.get_by_text("Responsible testing boundary", exact=True)).to_be_visible()
    assert cards.first.locator("p").first.evaluate("el => parseFloat(getComputedStyle(el).fontSize)") >= 14
    search = page.get_by_role("textbox", name="Search cybersecurity domains and tools")
    assert search.evaluate("el => el.offsetHeight") >= 44
    search.fill("AWS IAM policy review")
    expect(cards).to_have_count(1)
    expect(tools.get_by_role("link", name=re.compile("AWS IAM policy review"))).to_have_attribute("href", "/cybersecurity/aws-iam-policy")
    mode = page.get_by_role("combobox", name="Filter security workbenches by execution type")
    assert mode.evaluate("el => el.offsetHeight") >= 44
    mode.select_option("Deployment-gated")
    expect(cards).to_have_count(0)
    search.clear()
    expect(cards).to_have_count(2)
    mode.select_option("All execution types")
    expect(cards).to_have_count(28)
    for region in [domains, tools]:
        assert region.evaluate("""el => [...el.querySelectorAll('a')].every(link => {
          const r = link.getBoundingClientRect();
          return r.left >= -1 && r.right <= innerWidth + 1;
        })"""), "Cybersecurity cards must fit the viewport"


def home_task_finder(page):
    page.goto(ORIGIN + "/")
    expect(page.get_by_role("heading", name="Build beyond the ordinary.")).to_be_visible()
    expect(page.locator("main")).to_have_count(1)
    expect(page.get_by_role("heading", name="More ways to move forward.")).to_be_visible()
    for name, route in [("Learning Observatory", "/education/study-paths"), ("Experimental Labs", "/labs"), ("Professional Services", "/services-hub")]:
        expect(page.get_by_role("region", name="More ways to move forward.").get_by_role("link", name=re.compile(name))).to_have_attribute("href", route)
    scene = page.get_by_role("navigation", name="Explore the six Eternyx worlds")
    expect(scene).to_be_visible()
    expect(scene.locator(".universe-map__node")).to_have_count(6)
    expect(scene.locator(".universe-map__core")).to_have_attribute("href", "/explore")
    track = scene.locator(".universe-map__satellite")
    assert track.evaluate("el => getComputedStyle(el).animationName") == "none"
    page.emulate_media(reduced_motion="no-preference")
    try:
        page.reload()
        expect(scene).to_be_visible()
        scene.scroll_into_view_if_needed()
        page.wait_for_function("""() => {
          const track = document.querySelector('.universe-map__satellite');
          if (!track) return false;
          const style = getComputedStyle(track);
          return style.animationName === 'universe-orbit-spin' &&
            style.animationIterationCount === 'infinite' && style.animationPlayState === 'running' &&
            parseFloat(style.animationDuration) >= 36;
        }""")
        assert track.evaluate("""async el => {
          const first = getComputedStyle(el).transform;
          await new Promise(resolve => setTimeout(resolve, 160));
          return getComputedStyle(el).transform !== first;
        }"""), "Orbital motion must actually advance"
    finally:
        page.emulate_media(reduced_motion="reduce")
        page.reload()
    expect(scene).to_be_visible()
    assert track.evaluate("el => getComputedStyle(el).animationName") == "none"
    assert scene.evaluate("""el => {
      const bounds = el.getBoundingClientRect();
      return [...el.querySelectorAll('.universe-map__node')].every(node => {
        const r = node.getBoundingClientRect();
        return r.left >= bounds.left - 1 && r.right <= bounds.right + 1 && r.top >= bounds.top - 1 && r.bottom <= bounds.bottom + 1;
      });
    }"""), "Universe navigation nodes must fit inside the map"
    if page.viewport_size["width"] < 640:
        assert scene.locator(".universe-map__node").first.evaluate("(el) => parseFloat(getComputedStyle(el).fontSize)") >= 12
    field = page.get_by_role("searchbox", name="Describe your task", exact=True)
    suggestions = page.locator("#home-task-results")
    field.fill("Can you check my domain please?")
    field.press("Enter")
    expect(suggestions.get_by_role("link", name="Check a domain’s DNS")).to_have_attribute("href", "/cybersecurity/dns")
    page.get_by_role("button", name="Make a video", exact=True).click()
    expect(suggestions.get_by_text("browser-based V33 model", exact=False)).to_be_visible()
    expect(suggestions.get_by_role("link", name=re.compile("Open Video Studio"))).to_have_attribute("href", "/ai-arsenal/video")
    field.fill("zzzqqq")
    field.press("Enter")
    expect(suggestions.get_by_role("link", name=re.compile("Browse all worlds"))).to_be_visible()
    page.get_by_role("button", name="Clear task search and suggestions", exact=True).click()
    expect(field).to_have_value("")
    expect(suggestions.get_by_role("link", name=re.compile("Browse all worlds"))).to_have_count(0)
    expect(page.locator("#pillars h3")).to_have_count(6)
    page.get_by_role("button", name="Learn something").click()
    expect(page).to_have_url(ORIGIN + "/")
    education_link = suggestions.get_by_role("link", name="Explore education")
    expect(education_link).to_have_attribute("href", "/education")
    education_link.click()
    expect(page).to_have_url(ORIGIN + "/education")


def ai_arsenal_presentation(page):
    page.goto(ORIGIN + "/ai-arsenal")
    expect(page.get_by_role("heading", name="AI Arsenal", exact=True)).to_be_visible()
    directory = page.get_by_role("region", name="Eight AI studios")
    routes = {
        "AI Video Studio": "video", "AI Image Studio": "image",
        "AI Writing Studio": "writing", "AI Audio Studio": "audio",
        "AI Coding Studio": "coding", "AI Document Intelligence": "documents",
        "AI Research Studio": "research", "AI Agents Studio": "agents",
    }
    for title, path in routes.items():
        expect(directory.get_by_role("heading", name=title, exact=True)).to_be_visible()
        link = directory.get_by_role("link", name="Open " + title, exact=True)
        expect(link).to_have_attribute("href", "/ai-arsenal/" + path)
        assert link.evaluate("el => el.offsetHeight >= 44")
        assert link.evaluate("""el => {
            const r = el.getBoundingClientRect();
            return r.left >= -1 && r.right <= innerWidth + 1;
        }""")
    expect(directory.get_by_text("in-browser Eternyx V33 model", exact=False)).to_be_visible()
    expect(directory.get_by_text("Planned · not available", exact=True)).to_be_visible()
    expect(page.get_by_role("link", name="Open ETERNYX AI")).to_have_attribute("href", "/eternyx-ai")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def education_presentation(page):
    page.goto(ORIGIN + "/education")
    expect(page.get_by_role("heading", name="Education Hub", exact=True)).to_be_visible()
    for name, route in [("Open Study Paths", "/education/study-paths"), ("Open Practice Workspace", "/education/practice")]:
        link = page.get_by_role("link", name=name, exact=True)
        expect(link).to_have_attribute("href", route)
        assert link.evaluate("el => el.offsetHeight >= 44")
        assert link.evaluate("el => { const r=el.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }")
    page.get_by_role("link", name="Open Practice Workspace", exact=True).click()
    expect(page.get_by_role("heading", name="Learner Practice Workspace")).to_be_visible()
    expect(page.get_by_text("No account required. Your worksheet and answers are never uploaded", exact=False)).to_be_visible()
    choose = page.get_by_role("button", name="Choose practice JSON", exact=True)
    assert choose.evaluate("el => el.offsetHeight >= 44")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")
    page.get_by_role("link", name="Education Hub", exact=True).click()
    page.get_by_role("link", name="Open Study Paths", exact=True).click()
    expect(page.get_by_role("heading", name="Study Paths", exact=True)).to_be_visible()
    expect(page.get_by_text("No fabricated lesson library", exact=False)).to_be_visible()
    author = page.get_by_role("button", name="Create lesson pack", exact=True)
    assert author.evaluate("el => el.offsetHeight >= 44")
    author.click()
    expect(author).to_have_attribute("aria-pressed", "true")
    expect(page.get_by_role("button", name="Open this path for study")).to_be_disabled()
    page.get_by_label("Path title", exact=True).fill("Local browser acceptance")
    expect(page.get_by_label("Path title", exact=True)).to_have_value("Local browser acceptance")
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth + 1")


def domain_check(page):
    def dns(route):
        assert route.request.post_data_json == {"domain": "example.com"}
        route.fulfill(json={"success": True, "domain": "example.com", "dns_records": 9, "nameservers": 2})
    page.route("**/functions/v1/dns-analyzer", dns)
    page.goto(ORIGIN + "/")
    page.get_by_role("button", name="Check my domain").click()
    page.get_by_role("link", name="Check a domain’s DNS").click()
    page.get_by_label("Domain name").fill("example.com")
    page.get_by_role("button", name="Check DNS").click()
    summary = "example.com · 9 DNS records observed · 2 nameservers observed."
    expect(page.get_by_text(summary)).to_be_visible()
    submitted = []
    def explain(route):
        payload = route.request.post_data_json
        assert payload["sessionId"] is None
        submitted.append(payload["message"])
        route.fulfill(json={"success": True, "sessionId": "00000000-0000-4000-8000-000000000003", "response": "These counts describe the lookup."})
    page.route("**/functions/v1/eternyx-ai-chat", explain)
    page.get_by_role("button", name="Explain with Eternyx AI").click()
    draft = page.get_by_role("textbox", name="Message to Eternyx AI")
    expect(draft).to_have_value(re.compile(re.escape(summary)))
    assert not submitted
    prompt = draft.input_value() + " Explain nameservers first."
    draft.fill(prompt)
    page.once("dialog", lambda dialog: dialog.accept())
    page.get_by_role("button", name="Send message").click()
    expect(page.get_by_text("These counts describe the lookup.", exact=True)).to_be_visible()
    assert submitted == [prompt]


def exercise(case_id, action, width, height):
    try:
        action()
    except Exception:
        results.append({"case": case_id, "viewport": f"{width}x{height}", "result": "failed"})
        raise
    results.append({"case": case_id, "viewport": f"{width}x{height}", "result": "passed"})

try:
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="chrome")
        try:
            for width, height in [(390, 844), (1440, 900)]:
                context = browser.new_context(viewport={"width": width, "height": height}, reduced_motion="reduce")
                try:
                    page = context.new_page()
                    exercise("homepage-presence-mocked", lambda: presence(page), width, height)
                    exercise("navigation-terminal", lambda: navigation_terminal(page), width, height)
                    exercise("design-foundation", lambda: design_foundation(page), width, height)
                    exercise("shared-readability", lambda: shared_readability(page), width, height)
                    exercise("auth-presentation", lambda: auth_presentation(page), width, height)
                    exercise("universe-command-search", lambda: universe_command_search(page), width, height)
                    exercise("home-task-finder", lambda: home_task_finder(page), width, height)
                    exercise("cybersecurity-presentation", lambda: cybersecurity_presentation(page), width, height)
                    exercise("ai-arsenal-presentation", lambda: ai_arsenal_presentation(page), width, height)
                    exercise("education-presentation", lambda: education_presentation(page), width, height)
                    exercise("device-scratchpad", lambda: workspace(page), width, height)
                    exercise("clean-list", lambda: automation(page, width < 768), width, height)
                    exercise("explore-github-mocked", lambda: explore_and_inspect(page), width, height)
                    exercise("explore-registry-filters", lambda: explore_filters(page), width, height)
                    exercise("subscription-presentation", lambda: subscription_presentation(page), width, height)
                    exercise("json-format", lambda: developer_json(page), width, height)
                    exercise("utf8-base64", lambda: developer_base64(page), width, height)
                    exercise("uri-encoding", lambda: developer_url(page), width, height)
                    exercise("uuid-generation", lambda: developer_uuid(page), width, height)
                    exercise("jwt-inspection", lambda: developer_jwt(page), width, height)
                    exercise("video-storyboard", lambda: storyboard(page), width, height)
                    exercise("settings-palette", lambda: settings_palette(page), width, height)
                    exercise("home-domain-check-mocked", lambda: domain_check(page), width, height)
                    exercise("document-search", lambda: document_search(page), width, height)
                    exercise("chat-mocked-backend", lambda: chat(page), width, height)
                    print(f"Passed 25 preview journeys at {width} × {height}", flush=True)
                finally:
                    context.close()
        finally:
            browser.close()
finally:
    # Write partial evidence on failure, too. Avoid screenshots or sensitive
    # fixture data; artifacts contain only case IDs, viewport and result.
    report_path.parent.mkdir(parents=True, exist_ok=True)
    report_path.write_text(json.dumps({
        "environment": "local Vite preview (not production)",
        "browser": "Chrome",
        "external_api_note": "GitHub and authenticated AI responses are test fixtures, not live provider checks",
        "production_verified": False,
        "commit": os.environ.get("GITHUB_SHA", "local-unknown"),
        "cases": results,
    }, indent=2) + "\n", encoding="utf-8")
