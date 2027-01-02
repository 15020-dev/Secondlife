import { auth } from './firebase.ts';
import type {
  CompatibilityMatchResult,
  CompatibilityRequirement,
  CompatibilitySortMode,
  CompatibilityWeights,
  MultiSupplierSuggestion,
  ScoreTierConfig,
} from '../shared/compatibilityEngine.ts';
import type { DemoPersonaKey, ItemStatusKey, ListingGroup, UserRole } from '../shared/constants.ts';

export interface SessionConfig {
  mode: 'live';
  demoPersona?: DemoPersonaKey;
}

export interface NotificationPreferences {
  requests: boolean;
  approvals: boolean;
  messages: boolean;
  statusUpdates: boolean;
  reminders: boolean;
  systemInfo: boolean;
  materialRecommendations?: boolean;
  newSupplier?: boolean;
  stockUpdates?: boolean;
  aiRecommendations?: boolean;
}

export interface AccessibilityPreferences {
  reducedMotion?: boolean;
  highContrast?: boolean;
  largeText?: boolean;
  strongFocus?: boolean;
}

export interface AppPreferences {
  language: 'id' | 'en';
  theme: 'light' | 'dark' | 'system';
  dateFormat?: 'id_long' | 'numeric' | 'iso';
  interfaceDensity?: 'comfortable' | 'compact';
  preferredCategories: string[];
  preferredLocation: string;
  preferredProvinceId?: string;
  preferredRegencyId?: string;
  preferredDistrictId?: string;
  autoLocationEnabled?: boolean;
  profilePrivacy: 'public' | 'community' | 'private';
  accessibility?: AccessibilityPreferences;
}

export interface ApiUser {
  id: number;
  uid: string;
  name: string;
  email: string;
  username?: string | null;
  avatarUrl?: string;
  bio?: string;
  role: UserRole;
  organization: string;
  location: string;
  provinceId?: string | null;
  regencyId?: string | null;
  districtId?: string | null;
  villageId?: string | null;
  contactPhone?: string;
  notificationPrefs?: NotificationPreferences;
  appPrefs?: AppPreferences;
  lastLoginAt?: string | null;
  isActive?: boolean;
  isAdmin?: boolean;
  emailVerified?: boolean;
  isDemo: boolean;
  demoPersona: string | null;
}

export interface MaterialAnalysisRecord {
  id: number;
  materialId: number;
  predictedCategory: string;
  predictedType: string;
  visualCharacteristics: string;
  estimatedCondition: string;
  recommendations: string[];
  confidence: string;
  missingInfo: string[];
  verificationNotes: string;
  userCorrection: string;
  thinkingSummary: string;
  accepted: boolean;
  modelUsed: string;
  createdAt: string;
}

export interface MaterialRecord {
  id: number;
  ownerId: number;
  ownerName: string;
  ownerOrg: string;
  name: string;
  category: string;
  materialType: string;
  quantity: number;
  unit: string;
  color: string;
  condition: string;
  cleanliness: string;
  qualityGrade: 'A' | 'B' | 'C';
  location: string;
  provinceId?: string | null;
  regencyId?: string | null;
  districtId?: string | null;
  villageId?: string | null;
  pickupAddressPrivate?: string;
  provinceName?: string;
  regencyName?: string;
  publicAreaLabel?: string;
  distanceKm?: number | null;
  imageUrl: string;
  verificationStatus: string;
  availabilityStatus: string;
  description: string;
  listingGroup: ListingGroup;
  itemStatus: ItemStatusKey;
  isFree: boolean;
  priceAmount: number | null;
  distanceLabel: string;
  pickupMethod: string;
  handlingRule: string;
  isDraft?: boolean;
  publishedAt?: string | null;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  latestAnalysis?: MaterialAnalysisRecord | null;
  isSaved?: boolean;
}

export interface InquiryRecord {
  id: number;
  materialId: number;
  materialName: string;
  listingGroup: ListingGroup;
  materialLocation: string;
  ownerId: number;
  ownerName: string;
  ownerOrg: string;
  senderId: number;
  senderName: string;
  senderOrg: string;
  inquiryType: 'contact' | 'request';
  message: string;
  requestedQuantity: number | null;
  status: string;
  createdAt: string;
}

export interface NotificationItem {
  id: string;
  type: 'approval' | 'inquiry' | 'tracking';
  title: string;
  description: string;
  timestamp: string;
  targetTab: string;
}

export interface RequestRecord {
  id: number;
  seekerId: number;
  seekerName: string;
  seekerOrg: string;
  requiredMaterial: string;
  category: string;
  materialType: string;
  requiredQuantity: number;
  unit: string;
  preferredColor: string;
  requiredCondition: string;
  minimumQuality: 'A' | 'B' | 'C';
  locationPreference: string;
  deadline: string;
  additionalRequirements: string;
  status: string;
  isDemo: boolean;
  createdAt: string;
}

