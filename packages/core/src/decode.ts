/**
 * Nettoyage strict des contenus externes :
 *  - décodage des entités HTML numériques (décimales + hexadécimales) et nommées,
 *  - suppression de tout tag HTML résiduel,
 *  - retrait des paramètres de tracking utm_* / amp;utm_* des URLs.
 * Aucune dépendance externe : déterministe et testable.
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ensp: ' ',
  emsp: ' ',
  thinsp: ' ',
  mdash: '—',
  ndash: '–',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  sbquo: '‚',
  ldquo: '“',
  rdquo: '”',
  bdquo: '„',
  laquo: '«',
  raquo: '»',
  lsaquo: '‹',
  rsaquo: '›',
  copy: '©',
  reg: '®',
  trade: '™',
  deg: '°',
  plusmn: '±',
  times: '×',
  divide: '÷',
  middot: '·',
  bull: '•',
  dagger: '†',
  permil: '‰',
  prime: '′',
  Prime: '″',
  euro: '€',
  pound: '£',
  yen: '¥',
  cent: '¢',
  sect: '§',
  para: '¶',
  micro: 'µ',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  pi: 'π',
  sigma: 'σ',
  omega: 'ω',
  larr: '←',
  rarr: '→',
  uarr: '↑',
  darr: '↓',
  harr: '↔',
  lArr: '⇐',
  rArr: '⇒',
  hArr: '⇔',
  frac12: '½',
  frac14: '¼',
  frac34: '¾',
  sup1: '¹',
  sup2: '²',
  sup3: '³',
  iexcl: '¡',
  iquest: '¿',
  ordf: 'ª',
  ordm: 'º',
  not: '¬',
  macr: '¯',
  acute: '´',
  cedil: '¸',
  uml: '¨',
  szlig: 'ß',
  agrave: 'à',
  aacute: 'á',
  acirc: 'â',
  atilde: 'ã',
  auml: 'ä',
  aring: 'å',
  aelig: 'æ',
  ccedil: 'ç',
  egrave: 'è',
  eacute: 'é',
  ecirc: 'ê',
  euml: 'ë',
  igrave: 'ì',
  iacute: 'í',
  icirc: 'î',
  iuml: 'ï',
  ntilde: 'ñ',
  ograve: 'ò',
  oacute: 'ó',
  ocirc: 'ô',
  otilde: 'õ',
  ouml: 'ö',
  oslash: 'ø',
  ugrave: 'ù',
  uacute: 'ú',
  ucirc: 'û',
  uuml: 'ü',
  yacute: 'ý',
  yuml: 'ÿ',
  Agrave: 'À',
  Aacute: 'Á',
  Acirc: 'Â',
  Atilde: 'Ã',
  Auml: 'Ä',
  Aring: 'Å',
  AElig: 'Æ',
  Ccedil: 'Ç',
  Egrave: 'È',
  Eacute: 'É',
  Ecirc: 'Ê',
  Euml: 'Ë',
  Igrave: 'Ì',
  Iacute: 'Í',
  Icirc: 'Î',
  Iuml: 'Ï',
  Ntilde: 'Ñ',
  Ograve: 'Ò',
  Oacute: 'Ó',
  Ocirc: 'Ô',
  Otilde: 'Õ',
  Ouml: 'Ö',
  Oslash: 'Ø',
  Ugrave: 'Ù',
  Uacute: 'Ú',
  Ucirc: 'Û',
  Uuml: 'Ü',
  Yacute: 'Ý',
  OElig: 'Œ',
  oelig: 'œ',
  Scaron: 'Š',
  scaron: 'š',
};

const ENTITY_RE = /&(?:#(\d{1,7})|#[xX]([0-9a-fA-F]{1,6})|([a-zA-Z][a-zA-Z0-9]{1,31}));/g;

function fromCodePoint(code: number): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return '';
  // Caractères de contrôle C0/C1 : on les retire.
  if (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d) return '';
  if (code >= 0x7f && code <= 0x9f) return '';
  try {
    return String.fromCodePoint(code);
  } catch {
    return '';
  }
}

/** Décode une passe d'entités HTML. */
export function decodeEntitiesOnce(input: string): string {
  return input.replace(ENTITY_RE, (match, dec, hex, name) => {
    if (dec) return fromCodePoint(Number(dec));
    if (hex) return fromCodePoint(parseInt(hex, 16));
    if (name && Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, name)) {
      return NAMED_ENTITIES[name]!;
    }
    return match;
  });
}

/**
 * Décode les entités HTML en boucle (gère le double encodage type `&amp;#8217;`),
 * puis normalise les espaces. Plafonné à 4 passes pour éviter toute boucle.
 */
export function decodeEntities(input: string): string {
  let out = input ?? '';
  for (let i = 0; i < 4; i += 1) {
    const next = decodeEntitiesOnce(out);
    if (next === out) break;
    out = next;
  }
  return out.replace(/\u00a0/g, ' ').replace(/[ \t]{2,}/g, ' ');
}

/** Supprime les blocs script/style puis toutes les balises HTML résiduelles. */
export function stripHtml(input: string): string {
  let out = input ?? '';
  out = out.replace(/<\s*(script|style|noscript|iframe)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, ' ');
  out = out.replace(/<\s*br\s*\/?\s*>/gi, ' ');
  out = out.replace(/<\s*\/\s*(p|div|li|h[1-6]|tr)\s*>/gi, ' ');
  // Balises en ligne retirées sans espace ajouté (évite de casser les mots)
  out = out.replace(/<\s*\/?\s*(b|i|u|em|strong|span|a|code|small|sub|sup|mark)\b[^>]{0,4000}>/gi, '');
  out = out.replace(/<[^>]{0,4000}>/g, ' ');
  // Balises non fermées en fin de chaîne (flux tronqué)
  out = out.replace(/<[a-zA-Z/][^>]{0,4000}$/g, ' ');
  return out;
}

/** Normalise les espaces et bornes la longueur sans couper au milieu d'un mot. */
export function cleanText(input: string, maxLen = 480): string {
  const flat = decodeEntities(stripHtml(decodeEntities(input ?? '')))
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (flat.length <= maxLen) return flat;
  const cut = flat.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

/**
 * Nettoie une URL :
 *  - retire les paramètres utm_* et les préfixes `amp;` issus d'un double encodage XML,
 *  - supprime le fragment,
 *  - rejette tout schéma autre que http/https (retourne null).
 */
export function cleanUrl(raw: string): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let value = decodeEntities(raw).trim();
  value = value.replace(/&amp;/gi, '&').trim();
  if (!value) return null;

  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;

  const kept: Array<[string, string]> = [];
  url.searchParams.forEach((v, k) => {
    const key = k.replace(/^amp;/i, '');
    if (/^utm_/i.test(key)) return;
    if (/^(fbclid|gclid|mc_cid|mc_eid|ref_src|igshid)$/i.test(key)) return;
    kept.push([key, v]);
  });
  url.search = '';
  for (const [k, v] of kept) url.searchParams.append(k, v);
  url.hash = '';

  // Normalisation légère : minuscule sur le host, suppression du slash final hors racine.
  url.hostname = url.hostname.toLowerCase();
  let out = url.toString();
  if (out.endsWith('/') && url.pathname !== '/') out = out.slice(0, -1);
  return out;
}

/** Empreinte stable FNV-1a 32 bits (hex) — utilisée pour les ids et le cache. */
export function hashString(input: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/** Normalise un titre pour la déduplication / le clustering. */
export function normalizeTitle(input: string): string {
  return decodeEntities(input ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
