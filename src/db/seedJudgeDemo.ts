import 'dotenv/config';
import { and, eq } from 'drizzle-orm';
import { db, createPool } from './index.ts';
import {
  materialRequests,
  materials,
  provinces,
  regencies,
  users,
} from './schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

interface DemoAccountSpec {
  key: 'owner1' | 'owner2' | 'umkm';
  emailEnv: string;
  passwordEnv: string;
  name: string;
  role: 'owner' | 'seeker';
  organization: string;
  bio: string;
}

const DEMO_ACCOUNTS: DemoAccountSpec[] = [
  {
    key: 'owner1',
    emailEnv: 'DEMO_OWNER_EMAIL',
    passwordEnv: 'DEMO_OWNER_PASSWORD',
    name: 'Pemilik Kain 1 (SIMULASI)',
    role: 'owner',
    organization: 'Konveksi Berkah Samarinda [SIMULASI]',
    bio: 'Akun sintetis berlabel SIMULASI untuk pengujian juri Tech League 2026 (pemasok sisa kain lot A di Kota Samarinda).',
  },
  {
    key: 'owner2',
    emailEnv: 'DEMO_OWNER2_EMAIL',
    passwordEnv: 'DEMO_OWNER2_PASSWORD',
    name: 'Pemilik Kain 2 (SIMULASI)',
    role: 'owner',
    organization: 'Studio Jahit Nusantara [SIMULASI]',
    bio: 'Akun sintetis berlabel SIMULASI untuk pengujian juri Tech League 2026 (pemasok sisa kain lot B di Kota Samarinda).',
  },
  {
    key: 'umkm',
    emailEnv: 'DEMO_UMKM_EMAIL',
    passwordEnv: 'DEMO_UMKM_PASSWORD',
    name: 'UMKM Penerima (SIMULASI)',
    role: 'seeker',
    organization: 'UMKM Jahit Kreatif Samarinda [SIMULASI]',
    bio: 'Akun sintetis berlabel SIMULASI untuk pengujian juri Tech League 2026 (UMKM pencari kain katun di Kota Samarinda).',
  },
];

const SAMARINDA_PROVINCE_ID = '64';
const SAMARINDA_REGENCY_ID = '64.72';

function readAccountEnv(spec: DemoAccountSpec): { email: string; password: string } {
  const email = (process.env[spec.emailEnv] || '').trim().toLowerCase();
  const password = process.env[spec.passwordEnv] || '';
  return { email, password };
}

function validateEnv(): {
  ok: boolean;
  missing: string[];
  weakPasswords: string[];
  creds: Record<DemoAccountSpec['key'], { email: string; password: string }>;
} {
  const missing: string[] = [];
  const weakPasswords: string[] = [];
  const creds = {} as Record<DemoAccountSpec['key'], { email: string; password: string }>;

  for (const spec of DEMO_ACCOUNTS) {
    const val = readAccountEnv(spec);
    if (!val.email) missing.push(spec.emailEnv);
    if (!val.password) missing.push(spec.passwordEnv);
    if (val.password && val.password.length < 6) {
      weakPasswords.push(spec.passwordEnv);
    }
    creds[spec.key] = val;
  }

  return { ok: missing.length === 0 && weakPasswords.length === 0, missing, weakPasswords, creds };
}

function isFirebaseCredentialError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  const code =
    err && typeof err === 'object' && 'code' in err ? String((err as { code?: unknown }).code) : '';
  return (
    code === 'app/invalid-credential' ||
    code === 'auth/internal-error' ||
    /Could not load the default credentials|Unable to detect a Project Id|credential|ENOENT|identitytoolkit\.googleapis\.com|PERMISSION_DENIED|insufficient authentication scopes/i.test(
      msg,
    )
  );
}

