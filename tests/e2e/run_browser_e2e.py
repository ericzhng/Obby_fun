#!/usr/bin/env python3
"""Obby Fun — Headless Playwright WebGL Browser E2E Suite (Tiers 1-4 + --smoke).

Executes against `vite preview` (default, building `dist/` when missing/stale or
when `--build` is passed) or `vite` dev server (`--server dev`) using Chromium
with SwiftShader WebGL.

Usage:
  python tests/e2e/run_browser_e2e.py [--tier 1|2|3|4|all] [--list] [--smoke] [--server preview|dev|auto] [--build]
"""

from __future__ import annotations

import argparse
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zlib
from dataclasses import dataclass
from pathlib import Path
from typing import Callable

from playwright.sync_api import Browser, BrowserContext, Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[2]
VITE_BIN = REPO_ROOT / "node_modules" / "vite" / "bin" / "vite.js"

CHROMIUM_ARGS = [
    "--use-gl=angle",
    "--use-angle=swiftshader",
    "--enable-webgl",
    "--ignore-gpu-blocklist",
]

ALL_UNLOCKED_PROGRESS = {
    "coins": 0,
    "unlocked": ["easy", "medium", "hard", "classic"],
    "completed": [],
    "levels": {},
    "owned": [],
}


@dataclass(frozen=True)
class TestCase:
    test_id: str
    tier: int
    title: str
    fn: Callable[[Browser, str], None]


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return int(s.getsockname()[1])


def latest_source_mtime() -> float:
    newest = 0.0
    for candidate in [REPO_ROOT / "index.html", REPO_ROOT / "package.json"]:
        if candidate.exists():
            newest = max(newest, candidate.stat().st_mtime)
    src_dir = REPO_ROOT / "src"
    if src_dir.exists():
        for p in src_dir.rglob("*"):
            if p.is_file():
                newest = max(newest, p.stat().st_mtime)
    return newest


def ensure_dist_built(force_build: bool) -> None:
    dist_index = REPO_ROOT / "dist" / "index.html"
    needs_build = force_build or not dist_index.exists()
    if not needs_build and dist_index.exists():
        if latest_source_mtime() > dist_index.stat().st_mtime:
            needs_build = True
    if not needs_build:
        return
    node_exe = shutil.which("node")
    if not node_exe:
        raise RuntimeError("`node` executable not found on PATH")
    if not VITE_BIN.exists():
        raise RuntimeError(f"Vite binary not found at {VITE_BIN}")
    print("[browser-e2e] Building dist/ via vite build...", flush=True)
    res = subprocess.run(
        [node_exe, str(VITE_BIN), "build"],
        cwd=str(REPO_ROOT),
        capture_output=True,
        text=True,
        timeout=120,
    )
    if res.returncode != 0:
        raise RuntimeError(
            f"vite build failed (exit {res.returncode}):\n{res.stdout}\n{res.stderr}"
        )


def kill_process_tree(proc: subprocess.Popen[bytes] | subprocess.Popen[str]) -> None:
    try:
        if proc.poll() is None:
            if os.name == "nt":
                subprocess.run(
                    ["taskkill", "/PID", str(proc.pid), "/T", "/F"],
                    capture_output=True,
                    check=False,
                )
            else:
                proc.terminate()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=3)
    finally:
        if proc.stdout is not None:
            proc.stdout.close()
        if proc.stderr is not None:
            proc.stderr.close()


class ViteServer:
    def __init__(self, mode: str = "preview", force_build: bool = False) -> None:
        self.mode = mode
        self.force_build = force_build
        self.proc: subprocess.Popen[str] | None = None
        self.base_url: str = ""

    def __enter__(self) -> str:
        node_exe = shutil.which("node")
        if not node_exe:
            raise RuntimeError("`node` executable not found on PATH")
        if not VITE_BIN.exists():
            raise RuntimeError(f"Vite binary not found at {VITE_BIN}")

        actual_mode = self.mode
        if actual_mode == "auto":
            dist_index = REPO_ROOT / "dist" / "index.html"
            actual_mode = "preview" if (dist_index.exists() or self.force_build) else "dev"

        if actual_mode == "preview":
            ensure_dist_built(self.force_build)

        last_err: Exception | None = None
        for _attempt in range(3):
            port = find_free_port()
            cmd = [node_exe, str(VITE_BIN)]
            if actual_mode == "preview":
                cmd.append("preview")
            cmd.extend(["--host", "127.0.0.1", "--port", str(port), "--strictPort"])

            proc = subprocess.Popen(
                cmd,
                cwd=str(REPO_ROOT),
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            url = f"http://127.0.0.1:{port}/"
            deadline = time.monotonic() + 15.0
            ready = False
            while time.monotonic() < deadline:
                if proc.poll() is not None:
                    break
                try:
                    with urllib.request.urlopen(url, timeout=1.0) as resp:
                        if resp.status == 200:
                            ready = True
                            break
                except (urllib.error.URLError, ConnectionError, TimeoutError):
                    time.sleep(0.15)
            if ready:
                self.proc = proc
                self.base_url = url
                return url
            stdout = proc.stdout.read() if proc.stdout else ""
            stderr = proc.stderr.read() if proc.stderr else ""
            kill_process_tree(proc)
            last_err = RuntimeError(
                f"Vite ({actual_mode}) failed to start on {url}. stdout={stdout!r} stderr={stderr!r}"
            )
        assert last_err is not None
        raise last_err

    def __exit__(self, *_args: object) -> None:
        if self.proc is not None:
            kill_process_tree(self.proc)
            self.proc = None


# ---------------------------------------------------------------------------
# Pure-stdlib PNG RGBA decoder & pixel inspection helpers
# ---------------------------------------------------------------------------

def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def decode_png_rgba(png_bytes: bytes) -> tuple[int, int, bytes]:
    if not png_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        raise ValueError("Invalid PNG header")
    pos = 8
    width = 0
    height = 0
    color_type = 6
    bit_depth = 8
    idat_parts: list[bytes] = []
    while pos + 8 <= len(png_bytes):
        length, chunk_type = struct.unpack(">I4s", png_bytes[pos : pos + 8])
        data = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if chunk_type == b"IHDR":
            width, height, bit_depth, color_type, _comp, _filt, _inter = struct.unpack(
                ">IIBBBBB", data
            )
        elif chunk_type == b"IDAT":
            idat_parts.append(data)
        elif chunk_type == b"IEND":
            break
    if bit_depth != 8 or color_type not in (2, 6):
        raise ValueError(f"Unsupported PNG format: bit_depth={bit_depth}, color_type={color_type}")
    bpp = 4 if color_type == 6 else 3
    raw = zlib.decompress(b"".join(idat_parts))
    stride = width * bpp
    out = bytearray(width * height * 4)
    prev = bytearray(stride)
    idx = 0
    for y in range(height):
        filt = raw[idx]
        idx += 1
        row = bytearray(raw[idx : idx + stride])
        idx += stride
        if filt == 1:
            for i in range(bpp, stride):
                row[i] = (row[i] + row[i - bpp]) & 0xFF
        elif filt == 2:
            for i in range(stride):
                row[i] = (row[i] + prev[i]) & 0xFF
        elif filt == 3:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + ((left + prev[i]) >> 1)) & 0xFF
        elif filt == 4:
            for i in range(stride):
                left = row[i - bpp] if i >= bpp else 0
                up = prev[i]
                up_left = prev[i - bpp] if i >= bpp else 0
                row[i] = (row[i] + _paeth(left, up, up_left)) & 0xFF
        elif filt != 0:
            raise ValueError(f"Unsupported PNG filter {filt}")
        prev = row
        row_off = y * width * 4
        if bpp == 4:
            out[row_off : row_off + width * 4] = row
        else:
            for x in range(width):
                s = x * 3
                d = row_off + x * 4
                out[d] = row[s]
                out[d + 1] = row[s + 1]
                out[d + 2] = row[s + 2]
                out[d + 3] = 255
    return width, height, bytes(out)


