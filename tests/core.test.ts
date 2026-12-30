import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  applyDocumentedEea,
  assignClusters,
  cleanText,
  cleanUrl,
  computeQualityScore,
  isTrustedProvider,
  TRUSTED_PROVIDER_SLUGS,
  constantTimeEqual,
  decodeEntities,
  dedupeModels,
  dedupeNews,
  escapeHtml,
  hashString,
  isBlockedHost,
  normalizeTitle,
  safeLink,
  stripHtml,
  titleSimilarity,
  tokenJaccard,
} from '../packages/core/src/index';
import { assertSafeUrl } from '../packages/core/src/security';
import { DOCUMENTED_MODEL_EEA } from '../packages/core/src/eea';
import type { ModelOffer, Provider } from '../packages/core/src/schema';

describe('decodeEntities / stripHtml', () => {
  it('décode les entités numériques décimales et hexadécimales', () => {
    expect(decodeEntities('l&#8217;IA &amp; le reste')).toBe('l’IA & le reste');
    expect(decodeEntities('&#x2019;quote&#X2014;')).toBe('’quote—');
  });

  it('décode le double encodage XML (amp;#8217;)', () => {
    expect(decodeEntities('l&amp;#8217;IA')).toBe('l’IA');
    expect(decodeEntities('a &amp;mdash; b')).toBe('a — b');
  });

  it('décode les entités nommées courantes', () => {
    expect(decodeEntities('caf&eacute; &laquo;test&raquo; &hellip;')).toBe('café «test» …');
  });

  it('retire les balises HTML et le contenu script/style', () => {
    expect(stripHtml('<p>Hello <b>world</b></p><script>alert(1)</script>')).toBe(' Hello world  ');
    expect(stripHtml('a <img src=x onerror=alert(1)> b')).toBe('a   b');
  });

  it('cleanText borne la longueur sans casser les mots', () => {
    const out = cleanText('<p>mot '.repeat(200), 50);
    expect(out.length).toBeLessThanOrEqual(51);
    expect(out.endsWith('…')).toBe(true);
  });
});

describe('cleanUrl (tracking)', () => {
  it('retire utm_* et amp;utm_*', () => {
    expect(cleanUrl('https://example.com/a?utm_source=x&utm_medium=y&id=3')).toBe('https://example.com/a?id=3');
    expect(cleanUrl('https://example.com/a?amp;utm_campaign=z&amp;ref=1')).toBe('https://example.com/a?ref=1');
    expect(cleanUrl('https://example.com/a?utm_source=x')).toBe('https://example.com/a');
  });

  it('supprime le fragment et refuse les schémas dangereux', () => {
    expect(cleanUrl('https://example.com/p#section')).toBe('https://example.com/p');
    expect(cleanUrl('javascript:alert(1)')).toBeNull();
    expect(cleanUrl('data:text/html,<script>')).toBeNull();
    expect(cleanUrl('ftp://example.com/x')).toBeNull();
    expect(cleanUrl('pas une url')).toBeNull();
  });
});

describe('anti-SSRF', () => {
  it('bloque les hôtes internes et les IP privées', () => {
    for (const host of [
      'localhost',
      'foo.localhost',
      '127.0.0.1',
      '127.1.2.3',
      '10.0.0.1',
      '172.16.5.4',
      '172.31.255.255',
      '192.168.1.1',
      '169.254.169.254',
      '0.0.0.0',
      '100.64.0.1',
      'metadata.google.internal',
      '[::1]',
      '[::]',
      '[fc00::1]',
      '[fe80::1]',
      '[::ffff:127.0.0.1]',
      'intranet',
    ]) {
      expect(isBlockedHost(host), host).toBe(true);
    }
  });

  it('autorise les domaines publics', () => {
    expect(isBlockedHost('openrouter.ai')).toBe(false);
    expect(isBlockedHost('8.8.8.8')).toBe(false);
    expect(isBlockedHost('api.github.com')).toBe(false);
  });

  it('assertSafeUrl rejette les protocoles et hôtes interdits', () => {
    expect(() => assertSafeUrl('file:///etc/passwd')).toThrow();
    expect(() => assertSafeUrl('gopher://example.com')).toThrow();
    expect(() => assertSafeUrl('http://127.0.0.1:8787/api')).toThrow();
    expect(() => assertSafeUrl('https://user:pass@example.com')).toThrow();
    expect(() => assertSafeUrl('https://openrouter.ai/api/v1/models')).not.toThrow();
  });
});

