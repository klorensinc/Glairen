# Glairen v11.3.0 — Test hesabatı

- `node --check glairen-app.js` — OK
- `python -m unittest discover -s tests -p 'test_*.py'` — 30 test, OK
- Playwright (Chromium, 390x800 və 1280x800): 16 səhifənin hamısı açılır; hər səhifədə yalnız öz bölmələri görünür; geri düyməsi və başlıq düzgün; sol menyu masaüstündə sabit.
- API Keys səhifəsində FCC kartı gizlidir; Coding Tools səhifəsində yalnız FCC kartı görünür.
- Xarici sorğu (api.groq.com): xidmət adı göstərilən pəncərə açılır, "Ləğv et" sorğunu dayandırır; localhost sorğusunda pəncərə çıxmır.
- Bütün interfeysdə versiya: v11.3.0.
- Konsol xətası yoxdur (yalnız test üçün qəsdən göndərilən localhost:9 sorğusu).
- Qeyd: real provayder açarı ilə canlı AI cavabı bu mühitdə yoxlanılmadı.
