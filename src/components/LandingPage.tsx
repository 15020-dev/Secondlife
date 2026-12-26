import { useEffect, useState } from 'react';
import {
  ArrowRight,
  ChevronDown,
  Menu,
  X,
  CheckCircle2,
  ScanSearch,
  Layers,
  Bot,
  ShieldCheck,
  Route,
  SlidersHorizontal,
} from 'lucide-react';
import { GENERATED_IMAGES, formatWeight } from '../shared/constants.ts';
import { ImageWithFallback } from './ImageWithFallback.tsx';

interface PublicImpact {
  totalMaterialsRegistered: number;
  totalWeightRegisteredKg: number;
  totalWeightRescuedKg: number;
  activeOwners: number;
  activeSeekers: number;
  completedRescues: number;
  dataMode: string;
  isSimulatedOnly: boolean;
}

interface LandingPageProps {
  onOpenAuth: () => void;
  onStartDemo: () => void;
}

const PROBLEMS = [
  {
    index: '01',
    title: 'Material Tersebar',
    body: 'Penjahit dan konveksi kecil menghasilkan sisa kain dalam jumlah mikro di banyak lokasi berbeda sehingga sulit dijangkau secara manual.',
  },
  {
    index: '02',
    title: 'Akses Bahan Terbatas',
    body: 'UMKM kerajinan membutuhkan bahan baku bersih dengan jumlah dan spesifikasi seragam, sementara pasokan satuan tidak mencukupi.',
  },
  {
    index: '03',
    title: 'Kesenjangan Informasi',
    body: 'Jenis kain, kondisi fisik, tingkat kebersihan, dan kuantitas sisa produksi belum terdokumentasi secara rapi dan dapat ditelusuri.',
  },
  {
    index: '04',
    title: 'Tantangan Koordinasi',
    body: 'Proses mencari, memverifikasi kecocokan, menegosiasikan penggabungan, dan memantau distribusi menghabiskan banyak waktu.',
  },
];

const HOW_IT_WORKS = [
  { step: '01', title: 'Unggah Material', body: 'Pemilik kain sisa mencatat perkiraan jumlah, kondisi, lokasi umum, dan foto material.' },
  { step: '02', title: 'Analisis Awal AI', body: 'Model multimodal membantu mengenali ciri visual dan potensi pemanfaatan untuk dikonfirmasi manusia.' },
  { step: '03', title: 'Identifikasi Kebutuhan', body: 'Sistem membaca daftar spesifikasi bahan baku yang sedang dicari UMKM kreatif.' },
  { step: '04', title: 'Pencocokan & Agregasi', body: 'Algoritma deterministik menilai kompatibilitas dan menyusun gabungan stok mikro yang sejenis.' },
  { step: '05', title: 'Persetujuan Manusia', body: 'Setiap pemilik material dan pihak penerima meninjau proposal lalu menyetujui atau menolak.' },
  { step: '06', title: 'Pelacakan Pemanfaatan', body: 'Status distribusi dipantau hingga penerima mengonfirmasi barang diterima dan benar-benar dimanfaatkan.' },
];

