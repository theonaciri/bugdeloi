/**
 * Lecture des articles qu'un passage nomme : « L. 1-2 », « R. *12-3 », « articles 4 B, 5 bis et 6 ». Chaque référence donne
 * une clé exacte ; deux articles distincts n'ont jamais la même. Ce que cette grammaire ne lit pas reste non résolu.
 */
const NUM = String.raw`\d+(?:-\d+)*`
const PREFIXE = String.raw`(?:L\.?\s?O|[LRDA])(?:\s*\.\s*\*?\s*|\s*\*\s*|(?=\d)|\s(?=\d+-\d))`
const RANG = String.raw`(?:bis|ter|\p{Ll}*quater|\p{Ll}*(?:quinqu|sex|sept|oct|non|dec|vic|tric)ies)`
const SUFFIXE = String.raw`(?:\s(?:${RANG}|[A-Z]{1,3}(?:-\d+)?)(?![\p{L}\p{N}'.]))*`
const REF = String.raw`(?:${PREFIXE})?${NUM}(?:er)?${SUFFIXE}(?![\p{L}\p{N}°]|-\d)`
const SUITE = String.raw`(?:(?:\s?,\s?(?:et\s|ou\s)?|\s(?:et|ou|à|au)\s)${REF})*`
const DEBUT = String.raw`(?<![\p{L}\p{N}-])`

const LISTE = new RegExp(String.raw`${DEBUT}[Aa]rticles\s(${REF}${SUITE})`, 'gu')
const SEUL = new RegExp(String.raw`${DEBUT}[Aa]rticle\s(${REF})`, 'gu')
const PREFIXEE = new RegExp(String.raw`${DEBUT}${PREFIXE}${NUM}(?:er)?${SUFFIXE}(?![\p{L}\p{N}°]|-\d)`, 'gu')
const UNE = new RegExp(
  String.raw`${DEBUT}(${PREFIXE})?(${NUM})(?:er)?(${SUFFIXE})(?![\p{L}\p{N}°]|-\d)`,
  'gu',
)
const RIEN_QUE_DES_REFS = new RegExp(`^${REF}${SUITE}$`, 'u')

const propre = (t: string) => t.replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()

const cles = (refs: string) =>
  [...refs.matchAll(UNE)].map((m) => {
    const prefixe = (m[1] ?? '').replace(/[\s.]/g, '')
    return `${prefixe}${m[2]}${(m[3] ?? '').trimEnd()}`
  })

/** Articles nommés, chacun une fois. Une plage donne ses deux bornes ; une citation réduite à des numéros est lue comme une liste. */
export function articlesNommes(texte: string): string[] {
  const t = propre(texte)
  if (RIEN_QUE_DES_REFS.test(t)) return [...new Set(cles(t))]
  return [
    ...new Set([
      ...[...t.matchAll(LISTE)].flatMap((m) => cles(m[1] ?? '')),
      ...[...t.matchAll(SEUL)].flatMap((m) => cles(m[1] ?? '')),
      ...[...t.matchAll(PREFIXEE)].flatMap((m) => cles(m[0])),
    ]),
  ]
}

const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Même texte, aux espaces, points de préfixe, apostrophes et majuscules près. */
const uniforme = (t: string) =>
  propre(t)
    .replace(new RegExp(`${DEBUT}${PREFIXE}(?=\\d)`, 'gu'), (p) => p.replace(/[\s.]/g, ''))
    .toLowerCase()

/** La citation est recopiée du texte, et n'y raccourcit aucune référence : « 4 » ne cite pas « article 4 B ». */
export function estCitee(texte: string, citation: string): boolean {
  if (!/[\p{L}\p{N}]/u.test(citation)) return false
  const nommes = articlesNommes(texte)
  return (
    articlesNommes(citation).every((a) => nommes.includes(a)) &&
    new RegExp(`(?<![\\p{L}\\p{N}-])${echapper(uniforme(citation))}(?![\\p{L}\\p{N}]|-\\d)`, 'u').test(
      uniforme(texte),
    )
  )
}

/** Article en vigueur que LEGI rattache au texte lu. */
export interface Cible {
  legiarti: string
  num: string
  textId: string
  code: string
  dateDebut: string | null
}

/**
 * Article désigné par une clé, ou `null` au moindre doute : même numéro dans deux textes, plusieurs textes nommés par le
 * passage, version passée ou datée. Une identité fausse serait pire qu'un renvoi non résolu.
 */
export function resoudre(cle: string, texte: string, textId: string, cibles: Cible[]): Cible | null {
  const lues = cibles.filter((c) => articlesNommes(c.num)[0] === cle)
  const [cible] = lues
  if (!cible || lues.length > 1) return null
  const t = propre(texte).toLowerCase()
  if (/rédaction|dans sa version|en vigueur (?:au|avant|jusqu)|antérieur/.test(t)) return null
  if (/(?:loi|décret|ordonnance|arrêté|directive|règlement)s? (?:\([^)]*\) )?(?:n|du \d|modifié)/.test(t))
    return null
  const ici = /(?:présent|même) code/.test(t)
  const codes = t.replace(/(?:présent|même) code/g, '').match(/(?<!\p{L})codes?(?!\p{L})/gu)?.length ?? 0
  if (cible.textId === textId) return codes === 0 ? cible : null
  return !ici && codes === 1 && t.includes(propre(cible.code).toLowerCase()) ? cible : null
}
