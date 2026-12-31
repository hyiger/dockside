#!/usr/bin/env python3
"""Dockside on the display of the Raspberry Pi.

Serves the page on 127.0.0.1, switches the light of the display, and runs the
browser that shows the page (Chromium, in the Wayland compositor cage).  When
the browser ends or the page says nothing any more, this program ends too and
systemd starts everything again.  See README.md in this folder.
"""
import argparse
import configparser
import functools
import glob
import http.server
import json
import os
import shutil
import signal
import struct
import subprocess
import sys
import threading
import time
import urllib.parse

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
CONFIG = '/etc/dockside.conf'
LIGHTS = os.environ.get('DOCKSIDE_LIGHTS', '/sys/class/backlight')
DISPLAYS = '/sys/class/drm/card*-*/status'
# Moonraker accepts a page from 127.0.0.1 because it trusts that address.
# It refuses "localhost", which is a name.
HOST, PORT = '127.0.0.1', 8127
START_TIME = 120.   # the browser must have shown the page by then
QUIET_TIME = 90.    # the page speaks every 20 seconds
PROGRAMS = ('cage', 'wlr-randr')
NO_USE = 78         # ends with this when another start would not help either


def log(text):
    print(text, flush=True)


def no_use(text):
    print(text, file=sys.stderr, flush=True)
    raise SystemExit(NO_USE)


def settings(path=CONFIG):
    c = configparser.ConfigParser(interpolation=None)
    try:
        # Not c.read(): that says nothing of a file it may not read
        if os.path.exists(path):
            with open(path) as f:
                c.read_file(f)
        control = c.getboolean('dockside', 'control', fallback=False)
    except (OSError, ValueError, configparser.Error) as e:
        no_use('%s can not be used: %s' % (path, e))
    turn = c.get('dockside', 'turn', fallback='90')
    if turn not in ('0', '90', '180', '270'):
        no_use('%s: turn is 0, 90, 180 or 270, not %s' % (path, turn))
    printer = c.get('dockside', 'printer', fallback='127.0.0.1:7125')
    # With an empty one the page runs its simulated printer, whose STOP says that
    # the heaters are off.  (And a note behind the address would be part of it)
    words = printer.split()
    if len(words) != 1:
        no_use('%s: printer is one address of Moonraker, such as '
               '127.0.0.1:7125, not "%s"' % (path, printer))
    # (the word alone: it may be on the line below, and install.sh reads one)
    return {'printer': words[0], 'control': control, 'turn': turn}


class Light:
    """The light of the display, 0 (off) to 100."""
    def __init__(self, folder=LIGHTS):
        self.folder = folder
        self.last = None

    def _write(self, path, value):
        with open(path, 'w') as f:
            f.write('%d' % value)

    def set(self, level):
        level = max(0, min(100, int(level)))
        done = False
        for dev in sorted(glob.glob(os.path.join(self.folder, '*'))):
            try:
                with open(os.path.join(dev, 'max_brightness')) as f:
                    most = int(f.read())
                # Any level but 0 leaves some light
                value = max(1, round(most * level / 100.)) if level else 0
                self._write(os.path.join(dev, 'brightness'), value)
                done = True
            except (OSError, ValueError) as e:
                if level != self.last:
                    log('The light can not be set: %s' % e)
        self.last = level
        return done


class Page(http.server.SimpleHTTPRequestHandler):
    """The files below "app", and the light."""
    light = None
    heard = None            # when the page last said something

    def log_message(self, *args):
        pass

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()

    def _ours(self):
        # Not by another name: a page from elsewhere could have one that
        # points here
        if self.headers.get('Host') == '%s:%d' % (HOST, PORT):
            return True
        self.send_error(403)
        return False

    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        if not self._ours():
            return
        path = os.path.normpath(
            urllib.parse.unquote(urllib.parse.urlsplit(self.path).path))
        if path != '/app' and not path.startswith('/app/'):
            return self.send_error(404)
        if self.command == 'HEAD':
            return super().do_HEAD()
        super().do_GET()

    def list_directory(self, path):
        self.send_error(404)

    def do_PUT(self):
        if not self._ours():
            return
        try:
            size = int(self.headers.get('Content-Length', 0))
            if self.path != '/light' or not 0 < size < 200:
                raise ValueError('only the light can be set')
            level = json.loads(self.rfile.read(size))['level']
            done = self.light.set(level)
        except (ValueError, KeyError, TypeError) as e:
            return self.send_error(400, str(e))
        Page.heard = time.monotonic()
        answer = json.dumps({'light': done}).encode()
        self.send_response(200)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(answer)))
        self.end_headers()
        self.wfile.write(answer)


def serve(light, root=ROOT):
    Page.light = light
    Page.heard = None
    http.server.ThreadingHTTPServer.allow_reuse_address = True
    server = http.server.ThreadingHTTPServer(
        (HOST, PORT), functools.partial(Page, directory=root))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def address(conf):
    query = {'printer': conf['printer'], 'light': '1'}
    if conf['control']:
        query['control'] = '1'
    return 'http://%s:%d/app/?%s' % (
        HOST, PORT, urllib.parse.urlencode(query, safe=':'))


def has_display(wait=30.):
    """Is there a display?  It may still be starting."""
    end = time.monotonic() + wait
    while True:
        for path in glob.glob(DISPLAYS):
            try:
                with open(path) as f:
                    if f.read().strip() == 'connected':
                        return True
            except OSError:
                pass
        if time.monotonic() >= end:
            return False
        time.sleep(1.)


