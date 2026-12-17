#!/bin/bash
# Liżma OS – installer for Raspberry Pi 4 (Raspberry Pi OS Lite 64-bit,
# Bookworm or Trixie). Run from the cloned repository:
#
#   sudo ./install.sh
#
# Safe to run again: that is also how you update (git pull, then this).
# Options (environment variables):
#   LIZMAOS_USER=pi          account that runs the TV (default: the one using sudo)
#   LIZMAOS_NAME="Liżma OS"  name phones show for Spotify / AirPlay / YouTube / Bluetooth
set -euo pipefail
umask 022

DEST=/opt/lizmaos
ETC=/etc/lizmaos
LOG=/var/log/lizmaos-install.log
SRC="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then
  echo "Uruchom przez sudo:  sudo ./install.sh" >&2
  exit 1
fi

exec > >(tee -a "$LOG") 2>&1
echo "==== $(date -Is) Liżma OS install from $SRC"

step() { printf '\n\033[1;33m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;31m[uwaga]\033[0m %s\n' "$*"; }

# --- who runs the TV --------------------------------------------------------
KUSER="${LIZMAOS_USER:-${SUDO_USER:-}}"
if [ -z "$KUSER" ] || [ "$KUSER" = root ] || ! id "$KUSER" >/dev/null 2>&1; then
  echo "Nie wiem, na jakim koncie ma działać telewizor." >&2
  echo "Uruchom jako zwykły użytkownik przez sudo albo podaj: sudo LIZMAOS_USER=pi ./install.sh" >&2
  exit 1
fi
KHOME="$(getent passwd "$KUSER" | cut -d: -f6)"

OLD_NAME=""
if [ -f "$ETC/lizmaos.env" ]; then
  OLD_NAME="$(sed -n 's/^LIZMAOS_NAME="\{0,1\}\([^"]*\)"\{0,1\}$/\1/p' "$ETC/lizmaos.env" | head -n1)"
fi
NAME="${LIZMAOS_NAME:-${OLD_NAME:-Liżma OS}}"
PORT=8080

echo "Użytkownik: $KUSER ($KHOME), nazwa urządzenia: $NAME"

# --- packages ---------------------------------------------------------------
step "Instaluję pakiety systemowe (to może potrwać kilkanaście minut)"
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y \
  cage mpv cec-utils \
  pipewire pipewire-pulse pipewire-alsa wireplumber libspa-0.2-bluetooth pulseaudio-utils \
  bluez bluez-tools shairport-sync avahi-daemon \
  network-manager curl ca-certificates rsync fonts-dejavu-core ntfs-3g
apt-get install -y chromium || apt-get install -y chromium-browser
apt-get install -y fonts-inter || warn "brak pakietu fonts-inter – napisy na filmach użyją innej czcionki"

step "Node.js"
node_major() {
  local v
  v="$(node -v 2>/dev/null || true)"
  v="${v#v}"
  echo "${v%%.*}" | grep -E '^[0-9]+$' || echo 0
}
if [ "$(node_major)" -lt 20 ]; then
  apt-get install -y nodejs npm || true
fi
if [ "$(node_major)" -lt 20 ]; then
  echo "Systemowy Node.js jest za stary – dodaję repozytorium NodeSource (Node 22)."
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi
command -v npm >/dev/null || apt-get install -y npm
echo "Node $(node -v), npm $(npm -v)"

step "Spotify Connect (raspotify / librespot)"
if ! command -v librespot >/dev/null; then
  curl -fsSL https://dtcooper.github.io/raspotify/install.sh | sh
fi
# We run librespot ourselves (as the TV user, through PipeWire), not raspotify's service.
systemctl disable --now raspotify.service 2>/dev/null || true
systemctl mask raspotify.service 2>/dev/null || true
# Same for the packaged AirPlay service.
systemctl disable --now shairport-sync.service 2>/dev/null || true
systemctl mask shairport-sync.service 2>/dev/null || true

step "yt-dlp (YouTube)"
case "$(uname -m)" in
  aarch64 | arm64) YTDLP=yt-dlp_linux_aarch64 ;;
  armv7l | armv6l) YTDLP=yt-dlp_linux_armv7l ;;
  x86_64) YTDLP=yt-dlp_linux ;;
  *) YTDLP="" ;;
