# Glairen v11.3.0 — Modular Control Center (GitHub Pages / Free-first)

## Əsas prinsiplər
- GitHub Pages üzərindən statik yayımlama.
- Məcburi backend, pullu hosting və pullu API yoxdur.
- Mövcud məlumatlar əvvəlki IndexedDB/localStorage state mexanizmi ilə saxlanır.
- Lokal AI üçün Ollama və ya OpenAI-uyğun lokal server yalnız `localhost`, `127.0.0.1` və ya `::1` ünvanında işlədilə bilər.
- Mövcud xarici provayderlər istifadə olunarsa, onların öz kvota və ödəniş şərtləri qüvvədədir; Glairen heç bir pullu provayderi məcbur etmir.

## v11.3.0 — Modular Control Center
- **Ayrıca xidmət səhifələri:** API Keys, Models & Router, Agents & Skills, Coding Tools, Tools, Plugins, Workflow Builder, Prompt Library və s. artıq uzun ümumi səhifədə scroll etmir; hər biri öz səhifəsində açılır və yalnız öz düymələrini göstərir.
- **İdarəetmə mərkəzi:** menyuda `Control Center` — bütün xidmətlərin kartları. Hər səhifədə `← İdarəetmə mərkəzi` geri düyməsi var. Dərin keçidlər: `#/api`, `#/models`, `#/prompts` və s.
- **Sabit sol menyu:** ≥1000px ekranda həmişə görünür; telefonda yenə açılan paneldir.
- **Vahid versiya:** `glairen-app.js` içində `GLAIREN_VERSION` — başlıq, menyu, manifest, ixrac faylları eyni versiyanı göstərir (əvvəl 10.2.0 / 11.1.0 / 11.2.0 qarışıq idi).
- **Xarici API xəbərdarlığı:** brauzerin standart `confirm` pəncərəsi əvəzinə Glairen pəncərəsi — hansı xidmətə (məs. Groq, api.groq.com) sorğu gedəcəyi göstərilir; "Ləğv et / Bir dəfə / Bu sessiya üçün". `localhost` (Ollama və s.) sorğularında soruşulmur.
- Mövcud API açarları, modellər, söhbətlər və istifadəçi məlumatları dəyişməyib. Yeni pullu xidmətə bağlılıq yoxdur.

## 20 modul
1. Glairen Agent — tapşırıq planı və təsdiqlə mövcud modelə sorğu.
2. Multimodal AI — mövcud chat əlavələri, PDF/Vault və dəstəklənən media imkanları; video analizi zəmanətli deyil.
3. Smart Model Router — tapşırıq növünə görə mövcud aktiv provayderləri performans göstəriciləri ilə sıralayır.
4. Memory Graph 2.0 — mövcud Knowledge Graph üzrə axtarış və əlaqələr.
5. Research Browser — veb axtarışını açır, sorğu tarixçəsini lokal saxlayır; nəticə doğrulaması avtomatik deyil.
6. Automation Center — lokal xatırlatmalar və brauzer bildirişləri.
7. Dynamic Dashboard — istifadəçinin seçdiyi lokal sayğaclar.
8. Security Lab — brauzer konfiqurasiyası və təhlükəsizlik yoxlama siyahısı; pentest deyil.
9. Visual Thinking — mind-map mətninin yaradılması və ixracı.
10. Learning Academy — lokal dərslər və irəliləyiş.
11. Plugin Ecosystem — mövcud Extension Hub və Workflow Builder bağlantıları.
12. System Intelligence — brauzer, storage və bağlantı diaqnostikası.
13. Glairen AI OS — modullar üzrə vahid status paneli.
14. Local AI Engine — loopback ünvanındakı OpenAI-uyğun lokal model serverini yoxlama və prompt göndərmə.
15. Personal Intelligence — istifadəçinin özünün yazdığı seçimlərin sistem təlimatına əlavə edilməsi.
16. Multi-Agent Collaboration — bir model sorğusunda tədqiqatçı/yoxlayıcı/yekunlaşdırıcı rollarının strukturlaşdırılması; müstəqil paralel agentlər deyil.
17. Code Studio — kodu icra etməyən statik ilkin yoxlama və ixrac; tam linter/compiler deyil.
18. Creative Intelligence — yaradıcı prompt kitabxanası; daxili şəkil/video generatoru deyil.
19. Visual Workflow Engine — ardıcıl addımların qurulması və JSON ixracı; arbitrary kod icra etmir.
20. AI Cost Intelligence — əl ilə daxil edilən xərclərin lokal qeydiyyatı və limit xəbərdarlığı; billing API-si deyil.

## Yeniləmə
1. Köhnə Glairen-də Backup Center-dən tam JSON backup çıxar.
2. ZIP-i ayrıca qovluğa çıxar.
3. GitHub repository-də əvvəlki faylların üzərinə yenilərini yüklə və commit et.
4. GitHub Pages Actions tamamlandıqdan sonra səhifəni yenilə. PWA köhnə faylları göstərərsə tətbiqi bağla və yenidən aç.
5. Məlumatları qorumaq üçün eyni GitHub Pages origin-i və eyni brauzer profilini saxla.

## Məhdudiyyətlər
- GitHub Pages statik hostinqdir. Brauzer bağlı olduqda server cron və daimi fon tapşırıqları işləyə bilməz.
- Lokal AI üçün kompüterdə Ollama və CORS dəstəyi olan lokal server işləməlidir. Telefonda/local network xaricindən giriş açılmır.
- Browser testləri Chromium tələb edir; GitHub Actions statik yoxlamaları Node/Python ilə aparır.

## Testlər
- `node --check glairen-app.js`
- `node --check glairen-db.js`
- `node --check glairen-sw.js`
- `node --check worker.js`
- `python -m unittest discover -s tests -p 'test_*.py' -v`

Ətraflı nəticə: `TEST-REPORT-v11.3.0-AZ.md`.
