#!/bin/sh
# Runs inside cage: remembers the Wayland socket (the backend opens mpv
# windows on it), waits for the backend, then shows the UI in Chromium.
set -u
PORT="${LIZMAOS_PORT:-8080}"
RUN="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}/lizmaos"
mkdir -p "$RUN"
printf '%s\n' "${WAYLAND_DISPLAY:-wayland-0}" > "$RUN/wayland-display"

PROFILE="$HOME/.local/share/lizmaos/chromium"
mkdir -p "$PROFILE"
# No "Chromium didn't shut down correctly" bubble after pulling the plug.
if [ -f "$PROFILE/Default/Preferences" ]; then
  sed -i 's/"exited_cleanly":false/"exited_cleanly":true/; s/"exit_type":"[^"]*"/"exit_type":"Normal"/' "$PROFILE/Default/Preferences"
fi

i=0
until curl -fs -o /dev/null "http://127.0.0.1:$PORT/api/state"; do
  i=$((i + 1))
  [ "$i" -gt 120 ] && break
  sleep 0.5
done

CHROMIUM="$(command -v chromium || command -v chromium-browser)"
exec "$CHROMIUM" \
  --kiosk \
  --ozone-platform=wayland \
  --noerrdialogs \
  --disable-infobars \
  --no-first-run \
  --disable-session-crashed-bubble \
  --disable-features=Translate,MediaRouter \
  --password-store=basic \
  --check-for-update-interval=31536000 \
  --overscroll-history-navigation=0 \
  --disable-pinch \
  --autoplay-policy=no-user-gesture-required \
  --user-data-dir="$PROFILE" \
  "http://127.0.0.1:$PORT/"