export interface MatchResultItem {
  materialId: number;
  materialName: string;
  ownerId: number;
  ownerName: string;
  ownerOrg: string;
  quantity: number;
  unit: string;
  location: string;
  compatibilityScore: number;
  isCompatible: boolean;
  status: 'compatible' | 'warning' | 'incompatible';
  scoreBreakdown: {
    kategori: number;
    jenisKain: number;
    kondisi: number;
    kebersihan: number;
    kualitas: number;
    lokasi: number;
    kuantitas: number;
  };
  matchingReason: string;
  potentialIssues: string[];
}

export interface AggregationOption {
  label: string;
  selectedItems: Array<{
    materialId: number;
    materialName: string;
    ownerId: number;
    ownerName: string;
    ownerOrg: string;
    availableQuantity: number;
    allocatedQuantity: number;
    unit: string;
    compatibilityScore: number;
    location: string;
    materialType: string;
    condition: string;
    cleanliness: string;
    qualityGrade: string;
  }>;
  totalAvailableQuantity: number;
  totalAllocatedQuantity: number;
  targetQuantity: number;
  surplusQuantity: number;
  shortfallQuantity: number;
  meetsTarget: boolean;
  averageCompatibilityScore: number;
  explanation: string;
  potentialIssues: string[];
}

export interface ProposalItem {
  id: number;
  proposalId: number;
  materialId: number;
  ownerId: number;
  allocatedQuantity: number;
  ownerApprovalStatus: string;
  ownerDecisionReason: string;
  decidedAt: string | null;
  materialName: string;
  materialType: string;
  category: string;
  condition: string;
  cleanliness: string;
  qualityGrade: string;
  location: string;
  imageUrl: string;
  ownerName: string;
  ownerOrg: string;
  ownerPhone?: string;
}

export interface ProposalRecord {
  id: number;
  proposalCode: string;
  requestId: number;
  proposalSummary: string;
  totalQuantity: number;
  unit: string;
  distributionPlan: string;
  potentialIssues: string[];
  compatibilityScore: number;
  status: string;
  createdBy: string;
  thinkingSummary: string;
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  requiredMaterial: string;
  requiredQuantity: number;
  seekerId: number;
  seekerName: string;
  seekerOrg: string;
  seekerLocation: string;
  seekerPhone?: string;
  items: ProposalItem[];
  approvals: Array<{
    id: number;
    userId: number;
    actorRole: string;
    decision: string;
    reason: string;
    approvedAt: string;
    userName: string;
    userOrg: string;
  }>;
  tracking: Array<{
    id: number;
    status: string;
    notes: string;
    updatedAt: string;
    updatedByName: string | null;
  }>;
  utilizationReport: {
    id: number;
    utilizationType: string;
    description: string;
    evidenceUrl: string;
    confirmationStatus: string;
    createdAt: string;
  } | null;
  approvalSummary: {
    totalOwners: number;
    approvedOwners: number;
    rejectedOwners: number;
    seekerApproved: boolean;
    allApproved: boolean;
  };
}

export interface ActivityLogRecord {
  id: number;
  sessionId: string;
  stepOrder: number;
  toolName: string;
  action: string;
  argsSummary: Record<string, unknown>;
  resultSummary: Record<string, unknown>;
  status: string;
  createdAt: string;
  actorName?: string;
}

export interface CategoryRecord {
  id: number;
  listingGroup: ListingGroup;
  name: string;
  description: string;
  isActive?: boolean;
  sortOrder: number;
}

export interface ItemRequestRecord {
  id: number;
  materialId: number;
  materialName: string;
  listingGroup: ListingGroup;
  materialCategory: string;
  materialLocation: string;
  materialImageUrl: string;
  availableQuantity: number;
  materialUnit: string;
  isFree: boolean;
  priceAmount: number | null;
  requesterId: number;
  ownerId: number;
  requestedQuantity: number;
  unit: string;
  message: string;
  ownerNote: string;
  pickupNote: string;
  status: 'pending' | 'accepted' | 'rejected' | 'processing' | 'ready_for_pickup' | 'completed' | 'cancelled';
  statusLabel: string;
  stockDeducted: boolean;
  ownerName: string;
  ownerOrg: string;
  ownerPhone: string;
  requesterName: string;
  requesterOrg: string;
  requesterPhone: string;
  direction: 'incoming' | 'outgoing';
  receivedAt?: string | null;
  utilizationConfirmedAt?: string | null;
  utilizationNote?: string;
  completedAt: string | null;
  statusHistory?: Array<{
    id: number;
    fromStatus: string;
    toStatus: string;
    toStatusLabel: string;
    note: string;
    createdAt: string;
  }>;
  createdAt: string;
  updatedAt: string;
}

