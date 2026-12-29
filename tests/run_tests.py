"""Run all tests: python3 tests/run_tests.py
Uses the installed Firefox, hidden, with its own profile in tests/.tmp. Needs no packages.
"""
import base64, functools, http.server, json, os, pathlib, shutil, socket, subprocess, sys, threading, time

ROOT = pathlib.Path(__file__).resolve().parent.parent
TMP = ROOT / "tests" / ".tmp"
FIREFOX = "/Applications/Firefox.app/Contents/MacOS/firefox"
PART = sys.argv[1] if len(sys.argv) > 1 else None  # "app" or "layout"; without it both run side by side
RUN = TMP / (time.strftime("run-%H%M%S-") + str(PART))
ELEMENT = "element-6066-11e4-a52e-4f735466cecf"
results = []

def check(name, ok, info=""):
    results.append(bool(ok))
    print(("ok    " if ok else "FAIL  ") + name + ("" if ok else f"   {info}"), flush=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    sw_suffix = b""
    def log_message(self, *a): pass
    def do_GET(self):  # lets a test serve a "new version" of sw.js without touching the file
        if self.path.split("?")[0] == "/docs/sw.js" and self.sw_suffix:
            body = (ROOT / "docs/sw.js").read_bytes().replace(b"const VERSION = '", b"const VERSION = '" + self.sw_suffix)
            self.send_response(200); self.send_header("Content-Type", "text/javascript")
            self.send_header("Content-Length", str(len(body))); self.end_headers(); self.wfile.write(body)
        else: super().do_GET()

def serve(port=0):
    server = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Quiet, directory=str(ROOT)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server

def free_port():
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0)); return s.getsockname()[1]

class Browser:
    """Minimal client for Firefox's built-in remote control protocol (Marionette)."""
    def __init__(self):
        profile = RUN / "profile"; profile.mkdir(parents=True, exist_ok=True)
        port = free_port()
        prefs = {"marionette.port": port, "datareporting.policy.dataSubmissionEnabled": False, "app.update.enabled": False,
                 "browser.shell.checkDefaultBrowser": False, "network.captive-portal-service.enabled": False,
                 "network.connectivity-service.enabled": False, "toolkit.telemetry.enabled": False,
                 "app.normandy.enabled": False, "browser.safebrowsing.update.enabled": False,
                 "services.settings.server": "data:,", "extensions.update.enabled": False,
                 "browser.download.folderList": 2, "browser.download.dir": str(RUN), "dom.webshare.enabled": False}
        (profile / "user.js").write_text("".join(f"user_pref({json.dumps(k)}, {json.dumps(v)});\n" for k, v in prefs.items()))
        self.log = open(RUN / "firefox.log", "w")
        self.proc = subprocess.Popen([FIREFOX, "--headless", "--no-remote", "--marionette", "--profile", str(profile)],
                                     stdout=self.log, stderr=subprocess.STDOUT,
                                     env={**os.environ, "MOZ_REMOTE_ALLOW_SYSTEM_ACCESS": "1"})
        for _ in range(120):
            try: self.sock = socket.create_connection(("127.0.0.1", port), 1); break
            except OSError: time.sleep(.25)
        else: raise RuntimeError("Firefox did not start")
        self.sock.settimeout(40); self.buf = b""; self.n = 0
        self._read()
        self.cmd("WebDriver:NewSession", {})
        self.cmd("WebDriver:SetTimeouts", {"script": 15000, "implicit": 0, "pageLoad": 20000})
    def _read(self):
        while b":" not in self.buf: self.buf += self.sock.recv(65536)
        size, self.buf = self.buf.split(b":", 1); size = int(size)
        while len(self.buf) < size: self.buf += self.sock.recv(65536)
        msg, self.buf = self.buf[:size], self.buf[size:]
        return json.loads(msg)
    def cmd(self, name, params=None):
        self.n += 1
        data = json.dumps([0, self.n, name, params or {}]).encode()
        self.sock.sendall(str(len(data)).encode() + b":" + data)
        _, _, err, res = self._read()
        if err: raise RuntimeError(f"{name}: {err.get('message')}")
        return res
    def go(self, url): self.cmd("WebDriver:Navigate", {"url": url})
    def js(self, script, *args): return self.cmd("WebDriver:ExecuteScript", {"script": script, "args": list(args)})["value"]
    def js_async(self, script, *args):
        return self.cmd("WebDriver:ExecuteAsyncScript", {"script": "const done = arguments[arguments.length-1];" + script, "args": list(args)})["value"]
    def wait(self, script, what=""):
        for _ in range(80):
            try:
                v = self.js("return " + script)
                if v: return v
            except RuntimeError: pass
            time.sleep(.1)
        raise RuntimeError("Timed out waiting for " + (what or script))
    def find(self, css): return self.cmd("WebDriver:FindElement", {"using": "css selector", "value": css})["value"][ELEMENT]
    def click(self, css): self.cmd("WebDriver:ElementClick", {"id": self.find(css)})
    def type(self, css, text, clear=True):
        el = self.find(css)
        if clear: self.js("arguments[0].select && arguments[0].select()", {ELEMENT: el})
        self.cmd("WebDriver:ElementSendKeys", {"id": el, "text": text})
    def text(self, css): return self.js("return document.querySelector(arguments[0])?.innerText ?? null", css)
    def shot(self, name):
        (RUN / f"{name}.png").write_bytes(base64.b64decode(self.cmd("WebDriver:TakeScreenshot", {"full": False})["value"]))
    def close(self):
        try: self.cmd("Marionette:Quit", {"flags": ["eForceQuit"]})
        except Exception: pass
        try: self.proc.wait(15)
        except subprocess.TimeoutExpired: self.proc.terminate(); self.proc.wait(10)
        self.log.close()
        shutil.rmtree(RUN / "profile", ignore_errors=True)  # only this run's own temporary profile

