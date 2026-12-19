"""Cinder - a fast, clean front end for your local Steam library."""

from __future__ import annotations

import argparse
import os
import secrets
import sys
import threading
import time
import webbrowser
from pathlib import Path

from config import Config, data_dir
from server import Context, make_server
from steamlib import Steam, SteamUpdater
from steamquiet import SteamQuiet
from updater import Updater
from cinderlog import log, setup as setup_log
from winsnap import IS_WIN, WinSnap
import install
from version import VERSION

# Leaner WebView2: no background networking, sync, crash reporting or component updates.
WEBVIEW2_ARGS = ("--disable-features=ElasticOverscroll,msSmartScreenProtection,msWebOOUI,msPdfOOUI "
                 "--disable-background-networking --disable-component-update --disable-sync "
                 "--disable-domain-reliability --disable-breakpad --no-first-run")


def resource_dir() -> Path:
    return Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent))


def app_dir() -> Path:
    """Where Cinder lives on disk (the exe's folder, or the source folder)."""
    if getattr(sys, "frozen", False):
        return Path(sys.executable).resolve().parent
    return Path(__file__).resolve().parent


def clean_stale_temp() -> None:
    """Remove Cinder's own leftover PyInstaller _MEI folders from earlier runs.

    Only folders that contain Cinder's UI are touched, and only after Windows lets
    the folder be renamed, which fails while anything inside is still in use.
    """
    if not getattr(sys, "frozen", False):
        return
    import shutil
    import tempfile
    mine = Path(getattr(sys, "_MEIPASS", "")).resolve()
    for d in Path(tempfile.gettempdir()).glob("_MEI*"):
        try:
            if not d.is_dir() or d.resolve() == mine or not (d / "ui" / "js" / "core.js").exists():
                continue
            trash = d.with_name(d.name + "_old")
            os.rename(d, trash)
            shutil.rmtree(trash, ignore_errors=True)
            log.info("removed leftover temp folder %s", d.name)
        except OSError:
            pass  # still in use (e.g. another copy of Cinder is running)


def later(seconds: float, fn) -> None:
    """Run fn after a delay without keeping Cinder from closing."""
    t = threading.Timer(seconds, fn)
    t.daemon = True
    t.start()


