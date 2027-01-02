"""python3 -m unittest pi/test_kiosk.py"""
import contextlib
import http.client
import io
import http.server
import json
import os
import re
import shlex
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import unittest
import unittest.mock

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kiosk

HERE = os.path.dirname(os.path.abspath(__file__))


def free_port():
    # (a fixed one is taken as soon as another copy of this folder serves its
    # page there, as happened on 2026-12-19)
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        return s.getsockname()[1]


class Case(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.dir = tmp.name

    def write(self, name, text):
        path = os.path.join(self.dir, name)
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, 'w') as f:
            f.write(text)
        return path

    def program(self, name, text):
        os.chmod(self.write(name, text), 0o755)

    def value(self, folder=''):
        with open(os.path.join(self.dir, folder, 'panel/brightness')) as f:
            return f.read()


class LightTest(Case):
    def test_levels(self):
        self.write('panel/max_brightness', '31\n')
        self.write('panel/brightness', '31')
        light = kiosk.Light(self.dir)
        for level, value in ((100, '31'), (50, '16'), (1, '1'), (0, '0'),
                             (300, '31'), (-5, '0')):
            self.assertTrue(light.set(level))
            self.assertEqual(self.value(), value, level)

    def test_no_light(self):
        self.assertFalse(kiosk.Light(self.dir).set(50))


class SettingsTest(Case):
    def test_default_looks_only(self):
        conf = kiosk.settings(os.path.join(self.dir, 'none'))
        self.assertEqual(
            kiosk.address(conf),
            'http://127.0.0.1:8127/app/?printer=127.0.0.1:7125&light=1')

    def test_control(self):
        path = self.write('c', '[dockside]\ncontrol: yes\nturn: 270\n')
        conf = kiosk.settings(path)
        self.assertEqual(conf['turn'], '270')
        self.assertTrue(kiosk.address(conf).endswith('&control=1'))

    def test_wrong_turn(self):
        self.refused('[dockside]\nturn: 45\n')

    def refused(self, text, mode=0o644):
        path = self.write('c', text)
        os.chmod(path, mode)
        with contextlib.redirect_stderr(io.StringIO()) as said:
            with self.assertRaises(SystemExit) as e:
                kiosk.settings(path)
        self.assertEqual(e.exception.code, kiosk.NO_USE)
        self.assertIn(path, said.getvalue())

    def test_no_use(self):
        # (an empty printer is the simulated one to the page, 391)
        for printer in ('printer:', 'printer =  ', 'printer: x:1 # mine'):
            self.refused('[dockside]\n%s\ncontrol: yes\nturn: 90\n' % printer)
        self.refused('[dockside]\ncontrol: perhaps\n')
        self.refused('control: yes\n')
        if os.getuid():
            self.refused('[dockside]\nturn: 270\n', 0)

    def test_show(self):
        # What install.sh reads is what the page is opened with
        for text, shown in (('control: true\nturn: 0', 'x:1 yes 0'),
                            ('control = on', 'x:1 yes 90'),
                            ('control: no', 'x:1 no 90'), ('', 'x:1 no 90'),
                            ('printer:\n  x:2\ncontrol: yes', 'x:2 yes 90')):
            if 'printer' not in text:
                text = 'printer: x:1\n' + text
            path = self.write('c', '[dockside]\n%s\n' % text)
            with contextlib.redirect_stdout(io.StringIO()) as out:
                with unittest.mock.patch.object(
                        sys, 'argv', ['kiosk.py', '--config', path, '--show']):
                    self.assertEqual(kiosk.main(), 0)
            # (all of it: the installer reads the first line)
            self.assertEqual(out.getvalue(), shown + '\n')

    def test_not_installed(self):
        with unittest.mock.patch.object(kiosk.shutil, 'which',
                                        lambda name: None):
            with unittest.mock.patch.object(
                    sys, 'argv', ['kiosk.py', '--config', self.dir + '/no']):
                with contextlib.redirect_stderr(io.StringIO()) as said:
                    self.assertRaises(SystemExit, kiosk.main)
        self.assertIn('cage, wlr-randr, chromium', said.getvalue())


