# SECOND LIFE — Material Rescue Agent

> **From unused materials to real economic opportunities.**

Platform berbasis **AI Rescue Agent** untuk membantu material tidak terpakai menemukan pihak yang membutuhkan serta mengoordinasikan pemanfaatannya kembali secara transparan dengan persetujuan manusia (*Human-in-the-Loop*).

Proyek ini disiapkan untuk **Preliminary Tech League 2026 — Cabang Software Development** (*Tema: Agentic Era: Human-AI Collaboration in the Digital Economy*).

- **Fokus MVP Saat Ini**: Sirkulasi sisa kain pada ekosistem UMKM tenun dan kerajinan di **Kota Samarinda, Kalimantan Timur** (pemilik kain, UMKM penerima, mitra jasa pendukung seperti penjahit/pengrajin pengolah/pengangkutan, dan admin).
- **Visi Skalabilitas**: Arsitektur wilayah administratif sudah mendukung 5 provinsi di Pulau Kalimantan (Kalbar, Kalteng, Kalsel, Kaltim, Kaltara) tanpa mengklaim seluruh wilayah sudah aktif digunakan.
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
  - Seluruh aksi tulis, dashboard pribadi, AI Agent, dan panel Admin tetap terlindungi autentikasi Firebase dan otorisasi server-side.
- **Manajemen Material & Draft**
  - Tambah, ubah, hapus, dan simpan *draft* stok material (`ITEMS`, `FOOD`, `SERVICE`). *Draft* tidak pernah bocor ke katalog maupun statistik publik.
- **Kebutuhan UMKM & Reverse Need Matching**
  - CRUD kebutuhan UMKM (tambah, **edit**, hapus oleh pemilik), pencocokan 7 kriteria kompatibilitas, serta usulan penggabungan stok kecil lintas pemilik.
- **Smart Material Recognition (Konfirmasi Pengguna)**
  - Klasifikasi awal material berbasis aturan/DeepSeek dengan peringatan eksplisit agar pengguna selalu meninjau dan mengonfirmasi hasil sebelum disimpan.
- **AI Rescue Agent (DeepSeek + HITL)**
  - Perencanaan multi-langkah transparan, **26 tool** terdaftar pada `src/server/agent/tools.ts`, antrean request tunggal (*concurrency-safe queue*) untuk mencegah limit `429` pada tier gratis API LLM, serta **fallback lokal jujur** (`rule-based-local`) bila kunci API tidak aktif.
  - Semua tindakan tulis dari agen wajib melalui persetujuan eksplisit pengguna (`approval_requests`).
- **Pelacakan Siklus Hidup Terpisah**
  - Status dipisahkan tegas: *Material Terdaftar → Matching Berhasil → Penyaluran Selesai → Penerimaan Dikonfirmasi → Pemanfaatan Dikonfirmasi*. Pengiriman tidak otomatis dihitung sebagai pemanfaatan ulang.
- **Peta Ekosistem & Direktori Mitra Jasa**
  - Default fokus Samarinda dengan opsi perluasan Pulau Kalimantan menggunakan Google Maps Platform (`@vis.gl/react-google-maps`) dan pengajuan mitra jasa berstatus `pending_verification` sampai diverifikasi admin.
- **Dashboard Admin & Privasi**
  - Audit log tool call agen, pemantauan persetujuan HITL, verifikasi mitra jasa, peninjauan pengajuan penghapusan akun, serta pemisahan data simulasi (`is_demo = true`) dari data nyata.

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
| **Data Wilayah** | Referensi administratif 5 provinsi Kalimantan (5 provinsi, 56 kab/kota, 626 kecamatan, 7.252 desa/kelurahan) berdasarkan Kepmendagri No 300.2.2-2138 Tahun 2025 |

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
| `DEEPSEEK_MODEL` | Nama model DeepSeek | Tidak | `deepseek-chat` |
| `DEEPSEEK_BASE_URL` | Base URL DeepSeek API | Tidak | `https://api.deepseek.com` |
| `LLM_API_KEY` | Kunci alternatif endpoint OpenAI-kompatibel | Tidak | `your_llm_api_key` |
| `LLM_BASE_URL` | Base URL alternatif endpoint OpenAI-kompatibel | Tidak | `https://api.example.com/v1` |
| `LLM_MODEL` | Nama model alternatif endpoint OpenAI-kompatibel | Tidak | `deepseek-chat` |
| `ADMIN_EMAILS` | Daftar email admin (dipisah koma) untuk akses Admin Dashboard | Tidak | `admin@example.org` |
| `APP_URL` | URL publik deployment aplikasi | Tidak | `https://secondlife.example.app` |
| `PORT` | Port HTTP server Express (default `3000`) | Tidak | `3000` |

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

