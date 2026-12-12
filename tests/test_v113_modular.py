import unittest, pathlib, re
ROOT = pathlib.Path(__file__).resolve().parents[1]
class V113Tests(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT/'index.html').read_text(encoding='utf-8')
        self.js = (ROOT/'glairen-app.js').read_text(encoding='utf-8')
    def test_single_version_source(self):
        self.assertIn("const GLAIREN_VERSION = '11.3.0'", self.js)
        for stale in ['11.2.0', '10.2.0', "VER = '11.1.0'"]:
            self.assertNotIn(stale, self.html); self.assertNotIn(stale, self.js)
        self.assertIn('11.3.0', (ROOT/'glairen-manifest.json').read_text())
    def test_every_nav_has_a_page(self):
        for k in set(re.findall(r'data-nav="(\w+)"', self.html)) - {'chat', 'history', 'center'}:
            self.assertRegex(self.js, r"\b%s:\s*\{ v: " % k)
    def test_page_targets_exist(self):
        for sel in re.findall(r"show: \[([^\]]*)\]", self.js):
            for m in re.findall(r"'#(\w+)'", sel):
                self.assertIn('id="%s"' % m, self.html, m)
    def test_control_center_and_gate(self):
        self.assertIn('id="v5"', self.html); self.assertIn('data-nav="center"', self.html)
        self.assertIn('askExternalGate', self.js); self.assertNotIn("window.confirm('Glairen xarici xidmətə", self.js)
if __name__ == '__main__': unittest.main()
