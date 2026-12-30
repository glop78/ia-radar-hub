import { isTrustedProvider } from '@core/scoring';
import type { ModelOffer } from '@/data/types';
import { isFreeNoCard } from './brief';

export type PresetId = 'reliable' | 'direct' | 'zdr' | 'long';

export const PRESETS: Array<{ id: PresetId; label: string; hint: string }> = [
  {
    id: 'reliable',
    label: 'Recommandés fiables',
    hint: 'Fournisseurs directs/officiels, quota documenté, hors usage personnel seul (EEE) et sans carte bancaire',
  },
  {
    id: 'direct',
    label: 'Directs sans proxy',
    hint: 'Fournisseurs officiels/directs uniquement (OpenRouter, NVIDIA NIM, Google AI Studio, Cloudflare Workers AI, OVHcloud…)',
  },
  { id: 'zdr', label: 'ZDR / Privé', hint: 'Politique de données zéro rétention (zdr) ou sans entraînement (no_training)' },
  { id: 'long', label: '1M contexte', hint: 'Contexte documenté ≥ 1 000 000 tokens' },
];

/** Prédicat unique d'un préréglage (testable, partagé URL ↔ UI). */
export function matchesPreset(m: ModelOffer, preset: string | null | undefined): boolean {
  switch (preset) {
    case 'reliable':
      return (
        isFreeNoCard(m) &&
        isTrustedProvider(m.provider_slug) &&
        m.eea_status !== 'personal_only_no_end_users' &&
        Boolean(m.rate_limit || m.daily_limit || m.credits)
      );
    case 'direct':
      return isFreeNoCard(m) && isTrustedProvider(m.provider_slug);
    case 'zdr':
      return m.data_policy === 'zdr' || m.data_policy === 'no_training';
    case 'long':
      return (m.context_tokens ?? 0) >= 1_000_000;
    default:
      return true;
  }
}
