import { apiRequest, type AgentProviderStatus, type SessionConfig } from './api.ts';
import type { ListingGroup, SupportedLocation } from '../shared/constants.ts';
import type {
  AnalysisMethod,
  ContaminationLevel,
  DamageLevel,
  MaterialGroupKey,
  SortingClassKey,
} from '../shared/materialTaxonomy.ts';

export interface SmartComponentItem {
  name: string;
  materialGroup: MaterialGroupKey;
  subcategory: string;
  confidence: string;
  needsVerification: boolean;
  note: string;
}

export interface SmartRecommendationItem {
  title: string;
  method: string;
  description: string;
  reason: string;
  channel: 'ITEMS' | 'FOOD' | 'SERVICE' | 'SPECIAL';
}

export interface SmartSafetyWarning {
  label: string;
  warning: string;
  guidance: string;
}

export interface SmartTraceStep {
  step: number;
  toolName: string;
  label: string;
  status: 'done' | 'warning' | 'skipped';
  detail: string;
  durationMs: number;
}

export interface SmartMaterialAnalysisData {
  id?: number;
  title: string;
  analysisMethod: AnalysisMethod;
  inputText: string;
  imageUrl: string;
  materialGroup: MaterialGroupKey;
  materialGroupLabel?: string;
  subcategory: string;
  listingGroup: ListingGroup;
  detectedComponents: SmartComponentItem[];
  quantity: number;
  unit: string;
  condition: string;
  cleanliness: string;
  damageLevel: DamageLevel;
  contaminationLevel: ContaminationLevel;
  sizeNote: string;
  sortingClass: SortingClassKey;
  sortingClassLabel?: string;
  sortingReason: string;
  reusePotential: {
    reusable: number;
    repairable: number;
    upcyclable: number;
    recyclable: number;
    organic: number;
    basis: string;
  };
  recommendations: SmartRecommendationItem[];
  specialHandlingFlag: boolean;
  safetyWarnings: SmartSafetyWarning[];
  uncertaintyNotes: string;
  missingInfo: string[];
  location: SupportedLocation;
  providerUsed: 'deepseek' | 'rule-based-local';
  confidenceLevel: string;
  userCorrected?: boolean;
  correctionHistory?: Array<{
    correctedAt: string;
    previousGroup: string;
    previousSubcategory: string;
    previousSortingClass: string;
    newGroup: string;
    newSubcategory: string;
    newSortingClass: string;
    note: string;
  }>;
  linkedDraftMaterialId?: number | null;
  createdAt?: string;
  trace?: SmartTraceStep[];
}

export interface SmartMatchResponse {
  compatibleNeeds: Array<{
    id: number;
    title: string;
    quantity: number;
    unit: string;
    location: string;
    conditionRequired: string;
    compatibility: {
      compatible: boolean;
      score: number;
      status: 'compatible' | 'conditional' | 'incompatible';
      reasons: string[];
      warnings: string[];
    };
  }>;
  rejectedNeeds: Array<{ id: number; title: string; reasons: string[] }>;
  compatibleOffers: Array<{
    id: number;
    name: string;
    quantity: number;
    unit: string;
    location: string;
    condition: string;
    isFree: boolean;
    priceAmount: number | null;
    compatibility: {
      compatible: boolean;
      score: number;
      status: 'compatible' | 'conditional' | 'incompatible';
      reasons: string[];
      warnings: string[];
    };
  }>;
  quantityMatch: {
    totalAvailable: number;
    unit: string;
    unallocatedRemainder: number;
    notice: string;
    recommendations: Array<{
      needId: number;
      title: string;
      requestedQty: number;
      unit: string;
      location: string;
      coveragePercent: number;
      suggestedNonBindingQty: number;
      fitLabel: string;
    }>;
  };
}

export interface SmartDashboardResponse {
  summary: {
    totalAnalyzed: number;
    myAnalyzed: number;
    reusable: number;
    repairable: number;
    upcyclable: number;
    recyclable: number;
    organicProcessing: number;
    specialHandling: number;
    needsVerification: number;
    correctedCount: number;
  };
  categoryDistribution: Array<{
    key: string;
    label: string;
    count: number;
    colorBg: string;
  }>;
  topNeededMaterials: Array<{
    category: string;
    count: number;
    totalQuantity: number;
  }>;
  recentActivity: Array<{
    id: number;
    toolName: string;
    status: string;
    durationMs: number;
    createdAt: string;
    outputSummary: Record<string, unknown>;
  }>;
  recentRecommendations: Array<
    SmartRecommendationItem & {
      analysisId: number;
      materialTitle: string;
      sortingClass: string;
    }
  >;
  providerStatus: AgentProviderStatus;
}

