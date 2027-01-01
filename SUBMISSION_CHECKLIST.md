# Submission Checklist — Preliminary Tech League 2026

**Proyek**: SECOND LIFE — Material Rescue Agent  
**Tagline**: *From unused materials to real economic opportunities.*  
**Target Periode Aktif**: Minimal sampai **19 Januari 2027 pukul 23.59 WIB**

| Requirement | Status | Evidence / Link | Notes |
|---|---|---|---|
| Public code repository (GitHub/GitLab) | PENDING | Belum dibuat di akun eksternal user | Siapkan & push kode ke repo public melalui panel GitHub AI Studio atau CLI (lihat `docs/DEPLOYMENT.md`). |
| Repo accessible without login | PENDING | Menunggu URL repo publik | Verifikasi menggunakan jendela Incognito setelah repository diset ke **Public**. |
| `README.md` lengkap (9 bagian wajib) | VERIFIED | `/README.md` | Mencakup live URL `https://secondlife.web.id`, header, problem/solusi, key features, tech stack, prerequisites, env vars table (tanpa `ADMIN_EMAILS`), getting started, usage example, panduan akun demo tanpa kredensial hardcoded, dan license & acknowledgments. |
| License file (`MIT`) | VERIFIED | `/LICENSE` | MIT License 2026 + dirujuk di `README.md`. |
| `.env.example` tanpa secret | VERIFIED | `/.env.example` | Berisi placeholder aman (`SQL_*`, `DEEPSEEK_*`, `LLM_*`, `APP_URL`, `CORS_ALLOWED_ORIGINS`, `VITE_*`, `FIREBASE_WEB_API_KEY`, `DEMO_*`). `ADMIN_EMAILS` sudah dihapus. |
| Tidak ada API key / password hardcoded | VERIFIED | Audit grep `server.ts` & `src/` | Tidak ditemukan `AIza...`, `sk-...`, `ghp_...`, atau private key di kode sumber. |
| `.gitignore` mengecualikan secret & build | VERIFIED | `/.gitignore` | Mengabaikan `node_modules/`, `build/`, `dist/`, `.env*` (kecuali `!.env.example`), `*.local`, `*.log`, `.gmp_cache/`. |
| Akses publik Home, Explore & FAQ tanpa login | PARTIAL | Lokal: `GET /api/public/catalog` (`200`); `https://www.secondlife.web.id/api/public/catalog` (`401`) | Berjalan `200` di build lokal/preview tanpa data pribadi/draft. Di domain publik `secondlife.web.id`, endpoint tersebut masih mengembalikan `401` (perlu redeploy kode terbaru). Klik-alur browser langsung belum diuji. |
| CRUD Kebutuhan UMKM (termasuk Edit) | PARTIAL | `PATCH /api/requests/:id`, `RequestsMatchingView.tsx` | Kode kepemilikan server-side & UI sudah ada; uji end-to-end dengan akun login di browser belum dijalankan ulang pada sesi ini. |
| AI Rescue Agent (Tool Calling + HITL + Fallback) | PARTIAL | `src/lib/api.ts` (`timeoutMs: 90_000`), `src/server/agent/orchestrator.ts` (`75_000` ms), `src/server/agentTools.ts` | Gerbang HITL & timeout 90s/75s terverifikasi di kode; endpoint terproteksi `401` tanpa token; `/api/health` melaporkan `isLlmActive: true`. Tes langsung `{DEEPSEEK_BASE_URL}/models` & chat LLM terautentikasi belum dapat dijalankan dari shell karena API key runtime tidak diekspor ke subprocess shell. |
| Seed data demo juri (`npm run seed:judge`) | PENDING | `src/db/seedJudgeDemo.ts` | Script idempoten siap dijalankan setelah variabel `DEMO_*` dan kredensial Firebase Admin SDK (`GOOGLE_APPLICATION_CREDENTIALS`) diisi secara lokal. |
| Production build, TypeScript & smoke test | VERIFIED | `npm run lint`, `npm run build`, `npx tsx --test tests/smoke.test.ts` | Lulus setelah perubahan akhir (`tsc --noEmit` bersih, build Vite sukses, 7/7 `smoke.test.ts` lulus). |
| Kebersihan paket & file usang (Admin Dashboard dihapus) | VERIFIED | `/package.json`, `grep` bersih | Admin Dashboard, `/admin`, `/api/admin/*`, `PATCH /api/services/directory/:id/verify`, `requireAdmin`, dan `ADMIN_EMAILS` sudah dihapus (mengembalikan `404`). |
| Live deployment URL eksternal permanen | PARTIAL | `https://secondlife.web.id` → `308` → `https://www.secondlife.web.id` | Domain aktif dan `/api/health` mengembalikan `200`, tetapi masih menjalankan build lama (`/api/public/catalog` mengembalikan `401` dan label health lama). Perlu redeploy build terbaru. |
| Firebase Authorized Domains untuk URL produksi | PENDING | Menunggu konfirmasi dari Firebase Console | Tidak dapat diverifikasi dari container ini; pastikan `secondlife.web.id` dan `www.secondlife.web.id` terdaftar di Authorized Domains. |
| Komitmen aktif minimal s.d. 19 Jan 2027 23.59 WIB | PENDING | Tanggung jawab pemilik akun hosting | Pastikan hosting, PostgreSQL, dan kuota API tetap aktif melewati Tahap Final (17 Jan 2027). |
