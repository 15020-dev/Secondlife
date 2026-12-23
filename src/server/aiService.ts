import {
  callDeepSeekChat,
  DEFAULT_DEEPSEEK_MODEL,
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
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<MaterialAnalysisOutput> {
  const cfg = getDeepSeekConfig();
  if (!cfg) {
    throw new Error(
      'DEEPSEEK_API_KEY belum dikonfigurasi pada server. Fitur konvensional (inventaris, pencocokan deterministik, agregasi, persetujuan, dan pelacakan) tetap berjalan normal.',
    );
  }

  const hasImage = Boolean(params.imageBase64 && params.imageMimeType);

  const systemInstruction = `Anda adalah modul Analisis Material AI pada platform SECOND LIFE — Material Rescue Agent.
Tugas Anda: membantu identifikasi awal material berdasarkan metadata/deskripsi dalam Bahasa Indonesia yang jelas, objektif, dan jujur.

Aturan ketat:
1. Hasil ini HANYA berupa identifikasi awal berbasis data teks/metadata, bukan kepastian laboratorium.
2. JANGAN menyatakan komposisi serat atau jenis polimer sebagai fakta pasti.
3. JANGAN menyatakan kualitas atau kebersihan sudah terverifikasi.
4. Jelaskan informasi yang masih kurang dan perlu dikonfirmasi oleh manusia.
5. Model DeepSeek saat ini hanya memproses teks/metadata (tidak mengamati piksel foto mentah). Jika ada foto terlampir, sebutkan dengan jujur bahwa verifikasi visual tetap perlu dilakukan manusia.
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
      ? 'Pengguna melampirkan foto, namun model DeepSeek hanya memproses metadata/deskripsi teks. Cantumkan kebutuhan pemeriksaan foto manual oleh pemilik pada missingInfo.'
      : 'Tidak ada foto yang dilampirkan; cantumkan saran melampirkan foto asli pada missingInfo.'
  }`;

  const result = await callDeepSeekChat({
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: textPrompt },
    ],
    temperature: 0.2,
    responseFormatJson: true,
    timeoutMs: 25_000,
  });

  if (!result.content) {
    throw new Error('Model DeepSeek tidak mengembalikan keluaran analisis. Silakan coba lagi.');
  }

  let parsed: Partial<Omit<MaterialAnalysisOutput, 'thinkingSummary' | 'modelUsed'>>;
  try {
    parsed = JSON.parse(result.content);
  } catch {
    throw new Error('Format hasil analisis DeepSeek tidak dapat dibaca. Silakan ulangi analisis.');
  }

  const missingInfo = Array.isArray(parsed.missingInfo)
    ? parsed.missingInfo.map(String)
    : [];
  if (hasImage && !missingInfo.some((m) => m.toLowerCase().includes('foto') || m.toLowerCase().includes('visual'))) {
    missingInfo.unshift(
      'Foto dilampirkan, namun analisis DeepSeek berbasis teks/metadata — harap verifikasi visual secara langsung.',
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
      'Hasil ini bersifat identifikasi awal berbasis metadata menggunakan DeepSeek dan wajib dikonfirmasi oleh pemilik material.',
    thinkingSummary: result.reasoningContent,
    modelUsed: result.model || cfg.model,
  };
}
