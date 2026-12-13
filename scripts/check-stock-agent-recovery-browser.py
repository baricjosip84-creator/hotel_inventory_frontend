"""Optional real Chromium storage lifecycle check (not the full React app).
Run with Python Playwright, Chromium and TypeScript available locally.
Uses a disposable browser profile and synthetic opaque request IDs only.
"""
from pathlib import Path
from tempfile import TemporaryDirectory
import os
import shutil
import subprocess
from playwright.sync_api import sync_playwright

root = Path(__file__).resolve().parents[1]
tsc = shutil.which('tsc') or str(root / 'node_modules/.bin/tsc')
with TemporaryDirectory() as work:
    directory = Path(work)
    subprocess.run([tsc, '--ignoreConfig', '--target', 'es2022', '--module', 'es2022', '--lib', 'es2023,dom',
                    '--outDir', str(directory), str(root / 'src/lib/stockAgentRecovery.ts')], check=True)
    (directory / 'index.html').write_text('<!doctype html><title>Recovery storage test</title>', encoding='utf-8')
    # Fulfill a reserved test origin entirely inside Playwright. No live server,
    # network requests or access to any production or internal site.
    url = 'https://agent-recovery.example/'
    def respond(route):
        if route.request.url == url:
            route.fulfill(status=200, content_type='text/html', body=(directory / 'index.html').read_text())
        elif route.request.url == url + 'stockAgentRecovery.js':
            route.fulfill(status=200, content_type='text/javascript', body=(directory / 'stockAgentRecovery.js').read_text())
        else:
            route.fulfill(status=404, body='')
    profile = directory / 'profile'
    count = 0
    def passed(name):
        global count
        count += 1
        print('PASS ' + name, flush=True)
    def initialize(page):
        page.goto(url)
        page.evaluate('''async () => { window.H = await import('/stockAgentRecovery.js');
            window.scope = await H.recoveryScope('fixture-tenant:fixture-user:fixture-session'); }''')
    with sync_playwright() as pw:
        opts = dict(headless=True, args=['--no-sandbox'])
        chromium = os.getenv('CHROMIUM_EXECUTABLE') or shutil.which('chromium')
        if chromium:
            opts['executable_path'] = chromium
        context = pw.chromium.launch_persistent_context(str(profile), **opts)
        context.route(url + '**', respond)
        page = context.pages[0]
        initialize(page)
        req = page.evaluate('''() => { const id = crypto.randomUUID(); H.rememberPending(scope,id); return id; }''')
        assert page.evaluate('''() => H.readRecoveryPointers(scope)[0].state''') == 'pending'
        passed('real Chromium writes opaque pending correlation before submission')
        page.reload()
        page.evaluate('''async () => { window.H = await import('/stockAgentRecovery.js'); window.scope = await H.recoveryScope('fixture-tenant:fixture-user:fixture-session'); }''')
        assert page.evaluate('''() => H.readRecoveryPointers(scope)[0].id''') == req
        passed('real page reload preserves exact pending correlation')
        page.close()
        context.close()
        context = pw.chromium.launch_persistent_context(str(profile), **opts)
        context.route(url + '**', respond)
        page = context.pages[0]
        initialize(page)
        assert page.evaluate('''() => H.readRecoveryPointers(scope)[0].id''') == req
        passed('full Chromium process close and restart preserves exact pending correlation')
        tab = context.new_page()
        initialize(tab)
        assert tab.evaluate('''() => H.readRecoveryPointers(scope)[0].id''') == req
        assert tab.evaluate('''() => { try { H.rememberPending(scope,crypto.randomUUID()); return false; } catch { return true; } }''')
        passed('second browser tab sees pending pointer and blocks another send')
        assert page.evaluate('''async () => { for (const identity of ['fixture-tenant:other-user:fixture-session','other-tenant:fixture-user:fixture-session','fixture-tenant:fixture-user:other-session']) { if(H.readRecoveryPointers(await H.recoveryScope(identity)).length) return false; } return true; }''')
        passed('tenant/user/session scopes isolated in actual browser storage')
        page.evaluate('''id => H.markRecoverySaved(scope,id)''', req)
        assert tab.evaluate('''() => H.readRecoveryPointers(scope)[0].state''') == 'saved'
        passed('confirmed response leaves exact saved pointer visible across tabs')
        tab.evaluate('''() => { localStorage.setItem('unrelated','preserved'); H.clearStockAgentRecovery(); }''')
        assert page.evaluate('''() => H.readRecoveryPointers(scope).length === 0 && localStorage.getItem('unrelated') === 'preserved' ''')
        passed('actual browser cleanup removes only agent pointers across tabs')
        context.close()
    print(f'{count}/{count} actual Chromium storage checks PASS')
