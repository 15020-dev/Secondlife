# SECOND LIFE: Material Rescue Agent — Dokumentasi Teknis Tech League 2026

**Tagline**: *From unused materials to real economic opportunities.*  
**Cabang**: Software Development  
**Tema**: *Agentic Era: Human-AI Collaboration in the Digital Economy*  
**Fokus MVP**: Sirkulasi sisa kain UMKM tenun & kerajinan di **Kota Samarinda, Kalimantan Timur** (referensi wilayah database mencakup 38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, dan 83.762 desa/kelurahan di seluruh Indonesia — siap diperluas)

---

## 1. Masalah yang Diangkat

Sisa kain dari UMKM tenun dan kerajinan sering tidak termanfaatkan karena pemilik dan pengrajin penerima sulit saling menemukan secara cepat, memverifikasi spesifikasi material, serta menggabungkan potongan kecil dari beberapa pemilik. Selain itu, solusi berbasis AI sering mengorbankan transparansi dengan menyembunyikan langkah kerja atau menulis perubahan data tanpa persetujuan manusia.

## 2. Solusi: SECOND LIFE

SECOND LIFE memadukan katalog publik terbuka (**Home**, **Explore Opportunities**, dan **FAQ** tanpa login) dengan workspace terautentikasi untuk pemilik kain, UMKM penerima, mitra jasa pendukung, dan admin:

- **Antarmuka *scrapbook* responsif** untuk desktop, tablet, dan smartphone.
- **Pencatatan nyata berbasis Cloud SQL PostgreSQL** untuk material (termasuk *draft*), kebutuhan UMKM (CRUD lengkap), rencana matching, persetujuan, riwayat status, konfirmasi penerimaan & pemanfaatan terpisah, serta direktori mitra jasa.
- **AI Rescue Agent berbasis DeepSeek** (dengan fallback deterministik jujur `rule-based-local` bila API key tidak aktif) yang menghubungkan loop *tool calling* (`runRescueAgentLoop` di `src/server/agentTools.ts`, **11 deklarasi tool LLM**) dan **26 tool** terdaftar di `src/server/agent/tools.ts`, memakai antrean *single-concurrency* untuk menghindari limit `429`, dan menahan aksi tulis pada gerbang persetujuan **Human-in-the-Loop (HITL)**.

---

## 3. Arsitektur Sistem

```mermaid
flowchart LR
    U[Pengguna / Juri / Admin] -->|HTTPS| API[Express API Server]
    API --> PUB[Endpoint Publik: Home, Explore, Stats, Map]
    API --> AUTH[Firebase Auth Middleware + RBAC]
    AUTH --> ROUTES[REST APIs: Material, Needs CRUD, Tracking, Admin]
    AUTH --> ORCH[AI Rescue Agent Orchestrator]
    ORCH --> ADAPTER[DeepSeek / OpenAI-Compatible Adapter + Queue]
    ADAPTER -->|Fallback Jujur| LOCAL[rule-based-local]
    ORCH --> TOOLS[11 LLM Tools & 26 Registry Tools]
    PUB --> DB[(Cloud SQL PostgreSQL)]
    ROUTES --> DB
    TOOLS --> DB
    ORCH --> LOGS[(agent_tool_calls & approval_requests)]
    LOGS --> DB
```

---

## 4. Keamanan & Perlindungan Data

- Autentikasi Firebase ID token diverifikasi di backend (`src/middleware/auth.ts`) dengan RBAC admin (`ADMIN_EMAILS`/flag `isAdmin`).
- Route privat, AI Agent, dan admin mengembalikan `401`/`403` tanpa token/peran sah.
- Header keamanan HTTP dasar aktif: `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, dan `Permissions-Policy: camera=(), microphone=(), geolocation=(self)`.
- Data pribadi pengguna (email, nomor HP, alamat privat) tidak pernah dikembalikan pada endpoint publik (`/api/public/needs`, `/api/public/catalog`, `/api/public/explore-stats`).
- Data simulasi (`is_demo = true`) dipisahkan ketat dari data nyata (`is_demo = false`), dan *draft* (`is_draft = true`) tidak pernah muncul di katalog maupun metrik publik.
- Seluruh rahasia disimpan strictly di environment variables server-side (`process.env`).

---

## 5. Cakupan Wilayah & Layanan Pihak Ketiga

- **Fokus operasional MVP**: Kota Samarinda, Kalimantan Timur (tidak mengklaim seluruh wilayah Indonesia sudah aktif digunakan).
- **Referensi administratif di basis data**: 38 provinsi, 514 kabupaten/kota, 7.285 kecamatan, dan 83.762 desa/kelurahan di seluruh Indonesia (`src/db/seedIndonesia.ts`).
- **Layanan pihak ketiga**: React, Vite, Tailwind CSS, Lucide Icons, Express, Zod, Drizzle ORM, Cloud SQL PostgreSQL, Firebase Auth, Google Maps Platform (`@vis.gl/react-google-maps`), dan DeepSeek API.
- **Lisensi**: MIT License (lihat `/LICENSE`).
