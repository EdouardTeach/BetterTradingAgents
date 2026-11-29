#!/usr/bin/env python3
"""Lance BetterTradingAgents localement dans une fenêtre web de bureau."""
from __future__ import annotations

import os
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path


def _find_app_root() -> Path:
    configured = os.environ.get("BTA_APP_ROOT")
    if configured:
        root = Path(configured).expanduser().resolve()
    else:
        # En développement, le launcher peut être placé à la racine du dépôt.
        root = Path(__file__).resolve().parent
    if not (root / "app" / "main.py").is_file():
        raise FileNotFoundError(f"Application introuvable sous {root} (app/main.py)")
    return root


def _free_loopback_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _ready(url: str, process: subprocess.Popen, timeout: float = 45.0) -> bool:
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        if process.poll() is not None:
            raise RuntimeError(f"Le serveur s'est arrêté prématurément (code {process.returncode}).")
        try:
            with urllib.request.urlopen(url, timeout=1.0) as response:
                if 200 <= response.status < 500:
                    return True
        except (urllib.error.URLError, TimeoutError, OSError):
            time.sleep(0.25)
    return False


def _stop(process: subprocess.Popen | None) -> None:
    if process is None or process.poll() is not None:
        return
    process.terminate()
    try:
        process.wait(timeout=8)
    except subprocess.TimeoutExpired:
        process.kill()
        process.wait(timeout=3)


def main() -> int:
    root = _find_app_root()
    data_dir = Path(os.environ.get("BTA_DATA_DIR", "~/.local/share/BetterTradingAgents")).expanduser()
    data_dir.mkdir(parents=True, exist_ok=True)
    os.chmod(data_dir, 0o700)
    os.environ.setdefault("DB_PATH", str(data_dir / "portfolio.db"))
    env = os.environ.copy()
    env["BTA_APP_ROOT"] = str(root)
    env["BTA_DATA_DIR"] = str(data_dir)
    env["XDG_DATA_HOME"] = str(data_dir.parent)
    env["PYTHONPATH"] = os.pathsep.join(filter(None, [str(root / "site-packages"), str(root), env.get("PYTHONPATH", "")]))
    # Le cwd permet aux applications/configurations utilisant des chemins relatifs
    # de garder la base SQLite et le .env hors de l'AppImage en lecture seule.
    env["BTA_ENV_FILE"] = str(data_dir / ".env")
    project_env = root / ".env"
    user_env = data_dir / ".env"
    if project_env.is_file() and not user_env.exists():
        user_env.write_bytes(project_env.read_bytes())
        os.chmod(user_env, 0o600)

    port = _free_loopback_port()
    url = f"http://127.0.0.1:{port}/"
    command = [sys.executable, "-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", str(port), "--log-level", "warning"]
    process: subprocess.Popen | None = None
    try:
        process = subprocess.Popen(command, cwd=data_dir, env=env, close_fds=True)
        if not _ready(url, process):
            raise TimeoutError(f"Le serveur n'a pas répondu dans le délai imparti : {url}")
        try:
            import webview  # type: ignore[import-not-found]
        except (ImportError, RuntimeError) as exc:
            print(
                f"Erreur : pywebview est indisponible ({exc}). "
                "Ouverture de BetterTradingAgents dans le navigateur par défaut.",
                file=sys.stderr,
            )
            webbrowser.open(url, new=1, autoraise=True)
            print(f"BetterTradingAgents est accessible à {url}. Fermez cette fenêtre ou interrompez le processus pour arrêter le serveur.")
            while process.poll() is None:
                time.sleep(0.5)
        else:
            try:
                webview.create_window("BetterTradingAgents", url, width=1280, height=850, min_size=(900, 620), text_select=True)
                webview.start()
            except Exception as exc:
                print(f"Fenêtre native indisponible ({exc}); ouverture dans le navigateur.", file=sys.stderr)
                webbrowser.open(url, new=1, autoraise=True)
                print("Le serveur reste actif jusqu'à l'arrêt du processus (Ctrl+C dans ce terminal).")
                while process.poll() is None:
                    time.sleep(0.5)
        return 0
    except KeyboardInterrupt:
        return 0
    finally:
        _stop(process)


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as exc:
        print(f"BetterTradingAgents : {exc}", file=sys.stderr)
        raise SystemExit(1)
