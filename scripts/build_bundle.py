"""Freeze the app and archive the executable with its bundled runtime."""

import os
import platform as _platform
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NAME = "bettertradingagents"


def _platform_tag() -> tuple[str, str]:
    if os.name == "nt":
        return "windows-x64", "zip"
    if sys.platform == "darwin":
        arch = "arm64" if _platform.machine() == "arm64" else "x64"
        return f"macos-{arch}", "gztar"
    return "linux-x64", "gztar"


def _macos_icns(work: Path) -> Path | None:
    """Build a native .icns from static/favicon.png using built-in macOS tools."""
    src = ROOT / "static" / "favicon.png"
    if not src.is_file():
        return None
    iconset = work / "AppIcon.iconset"
    iconset.mkdir(parents=True, exist_ok=True)
    for size in (16, 32, 128, 256, 512):
        out = iconset / f"icon_{size}x{size}.png"
        subprocess.run(["sips", "-z", str(size), str(size), str(src), "--out", str(out)], check=True)
        if size <= 256:
            out2x = iconset / f"icon_{size}x{size}@2x.png"
            subprocess.run(["sips", "-z", str(size * 2), str(size * 2), str(src), "--out", str(out2x)], check=True)
    icns = work / "AppIcon.icns"
    subprocess.run(["iconutil", "-c", "icns", str(iconset), "-o", str(icns)], check=True)
    return icns


def build(output: Path, desktop: bool = False) -> Path:
    output.mkdir(parents=True, exist_ok=True)
    platform_tag, archive_format = _platform_tag()
    is_mac_desktop = sys.platform == "darwin" and desktop
    bundle_name = "BetterTradingAgents" if is_mac_desktop else NAME
    with tempfile.TemporaryDirectory(prefix="bta-build-") as temp:
        work = Path(temp)
        dist = work / "dist"
        options: list[str] = []
        if desktop:
            options += ["--windowed", "--collect-all", "webview"]
            if os.name == "nt":
                options += ["--icon", str(ROOT / "static" / "favicon.ico")]
            elif sys.platform == "darwin":
                options += ["--osx-bundle-identifier", "com.bettertradingagents.app"]
                icns = _macos_icns(work)
                if icns:
                    options += ["--icon", str(icns)]
            else:
                options += ["--icon", str(ROOT / "static" / "favicon.ico")]
        subprocess.run(
            [
                sys.executable, "-m", "PyInstaller", "--noconfirm", "--noupx",
                "--name", bundle_name,
                "--distpath", str(dist),
                "--workpath", str(work / "build"),
                "--specpath", temp,
                "--paths", str(ROOT),
                "--add-data", f"{ROOT / 'static'}:static",
                "--collect-data", "agents",
                *options,
                str(ROOT / "scripts" / ("desktop.py" if desktop else "bundle_entry.py")),
            ],
            cwd=ROOT,
            check=True,
        )
        if is_mac_desktop:
            stage = work / "dmg-stage"
            stage.mkdir(parents=True, exist_ok=True)
            app_bundle = dist / f"{bundle_name}.app"
            shutil.copytree(app_bundle, stage / f"{bundle_name}.app", symlinks=True)
            (stage / "Applications").symlink_to("/Applications")
            for filename in ("LICENSE", ".env.example"):
                shutil.copy2(ROOT / filename, stage)
            dmg = output / f"BetterTradingAgents-{platform_tag}.dmg"
            subprocess.run(
                [
                    "hdiutil", "create",
                    "-volname", "BetterTradingAgents",
                    "-srcfolder", str(stage),
                    "-ov", "-format", "UDZO",
                    str(dmg),
                ],
                check=True,
            )
            return dmg
        for filename in ("LICENSE", ".env.example"):
            shutil.copy2(ROOT / filename, dist / bundle_name)
        archive = shutil.make_archive(
            str(output / f"{NAME}-{'desktop-' if desktop else ''}{platform_tag}"), archive_format,
            root_dir=dist, base_dir=bundle_name,
        )
    return Path(archive)


if __name__ == "__main__":
    print(build(Path(sys.argv[1]).resolve(), desktop="--desktop" in sys.argv[2:]))
