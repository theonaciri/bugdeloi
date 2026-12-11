/**
 * Extraction des citations d'articles écrites dans le texte (détecteur `ref-morte-texte`).
 *
 * Objectif : **précision avant rappel**. Le motif ne retient que des formes sans ambiguïté
 * (« l'article 199 undecies B », « aux articles L. 521-1 et L. 521-2 du présent code ») et laisse de
 * côté tout ce qui peut viser une autre norme (loi, décret, directive, annexe, autre code, sigle).
 * Fonctions pures : aucune lecture de base, entièrement testables.
 */

/** Adverbes multiplicatifs des numéros du CGI (bis, ter … novodecies, vicies … quatervicies, etc.). */
const ADVERBS = [
  'bis',
  'ter',
  'quater',
  'quinquies',
  'sexies',
  'septies',
  'octies',
  'nonies',
  'novies',
  'decies',
  'undecies',
  'duodecies',
  'terdecies',
  'quaterdecies',
  'quindecies',
  'quinquedecies',
  'sexdecies',
  'septdecies',
  'octodecies',
  'novodecies',
  'vicies',
  'unvicies',
  'duovicies',
  'tervicies',
  'quatervicies',
  'quinvicies',
  'sexvicies',
  'septvicies',
  'octovicies',
  'novovicies',
  'tricies',
  'untricies',
  'duotricies',
  'tertricies',
  'quatertricies',
  'quintricies',
  'sextricies',
  'septtricies',
  'octotricies',
  'novotricies',
  'quadragies',
]
const ADVERB = `(?:${[...ADVERBS].sort((a, b) => b.length - a.length).join('|')})(?![\\p{L}\\d])(?:-\\d+)?`
/** Lettre(s) majuscule(s) de suffixe : « A », « VU », « EB ». Les chiffres romains à plusieurs lettres (II, III, IV…) sont des subdivisions. */
const LETTERS = '(?!(?:II|III|IV|VI|VII|VIII|IX|XI|XII)(?![\\p{L}\\d]))\\p{Lu}{1,3}(?![\\p{L}\\d])'
/** Numéro de type CGI : 199 undecies B, 150-0 A, 1649 quater B bis, 223 VU sexies, 1er. */
const CGI_NUM = `\\d+(?:er)?(?:-\\d+)*(?:[ ](?:${ADVERB}|${LETTERS}))*`
/** Numéro de type CSS/CCH/CT/CASF/CR/CCONS/CMF : L. 521-1, R. 111-9, D. 331-53-1, R*111-9, L. 1er (la lettre peut être suivie d'un point). */
const CODE_NUM = `[LRDA]\\*?\\.?[ ]?\\d+(?:er)?(?:-\\d+)*(?:[ ](?:${LETTERS}|${ADVERB}))?`
const ITEM = `(?:${CODE_NUM}|${CGI_NUM})`

const SEP = `(?:[ ]sauf[ ][^,;.:]{1,25})?(?:[ ]?,[ ]?|[ ]et[ ]|[ ]ou[ ]|[ ]à[ ]|[ ]ainsi[ ]que[ ])`
const ITEM_Y = new RegExp(ITEM, 'uy')
const SEP_Y = new RegExp(SEP, 'uy')
// « article(s) » puis une liste d'items séparés par « , », « et », « ou », « à ».
const LIST = `${ITEM}(?:${SEP}${ITEM})*`
const CITATION_RE = new RegExp(`(?<![\\p{L}\\d])(articles?)[ ](${LIST})(?![\\p{L}\\d-])`, 'gu')

/** Un code désigné explicitement par le texte après la liste. */
export type Designation =
  | { kind: 'self'; via: string } // « du présent code », ou nom du code du texte lui-même
  | { kind: 'code'; code: NamedCode; via: string }
  | { kind: 'other'; via: string } // autre code, loi, décret, directive, annexe, sigle…
  | { kind: 'none' } // rien dans la fenêtre d'observation

/** Sigles des codes suivis que le texte peut désigner par leur nom (voir `CODES`). */
export type NamedCode = 'CGI' | 'CSS' | 'CCH' | 'CT' | 'CASF' | 'CR' | 'CCONS' | 'CMF'