async function ensureFirebaseVerifiedUser(
  spec: DemoAccountSpec,
  email: string,
  password: string,
): Promise<string> {
  try {
    const existing = await adminAuth.getUserByEmail(email);
    await adminAuth.updateUser(existing.uid, {
      password,
      displayName: spec.name,
      emailVerified: true,
      disabled: false,
    });
    console.log(`[firebase] Diperbarui & terverifikasi: ${spec.key} (${existing.uid})`);
    return existing.uid;
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/user-not-found') {
      const created = await adminAuth.createUser({
        email,
        password,
        displayName: spec.name,
        emailVerified: true,
        disabled: false,
      });
      console.log(`[firebase] Dibuat & terverifikasi: ${spec.key} (${created.uid})`);
      return created.uid;
    }
    throw err;
  }
}

async function upsertDbUser(spec: DemoAccountSpec, uid: string, email: string): Promise<number> {
  const [byEmail] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.email, email))
    .limit(1);

  const [byUid] = await db
    .select({ id: users.id })
    .from(users)
    .where(eq(users.uid, uid))
    .limit(1);

  const existingId = byUid?.id ?? byEmail?.id;

  if (existingId) {
    const [updated] = await db
      .update(users)
      .set({
        uid,
        email,
        name: spec.name,
        role: spec.role,
        organization: spec.organization,
        bio: spec.bio,
        location: 'samarinda',
        provinceId: SAMARINDA_PROVINCE_ID,
        regencyId: SAMARINDA_REGENCY_ID,
        isActive: true,
        emailVerified: true,
        isDemo: false,
        demoPersona: `simulasi_${spec.key}`,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingId))
      .returning({ id: users.id });
    console.log(`[db] User diperbarui: ${spec.key} (id=${updated.id})`);
    return updated.id;
  }

  const [inserted] = await db
    .insert(users)
    .values({
      uid,
      email,
      name: spec.name,
      role: spec.role,
      organization: spec.organization,
      bio: spec.bio,
      location: 'samarinda',
      provinceId: SAMARINDA_PROVINCE_ID,
      regencyId: SAMARINDA_REGENCY_ID,
      isActive: true,
      emailVerified: true,
      isDemo: false,
      demoPersona: `simulasi_${spec.key}`,
    })
    .returning({ id: users.id });
  console.log(`[db] User dibuat: ${spec.key} (id=${inserted.id})`);
  return inserted.id;
}

interface MaterialSeedSpec {
  ownerId: number;
  name: string;
  category: string;
  materialType: string;
  quantity: number;
  unit: string;
  color: string;
  condition: string;
  cleanliness: string;
  qualityGrade: 'A' | 'B' | 'C';
  priceAmount: number;
  description: string;
  handlingRule: string;
  pickupMethod: string;
  verificationStatus: string;
}

async function upsertMaterial(spec: MaterialSeedSpec): Promise<number> {
  const [existing] = await db
    .select({ id: materials.id })
    .from(materials)
    .where(and(eq(materials.ownerId, spec.ownerId), eq(materials.name, spec.name)))
    .limit(1);

  const values = {
    ownerId: spec.ownerId,
    name: spec.name,
    category: spec.category,
    materialType: spec.materialType,
    quantity: spec.quantity,
    unit: spec.unit,
    color: spec.color,
    condition: spec.condition,
    cleanliness: spec.cleanliness,
    qualityGrade: spec.qualityGrade,
    location: 'samarinda',
    provinceId: SAMARINDA_PROVINCE_ID,
    regencyId: SAMARINDA_REGENCY_ID,
    verificationStatus: spec.verificationStatus,
    availabilityStatus: 'available',
    description: spec.description,
    listingGroup: 'ITEMS',
    itemStatus: 'bahan_daur_ulang',
    isFree: false,
    priceAmount: spec.priceAmount,
    distanceLabel: 'Kota Samarinda (SIMULASI)',
    pickupMethod: spec.pickupMethod,
    handlingRule: spec.handlingRule,
    isDraft: false,
    publishedAt: new Date(),
    isDemo: false,
    updatedAt: new Date(),
  };

  if (existing) {
    await db.update(materials).set(values).where(eq(materials.id, existing.id));
    console.log(`[db] Material diperbarui: "${spec.name}" (id=${existing.id}, qty=${spec.quantity} ${spec.unit})`);
    return existing.id;
  }

  const [created] = await db
    .insert(materials)
    .values(values)
    .returning({ id: materials.id });
  console.log(`[db] Material dibuat: "${spec.name}" (id=${created.id}, qty=${spec.quantity} ${spec.unit})`);
  return created.id;
}

