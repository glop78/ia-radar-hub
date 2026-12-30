import type { z } from 'zod';
import type {
  AlertSchema,
  AlertsFileSchema,
  ChangeEntrySchema,
  ChangelogFileSchema,
  HealthFileSchema,
  MetaFileSchema,
  ModelOfferSchema,
  ModelsFileSchema,
  NewsFileSchema,
  NewsItemSchema,
  ProviderSchema,
  ProvidersFileSchema,
  SourceRunSchema,
  TipSchema,
  TipsFileSchema,
} from '@core/schema';

export type ModelOffer = z.infer<typeof ModelOfferSchema>;
export type Provider = z.infer<typeof ProviderSchema>;
export type NewsItem = z.infer<typeof NewsItemSchema>;
export type Alert = z.infer<typeof AlertSchema>;
export type ChangeEntry = z.infer<typeof ChangeEntrySchema>;
export type Tip = z.infer<typeof TipSchema>;
export type SourceRun = z.infer<typeof SourceRunSchema>;
export type MetaFile = z.infer<typeof MetaFileSchema>;

export type ModelsFile = z.infer<typeof ModelsFileSchema>;
export type ProvidersFile = z.infer<typeof ProvidersFileSchema>;
export type NewsFile = z.infer<typeof NewsFileSchema>;
export type AlertsFile = z.infer<typeof AlertsFileSchema>;
export type ChangelogFile = z.infer<typeof ChangelogFileSchema>;
export type TipsFile = z.infer<typeof TipsFileSchema>;
export type HealthFile = z.infer<typeof HealthFileSchema>;

export type DataSourceMode = 'api' | 'static' | 'offline';

export interface Dataset {
  meta: MetaFile;
  models: ModelOffer[];
  providers: Provider[];
  news: NewsItem[];
  alerts: Alert[];
  changelog: ChangeEntry[];
  tips: Tip[];
  health: HealthFile;
}

export interface DataState {
  status: 'loading' | 'ready' | 'error';
  mode: DataSourceMode;
  data: Dataset | null;
  error: string | null;
  loadedAt: string | null;
  warnings: string[];
}
