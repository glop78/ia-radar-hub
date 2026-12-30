-- AI Radar Hub — schéma D1 (SQLite) v1
-- Compatible SQLite 3.45+ / Cloudflare D1 (FTS5 activé).
-- Les contraintes CHECK reprennent exactement les enums Zod de packages/core/src/schema.ts.

PRAGMA foreign_keys = ON;

-- ------------------------------------------------------------------
-- Providers
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS providers (
  slug TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'API',
  website TEXT,
  base_url TEXT,
  free_tier TEXT NOT NULL DEFAULT 'unknown',
  category TEXT NOT NULL DEFAULT 'unknown',
  signup_requirement TEXT NOT NULL DEFAULT 'unknown',
  openai_compatible INTEGER NOT NULL DEFAULT 0 CHECK (openai_compatible IN (0, 1)),
  anonymous_key INTEGER NOT NULL DEFAULT 0 CHECK (anonymous_key IN (0, 1)),
  needs_json TEXT NOT NULL DEFAULT '[]',
  key_help_url TEXT,
  rate_limit TEXT,
  daily_limit TEXT,
  credits TEXT,
  credits_duration TEXT,
  verified INTEGER NOT NULL DEFAULT 0 CHECK (verified IN (0, 1)),
  model_count INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('active', 'degraded', 'dead', 'unknown')),
  verification_tier TEXT NOT NULL CHECK (verification_tier IN ('verified_api', 'official_rss', 'community_feed', 'web_lead', 'local_probe')),
  source_url TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  evidence_excerpt TEXT NOT NULL DEFAULT '',
  data_policy TEXT NOT NULL CHECK (data_policy IN ('zdr', 'no_training', 'may_train', 'unknown')),
  card_requirement TEXT NOT NULL CHECK (card_requirement IN ('none', 'one_time_deposit', 'card_trial', 'user_pays', 'in_app_only', 'unknown')),
  eea_status TEXT NOT NULL CHECK (eea_status IN ('ok', 'personal_only_no_end_users', 'restricted', 'unknown')),
  expires_at TEXT,
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_providers_status ON providers (status);
CREATE INDEX IF NOT EXISTS idx_providers_eea ON providers (eea_status);
CREATE INDEX IF NOT EXISTS idx_providers_card ON providers (card_requirement);
CREATE INDEX IF NOT EXISTS idx_providers_name ON providers (name);
CREATE INDEX IF NOT EXISTS idx_providers_run ON providers (run_id);

