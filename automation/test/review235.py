"""Verify actual foreground timers. No RPC, browser extension, keys or transfers."""
from pathlib import Path
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv('CHROME'))
    for width, height in [(390, 844), (768, 1024), (1440, 900)]:
        page = browser.new_page(viewport={"width": width, "height": height})
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.route("**/*", lambda r: r.continue_() if r.request.url.startswith("file:") else r.abort())
        page.clock.install()
        page.goto((Path(__file__).resolve().parents[2] / "index.html").as_uri())
        for action, seconds in [('Atomic swap', 60), ('Position reconciliation', 180), ('Exact approval', 180)]:
            page.evaluate("""([action,ms]) => {
              window.outcome = null
              TxReview.ask({title:'Review transaction', rows:{Action:action},visual:true,
                renewable:true, expires:Date.now()+ms, valid:()=>true}).then(x=>{window.outcome=x})
            }""", [action, seconds * 1000])
            confirm = page.locator("#txConfirm")
            clock = page.locator("#txClock")
            assert confirm.is_visible() and confirm.is_enabled()
            page.clock.fast_forward(35000)
            assert confirm.is_enabled() and 'evidence rechecked' in clock.text_content()
            page.clock.fast_forward((seconds - 36)*1000)
            assert confirm.is_enabled()
            page.clock.fast_forward(1500)
            assert not confirm.is_enabled() and 'Review expired' in clock.text_content()
            page.locator("#txCancel").click()
            assert page.evaluate('window.outcome') is False
        assert not errors, errors
        page.close()
        print("PASS · review deadlines and cancellation", width)
    browser.close()
