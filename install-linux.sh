#!/usr/bin/env bash
set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BIN_DIR="$HOME/.local/bin"
ICON_DIR="$HOME/.local/share/icons/hicolor/scalable/apps"
PNG_ICON_DIR="$HOME/.local/share/icons/hicolor/512x512/apps"
PIXMAPS_DIR="$HOME/.local/share/pixmaps"
DESKTOP_DIR="$HOME/.local/share/applications"

echo "=== Instalador de Eigenblick para Linux ==="

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo "Error: necesitas Node.js (>= 18) y npm instalados."
  echo "  Debian/Ubuntu: sudo apt install nodejs npm"
  echo "  Fedora:        sudo dnf install nodejs npm"
  echo "  Arch:          sudo pacman -S nodejs npm"
  exit 1
fi

cd "$APP_DIR"
echo "1/3 Instalando dependencias..."
npm install --no-audit --no-fund

echo "2/3 Compilando Eigenblick..."
npm run build

echo "3/3 Creando lanzador de escritorio e icono..."
mkdir -p "$BIN_DIR" "$ICON_DIR" "$PNG_ICON_DIR" "$PIXMAPS_DIR" "$DESKTOP_DIR"
cp "$APP_DIR/build/icon.svg" "$ICON_DIR/eigenblick.svg"
cp "$APP_DIR/build/icon.png" "$PNG_ICON_DIR/eigenblick.png"
cp "$APP_DIR/build/icon.png" "$PIXMAPS_DIR/eigenblick.png"

cat > "$BIN_DIR/eigenblick" <<EOF
#!/usr/bin/env bash
exec "$APP_DIR/node_modules/.bin/electron" --class=eigenblick --disable-features=Vulkan,DefaultANGLEVulkan,VulkanFromANGLE --use-angle=gl "$APP_DIR" "\$@"
EOF
chmod +x "$BIN_DIR/eigenblick"

cat > "$DESKTOP_DIR/eigenblick.desktop" <<EOF
[Desktop Entry]
Name=Eigenblick
Comment=Visualización molecular de un vistazo — Visor 3D y analizador computacional local
Exec=$BIN_DIR/eigenblick %U
Icon=eigenblick
Terminal=false
Type=Application
Categories=Science;Chemistry;Education;
StartupWMClass=eigenblick
EOF

command -v gtk-update-icon-cache >/dev/null 2>&1 && gtk-update-icon-cache -f -t "$HOME/.local/share/icons/hicolor" 2>/dev/null || true
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$DESKTOP_DIR" 2>/dev/null || true

echo ""
echo "✓ Eigenblick instalado correctamente."
echo "  - Ábrelo desde tu menú de aplicaciones buscando 'Eigenblick'"
echo "  - O desde la terminal ejecutando: eigenblick"
