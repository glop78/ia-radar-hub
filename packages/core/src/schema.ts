import { z } from 'zod';

/* ------------------------------------------------------------------ */
/* Enums de contrat (anti-hallucination)                               */
/* ------------------------------------------------------------------ */

export const VerificationTierSchema = z.enum([
  'verified_api',
  'official_rss',
  'community_feed',
  'web_lead',
  'local_probe',
]);

export const DataPolicySchema = z.enum(['zdr', 'no_training', 'may_train', 'unknown']);

export const CardRequirementSchema = z.enum([
  'none',
  'one_time_deposit',
  'card_trial',
  'user_pays',
  'in_app_only',
  'unknown',
]);

export const EeaStatusSchema = z.enum(['ok', 'personal_only_no_end_users', 'restricted', 'unknown']);

export const LangSchema = z.enum(['fr', 'en']);

export const TranslationStatusSchema = z.enum(['native_fr', 'auto_fr', 'untranslated']);

export const ModelStatusSchema = z.enum(['active', 'degraded', 'dead', 'unknown']);

export const isoDate = z
  .string()
  .refine((v) => !Number.isNaN(Date.parse(v)), { message: 'Date ISO invalide' });

const httpUrl = z
  .string()
  .min(1)
  .refine((v) => /^https?:\/\//i.test(v), { message: 'URL http(s) requise' });

/* ------------------------------------------------------------------ */
/* Provenance commun a toute fiche                                     */
/* ------------------------------------------------------------------ */

export const ProvenanceSchema = z.object({
  verification_tier: VerificationTierSchema,
  source_url: httpUrl,
  checked_at: isoDate,
  evidence_excerpt: z.string().max(600),
  data_policy: DataPolicySchema,
  card_requirement: CardRequirementSchema,
  eea_status: EeaStatusSchema,
  expires_at: isoDate.nullable(),
});

/* ------------------------------------------------------------------ */
/* Offre de modele                                                     */
/* ------------------------------------------------------------------ */

export const PricingSchema = z.object({
  prompt_per_mtok: z.number().nonnegative(),
  completion_per_mtok: z.number().nonnegative(),
  is_free: z.boolean(),
});

export const ModelOfferSchema = ProvenanceSchema.extend({
  id: z.string().min(1),
  slug: z.string().min(1),
  name: z.string().min(1),
  provider: z.string().min(1),
  provider_slug: z.string().min(1),
  base_url: httpUrl.nullable().optional(),
  context_tokens: z.number().int().nonnegative().nullable(),
  max_output: z.number().int().nonnegative().nullable().optional(),
  modalities: z.array(z.string()),
  tools: z.boolean(),
  vision: z.boolean(),
  reasoning: z.boolean(),
  structured_output: z.boolean(),
  pricing: PricingSchema,
  rate_limit: z.string().nullable().optional(),
  daily_limit: z.string().nullable().optional(),
  credits: z.string().nullable().optional(),
  quality_score: z.number().min(0).max(100),
  tags: z.array(z.string()),
  status: ModelStatusSchema,
  first_seen: isoDate,
  last_changed: isoDate,
});

export const ProviderSchema = ProvenanceSchema.extend({
  slug: z.string().min(1),
  name: z.string().min(1),
  type: z.string().default('API'),
  website: httpUrl.nullable().optional(),
  base_url: httpUrl.nullable().optional(),
  free_tier: z.string().default('unknown'),
  category: z.string().default('unknown'),
  signup_requirement: z.string().default('unknown'),
  openai_compatible: z.boolean().default(false),
  anonymous_key: z.boolean().default(false),
  needs: z.array(z.string()).default([]),
  key_help_url: httpUrl.nullable().optional(),
  rate_limit: z.string().nullable().optional(),
  daily_limit: z.string().nullable().optional(),
  credits: z.string().nullable().optional(),
  credits_duration: z.string().nullable().optional(),
  verified: z.boolean().default(false),
  model_count: z.number().int().nonnegative().default(0),
  status: ModelStatusSchema.default('unknown'),
});

/* ------------------------------------------------------------------ */
/* Actualites                                                          */
/* ------------------------------------------------------------------ */

export const NewsItemSchema = z.object({
  id: z.string().min(1),
  title: z.string().min(1),
  titleOriginal: z.string().min(1),
  summaryOriginal: z.string().default(''),
  summary_fr: z.string().default(''),
  lang: LangSchema,
  translationStatus: TranslationStatusSchema,
  url: httpUrl,
  source: z.string().min(1),
  source_kind: z.enum(['rss', 'api', 'social', 'youtube', 'github', 'web']),
  published_at: isoDate,
  excerpt: z.string().default(''),
  tags: z.array(z.string()),
  cluster_id: z.string().min(1),
  score: z.number().min(0).max(100),
  verification_tier: VerificationTierSchema,
  checked_at: isoDate,
});

/* ------------------------------------------------------------------ */
/* Alertes, changelog, sante, tips                                     */
/* ------------------------------------------------------------------ */

export const AlertSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(['promo', 'added', 'removed', 'price_drop', 'outage', 'terms']),
  severity: z.enum(['info', 'warn', 'crit']),
  title: z.string().min(1),
  detail: z.string().default(''),
  entity_ref: z.string().default(''),
  created_at: isoDate,
  expires_at: isoDate.nullable().default(null),
});

