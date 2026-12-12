from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
class V1030Tests(unittest.TestCase):
 def test_new_modules_present(self):
  h=(ROOT/'index.html').read_text(); j=(ROOT/'glairen-app.js').read_text()
  for x in ['v103Command','v103Voice','v103Projects','v103Writing','v103Research','v103Finance','v103Core'] : self.assertIn(x,h)
  for x in ['v103RenderCommand','v103RenderProjects','v103RenderWriting','v103RenderResearch','v103RenderFinance','v103RenderCore'] : self.assertIn(x,j)
 def test_local_data_in_backup_and_restore(self):
  j=(ROOT/'glairen-app.js').read_text()
  for x in ['projects','writingDrafts','researchItems','financeEntries','intelligencePrefs']: self.assertGreaterEqual(j.count(x),2)
 def test_nav_routes(self):
  h=(ROOT/'index.html').read_text(); j=(ROOT/'glairen-app.js').read_text()
  for x in ['command','voice','projects','writing','research','finance','core']: self.assertIn('data-nav="'+x+'"',h); self.assertRegex(j, x+r":\s+\{ v: 'v4'")
if __name__=='__main__': unittest.main()
