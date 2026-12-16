#!/bin/bash
# Puts Dockside on the display of the Raspberry Pi.  See README.md here.
#
#   sudo pi/install.sh                looking only: the screen shows the
#                                     printer and can not act on it
#   sudo pi/install.sh --control      allowed to act
#   sudo pi/install.sh --turn 270     the picture the other way up
#   sudo pi/install.sh --remove       takes it off again
#
# Run it again to change something.  What is not named stays as it was.
set -euo pipefail

CONF=/etc/dockside.conf
UNIT=/etc/systemd/system/dockside.service
RULES=/etc/udev/rules.d/99-dockside.rules
PACKAGES="cage chromium wlr-randr"
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"

die() { echo "$*" >&2; exit 1; }
old() { [ ! -f "$CONF" ] || sed -n "s/^$1: *//p" "$CONF" | head -1; }

turn="$(old turn)"; turn="${turn:-90}"
control="$(old control)"; control="${control:-no}"
printer="$(old printer)"; printer="${printer:-127.0.0.1:7125}"
remove=
while [ $# -gt 0 ]; do
    case "$1" in
        --control) control=yes ;;
        --look-only) control=no ;;
        --turn) shift; turn="${1:-}" ;;
        --remove) remove=1 ;;
        -h|--help) sed -n '2,11s/^# \{0,1\}//p' "$0"; exit 0 ;;
        *) die "Unknown: $1 (see --help)" ;;
    esac
    shift
done

[ "$(id -u)" = 0 ] || die "Run it with sudo: sudo $0"

if [ -n "$remove" ]; then
    systemctl disable --now dockside.service 2>/dev/null || true
    rm -f "$UNIT" "$RULES" "$CONF"
    systemctl daemon-reload
    udevadm control --reload
    echo "Dockside is off. The programs stay installed ($PACKAGES)."
    exit 0
fi

user="${SUDO_USER:-}"
[ -n "$user" ] && [ "$user" != root ] \
    || die "Run it with sudo as the user that Klipper runs as, not as root"

# A picture that is turned needs a touch panel that is turned the same way.
# The numbers are those of libinput, for the same angles as wlr-randr.
case "$turn" in
    0)   matrix="1 0 0 0 1 0" ;;
    90)  matrix="0 -1 1 1 0 0" ;;
    180) matrix="-1 0 1 0 -1 1" ;;
    270) matrix="0 1 0 -1 0 1" ;;
    *) die "--turn takes 0, 90, 180 or 270" ;;
esac

# Unpacking a browser is work that a print should not have beside it
state="$(python3 - "$printer" 2>/dev/null <<'PY' || true
import json, sys, urllib.request
url = 'http://%s/printer/objects/query?print_stats' % sys.argv[1]
with urllib.request.urlopen(url, timeout=5) as f:
    print(json.load(f)['result']['status']['print_stats']['state'])
PY
)"
case "$state" in
    printing|paused) die "The printer is $state. Run this after the print." ;;
esac

missing=
for p in $PACKAGES; do
    dpkg-query -W -f '${Status}' "$p" 2>/dev/null | grep -q "ok installed" \
        || missing="$missing $p"
done
if [ -n "$missing" ]; then
    echo "Installing$missing"
    apt-get update -q
    # shellcheck disable=SC2086
    DEBIAN_FRONTEND=noninteractive apt-get install -q -y \
        --no-install-recommends $missing
fi

cat > "$CONF" <<END
# Dockside, the touchscreen. Written by $HERE/install.sh:
# change it there (--help), the touch panel has to be turned with the picture.
[dockside]
printer: $printer
control: $control
turn: $turn
END

cat > "$RULES" <<END
# Dockside: the touch panel is turned as the picture is, and the light of the
# display may be set by the group "video"
ENV{ID_INPUT_TOUCHSCREEN}=="1", ENV{LIBINPUT_CALIBRATION_MATRIX}="$matrix"
ACTION=="add|change", SUBSYSTEM=="backlight", RUN+="/bin/chgrp video /sys%p/brightness", RUN+="/bin/chmod g+w /sys%p/brightness"
END

for g in video input render; do usermod -aG "$g" "$user"; done

cat > "$UNIT" <<END
[Unit]
Description=Dockside, the touchscreen of the printer
After=systemd-user-sessions.service systemd-logind.service moonraker.service
Wants=systemd-logind.service

[Service]
User=$user
ExecStart=/usr/bin/python3 "$HERE/kiosk.py"
# A console of its own: cage gets the display from logind through it
PAMName=login
TTYPath=/dev/tty7
StandardInput=tty-fail
StandardOutput=journal
StandardError=journal
SyslogIdentifier=dockside
TTYReset=yes
TTYVHangup=yes
TTYVTDisallocate=yes
ExecStartPre=+/usr/bin/chvt 7
Restart=on-failure
RestartSec=5
# Klipper first: the browser has two of the four cores, and gives way there
CPUAffinity=2 3
Nice=10

[Install]
WantedBy=multi-user.target
END

systemctl daemon-reload
udevadm control --reload
udevadm trigger --action=change --subsystem-match=backlight \
    --subsystem-match=input
systemctl enable -q dockside.service
systemctl restart --no-block dockside.service

[ "$control" = yes ] && may="It may act on the printer." \
    || may="It only looks: nothing it shows can move or heat the printer."
echo "Dockside is installed. $may"
echo "It starts with the Raspberry Pi when a display is connected."
