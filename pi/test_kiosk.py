"""python3 -m unittest pi/test_kiosk.py"""
import contextlib
import http.client
import io
import json
import os
import socket
import sys
import tempfile
import unittest
import unittest.mock

sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kiosk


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


class SilentTest(unittest.TestCase):
    def test_silent(self):
        self.assertIsNone(kiosk.silent(100, 0, None))
        self.assertIn('did not start', kiosk.silent(121, 0, None))
        self.assertIsNone(kiosk.silent(500, 0, 420))
        self.assertIn('nothing any more', kiosk.silent(500, 0, 400))


class ServerTest(Case):
    def setUp(self):
        super().setUp()
        self.write('root/app/index.html', 'the page')
        self.write('root/secret', 'no')
        self.write('lights/panel/max_brightness', '31')
        self.write('lights/panel/brightness', '31')
        self.addCleanup(setattr, kiosk, 'PORT', kiosk.PORT)
        # (a port that is free now: a fixed one is taken as soon as another copy of this
        # folder serves its page there, as happened on 2026-12-19)
        with socket.socket() as s:
            s.bind(('127.0.0.1', 0))
            self.port = s.getsockname()[1]
        kiosk.PORT = self.port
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


if __name__ == '__main__':
    unittest.main()