class PointerTest(Case):
    def test_theme(self):
        # As the readers of cursor files take it: a table with one picture,
        # of one dot that is clear
        folder = kiosk.no_pointer(os.path.join(self.dir, 'theme'))
        for name in ('left_ptr', 'default'):
            with open(os.path.join(folder, 'default', 'cursors', name),
                      'rb') as f:
                data = f.read()
            magic, header, version, count = struct.unpack('<4s3I', data[:16])
            self.assertEqual((magic, header, version, count),
                             (b'Xcur', 16, 0x10000, 1))
            kind, size, at = struct.unpack('<3I', data[16:28])
            self.assertEqual((kind, size), (0xfffd0002, 24))
            self.assertEqual(struct.unpack('<9I', data[at:at + 36]),
                             (36, kind, size, 1, 1, 1, 0, 0, 0))
            self.assertEqual(data[at + 36:], b'\0\0\0\0')

    def test_no_room(self):
        # A folder that can not be written: the arrow stays, all else goes on
        path = os.path.join(self.dir, 'file')
        open(path, 'w').close()
        with contextlib.redirect_stdout(io.StringIO()), \
                contextlib.redirect_stderr(io.StringIO()):
            self.assertEqual(kiosk.no_pointer(path), path)

    def test_compositor_has_it(self):
        path = os.path.join(self.dir, 'conf')
        open(path, 'w').close()
        with unittest.mock.patch.dict(
                os.environ, {'XDG_CACHE_HOME': self.dir}), \
                unittest.mock.patch.object(kiosk.shutil, 'which', str), \
                unittest.mock.patch.object(kiosk, 'serve'), \
                unittest.mock.patch.object(kiosk.signal, 'signal'), \
                unittest.mock.patch.object(kiosk, 'log'), \
                unittest.mock.patch.object(
                    kiosk.threading.Event, 'wait', lambda *a: True), \
                unittest.mock.patch.object(
                    kiosk.subprocess, 'Popen') as start, \
                unittest.mock.patch.object(
                    sys, 'argv', ['kiosk.py', '--config', path]):
            kiosk.main()
        folder = start.call_args[1]['env']['XCURSOR_PATH']
        self.assertTrue(os.path.isfile(
            os.path.join(folder, 'default', 'cursors', 'left_ptr')))


class SilentTest(unittest.TestCase):
    def test_silent(self):
        self.assertIsNone(kiosk.silent(100, 0, None))
        self.assertIn('did not start', kiosk.silent(121, 0, None))
        self.assertIsNone(kiosk.silent(500, 0, 420))
        self.assertIn('nothing any more', kiosk.silent(500, 0, 400))


