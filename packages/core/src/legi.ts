/**
 * Identifiants LEGI (DILA) et normalisation du texte pour les empreintes (contrôle N1).
 */

import { createHash } from 'node:crypto'

export const LEGIARTI_RE = /^LEGIARTI\d{12}$/
export const LEGITEXT_RE = /^LEGITEXT\d{12}$/
export const LEGISCTA_RE = /^LEGISCTA\d{12}$/

/**
 * Codes suivis. Identifiants et titres relevés dans `texte/version/<LEGITEXT>.xml` du stock LEGI
 * (voir docs/notes/legi.md). Ajouter un code active son ingestion à la prochaine synchronisation
 * nocturne : mesurer d'abord son volume avec `--dry-run`.
 */
export const CODES = {
  CGI: { id: 'LEGITEXT000006069577', short: 'CGI', title: 'Code général des impôts' },
  CSS: { id: 'LEGITEXT000006073189', short: 'CSS', title: 'Code de la sécurité sociale' },
  CCH: { id: 'LEGITEXT000006074096', short: 'CCH', title: 'Code de la construction et de l’habitation' },
  CT: { id: 'LEGITEXT000006072050', short: 'CT', title: 'Code du travail' },
  CASF: { id: 'LEGITEXT000006074069', short: 'CASF', title: 'Code de l’action sociale et des familles' },
  CR: { id: 'LEGITEXT000006074228', short: 'CR', title: 'Code de la route' },
  CCONS: { id: 'LEGITEXT000006069565', short: 'CCONS', title: 'Code de la consommation' },
  CMF: { id: 'LEGITEXT000006072026', short: 'CMF', title: 'Code monétaire et financier' },
} as const

/** Noms des codes recherchés dans les TNC à l’ingestion et à la lecture des visas. */
export const TNC_CODE_PATTERNS: Record<keyof typeof CODES, RegExp> = {
  CGI: /code\s+g[ée]n[ée]ral\s+des\s+imp[ôo]ts/iu,
  CSS: /code\s+de\s+la\s+s[ée]curit[ée]\s+sociale/iu,
  CCH: /code\s+de\s+la\s+construction\s+et\s+de\s+l['’]habitation/iu,
  CT: /(?<![\p{L}])code\s+du\s+travail(?![\p{L}])(?!\s+(?:maritime|d['’]outre-mer|de\s+Mayotte)\b)/iu,
  CASF: /code\s+de\s+l['’]action\s+sociale\s+et\s+des\s+familles/iu,
  CR: /code\s+de\s+la\s+route(?![\p{L}])/iu,
  CCONS: /code\s+de\s+la\s+consommation(?![\p{L}])/iu,
  CMF: /code\s+mon[ée]taire\s+et\s+financier(?![\p{L}])/iu,
}

/**
 * Normalisation canonique d'un texte d'article avant hachage.
 * Doit rester stable : changer cette fonction invalide toutes les empreintes N1.
 * - supprime les balises HTML, décode les entités courantes
 * - unifie apostrophes, guillemets, espaces insécables et tirets
 * - réduit tous les blancs à une espace, supprime les blancs de bord
 */
export function normalizeLegalText(input: string): string {
  return (
    input
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>/gi, '\n')
      // Une balise commence par une lettre, « / », « ! » ou « ? » : « < 25 % » est du texte, y compris décodé.
      .replace(/<[a-z/!?][^>]*>/gi, '')
      .replace(/&nbsp;|&#160;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#39;|&apos;/g, "'")
      .replace(/[‘’ʼ]/g, "'")
      .replace(/[“”«»]/g, '"')
      .replace(/[‐-―−]/g, '-')
      .replace(/[    ]/g, ' ')
      .normalize('NFC')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** node:crypto fonctionne sous Bun et sous Node (build SvelteKit). */
export function sha256Hex(text: string): string {
  return createHash('sha256').update(text, 'utf8').digest('hex')
}

export function legalTextHash(rawHtmlOrText: string): string {
  return sha256Hex(normalizeLegalText(rawHtmlOrText))
}

/** Convention DILA : une date de fin 2999-01-01 signifie « pas de fin connue ». */
export const LEGI_OPEN_END = '2999-01-01'

/** États LEGI jamais comptés « en vigueur », quelles que soient les dates. */
export const NEVER_IN_FORCE_ETATS = ['ANNULE', 'NON_VIGUEUR', 'MODIFIE_MORT_NE'] as const

/**
 * Règle unique « en vigueur à la date `asOf` » (AAAA-MM-JJ), partagée par l'ingestion (arbre daté)
 * et par le site (compteurs) : intervalle [début, fin[ qui contient `asOf`, état non exclu.
 * Inclut donc `ABROGE_DIFF` (abrogation programmée mais pas encore effective).
 *
 * Exception : une version `MODIFIE` (remplacée par une version ultérieure) a nécessairement une fin ;
 * si la DILA lui laisse une fin ouverte, on ne la compte pas. Cas réel : CSS R611-2,
 * LEGIARTI000036704272 (2018-01-01 → 2999-01-01) alors que LEGIARTI000043292679 est en vigueur depuis
 * 2023. Les versions `MODIFIE` à fin datée restent en vigueur sur leur période (projections
 * historiques). Règle confrontée au dataset « La loi sous git » (Tricoteuses) le 25/11/2026 :
 * comptes identiques sur CGI, CSS et CCH.
 *
 * Équivalent SQL : `articleInForce()` dans @bugdeloi/db/predicates.
 */
export function isInForce(
  unit: { etat?: string | null; dateDebut?: string | null; dateFin?: string | null },
  asOf: string,
): boolean {
  const { etat, dateDebut, dateFin } = unit
  const openEnd = !dateFin || dateFin === LEGI_OPEN_END
  return (
    !(NEVER_IN_FORCE_ETATS as readonly string[]).includes(etat ?? '') &&
    !(etat === 'MODIFIE' && openEnd) &&
    Boolean(dateDebut && dateDebut <= asOf) &&
    (openEnd || asOf < (dateFin as string))
  )
}

export function legifranceArticleUrl(legiarti: string): string {
  return `https://www.legifrance.gouv.fr/codes/article_lc/${legiarti}`
}