export interface ChatConversation {
  conversationKey: string;
  otherUserId: number;
  otherUserName: string;
  otherUserOrg: string;
  otherUserLocation: string;
  materialId: number | null;
  materialName: string;
  listingGroup: ListingGroup;
  lastMessage: string;
  lastMessageAt: string;
  lastSenderId: number;
  lastMessageDeleted?: boolean;
  unreadCount: number;
}

export interface ChatMessageRecord {
  id: number;
  conversationKey: string;
  materialId: number | null;
  senderId: number;
  recipientId: number;
  body: string;
  isRead: boolean;
  readAt: string | null;
  deletedForEveryoneAt?: string | null;
  canDeleteForEveryone?: boolean;
  createdAt: string;
}

export interface DbNotificationRecord {
  id: number;
  userId: number;
  type: 'request' | 'approval' | 'status' | 'message' | 'saved' | 'report' | 'system';
  title: string;
  description: string;
  targetTab: string;
  relatedId: number | null;
  isRead: boolean;
  createdAt: string;
}

export class ApiError extends Error {
  status?: number;
  isTransient: boolean;
  isTimeout: boolean;
  code?: string;

  constructor(
    message: string,
    options?: { status?: number; isTransient?: boolean; isTimeout?: boolean; code?: string },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = options?.status;
    this.isTransient = Boolean(options?.isTransient);
    this.isTimeout = Boolean(options?.isTimeout);
    this.code = options?.code;
  }
}

const RAW_API_BASE_URL = (() => {
  const candidate = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      // Domain apex secondlife.web.id me-redirect HTTP 308 ke www.secondlife.web.id (berisiko merusak POST/PATCH/OPTIONS).
      if (parsed.hostname === 'secondlife.web.id') {
        parsed.hostname = 'www.secondlife.web.id';
        return parsed.toString().replace(/\/+$/, '');
      }
      return candidate;
    }
  } catch {
    console.warn(
      '[API] VITE_API_BASE_URL bukan URL yang valid, menggunakan jalur same-origin /api.',
    );
  }
  return '';
})();
const DEFAULT_REQUEST_TIMEOUT_MS = 15_000;

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  const normalized = path.startsWith('/') ? path : `/${path}`;
  return RAW_API_BASE_URL ? `${RAW_API_BASE_URL}${normalized}` : normalized;
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = DEFAULT_REQUEST_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError' && !externalSignal?.aborted) {
      throw new ApiError(
        `Server tidak merespons dalam ${Math.round(timeoutMs / 1000)} detik. Periksa koneksi internet lalu klik Coba Lagi.`,
        {
          isTransient: true,
          isTimeout: true,
          code: 'TIMEOUT',
        },
      );
    }
    if (err instanceof TypeError) {
      throw new ApiError('Koneksi ke server sedang terputus. Periksa jaringanmu lalu coba kembali.', {
        isTransient: true,
      });
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

function dispatchSessionExpiredIfNeeded(message: string) {
  if (typeof window === 'undefined') return;
  const p = window.location.pathname || '/';
  if (p === '/login' || p === '/register' || p === '/forgot-password' || p === '/verify-email') {
    return;
  }
  window.dispatchEvent(
    new CustomEvent('sl-session-expired', {
      detail: { message },
    }),
  );
}

async function parseJsonResponse<T>(res: Response, fallbackError: string): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = (isJson ? await res.json().catch(() => ({})) : {}) as T & { error?: string };
  if (!res.ok) {
    throw new Error(
      data.error ||
        (!isJson
          ? 'Server API Second Life belum terhubung pada domain ini. Periksa konfigurasi deployment.'
          : fallbackError),
    );
  }
  if (!isJson && res.status !== 204) {
    throw new Error(
      'Server API mengembalikan format yang tidak sesuai. Pastikan alamat API benar dan coba lagi.',
    );
  }
  return data;
}

export async function fetchPublic(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers ?? {});
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetchWithTimeout(resolveApiUrl(input), { ...init, headers });
}

export async function fetchWithAuth(input: string, init: RequestInit = {}): Promise<Response> {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    dispatchSessionExpiredIfNeeded('Silakan masuk ke akun Second Life terlebih dahulu.');
    throw new Error('Silakan masuk ke akun SECOND LIFE terlebih dahulu.');
  }
  const token = await currentUser.getIdToken();
  const headers = new Headers(init.headers ?? {});
  headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetchWithTimeout(resolveApiUrl(input), { ...init, headers });
  if (res.status === 401) {
    dispatchSessionExpiredIfNeeded('Sesi masukmu sudah berakhir. Silakan masuk kembali.');
  }
  return res;
}

export async function fetchPublicCategories(): Promise<CategoryRecord[]> {
  const res = await fetchPublic('/api/public/categories');
  if (!res.ok) return [];
  const data = await parseJsonResponse<{ categories?: CategoryRecord[] }>(
    res,
    'Belum bisa memuat kategori.',
  ).catch(() => ({ categories: [] as CategoryRecord[] }));
  return data.categories ?? [];
}