class LoopTest(Case):
    """All of main(), as the service runs it, with a stand-in for the compositor and short times.

    The service has Restart=on-failure: everything starts again when this ends with 1, and not when it ends with 0.
    """
    # (The times begin when the stand-in is there, however busy the computer is, and "round" says that the loop runs)
    RUN = '''
import os, sys, time
sys.dont_write_bytecode = True
sys.path.insert(0, sys.argv[1])
import kiosk
kiosk.PORT, kiosk.START_TIME, kiosk.QUIET_TIME = [int(x) for x in sys.argv[2:5]]
start, silent = kiosk.subprocess.Popen, kiosk.silent
def begin(*args, **kw):
    p = start(*args, **kw)
    while not os.path.exists(os.environ['BOX'] + '/cage') and p.poll() is None:
        time.sleep(.02)
    return p
def asked(*args):
    open(os.environ['BOX'] + '/round', 'w').close()
    return silent(*args)
kiosk.subprocess.Popen, kiosk.silent = begin, asked
sys.argv = ['kiosk.py', '--config', sys.argv[5]]
sys.exit(kiosk.main())
'''
    # Makes the display dark, says that it is there, and does what HOW says.  (Nothing of it stays for longer than a minute)
    CAGE = '''#!%s
import http.client, os, sys, time
box, how = os.environ['BOX'], os.environ['HOW']
if how == 'falls silent':
    c = http.client.HTTPConnection('127.0.0.1', int(os.environ['PAGE']), timeout=20)
    c.request('PUT', '/light', '{"level": 0}')
    c.getresponse().read()
else:
    with open(box + '/lights/panel/brightness', 'w') as f:
        f.write('0')
with open(box + '/lights/panel/brightness') as f, open(box + '/new', 'w') as g:
    g.write('%%d %%s' %% (os.getpid(), f.read()))
os.rename(box + '/new', box + '/cage')
if how == 'ends':
    sys.exit(3)
time.sleep(60)
''' % sys.executable

    def seen(self):
        # The number of the stand-in, and the light that it had made
        with open(os.path.join(self.dir, 'cage')) as f:
            return [int(x) for x in f.read().split()]

    def left(self):
        # Is the compositor still there?
        try:
            os.kill(self.seen()[0], 0)
            return True
        except (OSError, ValueError):
            return False

    def clean(self, p):
        if p.poll() is None:
            p.kill()
            p.wait()
        if self.left():
            os.kill(self.seen()[0], signal.SIGKILL)

    def ends(self, how, code, says, start=60, quiet=60, stop=False):
        self.write('lights/panel/max_brightness', '31')
        self.write('lights/panel/brightness', '5')
        for name in ('wlr-randr', 'chromium'):
            self.program('bin/' + name, '#!/bin/sh\n')
        self.program('bin/cage', self.CAGE)
        port, log = free_port(), os.path.join(self.dir, 'log')
        with open(log, 'w') as f:
            p = subprocess.Popen(
                [sys.executable, '-c', self.RUN, HERE, str(port), str(start), str(quiet), os.path.join(self.dir, 'none')],
                stdout=f, stderr=f, env={**os.environ, 'PATH': os.path.join(self.dir, 'bin') + os.pathsep + os.environ['PATH'],
                                         'BOX': self.dir, 'HOW': how, 'PAGE': str(port), 'XDG_CACHE_HOME': self.dir,
                                         'DOCKSIDE_LIGHTS': os.path.join(self.dir, 'lights')})
        self.addCleanup(self.clean, p)
        if stop:
            end = time.monotonic() + 25
            while not os.path.exists(os.path.join(self.dir, 'round')) and time.monotonic() < end:
                time.sleep(.05)
            p.send_signal(signal.SIGTERM)
        try:
            p.wait(25)
        except subprocess.TimeoutExpired:
            pass    # (None below: it goes on)
        with open(log) as f:
            said = f.read()
        self.assertEqual(p.returncode, code, said)
        self.assertIn(says, said)
        self.assertEqual(self.seen()[1], 0, 'the display was dark')
        self.assertFalse(self.left(), 'the compositor is still there')
        self.assertEqual(self.value('lights'), '31')

    def test_390_browser_ends(self):
        self.ends('ends', 1, 'The browser has ended (3)')

    def test_390_page_never_starts(self):
        self.ends('stays', 1, 'The page did not start', start=1)

    def test_390_page_falls_silent(self):
        self.ends('falls silent', 1, 'The page says nothing any more', quiet=1)

    def test_390_stopped(self):
        # Switched off by the service: that is no fault, and nothing starts again
        self.ends('stays', 0, 'looking only', stop=True)


class InsideTest(Case):
    """In the compositor, up to where it becomes the browser"""
    def inside(self, turn):
        asked = []

        def run(argv, **kw):
            asked.append(argv)
            return subprocess.CompletedProcess(argv, 0, 'DSI-1 "panel"\n  Enabled: yes\n', '')
        with unittest.mock.patch.dict(os.environ, {'XDG_CACHE_HOME': self.dir}), \
                unittest.mock.patch.object(kiosk, 'chromium', lambda: '/x/chromium'), \
                unittest.mock.patch.object(kiosk.subprocess, 'run', run), \
                unittest.mock.patch.object(kiosk.os, 'execv') as becomes:
            kiosk.inside({'printer': 'x:1', 'control': True, 'turn': turn})
        return asked, becomes.call_args[0]

    def test_390_browser(self):
        locks = [self.write('dockside/' + name, '') for name in ('SingletonLock', 'SingletonCookie', 'SingletonSocket')]
        kept = self.write('dockside/Default/Preferences', '{}')
        asked, (path, argv) = self.inside('90')
        self.assertEqual(asked, [['wlr-randr'], ['wlr-randr', '--output', 'DSI-1', '--transform', '90']])
        self.assertEqual([os.path.exists(x) for x in locks + [kept]], [False, False, False, True])
        self.assertEqual((path, argv[0], argv[-1]), ('/x/chromium', '/x/chromium', 'http://127.0.0.1:8127/app/?printer=x:1&light=1&control=1'))
        self.assertIn('--kiosk', argv)

    def test_390_not_turned(self):
        # wlr-randr knows no "0"
        self.assertEqual(self.inside('0')[0][1][-1], 'normal')


