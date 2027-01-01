# SECOND LIFE — Material Rescue Agent

> **From unused materials to real economic opportunities.**

Platform berbasis **AI Rescue Agent** untuk membantu material tidak terpakai menemukan pihak yang membutuhkan serta mengoordinasikan pemanfaatannya kembali secara transparan dengan persetujuan manusia (*Human-in-the-Loop*).

Proyek ini disiapkan untuk **Preliminary Tech League 2026 — Cabang Software Development** (*Tema: Agentic Era: Human-AI Collaboration in the Digital Economy*).

- **Live App**: [https://secondlife.web.id](https://secondlife.web.id)
- **Fokus MVP Saat Ini**: Sirkulasi sisa kain pada ekosistem UMKM tenun dan kerajinan di **Kota Samarinda, Kalimantan Timur** (pemilik kain, UMKM penerima, dan pengusul mitra jasa pendukung seperti penjahit/pengrajin pengolah/pengangkutan).
- **Visi Skalabilitas**: Basis data referensi wilayah sudah memuat **38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, dan 83.762 desa/kelurahan** di seluruh Indonesia (siap diperluas), tanpa mengklaim seluruh wilayah sudah aktif digunakan.
- **Lisensi**: MIT License (lihat file [`LICENSE`](./LICENSE)).

---

## 1. Problem Statement & Solusi

### Masalah
Sisa kain dari usaha tenun dan kerajinan di Samarinda sering tercecer atau berakhir sebagai limbah meskipun masih layak olah. Di sisi lain, UMKM kerajinan, suvenir, dan fashion membutuhkan stok kain spesifik dalam jumlah tertentu, namun kesulitan menemukan pemasok lokal yang cocok, menggabungkan potongan kecil dari beberapa pemilik, serta memverifikasi status pemanfaatannya.

### Solusi
**SECOND LIFE** menghubungkan tiga sisi ekosistem dalam satu alur terkoordinasi:
1. **Pemasok material** mencatat stok sisa kain (termasuk *draft* pribadi) dan dapat menggunakan pengenalan material berbantuan AI dengan konfirmasi pengguna.
2. **UMKM penerima** mendaftarkan kebutuhan spesifik (jenis, jumlah, warna/motif, kondisi, mutu, lokasi) dan mencari stok yang kompatibel.
3. **AI Rescue Agent** menganalisis kebutuhan, memeriksa kompatibilitas 7 kriteria, menggabungkan stok kecil lintas pemilik bila diperlukan, lalu menahan setiap aksi penulisan pada gerbang persetujuan **Human-in-the-Loop (HITL)** sebelum penyaluran, penerimaan, dan pemanfaatan dikonfirmasi secara terpisah.

---

## 2. Key Features

- **Akses Publik Home, Explore & FAQ (Tanpa Login)**
  - Pengunjung maupun dewan juri dapat langsung menjelajahi **Home**, **Explore Opportunities** (tab *Material Tersedia*, *Kebutuhan UMKM*, *Mitra Jasa*, peta ekosistem, serta statistik nyata terpisah per tahap siklus hidup), dan **FAQ** tanpa wajib login.
  - Seluruh aksi tulis, dashboard pribadi, dan AI Rescue Agent tetap terlindungi autentikasi Firebase dan otorisasi server-side.
- **Manajemen Material & Draft**
  - Tambah, ubah, hapus, dan simpan *draft* stok material (`ITEMS`, `FOOD`, `SERVICE`). *Draft* tidak pernah bocor ke katalog maupun statistik publik.
- **Kebutuhan UMKM & Reverse Need Matching**
  - CRUD kebutuhan UMKM (tambah, **edit**, hapus oleh pemilik), pencocokan 7 kriteria kompatibilitas, serta usulan penggabungan stok kecil lintas pemilik.
- **Smart Material Recognition (Konfirmasi Pengguna)**
  - Klasifikasi awal material berbasis aturan/DeepSeek dengan peringatan eksplisit agar pengguna selalu meninjau dan mengonfirmasi hasil sebelum disimpan.
- **AI Rescue Agent (DeepSeek + HITL)**
  - Perencanaan multi-langkah transparan dengan loop *tool calling* (`runRescueAgentLoop` di `src/server/agentTools.ts` dengan **11 deklarasi tool LLM**) serta **26 tool** terdaftar di `src/server/agent/tools.ts`, antrean request tunggal (*concurrency-safe queue*) untuk mencegah limit `429`, serta **fallback lokal jujur** (`rule-based-local`) bila kunci API tidak aktif.
  - Semua tindakan tulis dari agen wajib melalui persetujuan eksplisit pengguna (`approval_requests`).
- **Pelacakan Siklus Hidup Terpisah**
  - Status dipisahkan tegas: *Material Terdaftar → Matching Berhasil → Penyaluran Selesai → Penerimaan Dikonfirmasi → Pemanfaatan Dikonfirmasi*. Pengiriman tidak otomatis dihitung sebagai pemanfaatan ulang.
- **Peta Ekosistem & Direktori Mitra Jasa**
  - Fokus operasional MVP di Samarinda dengan referensi wilayah administratif seluruh Indonesia (38 provinsi) menggunakan Google Maps Platform (`@vis.gl/react-google-maps`) dan pengajuan mitra jasa berstatus `pending_verification` sampai ditinjau tim pengelola SECOND LIFE.
- **Privasi & Pemisahan Data**
  - Pemisahan ketat data simulasi (`is_demo = true`) dari data nyata, penyimpanan catatan pengajuan hapus akun serta laporan pengguna, dan tidak ada data pribadi yang diekspos di endpoint publik.

---

## 3. Tech Stack

| Lapisan | Teknologi |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS 4, Lucide Icons |
| **Backend** | Express 4, TypeScript (`tsx server.ts`), Zod |
| **Database** | Cloud SQL PostgreSQL, `pg`, Drizzle ORM (`drizzle-kit`) |
| **Autentikasi** | Firebase Authentication (Email/Password & Google Sign-In) + Firebase Admin SDK (verifikasi ID token server-side) |
| **Peta** | Google Maps Platform (`@vis.gl/react-google-maps`) |
| **AI Rescue Agent** | Adapter **DeepSeek API** / OpenAI-compatible LLM dengan antrean koncurrency-safe + fallback lokal deterministik (`rule-based-local`) |
| **Data Wilayah** | Referensi administratif seluruh Indonesia (**38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, 83.762 desa/kelurahan**) untuk mendukung fokus MVP Kota Samarinda agar siap diperluas |

---

## 4. System Prerequisites

- **Node.js** `>= 20.x` (disarankan LTS)
- **npm** `>= 10.x` atau **Bun**
- **PostgreSQL** (`>= 15`) atau **Google Cloud SQL (PostgreSQL)**
- Proyek **Firebase** dengan Authentication aktif (Email/Password dan/atau Google)
- Opsional:
  - Kunci API **DeepSeek** (atau endpoint OpenAI-kompatibel) untuk mengaktifkan mode LLM penuh pada AI Rescue Agent
  - Kunci API **Google Maps JavaScript API** untuk peta interaktif (aplikasi tetap menampilkan empty state dan fallback rapi jika belum dikonfigurasi)

---

## 5. Environment Variables

Salin `.env.example` menjadi `.env` pada mesin lokal atau atur melalui panel secret platform hosting Anda. **Jangan pernah meng-commit `.env` atau menaruh API key di kode frontend.**

| Variable | Description | Required | Example |
|---|---|---|---|
| `SQL_HOST` | Host atau direktori Unix socket PostgreSQL / Cloud SQL | Ya | `localhost` atau `/cloudsql/project:region:instance` |
| `SQL_USER` | Username aplikasi PostgreSQL | Ya | `app_user` |
| `SQL_PASSWORD` | Password user aplikasi PostgreSQL | Ya | `your_secure_password` |
| `SQL_DB_NAME` | Nama database PostgreSQL | Ya | `secondlife_db` |
| `SQL_ADMIN_USER` | Username admin DB untuk migrasi/seed skema (opsional) | Tidak | `postgres` |
| `SQL_ADMIN_PASSWORD` | Password admin DB untuk migrasi/seed skema (opsional) | Tidak | `your_admin_password` |
| `DEEPSEEK_API_KEY` | Kunci API DeepSeek di sisi server (jika kosong, agen memakai `rule-based-local`) | Tidak | `your_deepseek_api_key` |
| `DEEPSEEK_MODEL` | Nama model DeepSeek (sesuai `/v1/models`) | Tidak | `DeepSeek V4.1 Flash` (Enrai) / `deepseek-flash` |
| `DEEPSEEK_BASE_URL` | Base URL Enrai / DeepSeek API | Tidak | `https://enrai.web.id/v1` atau `https://api.deepseek.com` |
| `LLM_API_KEY` | Kunci alternatif endpoint OpenAI-kompatibel | Tidak | `your_llm_api_key` |
| `LLM_BASE_URL` | Base URL alternatif endpoint OpenAI-kompatibel | Tidak | `https://api.example.com/v1` |
| `LLM_MODEL` | Nama model alternatif endpoint OpenAI-kompatibel | Tidak | `DeepSeek V4.1 Flash` |
| `APP_URL` | URL publik deployment aplikasi | Tidak | `https://secondlife.example.app` |
| `PORT` | Port HTTP server Express (default `3000`) | Tidak | `3000` |
| `SQL_SSL` | Aktifkan SSL koneksi PostgreSQL/drizzle-kit (`true`/`false`, opsional) | Tidak | `false` |
| `SQL_SSL_REJECT_UNAUTHORIZED` | Verifikasi sertifikat SSL PostgreSQL (`true`/`false`, opsional) | Tidak | `true` |
| `CORS_ALLOWED_ORIGINS` | Daftar origin CORS yang diizinkan (dipisah koma, opsional) | Tidak | `https://secondlife.example.app` |
| `VITE_API_BASE_URL` | Base URL API frontend bila frontend dan backend terpisah (opsional) | Tidak | `https://api.example.app` |
| `VITE_GOOGLE_MAPS_API_KEY` | Kunci Google Maps JavaScript API sisi client (opsional) | Tidak | `your_maps_js_api_key` |
| `FIREBASE_WEB_API_KEY` | Kunci web Firebase untuk operasi auth server-side (opsional) | Tidak | `your_firebase_web_api_key` |
| `DEMO_OWNER_EMAIL` | Email akun demo Pemilik Kain 1 (hanya untuk `npm run seed:judge`) | Tidak | `seclifedemojuri@gmail.com` |
| `DEMO_OWNER_PASSWORD` | Password akun demo Pemilik Kain 1 (khusus simulasi juri) | Tidak | `DemoBahan2027` |
| `DEMO_OWNER2_EMAIL` | Email akun demo Pemilik Kain 2 (hanya untuk `npm run seed:judge`) | Tidak | `seclifedemojuri2@gmail.com` |
| `DEMO_OWNER2_PASSWORD` | Password akun demo Pemilik Kain 2 (khusus simulasi juri) | Tidak | `DemoBahan2027` |
| `DEMO_UMKM_EMAIL` | Email akun demo UMKM Penerima (hanya untuk `npm run seed:judge`) | Tidak | `seclifedemoumkm@gmail.com` |
| `DEMO_UMKM_PASSWORD` | Password akun demo UMKM Penerima (khusus simulasi juri) | Tidak | `DemoBahan2027` |

> **Catatan Firebase & Google Maps**: Konfigurasi client Firebase saat ini berada pada `firebase-applet-config.json`. Jika Anda memindahkan proyek ke Firebase Console Anda sendiri, perbarui konfigurasi tersebut dan tambahkan domain deployment ke daftar *Authorized Domains*.

---

## 6. Getting Started

### 1. Clone Repository
```bash
git clone <URL_REPOSITORY_PUBLIC_ANDA>
cd second-life-material-rescue-agent
```

### 2. Install Dependencies
```bash
npm install
```

### 3. Setup Environment Variables
```bash
cp .env.example .env
# Edit .env dan isi SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME, dll.
```

### 4. Sinkronisasi Skema Database & Seed Wilayah Indonesia
Pastikan PostgreSQL berjalan, lalu sinkronkan skema Drizzle dan isi data referensi administratif Indonesia (38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, 83.762 desa/kelurahan). Alias `src/db/seedKalimantan.ts` juga tersedia dan otomatis memanggil `seedIndonesia.ts`:
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
npx tsx src/db/seedIndonesia.ts
```

### 4b. Seed Data Demo Juri (Opsional & Idempoten)
Untuk mengisi 3 akun sintetis berlabel **`SIMULASI`** di Kota Samarinda (`is_demo = false`, email terverifikasi, aman dijalankan berulang tanpa duplikasi) yang menghasilkan kecocokan **gabungan stok lintas pemilik** (Pemilik 1: `7 meter` + Pemilik 2: `6 meter` = `13 meter` untuk memenuhi kebutuhan UMKM `12 meter` Kain Katun Biru):
1. Atur 6 variabel environment (`DEMO_OWNER_EMAIL`, `DEMO_OWNER_PASSWORD`, `DEMO_OWNER2_EMAIL`, `DEMO_OWNER2_PASSWORD`, `DEMO_UMKM_EMAIL`, `DEMO_UMKM_PASSWORD`) di `.env` atau shell lokal. **Jangan commit email/password asli ke Git.**
2. Pastikan kredensial Firebase Admin SDK (`GOOGLE_APPLICATION_CREDENTIALS`) tersedia agar script otomatis membuat/memperbarui akun Firebase Authentication dengan status `emailVerified: true`.
3. Jalankan:
```bash
npm run seed:judge
```
> **Jika Firebase Admin SDK belum dikonfigurasi di lokal**: Buat akun secara manual di **Firebase Console → Authentication → Users**, verifikasi email (atau tandai terverifikasi melalui Firebase Admin SDK), salin UID masing-masing ke `DEMO_OWNER_UID`, `DEMO_OWNER2_UID`, `DEMO_UMKM_UID`, lalu jalankan:
> ```bash
> DEMO_SEED_DB_ONLY=1 npm run seed:judge
> ```

### 5. Jalankan Mode Pengembangan
```bash
npm run dev
```
Aplikasi berjalan pada `http://localhost:3000`.

### 6. Validasi, Build Produksi & Menjalankan Server
```bash
npm run lint
npm run build
npm start
```

---

## 7. Usage Example (Alur Sisa Kain UMKM Samarinda)

1. **Eksplorasi Publik**: Buka halaman **Home** dan **Explore Opportunities** tanpa login untuk melihat katalog nyata, kebutuhan UMKM, peta fokus Samarinda, serta pemisahan statistik siklus hidup.
2. **Daftar / Masuk Mandiri**: Klik **Masuk** menggunakan email/password atau Google Sign-In untuk membuka workspace penuh.
3. **Pendaftaran Stok Pemilik Kain**: Masuk ke menu **Barang Saya**, tambahkan stok sisa kain tenun Samarinda (jenis, panjang/berat, warna/motif, kondisi, mutu, lokasi, atau simpan sebagai *draft*).
4. **Pendaftaran Kebutuhan UMKM**: Masuk ke menu **Kebutuhan & Pencocokan**, klik **Buat Kebutuhan** (mis. `5 meter kain perca tenun warna bumi di Samarinda`). Pemilik dapat mengedit kebutuhan kapan saja via tombol **Edit** (`PATCH /api/requests/:id`).
5. **Pencocokan & Penggabungan Stok**: Jalankan **Hitung Cocok** atau kirim ke **AI Rescue Agent** untuk memeriksa kompatibilitas 7 kriteria dan menyusun usulan gabungan stok kecil dari beberapa pemilik.
6. **Persetujuan Manusia (HITL)**: Setiap proposal yang disusun agen maupun manual menunggu persetujuan eksplisit dari pemilik stok dan penerima di menu **Persetujuan & Tracking**.
7. **Penyaluran, Penerimaan & Pemanfaatan Terpisah**: Catat status pengiriman, konfirmasi penerimaan barang oleh UMKM, lalu lakukan **Konfirmasi Pemanfaatan** secara terpisah agar statistik dampak mencerminkan pemanfaatan nyata.

---

## 8. Akun Demo & Pengujian oleh Dewan Juri

Untuk menjaga keamanan repository publik, **API key, secret server, kredensial database, maupun data pengguna pribadi tidak ditulis di kode atau README ini**. Untuk memudahkan pengujian dewan juri, 3 akun demo khusus simulasi lomba dicantumkan di bawah ini.

Dewan juri dapat menguji aplikasi melalui salah satu cara berikut:
1. **Akses Publik Tanpa Login**: Langsung buka [https://secondlife.web.id](https://secondlife.web.id) — halaman **Home** (`/`), **Explore** (`/explore`, `/textile`, `/organic`, `/service`), dan **FAQ** (`/faq`). Endpoint publik di kode terbaru tidak mengirim email, nomor telepon, alamat privat, maupun *draft*.
2. **Daftar Akun Mandiri**: Klik **Masuk → Daftar** menggunakan email pribadi atau Google Sign-In untuk mencoba seluruh fitur terautentikasi (dashboard pribadi, tambah/ubah/hapus material & kebutuhan, serta **AI Rescue Agent**).
3. **Akun Demo Khusus Juri (Berlabel `SIMULASI`)**: Peran dan kredensial akun simulasi yang disiapkan oleh `npm run seed:judge`:

| Peran | Organisasi (Data `SIMULASI`) | Stok / Kebutuhan Awal | Kredensial |
|---|---|---|---|
| **Pemilik Kain 1** | Konveksi Berkah Samarinda `[SIMULASI]` | `7 meter` Katun Biru (Lot A) + `4 meter` Denim Biru Tua | Email: `seclifedemojuri@gmail.com`<br>Password: `DemoBahan2027` |
| **Pemilik Kain 2** | Studio Jahit Nusantara `[SIMULASI]` | `6 meter` Katun Biru (Lot B) + `8 kg` Perca Poliester Merah | Email: `seclifedemojuri2@gmail.com`<br>Password: `DemoBahan2027` |
| **UMKM Penerima** | UMKM Jahit Kreatif Samarinda `[SIMULASI]` | Kebutuhan `12 meter` Katun Biru Baik di Samarinda (terpenuhi gabungan `7 m + 6 m = 13 m`) | Email: `seclifedemoumkm@gmail.com`<br>Password: `DemoBahan2027` |

Cara mencoba (akun simulasi). Pemilik 1 punya kain katun biru 7 meter, Pemilik 2 punya 6 meter, UMKM butuh 12 meter, di Samarinda. Masuk sebagai UMKM, buka chat, tulis: Butuh 12 meter kain katun biru di Samarinda. Periksa rencana, lalu tekan Setuju atau Tolak.

> **Verifikasi Email di Firebase Authentication**: `npm run seed:judge` otomatis mengatur `emailVerified: true` melalui Firebase Admin SDK (`GOOGLE_APPLICATION_CREDENTIALS`). Untuk akun yang dibuat manual via Firebase Console, klik tautan verifikasi yang dikirim ke inbox email atau perbarui flag `emailVerified` melalui Firebase Admin SDK agar pengguna tidak tertahan di halaman `/verify-email`.
>
> **Isolasi Data Simulasi**: Data yang dibuat `npm run seed:judge` memakai `is_demo = false` agar tampil di katalog/Explore/matching untuk pengujian juri, dan seluruh namanya diberi label eksplisit `[SIMULASI]`. Data simulasi terpisah (`is_demo = true`) tetap dikecualikan dari katalog dan statistik publik.

---

## 9. License & Acknowledgments

- **Lisensi**: Dirilis di bawah [MIT License](./LICENSE).
- **Layanan & Pustaka Pihak Ketiga**:
  - React, Vite, TypeScript, Tailwind CSS, Lucide Icons
  - Express, Zod, Drizzle ORM, `pg`, Google Cloud SQL (PostgreSQL)
  - Firebase Authentication & Firebase Admin SDK
  - Google Maps Platform (`@vis.gl/react-google-maps`)
  - DeepSeek API (adapter LLM sisi server dengan antrean koncurrency-safe)
- **Sumber Data Wilayah**: Basis data referensi administratif saat ini memuat **38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, dan 83.762 desa/kelurahan** di Indonesia (`src/db/seedIndonesia.ts`) untuk mendukung fokus MVP di Kota Samarinda agar siap diperluas.
- **Catatan Orisinalitas & Alat AI**: Desain antarmuka, arsitektur aplikasi, logika pencocokan, orchestrator AI Rescue Agent dengan HITL, serta alur pelacakan siklus hidup dikembangkan untuk proyek **SECOND LIFE — Material Rescue Agent** pada **Tech League 2026**. Penyusunan dan peninjauan kode turut dibantu oleh alat bantu pengembangan berbasis AI (Google AI Studio (Gemini) untuk pengembangan, Claude untuk review dan penyusunan prompt, serta DeepSeek lewat Enrai sebagai model di aplikasi).

---

## Dokumentasi Tambahan

- Panduan Deployment & Repository Publik: [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- Checklist Pengumpulan Preliminary Tech League 2026: [`SUBMISSION_CHECKLIST.md`](./SUBMISSION_CHECKLIST.md)
- Dokumentasi Arsitektur Teknis: [`docs/TECH_LEAGUE_2026.md`](./docs/TECH_LEAGUE_2026.md)
