import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  role: text('role').notNull().default('both'), // 'owner' | 'seeker' | 'both'
  organization: text('organization').notNull().default(''),
  location: text('location').notNull().default('indonesia'),
  provinceId: text('province_id'),
  regencyId: text('regency_id'),
  districtId: text('district_id'),
  villageId: text('village_id'),
  contactPhone: text('contact_phone').notNull().default(''),
  isActive: boolean('is_active').notNull().default(true),
  isAdmin: boolean('is_admin').notNull().default(false),
  emailVerified: boolean('email_verified').notNull().default(false),
  username: text('username'),
  avatarUrl: text('avatar_url').notNull().default(''),
  bio: text('bio').notNull().default(''),
  notificationPrefs: jsonb('notification_prefs')
    .$type<{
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
    }>()
    .notNull()
    .default({
      requests: true,
      approvals: true,
      messages: true,
      statusUpdates: true,
      reminders: true,
      systemInfo: true,
      materialRecommendations: true,
      newSupplier: true,
      stockUpdates: true,
      aiRecommendations: true,
    }),
  appPrefs: jsonb('app_prefs')
    .$type<{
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
      accessibility?: {
        reducedMotion?: boolean;
        highContrast?: boolean;
        largeText?: boolean;
        strongFocus?: boolean;
      };
    }>()
    .notNull()
    .default({
      language: 'id',
      theme: 'light',
      dateFormat: 'id_long',
      interfaceDensity: 'comfortable',
      preferredCategories: ['ITEMS', 'FOOD', 'SERVICE'],
      preferredLocation: 'semua',
      profilePrivacy: 'public',
      accessibility: {
        reducedMotion: false,
        highContrast: false,
        largeText: false,
        strongFocus: false,
      },
    }),
  lastLoginAt: timestamp('last_login_at'),
  isDemo: boolean('is_demo').notNull().default(false),
  demoPersona: text('demo_persona'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const materials = pgTable('materials', {
  id: serial('id').primaryKey(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  materialType: text('material_type').notNull(),
  quantity: doublePrecision('quantity').notNull(),
  unit: text('unit').notNull().default('kg'),
  color: text('color').notNull().default('Campuran'),
  condition: text('condition').notNull().default('Baik'),
  cleanliness: text('cleanliness').notNull().default('Bersih & Siap Pakai'),
  qualityGrade: text('quality_grade').notNull().default('A'),
  location: text('location').notNull().default('indonesia'),
  provinceId: text('province_id'),
  regencyId: text('regency_id'),
  districtId: text('district_id'),
  villageId: text('village_id'),
  imageUrl: text('image_url').notNull().default(''),
  verificationStatus: text('verification_status').notNull().default('Belum Diverifikasi'),
  availabilityStatus: text('availability_status').notNull().default('available'),
  description: text('description').notNull().default(''),
  // Ekstensi marketplace komunitas (ITEMS / FOOD / SERVICE)
  listingGroup: text('listing_group').notNull().default('ITEMS'), // 'ITEMS' | 'FOOD' | 'SERVICE'
  itemStatus: text('item_status').notNull().default('barang_bekas'), // 'belum_tahu' | 'barang_bekas' | 'bahan_daur_ulang'
  isFree: boolean('is_free').notNull().default(false),
  priceAmount: integer('price_amount'), // wajib > 0 untuk seluruh penawaran baru (dijaga oleh constraint DB)
  distanceLabel: text('distance_label').notNull().default('Sekitar lokasi'),
  pickupMethod: text('pickup_method').notNull().default('Ambil langsung di lokasi umum atau janji temu'),
  handlingRule: text('handling_rule').notNull().default(''),
  isDraft: boolean('is_draft').notNull().default(false),
  publishedAt: timestamp('published_at'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const savedItems = pgTable(
  'saved_items',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    materialId: integer('material_id')
      .references(() => materials.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('saved_items_user_material_idx').on(table.userId, table.materialId)],
);

export const itemInquiries = pgTable('item_inquiries', {
  id: serial('id').primaryKey(),
  materialId: integer('material_id')
    .references(() => materials.id, { onDelete: 'cascade' })
    .notNull(),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  inquiryType: text('inquiry_type').notNull().default('request'), // 'contact' | 'request'
  message: text('message').notNull(),
  requestedQuantity: doublePrecision('requested_quantity'),
  status: text('status').notNull().default('sent'), // 'sent' | 'replied' | 'closed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const materialAnalyses = pgTable('material_analyses', {
  id: serial('id').primaryKey(),
  materialId: integer('material_id')
    .references(() => materials.id, { onDelete: 'cascade' })
    .notNull(),
  predictedCategory: text('predicted_category').notNull(),
  predictedType: text('predicted_type').notNull(),
  visualCharacteristics: text('visual_characteristics').notNull(),
  estimatedCondition: text('estimated_condition').notNull(),
  recommendations: jsonb('recommendations').$type<string[]>().notNull().default([]),
  confidence: text('confidence').notNull().default('Sedang'),
  missingInfo: jsonb('missing_info').$type<string[]>().notNull().default([]),
  verificationNotes: text('verification_notes').notNull(),
  userCorrection: text('user_correction').notNull().default(''),
  thinkingSummary: text('thinking_summary').notNull().default(''),
  accepted: boolean('accepted').notNull().default(false),
  modelUsed: text('model_used').notNull().default('deepseek-flash'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const materialRequests = pgTable('material_requests', {
  id: serial('id').primaryKey(),
  seekerId: integer('seeker_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  requiredMaterial: text('required_material').notNull(),
  category: text('category').notNull(),
  materialType: text('material_type').notNull(),
  requiredQuantity: doublePrecision('required_quantity').notNull(),
  unit: text('unit').notNull().default('kg'),
  preferredColor: text('preferred_color').notNull().default('Bebas'),
  requiredCondition: text('required_condition').notNull().default('Baik'),
  minimumQuality: text('minimum_quality').notNull().default('B'),
  locationPreference: text('location_preference').notNull().default('indonesia'),
  locationScope: text('location_scope').notNull().default('regency'), // 'all_indonesia' | 'all_kalimantan' | 'province' | 'regency' | 'district'
  provinceId: text('province_id'),
  regencyId: text('regency_id'),
  districtId: text('district_id'),
  villageId: text('village_id'),
  deadline: text('deadline').notNull().default(''),
  additionalRequirements: text('additional_requirements').notNull().default(''),
  status: text('status').notNull().default('open'),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const materialMatches = pgTable('material_matches', {
  id: serial('id').primaryKey(),
  requestId: integer('request_id')
    .references(() => materialRequests.id, { onDelete: 'cascade' })
    .notNull(),
  materialId: integer('material_id')
    .references(() => materials.id, { onDelete: 'cascade' })
    .notNull(),
  compatibilityScore: doublePrecision('compatibility_score').notNull(),
  scoreBreakdown: jsonb('score_breakdown')
    .$type<Record<string, number>>()
    .notNull()
    .default({}),
  matchingReason: text('matching_reason').notNull(),
  potentialIssues: jsonb('potential_issues').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('compatible'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rescueProposals = pgTable('rescue_proposals', {
  id: serial('id').primaryKey(),
  proposalCode: text('proposal_code').notNull().unique(),
  requestId: integer('request_id')
    .references(() => materialRequests.id, { onDelete: 'cascade' })
    .notNull(),
  proposalSummary: text('proposal_summary').notNull(),
  totalQuantity: doublePrecision('total_quantity').notNull(),
  unit: text('unit').notNull().default('kg'),
  distributionPlan: text('distribution_plan').notNull(),
  potentialIssues: jsonb('potential_issues').$type<string[]>().notNull().default([]),
  compatibilityScore: doublePrecision('compatibility_score').notNull().default(0),
  status: text('status').notNull().default('pending_approval'),
  createdBy: text('created_by').notNull().default('agent'),
  thinkingSummary: text('thinking_summary').notNull().default(''),
  isDemo: boolean('is_demo').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const rescueProposalItems = pgTable('rescue_proposal_items', {
  id: serial('id').primaryKey(),
  proposalId: integer('proposal_id')
    .references(() => rescueProposals.id, { onDelete: 'cascade' })
    .notNull(),
  materialId: integer('material_id')
    .references(() => materials.id, { onDelete: 'cascade' })
    .notNull(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  allocatedQuantity: doublePrecision('allocated_quantity').notNull(),
  ownerApprovalStatus: text('owner_approval_status').notNull().default('pending'),
  ownerDecisionReason: text('owner_decision_reason').notNull().default(''),
  decidedAt: timestamp('decided_at'),
});

export const approvals = pgTable('approvals', {
  id: serial('id').primaryKey(),
  proposalId: integer('proposal_id')
    .references(() => rescueProposals.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  actorRole: text('actor_role').notNull(),
  decision: text('decision').notNull(),
  reason: text('reason').notNull().default(''),
  approvedAt: timestamp('approved_at').defaultNow().notNull(),
});

export const rescueTracking = pgTable('rescue_tracking', {
  id: serial('id').primaryKey(),
  proposalId: integer('proposal_id')
    .references(() => rescueProposals.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull(),
  notes: text('notes').notNull().default(''),
  updatedBy: integer('updated_by').references(() => users.id, { onDelete: 'set null' }),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const utilizationReports = pgTable('utilization_reports', {
  id: serial('id').primaryKey(),
  proposalId: integer('proposal_id')
    .references(() => rescueProposals.id, { onDelete: 'cascade' })
    .notNull(),
  recipientId: integer('recipient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  utilizationType: text('utilization_type').notNull(),
  description: text('description').notNull(),
  evidenceUrl: text('evidence_url').notNull().default(''),
  confirmationStatus: text('confirmation_status').notNull().default('confirmed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agentSessions = pgTable('agent_sessions', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  scope: text('scope').notNull().default('demo'),
  title: text('title').notNull(),
  previousInteractionId: text('previous_interaction_id'),
  status: text('status').notNull().default('active'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const agentActivityLogs = pgTable('agent_activity_logs', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionId: text('session_id').notNull(),
  stepOrder: integer('step_order').notNull().default(0),
  toolName: text('tool_name').notNull(),
  action: text('action').notNull(),
  argsSummary: jsonb('args_summary').$type<Record<string, unknown>>().notNull().default({}),
  resultSummary: jsonb('result_summary').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('completed'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  organization: text('organization').notNull().default(''),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ========================
// TABEL PRODUKSI TAMBAHAN
// ========================

export const categories = pgTable(
  'categories',
  {
    id: serial('id').primaryKey(),
    listingGroup: text('listing_group').notNull(), // 'ITEMS' | 'FOOD' | 'SERVICE'
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    isActive: boolean('is_active').notNull().default(true),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('categories_group_name_idx').on(table.listingGroup, table.name)],
);

export const listingImages = pgTable('listing_images', {
  id: serial('id').primaryKey(),
  materialId: integer('material_id')
    .references(() => materials.id, { onDelete: 'cascade' })
    .notNull(),
  imageUrl: text('image_url').notNull(),
  isPrimary: boolean('is_primary').notNull().default(false),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const itemRequests = pgTable('item_requests', {
  id: serial('id').primaryKey(),
  materialId: integer('material_id')
    .references(() => materials.id, { onDelete: 'cascade' })
    .notNull(),
  requesterId: integer('requester_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  ownerId: integer('owner_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  requestedQuantity: doublePrecision('requested_quantity').notNull(),
  unit: text('unit').notNull().default('kg'),
  message: text('message').notNull().default(''),
  ownerNote: text('owner_note').notNull().default(''),
  pickupNote: text('pickup_note').notNull().default(''),
  // 'pending' | 'accepted' | 'rejected' | 'processing' | 'ready_for_pickup' | 'completed' | 'cancelled'
  status: text('status').notNull().default('pending'),
  stockDeducted: boolean('stock_deducted').notNull().default(false),
  receivedAt: timestamp('received_at'),
  utilizationConfirmedAt: timestamp('utilization_confirmed_at'),
  utilizationNote: text('utilization_note').notNull().default(''),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const chatMessages = pgTable('chat_messages', {
  id: serial('id').primaryKey(),
  conversationKey: text('conversation_key').notNull(),
  materialId: integer('material_id').references(() => materials.id, { onDelete: 'set null' }),
  senderId: integer('sender_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  recipientId: integer('recipient_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  body: text('body').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  readAt: timestamp('read_at'),
  deletedForEveryoneAt: timestamp('deleted_for_everyone_at'),
  deletedForSender: boolean('deleted_for_sender').notNull().default(false),
  deletedForRecipient: boolean('deleted_for_recipient').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  type: text('type').notNull().default('system'), // 'request' | 'approval' | 'status' | 'message' | 'saved' | 'report'
  title: text('title').notNull(),
  description: text('description').notNull(),
  targetTab: text('target_tab').notNull().default('notifications'),
  relatedId: integer('related_id'),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const reports = pgTable('reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  targetType: text('target_type').notNull(), // 'listing' | 'user'
  targetId: integer('target_id').notNull(),
  reason: text('reason').notNull(),
  details: text('details').notNull().default(''),
  status: text('status').notNull().default('open'), // 'open' | 'reviewed' | 'resolved' | 'dismissed'
  adminNote: text('admin_note').notNull().default(''),
  resolvedBy: integer('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  action: text('action').notNull(),
  targetType: text('target_type').notNull(),
  targetId: integer('target_id'),
  summary: text('summary').notNull(),
  metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// ========================
// TABEL TAMBAHAN TECH LEAGUE 2026 & PENGATURAN AKUN
// ========================

export const requestStatusHistory = pgTable('request_status_history', {
  id: serial('id').primaryKey(),
  itemRequestId: integer('item_request_id')
    .references(() => itemRequests.id, { onDelete: 'cascade' })
    .notNull(),
  actorId: integer('actor_id').references(() => users.id, { onDelete: 'set null' }),
  fromStatus: text('from_status').notNull().default(''),
  toStatus: text('to_status').notNull(),
  note: text('note').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const accountDeletionRequests = pgTable('account_deletion_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  reason: text('reason').notNull().default(''),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'rejected' | 'cancelled'
  adminNote: text('admin_note').notNull().default(''),
  resolvedBy: integer('resolved_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  resolvedAt: timestamp('resolved_at'),
});

export const agentToolCalls = pgTable('agent_tool_calls', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionId: text('session_id').notNull(),
  stepNumber: integer('step_number').notNull().default(1),
  providerMode: text('provider_mode').notNull().default('rule-based-local'),
  toolName: text('tool_name').notNull(),
  inputSummary: jsonb('input_summary').$type<Record<string, unknown>>().notNull().default({}),
  outputSummary: jsonb('output_summary').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('done'), // 'done' | 'warning' | 'error' | 'blocked'
  durationMs: integer('duration_ms').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const approvalRequests = pgTable('approval_requests', {
  id: serial('id').primaryKey(),
  actionId: text('action_id').notNull().unique(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  sessionId: text('session_id').notNull(),
  actionType: text('action_type').notNull(), // 'create_request' | 'create_inquiry' | 'update_listing'
  title: text('title').notNull(),
  summary: text('summary').notNull(),
  payload: jsonb('payload').$type<Record<string, unknown>>().notNull().default({}),
  status: text('status').notNull().default('pending'), // 'pending' | 'approved' | 'cancelled'
  decisionNote: text('decision_note').notNull().default(''),
  resultRecordId: integer('result_record_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  decidedAt: timestamp('decided_at'),
});

export const smartMaterialAnalyses = pgTable('smart_material_analyses', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  materialId: integer('material_id').references(() => materials.id, { onDelete: 'set null' }),
  analysisMethod: text('analysis_method').notNull().default('text'), // 'image' | 'text' | 'manual' | 'mixed'
  title: text('title').notNull().default(''),
  inputText: text('input_text').notNull().default(''),
  imageUrl: text('image_url').notNull().default(''),
  materialGroup: text('material_group').notNull().default('UNKNOWN'),
  subcategory: text('subcategory').notNull().default('Perlu pemeriksaan langsung'),
  listingGroup: text('listing_group').notNull().default('ITEMS'), // 'ITEMS' | 'FOOD' | 'SERVICE'
  detectedComponents: jsonb('detected_components')
    .$type<
      Array<{
        name: string;
        materialGroup: string;
        subcategory: string;
        confidence: string;
        needsVerification: boolean;
        note: string;
      }>
    >()
    .notNull()
    .default([]),
  quantity: doublePrecision('quantity').notNull().default(1),
  unit: text('unit').notNull().default('unit'),
  condition: text('condition').notNull().default('Perlu Pemilahan'),
  cleanliness: text('cleanliness').notNull().default('Belum dikonfirmasi'),
  damageLevel: text('damage_level').notNull().default('unknown'),
  contaminationLevel: text('contamination_level').notNull().default('unknown'),
  sizeNote: text('size_note').notNull().default(''),
  sortingClass: text('sorting_class').notNull().default('NEEDS_VERIFICATION'),
  sortingReason: text('sorting_reason').notNull().default(''),
  reusePotential: jsonb('reuse_potential')
    .$type<{
      reusable: number;
      repairable: number;
      upcyclable: number;
      recyclable: number;
      organic: number;
      basis: string;
    }>()
    .notNull()
    .default({
      reusable: 0,
      repairable: 0,
      upcyclable: 0,
      recyclable: 0,
      organic: 0,
      basis: 'Belum dihitung',
    }),
  recommendations: jsonb('recommendations')
    .$type<
      Array<{
        title: string;
        method: string;
        description: string;
        reason: string;
        channel: 'ITEMS' | 'FOOD' | 'SERVICE' | 'SPECIAL';
      }>
    >()
    .notNull()
    .default([]),
  specialHandlingFlag: boolean('special_handling_flag').notNull().default(false),
  safetyWarnings: jsonb('safety_warnings')
    .$type<Array<{ label: string; warning: string; guidance: string }>>()
    .notNull()
    .default([]),
  uncertaintyNotes: text('uncertainty_notes').notNull().default(''),
  missingInfo: jsonb('missing_info').$type<string[]>().notNull().default([]),
  location: text('location').notNull().default('indonesia'),
  provinceId: text('province_id'),
  regencyId: text('regency_id'),
  districtId: text('district_id'),
  villageId: text('village_id'),
  providerUsed: text('provider_used').notNull().default('rule-based-local'),
  confidenceLevel: text('confidence_level').notNull().default('Sedang'),
  userCorrected: boolean('user_corrected').notNull().default(false),
  correctionHistory: jsonb('correction_history')
    .$type<
      Array<{
        correctedAt: string;
        previousGroup: string;
        previousSubcategory: string;
        previousSortingClass: string;
        newGroup: string;
        newSubcategory: string;
        newSortingClass: string;
        note: string;
      }>
    >()
    .notNull()
    .default([]),
  linkedDraftMaterialId: integer('linked_draft_material_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// ========================
// TABEL WILAYAH ADMINISTRATIF REPUBLIK INDONESIA (KEPMENDAGRI)
// ========================

export const provinces = pgTable(
  'provinces',
  {
    id: text('id').primaryKey(), // 38 Kode Provinsi Kepmendagri ('11'..'96')
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    capital: text('capital'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    timezoneOffset: integer('timezone_offset'),
    source: text('source').notNull().default('Kepmendagri No 300.2.2-2138 Tahun 2025'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('provinces_slug_idx').on(table.slug)],
);

export const regencies = pgTable(
  'regencies',
  {
    id: text('id').primaryKey(), // e.g. '64.72'
    provinceId: text('province_id')
      .references(() => provinces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    type: text('type').notNull().default('kabupaten'), // 'kota' | 'kabupaten'
    capital: text('capital'),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    timezoneOffset: integer('timezone_offset'),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('regencies_province_idx').on(table.provinceId),
    index('regencies_slug_idx').on(table.slug),
  ],
);

export const districts = pgTable(
  'districts',
  {
    id: text('id').primaryKey(), // e.g. '64.72.01'
    regencyId: text('regency_id')
      .references(() => regencies.id, { onDelete: 'cascade' })
      .notNull(),
    provinceId: text('province_id')
      .references(() => provinces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('districts_regency_idx').on(table.regencyId),
    index('districts_province_idx').on(table.provinceId),
    index('districts_slug_idx').on(table.slug),
  ],
);

export const villages = pgTable(
  'villages',
  {
    id: text('id').primaryKey(), // e.g. '64.72.01.1001'
    districtId: text('district_id')
      .references(() => districts.id, { onDelete: 'cascade' })
      .notNull(),
    regencyId: text('regency_id')
      .references(() => regencies.id, { onDelete: 'cascade' })
      .notNull(),
    provinceId: text('province_id')
      .references(() => provinces.id, { onDelete: 'cascade' })
      .notNull(),
    name: text('name').notNull(),
    slug: text('slug').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('villages_district_idx').on(table.districtId),
    index('villages_regency_idx').on(table.regencyId),
    index('villages_province_idx').on(table.provinceId),
    index('villages_slug_idx').on(table.slug),
  ],
);

export const locationCoordinates = pgTable(
  'location_coordinates',
  {
    id: serial('id').primaryKey(),
    entityType: text('entity_type').notNull(), // 'user' | 'material' | 'service' | 'regency' | 'province'
    entityId: text('entity_id').notNull(),
    latitude: doublePrecision('latitude').notNull(),
    longitude: doublePrecision('longitude').notNull(),
    accuracyMeters: doublePrecision('accuracy_meters'),
    precisionLevel: text('precision_level').notNull().default('regency'), // 'province' | 'regency' | 'district' | 'exact_private' | 'public_facility'
    isPublic: boolean('is_public').notNull().default(false),
    consentGranted: boolean('consent_granted').notNull().default(false),
    source: text('source').notNull().default('kepmendagri_capital'), // 'kepmendagri_capital' | 'user_geolocation' | 'manual_facility'
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('location_coordinates_entity_idx').on(table.entityType, table.entityId),
    index('location_coordinates_public_idx').on(table.entityType, table.isPublic),
  ],
);

export const userLocations = pgTable(
  'user_locations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => users.id, { onDelete: 'cascade' })
      .notNull(),
    provinceId: text('province_id')
      .references(() => provinces.id, { onDelete: 'restrict' })
      .notNull(),
    regencyId: text('regency_id')
      .references(() => regencies.id, { onDelete: 'restrict' })
      .notNull(),
    districtId: text('district_id').references(() => districts.id, { onDelete: 'set null' }),
    villageId: text('village_id').references(() => villages.id, { onDelete: 'set null' }),
    privateAddressNote: text('private_address_note').notNull().default(''),
    publicAreaLabel: text('public_area_label').notNull().default(''),
    shareDistrictPublicly: boolean('share_district_publicly').notNull().default(true),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('user_locations_user_idx').on(table.userId),
    index('user_locations_province_regency_idx').on(table.provinceId, table.regencyId),
  ],
);

export const materialLocations = pgTable(
  'material_locations',
  {
    id: serial('id').primaryKey(),
    materialId: integer('material_id')
      .references(() => materials.id, { onDelete: 'cascade' })
      .notNull(),
    provinceId: text('province_id')
      .references(() => provinces.id, { onDelete: 'restrict' })
      .notNull(),
    regencyId: text('regency_id')
      .references(() => regencies.id, { onDelete: 'restrict' })
      .notNull(),
    districtId: text('district_id').references(() => districts.id, { onDelete: 'set null' }),
    villageId: text('village_id').references(() => villages.id, { onDelete: 'set null' }),
    publicAreaLabel: text('public_area_label').notNull().default(''),
    pickupAddressPrivate: text('pickup_address_private').notNull().default(''),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    isExactPrivate: boolean('is_exact_private').notNull().default(true),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('material_locations_material_idx').on(table.materialId),
    index('material_locations_geo_idx').on(table.provinceId, table.regencyId, table.districtId),
  ],
);

export const serviceLocations = pgTable(
  'service_locations',
  {
    id: serial('id').primaryKey(),
    name: text('name').notNull(),
    serviceType: text('service_type').notNull(), // 'bank_sampah' | 'pusat_daur_ulang' | 'pengelola_sampah' | 'jasa_perbaikan' | 'jasa_upcycling' | 'pengangkutan_material' | 'fasilitas_pengolahan'
    description: text('description').notNull().default(''),
    acceptedMaterials: jsonb('accepted_materials').$type<string[]>().notNull().default([]),
    provinceId: text('province_id')
      .references(() => provinces.id, { onDelete: 'restrict' })
      .notNull(),
    regencyId: text('regency_id')
      .references(() => regencies.id, { onDelete: 'restrict' })
      .notNull(),
    districtId: text('district_id').references(() => districts.id, { onDelete: 'set null' }),
    villageId: text('village_id').references(() => villages.id, { onDelete: 'set null' }),
    publicAddress: text('public_address').notNull().default(''),
    contactInfo: text('contact_info').notNull().default(''),
    operatingHours: text('operating_hours').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    latitude: doublePrecision('latitude'),
    longitude: doublePrecision('longitude'),
    verificationStatus: text('verification_status').notNull().default('pending_verification'), // 'pending_verification' | 'verified' | 'rejected'
    sourceNote: text('source_note').notNull().default(''),
    submittedByUserId: integer('submitted_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    verifiedByUserId: integer('verified_by_user_id').references(() => users.id, { onDelete: 'set null' }),
    isActive: boolean('is_active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('service_locations_region_idx').on(table.provinceId, table.regencyId, table.serviceType),
    index('service_locations_status_idx').on(table.verificationStatus, table.isActive),
  ],
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  materials: many(materials),
  requests: many(materialRequests),
  approvals: many(approvals),
  savedItems: many(savedItems),
  userLocation: one(userLocations, {
    fields: [users.id],
    references: [userLocations.userId],
  }),
}));

export const materialsRelations = relations(materials, ({ one, many }) => ({
  owner: one(users, {
    fields: [materials.ownerId],
    references: [users.id],
  }),
  materialLocation: one(materialLocations, {
    fields: [materials.id],
    references: [materialLocations.materialId],
  }),
  analyses: many(materialAnalyses),
  inquiries: many(itemInquiries),
}));

export const rescueProposalsRelations = relations(rescueProposals, ({ one, many }) => ({
  request: one(materialRequests, {
    fields: [rescueProposals.requestId],
    references: [materialRequests.id],
  }),
  items: many(rescueProposalItems),
  approvals: many(approvals),
  tracking: many(rescueTracking),
  reports: many(utilizationReports),
}));
