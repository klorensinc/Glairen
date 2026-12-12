import json, pathlib, subprocess, unittest
ROOT=pathlib.Path(__file__).resolve().parents[1]
class V7StaticTests(unittest.TestCase):
    def test_scripts_parse(self):
        for name in ('glairen-app.js','glairen-db.js','glairen-sw.js'):
            subprocess.run(['node','--check',str(ROOT/name)],check=True,capture_output=True,text=True)
    def test_manifest(self):
        json.loads((ROOT/'glairen-manifest.json').read_text())
    def test_v7_modules_exist(self):
        html=(ROOT/'index.html').read_text(); js=(ROOT/'glairen-app.js').read_text()
        for ident in ('v7task','v7run','v7route','v7judge','kgadd','kgedge','v7health'):
            self.assertIn('id="'+ident+'"',html)
        for feature in ('v7MultiAgent','v7Judge','renderV7Routes','renderV7Graph'):
            self.assertIn(feature,js)

    def test_v7_runtime_fixes_present(self):
        js=(ROOT/'glairen-app.js').read_text()
        html=(ROOT/'index.html').read_text()
        self.assertIn("ws: S.activeWs || 'ws_default'", js)
        self.assertIn("Active workspace (' + ws.name + ') instructions and context: ' + ws.note", js)
        self.assertIn("(c.ws || 'ws_default') === (S.activeWs || 'ws_default')", js)
        self.assertIn("Addım ' + (i + 1) + ': ' + wf.steps[i] + (prev ? '\\nƏvvəlki", js)
        self.assertIn('xarici plugin API-si və üçüncü tərəf inteqrasiyası deyil', html)
        self.assertIn('birbaşa audio/şəkil/video render mühərriki deyil', html)

    def test_local_assets(self):
        import re
        html=(ROOT/'index.html').read_text()
        for raw in re.findall(r'(?:src|href)="([^"?#]+)',html):
            if raw.startswith(('http:','https:','data:','#')): continue
            self.assertTrue((ROOT/raw).exists(),raw)
if __name__=='__main__': unittest.main(verbosity=2)
