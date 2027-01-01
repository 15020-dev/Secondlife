# Panduan Deployment & Publikasi Repository — SECOND LIFE

Panduan ini disusun agar **SECOND LIFE — Material Rescue Agent** dapat dipublikasikan sebagai repository **public** dan dideploy ke layanan produksi yang aktif minimal sampai **19 Januari 2027 pukul 23.59 WIB** (setelah Tahap Final 17 Januari 2027).

> **Catatan Kejujuran Status**: URL repository GitHub publik dan URL deployment eksternal permanen harus dibuat menggunakan akun milik pemilik proyek. Jangan menuliskan URL palsu pada formulir pengumpulan.

---

## 1. Mempublikasikan Kode ke GitHub (Public)

Sebelum melakukan *push*, pastikan `.env`, `node_modules/`, `dist/`, dan file credential pribadi **tidak ikut ter-commit** (`.gitignore` sudah mengabaikannya, dan `!.env.example` tetap disertakan).

### Opsi A — Melalui GitHub Panel di Google AI Studio
1. Buka panel integrasi **GitHub** di Google AI Studio.
2. Buat repository baru atau hubungkan repository yang sudah ada (mis. `second-life-material-rescue-agent`).
3. Atur visibilitas repository menjadi **Public**.
4. Sinkronkan kode proyek dan verifikasi di browser tanpa login bahwa file `README.md`, `LICENSE`, `SUBMISSION_CHECKLIST.md`, dan `.env.example` dapat dibuka.

### Opsi B — Melalui CLI Lokal (Setelah Ekspor Kode)
```bash
git init
git add .
git status   # Pastikan TIDAK ada .env, password, atau file key pribadi
git commit -m "feat: finalize SECOND LIFE for Preliminary Tech League 2026"
git branch -M main
git remote add origin https://github.com/<USERNAME>/<REPO_NAME>.git
git push -u origin main
```

---

## 2. Opsi Live Deployment Produksi

Aplikasi menggunakan **Express (`server.ts`) + React Vite SPA** dengan **PostgreSQL** (`pg` / Drizzle ORM), sehingga direkomendasikan memakai layanan hosting yang mendukung Node.js server penuh + database PostgreSQL persisten.

### Opsi 1 (Direkomendasikan): Google Cloud Run + Cloud SQL PostgreSQL
1. Aktifkan **Cloud Run** dan **Cloud SQL (PostgreSQL)** pada proyek GCP Anda.
2. Buat instance PostgreSQL dan database aplikasi (mis. `secondlife_db`).
3. Jalankan build & deploy dari root proyek:
   - **Build Command**: `npm run build`
   - **Start Command**: `npm start`
   - **Port**: `3000` (atau gunakan `process.env.PORT` — sudah didukung di `server.ts`)
4. Hubungkan instance Cloud SQL pada tab **Connections / Variables & Secrets**.
5. Pasang Environment Variables berikut di **Secret Manager / Cloud Run Env Vars**:
   - `SQL_HOST` (`/cloudsql/<PROJECT>:<REGION>:<INSTANCE>`)
   - `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`
   - `DEEPSEEK_API_KEY`, `DEEPSEEK_MODEL`, `DEEPSEEK_BASE_URL` (opsional, untuk mode LLM penuh)
   - `ADMIN_EMAILS` (daftar email admin dipisah koma)
   - `APP_URL` (URL publik Cloud Run)
6. Jalankan sinkronisasi skema & seed referensi wilayah Indonesia (38 provinsi, 514 kab/kota, 7.285 kecamatan, 83.762 desa/kelurahan; `seedKalimantan.ts` merupakan alias ke script yang sama):
   ```bash
   npx drizzle-kit push --config=src/db/drizzle.config.ts
   npx tsx src/db/seedIndonesia.ts
   ```
7. Atur **min-instances = 0** (hemat biaya/scale-to-zero) atau `1` saat hari penjurian agar tidak ada *cold start*.

### Opsi 2: Render (Web Service + Render PostgreSQL)
1. Buat **PostgreSQL** baru di Render dan catat host, database, user, password.
2. Buat **Web Service** baru yang terhubung ke repository GitHub publik Anda.
   - **Runtime**: Node 20+
   - **Build Command**: `npm install && npm run build`
   - **Start Command**: `npm start`
3. Isi Environment Variables (`SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME`, `DEEPSEEK_API_KEY`, `ADMIN_EMAILS`, `APP_URL`).
4. Pastikan memakai paket aktif atau memantau masa berlaku database gratis agar tidak terhapus sebelum **19 Januari 2027**.

### Opsi 3: Railway (App Service + PostgreSQL Plugin)
1. Buat proyek baru di Railway dari repository GitHub publik.
2. Tambahkan layanan **PostgreSQL**.
3. Hubungkan variable `SQL_HOST`, `SQL_USER`, `SQL_PASSWORD`, `SQL_DB_NAME` dari kredensial PostgreSQL Railway.
4. Set Start Command `npm start`, Build Command `npm run build`, dan tambahkan domain publik HTTPS.

---

## 3. Konfigurasi Pasca-Deployment (Wajib!)

1. **Firebase Authorized Domains**:
   - Buka **Firebase Console → Authentication → Settings → Authorized domains**.
   - Tambahkan domain produksi Anda (tanpa `https://`, mis. `second-life-xxxxx.a.run.app`).
2. **Aktifkan Metode Sign-In**:
   - Pastikan **Email/Password** dan **Google** aktif pada **Firebase Console → Authentication → Sign-in method**.
3. **Verifikasi Google Maps API Key (Jika Digunakan)**:
   - Tambahkan *HTTP referrer restriction* untuk domain produksi Anda pada Google Cloud Console.
4. **Verifikasi Uptime & Kesehatan**:
   - Cek `GET https://<DOMAIN_PRODUKSI>/api/health` mengembalikan `{"status":"ok", ...}`.
   - Cek halaman **Home** & **Explore** dapat dibuka dari jendela *Incognito* tanpa login.
   - Pastikan layanan hosting, database, dan kuota API tetap aktif minimal sampai **19 Januari 2027 pukul 23.59 WIB**.

---

## 4. Pemeriksaan Keamanan Sebelum Pengumpulan

- Tidak ada `.env`, `sk-...`, `AIza...`, `ghp_...`, atau password hardcoded di GitHub.
- Repository `Public` hanya berisi kode sumber, konfigurasi contoh `.env.example`, dan dokumentasi.
- Seluruh endpoint tulis & pribadi mengembalikan `401` jika diakses tanpa token Firebase yang sah.
- Header keamanan dasar (`X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`) aktif pada respons server.