class DisplayTest(Case):
    def test_418_waited_for(self):
        # One that is still starting: it is there at the third look
        status = self.write('card1-DSI-1/status', 'disconnected\n')
        looks = []

        def sleep(secs):
            looks.append(secs)
            if len(looks) == 2:
                self.write('card1-DSI-1/status', 'connected\n')
        with unittest.mock.patch.object(kiosk, 'DISPLAYS', status), unittest.mock.patch.object(kiosk.time, 'sleep', sleep):
            self.assertTrue(kiosk.has_display())
            self.write('card1-DSI-1/status', 'disconnected\n')
            self.assertFalse(kiosk.has_display(0))
        self.assertEqual(len(looks), 2)


class ServerTest(Case):
    def setUp(self):
        super().setUp()
        self.write('root/app/index.html', 'the page')
        self.write('root/secret', 'no')
        self.write('lights/panel/max_brightness', '31')
        self.write('lights/panel/brightness', '31')
        self.addCleanup(setattr, kiosk, 'PORT', kiosk.PORT)
        self.port = kiosk.PORT = free_port()
        server = kiosk.serve(kiosk.Light(os.path.join(self.dir, 'lights')),
                             os.path.join(self.dir, 'root'))
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)

    def ask(self, method, path, body=None, host=None):
        host = host or '127.0.0.1:%d' % self.port
        c = http.client.HTTPConnection('127.0.0.1', self.port, timeout=5)
        self.addCleanup(c.close)
        c.request(method, path, body, {'Host': host})
        r = c.getresponse()
        return r.status, r.read().decode()

    def test_page(self):
        self.assertEqual(self.ask('GET', '/app/?light=1'), (200, 'the page'))
        for path in ('/', '/secret', '/app/../secret', '/app/%2e%2e/secret',
                     '/app/none'):
            self.assertEqual(self.ask('GET', path)[0], 404, path)

    def test_other_name(self):
        for method, path in (('GET', '/app/'), ('PUT', '/light')):
            self.assertEqual(
                self.ask(method, path, '{"level": 5}', 'evil.example')[0], 403)
        self.assertEqual(self.value('lights'), '31')

    def test_light(self):
        self.assertIsNone(kiosk.Page.heard)
        status, text = self.ask('PUT', '/light', json.dumps({'level': 0}))
        self.assertEqual((status, json.loads(text)), (200, {'light': True}))
        self.assertEqual(self.value('lights'), '0')
        self.assertIsNotNone(kiosk.Page.heard)

    def test_nonsense(self):
        for path, body in (('/light', 'x'), ('/light', '[]'), ('/light', ''),
                           ('/light', '{"level": null}'), ('/x', '{}'),
                           ('/light', '{"level": "%s"}' % ('9' * 300))):
            self.assertEqual(self.ask('PUT', path, body)[0], 400, body)
        self.assertEqual(self.value('lights'), '31')




def moonraker(test, status, code=200):
    """A Moonraker that answers one thing, whatever it is asked"""
    class Fake(http.server.BaseHTTPRequestHandler):
        path_seen = None

        def do_GET(self):
            Fake.path_seen = self.path
            body = json.dumps({'result': {'status': status}}).encode()
            self.send_response(code)
            self.send_header('Content-Type', 'application/json')
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *a):
            pass

    server = http.server.HTTPServer(('127.0.0.1', 0), Fake)
    threading.Thread(target=server.serve_forever, args=(.05,), daemon=True).start()
    test.addCleanup(server.server_close)
    test.addCleanup(server.shutdown)
    return '127.0.0.1:%d' % server.server_port, Fake