export async function fetchPublicCatalog(params?: {
  group?: string;
  category?: string;
  status?: string;
  condition?: string;
  price?: string;
  availability?: string;
  location?: string;
  provinceId?: string;
  regencyId?: string;
  districtId?: string;
  materialType?: string;
  color?: string;
  unit?: string;
  minQty?: number;
  lat?: number;
  lng?: number;
  maxDistanceKm?: number;
  search?: string;
  sort?: string;
  page?: number;
  limit?: number;
  signal?: AbortSignal;
}): Promise<{
  items: MaterialRecord[];
  total: number;
  page: number;
  totalPages: number;
  isSimulatedOnly: boolean;
}> {
  const qs = new URLSearchParams();
  if (params?.group && params.group !== 'ALL' && params.group !== 'SEMUA') qs.set('group', params.group);
  if (params?.category && params.category !== 'Semua') qs.set('category', params.category);
  if (params?.status && params.status !== 'semua') qs.set('status', params.status);
  if (params?.condition && params.condition !== 'semua') qs.set('condition', params.condition);
  if (params?.price && params.price !== 'semua') qs.set('price', params.price);
  if (params?.availability && params.availability !== 'semua') qs.set('availability', params.availability);
  if (
    params?.location &&
    !['Semua Lokasi', 'semua', 'all_indonesia', 'indonesia'].includes(params.location)
  ) {
    qs.set('location', params.location);
  }
  if (params?.provinceId) qs.set('provinceId', params.provinceId);
  if (params?.regencyId) qs.set('regencyId', params.regencyId);
  if (params?.districtId) qs.set('districtId', params.districtId);
  if (params?.materialType && params.materialType !== 'semua') qs.set('materialType', params.materialType);
  if (params?.color && params.color !== 'semua') qs.set('color', params.color);
  if (params?.unit && params.unit !== 'semua') qs.set('unit', params.unit);
  if (params?.minQty && params.minQty > 0) qs.set('minQty', String(params.minQty));
  if (params?.lat !== undefined && Number.isFinite(params.lat)) qs.set('lat', String(params.lat));
  if (params?.lng !== undefined && Number.isFinite(params.lng)) qs.set('lng', String(params.lng));
  if (params?.maxDistanceKm && params.maxDistanceKm > 0) qs.set('maxDistanceKm', String(params.maxDistanceKm));
  if (params?.search) qs.set('search', params.search);
  if (params?.sort) qs.set('sort', params.sort);
  if (params?.page) qs.set('page', String(params.page));
  if (params?.limit) qs.set('limit', String(params.limit));

  const res = await fetchPublic(`/api/public/catalog?${qs.toString()}`, {
    signal: params?.signal,
  });
  const data = await parseJsonResponse<{
    items?: MaterialRecord[];
    total?: number;
    page?: number;
    totalPages?: number;
  }>(res, 'Belum bisa memuat daftar barang.');
  return {
    items: data.items ?? [],
    total: data.total ?? (data.items?.length ?? 0),
    page: data.page ?? 1,
    totalPages: data.totalPages ?? 1,
    isSimulatedOnly: false,
  };
}

export interface ExploreStatsResponse {
  regionFocus: {
    scope: 'indonesia' | 'province' | 'regency' | 'kalimantan' | 'samarinda';
    provinceId: string | null;
    regencyId: string | null;
    label: string;
  };
  stats: {
    materialTerdaftar: number;
    materialTersedia: number;
    totalPanjangMeter: number;
    totalQtyByUnit: Array<{ unit: string; total: number }>;
    kebutuhanUmkmAktif: number;
    jumlahRencanaMatching: number;
    matchingBerhasil: number;
    penyaluranSelesai: number;
    penerimaanDikonfirmasi: number;
    pemanfaatanDikonfirmasi: number;
    mitraJasaTerverifikasi: number;
  };
  note: string;
}

export interface PublicNeedRecord {
  id: number;
  seekerLabel: string;
  requiredMaterial: string;
  category: string;
  materialType: string;
  requiredQuantity: number;
  unit: string;
  preferredColor: string;
  requiredCondition: string;
  minimumQuality: string;
  publicAreaLabel: string;
  provinceId: string | null;
  regencyId: string | null;
  districtId: string | null;
  deadline: string;
  additionalRequirements: string;
  status: string;
  createdAt: string;
}

export async function fetchExploreStats(params?: {
  scope?: 'indonesia' | 'kalimantan' | 'samarinda';
  provinceId?: string;
  regencyId?: string;
  signal?: AbortSignal;
}): Promise<ExploreStatsResponse> {
  const qs = new URLSearchParams();
  if (params?.scope) qs.set('scope', params.scope);
  if (params?.provinceId) qs.set('provinceId', params.provinceId);
  if (params?.regencyId) qs.set('regencyId', params.regencyId);
  const res = await fetchPublic(`/api/public/explore-stats?${qs.toString()}`, {
    signal: params?.signal,
  });
  return parseJsonResponse<ExploreStatsResponse>(res, 'Gagal memuat statistik ekosistem.');
}