async function upsertRequest(seekerId: number): Promise<number> {
  const requiredMaterial = '[SIMULASI] Kain Katun Biru untuk Tote Bag UMKM';
  const [existing] = await db
    .select({ id: materialRequests.id })
    .from(materialRequests)
    .where(
      and(
        eq(materialRequests.seekerId, seekerId),
        eq(materialRequests.requiredMaterial, requiredMaterial),
      ),
    )
    .limit(1);

  const values = {
    seekerId,
    requiredMaterial,
    category: 'Tekstil',
    materialType: 'Katun',
    requiredQuantity: 12,
    unit: 'meter',
    preferredColor: 'Biru',
    requiredCondition: 'Baik',
    minimumQuality: 'B',
    locationPreference: 'samarinda',
    locationScope: 'regency',
    provinceId: SAMARINDA_PROVINCE_ID,
    regencyId: SAMARINDA_REGENCY_ID,
    deadline: 'Fleksibel (data SIMULASI)',
    additionalRequirements:
      'SIMULASI — Membutuhkan total 12 meter kain katun biru kondisi baik dan bersih di Kota Samarinda. Dapat dipenuhi melalui gabungan stok lebih dari satu pemilik.',
    status: 'open',
    isDemo: false,
    updatedAt: new Date(),
  };

  if (existing) {
    await db.update(materialRequests).set(values).where(eq(materialRequests.id, existing.id));
    console.log(`[db] Kebutuhan UMKM diperbarui: "${requiredMaterial}" (id=${existing.id}, qty=12 meter)`);
    return existing.id;
  }

  const [created] = await db
    .insert(materialRequests)
    .values(values)
    .returning({ id: materialRequests.id });
  console.log(`[db] Kebutuhan UMKM dibuat: "${requiredMaterial}" (id=${created.id}, qty=12 meter)`);
  return created.id;
}

