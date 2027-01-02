import { useState } from 'react';
import {
  ArrowRight,
  Compass,
  MapPin,
  Sparkles,
} from 'lucide-react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  DEFAULT_COMPATIBILITY_WEIGHTS,
  SCORE_TIERS,
} from '../../shared/compatibilityEngine.ts';
import { ScrollReveal, SL_EASE } from '../MotionPrimitives.tsx';

interface AiAgentShowcaseProps {
  onOpenAgent: (presetPrompt?: string) => void;
}

const AGENT_SCENARIOS = [
  {
    id: 'cotton',
    label: 'Kebutuhan Tekstil',
    prompt: 'Carikan kain katun bersih warna lembut sekitar 5 kg di area Surabaya atau Jawa Timur.',
    attributes: ['Jenis: Katun', 'Warna: Lembut', 'Kondisi: Bersih', 'Jumlah: 5 kg', 'Wilayah: Surabaya / Jatim'],
    reasonNote: 'Memprioritaskan kesesuaian serat, kecukupan stok atau opsi kombinasi, serta jarak wilayah.',
  },
  {
    id: 'organic',
    label: 'Sumber Organik',
    prompt: 'Carikan bahan organik atau pangan layak olah yang tersedia di Bandung atau Jawa Barat.',
    attributes: ['Kategori: Organic', 'Pemilahan: Layak / Kompos', 'Status: Tersedia', 'Wilayah: Bandung / Jabar'],
    reasonNote: 'Membedakan kebutuhan pangan layak bagi dan bahan kompos agar penanganan tetap tepat.',
  },
  {
    id: 'service',
    label: 'Jasa & Upcycling',
    prompt: 'Bantu temukan layanan upcycling atau perbaikan material kain di seluruh Indonesia.',
    attributes: ['Kategori: Service', 'Fokus: Upcycling', 'Wilayah: Seluruh Indonesia', 'Status: Aktif'],
    reasonNote: 'Menghubungkan jenis material yang perlu diolah dengan penyedia layanan lintas wilayah.',
  },
] as const;

const AI_PROCESS_STEPS = [
  {
    num: '01',
    title: 'Understand',
    desc: 'AI memahami kebutuhan pengguna.',
  },
  {
    num: '02',
    title: 'Analyze',
    desc: 'Sistem menganalisis jenis material, warna, kondisi, jumlah, dan lokasi.',
  },
  {
    num: '03',
    title: 'Match',
    desc: 'Sistem menghitung tingkat kecocokan berdasarkan data yang tersedia.',
  },
  {
    num: '04',
    title: 'Recommend',
    desc: 'Pengguna memperoleh rekomendasi yang relevan beserta alasannya.',
  },
] as const;

const AI_CAPABILITIES = [
  {
    name: 'AI Material Discovery',
    desc: 'Pencarian kebutuhan dalam bahasa alami langsung ke daftar material aktif.',
  },
  {
    name: 'Compatibility Score',
    desc: 'Evaluasi deterministik berdasarkan empat parameter terukur.',
  },
  {
    name: 'Smart Distance',
    desc: 'Pertimbangan jarak geografis antarwilayah untuk efisiensi distribusi.',
  },
  {
    name: 'Smart Alternatives',
    desc: 'Saran pengganti relevan ketika penawaran utama belum mencukupi.',
  },
  {
    name: 'Intelligent Recommendations',
    desc: 'Urutan rekomendasi lengkap dengan alasan yang transparan.',
  },
] as const;

