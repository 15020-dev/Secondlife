# Submission Checklist — Preliminary Tech League 2026

**Proyek**: SECOND LIFE — Material Rescue Agent  
**Tagline**: *From unused materials to real economic opportunities.*  
**Target Periode Aktif**: Minimal sampai **19 Januari 2027 pukul 23.59 WIB**

| Requirement | Status | Evidence / Link | Notes |
|---|---|---|---|
| Public code repository (GitHub/GitLab) | VERIFIED | Dikonfirmasi publik oleh pemilik proyek | Tautan repository publik dilampirkan langsung pada formulir pengumpulan. |
| Repo accessible without login | PARTIAL | Dikonfirmasi publik oleh pemilik proyek | Akses URL GitHub via jendela Incognito belum diuji dari container karena tautan repo eksternal belum dicantumkan di file lokal. |
| `README.md` lengkap (9 bagian wajib) | VERIFIED | `/README.md` | Mencakup live URL `https://secondlife.web.id`, 9 bagian wajib, kredensial 3 akun simulasi juri, panduan uji coba bahasa natural di bawah tabel, serta referensi `deepseek-flash` (catatan: bagian alat AI di §9 masih bertanda `[ISI]` untuk diisi pemilik proyek). |
| License file (`MIT`) | VERIFIED | `/LICENSE` | MIT License 2026 + dirujuk di `README.md`. |
| `.env.example` tanpa secret | VERIFIED | `/.env.example` | Berisi placeholder aman (`SQL_*`, `DEEPSEEK_MODEL="deepseek-flash"`, `LLM_*`, `APP_URL`, `CORS_ALLOWED_ORIGINS`, `VITE_*`, `FIREBASE_WEB_API_KEY`, `DEMO_*`). `ADMIN_EMAILS` sudah dihapus. |
| Tidak ada API key / password hardcoded | VERIFIED | Audit grep `server.ts` & `src/` | Tidak ditemukan `AIza...`, `sk-...`, `ghp_...`, atau API key/password pengguna nyata di kode sumber (`README.md` hanya memuat 3 akun simulasi khusus juri sesuai permintaan pemilik). |
| `.gitignore` mengecualikan secret & build | VERIFIED | `/.gitignore` | Mengabaikan `node_modules/`, `build/`, `dist/`, `.env*` (kecuali `!.env.example`), `*.local`, `*.log`, `.gmp_cache/`. |
| Akses publik Home, Explore & FAQ tanpa login | PARTIAL | Lokal & `https://www.secondlife.web.id`: `GET /` (`200`), `GET /explore` (`200`), `GET /api/public/catalog` (`200`), `GET /api/public/needs` (`200`) | Kedua endpoint publik sudah merespons `200` tanpa data pribadi/draft baik lokal maupun produksi. Interaksi klik UI di browser belum diuji penuh. |
| CRUD Kebutuhan UMKM (termasuk Edit) | PARTIAL | `PATCH /api/requests/:id`, `RequestsMatchingView.tsx` | Kode kepemilikan server-side & UI sudah ada; uji end-to-end dengan akun login di browser belum dijalankan ulang pada sesi ini. |
| AI Rescue Agent (Tool Calling + HITL + Fallback) | PARTIAL | `src/server/agent/adapter.ts` (`deepseek-flash`), `src/server/agentTools.ts` (`material_ids` multi-owner), `src/server/ruleBasedAgent.ts` (`isDraft = false` + filter unit), `src/lib/api.ts` (`90_000` ms) | Model bawaan diperbarui ke `deepseek-flash` tanpa merusak override env; stok lintas pemilik dapat digabung & tetap menunggu `Setuju/Tolak`; batas 90s/75s terverifikasi di kode. Uji live `GET /models` & chat LLM berautentikasi dari shell gagal (`401` tanpa `DEEPSEEK_API_KEY` di shell). |
| Seed data demo juri (`npm run seed:judge`) | PARTIAL | `src/db/seedJudgeDemo.ts` | Akun `OwnerDemo1`, `OwnerDemo12`, dan `UmkmDemo` ada di DB development, namun stok `7 m + 6 m` katun biru belum tersedia di DB development maupun `/api/public/catalog` produksi saat pemeriksaan terakhir. |
| Production build, TypeScript & smoke test | VERIFIED | `npm run lint`, `npm run build`, `npx tsx --test tests/smoke.test.ts` | Lulus setelah pembaruan terakhir pada sesi ini (lihat ringkasan hasil akhir). |
| Kebersihan paket & file usang (Admin Dashboard dihapus) | VERIFIED | `/package.json`, `https://www.secondlife.web.id/api/admin/overview` (`404`) | Admin Dashboard, `/admin`, `/api/admin/*`, `PATCH /api/services/directory/:id/verify`, `requireAdmin`, `ADMIN_EMAILS`, dan teks sisa `Verifikasi Admin` sudah dihapus/dibersihkan. |
| Live deployment URL eksternal permanen | PARTIAL | `https://secondlife.web.id` → `308` → `https://www.secondlife.web.id` (`/` `200`, `/api/health` `200`, `/api/public/catalog` `200`) | Domain aktif dan publik katalog sudah `200` di Cloud Run, namun pembaruan kode lokal terakhir (`deepseek-flash` & sinkronisasi multi-owner LLM) masih perlu di-redeploy ke Cloud Run & Vercel. |
| Firebase Authorized Domains untuk URL produksi | PENDING | Menunggu konfirmasi dari Firebase Console | Tidak dapat diverifikasi dari container ini; pastikan `secondlife.web.id` dan `www.secondlife.web.id` terdaftar di Authorized Domains. |
| Komitmen aktif minimal s.d. 19 Jan 2027 23.59 WIB | PENDING | Tanggung jawab pemilik akun hosting | Pastikan hosting, PostgreSQL, dan kuota API tetap aktif melewati Tahap Final (17 Jan 2027). |
