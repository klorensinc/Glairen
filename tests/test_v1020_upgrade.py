from pathlib import Path
import unittest
ROOT = Path(__file__).resolve().parents[1]
class V1020UpgradeTests(unittest.TestCase):
    def test_all_seven_modules_are_present(self):
        html=(ROOT/'index.html').read_text(); js=(ROOT/'glairen-app.js').read_text()
        for item in ['uSearchSection','uVaultSection','uQualitySection','uPlannerSection','uCodeSection','uPrivacySection','uOfflineSection']:
            self.assertIn(item, html)
        for item in ['uRenderSearch','uRenderVault','uRenderTasks','uPrivacyRender','uOfflineRender','uQualityRun']:
            self.assertIn(item, js)
    def test_local_first_and_no_auth_backend_required(self):
        html=(ROOT/'index.html').read_text(); js=(ROOT/'glairen-app.js').read_text()
        self.assertIn('Fayllar serverə yüklənmir', html)
        self.assertIn("S.vaultDocs", js); self.assertIn("S.dailyTasks", js)
    def test_new_nav_route(self):
        html=(ROOT/'index.html').read_text(); js=(ROOT/'glairen-app.js').read_text()
        self.assertIn('data-nav="upgrade"', html); self.assertIn("  upgrade:   { v: 'v4'", js)
if __name__=='__main__': unittest.main()