describe('XSS / rendu', () => {
  it('escapeHtml neutralise les caractères dangereux', () => {
    expect(escapeHtml('<img src=x onerror="alert(1)">')).toBe('&lt;img src=x onerror=&quot;alert(1)&quot;&gt;');
    expect(escapeHtml("a'b&c")).toBe('a&#39;b&amp;c');
  });

  it('safeLink n’accepte que http(s)', () => {
    expect(safeLink('https://example.com/a')).toBe('https://example.com/a');
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('data:text/html,x')).toBeNull();
    expect(safeLink(123)).toBeNull();
  });

  it('constantTimeEqual compare correctement', () => {
    expect(constantTimeEqual('secret-token', 'secret-token')).toBe(true);
    expect(constantTimeEqual('secret-token', 'secret-tokeN')).toBe(false);
    expect(constantTimeEqual('a', 'ab')).toBe(false);
  });
});

describe('scoring', () => {
  it('récompense contexte, outils, raisonnement et gratuité', () => {
    const high = computeQualityScore({ contextTokens: 1_000_000, tools: true, reasoning: true, vision: true, structuredOutput: true, freeNoCard: true });
    const low = computeQualityScore({ contextTokens: 8_000, tools: false, reasoning: false, vision: false, structuredOutput: false, freeNoCard: false });
    expect(high).toBeGreaterThan(70);
    expect(low).toBeLessThan(20);
    expect(high).toBeLessThanOrEqual(100);
  });

  it('pénalise les limites très restrictives', () => {
    const base = { contextTokens: 128_000, tools: true, reasoning: false, vision: false, structuredOutput: false, freeNoCard: true };
    const withLimit = computeQualityScore({ ...base, rateLimit: '5 RPM' });
    expect(withLimit).toBeLessThan(computeQualityScore(base));
  });
});

describe('déduplication', () => {
  it('normalizeTitle retire accents, ponctuation et casse', () => {
    expect(normalizeTitle('L’IA & les Modèles—Gratuits !')).toBe('l ia les modeles gratuits');
  });

  it('dedupeModels garde le meilleur score par id', () => {
    const out = dedupeModels([
      { id: 'a/b:free', slug: 'a/b', provider_slug: 'openrouter', quality_score: 40 },
      { id: 'a/b:free', slug: 'a/b', provider_slug: 'openrouter', quality_score: 70 },
      { id: 'c/d', slug: 'c/d', provider_slug: 'x', quality_score: 50 },
    ]);
    expect(out).toHaveLength(2);
    expect(out[0]!.quality_score).toBe(70);
  });

  it('titleSimilarity détecte les quasi-doublons', () => {
    expect(titleSimilarity('OpenAI releases a free model for coding', 'OpenAI releases free model for coding')).toBeGreaterThan(0.7);
    expect(titleSimilarity('OpenAI releases a free model', 'NVIDIA earnings beat expectations')).toBeLessThan(0.2);
  });

  it('dedupeNews élimine les doublons d’URL et de titre proches', () => {
    const now = '2026-12-30T10:00:00.000Z';
    const items = [
      { id: '1', title: 'DeepSeek V4.1 Flash is now free on OpenRouter', url: 'https://a.com/x?utm_source=tw', published_at: now, source: 'A', score: 80 },
      { id: '2', title: 'DeepSeek V4.1 Flash is now free on OpenRouter', url: 'https://a.com/x', published_at: now, source: 'B', score: 70 },
      { id: '3', title: 'DeepSeek V4.1 Flash is now free on OpenRouter!', url: 'https://b.com/y', published_at: now, source: 'C', score: 60 },
      { id: '4', title: 'Mistral launches a new open weights model', url: 'https://c.com/z', published_at: now, source: 'D', score: 50 },
    ];
    const out = dedupeNews(items);
    expect(out.map((i) => i.id)).toEqual(['1', '4']);
  });
});