READ_DB = """const r = indexedDB.open('gym-tracker'); r.onsuccess = () => { const db = r.result, out = {};
 const tx = db.transaction(['exercises','logs','meta']); for (const s of ['exercises','logs','meta']) {
 const q = tx.objectStore(s).getAll(); q.onsuccess = () => out[s] = q.result; } tx.oncomplete = () => { db.close(); done(out); }; };"""

def part(ex, css): return f'[data-exercise="{ex}"] {css}'
def set_button(ex, i): return part(ex, f".set:nth-child({i})")

def main():
    RUN.mkdir(parents=True)
    server = serve(); port = server.server_address[1]
    base = f"http://127.0.0.1:{port}"; app = base + "/docs/"
    b = Browser()
    def load():
        b.go(app); b.wait("document.documentElement.dataset.ready === 'true'")
        b.js("window.csp = []; document.addEventListener('securitypolicyviolation', e => window.csp.push(e.violatedDirective))")
    def view(name): b.click(f'#nav [data-view="{name}"]')
    def tap_set(ex, i, pressed="true"):
        b.click(set_button(ex, i))
        got = b.js("return document.querySelector(arguments[0]).getAttribute('aria-pressed')", set_button(ex, i))
        if got != pressed: raise RuntimeError(f"set {i} of {ex}: pressed is {got}")
    def day(ex, today=True):
        time.sleep(.3)
        logs = [l for l in b.js_async(READ_DB)["logs"] if l["exerciseId"] == ex and (l["date"] != "2026-12-01") == today]
        return logs[0] if logs else None
    try:
        if PART == "app":
            b.go(base + "/tests/unit.html")
            unit = json.loads(b.wait("document.getElementById('out').textContent", "unit tests"))
            check(f"{unit['count']} logic checks", not unit["failures"], unit["failures"])

            load()
            names = b.js("return [...document.querySelectorAll('[data-exercise] h2')].map(e => e.textContent)")
            check("set A shows its exercises", names == ["Squats", "Deadlift", "Overhead press"], names)
            b.click('.segmented [data-value="B"]')
            names = b.js("return [...document.querySelectorAll('[data-exercise] h2')].map(e => e.textContent)")
            check("set B shows its exercises, face pulls after bench", names == ["Bench press", "Face pulls", "Lat pulls", "Rowing"], names)
            b.click('.segmented [data-value="A"]')

            pics = b.js("return [...document.querySelectorAll('.frames')].map(e => e.getAttribute('aria-label') + e.querySelectorAll('svg').length)")
            check("each exercise shows a start and end picture", len(pics) == 3 and all(x.endswith("position2") for x in pics)
                  and pics[2].startswith("Overhead press with dumbbells"), pics)

            # Log an earlier session: decimal comma, then a set in pounds
            b.js("const d = document.getElementById('date'); d.value = '2026-12-01'; d.dispatchEvent(new Event('change'))")
            b.click(set_button("squats", 1))
            check("a set without weight and reps is not counted", day("squats", False) is None and "0 of 3" in b.text(part("squats", ".progress")))
            time.sleep(.7)
            b.type(part("squats", ".weight"), "62,5"); b.type(part("squats", ".reps"), "10")
            tap_set("squats", 1)
            b.click(set_button("squats", 1))
            check("an accidental double tap does not undo the set", len((day("squats", False) or {"sets": []})["sets"]) == 1)
            b.type(part("squats", ".weight"), "135"); b.click(part("squats", ".unit")); b.type(part("squats", ".reps"), "8")
            tap_set("squats", 2)
            sets = day("squats", False)["sets"]
            check("sets stored with entered value, unit and kg", sets[0] == {"value": 62.5, "unit": "kg", "kg": 62.5, "reps": 10}
                  and sets[1]["value"] == 135 and sets[1]["unit"] == "lb" and abs(sets[1]["kg"] - 61.235) < .001, sets)
            b.click(part("squats", '.feel [data-value="easy"]'))
            check("feeling is stored", day("squats", False)["feel"] == "easy")
            check("no advice while sets are still open", "Next time" not in b.text(part("squats", ".feel")), b.text(part("squats", ".feel")))
            tap_set("squats", 3)
            check("easy with all sets done: suggests the next weight", "Next time: go up to 150 lb." in b.text(part("squats", ".feel")), b.text(part("squats", ".feel")))
            time.sleep(.7); tap_set("squats", 3, "false")
            check("tapping a finished set undoes it and keeps the feeling", len(day("squats", False)["sets"]) == 2 and day("squats", False)["feel"] == "easy")
            time.sleep(.7); tap_set("squats", 3); time.sleep(.3)

            # Today: goal, advice, values filled in, counter
            b.click(".note .link")
            check("no rest timer when editing another day", b.js("return document.getElementById('rest').hidden"))
            card = b.text(part("squats", ".goal")) + b.text(part("squats", ".advice"))
            check("last session is the goal, with advice", "62.5 kg × 10, 135 lb (61.2 kg) × 8" in card and "Last time felt easy: go up to 150 lb." in card, card)
            values = lambda ex: b.js("return ['.weight', '.reps', '.unit'].map(c => { const e = document.querySelector(arguments[0]).querySelector(c); return e.value || e.textContent; })", part(ex, ".entry"))
            check("last weight and reps are filled in", values("squats") == ["137.8", "10", "lb"], values("squats"))
            b.click(part("squats", ".unit"))
            check("switching the unit converts a filled-in weight", values("squats") == ["62.5", "10", "kg"], values("squats"))
            b.click(part("squats", ".unit")); view("progress"); view("log"); time.sleep(.2); b.click(part("squats", ".unit"))
            check("still converts after leaving and coming back", values("squats") == ["62.5", "10", "kg"], values("squats"))
            b.type(part("squats", ".reps"), "9"); b.click(part("squats", ".unit"))
            check("still converts after changing only the reps", values("squats") == ["137.8", "9", "lb"], values("squats"))
            b.click(part("squats", ".unit")); b.type(part("squats", ".reps"), "10")
            b.click(part("squats", ".use"))
            check("suggested weight follows the unit and can be taken over", values("squats") == ["67.5", "10", "kg"] and "go up to 67.5 kg" in b.text(part("squats", ".advice")), [values("squats"), b.text(part("squats", ".advice"))])
            b.type(part("squats", ".weight"), "65")
            check("comparison in kg", b.text(part("squats", ".compare")) == "+2.5 kg compared with last time", b.text(part("squats", ".compare")))
            heat = lambda: b.js("return Object.fromEntries([...document.querySelectorAll('.muscles tbody tr')].map(r => [r.cells[0].textContent, r.cells[2].textContent]))")
            check("muscle map shows the full workout", heat().get("Glutes") == "6" and heat().get("Front thighs") == "4.5", heat())
            b.click('#muscles [data-value="done"]')
            check("muscle map is empty before the first set", heat() == {}, heat())
            tap_set("squats", 1); tap_set("squats", 2)
            check("record is shown", b.text(part("squats", ".record")) == "★ New record: 65 kg, before 62.5 kg", b.text(part("squats", ".record")))
            rest = lambda: b.js("const g = i => document.getElementById(i); return [g('rest').hidden, g('rest-time').textContent, g('rest-label').textContent]")
            r = rest(); check("rest timer starts with the exercise's own time", not r[0] and r[1] in ("3:00", "2:59", "2:58") and r[2] == "Rest after Squats", r)
            b.click("#rest-more"); r = rest(); check("30 seconds can be added", r[1].startswith("3:2") or r[1] == "3:30", r)
            check("muscle map follows finished sets", heat() == {"Glutes": "2", "Front thighs": "2", "Inner thighs": "1", "Lower back": "1"}, heat())
            b.js("document.querySelector('[data-muscle=glutes]').dispatchEvent(new MouseEvent('click'))")
            check("tapping a muscle explains it", b.text(".picked") == "Glutes: 2 sets from Squats", b.text(".picked"))
            check("counter shows finished sets", b.text(part("squats", ".progress")) == "2 of 3 sets done", b.text(part("squats", ".progress")))
            b.type(part("deadlift", ".weight"), "abc")
            check("invalid weight is flagged", b.text(part("deadlift", ".compare")) == "Check the weight.")
            b.type(part("deadlift", ".weight"), "100"); time.sleep(.4)
            b.shot("log")

            load()
            check("counter and typed values survive a restart", b.text(part("squats", ".progress")) == "2 of 3 sets done"
                  and values("squats")[0] == "65" and values("deadlift")[0] == "100", [values("squats"), values("deadlift")])
            r = rest(); check("rest timer continues after a restart", not r[0] and r[1][:2] in ("3:", "2:"), r)
            for _ in range(7): b.click("#rest-less") if not b.js("return document.getElementById('rest-less').hidden") else None; time.sleep(.05)
            r = rest(); check("rest timer says when it is over", r[1:] == ["0:00", "Rest is over"], r); b.shot("rest-over")
            b.click("#rest-stop"); check("rest timer can be closed", rest()[0])
            check("typed values are not counted as a set", day("deadlift") is None)
            tap_set("squats", 3)
            check("all sets done and goal met", b.text(part("squats", ".progress")) == "3 of 3 sets done – goal met", b.text(part("squats", ".progress")))
            b.click(part("squats", ".add-set")); tap_set("squats", 4)
            check("an extra set can be added", len(day("squats")["sets"]) == 4)
            time.sleep(.7)
            for i in (1, 2, 3, 4): tap_set("squats", i, "false")
            check("undoing every set removes the entry", day("squats") is None)
            check("undoing the last set stops its rest timer", rest()[0], rest())
            time.sleep(.7); tap_set("squats", 1); tap_set("squats", 2); time.sleep(.3)

            view("exercises")
            b.js("const s = document.querySelector('[data-exercise=\"squats\"] .fields label:nth-child(2) select'); s.value = arguments[0]; s.dispatchEvent(new Event('change'))", "lb")
            time.sleep(.2); view("log")
            b.js("const d = document.getElementById('date'); d.value = '2026-12-02'; d.dispatchEvent(new Event('change'))")
            check("unit set under Exercises is used despite history", values("squats") == ["137.8", "10", "lb"], values("squats"))
            b.click(".note .link")

            view("week")
            week = b.text("#main")
            check("week shows days, sets, records and gaps", "This week" in week and b.js("return document.querySelectorAll('.week-days .trained').length") == 1
                  and "Squats: 65 kg, before 62.5 kg" in week and "No sets yet:" in week and "Lats" in b.text("#week-missed") and "Calves" in week, week)
            check("no week in the future", b.js("return document.getElementById('week-next').disabled"))
            b.click("#week-back"); check("week before is empty", "No workouts in this week" in b.text("#main"), b.text("#main"))
            b.click("#week-next"); b.click("#week-list .link")
            check("a day in the week opens for editing", b.js("return document.getElementById('date').value") == time.strftime("%Y-%m-%d"))

            view("progress")
            best = b.text("#records"); check("personal records", "65 kg" in best and "86.7 kg" in best, best)
            check("chart has one point per session", b.js("return document.querySelectorAll('.chart .dot').length") == 3)  # 2 + marker
            check("table lists the sessions", b.js("return document.querySelectorAll('tbody tr').length") == 2)
            b.click('.segmented [data-value="volume"]')
            vol = b.js("return document.querySelector('tbody tr:last-child .num').textContent")
            check("volume in kg", vol == "1604.8", vol)  # 62.5*10 + 2 * 61.235*8
            check("table shows the feeling", "Felt easy" in b.text("tbody tr:last-child"))
            b.js("const s=document.getElementById('progress-exercise'); s.value='rowing'; s.dispatchEvent(new Event('change'))")
            check("progress without sessions", "No sessions yet" in b.text("#main"))

            view("exercises")
            rename = "const e = document.querySelector('[data-exercise=\"squats\"] input'); e.value = arguments[0]; e.dispatchEvent(new Event('input'))"
            name_in_db = lambda: [e for e in b.js_async(READ_DB)["exercises"] if e["id"] == "squats"][0]["name"]
            b.js(rename, "Renamed"); view("log"); time.sleep(.3)
            check("rename is saved without leaving the field", name_in_db() == "Renamed", name_in_db())
            view("exercises"); b.js(rename, "R"); b.js(rename, ""); time.sleep(.3)
            check("empty name goes back to the original", name_in_db() == "Renamed", name_in_db())
            b.type('[data-exercise="squats"] input', "Front <b>squats</b>\t"); b.click('[data-exercise="deadlift"] .danger')
            b.click("#dialog-ok"); b.wait("!document.querySelector('[data-exercise=\"deadlift\"]')")
            b.click('[data-exercise="squats"] .danger'); b.click("#dialog-ok"); b.wait("document.querySelector('.archived')")
            d = b.js_async(READ_DB)
            sq = [e for e in d["exercises"] if e["id"] == "squats"][0]
            check("rename is plain text; exercise with history is archived, history kept",
                  sq["name"] == "Front <b>squats</b>" and sq["archived"] and len(d["logs"]) == 2 and not b.js("return !!document.querySelector('#main b')"), sq)
            b.click(".archived button"); b.click('[data-add="A"]'); time.sleep(.3)
            check("restore and add exercise", len([e for e in b.js_async(READ_DB)["exercises"] if e["workout"] == "A" and not e["archived"]]) == 3)
            b.js("const s = [...document.querySelectorAll('.editor')].find(e => e.querySelector('input').value === 'New exercise').querySelector('label:last-child select'); s.value = 'rowing'; s.dispatchEvent(new Event('change'))")
            time.sleep(.3)
            check("a picture can be chosen for a new exercise", [e["picture"] for e in b.js_async(READ_DB)["exercises"] if e["name"] == "New exercise"] == ["rowing"])

            # Export, broken import, real import
            view("backup"); b.click("#export"); b.wait("document.getElementById('dialog').open")
            for _ in range(50):
                files = [f for f in RUN.glob("gym-backup-*.json") if f.stat().st_size]
                if files: break
                time.sleep(.1)
            check("export creates a file", files)
            backup = json.loads(files[0].read_text())
            b.click("#dialog-cancel"); time.sleep(.3)
            check("unconfirmed download does not count as a backup", "never" in b.text("#main"))
            before = b.js_async(READ_DB)
            (RUN / "broken.json").write_text(json.dumps({**backup, "logs": [{**backup["logs"][0], "date": "2026-02-30"}]}))
            b.type("#import", str(RUN / "broken.json"), clear=False); b.wait("!document.getElementById('error').hidden")
            check("broken backup is rejected, data unchanged", b.js_async(READ_DB) == before and "Nothing was imported" in b.text("#error"))
            changed = {**backup, "logs": backup["logs"][:1]}
            (RUN / "good.json").write_text(json.dumps(changed))
            b.type("#import", str(RUN / "good.json"), clear=False); b.wait("document.getElementById('dialog').open")
            check("import asks first", b.js_async(READ_DB) == before and "replaces everything" in b.text("#dialog"))
            b.click("#dialog-ok"); b.wait("document.getElementById('toast').textContent === 'Backup imported.'")
            d = b.js_async(READ_DB)
            by_id = lambda x: sorted(x, key=lambda e: e["id"])
            check("import restores the file exactly", d["logs"] == changed["logs"] and by_id(d["exercises"]) == by_id(changed["exercises"]), d)
            check("no Content Security Policy violations in normal use", b.js("return window.csp") == [], b.js("return window.csp"))
            blocked = b.js_async("""const s = document.createElement('script'); s.textContent = 'document.title = "hacked"'; document.body.append(s);
              const i = new Image(); i.src = 'http://127.0.0.1:1/x.png';
              window.fetch('sw.js').then(() => 'open', () => 'blocked').then(f => setTimeout(() => done([document.title, f, [...window.csp]]), 300));""")
            check("policy blocks inline scripts, network requests and foreign images",
                  blocked[0] == "Gym Tracker" and blocked[1] == "blocked" and any("img" in x for x in blocked[2]), blocked)

            # Update and offline
            b.wait("navigator.serviceWorker.controller || (location.reload(), false)", "service worker")
            load()
            Quiet.sw_suffix = b"new-"
            b.js("navigator.serviceWorker.getRegistration().then(r => r.update())")
            b.wait("!document.getElementById('update').hidden", "update banner")
            check("new version waits for a tap", True)
            b.click("#update-now"); time.sleep(1.5); b.wait("document.documentElement.dataset.ready === 'true'")
            keys = b.js_async("caches.keys().then(done)")
            check("update replaces the old copy", len(keys) == 1 and "new-" in keys[0], keys)
            server.shutdown(); server.server_close()
            load(); check("next workout alternates to set B", b.text('.segmented [aria-pressed="true"]') == "Set B"); view("progress")
            b.js("const s=document.getElementById('progress-exercise'); s.value='squats'; s.dispatchEvent(new Event('change'))")
            check("works offline with data", b.js("return document.querySelectorAll('tbody tr').length") == 1)
            b.go(app + "index.html"); b.wait("document.documentElement.dataset.ready === 'true'")
            check("index.html also works offline", True)
        else:
            # Phone-width layout, with a year of made-up data
            import datetime
            logs = []
            for i in range(24):
                date = (datetime.date(2026, 7, 1) + datetime.timedelta(days=i * 7 + i % 3)).isoformat()
                if date >= datetime.date.today().isoformat(): break
                for ex, start in (("squats", 60), ("bench-press", 45), ("deadlift", 80)):
                    logs.append({"id": f"{date}_{ex}", "date": date, "exerciseId": ex, "updatedAt": 1760000000000 + i,
                                 "sets": [{"value": start + 2.5 * (i // 2) - (5 if i % 7 == 6 else 0), "unit": "kg", "reps": 10 - k} for k in range(3)]})
            ex = [{"id": i, "name": n, "workout": w, "order": o, "unit": "kg", "sets": 3, "archived": False} for o, (i, n, w) in enumerate(
                [("squats", "Squats", "A"), ("deadlift", "Deadlift", "A"), ("overhead-press", "Overhead press", "A"), ("bench-press", "Bench press", "B"),
                 ("face-pulls", "Face pulls", "B"), ("lat-pulls", "Lat pulls", "B"), ("rowing", "Rowing", "B")])]
            (RUN / "demo.json").write_text(json.dumps({"app": "gym-tracker", "schema": 1, "exportedAt": "2026-12-01T10:00:00Z", "exercises": ex, "logs": logs}))
            load(); view("backup"); b.type("#import", str(RUN / "demo.json"), clear=False); b.wait("document.getElementById('dialog').open"); b.click("#dialog-ok"); time.sleep(.6)
            demo = json.loads((RUN / "demo.json").read_text())
            for label, dates, expected in (("new-year", ["2026-12-14", "2026-12-28", "2027-01-04"], ["14 Dec", "21 Dec", "28 Dec", "4 Jan"]),
                                           ("two-years", ["2025-01-10", "2025-09-01", "2026-12-20"], ["Jan 2025", "Sept 2025", "Apr 2026", "Dec 2026"])):
                demo["logs"] = [{"date": d, "exerciseId": "squats", "updatedAt": 1, "sets": [{"value": 60 + 5 * i, "unit": "kg", "reps": 8}]} for i, d in enumerate(dates)]
                (RUN / f"{label}.json").write_text(json.dumps(demo))
                view("backup"); b.type("#import", str(RUN / f"{label}.json"), clear=False); b.wait("document.getElementById('dialog').open"); b.click("#dialog-ok"); time.sleep(.6)
                view("progress"); b.js("const s=document.getElementById('progress-exercise'); s.value='squats'; s.dispatchEvent(new Event('change'))")
                ticks = b.js("return [...document.querySelectorAll('.chart .tick')].map(e => e.textContent).filter(t => /[a-z]/i.test(t))")
                check(f"chart dates are unambiguous ({label})", ticks == expected, ticks)
                b.go(f"{base}/tests/phone.html?320"); b.wait("window.phonesReady", "phone frames"); time.sleep(.5)
                overlap = b.js('''const d = document.querySelectorAll('iframe')[2].contentDocument, s = d.getElementById('progress-exercise');
                  s.value = 'squats'; s.dispatchEvent(new Event('change'));
                  const t = [...d.querySelectorAll('.chart .tick')].filter(e => /[a-z]/i.test(e.textContent)).map(e => e.getBoundingClientRect());
                  return t.length < 3 || t.some((r, i) => i && r.left < t[i-1].right + 4)''')
                check(f"chart dates do not overlap at 320px ({label})", not overlap)
                b.shot(f"chart-{label}"); load()
            view("backup"); b.type("#import", str(RUN / "demo.json"), clear=False); b.wait("document.getElementById('dialog').open"); b.click("#dialog-ok"); time.sleep(.6)
            b.cmd("WebDriver:SetWindowRect", {"width": 2100, "height": 1000})
            b.go(f"{base}/tests/pictures.html"); b.wait("document.querySelectorAll('.picture').length === 7"); b.shot("pictures")
            b.go(f"{base}/tests/phone.html?390&muscles"); b.wait("window.phonesReady", "phone frames"); time.sleep(.3); b.shot("muscles")
            for size in (390, 320):
                b.go(f"{base}/tests/phone.html?{size}"); b.wait("window.phonesReady", "phone frames"); time.sleep(.5)
                over = b.js("return [...document.querySelectorAll('iframe')].map(f => f.contentDocument.documentElement.scrollWidth - f.contentWindow.innerWidth)")
                check(f"no sideways overflow at {size}px", all(o <= 0 for o in over), over)
                b.shot(f"phone-{size}")
            b.cmd("Marionette:SetContext", {"value": "chrome"})
            b.js("Services.prefs.setIntPref('layout.css.prefers-color-scheme.content-override', 0)")
            b.cmd("Marionette:SetContext", {"value": "content"})
            b.go(f"{base}/tests/phone.html?375"); b.wait("window.phonesReady", "phone frames"); time.sleep(.5)
            b.shot("phone-375-dark")
            b.go(f"{base}/tests/phone.html?320&muscles"); b.wait("window.phonesReady", "phone frames"); time.sleep(.3); b.shot("muscles-dark")
            check("version in sw.js is current", subprocess.run([sys.executable, str(ROOT / "tools/set_version.py"), "--check"]).returncode == 0)
    except Exception as err:
        try: b.shot("failure"); print("banner:", b.text("#error"))
        except Exception: pass
        check("test run completed", False, repr(err))
    finally:
        b.close()
    print(f"\n{PART}: {sum(results)} of {len(results)} passed. Screenshots: {RUN.relative_to(ROOT)}")
    sys.exit(0 if all(results) else 1)

if PART:
    main()
else:
    parts = [subprocess.Popen([sys.executable, __file__, p], stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) for p in ("app", "layout")]
    for p in parts: print(p.communicate()[0])
    sys.exit(any(p.returncode for p in parts))
