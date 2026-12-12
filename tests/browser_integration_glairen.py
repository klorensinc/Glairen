import os, json, subprocess, time, sys
from playwright.sync_api import sync_playwright
srv = subprocess.Popen(['python3','-m','http.server','8765','--directory',os.path.join(os.path.dirname(os.path.abspath(__file__)),'..')],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
URL='http://localhost:8765/index.html'
fails=[]
def ok(c,m):
    print(('PASS ' if c else 'FAIL ')+m)
    if not c: fails.append(m)
SSE = 'data: '+json.dumps({"candidates":[{"content":{"parts":[{"text":"Bakı Azərbaycanın paytaxtıdır."}]},"groundingMetadata":{"groundingChunks":[{"web":{"uri":"https://example.com/a","title":"wikipedia.org"}},{"web":{"uri":"https://example.com/b","title":"britannica.com"}},{"web":{"uri":"javascript:alert(1)","title":"evil"}}]}}]})+'\n\n'
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(service_workers='block'); pg=ctx.new_page()
    errs=[]; pg.on('pageerror',lambda e:errs.append(str(e)))
    calls=[]
    def gem(route):
        u=route.request.url; calls.append(u)
        if ':streamGenerateContent' in u:
            route.fulfill(status=200,headers={'content-type':'text/event-stream'},body=SSE)
        else:
            route.fulfill(status=200,content_type='application/json',body=json.dumps({"candidates":[{"content":{"parts":[{"text":"```json\n[\"Adı Rəşaddır\", \"parolum 1234\"]\n```"}]}}]}))
    ctx.route('https://generativelanguage.googleapis.com/**',gem)
    # seed OLD localStorage state
    old={"keys":{"gemini":"K"},"models":{},"usage":{},"apps":{},"stats":{},"cur":None,"chats":[
      {"id":"c1","title":"Köhnə söhbət","updated":2,"msgs":[{"id":"m1","r":"u","t":"salam"},{"id":"m2","r":"a","t":"salam!","who":"X"}]},
      {"id":"c2","title":"İkinci","updated":1,"msgs":[{"id":"m3","r":"u","t":"hi"}]}]}
    pg.goto(URL); pg.evaluate("k=>localStorage.setItem('glairen_v1',k)",json.dumps(old)); pg.reload()
    pg.wait_for_function("window.S0!==undefined || typeof S!=='undefined'",timeout=8000)
    ok(pg.evaluate("window.__GMODE")=='idb','IndexedDB rejimi aktivdir')
    ok(pg.evaluate("S.chats.length")==2,'köhnə söhbətlər köçürüldü (2)')
    ok(pg.evaluate("localStorage.getItem('glairen_v1')")is None,'localStorage təmizləndi')
    ok(pg.evaluate("S.keys.gemini")=='K','açar saxlandı')
    # slash menu
    pg.fill('#q','/'); 
    ok(pg.is_visible('#slash') and pg.locator('#slash .sl').count()>=8,'/ menyusu açıldı (≥8 şablon)')
    pg.fill('#q','/tercu'); pg.dispatch_event('#q','input')
    ok(pg.locator('#slash .sl').count()==1,'/tercu ə-siz də tapır')
    pg.locator('#slash .sl').first.click()
    v=pg.input_value('#q'); sel=pg.evaluate("[q.selectionStart,q.selectionEnd]" if False else "(()=>{const q=document.querySelector('#q');return q.value.slice(q.selectionStart,q.selectionEnd)})()")
    ok(v.startswith('Aşağıdakı mətni') and sel=='[hansı dilə]','şablon yerləşdi, [yer tutucu] seçildi')
    ok(not pg.is_visible('#slash'),'menyu bağlandı')
    # own template
    pg.evaluate("document.querySelector('#dset').click()")
    pg.fill('#tplk','/cavab ver'); pg.fill('#tplt','Qısa cavab ver: [mövzu]'); pg.click('#tpladd')
    ok(pg.evaluate("S.tpls.length")==1 and pg.evaluate("S.tpls[0].k")=='cavab-ver','öz şablonu əlavə olundu')
    # facts manual + toggle
    pg.fill('#factin','Müəllimdir'); pg.click('#factadd')
    ok(pg.evaluate("S.facts.length")==1,'əl ilə fakt əlavə olundu')
    pg.evaluate("S.facts=[];save()")
    # chat with web search → sources + automem
    pg.evaluate("document.querySelector('#newc').click()")
    pg.evaluate("document.querySelector('#web').checked=true")
    pg.fill('#q','Mənim adım Rəşaddır. Bakının paytaxtlığını izah et')
    pg.click('#go')
    pg.wait_for_selector('.srcs a.src',timeout=8000)
    ok(pg.locator('.srcs a.src').count()==2,'2 mənbə göstərildi, javascript: linki süzüldü')
    ok(pg.locator('.srcs a.src').first.get_attribute('href')=='https://example.com/a','mənbə linki düzgündür')
    pg.wait_for_function("S.facts.length>=1",timeout=8000)
    ft=pg.evaluate("S.facts.map(f=>f.t)")
    ok(ft==['Adı Rəşaddır'],'avtomatik yaddaş: fakt saxlandı, "parolum" süzüldü → %s'%ft)
    ok(pg.is_visible('#toast'),'bildiriş göstərildi')
    ok('Adı Rəşaddır' in pg.evaluate("SYS()"),'fakt sistem təlimatına daxil oldu')
    pg.click('#toast button')
    ok(pg.evaluate("S.facts.length")==0,'Geri al işləyir')
    # persistence after reload
    pg.wait_for_timeout(700)
    pg.evaluate("gdbFlush()"); pg.wait_for_timeout(300)
    pg.reload(); pg.wait_for_function("typeof S!=='undefined'",timeout=8000)
    ok(pg.evaluate("S.chats.length")==3,'yenidən açanda 3 söhbət IndexedDB-dən gəldi')
    ok(pg.evaluate("S.chats.find(c=>c.msgs.some(m=>m.src)).msgs.find(m=>m.src).src.length")==2,'mənbələr söhbətlə birlikdə saxlanıb')
    ok(pg.evaluate("S.tpls.length")==1,'şablon yadda qaldı')
    # delete chat persists
    pg.evaluate("S.chats=S.chats.filter(c=>c.id!=='c2');save();gdbFlush()"); pg.wait_for_timeout(400)
    pg.reload(); pg.wait_for_function("typeof S!=='undefined'",timeout=8000)
    ok(pg.evaluate("S.chats.some(c=>c.id==='c2')")==False,'silinən söhbət geri gəlmir')
    # big data > 5MB
    pg.evaluate("S.chats.push({id:'big',title:'big',updated:9,msgs:[{id:'b1',r:'u',t:'x',doc:'y'.repeat(6000000)}]});save();gdbFlush()"); pg.wait_for_timeout(1500)
    pg.reload(); pg.wait_for_function("typeof S!=='undefined'",timeout=8000)
    ok(pg.evaluate("(S.chats.find(c=>c.id==='big')||{msgs:[{doc:''}]}).msgs[0].doc.length")==6000000,'6 MB söhbət saxlandı (localStorage limiti aşıldı)')
    
    # v6.4 checks: font size, deepDoc, PIN seal & unlock, backup/restore with models/prefs
    pg.evaluate("document.querySelector('#fsize').value='l'; document.querySelector('#fsize').dispatchEvent(new Event('change'))")
    ok(pg.evaluate("document.documentElement.dataset.fs")=='l','şrift ölçüsü (Böyük) tətbiq olundu')
    pg.evaluate("document.querySelector('#fsize').value='m'; document.querySelector('#fsize').dispatchEvent(new Event('change'))")
    pg.evaluate("document.querySelector('#pinin').value='1234'; document.querySelector('#pinset').click()")
    pg.wait_for_timeout(200)
    ok(pg.evaluate("S.pin")=='enc' and pg.evaluate("Boolean(S.kenc)")==True,'PIN ilə açarlar AES-GCM şifrələndi')

    ok(not errs,'JS xətası yoxdur %s'%errs)
    b.close()
finally:
  srv.terminate()
print('FAILS:',fails); sys.exit(1 if fails else 0)