export async function fetchPublicNeeds(params?: {
  q?: string;
  materialType?: string;
  color?: string;
  condition?: string;
  status?: string;
  provinceId?: string;
  regencyId?: string;
  districtId?: string;
  minQty?: number;
  signal?: AbortSignal;
}): Promise<{ needs: PublicNeedRecord[]; total: number; privacyPolicy?: string }> {
  const qs = new URLSearchParams();
  if (params?.q) qs.set('q', params.q);
  if (params?.materialType && params.materialType !== 'semua') qs.set('materialType', params.materialType);
  if (params?.color && params.color !== 'semua') qs.set('color', params.color);
  if (params?.condition && params.condition !== 'semua') qs.set('condition', params.condition);
  if (params?.status && params.status !== 'semua') qs.set('status', params.status);
  if (params?.provinceId) qs.set('provinceId', params.provinceId);
  if (params?.regencyId) qs.set('regencyId', params.regencyId);
  if (params?.districtId) qs.set('districtId', params.districtId);
  if (params?.minQty && params.minQty > 0) qs.set('minQty', String(params.minQty));
  const res = await fetchPublic(`/api/public/needs?${qs.toString()}`, {
    signal: params?.signal,
  });
  const data = await parseJsonResponse<{
    needs?: PublicNeedRecord[];
    total?: number;
    privacyPolicy?: string;
  }>(res, 'Gagal memuat kebutuhan UMKM.');
  return {
    needs: data.needs ?? [],
    total: data.total ?? 0,
    privacyPolicy: data.privacyPolicy,
  };
}

async function buildHeaders(_session: SessionConfig, hasBody = false): Promise<Headers> {
  const headers = new Headers();
  if (hasBody) {
    headers.set('Content-Type', 'application/json');
  }
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Silakan masuk ke akun SECOND LIFE terlebih dahulu.');
  }
  const token = await user.getIdToken();
  headers.set('Authorization', `Bearer ${token}`);
  return headers;
}

export async function apiRequest<T>(
  session: SessionConfig,
  path: string,
  options: { method?: string; body?: unknown; signal?: AbortSignal; timeoutMs?: number } = {},
): Promise<T> {
  const hasBody = options.body !== undefined;
  const headers = await buildHeaders(session, hasBody);
  const res = await fetchWithTimeout(
    resolveApiUrl(path),
    {
      method: options.method ?? 'GET',
      headers,
      signal: options.signal,
      ...(hasBody ? { body: JSON.stringify(options.body) } : {}),
    },
    options.timeoutMs,
  );

  const contentType = res.headers.get('content-type') || '';
  const isJson = contentType.includes('application/json');
  const data = (isJson ? await res.json().catch(() => ({})) : {}) as {
    error?: string;
    code?: string;
  } & T;

  if (res.status === 401 && path !== '/api/me') {
    dispatchSessionExpiredIfNeeded(
      data.error || 'Sesi masukmu sudah berakhir. Silakan masuk kembali ya.',
    );
  }
  if (!res.ok) {
    const isTransient = res.status >= 500 || res.status === 429 || res.status === 408;
    throw new ApiError(
      data.error ||
        (res.status === 401
          ? 'Sesi masukmu sudah berakhir. Silakan masuk kembali ya.'
          : res.status === 403
            ? 'Kamu belum punya izin untuk melakukan tindakan ini.'
            : res.status === 404
              ? !isJson
                ? 'Server API Second Life belum terhubung pada domain ini. Periksa konfigurasi VITE_API_BASE_URL dan deployment backend.'
                : 'Data yang dicari tidak ditemukan.'
              : 'Terjadi kesalahan saat memproses permintaan. Coba lagi sebentar.'),
      { status: res.status, isTransient },
    );
  }
  if (!isJson && res.status !== 204) {
    throw new ApiError(
      'Server API mengembalikan format yang tidak sesuai. Pastikan alamat API benar dan coba lagi.',
      { status: res.status, isTransient: true },
    );
  }
  return data;
}

export interface AgentConversationState {
  sessionId: string;
  lastIntent?: string;
  keyword?: string;
  listingGroup?: ListingGroup;
  location?: string;
  minQuantity?: number;
  unit?: string;
  isFreeOnly?: boolean;
  lastItemIds?: number[];
  awaitingLocationFor?: boolean;
  awaitingQuantityFor?: boolean;
  pendingConfirmation?: AgentPendingConfirmation | null;
}