async function main() {
  const validation = validateEnv();
  if (!validation.ok) {
    console.error('[seed:judge] Variabel environment belum lengkap atau tidak valid.');
    if (validation.missing.length > 0) {
      console.error(`  Variabel belum diisi: ${validation.missing.join(', ')}`);
    }
    if (validation.weakPasswords.length > 0) {
      console.error(`  Password minimal 6 karakter (ketentuan Firebase Auth): ${validation.weakPasswords.join(', ')}`);
    }
    console.error(
      '\nCara menjalankan:\n' +
        '  1. Isi 6 variabel env di .env atau shell (jangan di-commit ke git):\n' +
        '     DEMO_OWNER_EMAIL, DEMO_OWNER_PASSWORD,\n' +
        '     DEMO_OWNER2_EMAIL, DEMO_OWNER2_PASSWORD,\n' +
        '     DEMO_UMKM_EMAIL, DEMO_UMKM_PASSWORD\n' +
        '  2. Jalankan: npm run seed:judge\n',
    );
    process.exitCode = 1;
    return;
  }

  // Pastikan referensi wilayah Samarinda tersedia (tidak gagal jika belum di-seed, hanya beri peringatan)
  const [prov] = await db
    .select({ id: provinces.id })
    .from(provinces)
    .where(eq(provinces.id, SAMARINDA_PROVINCE_ID))
    .limit(1);
  const [reg] = await db
    .select({ id: regencies.id })
    .from(regencies)
    .where(eq(regencies.id, SAMARINDA_REGENCY_ID))
    .limit(1);

  if (!prov || !reg) {
    console.warn(
      '[seed:judge] Peringatan: Kode wilayah 64 / 64.72 (Kota Samarinda) belum ada di tabel provinces/regencies. Jalankan npx tsx src/db/seedIndonesia.ts terlebih dahulu agar label wilayah lengkap.',
    );
  }

  const dbOnly = process.env['DEMO_SEED_DB_ONLY'] === '1';
  const userIds: Partial<Record<DemoAccountSpec['key'], number>> = {};

  for (const spec of DEMO_ACCOUNTS) {
    const { email, password } = validation.creds[spec.key];
    let uid: string;

    if (dbOnly) {
      const uidEnvKey =
        spec.key === 'owner1'
          ? 'DEMO_OWNER_UID'
          : spec.key === 'owner2'
            ? 'DEMO_OWNER2_UID'
            : 'DEMO_UMKM_UID';
      const explicitUid = (process.env[uidEnvKey] || '').trim();
      const [existingUser] = await db
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.email, email))
        .limit(1);
      uid = explicitUid || existingUser?.uid || `simulasi-${spec.key}`;
      console.warn(
        `[seed:judge] DEMO_SEED_DB_ONLY=1 aktif: melewati Firebase Admin untuk ${spec.key} (uid=${uid}). ` +
          (explicitUid
            ? 'Pastikan UID tersebut cocok dengan akun terverifikasi di Firebase Authentication.'
            : `Agar bisa login, buat akun terverifikasi di Firebase Console lalu isi ${uidEnvKey} atau jalankan ulang dengan GOOGLE_APPLICATION_CREDENTIALS.`),
      );
    } else {
      try {
        uid = await ensureFirebaseVerifiedUser(spec, email, password);
      } catch (err) {
        if (isFirebaseCredentialError(err)) {
          const rawMsg = err instanceof Error ? err.message : String(err);
          console.error(
            `\n[seed:judge] Gagal mengakses Firebase Admin Auth: ${rawMsg}\n` +
              '  Penyebab umum: service account runtime belum memiliki peran IAM roles/firebaseauth.admin pada proyek Firebase target, atau Identity Toolkit API belum aktif pada proyek runtime.\n' +
              '  Solusi aman (tanpa menyimpan service account key di repo):\n' +
              '  1. Jika Anda pemilik proyek Firebase standar (bukan Starter Tier): beri peran IAM roles/firebaseauth.admin pada service account runtime, lalu jalankan ulang npm run seed:judge.\n' +
              '  2. Atau buat ketiga akun di Firebase Console → Authentication → Users, verifikasi emailnya, lalu jalankan DEMO_SEED_DB_ONLY=1 npm run seed:judge (dengan DEMO_OWNER_UID, DEMO_OWNER2_UID, DEMO_UMKM_UID opsional — saat login pertama dengan email terverifikasi, backend akan menautkan UID otomatis).\n',
          );
          process.exitCode = 1;
          return;
        }
        throw err;
      }
    }

    userIds[spec.key] = await upsertDbUser(spec, uid, email);
  }

  const owner1Id = userIds.owner1!;
  const owner2Id = userIds.owner2!;
  const umkmId = userIds.umkm!;

  // Stok sintetis SIMULASI — sengaja dirancang agar:
  // - Lot A (Pemilik 1, 7 meter) + Lot B (Pemilik 2, 6 meter) = 13 meter katun biru di Samarinda,
  //   cukup memenuhi kebutuhan UMKM 12 meter secara gabungan lintas pemilik (multi-owner aggregation).
  // - Masing-masing pemilik sendiri tidak mencukupi 12 meter.
  // - Item Denim & Poliester memberi variasi skor kecocokan (parsial / tidak cocok).
  await upsertMaterial({
    ownerId: owner1Id,
    name: '[SIMULASI] Sisa Kain Katun Biru (Lot A)',
    category: 'Tekstil',
    materialType: 'Katun',
    quantity: 7,
    unit: 'meter',
    color: 'Biru',
    condition: 'Baik',
    cleanliness: 'Bersih & Siap Pakai',
    qualityGrade: 'A',
    priceAmount: 12000,
    description:
      'SIMULASI — Potongan sisa produksi kain katun polos warna biru muda sepanjang 7 meter, bersih dan tersimpan kering di Samarinda.',
    handlingRule: 'Lipat rapi di tempat kering; tidak perlu pencucian ulang sebelum potong.',
    pickupMethod: 'Ambil di lokasi mitra atau kurir lokal Samarinda',
    verificationStatus: 'Terverifikasi (SIMULASI)',
  });

  await upsertMaterial({
    ownerId: owner1Id,
    name: '[SIMULASI] Kain Denim Sisa Produksi',
    category: 'Kain Denim Sisa',
    materialType: 'Denim',
    quantity: 4,
    unit: 'meter',
    color: 'Biru Tua',
    condition: 'Baik',
    cleanliness: 'Bersih & Siap Pakai',
    qualityGrade: 'B',
    priceAmount: 18000,
    description:
      'SIMULASI — Sisa rol kain denim biru tua tebal 4 meter, cocok untuk dompet atau aksen tas kerajinan.',
    handlingRule: 'Gunakan jarum mesin jahit ukuran denim saat pengolahan.',
    pickupMethod: 'Ambil langsung di Kota Samarinda',
    verificationStatus: 'Terverifikasi (SIMULASI)',
  });

  await upsertMaterial({
    ownerId: owner2Id,
    name: '[SIMULASI] Sisa Kain Katun Biru (Lot B)',
    category: 'Tekstil',
    materialType: 'Katun',
    quantity: 6,
    unit: 'meter',
    color: 'Biru',
    condition: 'Baik',
    cleanliness: 'Bersih & Siap Pakai',
    qualityGrade: 'B',
    priceAmount: 11000,
    description:
      'SIMULASI — Sisa potongan kain katun warna biru sepanjang 6 meter dari konveksi mitra kedua di Samarinda. Dapat digabung dengan Lot A untuk memenuhi kebutuhan 12 meter.',
    handlingRule: 'Simpan terhindar dari kelembapan dan sinar matahari langsung.',
    pickupMethod: 'Ambil di workshop atau janji temu lokal Samarinda',
    verificationStatus: 'Terverifikasi (SIMULASI)',
  });

  await upsertMaterial({
    ownerId: owner2Id,
    name: '[SIMULASI] Perca Poliester Campuran',
    category: 'Kain Perca',
    materialType: 'Poliester',
    quantity: 8,
    unit: 'kg',
    color: 'Merah',
    condition: 'Cukup',
    cleanliness: 'Perlu Dicuci',
    qualityGrade: 'C',
    priceAmount: 5000,
    description:
      'SIMULASI — Potongan kecil kain perca poliester merah campuran, disarankan untuk isian bantal atau upcycling dekoratif setelah dicuci.',
    handlingRule: 'Sortir dan cuci terlebih dahulu sebelum digunakan.',
    pickupMethod: 'Ambil langsung di Kota Samarinda',
    verificationStatus: 'Belum Diverifikasi',
  });

  await upsertRequest(umkmId);

  console.log('\n[seed:judge] Selesai! Ringkasan data SIMULASI (is_demo=false, aman dijalankan ulang):');
  console.log('  - Pemilik Kain 1 : 7 meter Katun Biru (Lot A) + 4 meter Denim Biru Tua');
  console.log('  - Pemilik Kain 2 : 6 meter Katun Biru (Lot B) + 8 kg Perca Poliester Merah');
  console.log('  - Kebutuhan UMKM : 12 meter Katun Biru Baik di Samarinda (terpenuhi oleh gabungan 7 m + 6 m = 13 m)');
}

main()
  .catch((err) => {
    console.error('[seed:judge] Gagal menjalankan seed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await createPool().end().catch(() => undefined);
  });