### 4. Sinkronisasi Skema Database & Seed Wilayah Kalimantan
Pastikan PostgreSQL berjalan, lalu sinkronkan skema Drizzle dan isi data administratif Kalimantan:
```bash
npx drizzle-kit push --config=src/db/drizzle.config.ts
npx tsx src/db/seedKalimantan.ts
```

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

## 8. Demo Credentials & Pengujian oleh Dewan Juri

Untuk menjaga keamanan repository publik, **tidak ada password, kredensial akun admin, atau API key yang disimpan di dalam kode maupun dokumentasi ini**.

Dewan juri dapat menguji aplikasi melalui dua cara:
1. **Akses Publik Tanpa Login**: Langsung buka **Home**, **Explore Opportunities**, dan **FAQ**.
2. **Daftar Akun Mandiri**: Klik **Masuk → Daftar** menggunakan email pribadi atau Google Sign-In untuk mencoba seluruh fitur CRUD, pencocokan, dan AI Rescue Agent secara langsung.
3. **Isolasi Data Simulasi**: Database memisahkan secara ketat data berlabel simulasi (`is_demo = true`) dan data nyata (`is_demo = false`). Statistik dan katalog publik **hanya** menghitung data nyata sehingga angka `0` ditampilkan apa adanya bila belum ada listing aktif.

> Jika panitia membutuhkan akun khusus juri yang sudah terisi data sampel berlabel `SIMULASI`, pemilik deployment dapat membuatnya langsung secara privat melalui dashboard Firebase Authentication tanpa mempublikasikan kredensialnya ke repository.

---

## 9. License & Acknowledgments

- **Lisensi**: Dirilis di bawah [MIT License](./LICENSE).
- **Layanan & Pustaka Pihak Ketiga**:
  - React, Vite, TypeScript, Tailwind CSS, Lucide Icons
  - Express, Zod, Drizzle ORM, `pg`, Google Cloud SQL (PostgreSQL)
  - Firebase Authentication & Firebase Admin SDK
  - Google Maps Platform (`@vis.gl/react-google-maps`)
  - DeepSeek API (adapter LLM sisi server dengan antrean koncurrency-safe)
- **Sumber Data Wilayah**: Struktur administratif Provinsi, Kabupaten/Kota, Kecamatan, dan Desa/Kelurahan di 5 provinsi Pulau Kalimantan mengacu pada **Kepmendagri No 300.2.2-2138 Tahun 2025**.
- **Catatan Orisinalitas**: Desain antarmuka, arsitektur aplikasi, logika pencocokan 7 kriteria, orchestrator AI Rescue Agent dengan HITL, serta alur pelacakan siklus hidup dikembangkan untuk proyek **SECOND LIFE — Material Rescue Agent** pada **Tech League 2026**.

---

## Dokumentasi Tambahan

- Panduan Deployment & Repository Publik: [`docs/DEPLOYMENT.md`](./docs/DEPLOYMENT.md)
- Checklist Pengumpulan Preliminary Tech League 2026: [`SUBMISSION_CHECKLIST.md`](./SUBMISSION_CHECKLIST.md)
- Dokumentasi Arsitektur Teknis: [`docs/TECH_LEAGUE_2026.md`](./docs/TECH_LEAGUE_2026.md)