const FAQS = [
  {
    q: 'Apa itu SECOND LIFE?',
    a: 'SECOND LIFE — Material Rescue Agent adalah platform berbasis agen AI yang menghubungkan pemilik kain sisa (penjahit dan konveksi kecil) dengan UMKM kerajinan melalui pencocokan deterministik, penggabungan stok mikro, dan persetujuan manusia.',
  },
  {
    q: 'Siapa saja yang dapat menggunakan platform ini?',
    a: 'Dua peran utama: Pemilik Material (penjahit, konveksi kecil, pengrajin tekstil) dan Pencari Material (UMKM kerajinan, komunitas kreatif, pelaku upcycling).',
  },
  {
    q: 'Bagaimana AI menganalisis material?',
    a: 'Saat pemilik mengunggah foto dan deskripsi, sistem analisis cerdas SECOND LIFE membantu mengenali ciri visual dan menyarankan kategori, jenis material dugaan awal, serta peluang pemanfaatan. Hasil tersebut bukan kepastian laboratorium dan selalu dapat dikoreksi oleh pemilik.',
  },
  {
    q: 'Bagaimana cara kerja pencocokan material?',
    a: 'Pencocokan dilakukan oleh sistem Compatibility Analysis terukur yang menghitung bobot dari kategori, jenis material, kondisi, kebersihan, kualitas, lokasi, dan kuantitas, serta menolak penggabungan material yang tidak kompatibel.',
  },
  {
    q: 'Apakah pengguna dapat menolak proposal agen?',
    a: 'Ya. Setiap proposal selalu berhenti pada status Menunggu Persetujuan Manusia. Pemilik maupun penerima berhak menyetujui, menolak disertai alasan, atau meminta revisi sebelum stok dialokasikan.',
  },
  {
    q: 'Bagaimana distribusi material dilacak?',
    a: 'Melalui sembilan tahapan terkunci: Tersedia, Cocok, Menunggu Persetujuan, Disetujui, Menyiapkan Distribusi, Dalam Pengiriman, Diterima, Pemanfaatan Dikonfirmasi, dan Selesai. Status Diterima tidak otomatis berarti telah dimanfaatkan tanpa laporan penerima.',
  },
];

const PIPELINE_STEPS = [
  'Pemilik Material',
  'Analisis Material AI',
  'Agen Penyelamat AI',
  'Pencocokan Deterministik',
  'Persetujuan Manusia',
  'Distribusi Material',
  'Pemanfaatan Baru',
];

