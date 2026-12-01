#!/usr/bin/env python3
"""Obby Fun — Unified E2E Test Suite Runner (Physics + Browser).

Orchestrates:
  - Physics E2E: `node --import ./tools/register.mjs tests/e2e/run_physics_e2e.mjs`
  - Browser E2E: `<python> tests/e2e/run_browser_e2e.py`

Usage:
  python tests/e2e/run_all.py [--tier 1|2|3|4|all] [--list] [--suite physics|browser|all] [--smoke] [--server preview|dev|auto] [--build]
"""

from __future__ import annotations

import argparse
import shutil
import subprocess
import sys
import time
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
PHYSICS_SCRIPT = REPO_ROOT / "tests" / "e2e" / "run_physics_e2e.mjs"
BROWSER_SCRIPT = REPO_ROOT / "tests" / "e2e" / "run_browser_e2e.py"


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description="Unified Obby Fun E2E runner")
    p.add_argument("--tier", choices=["1", "2", "3", "4", "all"], default="all")
    p.add_argument("--list", action="store_true", help="List matching test cases without running")
    p.add_argument("--suite", choices=["physics", "browser", "all"], default="all")
    p.add_argument("--smoke", action="store_true", help="Run browser WebGL smoke check")
    p.add_argument("--server", choices=["preview", "dev", "auto"], default="preview")
    p.add_argument("--build", action="store_true", help="Force vite build before preview")
    return p.parse_args(argv)


def run_step(label: str, cmd: list[str]) -> tuple[str, int, float]:
    print(f"\n=== [{label}] {' '.join(cmd)} ===", flush=True)
    t0 = time.monotonic()
    res = subprocess.run(cmd, cwd=str(REPO_ROOT))
    dt = time.monotonic() - t0
    return label, res.returncode, dt


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    results: list[tuple[str, int, float]] = []

    run_physics = args.suite in ("physics", "all") and not args.smoke
    run_browser = args.suite in ("browser", "all")

    if args.smoke and args.suite == "physics":
        print(
            "[run_all] Note: --smoke is browser-only; skipping physics suite.",
            flush=True,
        )

    if run_physics:
        node_exe = shutil.which("node")
        if not node_exe:
            print("[run_all] ERROR: `node` executable not found on PATH", file=sys.stderr)
            return 1
        if not PHYSICS_SCRIPT.exists():
            print(
                f"[run_all] ERROR: Physics E2E script not found: {PHYSICS_SCRIPT}",
                file=sys.stderr,
            )
            results.append(("physics", 1, 0.0))
        else:
            cmd = [
                node_exe,
                "--import",
                "./tools/register.mjs",
                str(PHYSICS_SCRIPT),
                "--tier",
                args.tier,
            ]
            if args.list:
                cmd.append("--list")
            results.append(run_step("physics", cmd))

    if run_browser:
        if not BROWSER_SCRIPT.exists():
            print(
                f"[run_all] ERROR: Browser E2E script not found: {BROWSER_SCRIPT}",
                file=sys.stderr,
            )
            results.append(("browser", 1, 0.0))
        else:
            cmd = [
                sys.executable,
                str(BROWSER_SCRIPT),
                "--tier",
                args.tier,
                "--server",
                args.server,
            ]
            if args.list:
                cmd.append("--list")
            if args.smoke:
                cmd.append("--smoke")
            if args.build:
                cmd.append("--build")
            results.append(run_step("browser", cmd))

    print("\n=== Unified E2E Summary ===", flush=True)
    all_ok = True
    for label, code, dt in results:
        status = "PASS" if code == 0 else f"FAIL (exit {code})"
        print(f"  - {label:8s}: {status} ({dt:.2f}s)", flush=True)
        if code != 0:
            all_ok = False

    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
