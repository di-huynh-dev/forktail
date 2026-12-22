#!/bin/sh
# Forktail installer for macOS (Apple Silicon & Intel) and Linux (x86_64).
# Usage:
#   curl -fsSL https://raw.githubusercontent.com/di-huynh-dev/forktail/main/install.sh | sh
#
# Optional environment variables:
#   INSTALL_DIR  Override installation directory (default: /Applications on macOS,
#                or ~/Applications if /Applications is not writable; ~/.local/bin on Linux)

set -eu

REPO="di-huynh-dev/forktail"
RELEASES_BASE="https://github.com/${REPO}/releases/latest/download"

log() {
  printf '%s\n' "$*"
}

fail() {
  printf 'Error: %s\n' "$*" >&2
  exit 1
}

need_cmd() {
  command -v "$1" >/dev/null 2>&1 || fail "Required command not found: $1"
}

TMP_DIR=""
cleanup() {
  if [ -n "$TMP_DIR" ] && [ -d "$TMP_DIR" ]; then
    rm -rf "$TMP_DIR"
  fi
}
trap cleanup EXIT INT TERM

install_macos() {
  arch="$(uname -m)"
  case "$arch" in
    arm64|aarch64)
      asset="Forktail_aarch64.app.tar.gz"
      arch_label="Apple Silicon"
      ;;
    x86_64)
      asset="Forktail_x64.app.tar.gz"
      arch_label="Intel"
      ;;
    *)
      fail "Unsupported macOS architecture: ${arch}"
      ;;
  esac

  if [ -n "${INSTALL_DIR:-}" ]; then
    dest_dir="$INSTALL_DIR"
  elif [ -w "/Applications" ]; then
    dest_dir="/Applications"
  else
    dest_dir="${HOME}/Applications"
  fi
  mkdir -p "$dest_dir"

  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/forktail-install.XXXXXX")"
  archive="${TMP_DIR}/${asset}"
  url="${RELEASES_BASE}/${asset}"

  log "Downloading Forktail for macOS (${arch_label})..."
  curl -fL --progress-bar "$url" -o "$archive"

  log "Extracting Forktail.app..."
  tar -xzf "$archive" -C "$TMP_DIR"
  [ -d "${TMP_DIR}/Forktail.app" ] || fail "Archive did not contain Forktail.app"

  target_app="${dest_dir}/Forktail.app"
  if [ -e "$target_app" ]; then
    log "Replacing existing ${target_app}..."
    rm -rf "$target_app"
  fi
  mv "${TMP_DIR}/Forktail.app" "$target_app"

  version=""
  if [ -x /usr/libexec/PlistBuddy ] && [ -f "${target_app}/Contents/Info.plist" ]; then
    version="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleShortVersionString' "${target_app}/Contents/Info.plist" 2>/dev/null || true)"
  fi

  if [ -n "$version" ]; then
    log "Forktail v${version} installed to ${target_app}"
  else
    log "Forktail installed to ${target_app}"
  fi
  log "Launch it from Spotlight or run: open \"${target_app}\""
}

install_linux() {
  arch="$(uname -m)"
  case "$arch" in
    x86_64|amd64) ;;
    *)
      fail "Unsupported Linux architecture: ${arch} (download manually from https://github.com/${REPO}/releases/latest)"
      ;;
  esac

  TMP_DIR="$(mktemp -d "${TMPDIR:-/tmp}/forktail-install.XXXXXX")"
  appimage_url="${RELEASES_BASE}/Forktail_amd64.AppImage"

  dest_dir="${INSTALL_DIR:-${HOME}/.local/bin}"
  mkdir -p "$dest_dir"
  target_bin="${dest_dir}/forktail"

  log "Downloading Forktail AppImage..."
  curl -fL --progress-bar "$appimage_url" -o "${TMP_DIR}/forktail.AppImage"
  chmod +x "${TMP_DIR}/forktail.AppImage"
  mv "${TMP_DIR}/forktail.AppImage" "$target_bin"

  log "Forktail installed to ${target_bin}"
  case ":${PATH}:" in
    *":${dest_dir}:"*)
      log "Run it with: forktail"
      ;;
    *)
      log "Add ${dest_dir} to your PATH, or run it with: \"${target_bin}\""
      ;;
  esac
}

main() {
  need_cmd curl
  os="$(uname -s)"
  case "$os" in
    Darwin)
      need_cmd tar
      install_macos
      ;;
    Linux)
      install_linux
      ;;
    *)
      fail "Unsupported OS: ${os}. Download an installer from https://github.com/${REPO}/releases/latest"
      ;;
  esac
}

main "$@"
