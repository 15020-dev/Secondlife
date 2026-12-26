import React from 'react';
import {
  ArrowRight,
  Bot,
  Compass,
  HandHeart,
  Layers,
  Leaf,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { GENERATED_IMAGES, type ListingGroup } from '../shared/constants.ts';
import { BrandLogo } from './BrandLogo.tsx';
import {
  CardStackShowcase,
  ClipReveal,
  MagneticButton,
  ScrollReveal,
  type StackCardItem,
} from './MotionPrimitives.tsx';
import type { NavTab } from './DashboardShell.tsx';

interface AboutViewProps {
  onOpenTab: (tab: NavTab) => void;
  onSelectGroup: (group: ListingGroup) => void;
  onOpenAgent: (preset?: string) => void;
}

const ABOUT_PILLARS: StackCardItem[] = [
  {
    id: 'narrative-1',
    number: '01',
    subtitle: 'Identitas & Misi',
    title: 'Memberi Kesempatan Kedua',
    description:
      'Setiap lembar kain sisa, bahan pangan layak konsumsi, hingga keahlian lokal di seluruh Indonesia memiliki nilai baru ketika dihubungkan kepada pelaku yang tepat.',
    highlight: 'Live. Explore. Be Yourself.',
  },
  {
    id: 'narrative-2',
    number: '02',
    subtitle: 'Kecerdasan Terukur',
    title: 'Deterministik & Tanpa Rekayasa',
    description:
      'AI Rescue Agent bekerja langsung di atas stok aktual di basis data, menghitung skor kecocokan deterministik dan jarak Haversine tanpa mengarang ketersediaan.',
    highlight: 'Persetujuan manusia tetap menjadi kendali utama.',
  },
  {
    id: 'narrative-3',
    number: '03',
    subtitle: 'Ekosistem Nusantara',
    title: 'Dirancang untuk Pertumbuhan Nasional',
    description:
      'Terhubung dengan struktur wilayah administratif resmi Indonesia lintas 38 provinsi dan 514 kabupaten/kota untuk mempertemukan komunitas kreatif dan UMKM di seluruh Nusantara.',
    highlight: '38 Provinsi · 514 Kabupaten/Kota',
  },
];

export function AboutView({ onOpenTab, onSelectGroup, onOpenAgent }: AboutViewProps) {
  return (
    <div className="mx-auto max-w-6xl space-y-12 pb-16 sl-page-enter sm:space-y-16">
      {/* 1. Editorial Hero Storytelling Banner */}
      <section className="relative overflow-hidden rounded-[28px] bg-[#022C22] shadow-[0_24px_64px_rgba(2,44,34,0.2)] sm:rounded-[34px]">
        <img
          src={GENERATED_IMAGES.aboutVision}
          alt="Arsitektur kaca ramah lingkungan yang menyatu dengan alam tropis Kalimantan"
          referrerPolicy="no-referrer"
          className="absolute inset-0 h-full w-full object-cover object-center opacity-80"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-r from-[#022C22]/96 via-[#064E3B]/80 to-[#022C22]/45"
        />
        <div className="relative z-10 grid gap-8 px-6 py-12 sm:px-11 sm:py-16 lg:grid-cols-12 lg:items-end lg:px-14">
          <div className="space-y-5 lg:col-span-8">
            <div className="inline-flex items-center gap-3 rounded-2xl border border-white/15 bg-white/10 px-4 py-2 backdrop-blur-md">
              <BrandLogo variant="mark" sizeClass="h-7 w-7" tone="eco" />
              <span className="text-xs font-semibold tracking-wider text-[#A7F3D0] uppercase">
                Tentang SECOND LIFE · Live. Explore. Be Yourself.
              </span>
            </div>

            <h1 className="font-heading text-[clamp(1.85rem,3.6vw,3rem)] font-bold leading-[1.1] tracking-tight text-white [text-wrap:balance]">
              Menghubungkan Alam, Teknologi, dan{' '}
              <span className="font-serif-editorial font-semibold italic text-[#6EE7B7]">
                Masa Depan UMKM.
              </span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-[#D1FAE5]/90 sm:text-base">
              SECOND LIFE lahir dari keyakinan bahwa material yang tersisa bukanlah akhir dari sebuah siklus — melainkan awal dari karya, kolaborasi, dan keberlanjutan baru di tengah komunitas lokal di seluruh Indonesia.
            </p>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row lg:col-span-4 lg:flex-col lg:items-end">
            <MagneticButton
              onClick={() => onOpenAgent()}
              className="sl-ai-cta-btn inline-flex min-h-[48px] items-center justify-center gap-2 rounded-full px-6 py-3 text-sm font-semibold text-white"
            >
              <Sparkles className="h-4 w-4 text-[#D1FAE5]" aria-hidden="true" />
              <span>Mulai dengan AI Agent</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </MagneticButton>
            <button
              type="button"
              onClick={() => onOpenTab('home')}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#A7F3D0]/30 bg-white/10 px-5 py-2.5 text-xs font-semibold text-white backdrop-blur-md transition-colors hover:bg-white/18"
            >
              Kembali ke Beranda
            </button>
          </div>
        </div>
      </section>

      {/* 2. Why SECOND LIFE Exists + Interactive Pillar Stack */}
      <ScrollReveal>
        <section className="grid gap-10 rounded-[28px] border border-[#064E3B]/10 bg-white p-6 shadow-[0_14px_40px_rgba(2,44,34,0.05)] sm:p-10 lg:grid-cols-12 lg:items-center dark:bg-[#0E2720]">
          <div className="space-y-5 lg:col-span-6">
            <p className="sl-eyebrow">Visi &amp; Pendekatan Kami</p>
            <h2 className="sl-h1 text-[#172B25]">
              Memberikan Kehidupan Baru untuk{' '}
              <span className="font-serif-editorial font-semibold italic text-[#064E3B] dark:text-[#6EE7B7]">
                Setiap Peluang.
              </span>
            </h2>
            <p className="text-sm leading-relaxed text-[#3F5951] sm:text-[15px]">
              Di banyak studio jahit, konveksi rumahan, dapur kuliner, hingga bengkel kerajinan, sering kali terdapat material berkualitas yang tidak terpakai sementara pelaku usaha lain justru kesulitan mencarinya dengan anggaran terjangkau.
            </p>
            <p className="text-sm leading-relaxed text-[#3F5951] sm:text-[15px]">
              SECOND LIFE menjembatani kesenjangan ini dengan AI Rescue Agent, Compatibility Score yang transparan, dan direktori wilayah 38 provinsi Indonesia agar distribusi terjadi lebih cepat, jujur, dan aman.
            </p>

            <div className="grid grid-cols-2 gap-3 border-t border-[#064E3B]/10 pt-5 sm:grid-cols-3 dark:border-[#A7F3D0]/12">
              <div>
                <p className="font-mono text-xl font-bold text-[#064E3B] dark:text-[#6EE7B7]">3 Pilar</p>
                <p className="mt-0.5 text-xs text-[#3F5951] dark:text-[#A7D3C5]">Textile, Organic &amp; Service</p>
              </div>
              <div>
                <p className="font-mono text-xl font-bold text-[#064E3B] dark:text-[#6EE7B7]">38 Provinsi</p>
                <p className="mt-0.5 text-xs text-[#3F5951] dark:text-[#A7D3C5]">Cakupan Seluruh Indonesia</p>
              </div>
              <div className="col-span-2 sm:col-span-1">
                <p className="font-mono text-xl font-bold text-[#064E3B] dark:text-[#6EE7B7]">100%</p>
                <p className="mt-0.5 text-xs text-[#3F5951] dark:text-[#A7D3C5]">Stok &amp; status nyata server</p>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6">
            <CardStackShowcase items={ABOUT_PILLARS} />
          </div>
        </section>
      </ScrollReveal>

      {/* 3. Three Distinct Pillars of Circular Ecosystem */}
      <ScrollReveal>
        <section className="space-y-6">
          <div className="max-w-2xl space-y-1.5">
            <p className="sl-eyebrow">Ekosistem Terstruktur</p>
            <h2 className="sl-h2 text-[#172B25]">
              Tiga Ruang Khusus dengan Penanganan Berbeda
            </h2>
            <p className="text-sm text-[#3F5951]">
              Setiap kategori dirancang dengan klasifikasi, aturan keamanan, dan alur pencocokan yang disesuaikan dengan sifat materialnya.
            </p>
          </div>

          <div className="grid gap-5 md:grid-cols-3">
            {[
              {
                group: 'ITEMS' as const,
                tag: '01 · Textile & Material',
                title: 'Textile & Bahan Kreatif',
                desc: 'Kain perca katun, linen, denim sisa potong, hingga barang kriya yang siap diolah kembali menjadi karya bernilai tambah.',
                image: GENERATED_IMAGES.catTextileDrape,
                icon: Layers,
                accent: 'text-[#064E3B]',
              },
              {
                group: 'FOOD' as const,
                tag: '02 · Organic & Surplus',
                title: 'Organic & Pangan Aman',
                desc: 'Pemisahan tegas antara makanan layak konsumsi dengan sisa organik khusus kompos demi menjaga standar kebersihan dan keamanan.',
                image: GENERATED_IMAGES.cardOrganic,
                icon: Leaf,
                accent: 'text-[#047857]',
              },
              {
                group: 'SERVICE' as const,
                tag: '03 · Local Craft & Repair',
                title: 'Service & Mitra Lokal',
                desc: 'Menghubungkan pemilik bahan dengan penjahit, perajin upcycling, bengkel perbaikan, dan layanan pengangkutan terverifikasi.',
                image: GENERATED_IMAGES.cardService,
                icon: HandHeart,
                accent: 'text-[#315D4D]',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <article
                  key={card.group}
                  className="sl-eco-card flex flex-col overflow-hidden rounded-[24px] bg-white"
                >
                  <div className="relative h-44 overflow-hidden">
                    <img
                      src={card.image}
                      alt={card.title}
                      className="h-full w-full object-cover"
                    />
                    <div
                      aria-hidden="true"
                      className="absolute inset-0 bg-gradient-to-t from-[#022C22]/55 via-transparent to-transparent"
                    />
                    <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 rounded-full bg-white/92 px-3 py-1 text-xs font-semibold text-[#064E3B] backdrop-blur-md">
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {card.tag}
                    </span>
                  </div>
                  <div className="flex flex-1 flex-col justify-between gap-4 p-5">
                    <div className="space-y-1.5">
                      <h3 className={`font-heading text-lg font-bold ${card.accent} dark:text-[#ECFDF5]`}>
                        {card.title}
                      </h3>
                      <p className="text-xs leading-relaxed text-[#3F5951]">
                        {card.desc}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => onSelectGroup(card.group)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#064E3B] hover:text-[#047857] dark:text-[#6EE7B7]"
                    >
                      Jelajahi Kategori <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      </ScrollReveal>

      {/* 4. Architectural Principle & Technology Safeguards */}
      <ClipReveal className="rounded-[28px] sm:rounded-[34px]">
        <section className="sl-dark-forest-panel grid gap-8 p-7 text-white sm:p-11 lg:grid-cols-12 lg:items-center">
          <div className="space-y-4 lg:col-span-6">
            <p className="text-xs font-semibold text-[#6EE7B7]">Prinsip Teknologi &amp; Privasi</p>
            <h2 className="font-heading text-2xl font-bold leading-tight text-white sm:text-3xl [text-wrap:balance]">
              Kecerdasan Buatan yang Menghormati Kendali Manusia.
            </h2>
            <p className="text-sm leading-relaxed text-[#D1FAE5]/88">
              Setiap rekomendasi AI Agent, perhitungan jarak Haversine, hingga persetujuan serah-terima dirancang transparan agar pelaku UMKM merasa aman dan berdaya penuh.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <button
                type="button"
                onClick={() => onOpenTab('compatibility')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full bg-[#D1FAE5] px-5 py-2 text-xs font-semibold text-[#022C22] transition-colors hover:bg-white"
              >
                Coba Compatibility Score
              </button>
              <button
                type="button"
                onClick={() => onOpenTab('map')}
                className="inline-flex min-h-[42px] items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/18"
              >
                <MapPin className="h-3.5 w-3.5 text-[#6EE7B7]" aria-hidden="true" />
                Peta Wilayah Indonesia
              </button>
            </div>
          </div>

          <div className="grid gap-3.5 sm:grid-cols-2 lg:col-span-6">
            {[
              {
                icon: Bot,
                title: 'AI Rescue Agent Nyata',
                desc: 'Memeriksa basis data aktual sebelum mengusulkan pencocokan stok atau alternatif.',
              },
              {
                icon: ShieldCheck,
                title: 'Human-in-the-Loop',
                desc: 'Tidak ada pengalokasian atau pengiriman permintaan tanpa persetujuanmu.',
              },
              {
                icon: Compass,
                title: 'Privasi Lokasi Ketat',
                desc: 'Koordinat perangkat privat; publik hanya melihat wilayah kabupaten/kota.',
              },
              {
                icon: Sparkles,
                title: 'Skor Kecocokan Terbuka',
                desc: 'Rumus bobot Jenis, Warna, Kondisi, dan Kuantitas ditampilkan jelas.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="sl-dark-glass rounded-2xl p-4">
                  <Icon className="h-5 w-5 text-[#6EE7B7]" aria-hidden="true" />
                  <h3 className="font-heading mt-3 text-sm font-bold text-white">{item.title}</h3>
                  <p className="mt-1 text-xs leading-relaxed text-[#D1FAE5]/80">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </ClipReveal>
    </div>
  );
}
