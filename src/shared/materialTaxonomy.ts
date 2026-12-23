import type { ListingGroup } from './constants.ts';

export type MaterialGroupKey =
  | 'PLASTIK'
  | 'KERTAS'
  | 'LOGAM'
  | 'KACA'
  | 'TEKSTIL'
  | 'KAYU'
  | 'ELEKTRONIK'
  | 'ORGANIK'
  | 'KARET'
  | 'RUMAH_TANGGA'
  | 'LAINNYA'
  | 'UNKNOWN';

export type SortingClassKey =
  | 'REUSABLE'
  | 'REPAIRABLE'
  | 'UPCYCLABLE'
  | 'RECYCLABLE'
  | 'ORGANIC_PROCESSING'
  | 'SPECIAL_HANDLING'
  | 'NEEDS_VERIFICATION';

export type AnalysisMethod = 'image' | 'text' | 'manual' | 'mixed';

export type ContaminationLevel = 'none' | 'low' | 'medium' | 'high' | 'unknown';
export type DamageLevel = 'none' | 'light' | 'moderate' | 'heavy' | 'mixed' | 'unknown';

export interface MaterialGroupDefinition {
  key: MaterialGroupKey;
  label: string;
  listingGroup: ListingGroup;
  description: string;
  subcategories: string[];
  colorBg: string;
  colorText: string;
  keywords: string[];
  defaultSafetyNote?: string;
}

