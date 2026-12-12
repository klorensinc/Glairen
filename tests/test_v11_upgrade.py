from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
class V11Tests(unittest.TestCase):
 def test_all_modules_and_navigation(self):
  h=(ROOT/'index.html').read_text(); j=(ROOT/'glairen-app.js').read_text()
  for x in ['v11Agent','v11Multi','v11Router','v11Memory','v11Research','v11Automation','v11Dashboard','v11Security','v11Visual','v11Academy','v11Plugins','v11System']: self.assertIn('id="'+x+'"',h)
  self.assertIn('data-nav="nextgen"',h); self.assertRegex(j, r"nextgen:\s+\{ v: 'v4'")
 def test_local_data_and_limits_documented(self):
  j=(ROOT/'glairen-app.js').read_text(); r=(ROOT/'README-v11.0-AZ.md').read_text()
  self.assertIn('v11Reminders',j); self.assertIn('v11Dashboard',j); self.assertIn('Lokal-first',r); self.assertIn('server cron deyil',r)
if __name__=='__main__': unittest.main()
