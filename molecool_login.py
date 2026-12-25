"""Sign in to Molecool once, so live_server.py can fetch camera stream tokens with your account.

Molecool's website logs in by QR: the site shows a code, you scan it in the Molecool app (where you are already
signed in), and the web session becomes authenticated. This script does that from the terminal:

    uv run --with qrcode --with pillow molecool_login.py

It prints a QR in the terminal (and writes cctv_raw/molecool_qr.png). Scan it with the Molecool app. When the app
approves, the session cookies are saved to SESSION below (in your user folder, never in the project), and
live_server.py picks them up.

Molecool drops a session that is not used for 24 hours; every request starts the 24 hours again. The map's server asks
every 50 min while it runs. For the days the map stays closed, on a Mac this script also sets up a small background job
(launchd) that asks for one page every KEEP_EVERY_S, and when the Mac wakes. To remove that job:

    uv run molecool_login.py --remove-check

Only Molecool is contacted. Nothing is sent anywhere else.
"""
import http.cookiejar as C
import json
import os
import plistlib
import re
import subprocess
import sys
import time
import urllib.request as U
from html import unescape
from pathlib import Path

import net

UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36"
BASE = "https://molecool.id"
QR_PNG = Path(__file__).parent / "cctv_raw" / "molecool_qr.png"
# The session is outside the project because macOS keeps background jobs out of the Desktop and Documents folders. It is a
# cookies.txt file, which both Python and curl (the background job) read and write.
APP_DIR = (Path.home() / "Library" / "Application Support" if sys.platform == "darwin"
           else Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".local" / "share")) / "transjakarta-live"
SESSION = APP_DIR / "molecool_cookies.txt"
KEEP_JOB = "local.transjakarta-live.molecool"
KEEP_PLIST = Path.home() / "Library" / "LaunchAgents" / f"{KEEP_JOB}.plist"
KEEP_EVERY_S = 4 * 3600

jar = C.MozillaCookieJar()
op = net.opener(U.HTTPCookieProcessor(jar))


def req(url, data=None, headers=None):
    r = U.Request(url, data=data, headers=headers or {})
    r.add_header("User-Agent", UA)
    return op.open(r, timeout=25)


def save_session(cookies):
    """Write the cookies to SESSION in one step, readable only by this user."""
    SESSION.parent.mkdir(parents=True, exist_ok=True)
    tmp = SESSION.with_suffix(".tmp")
    cookies.save(str(tmp), ignore_discard=True)
    tmp.chmod(0o600)
    tmp.replace(SESSION)


def remove_check():
    subprocess.run(["launchctl", "bootout", f"gui/{os.getuid()}/{KEEP_JOB}"], capture_output=True)
    KEEP_PLIST.unlink(missing_ok=True)


def install_check():
    """The background job: curl opens one page with the saved cookies (-b) and saves the renewed ones (-c)."""
    remove_check()
    KEEP_PLIST.parent.mkdir(parents=True, exist_ok=True)
    KEEP_PLIST.write_bytes(plistlib.dumps({
        "Label": KEEP_JOB,
        "ProgramArguments": ["/usr/bin/curl", "-sSf", "--max-time", "30", "--retry", "5", "--retry-delay", "30", "--retry-all-errors",
                             "-A", UA, "-b", str(SESSION), "-c", str(SESSION), "-o", "/dev/null", f"{BASE}/live-cctv"],
        "StartInterval": KEEP_EVERY_S,
        "RunAtLoad": True,
        "ProcessType": "Background",
        "StandardErrorPath": str(APP_DIR / "molecool_check.log"),
    }))
    subprocess.run(["launchctl", "bootstrap", f"gui/{os.getuid()}", str(KEEP_PLIST)], check=True, capture_output=True)


def main():
    print("Asking Molecool for a code...", flush=True)
    page = req(f"{BASE}/live-cctv").read().decode("utf-8", "replace")
    csrf = re.search(r'csrf-token" content="([^"]+)"', page).group(1)
    comp = None
    for m in re.finditer(r'wire:initial-data="([^"]+)"', page):
        d = json.loads(unescape(m.group(1)))
        if d.get("fingerprint", {}).get("name") == "modal-login":
            comp = d
            break
    if not comp:
        sys.exit("could not find the login form on Molecool's page (did the site change?)")

    msg = {"fingerprint": comp["fingerprint"], "serverMemo": comp["serverMemo"],
           "updates": [{"type": "callMethod", "payload": {"id": "q", "method": "generateQr", "params": []}}]}
    resp = json.loads(req(f"{BASE}/livewire/message/modal-login", data=json.dumps(msg).encode(),
                          headers={"Content-Type": "application/json", "X-CSRF-TOKEN": csrf,
                                   "X-Livewire": "true", "Referer": f"{BASE}/live-cctv"}).read().decode())
    code = resp.get("serverMemo", {}).get("data", {}).get("code")
    if not code:
        sys.exit("Molecool did not return a login code")

    import qrcode
    qr = qrcode.QRCode(border=2)
    qr.add_data(code)
    qr.make(fit=True)
    QR_PNG.parent.mkdir(exist_ok=True)
    try:
        qr.make_image().save(QR_PNG)
    except Exception:
        pass
    print("\nScan this with the Molecool app (Sign In):\n")
    qr.print_ascii(invert=True)
    print(f"\n(also saved to {QR_PNG})\nWaiting for you to scan... (Ctrl-C to stop)\n")

    deadline = time.time() + 180
    while time.time() < deadline:
        try:
            r = req(f"{BASE}/check-qr", data=json.dumps({"code": code}).encode(),
                    headers={"Content-Type": "application/json", "X-CSRF-TOKEN": csrf,
                             "Referer": f"{BASE}/live-cctv"})
            if json.loads(r.read().decode()).get("success"):
                break
        except Exception:
            pass
        time.sleep(2)
    else:
        sys.exit("Timed out waiting for the scan. Run it again.")
    save_session(jar)
    print(f"Signed in. Session saved to {SESSION}")
    if sys.platform == "darwin":
        try:
            install_check()
            print(f"A background job now keeps it signed in (every {KEEP_EVERY_S // 3600} hours while this Mac is awake).")
        except Exception as e:
            print("Could not set up the background job, so the session ends after 24 hours without the map:", e)


if __name__ == "__main__":
    if "--remove-check" in sys.argv:
        remove_check()
        print("Background job removed.")
    else:
        main()
