# Glairen v9.1 — Backend quraşdırılması (Cloudflare Workers)

Bu paketdə `worker.js` Glairen üçün ayrıca API gateway-dir. Frontend GitHub Pages-də qalır; provayderin gizli açarları brauzerə yerləşdirilmir.

## 1. Worker-i yayımla

1. Cloudflare Dashboard → Workers & Pages → Create → Worker.
2. Worker adı: `glairen-ai-gateway`.
3. `worker.js` faylının məzmununu Worker editoruna yerləşdir və Deploy et.
4. Worker → Settings → Domains & Routes bölməsində `workers.dev` domeninin aktiv olduğunu yoxla.

Worker URL-si bu formadadır:

`https://glairen-ai-gateway.<SƏNİN-ACCOUNT-SUBDOMAIN>.workers.dev`

Təkcə `<SƏNİN-ACCOUNT-SUBDOMAIN>.workers.dev` ünvanı Worker URL-si deyil.

## 2. Worker Secrets əlavə et

Worker → Settings → Variables and Secrets → Add → Secret:

- `GLAIREN_GATEWAY_TOKEN` — özünün yaratdığı uzun, təsadüfi client token.
- `CF_ACCOUNT_ID` — Cloudflare Account ID.
- `CF_API_TOKEN` — yalnız Workers AI istifadəsi üçün lazımi icazələri olan Cloudflare API tokeni.
- `APINEX_API_KEY` — APInex istifadə edəcəksənsə, onun API açarı.

`GLAIREN_GATEWAY_TOKEN` Glairen tətbiqinin API açarı xanasına daxil edilən tokenlə eyni olmalıdır. Bu, Cloudflare-in öz API tokeni deyil.

**Təhlükəsizlik:** Heç bir Secret-i GitHub koduna, `worker.js` faylına və ya açıq mesaja yazma. Əvvəlki v8/v9 arxivində APInex açarı kodun içində yerləşdirilmişdi. Həmin açar real idisə, onu APInex panelində dərhal ləğv et və yenisini yarat.

## 3. Glairen-də Cloudflare provider-i doldur

Parametrlər → Cloudflare Workers AI (Gateway):

- Base URL: `https://glairen-ai-gateway.<SƏNİN-ACCOUNT-SUBDOMAIN>.workers.dev/v1`
- API key: `GLAIREN_GATEWAY_TOKEN` Secret-in dəyəri.
- Model: `@cf/meta/llama-3.3-70b-instruct-fp8-fast` (hesabında mövcudluğu ayrıca yoxlanmalıdır).

Yadda saxla, sonra Models gətir düyməsini yoxla.

## 4. Health test

Brauzerdə aç:

`https://glairen-ai-gateway.<SƏNİN-ACCOUNT-SUBDOMAIN>.workers.dev/health`

Gözlənilən cavab:

`{"ok":true,"service":"Glairen AI Gateway","version":"9.1.0"}`

Health cavabı Worker-in yayımlandığını göstərir; model sorğusunun işləməsi üçün Secrets və model əlçatanlığı da düzgün olmalıdır.

## 5. Backend endpoint-ləri

- `GET /health` — Worker statusu.
- `GET /v1/models` — Cloudflare Workers AI modelləri.
- `POST /v1/chat/completions` — Cloudflare AI chat.
- `GET /apinex/v1/models` — APInex modelləri.
- `POST /apinex/v1/chat/completions` — APInex chat.

CORS yalnız `https://klorensinc.github.io` origin-inə açıqdır. Başqa domen istifadə edirsənsə, `ALLOWED_ORIGINS` dəyərini öz GitHub Pages domeninə uyğun dəyiş.

## 6. Qeydlər

- Gateway tokeni istifadəçi tərəfindən Glairen-in API key sahəsinə daxil edilir.
- Worker-dəki upstream açarlar heç vaxt frontend-ə qaytarılmır.
- Bu Worker sadə API proxy/gateway-dir; istifadəçi hesabları, ödəniş, çoxistifadəçili kvota və davamlı rate-limit sistemi hələ daxil deyil.
- İctimai istifadə üçün Cloudflare Rate Limiting/WAF və ya Turnstile əlavə etmək tövsiyə olunur.
