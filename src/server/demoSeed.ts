import { eq, and } from 'drizzle-orm';
import { db } from '../db/index.ts';
import {
  users,
  materials,
  materialAnalyses,
  materialRequests,
  materialMatches,
  rescueProposals,
  agentActivityLogs,
  agentSessions,
  savedItems,
  itemInquiries,
} from '../db/schema.ts';
import { GENERATED_IMAGES, DEMO_PERSONAS } from '../shared/constants.ts';
import { evaluateCompatibility } from './matching.ts';

const DEMO_UID_PREFIX = 'demo:';

export function getDemoUid(personaKey: string): string {
  return `${DEMO_UID_PREFIX}${personaKey}`;
}

export async function ensureDemoUsers() {
  const resultMap = new Map<string, typeof users.$inferSelect>();

  for (const persona of DEMO_PERSONAS) {
    const uid = getDemoUid(persona.key);
    const phone =
      persona.key === 'tailor_a'
        ? '+62 812-0000-0101 (Simulasi)'
        : persona.key === 'tailor_b'
          ? '+62 812-0000-0102 (Simulasi)'
          : persona.key === 'tailor_c'
            ? '+62 812-0000-0103 (Simulasi)'
            : '+62 812-0000-0201 (Simulasi)';

    const [row] = await db
      .insert(users)
      .values({
        uid,
        name: persona.name,
        email: `${persona.key}@simulasi.secondlife.id`,
        role: persona.role,
        organization: persona.organization,
        location: persona.location,
        contactPhone: phone,
        isDemo: true,
        demoPersona: persona.key,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          name: persona.name,
          organization: persona.organization,
          location: persona.location,
          isDemo: true,
          demoPersona: persona.key,
        },
      })
      .returning();
    resultMap.set(persona.key, row);
  }

  return resultMap;
}

export async function seedDemoDataIfEmpty(): Promise<{ seeded: boolean }> {
  const existing = await db
    .select({ id: materials.id, listingGroup: materials.listingGroup, location: materials.location })
    .from(materials)
    .where(eq(materials.isDemo, true));

  const hasAllGroups =
    existing.some((r) => r.listingGroup === 'ITEMS') &&
    existing.some((r) => r.listingGroup === 'FOOD') &&
    existing.some((r) => r.listingGroup === 'SERVICE');

  const hasBothCitiesCanonical =
    existing.some((r) => r.location === 'samarinda') &&
    existing.some((r) => r.location === 'balikpapan') &&
    existing.every((r) => r.location === 'samarinda' || r.location === 'balikpapan');

  if (existing.length > 0 && hasAllGroups && hasBothCitiesCanonical) {
    return { seeded: false };
  }

  if (existing.length > 0) {
    // Segarkan sandbox demo agar kategori ITEMS, FOOD, SERVICE & lokasi canonical Samarinda/Balikpapan lengkap
    await resetDemoSandbox();
    return { seeded: true };
  }

  await populateFreshDemoData();
  return { seeded: true };
}

export async function resetDemoSandbox(): Promise<void> {
  // Hapus hanya entitas sandbox demo agar data pengguna Google nyata tidak pernah tersentuh
  await db.delete(rescueProposals).where(eq(rescueProposals.isDemo, true));
  await db.delete(materialRequests).where(eq(materialRequests.isDemo, true));
  await db.delete(materials).where(eq(materials.isDemo, true));
  await db.delete(agentSessions).where(eq(agentSessions.scope, 'demo'));

  const demoUsers = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.isDemo, true));
  for (const u of demoUsers) {
    await db.delete(agentActivityLogs).where(eq(agentActivityLogs.userId, u.id));
    await db.delete(savedItems).where(eq(savedItems.userId, u.id));
    await db.delete(itemInquiries).where(eq(itemInquiries.senderId, u.id));
  }

  await populateFreshDemoData();
}