export function LandingPage({ onOpenAuth, onStartDemo }: LandingPageProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [impact, setImpact] = useState<PublicImpact | null>(null);
  const [policyModal, setPolicyModal] = useState<'privacy' | 'terms' | null>(null);

  const [contactForm, setContactForm] = useState({
    name: '',
    email: '',
    organization: '',
    message: '',
  });
  const [contactState, setContactState] = useState<'idle' | 'sending' | 'success' | 'error'>('idle');
  const [contactFeedback, setContactFeedback] = useState('');

  useEffect(() => {
    let active = true;
    fetch('/api/public/impact')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: PublicImpact | null) => {
        if (active && data) setImpact(data);
      })
      .catch(() => {
        // Diamkan bila jaringan gagal saat muat awal
      });
    return () => {
      active = false;
    };
  }, []);

  const handleContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactState('sending');
    setContactFeedback('');
    try {
      const res = await fetch('/api/public/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(contactForm),
      });
      const data = (await res.json().catch(() => ({}))) as { message?: string; error?: string };
      if (!res.ok) {
        setContactState('error');
        setContactFeedback(data.error || 'Gagal mengirim pesan.');
        return;
      }
      setContactState('success');
      setContactFeedback(data.message || 'Pesan berhasil tersimpan.');
      setContactForm({ name: '', email: '', organization: '', message: '' });
    } catch {
      setContactState('error');
      setContactFeedback('Tidak dapat terhubung ke server. Silakan coba lagi.');
    }
  };

  return (
    <div className="min-h-screen bg-[#F7F9F7] text-[#18231E]">
      {/* Top Bar — Kontrak 3 Zona Satu Baris */}
      <header className="sticky top-0 z-40 bg-[#FFFFFF]/95 backdrop-blur-sm border-b border-[#E2E8E4]">
        <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#beranda"
            className="font-display text-lg font-bold tracking-tight text-[#123B32] whitespace-nowrap shrink-0"
          >
            SECOND LIFE
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#69766F]">
            <a href="#beranda" className="hover:text-[#123B32] transition-colors whitespace-nowrap shrink-0">
              Beranda
            </a>
            <a href="#cara-kerja" className="hover:text-[#123B32] transition-colors whitespace-nowrap shrink-0">
              Cara Kerja
            </a>
            <a href="#fitur" className="hover:text-[#123B32] transition-colors whitespace-nowrap shrink-0">
              Fitur
            </a>
            <a href="#dampak" className="hover:text-[#123B32] transition-colors whitespace-nowrap shrink-0">
              Dampak
            </a>
            <a href="#faq" className="hover:text-[#123B32] transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onOpenAuth}
              className="hidden md:inline-flex items-center px-5 py-2 rounded-lg bg-[#16865A] text-white text-sm font-medium hover:bg-[#126E4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Masuk
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="md:hidden p-2 text-[#18231E] rounded-lg hover:bg-[#F7F9F7] cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden bg-white border-t border-[#E2E8E4] px-6 py-4 space-y-3">
            {[
              ['#beranda', 'Beranda'],
              ['#cara-kerja', 'Cara Kerja'],
              ['#fitur', 'Fitur'],
              ['#dampak', 'Dampak'],
              ['#faq', 'FAQ'],
              ['#kontak', 'Kontak'],
            ].map(([href, label]) => (
              <a
                key={href}
                href={href}
                onClick={() => setMobileMenuOpen(false)}
                className="block text-sm font-medium text-[#18231E] py-1"
              >
                {label}
              </a>
            ))}
            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onOpenAuth();
              }}
              className="w-full mt-2 px-5 py-2.5 rounded-lg bg-[#16865A] text-white text-sm font-medium cursor-pointer"
            >
              Masuk
            </button>
          </div>
        )}
      </header>

      <main>
        {/* Hero Split */}
        <section id="beranda" className="max-w-6xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium text-[#16865A] mb-4">
                Material Rescue Agent · Ekonomi Sirkular UMKM
              </p>
              <h1 className="text-[clamp(2.15rem,4vw,3.4rem)] font-bold leading-[1.08] tracking-tight text-[#123B32] text-balance">
                Ubah Material Tidak Terpakai Menjadi Peluang Baru.
              </h1>
              <p className="text-base md:text-lg text-[#69766F] leading-relaxed mt-5 max-w-[54ch]">
                Platform penyelamatan material berbasis agen AI yang menghubungkan kain sisa dari penjahit dan konveksi kecil dengan UMKM kerajinan melalui pencocokan deterministik, penggabungan stok mikro, dan persetujuan manusia.
              </p>

              <div className="flex flex-wrap items-center gap-4 mt-8">
                <button
                  type="button"
                  onClick={onStartDemo}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-[#16865A] text-white text-sm font-semibold hover:bg-[#126E4A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Jelajahi Platform
                  <ArrowRight className="w-4 h-4" />
                </button>
                <a
                  href="#cara-kerja"
                  className="inline-flex items-center px-5 py-3 rounded-lg text-sm font-semibold text-[#123B32] border border-[#E2E8E4] bg-white hover:bg-[#EEF9F3] transition-colors whitespace-nowrap shrink-0"
                >
                  Lihat Cara Kerja
                </a>
              </div>

              <p className="text-xs text-[#69766F] mt-6">
                AI berpikir dan mengoordinasikan · Perangkat lunak memvalidasi · Manusia memutuskan
              </p>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-[#E2E8E4] bg-white">
                <ImageWithFallback
                  src={GENERATED_IMAGES.heroTextile}
                  alt="Tumpukan sisa kain katun dan linen tertata rapi di meja penjahit lokal"
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#123B32]/85 via-[#123B32]/35 to-transparent p-6">
                  <p className="text-xs text-[#DDF5E8] font-medium">
                    Skenario Fokus MVP
                  </p>
                  <p className="text-sm text-white mt-1 leading-snug">
                    Menggabungkan stok kecil 2 kg, 3 kg, dan 4 kg yang kompatibel untuk memenuhi kebutuhan bahan baku UMKM 8 kg.
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* 4 Masalah Utama (Full-width row below split) */}
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[#E2E8E4] border border-[#E2E8E4] rounded-2xl overflow-hidden mt-14">
            {PROBLEMS.map((item) => (
              <div key={item.index} className="bg-white p-6">
                <span className="font-mono text-xs text-[#16865A] font-medium tabular-nums">
                  {item.index}.
                </span>
                <h3 className="text-base font-semibold text-[#18231E] mt-2">
                  {item.title}
                </h3>
                <p className="text-sm text-[#69766F] leading-relaxed mt-2">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Solusi & Alur Ekosistem */}
        <section id="tentang" className="bg-white border-y border-[#E2E8E4] py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="grid lg:grid-cols-12 gap-10 items-stretch">
              <div className="lg:col-span-5 flex flex-col justify-center">
                <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[#123B32] text-balance">
                  Bukan sekadar katalog barang bekas, tetapi orkestrasi penyelamatan material.
                </h2>
                <p className="text-sm md:text-base text-[#69766F] leading-relaxed mt-4">
                  SECOND LIFE mempertemukan permintaan nyata UMKM dengan persediaan kecil yang tersebar di banyak penjahit. Agen AI menyusun rencana melalui pemanggilan fungsi sistem yang nyata, sementara perangkat lunak memvalidasi kompatibilitas dan manusia tetap memegang keputusan akhir.
                </p>
                <div className="mt-6 pt-6 border-t border-[#E2E8E4] space-y-2 text-sm text-[#18231E]">
                  <p>01. Tidak mencampur material berbeda jenis atau kebersihan.</p>
                  <p>02. Tidak mengalokasikan stok tanpa persetujuan pemilik dan penerima.</p>
                  <p>03. Status diterima tidak otomatis dianggap telah dimanfaatkan.</p>
                </div>
              </div>

              <div className="lg:col-span-7">
                <div className="h-full min-h-[280px] rounded-2xl overflow-hidden border border-[#E2E8E4]">
                  <ImageWithFallback
                    src={GENERATED_IMAGES.craftStudio}
                    alt="Studio kerajinan UMKM lokal mengolah kain sisa menjadi tas patchwork"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
            </div>

            {/* Visualisasi Alur 7 Langkah */}
            <div className="mt-14 pt-10 border-t border-[#E2E8E4]">
              <p className="text-xs font-medium text-[#69766F] mb-5">
                Alur Kolaborasi Manusia dan Agen AI
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {PIPELINE_STEPS.map((label, idx) => (
                  <div
                    key={label}
                    className={`p-3.5 rounded-xl border ${
                      label === 'Persetujuan Manusia'
                        ? 'bg-[#FEF5E7] border-[#F3A847]/60'
                        : label === 'Agen Penyelamat AI'
                          ? 'bg-[#EEF9F3] border-[#16865A]/40'
                          : 'bg-[#F7F9F7] border-[#E2E8E4]'
                    }`}
                  >
                    <div className="font-mono text-xs text-[#69766F] tabular-nums">
                      0{idx + 1}
                    </div>
                    <div className="text-xs font-semibold text-[#18231E] mt-1.5 leading-snug">
                      {label}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Cara Kerja 6 Tahap */}
        <section id="cara-kerja" className="max-w-6xl mx-auto px-6 py-20">
          <div className="max-w-2xl">
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[#123B32]">
              Enam Tahap Penyelamatan Material
            </h2>
            <p className="text-sm md:text-base text-[#69766F] mt-2 leading-relaxed">
              Setiap langkah memiliki batas peran yang jelas antara manusia, algoritma konvensional, dan agen AI.
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6 mt-10">
            {HOW_IT_WORKS.map((item) => (
              <div
                key={item.step}
                className="p-6 rounded-2xl bg-white border border-[#E2E8E4]"
              >
                <div className="font-mono text-xs font-semibold text-[#16865A] tabular-nums">
                  {item.step}.
                </div>
                <h3 className="text-base font-semibold text-[#18231E] mt-2">
                  {item.title}
                </h3>
                <p className="text-sm text-[#69766F] leading-relaxed mt-2">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </section>

        {/* Fitur Utama — Asymmetric Bento Grid */}
        <section id="fitur" className="bg-white border-y border-[#E2E8E4] py-20">
          <div className="max-w-6xl mx-auto px-6">
            <div className="max-w-2xl">
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[#123B32]">
                Fitur Inti Arsitektur Hibrida
              </h2>
              <p className="text-sm md:text-base text-[#69766F] mt-2 leading-relaxed">
                Dirancang agar setiap keputusan penting tetap terukur, dapat diaudit, dan dikendalikan pengguna.
              </p>
            </div>

            <div className="grid md:grid-cols-3 gap-6 mt-10">
              {/* Highlight Wide Card */}
              <div className="md:col-span-2 p-7 rounded-2xl bg-[#123B32] text-white flex flex-col justify-between">
                <div>
                  <Bot className="w-6 h-6 text-[#DDF5E8]" />
                  <h3 className="text-xl font-bold mt-4 tracking-tight">
                    Agen Penyelamat AI dengan 9 Tool Nyata
                  </h3>
                  <p className="text-sm text-[#DDF5E8]/85 mt-2 leading-relaxed max-w-[60ch]">
                    Bukan sekadar obrolan teks. Agen memecah tujuan pengguna, memanggil pencarian inventaris PostgreSQL, mengecek kompatibilitas deterministik, menghitung agregasi stok mikro, dan membuat proposal yang berhenti di gerbang persetujuan manusia.
                  </p>
                </div>
                <div className="mt-6 pt-5 border-t border-white/15 flex flex-wrap gap-x-5 gap-y-2 text-xs font-mono text-[#DDF5E8]">
                  <span>search_material_inventory()</span>
                  <span>check_material_compatibility()</span>
                  <span>calculate_aggregation()</span>
                  <span>create_rescue_proposal()</span>
                </div>
              </div>

              <div className="p-7 rounded-2xl bg-[#F7F9F7] border border-[#E2E8E4]">
                <ScanSearch className="w-5 h-5 text-[#16865A]" />
                <h3 className="text-lg font-semibold text-[#18231E] mt-4">
                  Analisis Material AI
                </h3>
                <p className="text-sm text-[#69766F] mt-2 leading-relaxed">
                  Identifikasi awal foto kain sisa beserta catatan ketidakpastian, kekurangan informasi, dan opsi koreksi pemilik.
                </p>
              </div>

              <div className="p-7 rounded-2xl bg-[#F7F9F7] border border-[#E2E8E4]">
                <SlidersHorizontal className="w-5 h-5 text-[#16865A]" />
                <h3 className="text-lg font-semibold text-[#18231E] mt-4">
                  Pencocokan Deterministik
                </h3>
                <p className="text-sm text-[#69766F] mt-2 leading-relaxed">
                  Skor transparan 7 kriteria (kategori, jenis kain, kondisi, kebersihan, kualitas, lokasi, kuantitas) yang terukur dan dapat ditinjau.
                </p>
              </div>

              <div className="md:col-span-2 p-7 rounded-2xl bg-[#EEF9F3] border border-[#16865A]/25">
                <Layers className="w-5 h-5 text-[#123B32]" />
                <h3 className="text-lg font-semibold text-[#123B32] mt-4">
                  Agregasi Stok Mikro yang Kompatibel
                </h3>
                <p className="text-sm text-[#18231E]/80 mt-2 leading-relaxed max-w-[65ch]">
                  Ketika tidak ada satu penjahit yang memiliki stok cukup, sistem menggabungkan beberapa persediaan kecil yang sejenis dan bersih (misalnya 2 kg + 3 kg + 4 kg = 9 kg untuk kebutuhan 8 kg), sambil menolak kain yang berbeda serat atau perlu dicuci.
                </p>
              </div>

              <div className="p-7 rounded-2xl bg-[#F7F9F7] border border-[#E2E8E4]">
                <ShieldCheck className="w-5 h-5 text-[#16865A]" />
                <h3 className="text-lg font-semibold text-[#18231E] mt-4">
                  Persetujuan Manusia
                </h3>
                <p className="text-sm text-[#69766F] mt-2 leading-relaxed">
                  Eksekusi distribusi diblokir di sisi server sampai setiap pemilik material terlibat dan penerima memberi persetujuan resmi.
                </p>
              </div>

              <div className="md:col-span-2 p-7 rounded-2xl bg-[#F7F9F7] border border-[#E2E8E4]">
                <Route className="w-5 h-5 text-[#16865A]" />
                <h3 className="text-lg font-semibold text-[#18231E] mt-4">
                  Pelacakan 9 Tahap hingga Konfirmasi Pemanfaatan
                </h3>
                <p className="text-sm text-[#69766F] mt-2 leading-relaxed max-w-[65ch]">
                  Setiap transisi tercatat dengan stempel waktu dan pelaku: Tersedia, Cocok, Menunggu Persetujuan, Disetujui, Menyiapkan Distribusi, Dalam Pengiriman, Diterima, Pemanfaatan Dikonfirmasi, dan Selesai.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Dampak Langsung dari Database */}
        <section id="dampak" className="max-w-6xl mx-auto px-6 py-20">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[#123B32]">
                Indikator Data Aktif Platform
              </h2>
              <p className="text-sm text-[#69766F] mt-2">
                Seluruh angka dihitung langsung dari tabel basis data Cloud SQL PostgreSQL.
              </p>
            </div>
            <span className="text-xs font-medium text-[#9A6216]">
              {impact ? impact.dataMode : 'DATA SIMULASI — UNTUK KEPERLUAN DEMONSTRASI'}
            </span>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-px bg-[#E2E8E4] border border-[#E2E8E4] rounded-2xl overflow-hidden mt-8">
            <div className="bg-white p-6">
              <p className="text-xs text-[#69766F]">Material Terdaftar</p>
              <p className="font-mono text-2xl font-semibold text-[#123B32] mt-2 tabular-nums">
                {impact ? impact.totalMaterialsRegistered : '—'}
              </p>
              <p className="text-xs text-[#69766F] mt-1 tabular-nums">
                Total {impact ? formatWeight(impact.totalWeightRegisteredKg) : '—'}
              </p>
            </div>
            <div className="bg-white p-6">
              <p className="text-xs text-[#69766F]">Material Dialokasikan / Diselamatkan</p>
              <p className="font-mono text-2xl font-semibold text-[#16865A] mt-2 tabular-nums">
                {impact ? formatWeight(impact.totalWeightRescuedKg) : '—'}
              </p>
              <p className="text-xs text-[#69766F] mt-1 tabular-nums">
                {impact ? `${impact.completedRescues} penyelamatan tuntas` : '—'}
              </p>
            </div>
            <div className="bg-white p-6">
              <p className="text-xs text-[#69766F]">Pemilik Material Aktif</p>
              <p className="font-mono text-2xl font-semibold text-[#123B32] mt-2 tabular-nums">
                {impact ? impact.activeOwners : '—'}
              </p>
              <p className="text-xs text-[#69766F] mt-1">
                Penjahit & konveksi lokal
              </p>
            </div>
            <div className="bg-white p-6">
              <p className="text-xs text-[#69766F]">Pencari Material Aktif</p>
              <p className="font-mono text-2xl font-semibold text-[#123B32] mt-2 tabular-nums">
                {impact ? impact.activeSeekers : '—'}
              </p>
              <p className="text-xs text-[#69766F] mt-1">
                UMKM kerajinan & komunitas
              </p>
            </div>
          </div>

          <div className="mt-8 p-6 rounded-2xl bg-[#EEF9F3] border border-[#16865A]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-[#123B32]">
                Siap mencoba alur kolaborasi Penjahit A, B, C dan UMKM?
              </h3>
              <p className="text-sm text-[#69766F] mt-1">
                Buka ruang kerja Mode Demo untuk menjalankan pencocokan deterministik, Agen AI, persetujuan multi-pihak, hingga laporan pemanfaatan.
              </p>
            </div>
            <button
              type="button"
              onClick={onStartDemo}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-[#123B32] text-white text-sm font-medium hover:bg-[#0D2D26] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Buka Mode Demo
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="bg-white border-y border-[#E2E8E4] py-20">
          <div className="max-w-3xl mx-auto px-6">
            <h2 className="text-2xl md:text-3xl font-bold tracking-tight text-[#123B32] text-center">
              Pertanyaan yang Sering Diajukan
            </h2>
            <div className="mt-10 divide-y divide-[#E2E8E4] border-y border-[#E2E8E4]">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.q}>
                    <button
                      type="button"
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                      className="w-full py-5 flex items-center justify-between gap-4 text-left cursor-pointer"
                    >
                      <span className="text-sm md:text-base font-semibold text-[#18231E]">
                        {item.q}
                      </span>
                      <ChevronDown
                        className={`w-4 h-4 text-[#69766F] shrink-0 transition-transform duration-200 ${
                          isOpen ? 'rotate-180 text-[#16865A]' : ''
                        }`}
                      />
                    </button>
                    {isOpen && (
                      <p className="pb-5 text-sm text-[#69766F] leading-relaxed">
                        {item.a}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* Kontak */}
        <section id="kontak" className="max-w-4xl mx-auto px-6 py-20">
          <div className="grid md:grid-cols-12 gap-10">
            <div className="md:col-span-5">
              <h2 className="text-2xl font-bold tracking-tight text-[#123B32]">
                Hubungi Tim SECOND LIFE
              </h2>
              <p className="text-sm text-[#69766F] mt-3 leading-relaxed">
                Kirim pertanyaan seputar kolaborasi UMKM, pengujian kompetisi Tech League 2026, atau pengembangan ekosistem ekonomi sirkular.
              </p>
              <p className="text-xs text-[#69766F] mt-6 leading-relaxed">
                Pesan dikirim dan disimpan secara nyata pada tabel basis data aplikasi.
              </p>
            </div>
            <form
              onSubmit={handleContactSubmit}
              className="md:col-span-7 bg-white border border-[#E2E8E4] rounded-2xl p-6 space-y-4"
            >
              <div className="grid sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#18231E] mb-1.5">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={contactForm.name}
                    onChange={(e) => setContactForm({ ...contactForm, name: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E2E8E4] focus:outline-none focus:border-[#16865A]"
                    placeholder="Nama Anda"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#18231E] mb-1.5">
                    Email
                  </label>
                  <input
                    type="email"
                    required
                    value={contactForm.email}
                    onChange={(e) => setContactForm({ ...contactForm, email: e.target.value })}
                    className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E2E8E4] focus:outline-none focus:border-[#16865A]"
                    placeholder="nama@contoh.id"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-[#18231E] mb-1.5">
                  Instansi / UMKM (Opsional)
                </label>
                <input
                  type="text"
                  value={contactForm.organization}
                  onChange={(e) => setContactForm({ ...contactForm, organization: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E2E8E4] focus:outline-none focus:border-[#16865A]"
                  placeholder="Nama konveksi, komunitas, atau kampus"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-[#18231E] mb-1.5">
                  Pesan
                </label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={contactForm.message}
                  onChange={(e) => setContactForm({ ...contactForm, message: e.target.value })}
                  className="w-full px-3.5 py-2 text-sm rounded-lg border border-[#E2E8E4] focus:outline-none focus:border-[#16865A]"
                  placeholder="Tuliskan pesan atau pertanyaan Anda (minimal 10 karakter)..."
                />
              </div>

              {contactFeedback && (
                <div
                  className={`p-3 rounded-lg text-sm flex items-start gap-2 ${
                    contactState === 'success'
                      ? 'bg-[#EEF9F3] text-[#123B32] border border-[#16865A]/30'
                      : 'bg-[#FCEEEE] text-[#A93535] border border-[#DC5B5B]/30'
                  }`}
                >
                  {contactState === 'success' && <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#16865A]" />}
                  <span>{contactFeedback}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={contactState === 'sending'}
                className="px-6 py-2.5 rounded-lg bg-[#16865A] text-white text-sm font-medium hover:bg-[#126E4A] transition-colors cursor-pointer disabled:opacity-60"
              >
                {contactState === 'sending' ? 'Mengirim...' : 'Kirim Pesan'}
              </button>
            </form>
          </div>
        </section>
      </main>

      {/* Quiet Footer */}
      <footer className="bg-[#123B32] text-white py-12">
        <div className="max-w-6xl mx-auto px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div>
            <p className="font-display text-lg font-bold tracking-tight">SECOND LIFE</p>
            <p className="text-xs text-[#DDF5E8]/75 mt-1 max-w-md leading-relaxed">
              Give Unused Materials a Second Life. Karya demonstrasi untuk Software Development Tech League 2026 bertema kolaborasi manusia dan agen AI.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-[#DDF5E8]/85">
            <a href="#beranda" className="hover:text-white transition-colors">Beranda</a>
            <a href="#cara-kerja" className="hover:text-white transition-colors">Cara Kerja</a>
            <a href="#fitur" className="hover:text-white transition-colors">Fitur</a>
            <a href="#dampak" className="hover:text-white transition-colors">Dampak</a>
            <button
              type="button"
              onClick={() => setPolicyModal('privacy')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Kebijakan Privasi
            </button>
            <button
              type="button"
              onClick={() => setPolicyModal('terms')}
              className="hover:text-white transition-colors cursor-pointer"
            >
              Ketentuan Layanan
            </button>
          </div>
        </div>
      </footer>

      {policyModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#123B32]/50 p-4" role="dialog" aria-modal="true">
          <div className="max-w-lg w-full bg-white rounded-2xl border border-[#E2E8E4] p-6">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-[#E2E8E4]">
              <h3 className="text-lg font-bold text-[#123B32]">
                {policyModal === 'privacy' ? 'Kebijakan Privasi' : 'Ketentuan Layanan'}
              </h3>
              <button
                type="button"
                onClick={() => setPolicyModal(null)}
                className="p-1.5 text-[#69766F] hover:text-[#18231E] cursor-pointer"
                aria-label="Tutup"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="mt-4 text-sm text-[#69766F] space-y-3 leading-relaxed">
              {policyModal === 'privacy' ? (
                <>
                  <p>
                    SECOND LIFE membatasi tampilan informasi lokasi pada tingkat kota/kabupaten saat tahap pencarian material.
                  </p>
                  <p>
                    Nomor kontak pemilik material dan penerima tidak dibagikan kepada pihak lain sebelum seluruh persetujuan yang diperlukan tercatat secara sah.
                  </p>
                  <p>
                    Seluruh data pada Mode Demo merupakan data sintetis terisolasi untuk keperluan demonstrasi.
                  </p>
                </>
              ) : (
                <>
                  <p>
                    Analisis visual AI hanya bersifat identifikasi awal dan tidak menggantikan verifikasi fisik terhadap jenis serat, kebersihan, atau kualitas kain.
                  </p>
                  <p>
                    Setiap transaksi penggabungan dan distribusi wajib memperoleh persetujuan manusia dari masing-masing pemilik material dan pihak penerima.
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
