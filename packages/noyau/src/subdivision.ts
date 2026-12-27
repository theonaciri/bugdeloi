/**
 * Trouve la subdivision qu'un renvoi désigne. Le chemin est lu en entier, du plus grand ensemble au plus petit ; une étape
 * non comprise, une subdivision abrogée, absente ou dont les limites sont incertaines est refusée.
 */

const ORDINAUX = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
]

/**
 * Trois sortes de titres. `sur` : lu avec certitude. `possible` : tout ce qui y ressemble (« I quinquies.- », « 1° bis) »,
 * « 1°) »). `base` : le numéro sans son suffixe. Un titre seulement possible n'est jamais choisi, et empêche de choisir.
 */
interface Titre {
  sur: RegExp
  possible: RegExp
  base: RegExp
}
const ROMAIN: Titre = {
  sur: /^([IVX]+)(?:\. ?-|\.-| -|\.) ?/,
  possible: /^[IVX]+(?: (?:[a-z]+|[A-Z])){0,2} ?(?:\.|-|\))/,
  base: /^([IVX]+)/,
}
const NUMERO: Titre = {
  sur: /^(\d+°)(?: (?!(?:bis|ter|quater|\p{L}+ies|nonies|decies)(?!\p{L}))|$)/u,
  possible: /^\d+ ?°/,
  base: /^(\d+) ?°/,
}
const LETTRE: Titre = { sur: /^([a-z])\) ?/, possible: /^[a-z]{1,2}(?: [a-z]+){0,2} ?\)/, base: /^([a-z])/ }

/** Titres d'une autre sorte (« 2. », « A. - », « § 3 », « Section 1 ») : ils peuvent clore un bloc sans que le noyau sache lequel. */
const ETRANGER =
  /^(?:\d+(?: \p{L}+)? ?[.)-]|[A-Z](?: \p{L}+)? ?(?:\.|\)|-)|§|(?:section|chapitre|titre|paragraphe|article)(?!\p{L}))/iu
const etranger = (l: string) => ETRANGER.test(l) && ![ROMAIN, NUMERO, LETTRE].some((t) => t.sur.test(l))

const ROMAINS = 'I II III IV V VI VII VIII IX X XI XII XIII XIV XV XVI XVII XVIII XIX XX'.split(' ')
const rang = (l: string, forme: Titre) => {
  const n = forme.base.exec(l)?.[1] ?? ''
  if (forme === NUMERO) return Number(n)
  return forme === LETTRE ? n.charCodeAt(0) - 96 : ROMAINS.indexOf(n) + 1
}

/**
 * Les titres d'une autre sorte appartiennent-ils tous au bloc ? Dans « a) 1° … 2° … b) … », le « b) » continue la liste du « a) ».
 * Il faut qu'aucune liste de cette sorte ne soit ouverte avant celle du titre cherché, et que chaque titre soit le premier de sa
 * liste ou suive le précédent. Une liste ne recommence pas sans qu'un nouveau numéro l'ouvre.
 */
function sousListe(lignes: string[], debut: number, suite: string[], forme: Titre, autre: Titre): boolean {
  const tous = suite.slice(1).filter((l) => [ROMAIN, NUMERO, LETTRE].some((f) => f.possible.test(l)))
  const titres = tous.filter((l) => autre.possible.test(l))
  if (!titres.length) return true
  // La liste du titre cherché commence au dernier « 1° » (« a) », « I ») qui le précède ; sans lui, au titre lui-même.
  const ouverture = lignes.findLastIndex(
    (l, i) => i <= debut && forme.possible.test(l) && rang(l, forme) === 1,
  )
  if (lignes.slice(0, ouverture < 0 ? debut : ouverture).some((l) => autre.possible.test(l))) return false
  // Sous un « I », la liste peut commencer au 2° quand LEGI n'a pas gardé le 1° abrogé.
  let precedent = forme === ROMAIN && autre === NUMERO ? Number(rang(titres[0] ?? '', autre) === 2) : 0
  let ouverte = false
  return tous.every((l, i) => {
    if (!autre.possible.test(l)) return true
    const n = rang(l, autre)
    // « a) b) a) » : une liste ne recommence que juste après le numéro qui la porte (« 1° a) b) 2° a) b) »).
    const libre = !ouverte || (autre === LETTRE && NUMERO.sur.test(tous[i - 1] ?? ''))
    ouverte = true
    // Un titre seulement possible (« aa) ») n'ouvre ni ne continue une liste ; il peut suivre son numéro (« 1° bis »).
    const suit = autre.sur.test(l)
      ? (n === 1 && libre) || (n > 1 && n === precedent + 1)
      : n > 0 && n === precedent && !/^[a-z]{2}/.test(l)
    precedent = n
    return suit
  })
}

