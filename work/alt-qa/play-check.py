"""Renderer regression test, with a launcher-provided local test profile.
Uses Chromium input delivery. This does not emulate a Windows system menu."""
import sys
import time
from playwright.sync_api import sync_playwright

port = int(sys.argv[1]) if len(sys.argv) > 1 else 9396
with sync_playwright() as pw:
    app = pw.chromium.connect_over_cdp(f'http://127.0.0.1:{port}')
    page = app.contexts[0].pages[0]
    page.set_default_timeout(20000)
    js_errors = []
    page.on('pageerror', lambda e: js_errors.append(str(e)))
    keys = page.keyboard
    def click(name):
        page.locator('#' + name).click()
    def visible(name, value=True):
        page.wait_for_selector('#' + name, state='visible' if value else 'hidden')
    def keyslot(action):
        return page.locator(f'[data-bind="{action}"][data-slot="0"]')
    def bind(action, key):
        keyslot(action).click()
        keys.press(key)
    def assigned():
        assert keyslot('sprint').inner_text() == 'Alt'
        assert keyslot('scoreboard').inner_text() == 'Space'
        assert keyslot('jump').inner_text() == 'Tab'
        saved = page.evaluate('JSON.parse(localStorage["blockline-bindings-v1"])')
        assert [saved[k][0] for k in ('sprint','scoreboard','jump')] == ['AltLeft','Space','Tab']
    def fullscreen():
        return page.locator('#fullscreen').get_attribute('title')
    def toggle():
        old = fullscreen()
        keys.press('Alt+Enter')
        for _ in range(50):
            page.wait_for_timeout(100)
            if fullscreen() != old:
                page.wait_for_timeout(400)
                return
        raise AssertionError(('Fullscreen did not switch',old))
    visible('exitGame')
    assert page.url == 'blockline://game/'
    page.bring_to_front()
    original = fullscreen()
    toggle()
    toggle()
    assert fullscreen() == original
    print('PASS  Alt+Enter entered and restored window mode', flush=True)
    click('controls')
    click('resetBindings')
    bind('sprint', 'AltLeft')
    bind('scoreboard', 'Space')
    assigned()
    click('done')
    page.reload()
    visible('exitGame')
    click('controls')
    assigned()
    click('done')
    print('PASS  Alt = sprint, Space = scoreboard, Tab = jump persisted after reload', flush=True)

    # Read the actual onscreen result of holding sprint / scoreboard. No game
    # internals, input injection into app code or debug build is required.
    page.evaluate("""() => {
        const c = document.getElementById('hud').getContext('2d');
        const clear = c.clearRect, text = c.fillText;
        window.hudProbe = {frame: 0, board: false, sprint: null};
        c.clearRect = function(...args) {
            window.hudProbe = {frame: hudProbe.frame + 1, board: false, sprint: null};
            return clear.apply(this,args);
        };
        c.fillText = function(line,...args) {
            if(line === 'ELIMS') hudProbe.board = true;
            if(typeof line === 'string') {
                if(line.includes('SLIDE') && line.includes('JUMP')) hudProbe.sprint = true;
                if(line.includes('SPRINT') && line.includes('MOVE')) hudProbe.sprint = false;
            }
            return text.call(this,line,...args);
        };
    }""")
    def hud(board, sprint=None):
        frame = page.evaluate('hudProbe.frame')
        end = time.monotonic() + 10
        while time.monotonic() < end:
            state = page.evaluate('({...hudProbe, menu:!document.querySelector("#cover").hidden})')
            assert not state['menu'], ('Unexpected menu', state)
            if state['frame'] > frame and state['board'] == board and (sprint is None or state['sprint'] == sprint):
                return
            page.wait_for_timeout(25)
        raise AssertionError(('Unexpected HUD', state, 'wanted', board, sprint))
    click('deploy')
    visible('home', False)
    visible('wait', False)
    if page.is_visible('#resume'):
        click('resume')
    keys.down('w')
    keys.down('AltLeft')
    keys.down('Space')
    hud(True, True)
    keys.up('AltLeft')
    hud(True, False)
    keys.up('Space')
    keys.up('w')
    hud(False)
    print('PASS  Both actions appeared on the HUD. Releasing Alt ended sprint while Space stayed active', flush=True)
    keys.down('Space')
    keys.down('AltLeft')
    hud(True)
    keys.up('Space')
    hud(False)
    keys.down('Space')
    keys.down('Space')  # repeat
    hud(True)
    keys.up('Space')
    hud(False)
    keys.up('AltLeft')
    print('PASS  Space first, release Space first, press again and repeat without sticking', flush=True)
    keys.press('p')
    visible('resume')
    click('showControls')
    assigned()
    click('resetBindings')
    bind('crouch', 'AltLeft')
    assert keyslot('jump').inner_text() == 'Space'
    click('done')
    click('resume')
    visible('cover',False)
    keys.down('AltLeft')
    keys.press('Space')
    keys.up('AltLeft')
    hud(False)
    keys.press('p')
    visible('resume')
    click('leave')
    click('quit')
    visible('exitGame')
    assert not js_errors, js_errors
    print('PASS  Pause, remap Alt to slide, resume, Alt+Space with default jump, return to menu', flush=True)
    click('exitGame')
    try:
        click('exitNow')
    except Exception as exc:
        if 'closed' not in str(exc):
            raise
