# Glairen v10 — Backend təməli

Bu qovluq Glairen üçün seçilmiş əsas backend arxitekturasını yaradır. Mövcud v9.1 frontend faylları saxlanılıb; backend ayrıca `backend/` qovluğundadır.

## Seçilən texnologiyalar
- **Node.js 22 + TypeScript + NestJS 11** — əsas API və modul quruluşu.
- **PostgreSQL 16 + pgvector** — hesablar, söhbətlər, mesajlar, istifadə statistikası və gələcək semantik yaddaş.
- **Redis 7** — keş, limitlər və gələcək fon tapşırıqları.
- **Docker Compose** — lokal PostgreSQL/Redis mühiti.
- **Cloudflare Workers** — son mərhələdə edge gateway və yayım inteqrasiyası.

Ən vacib qərar: başlanğıcda mikroservislər yox, **modul monolit**. Bu, kodu bir layihədə saxlayır, amma modulların sərhədlərini əvvəldən müəyyən edir. Böyüdükdə lazım olan modulu ayrıca servisə ayırmaq olar.

## Lokal başladılma

Tələblər: Node.js 22+, npm 10+, Docker Desktop və ya Docker Engine.

```bash
cd backend
cp .env.example .env
```

`.env` daxilində `APP_SECRET` dəyərini ən azı 32 simvolluq təsadüfi mətnlə dəyiş. Sonra:

```bash
docker compose up -d
npm install
npm run prisma:generate
npm run prisma:migrate
npm run start:dev
```

Yoxlama: `http://localhost:3000/api/v1/health`

Gözlənilən cavabda `ok: true` olmalıdır.

## Vacib təhlükəsizlik qeydi
`.env` faylını GitHub-a yükləmə. Real API açarlarını frontend JavaScript-ə yazma. `.env.example` yalnız boş nümunədir. Identity & Access API əlavə edilib: qeydiyyat, e-poçt təsdiqi, login, refresh rotation, logout, sessiyaların siyahısı/ləğvi, şifrə bərpası və dəyişdirilməsi. SMTP və APP_PUBLIC_URL konfiqurasiyası tələb olunur. Access token 15 dəqiqəlik JWT-dir; refresh tokenlər yalnız SHA-256 hash şəklində bazada saxlanılır; əvvəlki refresh tokenin təkrar istifadəsi aşkarlanarsa sessiya ləğv edilir.

## Layihənin vəziyyəti
Bu, **v10 backend foundation**-dır, hazır istehsal backend-i deyil. Arxitektura, lokal verilənlər bazası, ilkin cədvəllər, API başlanğıcı və sağlamlıq yoxlaması hazırdır. Cloudflare qəsdən son mərhələyə saxlanılıb.

Ətraflı qərarlar: `docs/ARCHITECTURE.md`.

## Identity & Access API (v10.1)

Bütün yollar `/api/v1/identity` prefiksi altındadır.
- `POST /register` — `{email,password,displayName?}`; minimum 12 simvolluq şifrə.
- `POST /verify-email` — `{token}`.
- `POST /login` — `{email,password}`.
- `POST /refresh` və `POST /logout` — `{refreshToken}`.
- `POST /forgot-password` — `{email}`; cavab hesabın mövcudluğunu açıqlamır.
- `POST /reset-password` — `{token,password}`.
- Bearer JWT tələb edən: `GET /sessions`, `DELETE /sessions/:id`, `POST /logout-all`, `POST /change-password` (`{currentPassword,newPassword}`), `GET /export`, `POST /delete-account` (`{password}`).

SMTP_HOST, SMTP_USER, SMTP_PASS, SMTP_FROM və APP_PUBLIC_URL dəyərlərini `.env`-də doldurun. Real SMTP konfiqurasiyası olmadan qeydiyyat və bərpa e-poçtu göndərilmir. Refresh token hazırda API cavabında qaytarılır; production frontend onu localStorage əvəzinə təhlükəsiz HttpOnly cookie/BFF arxitekturasında saxlamalıdır. HTTPS, reverse-proxy trust konfiqurasiyası, CSRF müdafiəsi və e-poçt provayderinin SPF/DKIM/DMARC qurulması deploy zamanı tamamlanmalıdır.

## Production təhlükəsizlik yoxlama siyahısı

- API yalnız HTTPS arxasında yayımlanmalıdır; `CORS_ORIGINS`-ə yalnız dəqiq frontend origin-ləri yazın.
- Access token yalnız Authorization Bearer başlığında istifadə olunur; refresh token API cavabında verildiyi üçün frontend-də localStorage/sessionStorage-də saxlamayın. Tövsiyə edilən istehsal quruluşu BFF/HttpOnly Secure SameSite cookie-dir. Cookie-yə keçdikdə CSRF token və Origin yoxlaması məcburidir. Bu buraxılışda cookie əsaslı autentifikasiya aktiv edilməyib, ona görə CSRF cookie müdafiəsi tətbiq edilmir.
- XSS üçün frontend-də output escaping, təhlükəsiz DOM API-ləri, CSP və üçüncü tərəf skriptlərinin məhdudlaşdırılması tələb olunur; backend Helmet başlıqları aktivdir, lakin frontend XSS riskini təkbaşına aradan qaldırmır.
- `GET /export` istifadəçinin hesab/söhbət/mesaj/istifadə məlumatlarını JSON qaytarır. `POST /delete-account` şifrə təsdiqi ilə hesabı deaktiv edir və profil məlumatlarını anonimləşdirir; maliyyə/audit saxlanma tələblərinə uyğun ayrıca retention siyasəti müəyyən edin.
- Auth endpoint-lərində rate limit aktivdir. Production-da reverse proxy arxasında `trust proxy` konfiqurasiyasını düzgün qurun və Redis əsaslı paylaşılan limitləmə əlavə edin ki, çoxinstansiyalı deploy zamanı limitlər ortaq olsun.
- SMTP provayderində SPF, DKIM, DMARC və göndərmə limitlərini qurun.