def chromium():
    return shutil.which('chromium') or shutil.which('chromium-browser')


def browser(conf, profile):
    return [chromium(), '--kiosk', '--ozone-platform=wayland',
            '--user-data-dir=' + profile, '--no-first-run', '--noerrdialogs',
            '--disable-infobars', '--disable-session-crashed-bubble',
            '--password-store=basic',
            # Two fingers and a flick are for the page
            '--disable-pinch', '--overscroll-history-navigation=0',
            '--disable-features=Translate,MediaRouter',
            '--disable-component-update', '--disable-background-networking',
            '--force-device-scale-factor=1',
            *os.environ.get('DOCKSIDE_BROWSER_FLAGS', '').split(),
            address(conf)]


def cache():
    return os.environ.get('XDG_CACHE_HOME') or os.path.expanduser('~/.cache')


def no_pointer(folder):
    """A cursor theme whose arrow is one clear dot.

    As soon as anything counts as a mouse, and the input of a remote control
    at the HDMI port does, there is an arrow in the middle of the screen: that
    of cage, and then that of the browser before it has a page.  It stays
    there, as a touch does not move it.  A mouse that is really moved gets its
    arrow from the page (app/index.html).  Returns what to put into
    XCURSOR_PATH; without the files the arrow is there as before.
    """
    size, image = 24, 0xfffd0002
    data = struct.pack('<4s3I', b'Xcur', 16, 0x10000, 1)
    data += struct.pack('<3I', image, size, 28)
    data += struct.pack('<9I', 36, image, size, 1, 1, 1, 0, 0, 0)
    data += struct.pack('<I', 0)
    where = os.path.join(folder, 'default', 'cursors')
    try:
        os.makedirs(where, exist_ok=True)
        for name in ('default', 'left_ptr'):
            with open(os.path.join(where, name), 'wb') as f:
                f.write(data)
    except OSError as e:
        log('The mouse pointer can not be hidden: %s' % e)
    return folder


def inside(conf):
    """In the compositor: turn the picture, then become the browser.

    The touch panel is turned to fit by a udev rule of install.sh.
    """
    out = subprocess.run(['wlr-randr'], capture_output=True, text=True)
    names = [line.split()[0] for line in out.stdout.splitlines()
             if line and not line[0].isspace()]
    if not names:
        raise SystemExit('wlr-randr sees no display: %s' % out.stderr)
    for name in names:
        turn = 'normal' if conf['turn'] == '0' else conf['turn']
        subprocess.run(['wlr-randr', '--output', name, '--transform', turn],
                       check=True)
    profile = os.path.join(cache(), 'dockside')
    os.makedirs(profile, exist_ok=True)
    # Left behind when the power was cut; with it the browser does not start
    # once the host has another name
    for name in ('SingletonLock', 'SingletonCookie', 'SingletonSocket'):
        try:
            os.unlink(os.path.join(profile, name))
        except FileNotFoundError:
            pass
    argv = browser(conf, profile)
    os.execv(argv[0], argv)


def silent(now, started, heard):
    """Why the page counts as gone, or None."""
    if heard is None:
        if now - started > START_TIME:
            return 'The page did not start'
    elif now - heard > QUIET_TIME:
        return 'The page says nothing any more'
    return None


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--config', default=CONFIG)
    p.add_argument('--inside', action='store_true',
                   help='for this program itself: runs in the compositor')
    p.add_argument('--display', action='store_true',
                   help='for the service: is a display "connected", or "none"?')
    p.add_argument('--show', action='store_true',
                   help='for install.sh: printer, control and turn, as read')
    args = p.parse_args()
    if args.display:
        # The service goes by the word (install.sh).  The code says the same for
        # one that was installed before that, and Python gives it for a file
        # that is damaged, too
        if os.environ.get('WLR_BACKENDS') or has_display():
            log('connected')
            return 0
        log('none')
        print('No display is connected. Nothing to do.', file=sys.stderr)
        return 1
    conf = settings(args.config)
    if args.show:
        log('%s %s %s' % (conf['printer'], 'yes' if conf['control'] else 'no',
                          conf['turn']))
        return 0
    if args.inside:
        return inside(conf)
    missing = [name for name in PROGRAMS if shutil.which(name) is None]
    if chromium() is None:
        missing.append('chromium')
    if missing:
        no_use('Not installed: %s' % ', '.join(missing))
    light = Light()
    light.set(100)
    server = serve(light)
    log('Dockside for %s, %s' % (
        conf['printer'], 'allowed to act' if conf['control']
        else 'looking only'))
    cage = subprocess.Popen(
        ['cage', '-d', '--', sys.executable, os.path.abspath(__file__),
         '--config', args.config, '--inside'],
        env={**os.environ, 'XCURSOR_PATH': no_pointer(
            os.path.join(cache(), 'dockside-pointer'))})
    stopped = threading.Event()
    for s in (signal.SIGTERM, signal.SIGINT):
        signal.signal(s, lambda *a: stopped.set())
    started = time.monotonic()
    why = None
    while not stopped.wait(1.):
        if cage.poll() is not None:
            why = 'The browser has ended (%s)' % cage.returncode
            break
        why = silent(time.monotonic(), started, Page.heard)
        if why:
            break
    if cage.poll() is None:
        cage.terminate()
        try:
            cage.wait(10.)
        except subprocess.TimeoutExpired:
            cage.kill()
    server.shutdown()
    # Whatever happened to the page: not a dark screen
    light.set(100)
    if why:
        log(why)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