export interface AgentExecutedStep {
  stepNumber: number;
  label: string;
  toolName?: string;
  status: 'done' | 'skipped' | 'warning';
  detail: string;
  durationMs: number;
}

export interface AgentItemResult {
  id: number;
  name: string;
  category: string;
  materialType: string;
  listingGroup: ListingGroup;
  quantity: number;
  unit: string;
  condition: string;
  cleanliness: string;
  location: string;
  locationLabel: string;
  isFree: boolean;
  priceAmount: number | null;
  priceText: string;
  availabilityStatus: string;
  availabilityLabel: string;
  ownerName: string;
  ownerOrg: string;
  distanceLabel: string;
  imageUrl: string;
  handlingRule: string;
  pickupMethod: string;
  description: string;
}

export interface AgentReuseRecommendation {
  materialKey: string;
  title: string;
  ideas: string[];
  conditionNote: string;
  safetyNote: string;
  matchingGroup: ListingGroup;
}

export interface AgentRequestStatusItem {
  id: number;
  kind: 'request' | 'inquiry' | 'proposal';
  code?: string;
  title: string;
  quantityText?: string;
  locationLabel?: string;
  statusLabel: string;
  note: string;
  updatedAt: string;
}

export interface AgentPendingConfirmationOwner {
  materialId?: number;
  materialName?: string;
  ownerName: string;
  quantity: number;
  unit: string;
  location?: string;
}

export interface AgentPendingConfirmation {
  actionId: string;
  actionType: 'create_request' | 'create_inquiry' | 'update_listing' | 'create_rescue_proposal';
  title: string;
  summary: string;
  materialId?: number;
  materialName?: string;
  ownerName?: string;
  owners?: AgentPendingConfirmationOwner[];
  proposedStatus?: string;
  requestId?: number;
  materialIds?: number[];
  proposalSummary?: string;
  distributionPlan?: string;
  thinkingSummary?: string;
  requiredMaterial: string;
  category: string;
  materialType: string;
  quantity: number;
  unit: string;
  location: string;
  notes: string;
}

export interface AgentProviderStatus {
  mode: 'deepseek' | 'openai-compatible' | 'rule-based-local';
  label: string;
  providerName: string;
  modelName: string | null;
  isLlmActive: boolean;
  isVisionConfigured: boolean;
  fallbackReason?: 'no_api_key' | 'llm_error' | null;
  fallbackError?: string | null;
  disclaimer: string;
}

export interface AgentPlanStep {
  step: number;
  label: string;
  toolName: string;
  status: 'done' | 'waiting_approval' | 'skipped';
}

export interface AgentChatResponse {
  sessionId: string;
  intent: string;
  reply: string;
  state: AgentConversationState;
  executedSteps: AgentExecutedStep[];
  items: AgentItemResult[];
  alternatives: AgentItemResult[];
  alternativesHeading?: string;
  recommendations: AgentReuseRecommendation[];
  requestStatuses: AgentRequestStatusItem[];
  pendingConfirmation: AgentPendingConfirmation | null;
  quickActions?: Array<{
    label: string;
    action: 'send_message' | 'navigate';
    value: string;
  }>;
  followUpSuggestions: string[];
  notice?: string;
  providerStatus?: AgentProviderStatus;
  plan?: AgentPlanStep[];
  toolCallCount?: number;
  approvalActionId?: string | null;
  usedLlm?: boolean;
  createdProposalId?: number;
  compatibilityMatches?: CompatibilityMatchResult[];
  multiSupplierSuggestion?: MultiSupplierSuggestion | null;
}

export interface CompatibilityMatchApiResponse {
  requirement: CompatibilityRequirement;
  weights: CompatibilityWeights;
  tiers: ScoreTierConfig[];
  totalEvaluated: number;
  matches: CompatibilityMatchResult[];
  multiSupplierSuggestion: MultiSupplierSuggestion | null;
  hasMissingDataResults: boolean;
  aiOverview: string;
  usedLlm: boolean;
  fallbackReason?: 'no_api_key' | 'timeout' | 'llm_error' | null;
  timingMs?: number;
  providerLabel: string;
  isLiveDb: boolean;
}

export async function runCompatibilityMatch(
  payload: CompatibilityRequirement & { sortBy?: CompatibilitySortMode },
  signal?: AbortSignal,
): Promise<CompatibilityMatchApiResponse> {
  const res = await fetchPublic('/api/public/compatibility/match', {
    method: 'POST',
    body: JSON.stringify(payload),
    signal,
  });
  return parseJsonResponse<CompatibilityMatchApiResponse>(
    res,
    'Belum dapat menghitung skor kecocokan material saat ini.',
  );
}