class InstallCheckTest(unittest.TestCase):
    """The check in install.sh of whether a print runs, against a Moonraker
    that answers what each case gives"""

    @classmethod
    def setUpClass(cls):
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'install.sh')) as f:
            text = f.read()
        start = text.index("<<'PY'")
        cls.script = text[text.index('\n', start) + 1:text.index('\nPY\n', start)]

    def ask(self, status, code=200):
        address, fake = moonraker(self, status, code)
        out = subprocess.run([sys.executable, '-I', '-', address],
                             input=self.script, capture_output=True, text=True, timeout=30)
        self.assertIn('indx_toolchanger=print_active,host_print,pause_without_print', fake.path_seen)
        return out.stdout.strip()

    def changer(self, **kw):
        return dict({'print_active': False, 'host_print': False}, **kw)

    def test_file_print(self):
        self.assertEqual(self.ask({'print_stats': {'state': 'printing'}, 'indx_toolchanger': self.changer(print_active=True)}), 'printing')
        self.assertEqual(self.ask({'print_stats': {'state': 'paused'}, 'indx_toolchanger': self.changer(print_active=True)}), 'paused')

    def test_host_print(self):
        # print_stats stays at standby for a print of a host, also paused
        self.assertEqual(self.ask({'print_stats': {'state': 'standby'}, 'indx_toolchanger': self.changer(print_active=True, host_print=True)}), 'host')
        self.assertEqual(self.ask({'print_stats': {'state': 'standby'}, 'indx_toolchanger': self.changer(host_print=True)}), 'host')
        self.assertEqual(self.ask({'print_stats': {'state': 'standby'}, 'indx_toolchanger': self.changer(print_active=True, host_print=True, pause_without_print=False)}), 'host')
        # ... and a pause with no print still holds the place to go back to.  It is not a print of a host (#419)
        for state in ('standby', 'cancelled'):
            self.assertEqual(self.ask({'print_stats': {'state': state}, 'indx_toolchanger': self.changer(print_active=True, pause_without_print=True)}), 'pause')
        # a changer that does not know that word: Klipper answers null for it
        for unknown in ({}, {'pause_without_print': None}):
            self.assertEqual(self.ask({'print_stats': {'state': 'cancelled'}, 'indx_toolchanger': self.changer(print_active=True, **unknown)}), 'host')

    def test_idle(self):
        self.assertEqual(self.ask({'print_stats': {'state': 'standby'}, 'indx_toolchanger': self.changer()}), 'standby')
        self.assertEqual(self.ask({'print_stats': {'state': 'complete'}, 'indx_toolchanger': self.changer()}), 'complete')
        # a printer without the changer: print_stats is all there is
        self.assertEqual(self.ask({'print_stats': {'state': 'standby'}}), 'standby')

    def test_unknown(self):
        # a changer that does not say whether a print runs leaves it unknown
        self.assertEqual(self.ask({'print_stats': {'state': 'standby'}, 'indx_toolchanger': {}}), '')
        self.assertEqual(self.ask({}), '')
        self.assertEqual(self.ask({}, code=503), 'off')

    def test_refusal(self):
        # what the shell does with each answer
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'install.sh')) as f:
            text = f.read()
        case = text[text.index('case "${image:+image}${state:-}" in'):]
        case = case[:case.index('\nesac\n') + 6]
        for state, refused in (('printing', True), ('paused', True), ('host', True), ('pause', True), ('standby', False), ('off', False)):
            for unchecked in ('', '1'):
                r = subprocess.run(['bash', '-c', 'die() { echo "$1"; exit 3; }\nimage=\nunchecked=%s\nstate=%s\n%s\necho went on' % (unchecked, state, case)],
                                   capture_output=True, text=True, timeout=30)
                self.assertEqual(r.returncode == 3, refused, (state, r.stdout))
                self.assertEqual('a host sends' in r.stdout, state == 'host', r.stdout)
                self.assertEqual('paused without a print. CANCEL_PRINT or CLEAR_PAUSE' in r.stdout, state == 'pause', r.stdout)


