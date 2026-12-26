/**
 * Lecture des articles qu'un passage nomme : « L. 1-2 », « R. *12-3 », « articles 4 B, 5 bis et 6 ». Chaque référence donne
 * une clé exacte ; deux articles distincts n'ont jamais la même. Ce que cette grammaire ne lit pas reste non résolu.
 */
const NUM = String.raw`\d+(?:-\d+)*`
const PREFIXE = String.raw`(?:L\.?\s?O|[LRDA])(?:\s*\.\s*\*?\s*|\s*\*\s*|(?=\d)|\s(?=\d+-\d))`
const RANG = String.raw`(?:bis|ter|\p{Ll}*quater|\p{Ll}*(?:quinqu|sex|sept|oct|non|dec|vic|tric)ies)`
const SUFFIXE = String.raw`(?:\s(?:${RANG}|[A-Z]{1,3}(?:-\d+)?)(?![\p{L}\p{N}']))*`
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

/** Formulations littérales admises par le même contrôle, en conservant les groupes et les plages.
 * Elles aident à remplir articles sans inventer un préfixe ou développer une plage.
 */
export function citationsLitterales(texte: string): string[] {
  const t = propre(texte)
  const groupes = [...t.matchAll(LISTE), ...t.matchAll(SEUL)]
  const separees = [...t.matchAll(PREFIXEE)].filter(
    (m) => !groupes.some((g) => m.index >= g.index && m.index < g.index + g[0].length),
  )
  return [
    ...new Set(
      [...groupes.map((g) => g[1] ?? ''), ...separees.map((m) => m[0])].filter((v) => v && estCitee(t, v)),
    ),
  ]
}

/** Une plage est gardée comme plage : ses bornes seules ne résolvent ni articles intercalaires ni versions. */
export function plagesCitees(texte: string): string[][] {
  const t = propre(texte)
  const expressions = RIEN_QUE_DES_REFS.test(t) ? [t] : citationsLitterales(t)
  const plage = new RegExp(`(${REF})\\s+(?:à|au)\\s+(${REF})`, 'gu')
  return expressions.flatMap((e) => [...e.matchAll(plage)].map((m) => cles(m[0])))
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

/** Version que LEGI rattache effectivement au texte lu. */
export interface Cible {
  legiarti: string
  num: string
  textId: string
  code: string
  dateDebut: string | null
  /** Le lien ne vise pas une version en vigueur : aucun remplacement de l’identité n’est affirmé. */
  horsProjection?: boolean
  projectionIncertaine?: boolean
  integriteIncertaine?: boolean
  /** Lien officiel vers une cible non chargée ; num éventuel provenant du lien, pas du texte. */
  cibleNonChargee?: boolean
  /** Date du texte courant uniquement lorsqu’un lien de versions le rattache sans ambiguïté à la cible. */
  dateProjection?: string | null
}

/** Mots qui peuvent suivre le nom complet d'un code. Tout autre mot peut le prolonger : « code du travail maritime ». */
const FIN_DE_NOM =
  /^(?:$|[.,;:)]|\s(?:et|ou|est|sont|ne|n'|se|s'|à|au|aux|dans|pour|par|qui|que|lorsqu|sous|sans|sauf)(?![\p{L}]))/u
const AUTRE_TEXTE =
  /(?<!\p{L})(?:lois?|décrets?|ordonnances?|arrêtés?|directives?|règlements?|constitution|traités?|conventions?|accords?|annexes?|statuts?)(?!\p{L})/u
const TEXTE_PASSE = /rédaction|version|en vigueur (?:au|avant|jusqu)|antérieur|ancien/

/**
 * Article désigné par une clé, ou `null` au moindre doute. Il faut une seule cible, et que chaque mention du passage soit
 * suivie d'une fin sans équivoque : rien ou « du présent code » pour un article du même code, le nom exact du code sinon.
 * Une identité fausse serait pire qu'un renvoi non résolu.
 */
export function resoudre(cle: string, texte: string, textId: string, cibles: Cible[]): Cible | null {
  // Sans numéro exploitable, une cible manquante peut désigner n'importe lequel des articles cités.
  // Un numéro différent, explicitement fourni par le lien, ne rend pas ce renvoi ambigu.
  if (
    cibles.some((c) => {
      if (!c.cibleNonChargee) return false
      const nums = articlesNommes(c.num)
      return nums.length !== 1 || nums.includes(cle)
    })
  )
    return null
  const lues = cibles.filter((c) => !c.cibleNonChargee && articlesNommes(c.num)[0] === cle)
  const [cible] = lues
  const t = propre(texte)
  const bas = t.toLowerCase()
  if (!cible || lues.length > 1 || AUTRE_TEXTE.test(bas) || TEXTE_PASSE.test(bas)) return null
  const code = propre(cible.code).toLowerCase()
  const memeCode = cible.textId === textId
  const mentions = [...t.matchAll(UNE)].filter((m) => cles(m[0])[0] === cle)
  const sures = mentions.every((m) => {
    // Une énumération partage ce qui la suit : « L. 1, L. 2 et L. 3 du code civil ».
    const suite = t
      .slice(m.index + m[0].length)
      .replace(new RegExp(`^${SUITE}`, 'u'), '')
      .toLowerCase()
    if (suite.startsWith(' du présent code')) return memeCode && FIN_DE_NOM.test(suite.slice(16))
    if (!memeCode) return suite.startsWith(` du ${code}`) && FIN_DE_NOM.test(suite.slice(4 + code.length))
    return !/^\s(?:du|de|des|d')(?!\p{L})|^\sd'/u.test(suite) && !/(?<!\p{L})codes?(?!\p{L})/u.test(bas)
  })
  return mentions.length > 0 && sures ? cible : null
}

const SUBDIVISION_AVANT =
  /(?:(?:\balinéas?(?:\s+(?:du|de la|de l')\s*(?:[IVX]+|\d+°|[a-z])){0,5}|\b\d+°)\s+(?:de l'article|des articles)\s*)$/iu
const SUBDIVISION_APRES =
  /^\s*\([^()]{0,256}\balinéas?\b[^()]{0,256}\)|^,?\s*alinéas?\s+(?:\d|premier|second|dernier)/iu

/** Le guichet ne lit pas encore l'historique des subdivisions au dépôt. Une mention d'alinéa
 * attachée à cette référence et une version cible postérieure (ou sans date) ne permettent
 * donc pas d'affirmer que l'identité du passage est restée la même. Une autre référence du
 * segment, sans subdivision, conserve sa résolution par article.
 */
export function subdivisionTemporelleALire(
  cle: string,
  texte: string,
  dateSource: string | null,
  dateCible: string | null,
): boolean {
  if (dateSource && dateCible && dateSource >= dateCible) return false
  const t = propre(texte)
  for (const m of t.matchAll(UNE)) {
    if (cles(m[0])[0] !== cle) continue
    if (SUBDIVISION_AVANT.test(t.slice(0, m.index)) || SUBDIVISION_APRES.test(t.slice(m.index + m[0].length)))
      return true
    // Un préfixe commun à une énumération peut qualifier chaque article qui y figure.
    for (const group of t.matchAll(LISTE)) {
      if (m.index < group.index || m.index >= group.index + group[0].length) continue
      if (SUBDIVISION_AVANT.test(t.slice(0, group.index) + 'articles ')) return true
    }
  }
  return false
}
