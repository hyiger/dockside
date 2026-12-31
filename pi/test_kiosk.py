"""python3 -m unittest pi/test_kiosk.py"""
import contextlib
import http.client
import io
import json
import os
import signal
import socket
import struct
import subprocess
import sys
import tempfile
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
        self.refused('[dockside]\ncontrol: perhaps\n')
        self.refused('control: yes\n')
        if os.getuid():
            self.refused('[dockside]\nturn: 270\n', 0)

    def test_show(self):
        # What install.sh reads is what the page is opened with
        for text, shown in (('control: true\nturn: 0', 'x:1 yes 0'),
                            ('control = on', 'x:1 yes 90'),
                            ('control: no', 'x:1 no 90'), ('', 'x:1 no 90')):
            path = self.write('c', '[dockside]\nprinter: x:1\n%s\n' % text)
            with contextlib.redirect_stdout(io.StringIO()) as out:
                with unittest.mock.patch.object(
                        sys, 'argv', ['kiosk.py', '--config', path, '--show']):
                    self.assertEqual(kiosk.main(), 0)
            self.assertEqual(out.getvalue().strip(), shown)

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
        import http.server
        import subprocess
        import threading

        class Fake(http.server.BaseHTTPRequestHandler):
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
        threading.Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.server_close)
        self.addCleanup(server.shutdown)
        out = subprocess.run([sys.executable, '-I', '-', '127.0.0.1:%d' % server.server_port],
                             input=self.script, capture_output=True, text=True, timeout=30)
        self.assertIn('indx_toolchanger=print_active,host_print', Fake.path_seen)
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
        # ... and a pause with no print still holds the place to go back to
        self.assertEqual(self.ask({'print_stats': {'state': 'cancelled'}, 'indx_toolchanger': self.changer(print_active=True)}), 'host')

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
        import subprocess
        for state, refused in (('printing', True), ('paused', True), ('host', True), ('standby', False), ('off', False)):
            r = subprocess.run(['bash', '-c', 'die() { echo "$1"; exit 3; }\nimage=\nunchecked=\nstate=%s\n%s\necho went on' % (state, case)],
                               capture_output=True, text=True, timeout=30)
            self.assertEqual(r.returncode == 3, refused, (state, r.stdout))


if __name__ == '__main__':
    unittest.main()