class InstallTest(Case):
    """All of install.sh, in a folder that is its whole computer: a copy that writes to an /etc of its own.

    It finds stand-ins there for what acts on a system, with two accounts: klipper, whose Dockside it is, and admin, who may
    call sudo.  Nothing else can be run, so nothing of the computer is touched, whoever runs these tests.
    """
    FILES = ('dirname', 'readlink', 'sed', 'cut', 'cat', 'mkdir', 'rm', 'rmdir', 'test', 'sh')
    IDLE = {'print_stats': {'state': 'standby'}, 'indx_toolchanger': {'print_active': False, 'host_print': False}}

    def setUp(self):
        super().setUp()
        self.dir = os.path.realpath(self.dir)
        with open(os.path.join(HERE, 'install.sh')) as f:
            text, n = re.subn(r'(?m)^(CONF|UNIT|RULES|SLICE)=/etc/', r'\1=%s/etc/' % self.dir, f.read())
        # (a path that is new there has to be looked at before it is run here)
        self.assertEqual((n, re.findall(r'(?<!%s)/etc/' % re.escape(self.dir), text)), (4, []))
        self.home = os.path.join(self.dir, 'home/klipper')
        self.pi = os.path.join(self.home, 'dockside/pi')
        self.write('home/klipper/dockside/pi/install.sh', text)
        shutil.copy(os.path.join(HERE, 'kiosk.py'), self.pi)
        self.unit = os.path.join(self.dir, 'etc/systemd/system/dockside.service')
        self.conf = os.path.join(self.dir, 'etc/dockside.conf')
        for folder in ('etc/systemd/system', 'etc/udev/rules.d', 'bin'):
            os.makedirs(os.path.join(self.dir, folder))
        for name in self.FILES:
            os.symlink(shutil.which(name), os.path.join(self.dir, 'bin', name))
        for name in ('systemctl', 'udevadm', 'usermod', 'apt-get'):
            self.program('bin/' + name, '#!/bin/sh\necho "%s $*" >> "%s/called"\n' % (name, self.dir))
        self.program('bin/python3', '#!/bin/sh\nexec "%s" -B "$@"\n' % sys.executable)
        self.program('bin/dpkg-query', '#!/bin/sh\necho "install ok installed"\n')
        # (whom MAY_NOT names can not read the files)
        self.program('bin/runuser', '#!/bin/sh\n[ "$2" != "$MAY_NOT" ] || exit 1\nshift 3\nexec "$@"\n')
        self.accounts(klipper=1001, admin=1000)
        self.moonraker(self.IDLE)

    def accounts(self, **numbers):
        ids = ''.join('"-u %s"|"-u %d") echo %d ;;\n"-nu %s"|"-nu %d") echo %s ;;\n' % (name, n, n, name, n, name) for name, n in numbers.items())
        self.program('bin/id', '#!/bin/sh\ncase "$*" in\n-u) echo 0 ;;\n-nG*) echo users ;;\n%s*) exit 1 ;;\nesac\n' % ids)
        homes = ''.join('%s) echo "%s:x:%d:%d::%s:/bin/sh" ;;\n' % (
            name, name, n, n, self.home if n == 1001 else os.path.join(self.dir, 'home', name)) for name, n in numbers.items())
        self.program('bin/getent', '#!/bin/sh\ncase "$2" in\n%s*) exit 2 ;;\nesac\n' % homes)

    def moonraker(self, status):
        self.write('etc/dockside.conf', '[dockside]\nprinter: %s\n' % moonraker(self, status)[0])

    def install(self, *args, by='admin', may_not=''):
        env = {'PATH': os.path.join(self.dir, 'bin'), 'SUDO_USER': by, 'MAY_NOT': may_not}
        r = subprocess.run([shutil.which('bash'), os.path.join(self.pi, 'install.sh'), *args], env=env, capture_output=True, text=True, timeout=60)
        return r.returncode, r.stdout + r.stderr

    def setting(self, name):
        with open(self.unit) as f:
            return re.findall('(?m)^%s=(.*)$' % name, f.read())

    def settings(self):
        with open(self.conf) as f:
            return f.read()

    def called(self):
        path = os.path.join(self.dir, 'called')
        if not os.path.exists(path):
            return ''
        with open(path) as f:
            return f.read()

    def test_389_first_time(self):
        # Who calls it, and never root
        for by in ('', 'root'):
            code, said = self.install(by=by)
            self.assertEqual((code, os.path.exists(self.unit), self.called()), (1, False, ''), said)
            self.assertIn('not as root', said)
        self.assertEqual(self.install(by='nobody')[0], 1)
        code, said = self.install()
        self.assertEqual((code, self.setting('User')), (0, ['1000']), said)
        self.assertIn('Dockside is installed for the user admin. It only looks', said)
        self.assertIn('usermod -aG video admin', self.called())

    def test_389_keeps_the_user(self):
        self.assertEqual(self.install('--user', 'klipper')[0], 0)
        self.assertEqual(self.setting('User'), ['1001'])
        for args, by in ((['--control'], 'admin'), (['--unchecked'], 'admin'), ([], ''), (['--turn', '270'], 'root')):
            code, said = self.install(*args, by=by)
            self.assertEqual((code, self.setting('User')), (0, ['1001']), said)
            self.assertIn('installed for the user klipper. It may act', said)
        self.assertNotIn('admin', self.called())
        self.assertIn("'exec /usr/bin/python3 \"$$HOME/dockside/pi/kiosk.py\"'", self.setting('ExecStart')[0])
        # a service from before #60, which has the name
        with open(self.unit) as f:
            text = f.read().replace('User=1001', 'User=klipper')
        self.write('etc/systemd/system/dockside.service', text)
        self.assertEqual((self.install()[0], self.setting('User')), (0, ['1001']))

    def test_389_another_user(self):
        self.assertEqual(self.install('--user', 'klipper')[0], 0)
        code, said = self.install('--user', 'admin', by='klipper')
        self.assertEqual((code, self.setting('User')), (0, ['1000']), said)
        self.assertIn('for the user admin', said)
        # nobody has that account any more: who calls it, and that is said
        self.accounts(klipper=1001)
        code, said = self.install(by='klipper')
        self.assertEqual((code, self.setting('User')), (0, ['1001']), said)
        self.assertIn('for the user klipper', said)

    def test_389_image_and_renamed(self):
        # In an image nothing is started and no printer is asked, and its account gets the owner's name later (#60)
        self.accounts(pi=1001)
        self.write('etc/dockside.conf', '')
        code, said = self.install('--image', '--user', 'pi', '--control', by='')
        self.assertEqual((code, self.setting('User'), self.called().split('\n')[-2:]), (0, ['1001'], ['systemctl enable -q dockside.service', '']), said)
        self.assertNotIn('restart', self.called())
        self.accounts(owner=1001, admin=1000)
        self.moonraker(self.IDLE)
        code, said = self.install('--control')
        self.assertEqual((code, self.setting('User')), (0, ['1001']), said)
        self.assertIn('for the user owner', said)
        self.assertIn('usermod -aG render owner', self.called())

    def test_389_files_that_the_user_can_not_read(self):
        code, said = self.install('--user', 'klipper', may_not='klipper')
        self.assertEqual((code, os.path.exists(self.unit), self.called()), (1, False, ''), said)
        self.assertIn('klipper, who can not read %s/kiosk.py' % self.pi, said)
        self.assertNotIn('is installed', said)
        # ... and one that is installed stays as it is
        self.assertEqual(self.install('--user', 'klipper')[0], 0)
        code, said = self.install('--user', 'admin', may_not='admin')
        self.assertEqual((code, self.setting('User')), (1, ['1001']), said)

    def test_389_taken_off(self):
        # What the browser has kept is the user's of the service, not of who calls it
        self.assertEqual(self.install('--user', 'klipper')[0], 0)
        self.program('bin/runuser', '#!/bin/sh\necho "runuser $*" >> "%s/called"\n' % self.dir)
        for name in ('chgrp', 'chmod'):
            self.program('bin/' + name, '#!/bin/sh\n')
        code, said = self.install('--remove')
        self.assertEqual((code, os.path.exists(self.unit), os.path.exists(self.conf)), (0, False, False), said)
        self.assertIn('runuser -u klipper -- sh -c cd && rm -rf .cache/dockside', self.called())

    def test_418_only_no_display_is_no_fault(self):
        # systemd starts the service after 0, leaves it off without a fault after 1 to 254, and after 255 it has failed
        self.assertEqual(self.install('--user', 'klipper')[0], 0)
        line, = self.setting('ExecCondition')
        condition = [x.replace('$$', '$').replace('/usr/bin/python3', sys.executable + ' -B') for x in shlex.split(line)]
        self.assertEqual(condition[:2], ['/bin/sh', '-c'])
        kiosk_py = os.path.join(self.pi, 'kiosk.py')
        with open(kiosk_py) as f:
            whole = f.read()
        # (a display that can be pulled out here, and that is waited for not as long)
        for a, b in (("DISPLAYS = '/sys/class/drm/", "DISPLAYS = '%s/drm/" % self.dir), ('wait=30.', 'wait=.1')):
            self.assertEqual(whole.count(a), 1)
            whole = whole.replace(a, b)

        def ask(text, status='connected', mode=0o644):
            self.write('drm/card1-DSI-1/status', status + '\n')
            if text is None:
                os.unlink(kiosk_py)
            else:
                os.chmod(self.write('home/klipper/dockside/pi/kiosk.py', text), mode)
            r = subprocess.run(condition, env={'HOME': self.home, 'PATH': os.environ['PATH']}, capture_output=True, text=True, timeout=60)
            return r.returncode, r.stdout + r.stderr
        self.assertEqual(ask(whole), (0, ''))
        self.assertEqual(ask(whole, 'disconnected'), (1, 'No display is connected. Nothing to do.\n'))
        end = whole.index("if __name__ == '__main__'")
        broken = [whole[:whole.index('default=CONFIG')], '', whole[:end], 'raise SystemExit(0)', 'raise SystemExit(1)', 'print("Traceback")']
        with self.assertRaises(SyntaxError):
            compile(broken[0], 'kiosk.py', 'exec')
        for status in ('connected', 'disconnected'):
            for text in broken + [None]:
                code, said = ask(text, status)
                self.assertEqual(code, 255, (text and text[-60:], said))
                self.assertIn('%s/kiosk.py does not work' % self.pi, said)
        if os.getuid():
            self.assertEqual(ask(whole, mode=0)[0], 255)
            os.chmod(kiosk_py, 0o644)
        # a service that was installed before that goes by the code
        self.write('home/klipper/dockside/pi/kiosk.py', whole)
        for status, code in (('connected', 0), ('disconnected', 1)):
            self.write('drm/card1-DSI-1/status', status)
            self.assertEqual(subprocess.run([sys.executable, '-B', kiosk_py, '--display'], capture_output=True, timeout=60).returncode, code)

    def test_418_installer_and_a_damaged_program(self):
        for text in ('', 'def main(:', 'import nothing_like_it'):
            self.write('home/klipper/dockside/pi/kiosk.py', text)
            code, said = self.install()
            self.assertEqual((code, os.path.exists(self.unit), self.called()), (1, False, ''), said)
            self.assertIn('kiosk.py does not work', said)
            self.assertNotIn('Correct', said)

    def test_391_no_printer(self):
        self.assertEqual(self.install('--control')[0], 0)
        before = self.called()
        for args in ([], ['--turn', '270'], ['--unchecked']):
            self.write('etc/dockside.conf', '[dockside]\nprinter:\ncontrol: yes\nturn: 90\n')
            code, said = self.install(*args)
            self.assertEqual((code, self.called()), (1, before), said)
            self.assertIn('%s: printer is one address' % self.conf, said)
            self.assertIn('Correct %s or delete it' % self.conf, said)
            self.assertNotIn('--turn', said)
        # without the line, and in an image, where nobody is asked: the address that it always was
        self.write('etc/dockside.conf', '[dockside]\ncontrol: yes\n')
        self.assertEqual(self.install('--image')[0], 0)
        self.assertIn('\nprinter: 127.0.0.1:7125\ncontrol: yes\nturn: 90\n', self.settings())
        self.assertIn('address of Moonraker, is changed here. After that:\n# sudo systemctl restart dockside\n', self.settings())

    def test_391_address_on_the_next_line(self):
        # That is one address too, and what is not named stays as it was
        address = moonraker(self, self.IDLE)[0]
        for args, turn in (([], 90), (['--turn', '270', '--unchecked'], 270)):
            self.write('etc/dockside.conf', '[dockside]\nprinter:\n    %s\ncontrol: yes\nturn: 90\n' % address)
            code, said = self.install(*args)
            self.assertEqual(code, 0, said)
            self.assertIn('It may act', said)
            self.assertIn('\nprinter: %s\ncontrol: yes\nturn: %d\n' % (address, turn), self.settings())

    def test_419_pause_without_a_print(self):
        changer = {'print_active': True, 'host_print': False, 'pause_without_print': True}
        for more, says in (({}, 'Klipper is paused without a print'), ({'host_print': True, 'pause_without_print': False}, 'A print that a host sends')):
            self.moonraker({'print_stats': {'state': 'standby'}, 'indx_toolchanger': {**changer, **more}})
            for args in ([], ['--unchecked']):
                code, said = self.install(*args)
                self.assertEqual((code, os.path.exists(self.unit), self.called()), (1, False, ''), said)
                self.assertIn(says, said)
        self.moonraker(self.IDLE)
        self.assertEqual(self.install()[0], 0)

    def test_390_starts_again(self):
        # What the end with 1 of LoopTest is for: eight times in half an hour, and not when another start is of no use
        self.assertEqual(self.install()[0], 0)
        self.assertEqual([self.setting(x) for x in ('Restart', 'RestartPreventExitStatus', 'StartLimitBurst', 'StartLimitIntervalSec')],
                         [['on-failure'], [str(kiosk.NO_USE)], ['8'], ['1800']])


if __name__ == '__main__':
    unittest.main()
