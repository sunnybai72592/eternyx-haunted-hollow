"""Exercise the Studio route and pass real browser downloads to the V29 validator."""
import json
import subprocess
from pathlib import Path
import sys

from playwright.sync_api import expect, sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "gpu-worker"))
from generate_refined_image_animation import controls

PLAN = {
    "seconds": 16,
    "camera_strength": 0,
    "subjects": [{"box": [25, 22, 36, 30], "foreground": [[40, 32]],
                  "background": [], "edge_weight": 12, "motion_strength": 0.45}],
    "motion_plan": {
        "prompt": "blue circle left and red triangle right steady on horizontal high small bright solid",
        "seed": 5, "timings": ["early", "late"], "interaction": "yield",
        "shots": [{"frames": 480, "camera": camera, "light_motion": "constant",
                   "transition": "cut", "transition_frames": 0} for camera in ("locked", "pan")],
    },
}


def check(browser, width, movie):
    job_id = "00000000-0000-4000-8000-000000000002"
    owner_id = "00000000-0000-4000-8000-000000000001"
    output_path = f"/ai-generation-outputs/{owner_id}/{job_id}/output.mp4"
    attempts = []
    context = browser.new_context(viewport={"width": width, "height": 850}, service_workers="block")
    try:
        # Use a synthetic local session. No external request may leave this context.
        context.add_init_script("""if (location.origin === 'http://127.0.0.1:4173') {
          const user = {id:'00000000-0000-4000-8000-000000000001', aud:'authenticated',
            role:'authenticated', app_metadata:{}, user_metadata:{}};
          const exp = Math.floor(Date.now()/1000) + 3600;
          const token = [btoa('{"alg":"HS256"}'), btoa(JSON.stringify({sub:user.id,exp})), 'test'].join('.');
          localStorage.setItem('sb-127-auth-token', JSON.stringify({access_token:token,token_type:'bearer',
            refresh_token:'local-test', expires_at:exp, expires_in:3600, user}));
        }""")

        def route(request):
            url = request.request.url
            if url.startswith("http://127.0.0.1:4173/"):
                request.continue_()
            elif url == "http://127.0.0.1:54321/functions/v1/ai-generation-job-status":
                request.fulfill(json={"job": {"id": job_id, "status": "succeeded",
                    "featureKey": "ai.video.image_to_video", "attemptCount": 1, "maxAttempts": 1,
                    "createdAt": "2026-11-30", "updatedAt": "2026-11-30", "availableAt": "2026-11-30",
                    "startedAt": None, "completedAt": "2026-11-30", "failureCode": None}})
            elif url.startswith("http://127.0.0.1:54321/storage/v1/object/"):
                assert url.endswith(output_path)
                assert request.request.headers.get("authorization", "").startswith("Bearer ")
                attempts.append(url)
                if len(attempts) == 1:
                    request.fulfill(status=403, json={"message": "denied"})
                else:
                    request.fulfill(content_type="video/mp4", body=movie)
            elif url.startswith("http://127.0.0.1:54321/"):
                request.fulfill(status=200, content_type="application/json", body="[]",
                                headers={"Access-Control-Allow-Origin": "*"})
            else:
                request.abort()

        context.route("**/*", route)
        page = context.new_page()
        page.goto("http://127.0.0.1:4173/ai-arsenal/video", wait_until="domcontentloaded")
        section = page.get_by_role("region", name="CPU animation duration")
        upload = section.get_by_label("Animation plan")
        def choose(data):
            upload.set_input_files({"name": "plan.json", "mimeType": "application/json", "buffer": data})

        choose(json.dumps(PLAN).encode())
        duration = section.get_by_role("combobox")
        link = section.get_by_role("link", name="Download render plan")
        for seconds in (16, 30, 60):
            duration.select_option(str(seconds))
            with page.expect_download() as pending:
                link.click()
            download = pending.value
            assert download.suggested_filename == f"animation-{seconds}s.json"
            received = json.loads(download.path().read_bytes())
            assert received == {**PLAN, "seconds": seconds}
            controls(received)
            print(f"PASS {width}px: downloaded and validated {seconds}s", flush=True)
        for invalid in (b"{", b" " * 32769):
            choose(invalid)
            expect(section.get_by_role("alert")).to_be_visible()
            expect(link).to_have_count(0)
        choose(json.dumps(PLAN).encode())
        expect(link).to_be_visible()

        page.get_by_label("AI job ID").fill(job_id)
        page.get_by_role("button", name="Check status").click()
        output = page.get_by_role("region", name="Completed video")
        load = output.get_by_role("button", name="Load private MP4")
        load.click()
        expect(output.get_by_role("alert")).to_be_visible()
        expect(output.get_by_role("link")).to_have_count(0)
        load.click()
        with page.expect_download() as pending:
            output.get_by_role("link", name="Download MP4").click()
        assert pending.value.path().read_bytes() == movie
        assert pending.value.suggested_filename == f"eternyx-{job_id}.mp4"
        assert len(attempts) == 2
        page.get_by_label("AI job ID").fill("")
        expect(output).to_have_count(0)
        print(f"PASS {width}px: denied output, retry and byte-exact private MP4 download")
    finally:
        context.close()


if __name__ == "__main__":
    controls(PLAN)
    movie = subprocess.check_output(["ffmpeg", "-v", "error", "-f", "lavfi", "-i",
        "color=c=blue:s=32x32:r=16", "-t", "1", "-c:v", "libx264", "-movflags",
        "frag_keyframe+empty_moov", "-f", "mp4", "pipe:1"], timeout=30)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch()
        try:
            for width in (390, 1280):
                check(browser, width, movie)
        finally:
            browser.close()
