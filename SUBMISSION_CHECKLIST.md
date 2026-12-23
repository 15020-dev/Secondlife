# Submission Checklist — Preliminary Tech League 2026

**Proyek**: SECOND LIFE — Material Rescue Agent  
**Tagline**: *From unused materials to real economic opportunities.*  
**Target Periode Aktif**: Minimal sampai **19 Januari 2027 pukul 23.59 WIB**

| Requirement | Status | Evidence / Link | Notes |
|---|---|---|---|
| Public code repository (GitHub/GitLab) | PENDING | Belum dibuat di akun eksternal user | Siapkan & push kode ke repo public melalui panel GitHub AI Studio atau CLI (lihat `docs/DEPLOYMENT.md`). |
| Repo accessible without login | PENDING | Menunggu URL repo publik | Verifikasi menggunakan jendela Incognito setelah repository diset ke **Public**. |
| `README.md` lengkap (9 bagian wajib) | VERIFIED | `/README.md` | Mencakup header, key features, tech stack, prerequisites, env vars table, getting started, usage example, demo strategy jujur, license & acknowledgments. |
| License file (`MIT`) | VERIFIED | `/LICENSE` | MIT License 2026 + dirujuk di `README.md`. |
| `.env.example` tanpa secret | VERIFIED | `/.env.example` | Hanya berisi placeholder aman (`SQL_*`, `DEEPSEEK_*`, `LLM_*`, `ADMIN_EMAILS`, `APP_URL`). |
| Tidak ada API key / password hardcoded | VERIFIED | Audit grep `server.ts` & `src/` | Zero key `sk-`, `AIza`, `ghp_`, atau password statis di kode sumber. |
| `.gitignore` mengecualikan secret & build | VERIFIED | `/.gitignore` | Mengabaikan `node_modules/`, `build/`, `dist/`, `.env*` (kecuali `!.env.example`), `*.local`, `*.log`, `.gmp_cache/`. |
| Akses publik Home, Explore & FAQ tanpa login | VERIFIED | `/src/App.tsx`, `/src/components/ExploreEcosystemView.tsx` | Tamu langsung masuk ke Home/Explore/FAQ; aksi tulis & route privat tetap meminta autentikasi. |
| CRUD Kebutuhan UMKM (termasuk Edit) | VERIFIED | `server.ts` (`PATCH /api/requests/:id`), `RequestsMatchingView.tsx` | Pemilik kebutuhan dapat membuat, mengedit, dan menghapus kebutuhannya sendiri dengan verifikasi kepemilikan server-side. |
| AI Rescue Agent (DeepSeek + Queue + Fallback) | VERIFIED | `GET /api/health` & `/src/server/agent/adapter.ts` | Berjalan dengan DeepSeek + antrean concurrency-safe (mencegah `429`) dan fallback lokal jujur jika key tidak aktif. |
| Production build & TypeScript check | VERIFIED | `compile_applet` (`vite build`) & `lint_applet` (`tsc --noEmit`) | Lulus tanpa error setelah seluruh perubahan akhir (build sukses, 0 error TypeScript). |
| Dependensi usang dibersihkan | VERIFIED | `/package.json` | Paket `@google/genai` yang tidak terpakai telah dihapus. |
| Live deployment URL eksternal permanen | PENDING | URL preview dev/shared AI Studio saja | Deploy ke Cloud Run / Render / Railway sesuai `docs/DEPLOYMENT.md` untuk URL juri permanen. |
| Firebase Authorized Domains untuk URL produksi | PENDING | Menunggu domain produksi final | Tambahkan domain produksi ke Firebase Console → Authentication → Authorized Domains. |
| Komitmen aktif minimal s.d. 19 Jan 2027 23.59 WIB | PENDING | Tanggung jawab pemilik akun hosting | Pastikan hosting, PostgreSQL, dan kuota API tetap aktif melewati Tahap Final (17 Jan 2027). |