export interface ProfileSummaryResponse {
  stats: {
    publishedListings: number;
    draftListings: number;
    incomingRequests: number;
    outgoingRequests: number;
    completedRequests: number;
    utilizationConfirmedCount: number;
    favoritesCount: number;
  };
  badges: Array<{
    id: string;
    title: string;
    description: string;
    earned: boolean;
  }>;
  recentActivity: Array<{
    id: number;
    action: string;
    summary: string;
    createdAt: string;
  }>;
}

export interface AccountDeletionRequestRecord {
  id: number;
  userId: number;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  adminNote: string;
  createdAt: string;
  resolvedAt: string | null;
}

export async function fetchAgentStatus(session: SessionConfig): Promise<{
  providerStatus: AgentProviderStatus;
  tools: Array<{ name: string; description: string; mutating: boolean; requiresApproval: boolean }>;
}> {
  return apiRequest(session, '/api/agent/status');
}

export async function decideAgentApprovalRequest(
  session: SessionConfig,
  actionId: string,
  payload: { confirmed: boolean; decisionNote?: string },
): Promise<{
  ok: boolean;
  cancelled?: boolean;
  reply: string;
  executedSteps: AgentExecutedStep[];
  createdId?: number;
}> {
  return apiRequest(session, `/api/agent/approvals/${encodeURIComponent(actionId)}/decide`, {
    method: 'POST',
    body: payload,
  });
}

export async function fetchProfileSummary(session: SessionConfig): Promise<ProfileSummaryResponse> {
  return apiRequest<ProfileSummaryResponse>(session, '/api/me/profile-summary');
}

export async function updateMyPreferences(
  session: SessionConfig,
  payload: {
    notificationPrefs?: Partial<NotificationPreferences>;
    appPrefs?: Partial<AppPreferences>;
  },
): Promise<{
  notificationPrefs: NotificationPreferences;
  appPrefs: AppPreferences;
  message: string;
}> {
  return apiRequest(session, '/api/me/preferences', {
    method: 'PATCH',
    body: payload,
  });
}

export async function fetchDeletionRequest(
  session: SessionConfig,
): Promise<{ request: AccountDeletionRequestRecord | null }> {
  return apiRequest(session, '/api/me/deletion-request');
}

export async function submitDeletionRequest(
  session: SessionConfig,
  reason: string,
): Promise<{ request: AccountDeletionRequestRecord; message: string }> {
  return apiRequest(session, '/api/me/deletion-request', {
    method: 'POST',
    body: { reason },
  });
}

export async function cancelDeletionRequest(
  session: SessionConfig,
): Promise<{ request: AccountDeletionRequestRecord; message: string }> {
  return apiRequest(session, '/api/me/deletion-request', {
    method: 'DELETE',
  });
}

export async function revokeOtherSessions(
  session: SessionConfig,
): Promise<{ ok: boolean; revokedAllDevices: boolean; message: string }> {
  return apiRequest(session, '/api/me/revoke-sessions', { method: 'POST' });
}

export interface PrivateCoordinatesRecord {
  latitude: number;
  longitude: number;
  accuracyMeters: number | null;
  precisionLevel: string;
  isPublic: boolean;
  consentGranted: boolean;
  updatedAt?: string | null;
}

export async function fetchMyPrivateCoordinates(
  session: SessionConfig,
): Promise<{ hasCoordinates: boolean; coordinates: PrivateCoordinatesRecord | null }> {
  return apiRequest(session, '/api/locations/my-coordinates');
}

export async function saveMyPrivateCoordinates(
  session: SessionConfig,
  payload: {
    latitude: number;
    longitude: number;
    accuracyMeters?: number | null;
    consentGranted: true;
  },
): Promise<{ saved: boolean; isPublic: boolean }> {
  return apiRequest(session, '/api/locations/my-coordinates', {
    method: 'POST',
    body: payload,
  });
}

export async function deleteMyPrivateCoordinates(
  session: SessionConfig,
): Promise<{ deleted: boolean }> {
  return apiRequest(session, '/api/locations/my-coordinates', {
    method: 'DELETE',
  });
}

export interface ReverseGeocodeResult {
  provinceId: string;
  provinceName: string;
  regencyId: string;
  regencyName: string;
  districtId: string;
  districtName: string;
  publicLabel: string;
  matchSource: 'nominatim' | 'nearest_centroid';
}

export async function reverseGeocodeLocation(
  latitude: number,
  longitude: number,
  signal?: AbortSignal,
): Promise<ReverseGeocodeResult> {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 12_000);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);
  try {
    const res = await fetch(resolveApiUrl('/api/locations/reverse-geocode'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ latitude, longitude }),
      signal: controller.signal,
    });
    const data = (await res.json().catch(() => ({}))) as Partial<ReverseGeocodeResult> & {
      error?: string;
    };
    if (!res.ok || !data.provinceId || !data.regencyId) {
      throw new Error(
        data.error || 'Gagal mengenali provinsi, kabupaten/kota, dan kecamatan dari koordinat.',
      );
    }
    return {
      provinceId: String(data.provinceId),
      provinceName: String(data.provinceName || ''),
      regencyId: String(data.regencyId),
      regencyName: String(data.regencyName || ''),
      districtId: String(data.districtId || ''),
      districtName: String(data.districtName || ''),
      publicLabel: String(data.publicLabel || ''),
      matchSource: data.matchSource === 'nominatim' ? 'nominatim' : 'nearest_centroid',
    };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Deteksi wilayah otomatis melewati batas waktu. Silakan pilih manual.');
    }
    throw err instanceof Error
      ? err
      : new Error('Deteksi wilayah otomatis gagal. Silakan pilih manual.');
  } finally {
    window.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onAbort);
  }
}