/** Lignes du bloc qui porte `titre`, jusqu'au titre suivant du même rang ou d'un rang supérieur. */
function bloc(lignes: string[], titre: string, forme: Titre, superieurs: Titre[]): string[] | null {
  const nombre = forme.base.exec(titre)?.[1]
  const debuts = lignes.flatMap((l, i) =>
    forme.possible.test(l) && forme.base.exec(l)?.[1] === nombre ? [i] : [],
  )
  const debut = debuts[0]
  // Deux « 1° », ou un « 1° » et un « 1° bis » : rien ne dit avec certitude lequel est visé.
  if (debut === undefined || debuts.length !== 1 || forme.sur.exec(lignes[debut] ?? '')?.[1] !== titre)
    return null
  const fin = lignes.findIndex((l, i) => i > debut && [forme, ...superieurs].some((f) => f.possible.test(l)))
  const suite = lignes.slice(debut, fin < 0 ? undefined : fin)
  // Dans quelques articles, « a) » contient des « 1° » : la fin de ce bloc n'est alors pas celle que le rang laisse croire.
  if (forme === LETTRE && /^1 ?°/.test(lignes[fin] ?? '')) return null
  if (forme === LETTRE && /^[a-z]\) ?\d+ ?°/.test(lignes[debut] ?? '')) return null
  if (suite.slice(1).some(etranger)) return null
  if ([ROMAIN, NUMERO, LETTRE].some((f) => f !== forme && !sousListe(lignes, debut, suite, forme, f)))
    return null
  // Un alinéa sans titre après un numéro peut valoir pour toute la liste, ou pour les numéros qui le précèdent (D331-41).
  if (forme !== ROMAIN && suite.slice(1).some((l) => !numerotee(l))) return null
  // Un titre placé au milieu d'une ligne rend la fin du bloc incertaine.
  // « 1° Un, 2° Deux. » : un numéro que rien n'annonce (« au 2° », « des 1° et 2° ») est un titre.
  return suite.some(
    (l) =>
      /[,;:.)] ?(?:[IVX]+(?: \p{L}+)? ?(?:\.|- )|\d+\. |[a-z]\) )/u.test(l) ||
      /\S.*(?<!(?:^|[ '])(?:au|aux|du|des|le|les|et|ou|à) )(?<!\d)\d+ ?°/u.test(l),
  )
    ? null
    : suite
}

/** Un élément de liste introduit par un tiret : comme « 1° », il compte ou non pour un alinéa selon les textes. */
const TIRET = /^(?:[-–—•*]|o ) ?/
const numerotee = (l: string) => TIRET.test(l) || NUMERO.possible.test(l) || LETTRE.possible.test(l)
/** Un alinéa finit par une ponctuation. Sinon LEGI a coupé une phrase, et compter les lignes ne compte plus les alinéas. */
const ABREGE = /(?<!\p{L})(?:art|al|chap|tit|sect|p|n|[LRDA]|cf|M|MM|etc)\.$/iu
const acheve = (l: string) => {
  // Le guillemet ou la parenthèse de fin ne doit pas cacher une abréviation : « (cf.) ».
  const nue = l.replace(/[\s"»)\]]+$/, '')
  return /[.;:]$/.test(nue) && !ABREGE.test(nue)
}
const sansTitre = (l: string) => l.replace(ROMAIN.sur, '').replace(NUMERO.sur, '').replace(LETTRE.sur, '')

export type Cible = { ok: true; lignes: string[] } | { ok: false; raison: string }

const ETAPE =
  /^(?:(?:à la |au |à l'|à |du |de la |de l'|de )?(?:(\d+°)|([IVX]+)|([a-z])\)?|(premier|deuxième|second|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième|dernier) alinéa) )/

/** Étapes du plus petit au plus grand, ou `null` si un seul mot du chemin n'est pas compris. */
function etapes(renvoi: string): RegExpExecArray[] | null {
  const m = /^(?:en application|\p{L}+) (?:(.* )?(?:de |à |par |d))?l'article /u.exec(renvoi)
  if (!m) return null
  let reste = m[1] ?? ''
  const suite: RegExpExecArray[] = []
  while (reste) {
    const e = ETAPE.exec(reste)
    if (!e) return null
    suite.push(e)
    reste = reste.slice(e[0].length)
  }
  return suite
}

/** `renvoi` : « prévu au 2° du I de l'article L. 1 ». */
export function localiser(renvoi: string, alineas: string[]): Cible {
  const suite = etapes(renvoi)
  if (!suite) return { ok: false, raison: 'chemin non compris' }
  let lignes = alineas
  for (const [tout, numero, romain, lettre, ordinal] of suite.reverse()) {
    let trouve: string[] | null = null
    if (romain) trouve = bloc(lignes, romain, ROMAIN, [])
    else if (numero) trouve = bloc(lignes, numero, NUMERO, [ROMAIN])
    else if (lettre) trouve = bloc(lignes, lettre, LETTRE, [ROMAIN, NUMERO])
    else if (ordinal) {
      const dernier = ordinal === 'dernier'
      const n = dernier ? lignes.length : ordinal === 'second' ? 2 : ORDINAUX.indexOf(ordinal) + 1
      const visee = lignes[n - 1]
      // Selon les textes, un « 1° » compte ou non comme un alinéa : un rang n'est sûr que sans énumération avant lui. Le
      // dernier alinéa ne dépend pas du décompte, sauf s'il est lui-même numéroté.
      const avant = dernier ? [visee ?? ''] : lignes.slice(0, n)
      const autreTitre = avant.some((l) => etranger(l) || (ROMAIN.possible.test(l) && l !== lignes[0]))
      const comptees = dernier ? lignes.slice(-2) : lignes.slice(0, n)
      if (visee && comptees.every(acheve) && !avant.some(numerotee) && !autreTitre) trouve = [visee]
    }
    if (!trouve?.length) return { ok: false, raison: `« ${tout.trim()} » introuvable ou incertain` }
    lignes = trouve
  }
  const contenu = lignes.map(sansTitre).join(' ').trim()
  if (!contenu) return { ok: false, raison: 'subdivision vide' }
  // « (Abrogé) », « Paragraphe abrogé », « (Dispositions abrogées) », « (Sans objet) » : le passage n'a plus de contenu.
  if (
    /^[([ ]*(?:\p{L}+ ){0,3}(?:abrog|supprim|périm|disjoint|annul|sans objet|transféré|(?:dispositions? )?(?:codifi|transfér|périm|devenu))/iu.test(
      contenu,
    ) ||
    (contenu.length < 80 && /abrog|sans objet/i.test(contenu))
  )
    return { ok: false, raison: 'subdivision abrogée' }
  // Un passage qui finit par « : » annonce une suite que le noyau n'a pas rattachée.
  if (/:$/.test(lignes.at(-1) ?? '')) return { ok: false, raison: 'passage incomplet' }
  return { ok: true, lignes }
}
