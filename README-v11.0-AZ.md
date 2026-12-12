# Glairen v11.0 — Next Generation AI

## Yenilənmə
1. ZIP-i yeni qovluğa çıxarın.
2. Mövcud Glairen-dən əvvəlcə Backup Center vasitəsilə tam JSON yedəyi alın.
3. Eyni brauzer profili və eyni origin/domain altında faylları yeniləyin.
4. HTTPS hostinqdə və ya lokal HTTP serverdə açın; Service Worker üçün HTTPS tələb oluna bilər.
5. PWA köhnə versiyanı göstərərsə tətbiqi bağlayıb yenidən açın və səhifəni yeniləyin.

## v11.0 modulları
- Agent Mode: tapşırıq planı və istifadəçi təsdiqi ilə mövcud AI provayderinə prompt göndərilməsi.
- Multimodal AI: mövcud şəkil/səs əlavələri və PDF/Vault imkanlarının birləşdirilməsi; video analizi təmin edilmir.
- Smart Model Router: mövcud provider router-i və konfiqurasiya statusu.
- Memory Graph 2.0: mövcud Knowledge Graph görünüşünə keçid; avtomatik fakt uydurulmur.
- Research Browser: xarici axtarış səhifəsini açır; mənbələri avtomatik yoxlamır.
- Automation Center: lokal xatırlatmalar; server cron deyil və brauzer açıq/aktiv olmadıqda vaxtında bildirişə zəmanət verilmir.
- Dynamic Dashboard: lokal sayğac widget-larının seçimi.
- Security Lab: lokal konfiqurasiya yoxlamaları; antivirus və ya penetrasiya testi deyil.
- Visual Thinking: sadə mind-map Mermaid mətninin yaradılması və ixracı.
- Learning Academy: qısa lokal dərs məzmunu.
- Plugin Ecosystem: mövcud Extension Hub və Workflow Builder-ə keçid.
- System Intelligence: brauzer və yaddaş diaqnostikası.

## Məlumatların qorunması və məhdudiyyətlər
- Yeni xatırlatmalar, panel seçimi və dərs statistikası mövcud Glairen state/IndexedDB mexanizmi ilə saxlanılır və tam backup-a daxildir.
- Lokal-first və pulsuz istifadə prioritetdir. Yeni ödənişli xidmət və yeni server məcburiyyəti əlavə edilməyib.
- AI tapşırıqları mövcud API açarlarından istifadə edə bilər; provayder kvotaları/ödənişləri qüvvədə qalır.
- Research Browser nəticələri yalnız brauzerdə açır. Agent Mode avtomatik xarici əməliyyat icra etmir.
- Köhnə söhbətləri, API parametrlərini və lokal modulları qorumaq üçün eyni origin altında yeniləyin.

## v11.1/v11.2 texniki qeyd
- Code Studio kodu icra etməyən statik ilkin yoxlama aparır; tam compiler, linter və sandbox deyil.
- Local AI Engine yalnız `localhost`, `127.0.0.1` və `::1` loopback ünvanlarına sorğu göndərir. Lokal serverin CORS və OpenAI-uyğun endpoint dəstəyi tələb oluna bilər.
- Personal Intelligence istifadəçinin özü yazdığı seçimləri sistem təlimatına əlavə edir; həssas məlumat yazılmamalıdır.
- Multi-Agent paneli bir mövcud model sorğusunda üç rolun işini strukturlaşdırır; ayrıca paralel agentlər yaratmır.
- Creative Intelligence bu buraxılışda prompt kitabxanasıdır, şəkil/video generatoru deyil.
- Visual Workflow Engine ardıcıl addımları JSON-a ixrac edir; arbitrary kod icra etmir.
