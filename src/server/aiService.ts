import {
  callDeepSeekChat,
  DEFAULT_DEEPSEEK_MODEL,
  extractJsonObject,
  getDeepSeekConfig,
} from './agent/adapter.ts';

export const DEFAULT_AI_MODEL = process.env['DEEPSEEK_MODEL']?.trim() || DEFAULT_DEEPSEEK_MODEL;

export function isAiProviderConfigured(): boolean {
  return getDeepSeekConfig() !== null;
}

export interface MaterialAnalysisOutput {
  predictedCategory: string;
  predictedType: string;
  visualCharacteristics: string;
  estimatedCondition: string;
  recommendations: string[];
  confidence: string;
  missingInfo: string[];
  verificationNotes: string;
  thinkingSummary: string;
  modelUsed: string;
  usedLlm?: boolean;
  fallbackReason?: 'no_api_key' | 'timeout' | 'llm_error' | null;
}

function buildLocalMaterialAnalysisFallback(params: {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  color: string;
  condition: string;
  cleanliness: string;
  description: string;
  hasImage: boolean;
  reason: 'no_api_key' | 'timeout' | 'llm_error';
}): MaterialAnalysisOutput {
  const hay = `${params.name} ${params.category} ${params.description}`.toLowerCase();
  let predictedType = 'Material campuran (perlu verifikasi)';
  let recommendations = [
    'Tinjau ulang jenis dan ukuran potongan secara manual sebelum dipublikasikan.',
    'Kelompokkan berdasarkan kondisi & kebersihan agar lebih mudah dicocokkan UMKM.',
    'Tawarkan ke pengrajin lokal atau studio upcycling di sekitar wilayahmu.',
  ];

  if (/(katun|cotton|kain|perca|linen|denim|tenun|batik|poliester|tekstil|baju|kaos)/.test(hay)) {
    predictedType = /(denim|jeans)/.test(hay)
      ? 'Kain/perca denim (perkiraan berbasis teks)'
      : /(linen)/.test(hay)
        ? 'Kain/perca linen (perkiraan berbasis teks)'
        : /(tenun|batik)/.test(hay)
          ? 'Kain tenun/batik (perkiraan berbasis teks)'
          : /(katun|cotton)/.test(hay)
            ? 'Kain/perca katun (perkiraan berbasis teks)'
            : 'Material tekstil/kain (perkiraan berbasis teks)';
    recommendations = [
      'Patchwork, pouch, atau tote bag dari potongan kain bersih.',
      'Aksesoris tekstil kecil (scrunchie, gantungan kunci, pelapis dompet).',
      'Gabungkan dengan stok sejenis dari pemilik lain bila ukuran potongan kecil.',
    ];
  } else if (/(kardus|kertas|koran|karton|box)/.test(hay)) {
    predictedType = 'Kertas / kardus (perkiraan berbasis teks)';
    recommendations = [
      'Kemasan ulang pengiriman barang UMKM selama masih kering & utuh.',
      'Bahan kerajinan/maket atau lapisan pelindung paket.',
      'Setor ke mitra daur ulang kertas kering jika banyak lipatan/robekan.',
    ];
  } else if (/(organik|kompos|sisa makan|sayur|buah|roti|kopi)/.test(hay)) {
    predictedType = 'Bahan pangan / organik (wajib pisahkan layak konsumsi vs kompos)';
    recommendations = [
      'Pastikan label layak konsumsi vs khusus kompos dipisahkan secara tegas.',
      'Salurkan pangan layak hanya bila kemasan rapat & tanggal aman jelas.',
      'Arahkan sisa organik non-konsumsi ke pengolahan kompos lokal.',
    ];
  } else if (/(jasa|jahit|perbaikan|repair|angkutan|servis)/.test(hay)) {
    predictedType = 'Layanan / mitra jasa (perkiraan berbasis teks)';
    recommendations = [
      'Cantumkan jenis keahlian, kapasitas slot, dan estimasi jadwal layanan.',
      'Pastikan wilayah operasional tertera jelas tanpa alamat privat.',
      'Tunggu peninjauan tim pengelola sebelum status mitra tampil terverifikasi.',
    ];
  }

  const missingInfo: string[] = [];
  if (params.hasImage) {
    missingInfo.push(
      'Foto terlampir, namun analisis ini berjalan dengan aturan lokal berbasis teks/metadata — harap periksa foto secara manual.',
    );
  } else {
    missingInfo.push('Belum ada foto terlampir; tambahkan foto asli agar pembeli/UMKM lebih yakin.');
  }
  if (!params.description.trim()) {
    missingInfo.push('Deskripsi tambahan masih kosong (ukuran potongan, cacat kecil, atau komposisi bahan).');
  }

  const reasonNote =
    params.reason === 'timeout'
      ? 'Layanan analisis AI merespons terlalu lambat, sehingga digunakan identifikasi awal berbasis aturan lokal.'
      : params.reason === 'no_api_key'
        ? 'Layanan analisis AI belum aktif di server, sehingga digunakan identifikasi awal berbasis aturan lokal.'
        : 'Layanan analisis AI sedang terkendala sementara, sehingga digunakan identifikasi awal berbasis aturan lokal.';

  return {
    predictedCategory: params.category,
    predictedType,
    visualCharacteristics: `Perkiraan awal dari metadata: ${params.name}, warna ${params.color}, jumlah ${params.quantity} ${params.unit}, kebersihan ${params.cleanliness}.`,
    estimatedCondition: params.condition,
    recommendations,
    confidence: 'Rendah–Sedang (aturan lokal berbasis teks)',
    missingInfo,
    verificationNotes: `${reasonNote} Wajib periksa kembali sebelum menyimpan.`,
    thinkingSummary: '',
    modelUsed: 'rule-based-local',
    usedLlm: false,
    fallbackReason: params.reason,
  };
}