-- ------------------------------------------------------------------
-- Models (offres gratuites)
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS models (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  provider TEXT NOT NULL,
  provider_slug TEXT NOT NULL,
  base_url TEXT,
  context_tokens INTEGER,
  max_output INTEGER,
  modalities_json TEXT NOT NULL DEFAULT '["text"]',
  tools INTEGER NOT NULL DEFAULT 0 CHECK (tools IN (0, 1)),
  vision INTEGER NOT NULL DEFAULT 0 CHECK (vision IN (0, 1)),
  reasoning INTEGER NOT NULL DEFAULT 0 CHECK (reasoning IN (0, 1)),
  structured_output INTEGER NOT NULL DEFAULT 0 CHECK (structured_output IN (0, 1)),
  is_free INTEGER NOT NULL DEFAULT 1 CHECK (is_free IN (0, 1)),
  prompt_per_mtok REAL NOT NULL DEFAULT 0,
  completion_per_mtok REAL NOT NULL DEFAULT 0,
  rate_limit TEXT,
  daily_limit TEXT,
  credits TEXT,
  quality_score REAL NOT NULL DEFAULT 0 CHECK (quality_score >= 0 AND quality_score <= 100),
  tags_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('active', 'degraded', 'dead', 'unknown')),
  verification_tier TEXT NOT NULL CHECK (verification_tier IN ('verified_api', 'official_rss', 'community_feed', 'web_lead', 'local_probe')),
  source_url TEXT NOT NULL,
  checked_at TEXT NOT NULL,
  evidence_excerpt TEXT NOT NULL DEFAULT '',
  data_policy TEXT NOT NULL CHECK (data_policy IN ('zdr', 'no_training', 'may_train', 'unknown')),
  card_requirement TEXT NOT NULL CHECK (card_requirement IN ('none', 'one_time_deposit', 'card_trial', 'user_pays', 'in_app_only', 'unknown')),
  eea_status TEXT NOT NULL CHECK (eea_status IN ('ok', 'personal_only_no_end_users', 'restricted', 'unknown')),
  expires_at TEXT,
  first_seen TEXT NOT NULL,
  last_changed TEXT NOT NULL,
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_models_provider ON models (provider_slug);
CREATE INDEX IF NOT EXISTS idx_models_free ON models (is_free);
CREATE INDEX IF NOT EXISTS idx_models_status ON models (status);
CREATE INDEX IF NOT EXISTS idx_models_quality ON models (quality_score DESC);
CREATE INDEX IF NOT EXISTS idx_models_context ON models (context_tokens DESC);
CREATE INDEX IF NOT EXISTS idx_models_expires ON models (expires_at);
CREATE INDEX IF NOT EXISTS idx_models_card ON models (card_requirement);
CREATE INDEX IF NOT EXISTS idx_models_eea ON models (eea_status);
CREATE INDEX IF NOT EXISTS idx_models_run ON models (run_id);