export const MATERIAL_TAXONOMY_GROUPS: MaterialGroupDefinition[] = [
  {
    key: 'PLASTIK',
    label: 'Plastik',
    listingGroup: 'ITEMS',
    description: 'Kemasan, wadah, dan produk polimer. Jenis polimer berbeda tidak boleh dicampur otomatis.',
    subcategories: [
      'PET',
      'HDPE',
      'PVC',
      'LDPE',
      'PP',
      'PS',
      'Plastik campuran',
      'Plastik belum diketahui',
    ],
    colorBg: '#D5ECE7',
    colorText: '#111111',
    keywords: ['plastik', 'botol plastik', 'pet', 'hdpe', 'pvc', 'ldpe', 'pp', 'ps', 'gelas plastik', 'jerigen', 'ember', 'kresek', 'polimer', 'styrofoam', 'tupperware'],
  },
  {
    key: 'KERTAS',
    label: 'Kertas & Kardus',
    listingGroup: 'ITEMS',
    description: 'Kertas, kardus, dan karton. Kondisi kering dan basah wajib dipisahkan.',
    subcategories: [
      'Kardus',
      'Karton',
      'Kertas putih',
      'Kertas koran',
      'Kertas majalah',
      'Kertas kemasan',
      'Kertas berlapis',
      'Kertas campuran',
    ],
    colorBg: '#E8D1A9',
    colorText: '#111111',
    keywords: ['kardus', 'karton', 'kertas', 'koran', 'majalah', 'buku', 'box', 'kotak', 'dus', 'kertas putih', 'kertas kemasan', 'kraft'],
  },
  {
    key: 'LOGAM',
    label: 'Logam',
    listingGroup: 'ITEMS',
    description: 'Aluminium, besi, baja, tembaga, kuningan, dan logam campuran.',
    subcategories: [
      'Aluminium',
      'Besi',
      'Baja',
      'Tembaga',
      'Kuningan',
      'Logam campuran',
    ],
    colorBg: '#CBDAD7',
    colorText: '#111111',
    keywords: ['logam', 'besi', 'aluminium', 'alumunium', 'kaleng', 'baja', 'tembaga', 'kuningan', 'seng', 'metal', 'paku', 'pipa besi'],
  },
  {
    key: 'KACA',
    label: 'Kaca',
    listingGroup: 'ITEMS',
    description: 'Botol kaca, stoples, dan kaca bening/berwarna. Kaca pecah wajib penanganan khusus.',
    subcategories: [
      'Botol kaca',
      'Stoples',
      'Kaca bening',
      'Kaca berwarna',
      'Kaca pecah',
      'Kaca khusus',
    ],
    colorBg: '#C8E6E0',
    colorText: '#111111',
    keywords: ['kaca', 'botol kaca', 'stoples', 'toples', 'beling', 'cermin', 'gelas kaca', 'jar', 'pecahan kaca'],
  },
  {
    key: 'TEKSTIL',
    label: 'Tekstil',
    listingGroup: 'ITEMS',
    description: 'Pakaian bekas, potongan kain, perca, denim, katun, dan serat tekstil.',
    subcategories: [
      'Katun',
      'Poliester',
      'Denim',
      'Wol',
      'Kain campuran',
      'Pakaian bekas',
      'Potongan kain',
      'Serat tekstil',
    ],
    colorBg: '#F2D2DC',
    colorText: '#111111',
    keywords: ['tekstil', 'kain', 'perca', 'baju', 'pakaian', 'kaos', 'kemeja', 'celana', 'denim', 'jeans', 'katun', 'poliester', 'wol', 'batik', 'linen', 'jahitan', 'konveksi', 'serat'],
  },
  {
    key: 'KAYU',
    label: 'Kayu',
    listingGroup: 'ITEMS',
    description: 'Kayu solid, palet, potongan kayu, serbuk kayu, papan olahan, dan furnitur kayu.',
    subcategories: [
      'Kayu solid',
      'Palet kayu',
      'Potongan kayu',
      'Serbuk kayu',
      'Papan olahan',
      'Furnitur bekas',
    ],
    colorBg: '#E6CFA8',
    colorText: '#111111',
    keywords: ['kayu', 'palet', 'papan', 'triplek', 'serbuk kayu', 'kaso', 'balok', 'plywood', 'mdf', 'kusen'],
  },
  {
    key: 'ELEKTRONIK',
    label: 'Elektronik',
    listingGroup: 'ITEMS',
    description: 'Perangkat, kabel, komponen, peralatan listrik, dan baterai (penanganan hati-hati).',
    subcategories: [
      'Kabel',
      'Perangkat elektronik',
      'Komponen elektronik',
      'Peralatan rumah tangga',
      'Baterai',
      'Aksesori elektronik',
    ],
    colorBg: '#F4DFC8',
    colorText: '#111111',
    keywords: ['elektronik', 'kabel', 'charger', 'baterai', 'aki', 'hp', 'laptop', 'komputer', 'pcb', 'lampu', 'led', 'neon', 'tv', 'kipas', 'rice cooker', 'blender', 'mesin', 'adaptor', 'powerbank'],
    defaultSafetyNote: 'Perangkat elektronik rusak dan baterai tidak boleh dibongkar sembarangan atau dicampur dengan sampah umum.',
  },
  {
    key: 'ORGANIK',
    label: 'Organik',
    listingGroup: 'FOOD',
    description: 'Sisa makanan, daun, ranting, limbah kebun, ampas kopi, dan sisa pertanian.',
    subcategories: [
      'Sisa makanan',
      'Daun',
      'Ranting',
      'Limbah kebun',
      'Ampas kopi',
      'Sisa pertanian',
    ],
    colorBg: '#DCEAD0',
    colorText: '#111111',
    keywords: ['organik', 'sisa makanan', 'makanan', 'daun', 'ranting', 'kebun', 'ampas kopi', 'kopi', 'kompos', 'kulit buah', 'sayur', 'pertanian', 'nasi', 'roti', 'pangan'],
  },
  {
    key: 'KARET',
    label: 'Karet',
    listingGroup: 'ITEMS',
    description: 'Karet alami, sintetis, ban bekas, dan potongan karet.',
    subcategories: [
      'Karet alami',
      'Karet sintetis',
      'Ban bekas',
      'Potongan karet',
    ],
    colorBg: '#D8DDD9',
    colorText: '#111111',
    keywords: ['karet', 'ban', 'ban bekas', 'selang karet', 'sol', 'rubber', 'lateks'],
  },
  {
    key: 'RUMAH_TANGGA',
    label: 'Barang Rumah Tangga',
    listingGroup: 'ITEMS',
    description: 'Furnitur, peralatan dapur, wadah, dekorasi, dan peralatan harian.',
    subcategories: [
      'Furnitur',
      'Peralatan dapur',
      'Wadah',
      'Dekorasi',
      'Peralatan lainnya',
    ],
    colorBg: '#EFE0E6',
    colorText: '#111111',
    keywords: ['furnitur', 'furniture', 'meja', 'kursi', 'lemari', 'rak', 'panci', 'wajan', 'piring', 'dapur', 'wadah', 'dekorasi', 'lampu hias', 'kasur', 'sofa', 'sepeda'],
  },
  {
    key: 'LAINNYA',
    label: 'Material Lainnya',
    listingGroup: 'ITEMS',
    description: 'Keramik, kulit, material komposit, bahan bangunan, dan material campuran.',
    subcategories: [
      'Keramik',
      'Kulit',
      'Material komposit',
      'Bahan bangunan',
      'Material campuran',
    ],
    colorBg: '#E6E4DC',
    colorText: '#111111',
    keywords: ['keramik', 'kulit', 'komposit', 'bangunan', 'semen', 'bata', 'genteng', 'ubin', 'campuran', 'gypsum'],
  },
  {
    key: 'UNKNOWN',
    label: 'Belum Diketahui / Perlu Verifikasi',
    listingGroup: 'ITEMS',
    description: 'Digunakan bila jenis material belum dapat dipastikan secara aman.',
    subcategories: ['Perlu pemeriksaan langsung', 'Komposisi belum jelas'],
    colorBg: '#FBE4E4',
    colorText: '#8F2424',
    keywords: [],
  },
];

