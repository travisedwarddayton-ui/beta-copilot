from playwright.sync_api import sync_playwright
S="/tmp/claude-1000/-home-deathstar/1d4389c5-b70c-4a48-a2f4-3b1de97147af/scratchpad"
CHECKS = []
def has(name, req, sel_or_bool, note=""):
    CHECKS.append((name, req, sel_or_bool, note))

with sync_playwright() as p:
    b=p.chromium.launch()
    ctx=b.new_context(viewport={"width":390,"height":844},
        permissions=["geolocation"], geolocation={"latitude":45.7712,"longitude":4.8902})
    pg=ctx.new_page(); errs=[]; pg.on("pageerror", lambda e: errs.append(str(e)))
    pg.goto("http://localhost:8148/?lang=en", wait_until="load", timeout=20000); pg.wait_for_timeout(3500)

    q = lambda s: pg.query_selector(s) is not None
    n = lambda s: len(pg.query_selector_all(s))
    body = pg.inner_text("body")

    has("R2.3  slack shown",            "R2.3",   "free" in body.lower() or "libre" in body.lower())
    has("R2.2  travel time shown",      "R2.2",   n(".leg-text") > 0)
    has("R2.1  tour order shown",       "R2.1",   n(".stop-seq") > 0)
    has("R1.1  class shown per stop",   "R1.1",   n(".klass") > 0)
    has("R1.2  how late, per stop",     "R1.2",   "behind" in body or "retard" in body)
    has("R3.6  reason on every stop",   "R3.6",   n(".stop .reason") >= n(".stop") - 1)
    has("R3.2  injection reason shown", "R3.2",   "segment" in body.lower())
    has("R3.3  one tap accept",         "R3.3",   q(".stop.injected .accept"))
    has("R3.3  one tap decline",        "R3.3",   q(".stop.injected .decline"))
    # S6.1.4 says the reason is optional, so it must appear after the tap and
    # not before it: declining has to stay one tap. The probe taps.
    declined = False
    dec = pg.query_selector(".stop.injected .decline")
    if dec:
        dec.click(); pg.wait_for_timeout(400)
        declined = pg.query_selector(".why") is not None
    has("R3.3  optional decline reason","R3.3",   declined, "S6.1.4")
    has("S6.1.1 refuse a stop",         "S6.1.1", q(".stop .ghost"))
    has("S6.1.1 move an appointment",   "S6.1.1", q('.chev'))
    has("S6.1.1 add a stop",            "S6.1.1", q(".add-stop, .add-panel"))
    has("S6.1.1 weekly view",           "S6.1.1", q(".view-switch"))
    has("R10.2  calendar of record",    "R10.2",  q(".sync-btn"))
    # X4.a is a state, not a control: it can only be observed with the network
    # pulled, so the probe pulls it rather than looking for it online.
    ctx.set_offline(True)
    pg.reload(wait_until="load"); pg.wait_for_timeout(3000)
    has("X4.a   offline day cached",    "X4.a",   q(".net") and n(".stop") > 0)
    ctx.set_offline(False)
    has("R2.2  navigation handoff",     "R2.2",   q(".nav-day") and q(".stop .nav"))

    print(f"{'REQ':8} {'AFFORDANCE':34} PRESENT")
    print("-"*62)
    ok=miss=0
    for name, req, val, note in CHECKS:
        present = bool(val)
        ok += present; miss += (not present)
        print(f"{req:8} {name.split(" ",2)[-1][:33]:34} {'yes' if present else 'NO'}{('  '+note) if note and not present else ''}")
    print(f"\npresent {ok}   missing {miss}")
    print("page errors:", errs or "none")
    b.close()
