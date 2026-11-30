#!/usr/bin/env bash
# Instalador de Jarvis para macOS y Linux en una sola línea.
#
#   curl -fsSL https://raw.githubusercontent.com/EricTechPro/jarvis/main/get.sh | bash
#
# macOS: descarga el DMG más reciente para el procesador de tu Mac, instala Jarvis.app en /Applications (o en
# ~/Applications si no puedes escribir en /Applications) y lo abre. Los archivos descargados con curl no tienen
# la marca de cuarentena de Gatekeeper, así que la versión sin firma se abre sin el aviso de archivo dañado.
# Linux (beta, x86_64): guarda el AppImage en ~/Applications, añade una entrada al menú y lo abre.
#
# Opciones:
#   --version <tag>   instala esa versión (por ejemplo, v0.2.0) en lugar de la más reciente
#   --no-open         instala sin iniciar Jarvis
#   -h, --help        muestra esta ayuda
#
# Variables de entorno:
#   JARVIS_VERSION    equivale a --version
#   JARVIS_REPO       propietario/repositorio de GitHub (por defecto, EricTechPro/jarvis)
#   JARVIS_URL        URL exacta del archivo que se instalará (admite file:// para pruebas)
#   JARVIS_APP_DIR    carpeta de destino (por defecto, /Applications en macOS y ~/Applications en Linux)
#
# Written for bash 3.2 (stock macOS). The whole script lives in main(), called on the last line, so a
# download cut off halfway through runs nothing.

set -euo pipefail

say()  { printf '%s\n' "$*"; }
warn() { printf 'aviso: %s\n' "$*" >&2; }
die()  { printf 'error: %s\n' "$1" >&2; exit "${2:-1}"; }
have() { command -v "$1" >/dev/null 2>&1; }

usage() { sed -n '2,21p' "${BASH_SOURCE[0]:-$0}" 2>/dev/null | sed 's/^# \{0,1\}//' || true; }

# Release asset names. Keep in step with the "Attach to a draft release" step in .github/workflows/release.yml.
asset_for() {
  case "$1" in
    Darwin-arm64) echo "Jarvis-macos-arm64.dmg" ;;
    Darwin-x86_64) echo "Jarvis-macos-x64.dmg" ;;
    Linux-x86_64) echo "Jarvis-linux-x64.AppImage" ;;
    *) return 1 ;;
  esac
}

