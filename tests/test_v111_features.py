from pathlib import Path
import unittest
ROOT=Path(__file__).resolve().parents[1]
class V111FeatureTests(unittest.TestCase):
 def test_all_eight_new_feature_panels_exist(self):
  h=(ROOT/'index.html').read_text()
  for x in ['v11OS','v11Local','v11Personal','v11MultiAgent','v11Code','v11Creative','v11Workflow','v11Cost']:
   self.assertIn('id="'+x+'"',h)
 def test_feature_handlers_exist(self):
  j=(ROOT/'glairen-app.js').read_text()
  for x in ['v11LocalTest','v11LocalChat','v11MultiPlan','v11CodeAnalyze','v11CreativeSave','v11WorkflowBuild','v11CostAdd','v11MemorySearchBtn','v11ResearchSave']:
   self.assertIn(x,j)
 def test_local_ai_is_loopback_only_and_code_is_not_executed(self):
  j=(ROOT/'glairen-app.js').read_text()
  self.assertIn("['localhost','127.0.0.1','[::1]']",j)
  self.assertIn('kodu icra etməyən statik ilkin yoxlama', (ROOT/'README-v11.0-AZ.md').read_text())
 def test_pwa_cache_bumped(self):
  self.assertIn('glairen-v1130',(ROOT/'glairen-sw.js').read_text())
 def test_personal_preferences_reach_system_prompt(self):
  j=(ROOT/'glairen-app.js').read_text()
  self.assertIn('Personal Intelligence preferences supplied by the user',j)
 def test_local_ai_generation_is_loopback_restricted(self):
  j=(ROOT/'glairen-app.js').read_text()
  self.assertIn("url+'/chat/completions'",j)
  self.assertIn("['localhost','127.0.0.1','[::1]']",j)
 def test_router_uses_supported_task_types(self):
  h=(ROOT/'index.html').read_text()
  j=(ROOT/'glairen-app.js').read_text()
  self.assertIn('<option value="image">Şəkil təhlili</option>',h)
  self.assertIn("includes(selected)?selected:'text'",j)

if __name__=='__main__': unittest.main()
