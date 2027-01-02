#!/bin/bash
# Puts Dockside on the display of the Raspberry Pi.  See README.md here.
#
#   sudo pi/install.sh                the first time: looking only, the screen
#                                     shows the printer and can not act on it
#   sudo pi/install.sh --control      allowed to act
#   sudo pi/install.sh --look-only    looking only again
#   sudo pi/install.sh --turn 270     the picture the other way up
#   sudo pi/install.sh --unchecked    also when Moonraker does not say whether
#                                     a print runs
#   sudo pi/install.sh --remove       takes it off again
#
#   --user <name>   for another user than the one that calls it
#   --image         in the build of an SD card image: nothing is started
#                   there, and no printer is asked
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

new_turn='' new_control='' new_user='' remove='' unchecked='' image=''
while [ $# -gt 0 ]; do
    case "$1" in
        --control) new_control=yes ;;
        --look-only) new_control=no ;;
        --turn) [ $# -gt 1 ] || die "--turn takes 0, 90, 180 or 270"
                shift; new_turn="$1" ;;
        --unchecked) unchecked=1 ;;
        --user) [ $# -gt 1 ] || die "--user takes a name"
                shift; new_user="$1" ;;
        --image) image=1 ;;
        --remove) remove=1 ;;
        -h|--help) sed -n '2,17s/^# \{0,1\}//p' "$0"; exit 0 ;;
        *) die "Unknown: $1 (see --help)" ;;
    esac
    shift
done

[ "$(id -u)" = 0 ] || die "Run it with sudo: sudo $0"

# The user of the service that is there.  (It names them by number, an older
# one by name.  An account that is gone is nobody)
was_user="$(sed -n 's/^User=//p' "$UNIT" 2>/dev/null || true)"
[ -z "$was_user" ] || was_user="$(id -nu "$was_user" 2>/dev/null || true)"

if [ -n "$remove" ]; then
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
    if [ -n "$was_user" ]; then
        runuser -u "$was_user" -- sh -c 'cd && rm -rf .cache/dockside' || true
    fi
    echo "Dockside is off. The programs stay installed ($PACKAGES)."
    exit 0
fi

# Who calls it counts only the first time: the firmware's installer runs this
# again for whoever updates the printer, and does not know the user
user="${new_user:-${was_user:-${SUDO_USER:-}}}"
[ -n "$user" ] && [ "$user" != root ] \
    || die "Run it with sudo as the user that Klipper runs as, not as root
(or name that user: --user)"
uid="$(id -u "$user" 2>/dev/null)" || die "There is no user $user"
home="$(getent passwd "$user" | cut -d: -f6)"
runuser -u "$user" -- test -r "$HERE/kiosk.py" \
    || die "Dockside runs as the user $user, who can not read $HERE/kiosk.py.
Move Dockside to where $user can read it, or name another user: --user"

# The service names the user by number and its files from the home of that
# user, where they are in it: an account can get another name (MainsailOS
# gives it the owner's at the first start), and the service is to go on then.
case "$HERE" in
    *[\'\"\`\$%\\]*) die "A service can not name the folder $HERE: move Dockside" ;;
esac
if [ -n "$home" ] && [ "${HERE#"$home"/}" != "$HERE" ]; then
    kiosk="\$\$HOME/${HERE#"$home"/}/kiosk.py"
else
    kiosk="$HERE/kiosk.py"
fi

# Read by the program that uses it, so that both understand the same
was="$(python3 "$HERE/kiosk.py" --config "$CONF" --show)" || [ $? != 78 ] \
    || die "Correct $CONF or delete it, then run this again."
[ -n "$was" ] || die "$HERE/kiosk.py does not work: it is damaged.
Get the files of Dockside again, then run this again."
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
# 503 is what Moonraker says when Klipper does not run.  A print that a
# host streams leaves print_stats at standby, also in its pause; the tool
# changer says it (host_print), and a pause with no print (print_active).  That
# one has no end to wait for: it is told apart where the changer does so
# (pause_without_print).  One that does not answer at all leaves it unknown.
[ -n "$image" ] || state="$(python3 - "$printer" <<'PY' || true
import json, sys, urllib.error, urllib.request
url = ('http://%s/printer/objects/query?print_stats'
       '&indx_toolchanger=print_active,host_print,pause_without_print' % sys.argv[1])
try:
    with urllib.request.urlopen(url, timeout=10) as f:
        status = json.load(f)['result']['status']
    state = status['print_stats']['state']
    changer = status.get('indx_toolchanger')
    if state not in ('printing', 'paused') and changer is not None:
        if not isinstance(changer.get('print_active'), bool):
            state = ''
        elif changer['print_active'] or changer.get('host_print'):
            state = 'pause' if changer.get('pause_without_print') else 'host'
    print(state)
except urllib.error.HTTPError as e:
    print('off' if e.code == 503 else '')
except (OSError, ValueError, KeyError, TypeError, AttributeError):
    pass
PY
)"
case "${image:+image}${state:-}" in
    image) ;;
    printing|paused) die "The printer is $state. Run this after the print." ;;
    host) die "A print that a host sends runs or is paused. Run this after the print." ;;
    pause) die "Klipper is paused without a print. CANCEL_PRINT or CLEAR_PAUSE in the console
ends that. Then run this again." ;;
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
    # (the image is not to carry the packages a second time)
    [ -z "$image" ] || apt-get clean
fi

cat > "$CONF" <<END
# Dockside, the touchscreen. Written by pi/install.sh of Dockside:
# change it there (--help), the touch panel has to be turned with the picture.
# Only the printer, the address of Moonraker, is changed here. After that:
# sudo systemctl restart dockside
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
# (by number, and the files from its home: the account may get another name)
User=$uid
ExecStart=/bin/sh -c 'exec /usr/bin/python3 "$kiosk"'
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
# Without a display the console stays where it is, and that is no fault.  The
# program has to say so in a word: one that is damaged or gone says nothing, and
# systemd takes its code (1 to 254) for no fault either.  255 is one
ExecCondition=/bin/sh -c 'case \$\$(/usr/bin/python3 "$kiosk" --display) in connected) ;; none) exit 1 ;; *) echo "$kiosk does not work: it is damaged, gone or not readable. Get the files of Dockside again, then run pi/install.sh" >&2; exit 255 ;; esac'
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

if [ -n "$image" ]; then
    # (no system runs there that could be told)
    systemctl enable -q dockside.service
else
    systemctl daemon-reload
    udevadm control --reload
    udevadm trigger --action=change --subsystem-match=backlight \
        --subsystem-match=input
    systemctl enable -q dockside.service
    systemctl reset-failed dockside.service 2>/dev/null || true
    systemctl restart --no-block dockside.service
fi

if [ "$control" = yes ]; then
    may="It may act on the printer."
else
    may="It only looks: nothing on it can move, heat or STOP the printer."
fi
echo "Dockside is installed for the user $user. $may"
echo "It starts with the Raspberry Pi when a display is connected."