install_macos() {
  local file="$1" tmp="$2" open="$3" mnt app dest
  mnt="$tmp/mnt"
  mkdir -p "$mnt"
  hdiutil attach -nobrowse -readonly -noautoopen -mountpoint "$mnt" "$file" >/dev/null 2>&1 \
    || die "no se pudo abrir la imagen de disco descargada."
  app=""
  for app in "$mnt"/*.app; do break; done
  if [ -z "$app" ] || [ ! -d "$app" ]; then
    hdiutil detach -quiet "$mnt" || true
    die "la imagen de disco no contiene la aplicación."
  fi

  dest="${JARVIS_APP_DIR:-/Applications}"
  if [ -z "${JARVIS_APP_DIR:-}" ] && [ ! -w "$dest" ]; then
    dest="$HOME/Applications"
    mkdir -p "$dest"
    warn "no tienes permiso de escritura en /Applications; Jarvis se instalará en $dest."
  fi

  # Quit a running copy first so the new one replaces it cleanly.
  osascript -e 'tell application id "com.erictech.jarvis" to quit' >/dev/null 2>&1 || true
  # The menu bar app keeps running after that quit, so the old version would stay in memory: end it and its helpers
  # (the Node sidecar leads its own process group and outlives it otherwise), waiting up to 5 s.
  pkill -f '/Jarvis\.app/Contents/MacOS/' >/dev/null 2>&1 || true
  for _ in 1 2 3 4 5; do pgrep -f '/Jarvis\.app/Contents/MacOS/' >/dev/null 2>&1 || break; sleep 1; done

  say "-> Instalando en $dest/Jarvis.app"
  rm -rf "$dest/Jarvis.app"
  ditto "$app" "$dest/Jarvis.app" || { hdiutil detach -quiet "$mnt" || true; die "no se pudo copiar Jarvis.app a $dest."; }
  hdiutil detach -quiet "$mnt" || true
  # Belt and braces: curl sets no quarantine flag, but clear one if something else did.
  xattr -dr com.apple.quarantine "$dest/Jarvis.app" 2>/dev/null || true

  if [ "$open" -eq 1 ]; then open "$dest/Jarvis.app"; fi
  say "Jarvis se instaló en $dest/Jarvis.app"
}

install_linux() {
  local file="$1" open="$2" dir bin apps
  dir="${JARVIS_APP_DIR:-$HOME/Applications}"
  mkdir -p "$dir"
  bin="$dir/Jarvis.AppImage"
  apps="${XDG_DATA_HOME:-$HOME/.local/share}/applications"
  mkdir -p "$apps"

  pkill -f "$bin" >/dev/null 2>&1 || true
  say "-> Instalando en $bin"
  cp "$file" "$bin.new"
  chmod +x "$bin.new"
  mv -f "$bin.new" "$bin"

  cat > "$apps/jarvis.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Jarvis
Comment=Asistente de IA para el escritorio
Exec="$bin" %U
Terminal=false
Categories=Utility;
EOF

  if ! ldconfig -p 2>/dev/null | grep -q 'libfuse\.so\.2'; then
    warn "los AppImage necesitan FUSE 2 (libfuse2 / fuse-libs). Si Jarvis no se inicia, instala FUSE 2 con tu gestor de paquetes."
  fi

  if [ "$open" -eq 1 ]; then
    if [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
      nohup "$bin" >/dev/null 2>&1 &
    else
      say "No se encontró una sesión de escritorio. Abre Jarvis desde el menú de aplicaciones."
    fi
  fi
  say "Jarvis se instaló en $bin"
}

main() {
  local version="${JARVIS_VERSION:-}" open=1
  local repo="${JARVIS_REPO:-EricTechPro/jarvis}"

  while [ $# -gt 0 ]; do
    case "$1" in
      --version) [ $# -ge 2 ] || die "--version requiere una etiqueta de versión, por ejemplo, v0.2.0" 64; version="$2"; shift 2 ;;
      --version=*) version="${1#--version=}"; shift ;;
      --no-open) open=0; shift ;;
      -h|--help) usage; exit 0 ;;
      *) die "opción desconocida: $1 (prueba --help)" 64 ;;
    esac
  done

  if [ "$(id -u)" -eq 0 ]; then
    die "no ejecutes el instalador como root ni con sudo. Usa tu cuenta habitual."
  fi
  have curl || die "no se encontró curl. Instálalo y vuelve a ejecutar el instalador." 69

  local os arch
  os="$(uname -s)"
  arch="$(uname -m)"
  case "$arch" in aarch64) arch="arm64" ;; amd64) arch="x86_64" ;; esac
  # A shell running under Rosetta reports x86_64 on Apple silicon; install the native build anyway.
  if [ "$os" = Darwin ] && [ "$(sysctl -n sysctl.proc_translated 2>/dev/null || echo 0)" = 1 ]; then arch="arm64"; fi

  local name
  name="$(asset_for "$os-$arch")" || die "todavía no hay una versión de Jarvis para $os $arch. Hay versiones para macOS (Apple silicon e Intel) y Linux x86_64. En Windows, usa get.ps1." 1
  if [ "$os" = Darwin ] && ! { have hdiutil && have ditto; }; then die "no se encontraron hdiutil y ditto. Comprueba que estás en macOS." 69; fi

  local url="${JARVIS_URL:-}"
  if [ -z "$url" ]; then
    if [ -n "$version" ]; then url="https://github.com/$repo/releases/download/$version/$name"
    else url="https://github.com/$repo/releases/latest/download/$name"
    fi
  fi

  local tmp
  tmp="$(mktemp -d 2>/dev/null || mktemp -d -t jarvis)"
  # shellcheck disable=SC2064
  trap "hdiutil detach -quiet '$tmp/mnt' >/dev/null 2>&1 || true; rm -rf '$tmp'" EXIT INT TERM

  say "Instalador de Jarvis"
  say "-> Descargando $url"
  curl -fL --progress-bar "$url" -o "$tmp/$name" \
    || die "no se pudo descargar $url. Comprueba tu conexión a Internet y que la versión exista." 1

  if [ "$os" = Darwin ]; then install_macos "$tmp/$name" "$tmp" "$open"
  else install_linux "$tmp/$name" "$open"
  fi
}

main "$@"