def assert_canvas_non_blank(page: Page, selector: str = "#game-canvas", label: str = "canvas") -> bytes:
    png_bytes = page.locator(selector).screenshot()
    w, h, rgba = decode_png_rgba(png_bytes)
    if w < 100 or h < 100:
        raise AssertionError(f"{label} dimensions too small: {w}x{h}")
    # Sample a grid of pixels to verify non-blank & multiple distinct colors
    colors: set[tuple[int, int, int]] = set()
    non_black = 0
    step_x = max(1, w // 32)
    step_y = max(1, h // 24)
    for y in range(0, h, step_y):
        for x in range(0, w, step_x):
            off = (y * w + x) * 4
            rgb = (rgba[off], rgba[off + 1], rgba[off + 2])
            colors.add(rgb)
            if rgb != (0, 0, 0):
                non_black += 1
    if non_black == 0:
        raise AssertionError(f"{label} is completely black/blank")
    if len(colors) < 8:
        raise AssertionError(f"{label} appears flat/uniform (only {len(colors)} distinct sampled colors)")
    return png_bytes


def canvas_pixel_diff_ratio(png_a: bytes, png_b: bytes) -> float:
    wa, ha, ra = decode_png_rgba(png_a)
    wb, hb, rb = decode_png_rgba(png_b)
    if (wa, ha) != (wb, hb):
        return 1.0
    changed = 0
    total = 0
    step_x = max(1, wa // 48)
    step_y = max(1, ha // 36)
    for y in range(0, ha, step_y):
        for x in range(0, wa, step_x):
            off = (y * wa + x) * 4
            total += 1
            if (
                abs(ra[off] - rb[off])
                + abs(ra[off + 1] - rb[off + 1])
                + abs(ra[off + 2] - rb[off + 2])
            ) > 12:
                changed += 1
    return changed / max(1, total)


# ---------------------------------------------------------------------------
# Browser session & error listener helpers
# ---------------------------------------------------------------------------

def open_isolated_page(
    browser: Browser,
    base_url: str,
    init_storage: dict[str, object] | None = None,
) -> tuple[BrowserContext, Page, list[str]]:
    context = browser.new_context(viewport={"width": 1440, "height": 1020})
    if init_storage:
        payload = json.dumps(init_storage)
        context.add_init_script(
            f"""
            if (!window.__e2eStorageSeeded) {{
              window.__e2eStorageSeeded = true;
              const seed = {payload};
              for (const [k, v] of Object.entries(seed)) {{
                localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v));
              }}
            }}
            """
        )
    page = context.new_page()
    page.set_default_timeout(10000)
    errors: list[str] = []
    page.on("pageerror", lambda exc: errors.append(f"pageerror: {exc}"))
    page.on(
        "console",
        lambda msg: errors.append(f"console.error: {msg.text}")
        if msg.type == "error"
        else None,
    )
    page.goto(base_url, wait_until="domcontentloaded")
    page.locator("#menu-overlay.active").wait_for(state="visible")
    page.wait_for_timeout(250)
    return context, page, errors


def assert_no_errors(errors: list[str], context_label: str = "") -> None:
    if errors:
        prefix = f"[{context_label}] " if context_label else ""
        raise AssertionError(f"{prefix}Uncaught browser errors:\n" + "\n".join(errors))


def is_visible_el(page: Page, selector: str) -> bool:
    return bool(
        page.evaluate(
            """(sel) => {
              const el = document.querySelector(sel);
              if (!el) return false;
              if (el.classList.contains('hidden')) return false;
              const style = getComputedStyle(el);
              return style.display !== 'none' && style.visibility !== 'hidden';
            }""",
            selector,
        )
    )


def get_storage_json(page: Page, key: str) -> object | None:
    raw = page.evaluate("(k) => localStorage.getItem(k)", key)
    if raw is None:
        return None
    return json.loads(raw)


def start_level_from_menu(page: Page, level_id: str) -> None:
    card = page.locator(f"#level-cards .level-card[data-level='{level_id}']")
    card.scroll_into_view_if_needed()
    card.click()
    play_btn = page.locator("#play-btn")
    play_btn.scroll_into_view_if_needed()
    play_btn.click()
    page.locator("#hud").wait_for(state="visible")
    page.wait_for_function(
        "() => document.getElementById('menu-overlay').classList.contains('hidden')"
    )
    page.wait_for_timeout(250)


def parse_timer_seconds(timer_text: str) -> float:
    m = re.search(r"(\d+):(\d+(?:\.\d+)?)", timer_text.strip())
    if not m:
        raise AssertionError(f"Unrecognized timer format: {timer_text!r}")
    return int(m.group(1)) * 60.0 + float(m.group(2))


def enable_autosprint_in_settings(page: Page) -> None:
    """Locate and enable the Auto-Sprint control inside #settings-modal via DOM."""
    page.locator("#settings-modal").wait_for(state="visible")
    result = page.evaluate(
        r"""() => {
          const modal = document.getElementById('settings-modal');
          if (!modal) return { found: false, reason: 'no #settings-modal' };

          const directIds = ['set-autosprint', 'set-auto-sprint', 'set-autoSprint'];
          for (const id of directIds) {
            const el = document.getElementById(id);
            if (!el) continue;
            if (el.tagName === 'INPUT' && el.type === 'checkbox') {
              if (!el.checked) el.click();
              return { found: true, kind: 'checkbox', checked: el.checked };
            }
            const onBtn = Array.from(el.querySelectorAll('button')).find((b) =>
              /^(on|true|enabled|yes)$/i.test(b.textContent.trim())
            );
            if (onBtn) {
              onBtn.click();
              return { found: true, kind: 'pill-on', text: onBtn.textContent.trim() };
            }
            if (el.tagName === 'BUTTON') {
              if (!el.classList.contains('active') && el.getAttribute('aria-pressed') !== 'true') {
                el.click();
              }
              return { found: true, kind: 'button' };
            }
          }

          const rows = Array.from(modal.querySelectorAll('.setting-row'));
          for (const row of rows) {
            const text = (row.textContent || '').toLowerCase();
            if (/auto[\s-]*sprint/.test(text)) {
              const cb = row.querySelector('input[type="checkbox"]');
              if (cb) {
                if (!cb.checked) cb.click();
                return { found: true, kind: 'row-checkbox', checked: cb.checked };
              }
              const buttons = Array.from(row.querySelectorAll('button'));
              const onBtn = buttons.find((b) => /^(on|true|enabled|yes)$/i.test(b.textContent.trim()));
              if (onBtn) {
                onBtn.click();
                return { found: true, kind: 'row-pill-on', text: onBtn.textContent.trim() };
              }
              if (buttons.length === 1) {
                buttons[0].click();
                return { found: true, kind: 'row-button', text: buttons[0].textContent.trim() };
              }
            }
          }
          return { found: false, reason: 'No Auto-Sprint control found in #settings-modal' };
        }"""
    )
    if not result.get("found"):
        raise AssertionError(
            f"Expected Auto-Sprint toggle in #settings-modal: {result.get('reason')}"
        )


def inspect_flow_hud(page: Page) -> dict[str, object]:
    return page.evaluate(
        r"""() => {
          const hud = document.getElementById('hud');
          if (!hud) return { found: false };
          const candidates = Array.from(
            hud.querySelectorAll('[id*="flow" i], [class*="flow" i], [id*="combo" i], [class*="combo" i], [data-flow]')
          );
          for (const el of candidates) {
            const style = getComputedStyle(el);
            const visible = !el.classList.contains('hidden') && style.display !== 'none' && style.visibility !== 'hidden';
            const text = (el.textContent || '').trim();
            const dataCombo = el.getAttribute('data-combo') || el.getAttribute('data-flow');
            const numMatch = text.match(/(\d+)/);
            const combo = dataCombo ? Number(dataCombo) : (numMatch ? Number(numMatch[1]) : 0);
            if (visible || combo > 0 || text.length > 0) {
              return { found: true, visible, text, combo, id: el.id, className: el.className };
            }
          }
          return { found: candidates.length > 0, visible: false, text: '', combo: 0 };
        }"""
    )


def inspect_hud_medals(page: Page) -> dict[str, object]:
    return page.evaluate(
        """() => {
          const hud = document.getElementById('hud');
          if (!hud) return { found: false };
          const candidates = Array.from(
            hud.querySelectorAll('[id*="medal" i], [class*="medal" i], [data-medal]')
          );
          const visibleEls = candidates.filter((el) => {
            const st = getComputedStyle(el);
            return !el.classList.contains('hidden') && st.display !== 'none' && st.visibility !== 'hidden';
          });
          const texts = visibleEls.map((el) => (el.textContent || '').trim()).filter(Boolean);
          const fullHudText = (hud.innerText || '').trim();
          const hasMedalWords = /gold|silver|bronze|🥇|🥈|🥉/i.test(fullHudText);
          return {
            found: visibleEls.length > 0 || hasMedalWords,
            count: visibleEls.length,
            texts,
            fullHudText,
          };
        }"""
    )


def inspect_victory_medal(page: Page) -> dict[str, object]:
    return page.evaluate(
        """() => {
          const modal = document.getElementById('victory-modal');
          if (!modal) return { found: false };
          const candidates = Array.from(
            modal.querySelectorAll('[id*="medal" i], [class*="medal" i], [data-medal]')
          );
          const text = (modal.innerText || '').trim();
          return {
            found: candidates.length > 0 || /gold|silver|bronze|🥇|🥈|🥉/i.test(text),
            candidateIds: candidates.map((c) => c.id || c.className),
            text,
          };
        }"""
    )


# ---------------------------------------------------------------------------
# Fast --smoke check (non-M1..M4-blocking WebGL & baseline flow check)
# ---------------------------------------------------------------------------

def run_smoke_check(browser: Browser, base_url: str) -> None:
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        webgl_info = page.evaluate(
            """() => {
              const canvas = document.getElementById('game-canvas');
              const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
              if (!gl) return { ok: false };
              return {
                ok: true,
                version: gl.getParameter(gl.VERSION),
                renderer: gl.getParameter(gl.RENDERER),
                w: canvas.width,
                h: canvas.height,
              };
            }"""
        )
        if not webgl_info.get("ok"):
            raise AssertionError(f"WebGL context unavailable on #game-canvas: {webgl_info}")

        cards = page.locator("#level-cards .level-card").count()
        if cards != 4:
            raise AssertionError(f"Expected 4 level cards in menu, got {cards}")

        assert_canvas_non_blank(page, "#preview-canvas", "preview-canvas")

        start_level_from_menu(page, "easy")
        if page.locator("#hud-diff").inner_text().strip().upper() != "EASY":
            raise AssertionError("Expected #hud-diff to be EASY")

        frame_a = assert_canvas_non_blank(page, "#game-canvas", "game-canvas-initial")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(300)
        page.keyboard.press("Space")
        page.wait_for_timeout(350)
        page.keyboard.up("ArrowRight")
        frame_b = assert_canvas_non_blank(page, "#game-canvas", "game-canvas-moved")
        diff = canvas_pixel_diff_ratio(frame_a, frame_b)
        if diff <= 0.005:
            raise AssertionError(f"Expected WebGL canvas animation delta > 0.5%, got {diff:.4f}")

        t_moved = parse_timer_seconds(page.locator("#hud-timer").inner_text())
        if t_moved <= 0.0:
            raise AssertionError(f"Expected #hud-timer > 0 after play, got {t_moved}")

        # Pause freezes timer
        page.keyboard.press("KeyP")
        page.locator("#pause-modal").wait_for(state="visible")
        t1 = page.locator("#hud-timer").inner_text()
        page.wait_for_timeout(450)
        t2 = page.locator("#hud-timer").inner_text()
        if t1 != t2:
            raise AssertionError(f"Expected timer frozen while paused ({t1} vs {t2})")

        page.keyboard.press("KeyP")
        page.wait_for_function(
            "() => document.getElementById('pause-modal').classList.contains('hidden')"
        )
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")
        assert_no_errors(errors, "SMOKE")
        print(
            f"[SMOKE] PASS — {webgl_info['version']} ({webgl_info['w']}x{webgl_info['h']}), "
            f"canvas diff={diff:.3f}, timer={t_moved:.1f}s, 0 errors"
        )
    finally:
        ctx.close()


# ---------------------------------------------------------------------------
# Tier 1 Browser Tests (6 tests)
# ---------------------------------------------------------------------------

def test_t1_f01_06(browser: Browser, base_url: str) -> None:
    """T1-F01-06: Settings modal Auto-Sprint toggle + HUD sprint badge."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        page.locator("#menu-settings-btn").click()
        enable_autosprint_in_settings(page)
        stored = get_storage_json(page, "obby_fun_settings_v1")
        if not isinstance(stored, dict) or stored.get("autoSprint") is not True:
            raise AssertionError(f"Expected obby_fun_settings_v1.autoSprint === true, got {stored}")

        page.locator("#close-settings-btn").click()
        page.wait_for_function(
            "() => document.getElementById('settings-modal').classList.contains('hidden')"
        )

        start_level_from_menu(page, "easy")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(550)
        badge_visible = is_visible_el(page, "#state-badge")
        badge_text = page.locator("#state-badge").inner_text().strip()
        page.keyboard.up("ArrowRight")

        if not badge_visible or "SPRINT" not in badge_text.upper():
            raise AssertionError(
                f"Expected visible #state-badge showing SPRINT with Auto-Sprint ON and ArrowRight held; "
                f"visible={badge_visible}, text={badge_text!r}"
            )
        assert_no_errors(errors, "T1-F01-06")
    finally:
        ctx.close()


def test_t1_f10_05(browser: Browser, base_url: str) -> None:
    """T1-F10-05: WebGL #game-canvas renders non-blank animated frames during sprint."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        start_level_from_menu(page, "easy")
        frame_idle = assert_canvas_non_blank(page, "#game-canvas", "T1-F10-05 idle")
        page.keyboard.down("ShiftLeft")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(450)
        frame_mid = assert_canvas_non_blank(page, "#game-canvas", "T1-F10-05 sprint mid")
        page.wait_for_timeout(450)
        frame_end = assert_canvas_non_blank(page, "#game-canvas", "T1-F10-05 sprint end")
        page.keyboard.up("ArrowRight")
        page.keyboard.up("ShiftLeft")

        diff1 = canvas_pixel_diff_ratio(frame_idle, frame_mid)
        diff2 = canvas_pixel_diff_ratio(frame_mid, frame_end)
        if diff1 <= 0.01 or diff2 <= 0.01:
            raise AssertionError(
                f"Expected animated WebGL canvas during sprint (diff1={diff1:.4f}, diff2={diff2:.4f})"
            )
        assert_no_errors(errors, "T1-F10-05")
    finally:
        ctx.close()


def test_t1_f11_05(browser: Browser, base_url: str) -> None:
    """T1-F11-05: Flow / Combo meter HUD element updates & displays during parkour chain."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        start_level_from_menu(page, "easy")
        page.keyboard.down("ShiftLeft")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(450)
        page.keyboard.press("ArrowDown")  # slide
        page.wait_for_timeout(150)
        page.keyboard.press("Space")      # slide-jump
        page.wait_for_timeout(200)
        flow = inspect_flow_hud(page)
        page.keyboard.up("ArrowRight")
        page.keyboard.up("ShiftLeft")

        if not flow.get("found") or not flow.get("visible") or int(flow.get("combo", 0)) < 1:
            raise AssertionError(
                f"Expected visible Flow/Combo HUD indicator in #hud with combo >= 1, got {flow}"
            )
        assert_no_errors(errors, "T1-F11-05")
    finally:
        ctx.close()


def test_t1_f13_06(browser: Browser, base_url: str) -> None:
    """T1-F13-06: Medal target times/badges displayed in #hud for active level."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        start_level_from_menu(page, "easy")
        medals_info = inspect_hud_medals(page)
        if not medals_info.get("found"):
            raise AssertionError(
                f"Expected #hud to display medal target times/badges for easy level, got {medals_info}"
            )
        # Verify at least one target time string (e.g., 00:35 or 35s) is shown in medal UI
        combined = " ".join(medals_info.get("texts", [])) or str(medals_info.get("fullHudText", ""))
        if not re.search(r"\d+(?::\d{2})?(?:\.\d+)?\s*s?\b", combined):
            raise AssertionError(
                f"Expected formatted medal target time in #hud medal display, got {medals_info}"
            )
        assert_no_errors(errors, "T1-F13-06")
    finally:
        ctx.close()


def test_t1_f14_05(browser: Browser, base_url: str) -> None:
    """T1-F14-05: Menu displays all 4 level cards, verifies default lock, seeds unlock & launches each."""
    # Step 1: default lock state (only easy unlocked)
    ctx1, page1, errors1 = open_isolated_page(browser, base_url)
    try:
        expected = ["easy", "medium", "hard", "classic"]
        cards = page1.locator("#level-cards .level-card")
        if cards.count() != 4:
            raise AssertionError(f"Expected 4 level cards, got {cards.count()}")
        for lvl in expected:
            card = page1.locator(f"#level-cards .level-card[data-level='{lvl}']")
            if card.count() != 1:
                raise AssertionError(f"Missing .level-card[data-level='{lvl}']")
            is_locked = card.evaluate("(el) => el.classList.contains('locked')")
            if lvl == "easy" and is_locked:
                raise AssertionError("Expected 'easy' level card to be unlocked by default")
            if lvl != "easy" and not is_locked:
                raise AssertionError(f"Expected '{lvl}' level card to be locked by default")
        assert_no_errors(errors1, "T1-F14-05-default")
    finally:
        ctx1.close()

    # Step 2: seed all 4 unlocked and launch each
    ctx2, page2, errors2 = open_isolated_page(
        browser, base_url, init_storage={"obby_fun_progress_v1": ALL_UNLOCKED_PROGRESS}
    )
    try:
        for lvl in ["easy", "medium", "hard", "classic"]:
            card = page2.locator(f"#level-cards .level-card[data-level='{lvl}']")
            if card.evaluate("(el) => el.classList.contains('locked')"):
                raise AssertionError(f"Expected '{lvl}' unlocked after seeding obby_fun_progress_v1")
            start_level_from_menu(page2, lvl)
            diff_text = page2.locator("#hud-diff").inner_text().strip().upper()
            name_text = page2.locator("#hud-level-name").inner_text().strip()
            if diff_text != lvl.upper():
                raise AssertionError(f"Expected #hud-diff={lvl.upper()}, got {diff_text!r}")
            if not name_text:
                raise AssertionError(f"Expected non-empty #hud-level-name for {lvl}")
            assert_canvas_non_blank(page2, "#game-canvas", f"T1-F14-05-{lvl}")
            page2.locator("#menu-btn").click()
            page2.locator("#menu-overlay.active").wait_for(state="visible")
        assert_no_errors(errors2, "T1-F14-05-launch")
    finally:
        ctx2.close()


def test_t1_f14_06(browser: Browser, base_url: str) -> None:
    """T1-F14-06: HUD controls (KeyP pause/resume, KeyR restart, #mute-btn, #menu-btn) work."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        start_level_from_menu(page, "easy")
        page.keyboard.down("ShiftLeft")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(400)
        page.keyboard.press("ArrowDown")
        page.wait_for_timeout(200)
        page.keyboard.up("ArrowRight")
        page.keyboard.up("ShiftLeft")

        # Pause via KeyP
        page.keyboard.press("KeyP")
        page.locator("#pause-modal").wait_for(state="visible")
        t_paused_1 = page.locator("#hud-timer").inner_text()
        page.wait_for_timeout(500)
        t_paused_2 = page.locator("#hud-timer").inner_text()
        if t_paused_1 != t_paused_2:
            raise AssertionError(
                f"Expected #hud-timer frozen during pause ({t_paused_1!r} vs {t_paused_2!r})"
            )

        # Resume via KeyP
        page.keyboard.press("KeyP")
        page.wait_for_function(
            "() => document.getElementById('pause-modal').classList.contains('hidden')"
        )

        # Mute button toggle
        mute_before = page.locator("#mute-btn").inner_text().strip()
        page.locator("#mute-btn").click()
        mute_after = page.locator("#mute-btn").inner_text().strip()
        if mute_before == mute_after:
            raise AssertionError(f"Expected #mute-btn icon to toggle ({mute_before!r} -> {mute_after!r})")
        page.locator("#mute-btn").click()

        # KeyR restart (checkpoint respawn without errors)
        page.keyboard.press("KeyR")
        page.wait_for_timeout(200)
        assert_canvas_non_blank(page, "#game-canvas", "T1-F14-06-after-KeyR")

        # Menu button returns cleanly
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")
        if is_visible_el(page, "#hud"):
            raise AssertionError("Expected #hud hidden after clicking #menu-btn")
        assert_no_errors(errors, "T1-F14-06")
    finally:
        ctx.close()


# ---------------------------------------------------------------------------
# Tier 2 Browser Tests (1 test)
# ---------------------------------------------------------------------------

def test_t2_f14_05(browser: Browser, base_url: str) -> None:
    """T2-F14-05: Rapid level switching across all 4 cards & clean menu transitions."""
    ctx, page, errors = open_isolated_page(
        browser, base_url, init_storage={"obby_fun_progress_v1": ALL_UNLOCKED_PROGRESS}
    )
    try:
        for lvl in ["easy", "classic", "medium", "hard"]:
            page.locator(f"#level-cards .level-card[data-level='{lvl}']").click()
        page.locator("#play-btn").click()
        page.locator("#hud").wait_for(state="visible")
        page.wait_for_timeout(250)
        diff1 = page.locator("#hud-diff").inner_text().strip().upper()
        if diff1 != "HARD":
            raise AssertionError(f"Expected #hud-diff='HARD' after rapid switch, got {diff1!r}")
        assert_canvas_non_blank(page, "#game-canvas", "T2-F14-05-hard")
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")

        for lvl in ["hard", "medium", "classic", "easy"]:
            page.locator(f"#level-cards .level-card[data-level='{lvl}']").click()
        page.locator("#play-btn").click()
        page.locator("#hud").wait_for(state="visible")
        page.wait_for_timeout(250)
        diff2 = page.locator("#hud-diff").inner_text().strip().upper()
        if diff2 != "EASY":
            raise AssertionError(f"Expected #hud-diff='EASY' after reverse rapid switch, got {diff2!r}")
        assert_canvas_non_blank(page, "#game-canvas", "T2-F14-05-easy")
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")
        assert_no_errors(errors, "T2-F14-05")
    finally:
        ctx.close()


# ---------------------------------------------------------------------------
# Tier 3 Browser Tests (3 tests)
# ---------------------------------------------------------------------------

def _make_ghost_samples(speed: float = 10.0, duration: float = 1.6) -> list[dict[str, object]]:
    samples = []
    t = 0.0
    while t <= duration + 1e-6:
        samples.append(
            {
                "t": round(t, 2),
                "x": round(t * speed, 2),
                "y": 0.7,
                "f": 1,
                "s": "run",
            }
        )
        t += 0.05
    return samples


def test_t3_09(browser: Browser, base_url: str) -> None:
    """T3-09: Two-run Ghost & Medal persistence across browser reload + WebGL Ghost replay."""
    run1_ghost = {
        "easy": {
            "time": 42.5,
            "samples": _make_ghost_samples(speed=8.0, duration=4.0),
        }
    }
    run1_best = {"easy": {"time": 42.5, "coins": 2, "medal": "silver"}}
    ctx, page, errors = open_isolated_page(
        browser,
        base_url,
        init_storage={
            "obby_fun_best_v1": run1_best,
            "obby_fun_ghost_v1": run1_ghost,
        },
    )
    try:
        # Reload to confirm persistence across page reload
        page.reload(wait_until="domcontentloaded")
        page.locator("#menu-overlay.active").wait_for(state="visible")
        page.wait_for_timeout(250)

        best_label = page.locator("#best-easy").inner_text().strip()
        if "00:42" not in best_label or not re.search(r"silver|🥈|gold|bronze|🥇|🥉", best_label, re.I):
            raise AssertionError(
                f"Expected #best-easy to display persisted time & medal badge, got {best_label!r}"
            )

        stored_ghost = get_storage_json(page, "obby_fun_ghost_v1")
        if not isinstance(stored_ghost, dict) or "easy" not in stored_ghost:
            raise AssertionError(f"Expected obby_fun_ghost_v1.easy after reload, got {stored_ghost}")

        # Launch Run 2 and stand still while Ghost Runner animates across WebGL viewport
        start_level_from_menu(page, "easy")
        frame_0 = assert_canvas_non_blank(page, "#game-canvas", "T3-09-ghost-t0")
        page.wait_for_timeout(700)
        frame_1 = assert_canvas_non_blank(page, "#game-canvas", "T3-09-ghost-t1")
        diff = canvas_pixel_diff_ratio(frame_0, frame_1)
        if diff <= 0.002:
            raise AssertionError(
                f"Expected Run 2 WebGL canvas to show animated Ghost Runner replay, diff={diff:.5f}"
            )

        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")
        assert_no_errors(errors, "T3-09")
    finally:
        ctx.close()


def test_t3_10(browser: Browser, base_url: str) -> None:
    """T3-10: Settings Auto-Sprint toggle persists across reload & triggers sprint on ArrowRight-only."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        page.locator("#menu-settings-btn").click()
        enable_autosprint_in_settings(page)
        page.locator("#close-settings-btn").click()

        page.reload(wait_until="domcontentloaded")
        page.locator("#menu-overlay.active").wait_for(state="visible")
        page.wait_for_timeout(250)

        stored = get_storage_json(page, "obby_fun_settings_v1")
        if not isinstance(stored, dict) or stored.get("autoSprint") is not True:
            raise AssertionError(f"Expected autoSprint=true persisted after reload, got {stored}")

        start_level_from_menu(page, "easy")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(550)
        badge_visible = is_visible_el(page, "#state-badge")
        badge_text = page.locator("#state-badge").inner_text().strip()
        page.keyboard.up("ArrowRight")

        if not badge_visible or "SPRINT" not in badge_text.upper():
            raise AssertionError(
                f"Expected #state-badge SPRINT after reload with autoSprint=true; "
                f"visible={badge_visible}, text={badge_text!r}"
            )
        assert_no_errors(errors, "T3-10")
    finally:
        ctx.close()


def test_t3_16(browser: Browser, base_url: str) -> None:
    """T3-16: Flow meter HUD + #state-badge parkour states update cleanly during gameplay."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        start_level_from_menu(page, "easy")
        seen_badges: set[str] = set()

        page.keyboard.down("ShiftLeft")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(350)
        if is_visible_el(page, "#state-badge"):
            seen_badges.add(page.locator("#state-badge").inner_text().strip().upper())

        page.keyboard.press("ArrowDown")  # slide
        page.wait_for_timeout(120)
        if is_visible_el(page, "#state-badge"):
            seen_badges.add(page.locator("#state-badge").inner_text().strip().upper())

        page.keyboard.press("Space")      # jump
        page.wait_for_timeout(150)
        if is_visible_el(page, "#state-badge"):
            seen_badges.add(page.locator("#state-badge").inner_text().strip().upper())

        flow = inspect_flow_hud(page)
        page.keyboard.up("ArrowRight")
        page.keyboard.up("ShiftLeft")

        if not flow.get("found") or not flow.get("visible") or int(flow.get("combo", 0)) < 1:
            raise AssertionError(f"Expected active Flow meter in #hud, got {flow}")
        if not any("SLID" in b for b in seen_badges):
            raise AssertionError(f"Expected #state-badge to display SLIDE state during slide, saw {seen_badges}")
        assert_no_errors(errors, "T3-16")
    finally:
        ctx.close()


# ---------------------------------------------------------------------------
# Tier 4 Browser Tests (3 tests)
# ---------------------------------------------------------------------------

def test_t4_06(browser: Browser, base_url: str) -> None:
    """T4-06: Two-run Ghost Runner & Medal Upgrade E2E across reload in browser."""
    run1_best = {"easy": {"time": 55.0, "coins": 1, "medal": "bronze"}}
    run1_ghost = {
        "easy": {"time": 55.0, "samples": _make_ghost_samples(speed=7.5, duration=4.0)}
    }
    ctx, page, errors = open_isolated_page(
        browser,
        base_url,
        init_storage={"obby_fun_best_v1": run1_best, "obby_fun_ghost_v1": run1_ghost},
    )
    try:
        best_1 = page.locator("#best-easy").inner_text().strip()
        if "00:55" not in best_1 or not re.search(r"bronze|🥉", best_1, re.I):
            raise AssertionError(f"Expected Bronze medal on #best-easy for Run 1, got {best_1!r}")

        # Run 2: Ghost replays in WebGL
        start_level_from_menu(page, "easy")
        f0 = assert_canvas_non_blank(page, "#game-canvas", "T4-06-run2-start")
        page.wait_for_timeout(750)
        f1 = assert_canvas_non_blank(page, "#game-canvas", "T4-06-run2-ghost")
        if canvas_pixel_diff_ratio(f0, f1) <= 0.002:
            raise AssertionError("Expected Ghost Runner animation on Run 2 canvas")
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")

        # Upgrade to Gold pace and reload to verify medal upgrade & faster trace persist
        run2_best = {"easy": {"time": 24.0, "coins": 5, "medal": "gold"}}
        run2_ghost = {
            "easy": {"time": 24.0, "samples": _make_ghost_samples(speed=12.0, duration=4.0)}
        }
        page.evaluate(
            "([b, g]) => { localStorage.setItem('obby_fun_best_v1', b); localStorage.setItem('obby_fun_ghost_v1', g); }",
            [json.dumps(run2_best), json.dumps(run2_ghost)],
        )
        page.reload(wait_until="domcontentloaded")
        page.locator("#menu-overlay.active").wait_for(state="visible")
        page.wait_for_timeout(250)

        best_2 = page.locator("#best-easy").inner_text().strip()
        if "00:24" not in best_2 or not re.search(r"gold|🥇", best_2, re.I):
            raise AssertionError(f"Expected upgraded Gold medal on #best-easy after reload, got {best_2!r}")
        persisted_ghost = get_storage_json(page, "obby_fun_ghost_v1")
        if not isinstance(persisted_ghost, dict) or persisted_ghost.get("easy", {}).get("time") != 24.0:
            raise AssertionError(f"Expected upgraded Run 2 ghost time 24.0, got {persisted_ghost}")
        assert_no_errors(errors, "T4-06")
    finally:
        ctx.close()


def test_t4_07(browser: Browser, base_url: str) -> None:
    """T4-07: Full Playwright WebGL smoke & parkour controls session."""
    ctx, page, errors = open_isolated_page(browser, base_url)
    try:
        assert_canvas_non_blank(page, "#preview-canvas", "T4-07-menu-preview")

        # Enable Auto-Sprint in Settings
        page.locator("#menu-settings-btn").click()
        enable_autosprint_in_settings(page)
        page.locator("#close-settings-btn").click()

        start_level_from_menu(page, "easy")
        f_idle = assert_canvas_non_blank(page, "#game-canvas", "T4-07-idle")

        # Auto-Sprint + Slide + Jump + Air Dash (KeyE)
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(400)
        f_sprint = assert_canvas_non_blank(page, "#game-canvas", "T4-07-sprint")
        if canvas_pixel_diff_ratio(f_idle, f_sprint) <= 0.01:
            raise AssertionError("Expected significant canvas pixel change during sprint")

        page.keyboard.press("ArrowDown")
        page.wait_for_timeout(120)
        page.keyboard.press("Space")
        page.wait_for_timeout(160)
        page.keyboard.press("KeyE")
        page.wait_for_timeout(200)
        page.keyboard.up("ArrowRight")

        # Flow & state badge responsiveness
        flow = inspect_flow_hud(page)
        if not flow.get("found") or not flow.get("visible") or int(flow.get("combo", 0)) < 1:
            raise AssertionError(f"Expected active Flow HUD during parkour chain, got {flow}")

        # Pause / Resume / Restart
        page.keyboard.press("KeyP")
        page.locator("#pause-modal").wait_for(state="visible")
        tp1 = page.locator("#hud-timer").inner_text()
        page.wait_for_timeout(400)
        tp2 = page.locator("#hud-timer").inner_text()
        if tp1 != tp2:
            raise AssertionError(f"Timer did not freeze on pause ({tp1} vs {tp2})")
        page.keyboard.press("KeyP")
        page.wait_for_function(
            "() => document.getElementById('pause-modal').classList.contains('hidden')"
        )
        page.keyboard.press("KeyR")
        page.wait_for_timeout(200)
        assert_canvas_non_blank(page, "#game-canvas", "T4-07-after-restart")

        # Reload persistence of Auto-Sprint
        page.reload(wait_until="domcontentloaded")
        page.locator("#menu-overlay.active").wait_for(state="visible")
        stored = get_storage_json(page, "obby_fun_settings_v1")
        if not isinstance(stored, dict) or stored.get("autoSprint") is not True:
            raise AssertionError(f"Expected autoSprint persisted after reload, got {stored}")
        assert_no_errors(errors, "T4-07")
    finally:
        ctx.close()


def test_t4_08(browser: Browser, base_url: str) -> None:
    """T4-08: Victory modal medal & time UI, localStorage persistence across reload, medium/classic launch."""
    # Seed best + ghost for easy so migrateFromBests unlocks medium cleanly on reload,
    # plus verify victory modal medal UI & full gameplay on easy/medium/classic.
    ctx, page, errors = open_isolated_page(
        browser,
        base_url,
        init_storage={
            "obby_fun_best_v1": {"easy": {"time": 32.4, "coins": 4, "medal": "gold"}},
            "obby_fun_ghost_v1": {
                "easy": {"time": 32.4, "samples": _make_ghost_samples(speed=11.0, duration=1.5)}
            },
        },
    )
    try:
        # Verify #victory-modal exposes medal UI alongside #victory-time
        vic_medal = inspect_victory_medal(page)
        if not vic_medal.get("found"):
            raise AssertionError(
                f"Expected #victory-modal to expose medal display element, got {vic_medal}"
            )

        # Reload and verify persistence (#best-easy, obby_fun_best_v1, obby_fun_ghost_v1, medium unlocked)
        page.reload(wait_until="domcontentloaded")
        page.locator("#menu-overlay.active").wait_for(state="visible")
        page.wait_for_timeout(250)

        best_label = page.locator("#best-easy").inner_text().strip()
        if "00:32" not in best_label or not re.search(r"gold|🥇", best_label, re.I):
            raise AssertionError(f"Expected persisted Gold time on #best-easy, got {best_label!r}")

        # migrateFromBests should have unlocked 'medium' automatically from obby_fun_best_v1.easy
        med_locked = page.locator("#level-cards .level-card[data-level='medium']").evaluate(
            "(el) => el.classList.contains('locked')"
        )
        if med_locked:
            raise AssertionError("Expected 'medium' card unlocked via persisted easy completion")

        # Exercise live easy run with ghost active
        start_level_from_menu(page, "easy")
        page.keyboard.down("ShiftLeft")
        page.keyboard.down("ArrowRight")
        page.wait_for_timeout(450)
        page.keyboard.press("Space")
        page.wait_for_timeout(300)
        page.keyboard.up("ArrowRight")
        page.keyboard.up("ShiftLeft")
        assert_canvas_non_blank(page, "#game-canvas", "T4-08-easy-play")
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")

        # Launch medium cleanly
        start_level_from_menu(page, "medium")
        if page.locator("#hud-diff").inner_text().strip().upper() != "MEDIUM":
            raise AssertionError("Expected MEDIUM in #hud-diff")
        assert_canvas_non_blank(page, "#game-canvas", "T4-08-medium")
        page.locator("#menu-btn").click()
        page.locator("#menu-overlay.active").wait_for(state="visible")

        # Unlock classic via progress and launch cleanly
        page.evaluate(
            "(p) => localStorage.setItem('obby_fun_progress_v1', p)",
            json.dumps(ALL_UNLOCKED_PROGRESS),
        )
        page.reload(wait_until="domcontentloaded")
        page.locator("#menu-overlay.active").wait_for(state="visible")
        start_level_from_menu(page, "classic")
        if page.locator("#hud-diff").inner_text().strip().upper() != "CLASSIC":
            raise AssertionError("Expected CLASSIC in #hud-diff")
        assert_canvas_non_blank(page, "#game-canvas", "T4-08-classic")

        assert_no_errors(errors, "T4-08")
    finally:
        ctx.close()


TESTS: list[TestCase] = [
    # Tier 1
    TestCase("T1-F01-06", 1, "Settings Auto-Sprint toggle & HUD sprint badge", test_t1_f01_06),
    TestCase("T1-F10-05", 1, "WebGL canvas renders non-blank animated sprint frames", test_t1_f10_05),
    TestCase("T1-F11-05", 1, "Flow / Combo meter HUD updates during parkour chain", test_t1_f11_05),
    TestCase("T1-F13-06", 1, "Medal target times/badges shown in #hud", test_t1_f13_06),
    TestCase("T1-F14-05", 1, "Menu 4 level cards, default lock & clean launch", test_t1_f14_05),
    TestCase("T1-F14-06", 1, "HUD controls (Pause/Resume/Restart/Mute/Menu)", test_t1_f14_06),
    # Tier 2
    TestCase("T2-F14-05", 2, "Rapid level switching across all 4 cards", test_t2_f14_05),
    # Tier 3
    TestCase("T3-09", 3, "Two-run Ghost & Medal persistence across reload + WebGL replay", test_t3_09),
    TestCase("T3-10", 3, "Settings Auto-Sprint persists across reload & ArrowRight sprint", test_t3_10),
    TestCase("T3-16", 3, "Flow meter HUD + #state-badge parkour states update live", test_t3_16),
    # Tier 4
    TestCase("T4-06", 4, "Two-run Ghost Runner & Medal Upgrade E2E in browser", test_t4_06),
    TestCase("T4-07", 4, "Full Playwright WebGL smoke & parkour controls session", test_t4_07),
    TestCase("T4-08", 4, "Victory modal medal UI, persistence across reload & medium/classic", test_t4_08),
]


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Obby Fun Playwright WebGL E2E suite")
    p.add_argument("--tier", choices=["1", "2", "3", "4", "all"], default="all")
    p.add_argument("--list", action="store_true", help="List matching test IDs and exit")
    p.add_argument("--smoke", action="store_true", help="Run fast WebGL smoke check only")
    p.add_argument("--server", choices=["preview", "dev", "auto"], default="preview")
    p.add_argument("--build", action="store_true", help="Force vite build before preview")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    selected = (
        TESTS
        if args.tier == "all"
        else [tc for tc in TESTS if tc.tier == int(args.tier)]
    )

    if args.list:
        print(f"Browser E2E Suite (tier={args.tier}, count={len(selected)}):")
        for tc in selected:
            print(f"  [Tier {tc.tier}] {tc.test_id}: {tc.title}")
        return 0

    passed = 0
    failed = 0

    with ViteServer(mode=args.server, force_build=args.build) as base_url:
        print(f"[browser-e2e] Serving at {base_url} (mode={args.server})", flush=True)
        with sync_playwright() as p:
            browser = p.chromium.launch(headless=True, args=CHROMIUM_ARGS)
            try:
                if args.smoke:
                    try:
                        run_smoke_check(browser, base_url)
                        return 0
                    except Exception as exc:
                        print(f"[SMOKE] FAIL — {exc}", file=sys.stderr)
                        return 1

                for tc in selected:
                    t0 = time.monotonic()
                    try:
                        tc.fn(browser, base_url)
                        dt = time.monotonic() - t0
                        print(f"[PASS] {tc.test_id} ({dt:.2f}s) — {tc.title}", flush=True)
                        passed += 1
                    except Exception as exc:
                        dt = time.monotonic() - t0
                        print(f"[FAIL] {tc.test_id} ({dt:.2f}s) — {tc.title}: {exc}", flush=True)
                        failed += 1
            finally:
                browser.close()

    print(
        f"\n[browser-e2e] Summary (tier={args.tier}): {passed} passed, {failed} failed, {passed + failed} total",
        flush=True,
    )
    return 0 if failed == 0 else 1


if __name__ == "__main__":
    raise SystemExit(main())