export async function clearMySavedLocation(
  session: SessionConfig,
): Promise<{ cleared: boolean; user?: ApiUser }> {
  return apiRequest(session, '/api/locations/my-location', {
    method: 'DELETE',
  });
}

export async function confirmItemUtilization(
  session: SessionConfig,
  requestId: number,
  utilizationNote: string,
): Promise<{ request: ItemRequestRecord; message: string }> {
  return apiRequest(session, `/api/item-requests/${requestId}/utilization`, {
    method: 'POST',
    body: { utilizationNote },
  });
}

export async function sendAgentMessage(
  session: SessionConfig,
  payload: {
    message: string;
    sessionId?: string;
    state?: AgentConversationState | null;
  },
  signal?: AbortSignal,
): Promise<AgentChatResponse> {
  return apiRequest<AgentChatResponse>(session, '/api/agent/chat', {
    method: 'POST',
    body: payload,
    signal,
    timeoutMs: 90_000,
  });
}

export async function queueAgentApproval(
  session: SessionConfig,
  payload: {
    sessionId: string;
    action: {
      actionType: 'create_request' | 'create_inquiry';
      materialId?: number;
      requiredMaterial?: string;
      category?: string;
      materialType?: string;
      quantity: number;
      unit?: string;
      location: string;
      notes?: string;
    };
  },
): Promise<{ ok: boolean; action: AgentPendingConfirmation }> {
  return apiRequest<{ ok: boolean; action: AgentPendingConfirmation }>(
    session,
    '/api/agent/approvals/queue',
    {
      method: 'POST',
      body: payload,
    },
  );
}

export async function confirmAgentAction(
  session: SessionConfig,
  payload: {
    sessionId: string;
    confirmed: boolean;
    actionId: string;
    overrides?: {
      quantity?: number;
      location?: string;
      notes?: string;
    };
  },
): Promise<{
  ok: boolean;
  cancelled?: boolean;
  statusCode?: number;
  reply: string;
  executedSteps: AgentExecutedStep[];
  createdId?: number;
}> {
  return apiRequest(session, '/api/agent/confirm-action', {
    method: 'POST',
    body: payload,
  });
}

export async function resetAgentSession(
  session: SessionConfig,
  sessionId: string,
): Promise<void> {
  await apiRequest(session, '/api/agent/reset-session', {
    method: 'POST',
    body: { sessionId },
  }).catch(() => undefined);
}

export async function streamAgentRun(
  session: SessionConfig,
  payload: { goal: string; requestId?: number },
  onEvent: (event: { type: string; data: Record<string, unknown> }) => void,
): Promise<void> {
  const headers = await buildHeaders(session, true);
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 45_000);
  let res: Response;
  try {
    res = await fetch(resolveApiUrl('/api/agent/run'), {
      method: 'POST',
      headers,
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
  } catch (err) {
    window.clearTimeout(timeout);
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Server AI membutuhkan waktu terlalu lama untuk merespons. Coba lagi ya.');
    }
    throw err;
  }

  try {
    if (res.status === 401) {
      dispatchSessionExpiredIfNeeded('Sesi masukmu sudah berakhir. Silakan masuk kembali ya.');
    }
    if (!res.ok) {
      const contentType = res.headers.get('content-type') || '';
      const isJson = contentType.includes('application/json');
      const errData = (isJson ? await res.json().catch(() => ({})) : {}) as { error?: string };
      throw new Error(
        errData.error || 'Maaf, pencariannya sedang bermasalah. Coba beberapa saat lagi, ya.',
      );
    }

    const reader = res.body?.getReader();
    if (!reader) {
      throw new Error('Aliran respons sedang tidak tersedia. Coba ulangi sebentar, ya.');
    }

    const decoder = new TextDecoder('utf-8');
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const parts = buffer.split('\n\n');
      buffer = parts.pop() ?? '';

      for (const part of parts) {
        const line = part.trim();
        if (!line.startsWith('data:')) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr) as { type: string; data: Record<string, unknown> };
          onEvent(parsed);
        } catch {
          // Lewati frame SSE yang tidak lengkap
        }
      }
    }
  } finally {
    window.clearTimeout(timeout);
  }
}