-- ------------------------------------------------------------------
-- News
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS news (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  titleOriginal TEXT NOT NULL,
  summaryOriginal TEXT NOT NULL DEFAULT '',
  summary_fr TEXT NOT NULL DEFAULT '',
  lang TEXT NOT NULL CHECK (lang IN ('fr', 'en')),
  translationStatus TEXT NOT NULL CHECK (translationStatus IN ('native_fr', 'auto_fr', 'untranslated')),
  url TEXT NOT NULL,
  source TEXT NOT NULL,
  source_kind TEXT NOT NULL CHECK (source_kind IN ('rss', 'api', 'social', 'youtube', 'github', 'web')),
  published_at TEXT NOT NULL,
  excerpt TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  cluster_id TEXT NOT NULL DEFAULT '',
  score REAL NOT NULL DEFAULT 0 CHECK (score >= 0 AND score <= 100),
  verification_tier TEXT NOT NULL CHECK (verification_tier IN ('verified_api', 'official_rss', 'community_feed', 'web_lead', 'local_probe')),
  checked_at TEXT NOT NULL,
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_news_published ON news (published_at DESC);
CREATE INDEX IF NOT EXISTS idx_news_cluster ON news (cluster_id);
CREATE INDEX IF NOT EXISTS idx_news_lang ON news (lang);
CREATE INDEX IF NOT EXISTS idx_news_source ON news (source);
CREATE INDEX IF NOT EXISTS idx_news_score ON news (score DESC);
CREATE INDEX IF NOT EXISTS idx_news_run ON news (run_id);

-- ------------------------------------------------------------------
-- Changelog / alerts / tips / health / meta / user_state
-- ------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS changelog (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('added', 'removed', 'changed', 'price', 'status')),
  entity_ref TEXT NOT NULL,
  before TEXT,
  after TEXT,
  source_url TEXT,
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_changelog_date ON changelog (date DESC);
CREATE INDEX IF NOT EXISTS idx_changelog_kind ON changelog (kind);
CREATE INDEX IF NOT EXISTS idx_changelog_run ON changelog (run_id);

CREATE TABLE IF NOT EXISTS alerts (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('promo', 'added', 'removed', 'price_drop', 'outage', 'terms')),
  severity TEXT NOT NULL CHECK (severity IN ('info', 'warn', 'crit')),
  title TEXT NOT NULL,
  detail TEXT NOT NULL DEFAULT '',
  entity_ref TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  expires_at TEXT,
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_kind ON alerts (kind);
CREATE INDEX IF NOT EXISTS idx_alerts_severity ON alerts (severity);
CREATE INDEX IF NOT EXISTS idx_alerts_run ON alerts (run_id);

CREATE TABLE IF NOT EXISTS tips (
  id TEXT PRIMARY KEY,
  category TEXT NOT NULL CHECK (category IN ('quota', 'cout', 'prompt', 'securite', 'outillage', 'modele')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action TEXT NOT NULL,
  source_url TEXT,
  effort TEXT NOT NULL CHECK (effort IN ('faible', 'moyen', 'eleve')),
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_tips_category ON tips (category);

CREATE TABLE IF NOT EXISTS health (
  id TEXT PRIMARY KEY,
  source TEXT NOT NULL,
  tier INTEGER NOT NULL CHECK (tier >= 1 AND tier <= 3),
  ok INTEGER NOT NULL CHECK (ok IN (0, 1)),
  http_status INTEGER,
  ms INTEGER NOT NULL DEFAULT 0,
  items INTEGER NOT NULL DEFAULT 0,
  error TEXT,
  ran_at TEXT NOT NULL,
  run_id TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_health_ran ON health (ran_at DESC);
CREATE INDEX IF NOT EXISTS idx_health_ok ON health (ok);

CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS user_state (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- ------------------------------------------------------------------
-- FTS5 (recherche plein texte, contenu externe synchronisé par triggers)
-- ------------------------------------------------------------------
CREATE VIRTUAL TABLE IF NOT EXISTS models_fts USING fts5(
  name,
  provider,
  tags_json,
  content='models',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS models_ai AFTER INSERT ON models BEGIN
  INSERT INTO models_fts (rowid, name, provider, tags_json) VALUES (new.rowid, new.name, new.provider, new.tags_json);
END;
CREATE TRIGGER IF NOT EXISTS models_ad AFTER DELETE ON models BEGIN
  INSERT INTO models_fts (models_fts, rowid, name, provider, tags_json) VALUES ('delete', old.rowid, old.name, old.provider, old.tags_json);
END;
CREATE TRIGGER IF NOT EXISTS models_au AFTER UPDATE ON models BEGIN
  INSERT INTO models_fts (models_fts, rowid, name, provider, tags_json) VALUES ('delete', old.rowid, old.name, old.provider, old.tags_json);
  INSERT INTO models_fts (rowid, name, provider, tags_json) VALUES (new.rowid, new.name, new.provider, new.tags_json);
END;

CREATE VIRTUAL TABLE IF NOT EXISTS news_fts USING fts5(
  title,
  excerpt,
  summary_fr,
  source,
  content='news',
  content_rowid='rowid',
  tokenize='unicode61 remove_diacritics 2'
);

CREATE TRIGGER IF NOT EXISTS news_ai AFTER INSERT ON news BEGIN
  INSERT INTO news_fts (rowid, title, excerpt, summary_fr, source) VALUES (new.rowid, new.title, new.excerpt, new.summary_fr, new.source);
END;
CREATE TRIGGER IF NOT EXISTS news_ad AFTER DELETE ON news BEGIN
  INSERT INTO news_fts (news_fts, rowid, title, excerpt, summary_fr, source) VALUES ('delete', old.rowid, old.title, old.excerpt, old.summary_fr, old.source);
END;
CREATE TRIGGER IF NOT EXISTS news_au AFTER UPDATE ON news BEGIN
  INSERT INTO news_fts (news_fts, rowid, title, excerpt, summary_fr, source) VALUES ('delete', old.rowid, old.title, old.excerpt, old.summary_fr, old.source);
  INSERT INTO news_fts (rowid, title, excerpt, summary_fr, source) VALUES (new.rowid, new.title, new.excerpt, new.summary_fr, new.source);
END;