const NAMED_CODES: Array<{ re: RegExp; code: NamedCode }> = [
  { re: /^code général des impôts/i, code: 'CGI' },
  { re: /^CGI\b/, code: 'CGI' },
  { re: /^code de la sécurité sociale/i, code: 'CSS' },
  { re: /^code de la construction et de l'habitation/i, code: 'CCH' },
  { re: /^code du travail(?![\p{L}])(?!\s+(?:maritime|d['’]outre-mer|de Mayotte)\b)/iu, code: 'CT' },
  { re: /^code de l['’]action sociale et des familles(?![\p{L}])/iu, code: 'CASF' },
  { re: /^code de la route(?![\p{L}])/iu, code: 'CR' },
  { re: /^code de la consommation(?![\p{L}])/iu, code: 'CCONS' },
  { re: /^code monétaire et financier(?![\p{L}])/iu, code: 'CMF' },
]

/**
 * Désignation de la norme visée, lue juste après la liste d'articles. Ne regarde que la phrase
 * courante (jusqu'à « ; » ou « . » suivi d'une majuscule), au plus 80 caractères.
 */
export function designationAfter(text: string, end: number): Designation {
  const window = text.slice(end, end + 90)
  // Renvois à une désignation donnée plus haut : on ne sait pas de quelle norme il s'agit.
  if (/^(?:[ ]?\([^)]{0,30}\))?[ ,]*(?:précité|susvisé|susmentionné|ci-dessus|ci-après)/iu.test(window)) {
    return { kind: 'other', via: EARLIER_DESIGNATION }
  }
  // Incises « (1) », « (abrogé) » sautées pour lire la suite immédiate seulement.
  const m =
    /^(?:[ ]?\([^)]{0,30}\))?(?:,?[ ](?:[\p{L}]+[ ])?alinéas?,?|[ ]modifiée?s?)?([ ,]*)(du|de la|de l'|des|dudit|de ce|de cette)[ ]?([^;]{0,70})/u.exec(
      window,
    )
  if (!m) return laterDesignation(text, end)
  const comma = (m[1] ?? '').includes(',')
  const rest = (m[3] ?? '').trim()
  const head = `${m[2]} ${rest}`.trim()
  const other = { kind: 'other' as const, via: head.slice(0, 50) }
  if (m[2] === 'du' && /^présent code\b/i.test(rest)) return { kind: 'self', via: 'présent code' }
  if (m[2] === 'du') {
    for (const c of NAMED_CODES) if (c.re.test(rest)) return { kind: 'code', code: c.code, via: rest }
    if (
      /^(même|dit|code|livre|titre|chapitre|section|règlement|traité|décret|statut|tarif)(?![\p{L}])/iu.test(
        rest,
      )
    )
      return other
    if (/^[A-Z]{2,}\b/.test(rest)) return other // sigle : CGCT, LPF, CPP…
    return { kind: 'none' } // « du I », « du 2° » : subdivision de l'article, pas une désignation
  }
  if (m[2] === 'dudit' || m[2] === 'de ce' || m[2] === 'de cette') return other
  // « de la loi », « de l'instruction », « des annexes » : toute norme nommée juste après la liste.
  // Après une virgule, « de la… » est le plus souvent un complément de phrase : pas une désignation.
  return comma ? laterDesignation(text, end) : other
}

/** Norme désignée un peu plus loin dans la même proposition (avant la citation suivante) : jamais la nôtre. */
const OTHER_NORM =
  /\b(?:du|de la|de l'|des|au|aux)[ ]+(?:code|loi|ordonnance|décret|règlement|directive|traité|livre|convention)(?![\p{L}])/u
const SELF_CODE = /^du présent code(?![\p{L}])/iu
function laterDesignation(text: string, end: number): Designation {
  let window = text.slice(end, end + 160)
  const cut = window.search(/;|\.[ ][A-Z0-9]|\barticles?\b/u)
  if (cut >= 0) window = window.slice(0, cut)
  const m = OTHER_NORM.exec(window)
  if (!m) return { kind: 'none' }
  if (SELF_CODE.test(window.slice(m.index))) return { kind: 'none' }
  return { kind: 'other', via: window.slice(m.index, m.index + 50) }
}

/** Subdivision d'article : « 3 », « 2° », « II », « b », « premier alinéa ». */
const SUBDIVISION = `(?:\\d+(?:er)?°?|[IVXL]+|[a-z]|premier|second|deuxième|troisième|quatrième|cinquième|sixième|dernier|avant-dernier)(?![\\p{L}\\d])(?:[ ](?:bis|ter|quater)(?![\\p{L}]))?(?:[ ](?:alinéas?|phrases?))?`
const SUBDIVISIONS = `${SUBDIVISION}(?:(?:,[ ]|[ ]et[ ]|[ ]ou[ ]|[ ]à[ ])${SUBDIVISION})*`
/**
 * Ce qui sépare deux citations coordonnées, jusqu'au mot « article(s) » de la seconde, quand celle-ci vise une
 * subdivision : « ou des 3 et 4 de l' », « et du premier alinéa de l' ». Sans subdivision (« à l'article X et à
 * l'article Y du code civil »), la désignation reste à la seule citation qui la porte.
 */
const COORDINATION = new RegExp(
  `^(?:[ ]\\([^)]{0,30}\\))?(?:[ ]?,)?[ ](?:et/ou|et|ou|ainsi[ ]qu(?:e[ ]|'))[ ]?(?:(?:(?:du|des|au|aux|à la|de la|le|les|la)[ ]|à l'|de l')${SUBDIVISIONS}[ ])+(?:à l'|de l'|aux[ ]|des[ ]|l'|les[ ])?$`,
  'u',
)
const EARLIER_DESIGNATION = 'renvoi à une désignation antérieure'
/** Désignations qui renvoient plus haut (« du même code », « du code précité ») : jamais propagées. */
const ANAPHORIC = new RegExp(
  `^(?:${EARLIER_DESIGNATION}|(?:du|de la|de l') ?(?:même|dit)|dudit|de ce)|(?<![\\p{L}\\p{N}_])(?:précitée?s?|susvisée?s?|susmentionnée?s?|ci-dessus|ci-après)(?![\\p{L}\\p{N}_])`,
  'iu',
)

/**
 * « du 3 de l'article 77 ou des 3 et 4 de l'article 79 du règlement (UE) … » : la désignation écrite après
 * la seconde citation vaut aussi pour la première quand celle-ci n'en porte aucune. « précité » et
 * les formes voisines ne se propagent pas : elles peuvent ne viser que le dernier article.
 */
function shareDesignation(text: string, groups: Array<{ listEnd: number; citations: TextCitation[] }>): void {
  for (let i = groups.length - 2; i >= 0; i--) {
    const group = groups[i]
    const next = groups[i + 1]?.citations[0]
    if (!group || !next || group.citations[0]?.designation.kind !== 'none') continue
    const d = next.designation
    if ((d.kind !== 'code' && d.kind !== 'other') || ANAPHORIC.test(d.via)) continue
    if (!COORDINATION.test(text.slice(group.listEnd, next.matchStart))) continue
    for (const c of group.citations) c.designation = d
  }
}

/** Normalise un numéro d'article pour la comparaison : minuscules, sans points, espaces réduits. */
export function normalizeNum(raw: string): string {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '') // diacritiques parasites (« İ » de certains textes LEGI)
    .replace(/^([ldra])\*?\.?\s*(?=\d)/, '$1')
    .replace(/(^|[ ]|^[ldra])1er\b/g, '$11')
    .replace(/\s+/g, ' ')
    .trim()
}

export type TextCitation = {
  /** Numéro tel qu'écrit dans le texte (sans le mot « article »). */
  raw: string
  /** Numéro normalisé (clé de recherche). */
  num: string
  /** Position (UTF-16) du premier caractère du numéro dans le texte normalisé. */
  start: number
  end: number
  /** Position de début du mot « article(s) » et de fin de l'extrait de contexte. */
  matchStart: number
  /** Item appartenant à une plage « X à Y » : seules les bornes sont citées. */
  rangeRole: 'start' | 'end' | null
  /** Plusieurs articles dans la même liste (vrai si > 1). */
  listSize: number
  designation: Designation
}

/**
 * Citations d'articles d'un texte normalisé. Les bornes d'une plage « 199 decies E à 199 decies G »
 * sont toutes deux retournées (rangeRole) ; les articles intermédiaires ne sont pas cités.
 */
export function extractCitations(text: string): TextCitation[] {
  const groups: Array<{ listEnd: number; citations: TextCitation[] }> = []
  for (const m of text.matchAll(CITATION_RE)) {
    const list = m[2]
    if (!list || m.index === undefined) continue
    const listStart = m.index + m[0].length - list.length
    const items: Array<{ raw: string; start: number; end: number; sepBefore: string }> = []
    let pos = 0
    let sepBefore = ''
    while (pos < list.length) {
      ITEM_Y.lastIndex = pos
      const im = ITEM_Y.exec(list)
      if (!im) break
      items.push({ raw: im[0], start: listStart + pos, end: listStart + pos + im[0].length, sepBefore })
      pos += im[0].length
      SEP_Y.lastIndex = pos
      const sm = SEP_Y.exec(list)
      if (!sm) break
      sepBefore = sm[0]
      pos += sm[0].length
    }
    const designation = designationAfter(text, m.index + m[0].length)
    const citations = items.map((it, i): TextCitation => {
      const isStart = items[i + 1]?.sepBefore.trim() === 'à'
      const isEnd = it.sepBefore.trim() === 'à'
      return {
        raw: it.raw,
        num: normalizeNum(it.raw),
        start: it.start,
        end: it.end,
        matchStart: m.index ?? 0,
        rangeRole: isStart ? 'start' : isEnd ? 'end' : null,
        listSize: items.length,
        designation,
      }
    })
    groups.push({ listEnd: m.index + m[0].length, citations })
  }
  shareDesignation(text, groups)
  return groups.flatMap((g) => g.citations)
}

const memo = new WeakMap<object, TextCitation[]>()

/** `extractCitations` mémorisé par version (les deux détecteurs textuels lisent les mêmes articles). */
export function citationsOf(version: { contentText: string }): TextCitation[] {
  let r = memo.get(version)
  if (!r) {
    r = extractCitations(version.contentText)
    memo.set(version, r)
  }
  return r
}