export const MATERIAL_GROUP_MAP: Record<MaterialGroupKey, MaterialGroupDefinition> =
  MATERIAL_TAXONOMY_GROUPS.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<MaterialGroupKey, MaterialGroupDefinition>);

export interface SortingClassDefinition {
  key: SortingClassKey;
  label: string;
  shortLabel: string;
  description: string;
  bg: string;
  text: string;
  allowNormalDistribution: boolean;
}

export const SORTING_CLASSES: SortingClassDefinition[] = [
  {
    key: 'REUSABLE',
    label: 'REUSABLE',
    shortLabel: 'Siap Pakai Ulang',
    description: 'Barang masih layak digunakan kembali tanpa perbaikan besar.',
    bg: '#4A9684',
    text: '#FFFFFF',
    allowNormalDistribution: true,
  },
  {
    key: 'REPAIRABLE',
    label: 'REPAIRABLE',
    shortLabel: 'Bisa Diperbaiki',
    description: 'Masih berpotensi dipakai kembali setelah perbaikan ringan atau menengah.',
    bg: '#8DBAB3',
    text: '#111111',
    allowNormalDistribution: true,
  },
  {
    key: 'UPCYCLABLE',
    label: 'UPCYCLABLE',
    shortLabel: 'Potensi Upcycle',
    description: 'Berpotensi diubah menjadi barang atau produk dengan fungsi baru.',
    bg: '#D99BAE',
    text: '#111111',
    allowNormalDistribution: true,
  },
  {
    key: 'RECYCLABLE',
    label: 'RECYCLABLE',
    shortLabel: 'Jalur Daur Ulang',
    description: 'Berpotensi diolah melalui jalur daur ulang sesuai fasilitas yang tersedia.',
    bg: '#E8D1A9',
    text: '#111111',
    allowNormalDistribution: true,
  },
  {
    key: 'ORGANIC_PROCESSING',
    label: 'ORGANIC PROCESSING',
    shortLabel: 'Pengolahan Organik',
    description: 'Material organik yang dapat diarahkan ke kompos atau pengolahan organik sesuai kondisi.',
    bg: '#BBD8A3',
    text: '#111111',
    allowNormalDistribution: true,
  },
  {
    key: 'SPECIAL_HANDLING',
    label: 'SPECIAL HANDLING',
    shortLabel: 'Penanganan Khusus',
    description: 'Berisiko atau perlu penanganan khusus; tidak boleh masuk ke distribusi normal.',
    bg: '#D15252',
    text: '#FFFFFF',
    allowNormalDistribution: false,
  },
  {
    key: 'NEEDS_VERIFICATION',
    label: 'NEEDS VERIFICATION',
    shortLabel: 'Perlu Verifikasi',
    description: 'Informasi belum cukup atau memerlukan pemeriksaan langsung sebelum dipilah.',
    bg: '#FBE4E4',
    text: '#8F2424',
    allowNormalDistribution: false,
  },
];

export const SORTING_CLASS_MAP: Record<SortingClassKey, SortingClassDefinition> =
  SORTING_CLASSES.reduce((acc, item) => {
    acc[item.key] = item;
    return acc;
  }, {} as Record<SortingClassKey, SortingClassDefinition>);

