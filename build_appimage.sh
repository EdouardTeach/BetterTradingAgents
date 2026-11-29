#!/usr/bin/env bash
# Construit une AppImage x86_64 avec un Python autonome et ses dépendances.
set -Eeuo pipefail

APP_NAME="BetterTradingAgents"
APP_ID="bettertradingagents"
ROOT="$(pwd -P)"
KIT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd -P)"
BUILD_ROOT="${BUILD_DIR:-$ROOT/build/appimage}"
APPDIR="$BUILD_ROOT/${APP_NAME}.AppDir"
OUTPUT="$ROOT/${APP_NAME}-x86_64.AppImage"
PYTHON_VERSION="${BTA_PYTHON_VERSION:-3.12}"

if [[ ! -f "$ROOT/pyproject.toml" || ! -d "$ROOT/app" || ! -d "$ROOT/static" ]]; then
  echo "Erreur : lancer ce script depuis la racine du projet (pyproject.toml, app/, static/ requis)." >&2
  exit 2
fi
command -v uv >/dev/null || { echo "Erreur : uv est requis pour construire l'AppImage." >&2; exit 2; }
command -v curl >/dev/null || { echo "Erreur : curl est requis." >&2; exit 2; }
command -v file >/dev/null || { echo "Erreur : file est requis." >&2; exit 2; }

rm -rf -- "$APPDIR"
mkdir -p "$APPDIR/usr/bin" "$APPDIR/usr/share/applications" \
  "$APPDIR/usr/share/icons/hicolor/256x256/apps" "$APPDIR/opt/bta" \
  "$APPDIR/opt/python" "$BUILD_ROOT"

# Copier uniquement le code de l'application et ses ressources statiques.
cp -a "$ROOT/app" "$APPDIR/opt/bta/app"
cp -a "$ROOT/static" "$APPDIR/opt/bta/static"
cp "$ROOT/pyproject.toml" "$APPDIR/opt/bta/pyproject.toml"
[[ ! -f "$ROOT/uv.lock" ]] || cp "$ROOT/uv.lock" "$APPDIR/opt/bta/uv.lock"
cp "$KIT_DIR/desktop_launcher.py" "$APPDIR/opt/bta/desktop_launcher.py"
# Le .env applicatif est injecté dans le répertoire utilisateur, pas embarqué.

# uv télécharge une distribution CPython autonome (python-build-standalone).
uv python install --install-dir "$APPDIR/opt/python" "$PYTHON_VERSION"
PYTHON="$(find -L "$APPDIR/opt/python" -type f -name "python${PYTHON_VERSION}" -print -quit)"
if [[ -z "$PYTHON" ]]; then
  echo "Erreur : interpréteur Python ${PYTHON_VERSION} introuvable après uv python install." >&2
  exit 3
fi
chmod u+x "$PYTHON"
PYTHON_REL="$(realpath --relative-to="$APPDIR/opt/python" "$PYTHON")"
ln -s "$PYTHON_REL" "$APPDIR/opt/python/python-runtime"

# Exporter le graphe de dépendances du projet, puis l'installer dans le Python inclus.
# Le runtime AppImage ne dépend donc pas d'un environnement virtuel au chemin fixe.
uv export --project "$ROOT" --no-dev --format requirements-txt --no-emit-project \
  --output-file "$BUILD_ROOT/requirements-appimage.txt"
# Qt est préférable à GTK/WebKit pour une AppImage autonome : il évite de dépendre
# du backend GTK/WebKit installé sur l'hôte. Les bibliothèques Qt restent volumineuses
# et doivent être vérifiées sur les distributions cibles.
uv pip install --target "$APPDIR/opt/bta/site-packages" \
  --python-version "$PYTHON_VERSION" --python-platform x86_64-unknown-linux-gnu \
  --requirement "$BUILD_ROOT/requirements-appimage.txt" 'pywebview[qt]'

if [[ -f "$ROOT/static/logo.png" ]]; then
  ICON="$ROOT/static/logo.png"
else
  ICON="$KIT_DIR/logo.png"
  echo "Info : static/logo.png absent ; l'icône placeholder du kit est utilisée." >&2
fi
cp "$ICON" "$APPDIR/usr/share/icons/hicolor/256x256/apps/${APP_ID}.png"
cp "$ICON" "$APPDIR/${APP_ID}.png"

cat > "$APPDIR/${APP_ID}.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=${APP_NAME}
Comment=Assistant de trading local
Exec=AppRun
Icon=${APP_ID}
Categories=Office;Finance;
Terminal=false
StartupNotify=true
EOF
cp "$APPDIR/${APP_ID}.desktop" "$APPDIR/usr/share/applications/${APP_ID}.desktop"

cat > "$APPDIR/AppRun" <<'EOF'
#!/usr/bin/env bash
set -Eeuo pipefail
HERE="$(dirname -- "$(readlink -f -- "$0")")"
PYTHON="$HERE/opt/python/python-runtime"
if [[ ! -x "$PYTHON" ]]; then
  echo "Python embarqué introuvable dans l'AppImage." >&2
  exit 1
fi
export BTA_APP_ROOT="$HERE/opt/bta"
export PYTHONPATH="$BTA_APP_ROOT/site-packages:$BTA_APP_ROOT${PYTHONPATH:+:$PYTHONPATH}"
exec "$PYTHON" "$BTA_APP_ROOT/desktop_launcher.py" "$@"
EOF
chmod 0755 "$APPDIR/AppRun"

# Télécharger l'outil AppImage officiel si l'appelant n'en fournit pas.
APPIMAGETOOL="${APPIMAGETOOL:-$BUILD_ROOT/appimagetool-x86_64.AppImage}"
if [[ ! -x "$APPIMAGETOOL" ]]; then
  curl -fL --retry 3 -o "$APPIMAGETOOL" \
    "https://github.com/AppImage/AppImageKit/releases/download/continuous/appimagetool-x86_64.AppImage"
  chmod 0755 "$APPIMAGETOOL"
fi
TMP_OUTPUT="${OUTPUT}.tmp"
rm -f -- "$TMP_OUTPUT"
ARCH=x86_64 "$APPIMAGETOOL" "$APPDIR" "$TMP_OUTPUT"
chmod 0755 "$TMP_OUTPUT"
mv -f -- "$TMP_OUTPUT" "$OUTPUT"
file "$OUTPUT"
echo "AppImage créée : $OUTPUT"