export function AiAgentShowcase({ onOpenAgent }: AiAgentShowcaseProps) {
  const prefersReduced = useReducedMotion();
  const [activeId, setActiveId] = useState<(typeof AGENT_SCENARIOS)[number]['id']>('cotton');
  const [activeStep, setActiveStep] = useState<number>(0);

  const scenario = AGENT_SCENARIOS.find((s) => s.id === activeId) || AGENT_SCENARIOS[0];

  return (
    <section
      aria-labelledby="ai-agent-heading"
      className="relative overflow-hidden border-y border-[#064E3B]/8 bg-[#F0F5F2] py-12 sm:py-20 lg:py-28 dark:border-[#A7F3D0]/10 dark:bg-[#0B201A]"
    >
      {/* Subtle natural light diffusion */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 right-[-8%] h-[420px] w-[420px] rounded-full bg-[radial-gradient(circle,rgba(12,106,80,0.09)_0%,transparent_72%)] blur-3xl dark:bg-[radial-gradient(circle,rgba(110,231,183,0.08)_0%,transparent_72%)]"
      />

      <div className="relative mx-auto w-full max-w-7xl px-4 sm:px-8 lg:px-10">
        {/* Section Heading */}
        <ScrollReveal className="flex flex-col justify-between gap-4 sm:gap-6 lg:flex-row lg:items-end">
          <div className="max-w-2xl">
            <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
              AI Intelligence
            </p>
            <h2
              id="ai-agent-heading"
              className="mt-3 font-serif text-[clamp(2.2rem,4.2vw,3.55rem)] leading-[1.07] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
            >
              Intelligence That Connects{' '}
              <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
                Possibilities.
              </span>
            </h2>
          </div>
          <p className="max-w-md text-[15.5px] leading-[1.7] text-[#435E55] dark:text-[#ADC7BD]">
            Temukan sumber daya yang relevan melalui analisis kebutuhan, pencocokan material, dan rekomendasi berbasis data.
          </p>
        </ScrollReveal>

        {/* Modern AI Workspace Panel */}
        <ScrollReveal delay={0.08} className="mt-8 sm:mt-12">
          <div className="overflow-hidden rounded-[24px] border border-[#064E3B]/10 bg-white/86 shadow-[0_24px_60px_rgba(5,36,27,0.07)] backdrop-blur-xl sm:rounded-[28px] sm:backdrop-blur-2xl dark:border-[#A7F3D0]/14 dark:bg-[#0E261E]/86">
            {/* Workspace Top Bar: Scenario Tabs + Open Action */}
            <div className="flex flex-col justify-between gap-3 border-b border-[#064E3B]/10 px-4 py-4 sm:flex-row sm:items-center sm:gap-4 sm:px-9 sm:py-5 dark:border-[#A7F3D0]/12">
              <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#F1F6F3] p-1 dark:bg-[#122E24]">
                {AGENT_SCENARIOS.map((item) => {
                  const active = item.id === activeId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setActiveId(item.id)}
                      className={`min-h-[38px] whitespace-nowrap rounded-lg px-3.5 py-1.5 text-[12.5px] font-medium transition-colors ${
                        active
                          ? 'bg-white text-[#0B3025] shadow-sm dark:bg-[#1D483A] dark:text-[#EDF7F3]'
                          : 'text-[#4C685E] hover:text-[#0D261F] dark:text-[#9CBAB0] dark:hover:text-[#EDF7F3]'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onOpenAgent(scenario.prompt)}
                className="group inline-flex min-h-[42px] shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full bg-[#0A3D30] px-5 py-2 text-[13px] font-semibold text-white transition-colors hover:bg-[#0D503F] dark:bg-[#6EE7B7] dark:text-[#05231B] dark:hover:bg-[#8CF0C8]"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Jalankan di AI Agent</span>
                <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover:translate-x-0.5" />
              </button>
            </div>

            {/* Interactive SVG Data Mapping + Structured Flow */}
            <div className="grid lg:grid-cols-12">
              {/* Left: Live Conceptual Node Flow Diagram */}
              <div className="border-b border-[#064E3B]/10 p-4 sm:p-9 lg:col-span-7 lg:border-r lg:border-b-0 dark:border-[#A7F3D0]/12">
                <p className="text-[12px] font-medium text-[#547066] dark:text-[#96B5AA]">
                  Contoh pertanyaan pengguna
                </p>
                <p className="mt-2.5 font-serif text-[clamp(1.35rem,2.3vw,1.7rem)] leading-[1.35] text-[#0D261F] dark:text-[#EEF7F3]">
                  “{scenario.prompt}”
                </p>

                {/* Animated Hairline Signal Flow SVG */}
                <div className="mt-8 overflow-x-auto">
                  <svg
                    viewBox="0 0 640 164"
                    className="h-auto w-full min-w-[460px]"
                    role="img"
                    aria-label="Diagram alur pemetaan data AI Second Life dari kebutuhan pengguna ke rekomendasi"
                  >
                    <defs>
                      <linearGradient id="slFlowLine" x1="0%" y1="0%" x2="100%" y2="0%">
                        <stop offset="0%" stopColor="#0C6A50" stopOpacity="0.25" />
                        <stop offset="50%" stopColor="#0C6A50" stopOpacity="0.95" />
                        <stop offset="100%" stopColor="#0C6A50" stopOpacity="0.25" />
                      </linearGradient>
                    </defs>

                    {/* Connecting Bezier Curves */}
                    <path
                      d="M 118 82 C 165 82, 175 40, 224 40 M 118 82 C 165 82, 175 82, 224 82 M 118 82 C 165 82, 175 124, 224 124"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.18"
                      strokeWidth="1.25"
                      className="text-[#0A3D30] dark:text-[#6EE7B7]"
                    />
                    <path
                      d="M 358 40 C 400 40, 412 82, 456 82 M 358 82 C 400 82, 412 82, 456 82 M 358 124 C 400 124, 412 82, 456 82"
                      fill="none"
                      stroke="currentColor"
                      strokeOpacity="0.18"
                      strokeWidth="1.25"
                      className="text-[#0A3D30] dark:text-[#6EE7B7]"
                    />

                    {/* Subtle Animated Data Traversal */}
                    {!prefersReduced && (
                      <>
                        <motion.path
                          d="M 118 82 C 165 82, 175 82, 224 82"
                          fill="none"
                          stroke="url(#slFlowLine)"
                          strokeWidth="2"
                          initial={{ pathLength: 0, opacity: 0.2 }}
                          animate={{ pathLength: [0, 1, 1], opacity: [0.2, 1, 0.2] }}
                          transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
                        />
                        <motion.path
                          d="M 358 82 C 400 82, 412 82, 456 82"
                          fill="none"
                          stroke="url(#slFlowLine)"
                          strokeWidth="2"
                          initial={{ pathLength: 0, opacity: 0.2 }}
                          animate={{ pathLength: [0, 1, 1], opacity: [0.2, 1, 0.2] }}
                          transition={{ duration: 2.8, delay: 0.9, repeat: Infinity, ease: 'easeInOut' }}
                        />
                      </>
                    )}

                    {/* Node 1: Need */}
                    <g>
                      <rect
                        x="10"
                        y="56"
                        width="108"
                        height="52"
                        rx="12"
                        className="fill-[#F3F8F5] stroke-[#0C6A50]/35 dark:fill-[#133227] dark:stroke-[#6EE7B7]/40"
                      />
                      <text x="64" y="79" textAnchor="middle" fontSize="11.5" fontWeight="600" className="fill-[#0D261F] dark:fill-[#EDF7F3]">
                        Kebutuhan
                      </text>
                      <text x="64" y="95" textAnchor="middle" fontSize="9.5" className="fill-[#536E64] dark:fill-[#95B4A9]">
                        Input bahasa alami
                      </text>
                    </g>

                    {/* Column 2: Attribute Parsing */}
                    {[
                      { y: 20, label: 'Jenis & Warna' },
                      { y: 62, label: 'Kondisi & Jumlah' },
                      { y: 104, label: 'Lokasi Wilayah' },
                    ].map((node, idx) => (
                      <g key={node.label}>
                        <rect
                          x="224"
                          y={node.y}
                          width="134"
                          height="40"
                          rx="10"
                          className={`transition-colors ${
                            activeStep === 1
                              ? 'fill-[#E2F2EA] stroke-[#0C6A50] dark:fill-[#1A4234] dark:stroke-[#6EE7B7]'
                              : 'fill-white stroke-[#064E3B]/16 dark:fill-[#0F2A21] dark:stroke-[#A7F3D0]/20'
                          }`}
                        />
                        <text x="291" y={node.y + 24} textAnchor="middle" fontSize="10.8" fontWeight="500" className="fill-[#133227] dark:fill-[#E6F3EE]">
                          {idx + 1}. {node.label}
                        </text>
                      </g>
                    ))}

                    {/* Node 3: Matching Output */}
                    <g>
                      <rect
                        x="456"
                        y="46"
                        width="174"
                        height="72"
                        rx="14"
                        className="fill-[#0A3D30] dark:fill-[#1B5744]"
                      />
                      <text x="543" y="75" textAnchor="middle" fontSize="11.5" fontWeight="600" fill="#FFFFFF">
                        Hasil Rekomendasi
                      </text>
                      <text x="543" y="93" textAnchor="middle" fontSize="9.5" fill="#D1FAE5">
                        Compatibility · Distance
                      </text>
                      <text x="543" y="106" textAnchor="middle" fontSize="9" fill="#B5E8D1">
                        Data langsung dari database
                      </text>
                    </g>
                  </svg>
                </div>

                {/* Extracted Attributes Inline List (no pill clutter) */}
                <div className="mt-6 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-t border-[#064E3B]/8 pt-5 text-[12.5px] text-[#456057] dark:border-[#A7F3D0]/10 dark:text-[#A4C1B6]">
                  {scenario.attributes.map((attr, i) => (
                    <span key={attr} className="inline-flex items-center gap-3">
                      <span>{attr}</span>
                      {i < scenario.attributes.length - 1 && (
                        <span aria-hidden="true" className="text-[#064E3B]/28 dark:text-[#A7F3D0]/28">·</span>
                      )}
                    </span>
                  ))}
                </div>
                <p className="mt-2.5 text-[13px] leading-[1.6] text-[#557067] dark:text-[#8FB0A5]">
                  {scenario.reasonNote}
                </p>
              </div>

              {/* Right: 4-Step Editorial Pipeline */}
              <div className="p-6 sm:p-9 lg:col-span-5">
                <p className="text-[12px] font-medium text-[#547066] dark:text-[#96B5AA]">
                  Tahapan kerja sistem
                </p>
                <ol className="mt-4 divide-y divide-[#064E3B]/10 dark:divide-[#A7F3D0]/12">
                  {AI_PROCESS_STEPS.map((step, idx) => {
                    const selected = activeStep === idx;
                    return (
                      <li key={step.num}>
                        <button
                          type="button"
                          onClick={() => setActiveStep(idx)}
                          onMouseEnter={() => setActiveStep(idx)}
                          className="group flex w-full items-start gap-4 py-4 text-left transition-colors"
                        >
                          <span
                            className={`mt-0.5 font-mono text-[12px] font-semibold tabular-nums transition-colors ${
                              selected
                                ? 'text-[#0C6A50] dark:text-[#6EE7B7]'
                                : 'text-[#738D83] dark:text-[#6E8F83]'
                            }`}
                          >
                            {step.num}
                          </span>
                          <span className="flex-1">
                            <span
                              className={`block text-[15px] font-semibold transition-colors ${
                                selected
                                  ? 'text-[#0A3126] dark:text-[#F0F9F5]'
                                  : 'text-[#28473D] group-hover:text-[#0A3126] dark:text-[#BFD5CC] dark:group-hover:text-[#F0F9F5]'
                              }`}
                            >
                              {step.title}
                            </span>
                            <span className="mt-1 block text-[13.5px] leading-[1.6] text-[#516C62] dark:text-[#99B8AD]">
                              {step.desc}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          </div>
        </ScrollReveal>

        {/* Quiet 5-Capability Index Row */}
        <ScrollReveal delay={0.14} className="mt-10 grid gap-x-8 gap-y-6 border-t border-[#064E3B]/12 pt-8 sm:grid-cols-2 lg:grid-cols-5 dark:border-[#A7F3D0]/14">
          {AI_CAPABILITIES.map((cap) => (
            <div key={cap.name}>
              <h3 className="text-[13.5px] font-semibold text-[#0D261F] dark:text-[#EDF7F3]">
                {cap.name}
              </h3>
              <p className="mt-1.5 text-[12.5px] leading-[1.6] text-[#526D63] dark:text-[#96B5AA]">
                {cap.desc}
              </p>
            </div>
          ))}
        </ScrollReveal>
      </div>
    </section>
  );
}

interface SmartMatchingFlowProps {
  onOpenTab: (tab: string) => void;
}

export function SmartMatchingFlow({ onOpenTab }: SmartMatchingFlowProps) {
  const prefersReduced = useReducedMotion();

  const components = [
    {
      key: 'materialType',
      label: 'Material Type',
      weightPct: Math.round(DEFAULT_COMPATIBILITY_WEIGHTS.materialType * 100),
      barClass: 'bg-[#0A3D30] dark:bg-[#34D399]',
      detail: 'Keselarasan jenis serat dan kategori material.',
    },
    {
      key: 'color',
      label: 'Color',
      weightPct: Math.round(DEFAULT_COMPATIBILITY_WEIGHTS.color * 100),
      barClass: 'bg-[#17675F] dark:bg-[#10B981]',
      detail: 'Kesesuaian kelompok warna terhadap kebutuhan produksi.',
    },
    {
      key: 'quantity',
      label: 'Quantity',
      weightPct: Math.round(DEFAULT_COMPATIBILITY_WEIGHTS.quantity * 100),
      barClass: 'bg-[#3C8E7D] dark:bg-[#6EE7B7]',
      detail: 'Kecukupan jumlah berdasarkan rasio stok tersedia.',
    },
    {
      key: 'condition',
      label: 'Condition',
      weightPct: Math.round(DEFAULT_COMPATIBILITY_WEIGHTS.condition * 100),
      barClass: 'bg-[#7BB7A6] dark:bg-[#A7F3D0]',
      detail: 'Kelayakan kondisi dan kebersihan material.',
    },
  ] as const;

  return (
    <section
      aria-labelledby="smart-matching-heading"
      className="relative mx-auto w-full max-w-7xl px-5 py-20 sm:px-8 sm:py-28 lg:px-10"
    >
      <ScrollReveal className="flex flex-col justify-between gap-6 md:flex-row md:items-end">
        <div className="max-w-2xl">
          <p className="text-[12px] font-medium tracking-[0.06em] text-[#0C6A50] dark:text-[#6EE7B7]">
            Smart Matching
          </p>
          <h2
            id="smart-matching-heading"
            className="mt-3 font-serif text-[clamp(2.2rem,4.2vw,3.55rem)] leading-[1.07] font-medium tracking-[-0.02em] text-[#0D261F] [text-wrap:balance] dark:text-[#EEF7F3]"
          >
            Find the Right Match.{' '}
            <span className="italic font-normal text-[#17675F] dark:text-[#6EE7B7]">
              Make Better Decisions.
            </span>
          </h2>
        </div>
        <p className="max-w-md text-[15.5px] leading-[1.7] text-[#435E55] dark:text-[#ADC7BD]">
          Setiap rekomendasi didukung analisis kecocokan agar pengguna dapat mempertimbangkan pilihan secara lebih terarah.
        </p>
      </ScrollReveal>

      <div className="mt-12 grid gap-8 lg:grid-cols-12">
        {/* Left: Compatibility Score Real Weight Composition */}
        <ScrollReveal className="lg:col-span-8">
          <div className="h-full rounded-[28px] border border-[#064E3B]/10 bg-white/86 p-6 shadow-[0_18px_46px_rgba(5,36,27,0.05)] sm:p-9 dark:border-[#A7F3D0]/14 dark:bg-[#0D231C]/86">
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <h3 className="font-serif text-[26px] leading-tight text-[#0D261F] dark:text-[#EEF7F3]">
                  Compatibility Score
                </h3>
                <p className="mt-1.5 text-[13.5px] text-[#526D63] dark:text-[#98B7AC]">
                  Distribusi bobot aktual dari mesin pencocokan SECOND LIFE (total 100%).
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenTab('compatibility')}
                className="inline-flex items-center gap-1.5 border-b border-[#0A3D30] pb-0.5 text-[13px] font-semibold text-[#0A3D30] transition-colors hover:border-[#0C6A50] hover:text-[#0C6A50] dark:border-[#6EE7B7] dark:text-[#6EE7B7]"
              >
                <span>Buka Compatibility Check</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Proportional Stacked Composition Bar */}
            <div
              className="mt-8 flex h-4 w-full overflow-hidden rounded-full bg-[#EAF2EE] dark:bg-[#132F25]"
              role="img"
              aria-label="Proporsi bobot Compatibility Score: Material Type 30%, Color 25%, Quantity 25%, Condition 20%"
            >
              {components.map((comp, i) => (
                <motion.div
                  key={comp.key}
                  initial={prefersReduced ? { scaleX: 1 } : { scaleX: 0 }}
                  whileInView={{ scaleX: 1 }}
                  viewport={{ once: true, amount: 0.4 }}
                  transition={{ duration: 0.65, delay: i * 0.08, ease: SL_EASE }}
                  style={{ width: `${comp.weightPct}%`, transformOrigin: 'left center' }}
                  className={`${comp.barClass} ${i < components.length - 1 ? 'border-r border-white/60 dark:border-[#0D231C]' : ''}`}
                />
              ))}
            </div>

            {/* 4 Component Rows */}
            <div className="mt-8 grid gap-x-8 gap-y-6 sm:grid-cols-2">
              {components.map((comp) => (
                <div key={comp.key} className="border-t border-[#064E3B]/10 pt-4 dark:border-[#A7F3D0]/12">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-2.5 text-[14px] font-semibold text-[#0F2A22] dark:text-[#EAF5F0]">
                      <span className={`h-2.5 w-2.5 rounded-sm ${comp.barClass}`} aria-hidden="true" />
                      {comp.label}
                    </span>
                    <span className="font-mono text-[16px] font-semibold text-[#0C6A50] tabular-nums dark:text-[#6EE7B7]">
                      {comp.weightPct}%
                    </span>
                  </div>
                  <p className="mt-1.5 text-[13px] leading-[1.6] text-[#526D63] dark:text-[#98B7AC]">
                    {comp.detail}
                  </p>
                </div>
              ))}
            </div>

            {/* Real Backend Score Tiers */}
            <div className="mt-8 border-t border-[#064E3B]/10 pt-6 dark:border-[#A7F3D0]/12">
              <p className="text-[12px] font-medium text-[#547066] dark:text-[#96B5AA]">
                Klasifikasi hasil pencocokan
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-[12.5px] text-[#28473D] tabular-nums dark:text-[#C5DBD2]">
                {SCORE_TIERS.map((tier, idx) => {
                  const range =
                    tier.min === 90
                      ? '90–100'
                      : tier.min === 75
                        ? '75–89'
                        : tier.min === 60
                          ? '60–74'
                          : '< 60';
                  return (
                    <span key={tier.key} className="inline-flex items-center gap-2">
                      <span className="font-semibold text-[#0D261F] dark:text-[#EEF7F3]">
                        {tier.label}
                      </span>
                      <span className="font-mono text-[#567168] dark:text-[#95B4A9]">
                        {range}
                      </span>
                      {idx < SCORE_TIERS.length - 1 && (
                        <span aria-hidden="true" className="ml-2 text-[#064E3B]/20 dark:text-[#A7F3D0]/20">
                          |
                        </span>
                      )}
                    </span>
                  );
                })}
              </div>
              <p className="mt-3 text-[12px] leading-[1.6] text-[#5B756C] dark:text-[#8FB0A5]">
                Prinsip transparansi data: atribut yang belum lengkap tidak pernah dianggap cocok 100%, melainkan dihitung 0 dan ditandai sebagai “Data belum tersedia”.
              </p>
            </div>
          </div>
        </ScrollReveal>

        {/* Right: Separate Supporting Panel for Smart Distance */}
        <ScrollReveal delay={0.1} className="lg:col-span-4">
          <div className="flex h-full flex-col justify-between rounded-[28px] border border-[#064E3B]/10 bg-[#F2F7F4] p-6 sm:p-8 dark:border-[#A7F3D0]/14 dark:bg-[#0B201A]">
            <div>
              <div className="flex items-center gap-2 text-[#0C6A50] dark:text-[#6EE7B7]">
                <MapPin className="h-4 w-4" strokeWidth={1.8} />
                <span className="text-[12px] font-medium">Informasi pendukung terpisah</span>
              </div>

              <h3 className="mt-4 font-serif text-[26px] leading-tight text-[#0D261F] dark:text-[#EEF7F3]">
                Smart Distance
              </h3>
              <p className="mt-3 text-[14px] leading-[1.7] text-[#456057] dark:text-[#A8C4BA]">
                Menghitung estimasi jarak garis lurus antar titik wilayah (formula geografis Haversine) di seluruh Indonesia saat koordinat tersedia.
              </p>

              {/* Calm Abstract Concentric Distance Diagram */}
              <div className="my-7 flex items-center justify-center py-2">
                <svg
                  viewBox="0 0 220 120"
                  className="h-auto w-full max-w-[220px]"
                  role="img"
                  aria-label="Ilustrasi radius perhitungan jarak Smart Distance antar titik wilayah"
                >
                  <circle cx="110" cy="60" r="52" fill="none" stroke="currentColor" strokeOpacity="0.14" strokeDasharray="3 4" className="text-[#0A3D30] dark:text-[#6EE7B7]" />
                  <circle cx="110" cy="60" r="34" fill="none" stroke="currentColor" strokeOpacity="0.24" className="text-[#0A3D30] dark:text-[#6EE7B7]" />
                  <line x1="68" y1="74" x2="150" y2="46" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" className="text-[#0C6A50] dark:text-[#6EE7B7]" />
                  <circle cx="68" cy="74" r="5" className="fill-[#0A3D30] dark:fill-[#6EE7B7]" />
                  <circle cx="150" cy="46" r="5" className="fill-white stroke-[#0C6A50] stroke-[2] dark:fill-[#0B201A] dark:stroke-[#6EE7B7]" />
                  <text x="58" y="94" fontSize="9.5" textAnchor="middle" className="fill-[#48635A] dark:fill-[#9FBDB2]">Kebutuhan</text>
                  <text x="160" y="34" fontSize="9.5" textAnchor="middle" className="fill-[#48635A] dark:fill-[#9FBDB2]">Supplier</text>
                </svg>
              </div>

              <p className="text-[13px] leading-[1.66] text-[#516C62] dark:text-[#96B5AA]">
                Ditampilkan berdampingan dengan Compatibility Score — bukan dicampur ke dalam persentase bobot — agar keputusan efisiensi pengiriman tetap jernih.
              </p>
            </div>

            <div className="mt-7 border-t border-[#064E3B]/10 pt-5 dark:border-[#A7F3D0]/12">
              <button
                type="button"
                onClick={() => onOpenTab('intelligence')}
                className="inline-flex items-center gap-2 text-[13.5px] font-semibold text-[#0A3D30] transition-colors hover:text-[#0C6A50] dark:text-[#6EE7B7]"
              >
                <Compass className="h-4 w-4" />
                <span>Lihat Pusat Analisis</span>
              </button>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