async function populateFreshDemoData(): Promise<void> {
  const userMap = await ensureDemoUsers();
  const tailorA = userMap.get('tailor_a')!;
  const tailorB = userMap.get('tailor_b')!;
  const tailorC = userMap.get('tailor_c')!;
  const umkm = userMap.get('umkm_craft')!;

  const insertedMaterials = await db
    .insert(materials)
    .values([
      // === SKENARIO INTI AGREGASI KAIN KATUN (2 + 3 + 4 = 9 kg untuk target 8 kg) ===
      {
        ownerId: tailorA.id,
        name: 'Kain Perca Katun Polos Sage & Krem',
        category: 'Tekstil',
        materialType: 'Katun',
        quantity: 2,
        unit: 'kg',
        color: 'Sage, Krem, Terakota Lembut',
        condition: 'Sangat Baik',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.cottonRemnants,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Sisa potongan pola kemeja katun ringan ukuran 15×20 cm sampai 35×50 cm. Sudah dirapikan dan bersih, tinggal dipakai.',
        listingGroup: 'ITEMS',
        itemStatus: 'barang_bekas',
        isFree: true,
        priceAmount: null,
        distanceLabel: '1,2 km',
        pickupMethod: 'Ambil di lokasi sekitar Samarinda Ulu (janji temu)',
        handlingRule: 'Simpan di tempat kering agar tetap bersih.',
        isDemo: true,
      },
      {
        ownerId: tailorB.id,
        name: 'Sisa Potong Katun Campuran Bersih',
        category: 'Tekstil',
        materialType: 'Campuran Katun',
        quantity: 3,
        unit: 'kg',
        color: 'Putih Tulang, Oat, Hijau Lembut',
        condition: 'Baik',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.cottonRemnants,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Potongan sisa konveksi blus ringan. Sudah dipilah bebas sisa benang, cocok banget buat pouch dan tas patchwork.',
        listingGroup: 'ITEMS',
        itemStatus: 'barang_bekas',
        isFree: true,
        priceAmount: null,
        distanceLabel: '2,4 km',
        pickupMethod: 'Bisa ambil sore hari di Samarinda Ilir',
        handlingRule: 'Sudah dicuci dan dilipat per warna.',
        isDemo: true,
      },
      {
        ownerId: tailorC.id,
        name: 'Kain Katun & Batik Geometris Sisa',
        category: 'Tekstil',
        materialType: 'Katun',
        quantity: 4,
        unit: 'kg',
        color: 'Hijau Hutan, Krem, Natural',
        condition: 'Baik',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'B',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.linenBatik,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Sisa potongan batik cap dan katun tenun motif geometris. Cocok buat tote bag, aksesoris, atau hiasan patchwork.',
        listingGroup: 'ITEMS',
        itemStatus: 'bahan_daur_ulang',
        isFree: true,
        priceAmount: null,
        distanceLabel: '3,8 km',
        pickupMethod: 'Ambil langsung atau titip kurir lokal Samarinda',
        handlingRule: 'Bahan kering dan siap digabung dengan katun bersih lain.',
        isDemo: true,
      },
      {
        ownerId: tailorB.id,
        name: 'Potongan Denim Indigo Tebal (Pembanding)',
        category: 'Tekstil',
        materialType: 'Denim',
        quantity: 5,
        unit: 'kg',
        color: 'Indigo & Biru Pudar',
        condition: 'Baik',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.denimScraps,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Sisa potongan celana denim tebal 12 oz. Sengaja ada sebagai pembanding biar kelihatan bahwa sistem menolak mencampur denim ke kebutuhan katun ringan.',
        listingGroup: 'ITEMS',
        itemStatus: 'bahan_daur_ulang',
        isFree: false,
        priceAmount: 15000,
        distanceLabel: '2,6 km',
        pickupMethod: 'Ambil di konveksi sekitar Samarinda Ilir',
        handlingRule: 'Cocok untuk kerajinan tas berat atau jaket patchwork.',
        isDemo: true,
      },
      {
        ownerId: tailorA.id,
        name: 'Kain Perca Katun Campur (Belum Dicuci)',
        category: 'Tekstil',
        materialType: 'Katun',
        quantity: 1.5,
        unit: 'kg',
        color: 'Campuran Gelap',
        condition: 'Cukup',
        cleanliness: 'Perlu Dicuci',
        qualityGrade: 'C',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.cottonRemnants,
        verificationStatus: 'Perlu Pemeriksaan',
        availabilityStatus: 'available',
        description:
          'Sisa kain produksi yang perlu dicuci dulu. Disertakan supaya terlihat bahwa filter kebersihan otomatis menolak penggabungan langsung.',
        listingGroup: 'ITEMS',
        itemStatus: 'belum_tahu',
        isFree: true,
        priceAmount: null,
        distanceLabel: '1,3 km',
        pickupMethod: 'Ambil sendiri setelah konfirmasi pemilik',
        handlingRule: 'Wajib dicuci bersih sebelum dipakai ulang.',
        isDemo: true,
      },
      // === KATEGORI ITEMS TAMBAHAN (Kardus, Plastik, Belum Tahu) ===
      {
        ownerId: tailorC.id,
        name: 'Kardus Bekas Kemasan Rapi & Kering',
        category: 'Kertas dan kardus',
        materialType: 'Kardus',
        quantity: 12,
        unit: 'kg',
        color: 'Cokelat Kraft',
        condition: 'Baik',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.heroTextile,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Tumpukan kardus bekas pengiriman kain yang sudah dilipat rapi dan bebas basah. Cocok untuk pindahan, packing UMKM, atau daur ulang kertas.',
        listingGroup: 'ITEMS',
        itemStatus: 'bahan_daur_ulang',
        isFree: true,
        priceAmount: null,
        distanceLabel: '2,1 km',
        pickupMethod: 'Ambil di teras toko sekitar Samarinda Seberang',
        handlingRule: 'Jaga tetap kering agar tidak lembap atau berjamur.',
        isDemo: true,
      },
      {
        ownerId: tailorB.id,
        name: 'Botol Plastik PET Bersih Tanpa Tutup',
        category: 'Plastik',
        materialType: 'Plastik PET',
        quantity: 25,
        unit: 'buah',
        color: 'Bening',
        condition: 'Baik',
        cleanliness: 'Cukup Bersih',
        qualityGrade: 'B',
        location: 'samarinda',
        imageUrl: '',
        verificationStatus: 'Belum Diverifikasi',
        availabilityStatus: 'available',
        description:
          'Kumpulan botol air minum bening bekas acara komunitas, sudah dibilas dan dikeringkan. Masih bingung enaknya diolah jadi apa atau diserahkan ke bank sampah.',
        listingGroup: 'ITEMS',
        itemStatus: 'belum_tahu',
        isFree: true,
        priceAmount: null,
        distanceLabel: '4,2 km',
        pickupMethod: 'Titip atau ambil di titik kumpul komunitas',
        handlingRule: 'Cukup bilas ulang bila ingin dipakai untuk kerajinan.',
        isDemo: true,
      },
      // === KATEGORI FOOD (DIPISAH TEGAS: LAYAK DIMAKAN vs ORGANIK KOMPOS) ===
      {
        ownerId: tailorA.id,
        name: 'Roti Tawar & Kue Kering Sisa Acara (Layak)',
        category: 'Makanan berlebih layak dibagikan',
        materialType: 'Makanan Layak',
        quantity: 6,
        unit: 'pack',
        color: 'Krem / Cokelat',
        condition: 'Masih Segar & Layak',
        cleanliness: 'Kemasan Tertutup Rapi',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: '',
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Kelebihan konsumsi rapat pagi ini, masih tersegel rapi dalam kemasan dan belum pernah dibuka. Aman dibagikan untuk dikonsumsi hari ini.',
        listingGroup: 'FOOD',
        itemStatus: 'barang_bekas',
        isFree: true,
        priceAmount: null,
        distanceLabel: '1,8 km',
        pickupMethod: 'Ambil cepat sebelum sore (maksimal 6 jam setelah diposting)',
        handlingRule:
          'MAKANAN LAYAK KONSUMSI: Periksa aroma, kemasan, dan waktu simpan sebelum dikonsumsi. Jangan dicampur dengan sampah organik.',
        isDemo: true,
      },
      {
        ownerId: tailorC.id,
        name: 'Ampas Kopi & Kulit Buah untuk Kompos',
        category: 'Sisa organik untuk kompos',
        materialType: 'Organik Kompos',
        quantity: 5,
        unit: 'kg',
        color: 'Cokelat Tua',
        condition: 'Khusus Kompos',
        cleanliness: 'Terpisah dari Sampah Basah',
        qualityGrade: 'B',
        location: 'samarinda',
        imageUrl: '',
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Ampas kopi seduhan dan potongan kulit buah dari kedai kecil. Sudah dipilah dari plastik dan siap jadi bahan kompos atau pupuk tanaman.',
        listingGroup: 'FOOD',
        itemStatus: 'bahan_daur_ulang',
        isFree: true,
        priceAmount: null,
        distanceLabel: '3,1 km',
        pickupMethod: 'Bawa wadah sendiri saat ambil di belakang kedai',
        handlingRule:
          'KHUSUS KOMPOS (BUKAN UNTUK DIKONSUMSI): Gunakan hanya untuk pengomposan, eco-enzyme, atau media tanam. Simpan tertutup.',
        isDemo: true,
      },
      // === KATEGORI SERVICE ===
      {
        ownerId: tailorA.id,
        name: 'Jasa Permak & Upcycling Perca Jadi Tote Bag',
        category: 'Jasa kerajinan atau upcycling',
        materialType: 'Layanan / Jasa',
        quantity: 10,
        unit: 'slot',
        color: 'Sesuai Bahan',
        condition: 'Tersedia Sesuai Jadwal',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: GENERATED_IMAGES.craftStudio,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Punya baju lama atau kain perca yang sayang dibuang? Bisa diolah jadi tote bag, sarung bantal, atau pouch sederhana. Tarif mulai Rp 25.000 per item.',
        listingGroup: 'SERVICE',
        itemStatus: 'barang_bekas',
        isFree: false,
        priceAmount: 25000,
        distanceLabel: '1,2 km',
        pickupMethod: 'Antar bahan ke studio atau diskusi jadwal dulu',
        handlingRule: 'Pastikan bahan kain yang dibawa sudah dalam kondisi bersih.',
        isDemo: true,
      },
      {
        ownerId: tailorC.id,
        name: 'Jasa Jemput Kardus & Kertas Daur Ulang',
        category: 'Penjemputan material',
        materialType: 'Layanan / Jasa',
        quantity: 1,
        unit: 'rute',
        color: 'Umum',
        condition: 'Tersedia Sesuai Jadwal',
        cleanliness: 'Cukup Bersih',
        qualityGrade: 'A',
        location: 'samarinda',
        imageUrl: '',
        verificationStatus: 'Belum Diverifikasi',
        availabilityStatus: 'available',
        description:
          'Bantu angkut kardus, kertas arsip, atau botol plastik bersih area Samarinda kota tiap akhir pekan supaya tidak numpuk di rumah.',
        listingGroup: 'SERVICE',
        itemStatus: 'bahan_daur_ulang',
        isFree: false,
        priceAmount: null, // sengaja null -> ditampilkan "Belum ditentukan" (tidak mengarang harga)
        distanceLabel: '5,0 km',
        pickupMethod: 'Jadwal jemput tiap Sabtu pagi area Samarinda',
        handlingRule: 'Biaya menyesuaikan jarak atau gratis bila volume banyak — belum ditentukan di awal.',
        isDemo: true,
      },
      // === CONTOH LOKASI BALIKPAPAN (Untuk pengujian filter lokasi & saran lintas kota) ===
      {
        ownerId: tailorB.id,
        name: 'Galon & Botol Kaca Bersih Siap Pakai Ulang',
        category: 'Kaca',
        materialType: 'Kaca',
        quantity: 14,
        unit: 'buah',
        color: 'Bening & Hijau',
        condition: 'Sangat Baik',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'balikpapan',
        imageUrl: '',
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Botol kaca bekas sirup dan minuman yang sudah dicuci bersih tanpa label. Cocok buat vas, dekorasi kafe, atau wadah isi ulang di Balikpapan.',
        listingGroup: 'ITEMS',
        itemStatus: 'barang_bekas',
        isFree: true,
        priceAmount: null,
        distanceLabel: '2,3 km',
        pickupMethod: 'Ambil di sekitar Balikpapan Selatan (janji temu)',
        handlingRule: 'Bawa dus atau tas sendiri biar botol aman saat dibawa.',
        isDemo: true,
      },
      {
        ownerId: tailorC.id,
        name: 'Jasa Jahit Perbaikan Tas & Baju Bekas',
        category: 'Perbaikan barang',
        materialType: 'Layanan / Jasa',
        quantity: 6,
        unit: 'slot',
        color: 'Sesuai Bahan',
        condition: 'Tersedia Sesuai Jadwal',
        cleanliness: 'Bersih & Siap Pakai',
        qualityGrade: 'A',
        location: 'balikpapan',
        imageUrl: GENERATED_IMAGES.craftStudio,
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Bantu perbaiki resleting, robekan kecil, atau ubah celana jeans lama jadi pouch di area Balikpapan Tengah.',
        listingGroup: 'SERVICE',
        itemStatus: 'barang_bekas',
        isFree: false,
        priceAmount: 20000,
        distanceLabel: '3,1 km',
        pickupMethod: 'Antar barang langsung ke rumah jahit di Balikpapan Tengah',
        handlingRule: 'Cuci bersih barang sebelum diantar agar nyaman dikerjakan.',
        isDemo: true,
      },
      {
        ownerId: tailorA.id,
        name: 'Sisa Sayuran Segar Layak Olah Kompos',
        category: 'Sisa organik untuk kompos',
        materialType: 'Organik Kompos',
        quantity: 4,
        unit: 'kg',
        color: 'Hijau Campuran',
        condition: 'Khusus Kompos',
        cleanliness: 'Terpisah dari Sampah Basah',
        qualityGrade: 'B',
        location: 'balikpapan',
        imageUrl: '',
        verificationStatus: 'Terverifikasi',
        availabilityStatus: 'available',
        description:
          'Potongan kulit dan batang sayuran harian dari dapur komunitas Balikpapan. Dipilah bersih dari plastik, siap buat kompos atau pakan maggot.',
        listingGroup: 'FOOD',
        itemStatus: 'bahan_daur_ulang',
        isFree: true,
        priceAmount: null,
        distanceLabel: '1,9 km',
        pickupMethod: 'Ambil pagi atau sore di titik dapur Balikpapan Utara',
        handlingRule:
          'KHUSUS KOMPOS (BUKAN UNTUK DIKONSUMSI): Gunakan hanya untuk pengomposan atau media tanam.',
        isDemo: true,
      },
    ])
    .returning();

  // Seed initial verified analysis on first material
  const firstMat = insertedMaterials[0];
  await db.insert(materialAnalyses).values({
    materialId: firstMat.id,
    predictedCategory: 'Tekstil',
    predictedType: 'Katun (dugaan awal visual)',
    visualCharacteristics:
      'Anyaman kain ringan, permukaan rata, potongan rapi berpalet warna sage, krem, dan terakota lembut.',
    estimatedCondition: 'Sangat Baik (layak guna ulang langsung)',
    recommendations: ['Tas patchwork', 'Pouch serut UMKM', 'Aksesoris tekstil & ikat rambut'],
    confidence: 'Tinggi (indikasi visual)',
    missingInfo: ['Komposisi pasti serat hanya dapat dipastikan melalui uji bakar/label pabrik.'],
    verificationNotes:
      'Data simulasi terverifikasi untuk demonstrasi Tech League 2026. Pemilik sudah mengecek hasil identifikasi awal.',
    thinkingSummary:
      'Analisis visual memeriksa kepadatan tenun, kerapian lipatan, dan kebersihan tepi potongan. Disimpulkan cocok untuk kerajinan tanpa pencucian ulang.',
    accepted: true,
    modelUsed: 'data-simulasi',
  });

  // Seed UMKM Craft Studio requirement: 8 kg clean cotton fabric (Samarinda)
  const nextWeek = new Date();
  nextWeek.setDate(nextWeek.getDate() + 14);
  const deadlineStr = nextWeek.toISOString().split('T')[0];

  const [request] = await db
    .insert(materialRequests)
    .values({
      seekerId: umkm.id,
      requiredMaterial: 'Kain katun bersih untuk tas patchwork & pouch',
      category: 'Tekstil',
      materialType: 'Katun',
      requiredQuantity: 8,
      unit: 'kg',
      preferredColor: 'Warna bumi / hijau / krem / campuran serasi',
      requiredCondition: 'Baik',
      minimumQuality: 'B',
      locationPreference: 'samarinda',
      deadline: deadlineStr,
      additionalRequirements:
        'Wajib bersih dan siap pakai. Boleh digabung dari beberapa penjahit asal jenis katun ringan.',
      status: 'open',
      isDemo: true,
    })
    .returning();

  // Compute deterministic matches immediately across Samarinda items
  const ownerLookup = new Map<number, typeof users.$inferSelect>();
  ownerLookup.set(tailorA.id, tailorA);
  ownerLookup.set(tailorB.id, tailorB);
  ownerLookup.set(tailorC.id, tailorC);

  for (const mat of insertedMaterials) {
    const owner = ownerLookup.get(mat.ownerId)!;
    const result = evaluateCompatibility(
      {
        id: request.id,
        requiredMaterial: request.requiredMaterial,
        category: request.category,
        materialType: request.materialType,
        requiredQuantity: request.requiredQuantity,
        unit: request.unit,
        preferredColor: request.preferredColor,
        requiredCondition: request.requiredCondition,
        minimumQuality: request.minimumQuality,
        locationPreference: request.locationPreference,
        additionalRequirements: request.additionalRequirements,
      },
      {
        id: mat.id,
        ownerId: mat.ownerId,
        ownerName: owner.name,
        ownerOrg: owner.organization,
        name: mat.name,
        category: mat.category,
        materialType: mat.materialType,
        quantity: mat.quantity,
        unit: mat.unit,
        color: mat.color,
        condition: mat.condition,
        cleanliness: mat.cleanliness,
        qualityGrade: mat.qualityGrade,
        location: mat.location,
        availabilityStatus: mat.availabilityStatus,
        verificationStatus: mat.verificationStatus,
      },
    );

    await db.insert(materialMatches).values({
      requestId: request.id,
      materialId: mat.id,
      compatibilityScore: result.compatibilityScore,
      scoreBreakdown: result.scoreBreakdown,
      matchingReason: result.matchingReason,
      potentialIssues: result.potentialIssues,
      status: result.status,
    });
  }
}

export async function getDemoUserByPersona(personaKey: string) {
  await ensureDemoUsers();
  const [found] = await db
    .select()
    .from(users)
    .where(and(eq(users.uid, getDemoUid(personaKey)), eq(users.isDemo, true)))
    .limit(1);
  return found ?? null;
}