esac
if [ -n "$YTDLP" ]; then
  tmp="$(mktemp)"
  if curl -fL --retry 3 -o "$tmp" "https://github.com/yt-dlp/yt-dlp/releases/latest/download/$YTDLP"; then
    install -m 0755 "$tmp" /usr/local/bin/yt-dlp
    echo "yt-dlp $(/usr/local/bin/yt-dlp --version)"
  else
    warn "nie udało się pobrać yt-dlp – YouTube nie zadziała, dopóki nie uruchomisz instalatora ponownie z internetem"
  fi
  rm -f "$tmp"
else
  warn "nieznana architektura $(uname -m) – pomijam yt-dlp"
fi

# --- application ------------------------------------------------------------
step "Kopiuję Liżma OS do $DEST"
mkdir -p "$DEST"
if [ "$SRC" != "$DEST" ]; then
  rsync -a --delete --exclude .git --exclude node_modules "$SRC/" "$DEST/"
fi
(cd "$DEST/backend" && npm ci --omit=dev --no-audit --no-fund)
chmod 0755 "$DEST/system/session.sh" "$DEST/scripts/"*
install -m 0755 "$DEST/scripts/lizmaos-wifi" /usr/local/bin/lizmaos-wifi

step "Konfiguracja w $ETC"
mkdir -p "$ETC"
if [ ! -f "$ETC/config.json" ]; then
  sed "s#@HOME@#$KHOME#g" "$DEST/config/config.example.json" > "$ETC/config.json"
fi

# Prefer PulseAudio output (served by PipeWire); plain ALSA "default" also
# ends up in PipeWire through pipewire-alsa.
SPOTIFY_BACKEND=alsa
if grep -qi pulseaudio <<<"$(librespot --backend '?' 2>&1 || true)"; then SPOTIFY_BACKEND=pulseaudio; fi
AIRPLAY_BACKEND=alsa
if grep -qiE -- '-(pa|pulseaudio)(-|$)' <<<"$(shairport-sync -V 2>&1 || true)"; then AIRPLAY_BACKEND=pa; fi

cat > "$ETC/lizmaos.env" <<EOF
# Liżma OS – shared settings for the systemd units and scripts.
LIZMAOS_USER=$KUSER
LIZMAOS_PORT=$PORT
LIZMAOS_NAME="$NAME"
LIZMAOS_SPOTIFY_BACKEND=$SPOTIFY_BACKEND
EOF
sed -e "s#@NAME@#$NAME#g" -e "s#@BACKEND@#$AIRPLAY_BACKEND#g" \
  "$DEST/system/shairport-sync.conf.in" > "$ETC/shairport-sync.conf"
echo "Spotify: $SPOTIFY_BACKEND, AirPlay: $AIRPLAY_BACKEND"

step "Konto $KUSER"
for g in video render audio input bluetooth; do
  if getent group "$g" >/dev/null; then usermod -aG "$g" "$KUSER"; fi
done
install -d -o "$KUSER" -g "$(id -gn "$KUSER")" "$KHOME/Media" "$KHOME/Media/Filmy" "$KHOME/Media/Muzyka" "$KHOME/Media/Zdjęcia"
loginctl enable-linger "$KUSER"

step "Usługi systemd"
sed "s#@USER@#$KUSER#g" "$DEST/system/lizmaos-kiosk.service" > /etc/systemd/system/lizmaos-kiosk.service
install -m 0644 "$DEST/system/pam-lizmaos-kiosk" /etc/pam.d/lizmaos-kiosk
install -m 0644 "$DEST/system/lizmaos-bt-agent.service" /etc/systemd/system/
install -m 0644 "$DEST/system/lizmaos-ytdlp-update.service" "$DEST/system/lizmaos-ytdlp-update.timer" /etc/systemd/system/
mkdir -p /etc/systemd/user
for u in lizmaos-backend lizmaos-spotify lizmaos-airplay; do
  sed "s#@USER@#$KUSER#g" "$DEST/system/user/$u.service" > "/etc/systemd/user/$u.service"