def activate_running_copy(ddir: Path, show: bool = True) -> bool:
    """If Cinder is already running, bring its window up (unless show=False) and return True."""
    import json
    import urllib.request
    try:
        info = json.loads((ddir / "instance.json").read_text(encoding="utf-8"))
        body = json.dumps({"show": show}).encode()
        req = urllib.request.Request(f"http://127.0.0.1:{int(info['port'])}/api/activate", data=body,
                                     headers={"X-Cinder-Token": info["token"], "Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=2) as r:
            return r.status == 200
    except Exception:
        return False


def launch_installed_instead() -> bool:
    """The old single-file Cinder.exe: if the faster installed version is there, open that instead."""
    if not install.is_frozen() or install.is_folder_build():
        return False
    from updater import clean_env, parse_version
    exe, ver = install.installed_exe(), install.installed_version()
    if not exe.is_file() or not ver or parse_version(ver) < parse_version(VERSION):
        return False
    import subprocess
    subprocess.Popen([str(exe), *sys.argv[1:]], cwd=str(exe.parent), env=clean_env(),
                     creationflags=0x00000008 | 0x00000200)
    return True


class WindowApi:
    """Exposed to the page as window.pywebview.api for the custom title bar."""

    def __init__(self):
        self._window = None
        self._snap = WinSnap("Cinder")

    def _attach(self, window):
        self._window = window
        self._snap.window = window

    def minimize(self):
        self._window.minimize()

    def toggle_maximize(self):
        if IS_WIN:
            return self._snap.toggle_maximize()
        self._window.toggle_fullscreen()
        return "max"

    def pick_file(self, kind="any"):
        """A file picker for launch extras and custom art. Returns a path or ''."""
        import webview
        types = {"image": ("Images (*.png;*.jpg;*.jpeg;*.webp;*.gif)",), "exe": ("Programs (*.exe;*.bat;*.cmd;*.lnk)", "All files (*.*)"),
                 "backup": ("Cinder backup (*.cinderbackup;*.zip)",), "theme": ("Cinder theme (*.css)",)}.get(kind, ("All files (*.*)",))
        r = self._window.create_file_dialog(webview.OPEN_DIALOG, file_types=types)
        return (r[0] if r else "") or ""

    def save_file(self, name="Cinder.cinderbackup", kind="backup"):
        import webview
        types = {"png": ("PNG image (*.png)",), "theme": ("Cinder theme (*.css)",)}.get(kind, ("Cinder backup (*.cinderbackup)",))
        r = self._window.create_file_dialog(webview.SAVE_DIALOG, save_filename=name, file_types=types)
        if isinstance(r, (list, tuple)):
            r = r[0] if r else ""
        return r or ""

    def pick_folder(self):
        import webview
        r = self._window.create_file_dialog(webview.FOLDER_DIALOG)
        return (r[0] if r else "") or ""

    def set_zoom(self, factor):
        """Settings → Size: the whole app bigger or smaller, like browser zoom (WebView2's own)."""
        try:
            f = max(0.6, min(2.0, float(factor)))
        except (TypeError, ValueError):
            return False
        form = getattr(self._window, "native", None)
        wv = getattr(getattr(form, "browser", None), "webview", None)
        if form is None or wv is None:
            return False
        try:
            from System import Func, Type

            def _zoom():
                wv.ZoomFactor = f
            form.Invoke(Func[Type](_zoom))
            return True
        except Exception as e:  # noqa: BLE001 - fall back to CSS zoom in the page
            log.warning("set_zoom failed: %r", e)
            return False

    def foreground(self):
        """Couch mode asks this so controller presses only count while you're in Cinder."""
        return self._snap.foreground()

    def fullscreen(self, on):
        """Couch mode: fill the whole screen (and back)."""
        on = bool(on)
        if on == getattr(self, "_fs", False):
            return on
        self._fs = on
        if IS_WIN and self._snap.fullscreen(on):
            return on
        self._window.toggle_fullscreen()  # elsewhere, pywebview's own
        return on

    def log(self, msg):
        """Lets the page write to cinder.log."""
        log.info("page: %s", str(msg)[:500])

    def drag(self):
        """Title bar pressed: Windows moves the window until the button is released."""
        state = self._snap.drag()
        log.info("drag finished: %s", state)
        return state

    def resize(self, edge):
        if isinstance(edge, str):
            return self._snap.resize(edge)
        return self._snap.state

    def state(self):
        return self._snap.state

    def close(self):
        self._window.destroy()  # the closing handler decides: hide to tray, or quit


def main() -> None:
    ap = argparse.ArgumentParser(description="Cinder Steam launcher")
    ap.add_argument("--browser", action="store_true", help="open in your web browser instead of a window")
    ap.add_argument("--port", type=int, default=0, help="fixed port (default: random)")
    ap.add_argument("--no-steam", action="store_true", help="don't start Steam automatically")
    ap.add_argument("--tray", action="store_true", help="start hidden in the tray")
    ap.add_argument("--migrated-from", default="", help=argparse.SUPPRESS)
    args = ap.parse_args()

    ddir = data_dir()
    setup_log(ddir)
    if not args.browser and activate_running_copy(ddir, show=not args.tray):
        log.info("already running; brought the existing window up")
        return
    if launch_installed_instead():
        log.info("opened the installed version instead of this single-file copy")
        return
    if install.is_folder_build():
        install.write_version_marker(VERSION)
    os.environ.setdefault("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS", WEBVIEW2_ARGS)
    log.info("Cinder %s starting (%s, frozen=%s)", __import__("version").VERSION, sys.platform, getattr(sys, "frozen", False))
    clean_stale_temp()
    cfg = Config(ddir / "config.json")
    steam = Steam(cfg["steam_path"] or None)
    steam.quiet = SteamQuiet(enabled=lambda: bool(cfg["hide_steam_on_launch"]))
    from steambridge import SteamBridge, LAUNCH_FLAG
    steam.bridge = SteamBridge(steam)
    if steam.found and cfg["steam_bridge"]:
        steam.extra_flags = [LAUNCH_FLAG]
        steam.bridge.set_enabled(True)  # best effort; the flag above covers it when Cinder starts Steam

    if steam.found:
        if cfg["freeze_updates"] and not steam.freeze_enabled():
            steam.set_freeze(True)  # best effort; the UI reports if it couldn't
        if not steam.running():  # launch options saved while Steam was running last time
            import gamedata
            lo, lc = gamedata.LaunchOptions(ddir), steam._localconfig_path()
            if lc and lo.pending():
                lo.apply_to_file(lc)
        if cfg["autostart_steam"] and not cfg["steam_on_demand"] and not args.no_steam and not steam.running():
            steam.start(silent=True)

    updater = Updater(app_dir())
    updater.cleanup()
    # Right after an update the previous copy may still be closing, which keeps its
    # old exe locked; try again a few times in the background.
    def _retry_cleanup():
        import time
        for _ in range(6):
            time.sleep(5)
            updater.cleanup()
    threading.Thread(target=_retry_cleanup, daemon=True).start()
    steam_updater = SteamUpdater(steam, keep_blocked=lambda: bool(cfg["freeze_updates"]))
    if cfg["check_updates"]:
        updater.check_async()
        if steam.found and cfg["show_steam_updates"]:
            steam_updater.check_async()

    res = resource_dir()
    window_api = None if args.browser else WindowApi()

    restart_requested = threading.Event()

    def restart():
        # Close this copy first, then start the new one once it has fully exited
        # (see the end of main), so nothing is still holding its files.
        restart_requested.set()

        def go():
            import time
            time.sleep(0.4)  # let the HTTP response go out first
            if window_api and window_api._window:
                window_api._window.destroy()
            else:
                srv.shutdown()
        threading.Thread(target=go, daemon=True).start()

    ctx = Context(
        token=secrets.token_urlsafe(24),
        steam=steam,
        config=cfg,
        ui_dir=res / "ui",
        theme_dirs=[res / "themes", ddir / "themes"],
        data_dir=ddir,
        updater=updater,
        steam_updater=steam_updater,
        restart=restart,
        window_api=window_api,
    )
    ctx.migrated_from = args.migrated_from
    from steamidle import SteamIdle
    def apply_launch_options():
        p = steam._localconfig_path()
        if p and ctx.launchopts.pending() and not steam.running():
            if ctx.launchopts.apply_to_file(p):
                steam.invalidate_library()
    ctx.idle = SteamIdle(steam, cfg, steam_updater, when_closed=apply_launch_options)
    if steam.found:
        ctx.idle.start()
    if steam.found:
        from achievements import AchievementIndex
        ctx.ach = AchievementIndex(steam, cfg, ddir)
        later(30, ctx.ach.scan)  # fill the cache in the background
    if steam.found:
        from recap import Recaps
        ctx.recaps = Recaps(steam, cfg, ctx.sessions, ctx.ach)
    ctx.playing = lambda: None
    ctx.activate = lambda: None
    ctx.notify = lambda title, text: None
    if not args.browser:
        from browserfetch import BrowserFetch
        ctx.browser = BrowserFetch()
    srv = make_server(ctx, args.port)
    import databackup
    ctx.sync = databackup.Sync(cfg, ddir)
    ctx.sync.start()
    from remote import Remote
    ctx.remote = Remote(ctx, srv.server_address[1])
    ctx.remote.apply()
    url = f"http://127.0.0.1:{srv.server_address[1]}/"

    if args.browser:
        print(f"Cinder running at {url}  (Ctrl+C to quit)")
        webbrowser.open(url)
        try:
            srv.serve_forever()
        except KeyboardInterrupt:
            pass
        if restart_requested.is_set():
            updater.spawn_new()
        return

    threading.Thread(target=srv.serve_forever, daemon=True).start()
    _write_instance(ddir, srv.server_address[1], ctx.token)
    import webview  # pywebview

    quitting = threading.Event()
    window = webview.create_window(
        "Cinder",
        url,
        width=1320,
        height=820,
        min_size=(960, 600),
        frameless=bool(cfg["frameless"]),
        easy_drag=False,
        background_color="#0b0d12",
        js_api=window_api,
        hidden=args.tray and bool(cfg["start_in_tray"]),
    )
    window_api._attach(window)

    def show_window():
        try:
            window.show()
            window.restore()
            if IS_WIN and window_api._snap.hwnd():
                import ctypes
                ctypes.windll.user32.SetForegroundWindow(window_api._snap.hwnd())
        except Exception:
            log.exception("couldn't show the window")

    def quit_app():
        quitting.set()
        window.destroy()

    tray = None
    if IS_WIN:
        from tray import Tray
        icon = res / "assets" / "cinder.ico"
        tray = Tray(str(icon), on_open=show_window, on_quit=quit_app)
        tray.start()
        ctx.notify = tray.notify
    ctx.activate = show_window

    # While you play: tuck Cinder away, and bring it back when the game closes.
    from playing import GameWatcher
    tucked = {"how": None}

    def on_game_start(appid):
        if ctx.recaps:
            ctx.recaps.started(appid)
        threading.Thread(target=ctx.hooks.before, args=(appid,), daemon=True).start()  # if launched outside Cinder
        how = cfg["when_playing"]
        if how == "minimize":
            window.minimize()
        elif how == "tray" and tray:
            window.hide()
        else:
            return
        tucked["how"] = how

    def on_game_stop(appid, seconds):
        now = time.time()
        ctx.sessions.record(appid, now - seconds, now)
        if ctx.recaps:
            ctx.recaps.stopped(appid, seconds)
        threading.Thread(target=ctx.hooks.after, args=(appid,), daemon=True).start()
        if ctx.ach:
            later(60, ctx.ach.scan)  # pick up what you just unlocked
        if tucked["how"] and cfg["restore_after_play"]:
            show_window()
        tucked["how"] = None

    watcher = GameWatcher(on_start=on_game_start, on_stop=on_game_stop)
    watcher.start()
    ctx.playing = watcher.snapshot

    if tray and steam.found:
        from sales import SaleWatcher
        SaleWatcher(steam, cfg, ddir, tray.notify, book=ctx.prices).start()

    def on_closing():
        # Closing keeps Cinder in the tray (like Steam), unless you quit or it's restarting.
        if quitting.is_set() or restart_requested.is_set() or not tray or not cfg["close_to_tray"]:
            return True
        threading.Thread(target=window.hide, daemon=True).start()
        if not cfg["tray_hint_shown"]:
            cfg.update({"tray_hint_shown": True})
            tray.notify("Cinder is still running", "It's in the tray by the clock. Right-click the icon to quit.")
        return False
    window.events.closing += on_closing

    webview.start(private_mode=False, storage_path=str(ddir / "webview"))
    if tray:
        tray.stop()
    srv.shutdown()
    _clear_instance(ddir)
    if restart_requested.is_set():
        updater.spawn_new()


def _write_instance(ddir: Path, port: int, token: str) -> None:
    import json
    try:
        (ddir / "instance.json").write_text(json.dumps({"port": port, "token": token, "pid": os.getpid()}), encoding="utf-8")
    except OSError:
        pass


def _clear_instance(ddir: Path) -> None:
    try:
        (ddir / "instance.json").unlink(missing_ok=True)
    except OSError:
        pass


if __name__ == "__main__":
    main()