export async function runSmartMaterialAnalysis(
  session: SessionConfig,
  payload: {
    method: AnalysisMethod;
    title?: string;
    text?: string;
    imageDataUrl?: string;
    manualGroup?: MaterialGroupKey;
    manualSubcategory?: string;
    quantity?: number;
    unit?: string;
    condition?: string;
    cleanliness?: string;
    damageLevel?: DamageLevel;
    contaminationLevel?: ContaminationLevel;
    sizeNote?: string;
    location?: SupportedLocation;
    saveImmediately?: boolean;
  },
) {
  return apiRequest<{
    analysis: SmartMaterialAnalysisData;
    saved: SmartMaterialAnalysisData | null;
  }>(session, '/api/smart-material/analyze', {
    method: 'POST',
    body: payload,
  });
}

export async function fetchSmartAnalyses(
  session: SessionConfig,
  filters?: { group?: string; sortingClass?: string; search?: string },
) {
  const qs = new URLSearchParams();
  if (filters?.group) qs.set('group', filters.group);
  if (filters?.sortingClass) qs.set('sortingClass', filters.sortingClass);
  if (filters?.search) qs.set('search', filters.search);
  const query = qs.toString();
  return apiRequest<{ items: SmartMaterialAnalysisData[] }>(
    session,
    `/api/smart-material/analyses${query ? `?${query}` : ''}`,
  );
}

export async function saveSmartCorrection(
  session: SessionConfig,
  id: number,
  body: {
    materialGroup: MaterialGroupKey;
    subcategory: string;
    sortingClass: SortingClassKey;
    condition?: string;
    cleanliness?: string;
    note?: string;
  },
) {
  return apiRequest<{ item: SmartMaterialAnalysisData; note: string }>(
    session,
    `/api/smart-material/analyses/${id}`,
    { method: 'PATCH', body },
  );
}

export async function deleteSmartAnalysis(session: SessionConfig, id: number) {
  return apiRequest<{ ok: boolean; id: number }>(
    session,
    `/api/smart-material/analyses/${id}`,
    { method: 'DELETE' },
  );
}

export async function matchSmartAnalysis(session: SessionConfig, id: number) {
  return apiRequest<SmartMatchResponse>(
    session,
    `/api/smart-material/analyses/${id}/match`,
    { method: 'POST' },
  );
}

export async function convertAnalysisToDraft(
  session: SessionConfig,
  id: number,
  priceAmount: number,
) {
  return apiRequest<{ draft: { id: number; name: string }; message: string }>(
    session,
    `/api/smart-material/analyses/${id}/to-draft`,
    { method: 'POST', body: { priceAmount } },
  );
}

export async function checkPairwiseCompatibility(
  session: SessionConfig,
  itemA: {
    materialGroup: MaterialGroupKey;
    subcategory: string;
    condition: string;
    cleanliness: string;
    contaminationLevel: ContaminationLevel;
  },
  itemB: {
    materialGroup: MaterialGroupKey;
    subcategory: string;
    condition: string;
    cleanliness: string;
    contaminationLevel: ContaminationLevel;
  },
) {
  return apiRequest<{
    compatible: boolean;
    score: number;
    status: 'compatible' | 'conditional' | 'incompatible';
    reasons: string[];
    warnings: string[];
  }>(session, '/api/smart-material/check-compatibility', {
    method: 'POST',
    body: { itemA, itemB },
  });
}

export async function prepareSmartRequestApproval(
  session: SessionConfig,
  body: { materialId: number; quantity: number; message?: string },
) {
  return apiRequest<{
    pendingConfirmation: {
      actionId: string;
      title: string;
      summary: string;
      materialId: number;
      quantity: number;
    };
    message: string;
  }>(session, '/api/smart-material/request-approval', {
    method: 'POST',
    body,
  });
}

export async function fetchSmartDashboard(session: SessionConfig) {
  return apiRequest<SmartDashboardResponse>(
    session,
    '/api/smart-material/dashboard',
  );
}