export async function analyzeMaterialWithAI(params: {
  name: string;
  category: string;
  quantity: number;
  unit: string;
  color: string;
  condition: string;
  cleanliness: string;
  description: string;
  hasImage?: boolean;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<MaterialAnalysisOutput> {
  const hasImage = Boolean(params.hasImage || (params.imageBase64 && params.imageMimeType));
  const cfg = getDeepSeekConfig();
  if (!cfg) {
    return buildLocalMaterialAnalysisFallback({ ...params, hasImage, reason: 'no_api_key' });
  }

  const systemInstruction = `Anda adalah modul Analisis Material AI pada platform SECOND LIFE.
Tugas Anda: membantu identifikasi awal material berdasarkan metadata/deskripsi dalam Bahasa Indonesia yang jelas, objektif, dan jujur.

Aturan ketat:
1. Hasil ini HANYA berupa identifikasi awal berbasis data teks/metadata, bukan kepastian laboratorium.
2. JANGAN menyatakan komposisi serat atau jenis polimer sebagai fakta pasti.
3. JANGAN menyatakan kualitas atau kebersihan sudah terverifikasi.
4. Jelaskan informasi yang masih kurang dan perlu dikonfirmasi oleh manusia.
5. Jangan pernah menyebutkan nama model, provider, atau API eksternal apa pun. Analisis saat ini memproses teks/metadata (tidak mengamati piksel foto mentah). Jika ada foto terlampir, sebutkan dengan jujur bahwa verifikasi visual tetap perlu dilakukan secara langsung.
6. Selalu gunakan Bahasa Indonesia profesional. Hindari hiperbola.
7. Berikan 3 sampai 4 rekomendasi jalur pemanfaatan yang realistis (contoh: patchwork, pouch, tote bag, aksesoris tekstil).
8. WAJIB balas HANYA dalam format JSON valid dengan kunci:
   - predictedCategory (string)
   - predictedType (string)
   - visualCharacteristics (string)
   - estimatedCondition (string)
   - recommendations (array of string)
   - confidence (string)
   - missingInfo (array of string)
   - verificationNotes (string)`;

  const textPrompt = `Analisis data awal material berikut:
- Nama material: ${params.name}
- Kategori input pengguna: ${params.category}
- Perkiraan jumlah: ${params.quantity} ${params.unit}
- Warna: ${params.color}
- Kondisi input: ${params.condition}
- Kebersihan input: ${params.cleanliness}
- Deskripsi tambahan: ${params.description || '(tidak ada)'}
- Status foto: ${
    hasImage
      ? 'Pengguna melampirkan foto, namun analisis awal hanya memproses metadata/deskripsi teks. Cantumkan kebutuhan pemeriksaan foto manual oleh pemilik pada missingInfo.'
      : 'Tidak ada foto yang dilampirkan; cantumkan saran melampirkan foto asli pada missingInfo.'
  }`;

  try {
    const result = await callDeepSeekChat({
      messages: [
        { role: 'system', content: systemInstruction },
        { role: 'user', content: textPrompt },
      ],
      temperature: 0.2,
      responseFormatJson: true,
      timeoutMs: 9_000,
      maxRetries: 0,
      maxQueueWaitMs: 1_500,
    });

    if (!result.content) {
      return buildLocalMaterialAnalysisFallback({ ...params, hasImage, reason: 'llm_error' });
    }

    const parsed = extractJsonObject<Partial<Omit<MaterialAnalysisOutput, 'thinkingSummary' | 'modelUsed'>>>(
      result.content,
    );

    const missingInfo = Array.isArray(parsed.missingInfo)
      ? parsed.missingInfo.map(String)
      : [];
    if (hasImage && !missingInfo.some((m) => m.toLowerCase().includes('foto') || m.toLowerCase().includes('visual'))) {
      missingInfo.unshift(
        'Foto dilampirkan, namun analisis awal berbasis teks/metadata — harap verifikasi visual secara langsung.',
      );
    }

    return {
      predictedCategory: parsed.predictedCategory || params.category,
      predictedType: parsed.predictedType || 'Belum dapat dipastikan',
      visualCharacteristics:
        parsed.visualCharacteristics ||
        'Analisis berbasis deskripsi dan metadata (tanpa inspeksi visual piksel).',
      estimatedCondition: parsed.estimatedCondition || params.condition,
      recommendations: Array.isArray(parsed.recommendations)
        ? parsed.recommendations.map(String).slice(0, 5)
        : [],
      confidence: parsed.confidence || 'Sedang (berbasis teks/metadata)',
      missingInfo,
      verificationNotes:
        parsed.verificationNotes ||
        'Hasil ini bersifat identifikasi awal berbasis metadata oleh SECOND LIFE AI dan wajib dikonfirmasi oleh pemilik material.',
      thinkingSummary: result.reasoningContent,
      modelUsed: result.model || cfg.model,
      usedLlm: true,
      fallbackReason: null,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const isTimeout = /timeout|timed out|abort/i.test(msg);
    console.warn(`[ai/analyze-material] fallback=${isTimeout ? 'timeout' : 'llm_error'}: ${msg}`);
    return buildLocalMaterialAnalysisFallback({
      ...params,
      hasImage,
      reason: isTimeout ? 'timeout' : 'llm_error',
    });
  }
}
