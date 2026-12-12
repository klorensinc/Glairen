from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parents[1]

class V71FeatureTests(unittest.TestCase):
    def test_menu_categories_present(self):
        html = (ROOT / 'index.html').read_text()
        for key in ['history','workspaces','api','models','agents','coding','tools','plugins','workflows','prompts','studios','memory','settings','backup']:
            self.assertIn(f'data-nav="{key}"', html)

    def test_direct_model_commands_and_chat_scope(self):
        js = (ROOT / 'glairen-app.js').read_text()
        self.assertIn("/^\\/model\\s+", js)
        self.assertIn('-çağır', js)
        self.assertIn('chat.modelOverride', js)
        self.assertIn("/^\\/auto$/i", js)

    def test_fallback_requires_confirmation(self):
        js = (ROOT / 'glairen-app.js').read_text()
        self.assertIn('window.confirm', js)
        self.assertIn('Alternativ modelə', js)

    def test_direct_provider_is_strict_and_cloudflare_gateway_exists(self):
        js = (ROOT / 'glairen-app.js').read_text()
        self.assertIn('const cands = chat.modelOverride ? [chat.modelOverride.provider] : autoCands;', js)
        self.assertIn("cloudflare: oaiProv('Cloudflare Workers AI (Gateway)'", js)
        self.assertNotIn("'fcc', 'custom'", js)
        worker = (ROOT / 'worker.js').read_text()
        self.assertIn('CF_ACCOUNT_ID', worker)
        self.assertIn('CF_API_TOKEN', worker)

    def test_skills_are_applied_and_backed_up(self):
        js = (ROOT / 'glairen-app.js').read_text()
        self.assertIn('activeSkills.forEach', js)
        self.assertIn('skills: S.skills || []', js)
        self.assertIn('chat.skillIds', js)

    def test_versioned_assets(self):
        html = (ROOT / 'index.html').read_text()
        db = (ROOT / 'glairen-db.js').read_text()
        sw = (ROOT / 'glairen-sw.js').read_text()
        self.assertIn('glairen-style.css?v=1130', html)
        self.assertIn('glairen-app.js?v=1130', db)
        self.assertIn('glairen-v1130', sw)

if __name__ == '__main__':
    unittest.main()
