# Submission Checklist — Preliminary Tech League 2026

**Proyek**: SECOND LIFE — Material Rescue Agent  
**Tagline**: *From unused materials to real economic opportunities.*  
**Target Periode Aktif**: Minimal sampai **19 Januari 2027 pukul 23.59 WIB**

| Requirement | Status | Evidence / Link | Notes |
|---|---|---|---|
| Public code repository (GitHub/GitLab) | PENDING | Belum dibuat di akun eksternal user | Siapkan & push kode ke repo public melalui panel GitHub AI Studio atau CLI (lihat `docs/DEPLOYMENT.md`). |
| Repo accessible without login | PENDING | Menunggu URL repo publik | Verifikasi menggunakan jendela Incognito setelah repository diset ke **Public**. |
| `README.md` lengkap (9 bagian wajib) | VERIFIED | `/README.md` | Mencakup header, problem/solusi, key features, tech stack, prerequisites, env vars table, getting started, usage example, demo credentials (`[ISI]`), dan license & acknowledgments. |
| License file (`MIT`) | VERIFIED | `/LICENSE` | MIT License 2026 + dirujuk di `README.md`. |
| `.env.example` tanpa secret | VERIFIED | `/.env.example` | Berisi placeholder aman (`SQL_*`, `DEEPSEEK_*`, `LLM_*`, `ADMIN_EMAILS`, `APP_URL`, `CORS_ALLOWED_ORIGINS`, `VITE_*`, `FIREBASE_WEB_API_KEY`, `DEMO_*`). |
| Tidak ada API key / password hardcoded | VERIFIED | Audit grep `server.ts` & `src/` | Tidak ditemukan `AIza...`, `sk-...`, `ghp_...`, atau private key di kode sumber. |
| `.gitignore` mengecualikan secret & build | VERIFIED | `/.gitignore` | Mengabaikan `node_modules/`, `build/`, `dist/`, `.env*` (kecuali `!.env.example`), `*.local`, `*.log`, `.gmp_cache/`. |
| Akses publik Home, Explore & FAQ tanpa login | VERIFIED (API) | `src/lib/routing.ts`, `GET /api/public/*` | Seluruh endpoint publik mengembalikan `200` tanpa data pribadi/draft; endpoint privat mengembalikan `401`. Klik-alur browser langsung belum diuji. |
| CRUD Kebutuhan UMKM (termasuk Edit) | VERIFIED | `PATCH /api/requests/:id`, `RequestsMatchingView.tsx` | Pemilik kebutuhan dapat membuat, mengedit, dan menghapus kebutuhannya sendiri dengan verifikasi kepemilikan server-side. |
| AI Rescue Agent (Tool Calling + HITL + Fallback) | PARTIAL | `src/server/agentTools.ts` (11 deklarasi tool LLM) & `src/server/agent/tools.ts` (26 tool registry) | `runRescueAgentLoop` terhubung ke orchestrator. Mode `rule-based-local` sudah diuji end-to-end dengan gabungan stok 2 pemilik dan antrean `approval_requests`; mode LLM belum diuji karena API key belum tersedia. |
| Seed data demo juri (`npm run seed:judge`) | PENDING | `src/db/seedJudgeDemo.ts` | Script idempoten siap dijalankan setelah variabel `DEMO_*` dan kredensial Firebase Admin SDK (`GOOGLE_APPLICATION_CREDENTIALS`) diisi secara lokal. |
| Production build, TypeScript & smoke test | VERIFIED | `npm run lint`, `npm run build`, `npx tsx --test tests/smoke.test.ts` | Lulus setelah perubahan akhir (rincian hasil asli dicatat pada laporan verifikasi). |
| Kebersihan paket & file usang | VERIFIED | `/package.json`, `/bun.lock` | Nama paket diganti menjadi `second-life`; `@google/genai` tidak terpasang; folder `public/assets/aistudio/` tidak ada; file legacy tak terpakai dihapus. |
| Live deployment URL eksternal permanen | PENDING | URL preview dev/shared AI Studio saja | Deploy ke Cloud Run / Render / Railway sesuai `docs/DEPLOYMENT.md` untuk URL juri permanen. |
| Firebase Authorized Domains untuk URL produksi | PENDING | Menunggu domain produksi final | Tambahkan domain produksi ke Firebase Console → Authentication → Authorized Domains. |
| Komitmen aktif minimal s.d. 19 Jan 2027 23.59 WIB | PENDING | Tanggung jawab pemilik akun hosting | Pastikan hosting, PostgreSQL, dan kuota API tetap aktif melewati Tahap Final (17 Jan 2027). |