describe('clustering', () => {
  it('regroupe des titres proches et sépare les sujets distincts', () => {
    const items = [
      { title: 'DeepSeek V4.1 Flash gratuit sur OpenRouter', url: 'https://a.com/1', published_at: '2026-12-30T10:00:00.000Z' },
      { title: 'DeepSeek V4.1 Flash désormais gratuit sur OpenRouter', url: 'https://b.com/2', published_at: '2026-12-30T09:00:00.000Z' },
      { title: 'NVIDIA annonce ses résultats trimestriels', url: 'https://c.com/3', published_at: '2026-12-30T08:00:00.000Z' },
    ];
    const out = assignClusters(items);
    expect(out[0]!.cluster_id).toBe(out[1]!.cluster_id);
    expect(out[0]!.cluster_id).not.toBe(out[2]!.cluster_id);
    expect(tokenJaccard('deepseek v4 flash gratuit openrouter', 'deepseek v4 flash gratuit openrouter')).toBe(1);
  });
});

describe('scoring : confiance fournisseur', () => {
  it('les fournisseurs officiels/directs documentés passent devant un proxy opaque', () => {
    const base = {
      contextTokens: 128_000,
      tools: true,
      reasoning: true,
      vision: false,
      structuredOutput: true,
      freeNoCard: true,
      rateLimit: '20 RPM',
    };
    const direct = computeQualityScore({ ...base, providerSlug: 'ovh-ai', hasDocumentedQuota: true, hasDocumentedDataPolicy: true });
    const proxy = computeQualityScore({ ...base, providerSlug: 'pollinations-ai', hasDocumentedQuota: false, hasDocumentedDataPolicy: false });
    expect(direct).toBeGreaterThan(proxy);
    expect(direct - proxy).toBeGreaterThanOrEqual(15);
    for (const slug of ['openrouter', 'nvidia-nim', 'google-ai-studio', 'cloudflare-workers-ai', 'ovh-ai']) {
      expect(isTrustedProvider(slug), slug).toBe(true);
      expect(TRUSTED_PROVIDER_SLUGS.has(slug)).toBe(true);
    }
    expect(isTrustedProvider('pollinations-ai')).toBe(false);
  });
});

describe('hash', () => {
  it('hashString est déterministe et sur 8 hex', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).toMatch(/^[0-9a-f]{8}$/);
    expect(hashString('abc')).not.toBe(hashString('abd'));
  });
});

describe('annotation EEE documentée', () => {
  it('annote uniquement la liste blanche et laisse tout le reste unknown', () => {
    const models = [
      { id: 'google-ai-studio/gemini-x', provider_slug: 'google-ai-studio', eea_status: 'unknown', data_policy: 'unknown', evidence_excerpt: 'src' },
      { id: 'cloudflare-workers-ai/qwen3.8-27b', provider_slug: 'cloudflare-workers-ai', eea_status: 'unknown', data_policy: 'unknown', evidence_excerpt: 'src' },
      { id: 'cloudflare-workers-ai/other', provider_slug: 'cloudflare-workers-ai', eea_status: 'unknown', data_policy: 'unknown', evidence_excerpt: 'src' },
      { id: 'x/y', provider_slug: 'x', eea_status: 'unknown', data_policy: 'unknown', evidence_excerpt: 'src' },
    ] as unknown as ModelOffer[];
    const providers = [
      { slug: 'ovh-ai', eea_status: 'unknown', data_policy: 'unknown' },
      { slug: 'x', eea_status: 'unknown', data_policy: 'unknown' },
    ] as unknown as Provider[];
    expect(applyDocumentedEea(models, providers)).toBe(3);
    expect(models[0]!.eea_status).toBe('personal_only_no_end_users');
    expect(models[1]!.eea_status).toBe('ok');
    expect(models[1]!.data_policy).toBe('zdr');
    expect(models[2]!.eea_status).toBe('unknown');
    expect(models[3]!.eea_status).toBe('unknown');
    expect(providers[0]!.eea_status).toBe('ok');
    expect(providers[1]!.eea_status).toBe('unknown');
  });

  it('le snapshot livré ne contient que des statuts ok réellement documentés', () => {
    const { models } = JSON.parse(readFileSync('public/data/models.json', 'utf8')) as { models: ModelOffer[] };
    const ok = models.filter((m) => m.eea_status === 'ok');
    expect(ok.length).toBeGreaterThan(0);
    expect(ok.every((m) => m.provider_slug === 'ovh-ai' || Boolean(DOCUMENTED_MODEL_EEA[m.id]))).toBe(true);
    expect(models.some((m) => m.provider_slug === 'google-ai-studio' && m.eea_status === 'personal_only_no_end_users')).toBe(true);
    expect(models.filter((m) => m.eea_status === 'unknown').length).toBeGreaterThan(700);
  });
});