export const SPECIAL_HANDLING_RULES: Array<{
  id: string;
  label: string;
  keywords: string[];
  warning: string;
  guidance: string;
}> = [
  {
    id: 'battery',
    label: 'Baterai / Aki',
    keywords: ['baterai', 'batere', 'battery', 'aki', 'accu', 'lithium', 'powerbank'],
    warning: 'Baterai dan aki berisiko bocor, menimbulkan percikan, atau mencemari lingkungan jika rusak atau dibuang bersama sampah biasa.',
    guidance: 'Simpan terpisah di tempat kering dan jauh dari panas. Serahkan ke titik pengumpulan limbah elektronik/B3 berizin di Samarinda atau Balikpapan.',
  },
  {
    id: 'ewaste',
    label: 'Limbah Elektronik / PCB',
    keywords: ['pcb', 'sirkuit', 'kapasitor', 'komponen elektronik rusak', 'e-waste', 'limbah elektronik', 'tv tabung', 'monitor tabung'],
    warning: 'Komponen elektronik tertentu dapat mengandung logam berat dan bagian tajam yang memerlukan penanganan khusus.',
    guidance: 'Jangan dibongkar, dihancurkan, atau dibakar. Arahkan ke layanan perbaikan terpercaya atau fasilitas pengelola limbah elektronik berizin.',
  },
  {
    id: 'chemical',
    label: 'Bahan Kimia / Cat / Pelarut',
    keywords: ['kimia', 'chemical', 'cat', 'thinner', 'tiner', 'pelarut', 'pestisida', 'oli', 'bensin', 'solar', 'cairan pembersih', 'asam', 'alkohol industri', 'lem beracun'],
    warning: 'Bahan kimia, cat, oli, dan pelarut tidak boleh masuk ke distribusi normal karena berisiko terhadap kesehatan dan pencemaran.',
    guidance: 'Biarkan tetap di wadah asli yang tertutup rapat. Hubungi pihak pengelola limbah B3 atau dinas lingkungan hidup setempat untuk penanganan aman.',
  },
  {
    id: 'lamp',
    label: 'Lampu Neon / Berpotensi Merkuri',
    keywords: ['lampu neon', 'lampu tl', 'cfl', 'merkuri', 'mercury', 'lampu tabung'],
    warning: 'Lampu tabung/CFL tertentu dapat mengandung zat berbahaya jika pecah.',
    guidance: 'Simpan dalam kemasan pelindung agar tidak pecah dan serahkan ke pengumpul limbah khusus yang berizin.',
  },
  {
    id: 'broken_glass',
    label: 'Kaca Pecah / Beling',
    keywords: ['kaca pecah', 'beling', 'pecahan kaca', 'pecah belah tajam', 'serpihan kaca'],
    warning: 'Pecahan kaca berisiko menyebabkan cedera serius bila ditangani tanpa perlindungan.',
    guidance: 'Jangan dicampur dengan kantong sampah biasa atau distribusi normal. Lapisi wadah tertutup rapat, beri label jelas, dan koordinasikan dengan petugas pengelola berwenang.',
  },
  {
    id: 'medical',
    label: 'Limbah Medis',
    keywords: ['medis', 'jarum', 'suntik', 'infus', 'obat kadaluarsa', 'masker bekas infeksius', 'perban bekas', 'alkes bekas'],
    warning: 'Limbah medis tidak boleh didistribusikan ulang atau dicampur ke alur material biasa.',
    guidance: 'Arahkan langsung ke fasilitas kesehatan, apotek berprogram pengembalian, atau pengelola limbah medis berizin.',
  },
  {
    id: 'contaminated',
    label: 'Material Terkontaminasi',
    keywords: ['terkontaminasi', 'berminyak berat', 'kena oli', 'jamur berat', 'berbau menyengat', 'limbah berbahaya', 'b3', 'asbes'],
    warning: 'Material yang terkontaminasi minyak, bahan kimia, jamur berat, atau asbes tidak aman untuk penggunaan ulang langsung.',
    guidance: 'Pisahkan dari material bersih dan konsultasikan ke pihak pengelola lingkungan yang kompeten.',
  },
  {
    id: 'unknown_origin',
    label: 'Material Asal Tidak Diketahui',
    keywords: ['tidak tahu asalnya', 'asal tidak jelas', 'tanpa label', 'cairan misterius', 'bubuk misterius'],
    warning: 'Material yang tidak diketahui jenis dan asalnya tidak boleh langsung diproses atau disalurkan.',
    guidance: 'Tandai sebagai Perlu Verifikasi atau Penanganan Khusus hingga pihak kompeten memeriksa keamanannya.',
  },
];

export const DAMAGE_LEVEL_LABELS: Record<DamageLevel, string> = {
  none: 'Tidak ada kerusakan',
  light: 'Kerusakan ringan',
  moderate: 'Kerusakan sedang',
  heavy: 'Kerusakan berat',
  mixed: 'Kondisi campuran',
  unknown: 'Belum diketahui',
};

export const CONTAMINATION_LEVEL_LABELS: Record<ContaminationLevel, string> = {
  none: 'Tidak terkontaminasi',
  low: 'Kontaminasi ringan',
  medium: 'Kontaminasi sedang',
  high: 'Kontaminasi tinggi',
  unknown: 'Belum diketahui',
};

export function getMaterialGroupDefinition(key: string): MaterialGroupDefinition {
  const upper = key.trim().toUpperCase() as MaterialGroupKey;
  return MATERIAL_GROUP_MAP[upper] || MATERIAL_GROUP_MAP.UNKNOWN;
}

export function getSortingClassDefinition(key: string): SortingClassDefinition {
  const upper = key.trim().toUpperCase() as SortingClassKey;
  return SORTING_CLASS_MAP[upper] || SORTING_CLASS_MAP.NEEDS_VERIFICATION;
}