export const ChangeEntrySchema = z.object({
  id: z.string().min(1),
  date: isoDate,
  kind: z.enum(['added', 'removed', 'changed', 'price', 'status']),
  entity_ref: z.string().min(1),
  before: z.string().nullable().default(null),
  after: z.string().nullable().default(null),
  source_url: httpUrl.nullable().default(null),
});

export const SourceRunSchema = z.object({
  id: z.string().min(1),
  source: z.string().min(1),
  tier: z.number().int().min(1).max(3),
  ok: z.boolean(),
  http_status: z.number().int().nullable(),
  ms: z.number().int().nonnegative(),
  items: z.number().int().nonnegative().default(0),
  error: z.string().nullable().default(null),
  ran_at: isoDate,
});

export const TipSchema = z.object({
  id: z.string().min(1),
  category: z.enum(['quota', 'cout', 'prompt', 'securite', 'outillage', 'modele']),
  title: z.string().min(1),
  body: z.string().min(1),
  action: z.string().min(1),
  source_url: httpUrl.nullable().default(null),
  effort: z.enum(['faible', 'moyen', 'eleve']),
});

/* ------------------------------------------------------------------ */
/* Snapshots (fichiers public/data/*.json)                             */
/* ------------------------------------------------------------------ */

export const ModelsFileSchema = z.object({
  generated_at: isoDate,
  count: z.number().int().nonnegative(),
  models: z.array(ModelOfferSchema),
});

export const ProvidersFileSchema = z.object({
  generated_at: isoDate,
  count: z.number().int().nonnegative(),
  providers: z.array(ProviderSchema),
});

export const NewsFileSchema = z.object({
  generated_at: isoDate,
  count: z.number().int().nonnegative(),
  items: z.array(NewsItemSchema),
});

export const ChangelogFileSchema = z.object({
  generated_at: isoDate,
  entries: z.array(ChangeEntrySchema),
});

export const AlertsFileSchema = z.object({
  generated_at: isoDate,
  alerts: z.array(AlertSchema),
});

export const HealthFileSchema = z.object({
  generated_at: isoDate,
  runs: z.array(SourceRunSchema),
  summary: z.object({
    total: z.number().int().nonnegative(),
    ok: z.number().int().nonnegative(),
    failed: z.number().int().nonnegative(),
  }),
});

export const TipsFileSchema = z.object({
  generated_at: isoDate,
  tips: z.array(TipSchema),
});

export const TranslationsCacheSchema = z.object({
  version: z.literal(1),
  updated_at: isoDate,
  entries: z.record(
    z.string(),
    z.object({
      fr: z.string(),
      provider: z.string(),
      at: isoDate,
    }),
  ),
});

export const MetaFileSchema = z.object({
  generated_at: isoDate,
  reference_date: z.string(),
  source_count: z.number().int().nonnegative(),
  ok_count: z.number().int().nonnegative(),
  fail_count: z.number().int().nonnegative(),
  counts: z.object({
    models: z.number().int().nonnegative(),
    free_models: z.number().int().nonnegative(),
    providers: z.number().int().nonnegative(),
    news: z.number().int().nonnegative(),
    alerts: z.number().int().nonnegative(),
    changelog: z.number().int().nonnegative(),
    tips: z.number().int().nonnegative(),
  }),
  degraded: z.boolean(),
  translations: z.object({
    translated: z.number().int().nonnegative(),
    untranslated: z.number().int().nonnegative(),
    cache_size: z.number().int().nonnegative(),
  }),
});

export type VerificationTier = z.infer<typeof VerificationTierSchema>;
export type DataPolicy = z.infer<typeof DataPolicySchema>;
export type CardRequirement = z.infer<typeof CardRequirementSchema>;
export type EeaStatus = z.infer<typeof EeaStatusSchema>;
export type Lang = z.infer<typeof LangSchema>;
export type TranslationStatus = z.infer<typeof TranslationStatusSchema>;
export type ModelStatus = z.infer<typeof ModelStatusSchema>;
export type Provenance = z.infer<typeof ProvenanceSchema>;
export type ModelOffer = z.infer<typeof ModelOfferSchema>;
export type Provider = z.infer<typeof ProviderSchema>;
export type NewsItem = z.infer<typeof NewsItemSchema>;
export type Alert = z.infer<typeof AlertSchema>;
export type ChangeEntry = z.infer<typeof ChangeEntrySchema>;
export type SourceRun = z.infer<typeof SourceRunSchema>;
export type Tip = z.infer<typeof TipSchema>;
export type MetaFile = z.infer<typeof MetaFileSchema>;
export type TranslationsCache = z.infer<typeof TranslationsCacheSchema>;