done
systemctl daemon-reload
systemctl --global enable lizmaos-backend.service lizmaos-spotify.service lizmaos-airplay.service
systemctl enable lizmaos-kiosk.service lizmaos-bt-agent.service lizmaos-ytdlp-update.timer
systemctl enable bluetooth.service avahi-daemon.service NetworkManager.service 2>/dev/null || true
systemctl set-default graphical.target

step "Sieć, pendrive'y, uprawnienia"
install -m 0755 "$DEST/system/90-lizmaos-dispatcher" /etc/NetworkManager/dispatcher.d/90-lizmaos
mkdir -p /media/lizmaos
install -m 0644 "$DEST/system/99-lizmaos-usb.rules" /etc/udev/rules.d/99-lizmaos-usb.rules
udevadm control --reload-rules || true
sed "s#@USER@#$KUSER#g" "$DEST/system/sudoers-lizmaos" > /tmp/lizmaos-sudoers
if visudo -cf /tmp/lizmaos-sudoers >/dev/null; then
  install -m 0440 /tmp/lizmaos-sudoers /etc/sudoers.d/lizmaos
else
  warn "błąd w pliku sudoers – restart/wyłączenie z menu nie zadziała"
fi
rm -f /tmp/lizmaos-sudoers

step "Bluetooth jako głośnik"
BTCONF=/etc/bluetooth/main.conf
set_bt() {
  local key="$1" val="$2"
  [ -f "$BTCONF" ] || return 0
  if grep -qE "^#?[[:space:]]*${key}[[:space:]]*=" "$BTCONF"; then
    sed -i -E "0,/^#?[[:space:]]*${key}[[:space:]]*=.*/s//$key = $val/" "$BTCONF"
  else
    sed -i "/^\[General\]/a $key = $val" "$BTCONF"
  fi
}
set_bt Class 0x240414
set_bt DiscoverableTimeout 0
set_bt JustWorksRepairing always

step "Ekran i start systemu"
BOOT=/boot/firmware
[ -f "$BOOT/cmdline.txt" ] || BOOT=/boot
if [ -f "$BOOT/cmdline.txt" ]; then
  [ -f "$BOOT/cmdline.txt.lizmaos-backup" ] || cp "$BOOT/cmdline.txt" "$BOOT/cmdline.txt.lizmaos-backup"
  line="$(head -n1 "$BOOT/cmdline.txt")"
  for t in video=HDMI-A-1:1920x1080@60 video=HDMI-A-2:1920x1080@60 consoleblank=0 \
    vt.global_cursor_default=0 logo.nologo quiet loglevel=3; do
    case "$t" in
      video=*) key="${t%%:*}:" ;;
      *=*) key="${t%%=*}=" ;;
      *) key="$t" ;;
    esac
    case " $line " in *" $key"*) ;; *) line="$line $t" ;; esac
  done
  printf '%s\n' "$line" > "$BOOT/cmdline.txt"
else
  warn "nie znalazłem cmdline.txt – rozdzielczość ustawi się sama"
fi
if [ -f "$BOOT/config.txt" ]; then
  grep -q '^disable_splash=' "$BOOT/config.txt" || echo 'disable_splash=1' >> "$BOOT/config.txt"
  grep -qE '^dtoverlay=vc4-kms-v3d' "$BOOT/config.txt" ||
    warn "w config.txt brakuje dtoverlay=vc4-kms-v3d – bez tego ekran nie ruszy"
fi
if [ "$(timedatectl show -p Timezone --value 2>/dev/null)" = "Etc/UTC" ]; then
  timedatectl set-timezone Europe/Warsaw || true
fi

step "Gotowe"
cat <<EOF

  Liżma OS jest zainstalowany.
  Teraz uruchom Raspberry ponownie:   sudo reboot

  Po restarcie na telewizorze pojawi się ekran główny (pierwszy start ~1 min).
  Filmy, muzykę i zdjęcia wrzucaj do:  $KHOME/Media
  Nowy hotspot:                        sudo lizmaos-wifi add "nazwa" "hasło"
  Logi:                                sudo journalctl -f _SYSTEMD_USER_UNIT=lizmaos-backend.service
  Pełny zapis instalacji:              $LOG
EOF
