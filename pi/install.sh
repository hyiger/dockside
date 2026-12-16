#!/bin/bash
# Puts Dockside on the display of the Raspberry Pi.  See README.md here.
#
#   sudo pi/install.sh                looking only: the screen shows the
#                                     printer and can not act on it
#   sudo pi/install.sh --control      allowed to act
#   sudo pi/install.sh --turn 270     the picture the other way up
#   sudo pi/install.sh --unchecked    also when Moonraker does not say whether
#                                     a print runs
#   sudo pi/install.sh --remove       takes it off again
#
# Run it again to change something.  What is not named stays as it was.
set -euo pipefail
# What is written here has to be readable for the service
umask 022

CONF=/etc/dockside.conf
UNIT=/etc/systemd/system/dockside.service
RULES=/etc/udev/rules.d/99-dockside.rules
SLICE=/etc/systemd/system/user.slice.d/dockside.conf
PACKAGES="cage chromium wlr-randr"
HERE="$(cd "$(dirname "$(readlink -f "$0")")" && pwd)"

die() { echo "$*" >&2; exit 1; }

new_turn='' new_control='' remove='' unchecked=''
while [ $# -gt 0 ]; do
    case "$1" in
        --control) new_control=yes ;;
        --look-only) new_control=no ;;
        --turn) [ $# -gt 1 ] || die "--turn takes 0, 90, 180 or 270"
                shift; new_turn="$1" ;;
        --unchecked) unchecked=1 ;;
        --remove) remove=1 ;;
        -h|--help) sed -n '2,13s/^# \{0,1\}//p' "$0"; exit 0 ;;
        *) die "Unknown: $1 (see --help)" ;;
    esac
    shift
done

[ "$(id -u)" = 0 ] || die "Run it with sudo: sudo $0"

if [ -n "$remove" ]; then
    user="$(sed -n 's/^User=//p' "$UNIT" 2>/dev/null || true)"
    systemctl disable --now dockside.service 2>/dev/null || true
    if [ -f "$SLICE" ]; then
        rm -f "$SLICE"
        rmdir "${SLICE%/*}" 2>/dev/null || true
        # Without this the weight stays until the next start
        systemctl set-property --runtime user.slice CPUWeight= || true
    fi
    rm -f "$UNIT" "$RULES" "$CONF"
    systemctl daemon-reload
    udevadm control --reload
    # The touch panel forgets the turn, and the light is root's again
    udevadm trigger --action=change --subsystem-match=input
    udevadm settle --timeout=10 || true
    for f in /sys/class/backlight/*/brightness; do
        [ ! -e "$f" ] || { chgrp root "$f"; chmod g-w "$f"; }
    done
    if [ -n "$user" ]; then
        runuser -u "$user" -- sh -c 'cd && rm -rf .cache/dockside' || true
    fi
    echo "Dockside is off. The programs stay installed ($PACKAGES)."
    exit 0
fi

user="${SUDO_USER:-}"
[ -n "$user" ] && [ "$user" != root ] \
    || die "Run it with sudo as the user that Klipper runs as, not as root"

# Read by the program that uses it, so that both understand the same
was="$(python3 "$HERE/kiosk.py" --config "$CONF" --show)" \
    || die "Correct $CONF or delete it, then run this again."
read -r printer control turn <<< "$was"
control="${new_control:-$control}"
turn="${new_turn:-$turn}"

# A picture that is turned needs a touch panel that is turned the same way.
# The numbers are those of libinput, for the same angles as wlr-randr.
case "$turn" in
    0)   matrix="1 0 0 0 1 0" ;;
    90)  matrix="0 -1 1 1 0 0" ;;
    180) matrix="-1 0 1 0 -1 1" ;;
    270) matrix="0 1 0 -1 0 1" ;;
    *) die "--turn takes 0, 90, 180 or 270" ;;
esac

# Unpacking a browser is work that a print should not have beside it.
# 503 is what Moonraker says when Klipper does not run.
state="$(python3 - "$printer" <<'PY' || true
import json, sys, urllib.error, urllib.request
url = 'http://%s/printer/objects/query?print_stats' % sys.argv[1]
try:
    with urllib.request.urlopen(url, timeout=10) as f:
        print(json.load(f)['result']['status']['print_stats']['state'])
except urllib.error.HTTPError as e:
    print('off' if e.code == 503 else '')
except (OSError, ValueError, KeyError):
    pass
PY
)"
case "$state" in
    printing|paused) die "The printer is $state. Run this after the print." ;;
    "") [ -n "$unchecked" ] || die "Moonraker at $printer does not say whether a print runs.
If none is: run this again with --unchecked." ;;
esac

missing=
for p in $PACKAGES; do
    [[ "$(dpkg-query -W -f '${Status}' "$p" 2>/dev/null)" == *"ok installed" ]] \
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

# "video" for the light, "render" for the graphics of the browser
for g in video render; do
    [[ " $(id -nG "$user") " == *" $g "* ]] || usermod -aG "$g" "$user"
done

# The login that the display needs puts the browser under user.slice, beside
# system.slice where Klipper is.  Only a weight of the whole slice makes it
# give way: a nice value ranks within the slice.
mkdir -p "${SLICE%/*}"
cat > "$SLICE" <<END
# Dockside: when the processor is busy, Klipper and the other services go
# before what a user has running
[Slice]
CPUWeight=20
END

cat > "$UNIT" <<END
[Unit]
Description=Dockside, the touchscreen of the printer
After=systemd-user-sessions.service systemd-logind.service moonraker.service
Wants=systemd-logind.service
# A fault that stays: not a new attempt every few seconds for ever
StartLimitIntervalSec=1800
StartLimitBurst=8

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
# Without a display the console stays where it is
ExecCondition=/usr/bin/python3 "$HERE/kiosk.py" --display
ExecStartPre=+/usr/bin/chvt 7
ExecStopPost=+/bin/sh -c 'read -r vt < /sys/class/tty/tty0/active; [ "\$\$vt" != tty7 ] || chvt 1'
Restart=on-failure
RestartSec=5
RestartPreventExitStatus=78
# Two of the four cores at most; see also ${SLICE}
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
systemctl reset-failed dockside.service 2>/dev/null || true
systemctl restart --no-block dockside.service

if [ "$control" = yes ]; then
    may="It may act on the printer."
else
    may="It only looks: nothing on it can move, heat or STOP the printer."
fi
echo "Dockside is installed. $may"
echo "It starts with the Raspberry Pi when a display is connected."
