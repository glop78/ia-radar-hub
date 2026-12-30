import type { Tone } from '@/components/ui';
import type { ModelOffer } from '@/data/types';

export const CARD_LABELS: Record<ModelOffer['card_requirement'], { label: string; tone: Tone }> = {
  none: { label: 'Sans CB', tone: 'ok' },
  one_time_deposit: { label: 'Dépôt unique', tone: 'tech' },
  card_trial: { label: 'Essai avec CB', tone: 'warn' },
  user_pays: { label: 'Payant', tone: 'crit' },
  in_app_only: { label: 'In-app', tone: 'warn' },
  unknown: { label: 'CB non précisée', tone: 'muted' },
};

export const POLICY_LABELS: Record<ModelOffer['data_policy'], { label: string; tone: Tone }> = {
  zdr: { label: 'ZDR', tone: 'ok' },
  no_training: { label: 'Pas d’entraînement', tone: 'ok' },
  may_train: { label: 'Peut entraîner', tone: 'warn' },
  unknown: { label: 'Données : inconnu', tone: 'muted' },
};

export const EEA_LABELS: Record<ModelOffer['eea_status'], { label: string; tone: Tone }> = {
  ok: { label: 'EEE OK', tone: 'ok' },
  personal_only_no_end_users: { label: 'Perso uniquement', tone: 'warn' },
  restricted: { label: 'Restreint EEE', tone: 'crit' },
  unknown: { label: 'EEE non vérifié', tone: 'muted' },
};

export const TIER_LABELS: Record<ModelOffer['verification_tier'], { label: string; tone: Tone }> = {
  verified_api: { label: 'API vérifiée', tone: 'ok' },
  official_rss: { label: 'RSS officiel', tone: 'tech' },
  community_feed: { label: 'Flux communautaire', tone: 'muted' },
  web_lead: { label: 'Piste web', tone: 'warn' },
  local_probe: { label: 'Sonde locale', tone: 'tech' },
};

export const STATUS_LABELS: Record<ModelOffer['status'], { label: string; tone: Tone }> = {
  active: { label: 'Actif', tone: 'ok' },
  degraded: { label: 'Dégradé', tone: 'warn' },
  dead: { label: 'Retiré', tone: 'crit' },
  unknown: { label: 'Inconnu', tone: 'muted' },
};

export const TIP_CATEGORY_LABELS: Record<string, string> = {
  quota: 'Quota',
  cout: 'Coût',
  prompt: 'Prompt',
  securite: 'Sécurité',
  outillage: 'Outillage',
  modele: 'Modèle',
};

export const ALERT_KIND_LABELS: Record<string, string> = {
  promo: 'Promo / essai',
  added: 'Nouveau gratuit',
  removed: 'Retrait',
  price_drop: 'Baisse de prix',
  outage: 'Coupure / incident',
  terms: 'Alerte CGU',
};

export const ALERT_SEVERITY_TONES: Record<string, Tone> = {
  info: 'tech',
  warn: 'warn',
  crit: 'crit',
};

/** Pièges concrets dérivés uniquement des champs présents dans le snapshot. */
export function modelPitfalls(m: ModelOffer): string[] {
  const out: string[] = [];
  if (m.card_requirement === 'card_trial') out.push('Carte bancaire requise pour l’essai : annuler avant la fin de la période.');
  if (m.card_requirement === 'unknown') out.push('Condition de carte non documentée par la source : vérifier avant inscription.');
  if (m.card_requirement === 'one_time_deposit') out.push('Crédits offerts après un dépôt unique, généralement non renouvelés.');
  if (m.card_requirement === 'in_app_only') out.push('Offre utilisable uniquement dans l’application du fournisseur.');
  if (m.data_policy === 'may_train') out.push('Les données envoyées peuvent être utilisées pour l’entraînement : aucune donnée sensible.');
  if (m.data_policy === 'unknown') out.push('Politique de données inconnue : considérer comme non privée par défaut.');
  if (m.eea_status !== 'ok') out.push('Statut EEE non confirmé : vérifier les CGU et les restrictions géographiques.');
  if (m.status === 'degraded') out.push('Offre marquée dégradée dans le snapshot (quota réduit ou endpoint instable).');
  if (m.rate_limit) out.push(`Quota publié : ${m.rate_limit}${m.daily_limit ? ` · ${m.daily_limit}` : ''}.`);
  if (!m.rate_limit && !m.daily_limit) out.push('Aucun quota publié par la source : prévoir un plafond côté client.');
  if (!m.base_url) out.push('Base URL absente de la source : à récupérer dans la documentation du fournisseur.');
  if (!m.context_tokens) out.push('Taille de contexte non documentée.');
  if (m.expires_at) out.push(`Offre à durée limitée : expire le ${new Date(m.expires_at).toLocaleDateString('fr-FR')}.`);
  return out;
}
