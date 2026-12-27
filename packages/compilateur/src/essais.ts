/**
 * Essais écrits depuis le seul texte de LEGI, par une autre famille de modèles, sans connaître la proposition. Le texte
 * sert de repère commun : un essai et une règle se rejoignent par les mots qu'ils citent, jamais par des noms.
 */
import { comparerActes, roleNomme } from './acte.ts'
import {
  BORNES,
  type Citation,
  citationsDe,
  essayer,
  type Fait,
  faitsDe,
  GENRES,
  type Genre,
  type Lu,
  lireCitation,
  mesuresDe,
  type Proposition,
  type Regle,
} from './contrat.ts'
import {
  appliquer,
  compare,
  type Donnee,
  type Donnees,
  lireDonnee,
  monde,
  typer,
  type Valeur,
} from './logique.ts'
import { ARTICLES, DE, restreint } from './personne.ts'
import { chevauchement, jourDe, type Segment, situer, type Zone } from './source.ts'

export interface Essai {
  effet: Citation
  situation: { cite: Citation; valeur: Donnee }[]
  /** `null` : réponse illisible. Jamais remplacée par une valeur, qui inventerait une objection ou un accord. */
  attendu: 'applicable' | 'non_applicable' | null
  /** Montant, taux, durée ou date que le texte donne dans ce cas. */
  resultat: string | null
  /** Lecture indépendante du genre de l'effet, de la personne qu'il vise et, pour une valeur, de la limite posée. */
  genre?: Genre | null
  personne?: Citation | null
  borne?: (typeof BORNES)[number] | null
  /** Lecture indépendante de l'acte : ce qui est fait, sur quoi, au profit de qui. */
  acte?: { verbe: Citation | null; objet: Citation | null; beneficiaire: Citation | null } | null
  pourquoi: string
  /**
   * Champs que le lecteur a donnés sous une forme illisible. L'essai peut encore contredire une règle, jamais la confirmer : le jeter
   * effacerait une objection, le garder tel quel inventerait une réponse.
   */
  illisible?: string[]
}

const lireOu = (x: unknown): Citation | null => {
  const lu = x ? essayer(() => lireCitation(x, 'citation')) : null
  return lu?.ok ? lu.valeur : null
}

/**
 * Un seul schéma pour tous les champs d'un essai. Chacun rend sa valeur, ou `ILLISIBLE` : absent, d'un autre type, hors liste. `null` n'est une
 * réponse que là où il est permis. Rien n'est réparé ni deviné.
 */
const ILLISIBLE = Symbol('illisible')
type Lecture<T> = T | typeof ILLISIBLE
type Brut = Record<string, unknown>
const objetDe = (x: unknown): Brut => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Brut) : {})
const citation = (x: unknown): Lecture<Citation> => lireOu(x) ?? ILLISIBLE
const ouNul =
  <T>(lire: (x: unknown) => Lecture<T>) =>
  (x: unknown): Lecture<T | null> =>
    x === null ? null : lire(x)
const parmi =
  <T extends string>(l: readonly T[]) =>
  (x: unknown): Lecture<T> =>
    l.find((y) => y === x) ?? ILLISIBLE
const SCHEMA = {
  effet: citation,
  situation: (x: unknown): Lecture<Essai['situation']> => {
    if (!Array.isArray(x)) return ILLISIBLE
    const l = x.map((d) => {
      const { cite, valeur: v } = objetDe(d)
      const c = citation(cite)
      const lisible = v === null || typeof v === 'boolean' || typeof v === 'string' || Number.isFinite(v)
      return c === ILLISIBLE || !lisible
        ? ILLISIBLE
        : { cite: c, valeur: typeof v === 'number' ? String(v) : (v as Donnee) }
    })
    return l.some((d) => d === ILLISIBLE) ? ILLISIBLE : (l as Essai['situation'])
  },
  attendu: parmi(['applicable', 'non_applicable'] as const),
  genre: parmi(GENRES),
  personne: ouNul(citation),
  // Un résultat et une limite ne concernent que les valeurs : leur absence n'y confirme rien, et ailleurs ils ne servent pas.
  resultat: (x: unknown): Lecture<string | null> =>
    x === undefined || x === null
      ? null
      : typeof x === 'string' || Number.isFinite(x)
        ? String(x)
        : ILLISIBLE,
  borne: (x: unknown): Lecture<(typeof BORNES)[number] | null> =>
    x === undefined || x === null ? null : parmi(BORNES)(x),
  /** Trois réponses explicites : « pas de bénéficiaire » doit être dit, pas déduit d'une citation mal formée. */
  acte: ouNul((x: unknown): Lecture<NonNullable<Essai['acte']>> => {
    const o = objetDe(x)
    const [verbe, objet, beneficiaire] = [o.verbe, o.objet, o.beneficiaire].map(ouNul(citation))
    return verbe === undefined || objet === undefined || beneficiaire === undefined
      ? ILLISIBLE
      : verbe === ILLISIBLE || objet === ILLISIBLE || beneficiaire === ILLISIBLE
        ? ILLISIBLE
        : { verbe, objet, beneficiaire }
  }),
}

export const lireEssais = (x: unknown): Lu<Essai[]> =>
  essayer(() => {
    const l = (x as { essais?: unknown })?.essais
    if (!Array.isArray(l) || l.length > 80) return []
    return l.map((e): Essai => {
      const u = objetDe(e)
      const illisible: string[] = []
      const lire = <K extends keyof typeof SCHEMA>(cle: K) => {
        const v = SCHEMA[cle](u[cle])
        if (v !== ILLISIBLE) return v as Exclude<ReturnType<(typeof SCHEMA)[K]>, typeof ILLISIBLE>
        illisible.push(cle)
        return null
      }
      const genre = lire('genre')
      const acte = lire('acte')
      // Hors d'une valeur, un effet est un acte : ne pas le lire, c'est ne pas avoir lu l'effet.
      if (acte === null && genre !== 'valeur' && !illisible.includes('acte')) illisible.push('acte')
      const lu = {
        effet: lire('effet') ?? { s: '', t: '' },
        situation: lire('situation') ?? [],
        attendu: lire('attendu'),
        resultat: lire('resultat'),
        genre,
        borne: lire('borne'),
        personne: lire('personne'),
        acte,
        pourquoi: typeof u.pourquoi === 'string' ? u.pourquoi.slice(0, 400) : '',
      }
      return illisible.length ? { ...lu, illisible } : lu
    })
  })

export type Verdict =
  /** Les deux lectures donnent la même réponse. */
  | 'accord'
  /** Réponses fermes et contraires : un contre-exemple, dont l'une des deux lectures est la cause. */
  | 'contraire'
  /** L'essai fait dépendre la réponse de mots qu'aucune condition de la règle ne reprend. */
  | 'condition_absente'
  /** La règle demande une donnée dont l'essai ne parle pas, ou les deux ne parlent pas de la même façon des mêmes mots. */
  | 'non_concluant'
  /**
   * L'essai nie ce qui identifie l'acte : son objet, son lieu, son moment. La règle ne vise pas ce cas, et l'essai le dit aussi. Il ne
   * retient pas la règle, mais ne la confirme pas : aucun critère d'admission ne le compte.
   */
  | 'non_vise'
  /** Aucun effet de la proposition ne reprend les mots que l'essai tient pour une règle. */
  | 'regle_absente'
  /** L'essai cite des mots qui ne sont pas dans le texte. */
  | 'invalide'

export interface Resultat {
  essai: number
  sens: Essai['attendu']
  verdict: Verdict
  regles: string[]
  detail: string
  donnees: Donnees
  /** Ce que cet accord établit en plus de la réponse. */
  confirme: ('valeur' | 'genre' | 'personne' | 'borne' | 'acte')[]
  /** Faits dont l'essai fait dépendre sa réponse et que la règle ignore, même quand les deux réponses concordent. */
  ignores: string[]
  /** Un champ illisible ou une citation introuvable : ce résultat n'est jamais une preuve, même pour rejeter une règle voisine. */
  abime?: boolean
  /** Règles que cet essai contredit ou met en doute sans qu'on sache dire laquelle des deux lectures est en cause. */
  doute: string[]
}

/**
 * Deux genres qui disent l'inverse. « Droit » et « obligation » décrivent souvent la même règle, vue de celui qui reçoit ou de
 * celui qui doit ; « statut » et « obligation », la même phrase. Aucun des deux n'est un désaccord.
 */
const opposes = (a: Genre, b: Genre) =>
  a !== b &&
  (a === 'interdiction' ||
    b === 'interdiction' ||
    (a === 'obligation' && b === 'faculte') ||
    (b === 'obligation' && a === 'faculte'))
/** Personne visée, ou à défaut l'acteur. Pour un droit, l'acteur est celui qui doit : ce n'est pas la personne visée. */
export const quiAgit = (r: Regle): Citation | null =>
  r.destinataire ?? (r.genre === 'droit' ? null : (r.acte?.acteur ?? null))
const CORRELATIFS: Genre[] = ['droit', 'obligation']

const nu = (m: string) => m.replace(/[sx]$/, '')
/** Mots pleins d'un passage, sans article ni pluriel ; « ou » et « et » gardés à part. */
const pleins = (t: string) =>
  t
    .toLowerCase()
    .split(/[^\p{L}-]+/u)
    .filter((m) => m && !ARTICLES.has(m) && !DE.has(m))
    .map(nu)
/** Noms des personnes citées : « l'employeur ou son représentant » en nomme deux, « le représentant de l'employeur » un seul. */
const tetes = (t: string) =>
  new Set(t.split(/(?<![\p{L}])(?:ou|et|ni)(?![\p{L}])|,/iu).flatMap((x) => pleins(x).slice(0, 1)))
/**
 * Des mots en commun ne font pas la même personne. `autre` : aucun nom commun. `meme` : les mêmes noms, et chaque complément que
 * l'une des deux lectures ajoute (« licencié ») est repris ailleurs par l'autre. Sinon rien n'est établi.
 */
function comparerPersonnes(a: string, ailleursA: string[], b: string, ailleursB: string[]) {
  const [x, y] = [tetes(a), tetes(b)]
  if (![...x].some((m) => y.has(m))) return 'autre'
  const couvre = (mots: string[], par: string[]) => {
    const l = new Set(par.flatMap(pleins))
    return mots.every((m) => l.has(m))
  }
  return x.size === y.size &&
    [...x].every((m) => y.has(m)) &&
    couvre(pleins(a), [b, ...ailleursB]) &&
    couvre(pleins(b), [a, ...ailleursA])
    ? 'meme'
    : 'incertaine'
}

/** Mots sans contenu propre. « Avant », « sans », « ou », « présent » n'en sont pas : les perdre change la règle. */
const OUTILS = new Set(
  'en cas si lorsque lorsqu quand est sont a ont été être par pour à dans sur que qu qui il elle ils elles ne n se s y'
    .split(' ')
    .map(nu),
)
type Place = Zone & { s: string }
const MOT = /[\p{L}\d]+(?:-[\p{L}\d]+)*/gu
/**
 * Mots pleins d'un passage que d'autres passages ne couvrent pas, comparés à leur place dans le texte. « Faute grave du tuteur »
 * n'est pas « faute grave », même si le tuteur est nommé plus haut.
 */
const MODAUX = new Set('doit doivent devra devront peut peuvent pourra pourront'.split(' '))
const decouverts = (z: Place, texte: string, par: Place[], modaux = false) =>
  [...texte.slice(z.debut, z.fin).matchAll(MOT)].filter((m) => {
    const mot = m[0].toLowerCase()
    const debut = z.debut + m.index
    return (
      !ARTICLES.has(mot) &&
      !DE.has(mot) &&
      !OUTILS.has(nu(mot)) &&
      // Dans un effet, « doit » est porté par le genre ; dans une condition, « doit statuer » n'est pas « statuer ».
      (modaux || !MODAUX.has(mot)) &&
      // Le mot entier : « président » ne couvre pas « vice-président ».
      !par.some((x) => x.s === z.s && x.debut <= debut && x.fin >= debut + mot.length)
    )
  })

const NEGATION = /(?<![\p{L}])(?:ne|n'|non|pas|sans|aucune?|ni|absence|défaut)(?![\p{L}])/iu
const NIE = /(?<![\p{L}])(?:non|pas|sans|aucune?|ni|absence|défaut)(?![\p{L}])/giu
/** Une négation que l'un des deux passages contient et l'autre non : « défaut » et « sans défaut » se contredisent. */
const nieAutrement = (a: Place, b: Place, texte: string) => {
  const seul = (x: Place, y: Place) =>
    [...texte.slice(x.debut, x.fin).matchAll(NIE)].some(
      (m) => x.debut + m.index < y.debut || x.debut + m.index >= y.fin,
    )
  return seul(a, b) || seul(b, a)
}
const compatible = (f: Fait, v: Donnee) =>
  v === null ||
  (typeof v === 'boolean'
    ? f.nature === 'oui_non'
    : f.nature === 'date'
      ? jourDe(v) !== null
      : f.nature !== 'oui_non' && lireDonnee(f, v) !== null)

/**
 * Champs dont une citation ne se retrouve pas dans le texte : segment inconnu, mots absents, rang impossible, mot coupé, passage répété sans rang.
 * Bien formée ou non, une citation sans place ne dit rien : elle suit la règle des champs illisibles.
 */
export function introuvables(e: Essai, segments: Segment[]): string[] {
  const perdue = (c: Citation | null | undefined) => !!c && typeof situer(c, segments) === 'string'
  return [
    ...(perdue(e.effet) ? ['effet'] : []),
    ...(e.situation.some((d) => perdue(d.cite)) ? ['situation'] : []),
    ...(perdue(e.personne) ? ['personne'] : []),
    ...(e.acte && [e.acte.verbe, e.acte.objet, e.acte.beneficiaire].some(perdue) ? ['acte'] : []),
  ]
}

export function confronter(p: Proposition, recus: Essai[], segments: Segment[]): Resultat[] {
  // Un seul point d'entrée : forme et références sont contrôlées ici, avant toute comparaison.
  const essais = recus.map((e): Essai => {
    const abime = [
      ...new Set([
        ...(e.illisible ?? []),
        ...(e.attendu === null ? ['attendu'] : []),
        ...introuvables(e, segments),
      ]),
    ]
    return abime.length ? { ...e, illisible: abime } : e
  })
  const place = (c: Citation) => {
    const z = situer(c, segments)
    if (typeof z !== 'string') return { ...z, s: c.s }
    // Un mot répété sans rang ne désigne aucun passage : choisir le premier créerait de faux désaccords.
    return null
  }
  const texteDe = (s: string) => segments.find((x) => x.id === s)?.texte ?? ''
  const opposees = (a: Citation, b: Citation) => {
    const [x, y] = [place(a), place(b)]
    return !!x && !!y && x.s === y.s && nieAutrement(x, y, texteDe(x.s))
  }
  const score = (a: Citation, b: Citation) => {
    const [x, y] = [place(a), place(b)]
    if (!x || !y || x.s !== y.s) return 0
    return chevauchement(x, y) / Math.min(x.fin - x.debut, y.fin - y.debut)
  }
  const largeur = (a: Citation, b: Citation) => {
    const [x, y] = [place(a), place(b)]
    return x && y ? chevauchement(x, y) / Math.max(x.fin - x.debut, y.fin - y.debut) : 0
  }
  /**
   * Un essai abîmé ne confirme jamais, et cela se décide ici, essai par essai : deux essais abîmés ne se complètent pas. Il ne contredit que par ce
   * qu'il dit lisiblement. Sans réponse, sans effet ou sans situation lisibles, il ne dit rien : il met en doute.
   */
  const degrader = (e: Essai, r: Resultat): Resultat => {
    const abime = e.illisible ?? []
    if (!abime.length) return r
    const muet = ['effet', 'situation', 'attendu'].some((c) => abime.includes(c))
    if (!muet && (r.verdict === 'contraire' || r.verdict === 'condition_absente'))
      return { ...r, abime: true }
    const vises = r.regles.length ? r.regles : r.doute
    return {
      ...r,
      abime: true,
      verdict: r.verdict === 'invalide' ? 'invalide' : 'non_concluant',
      confirme: [],
      detail: `illisible ou introuvable : ${abime.join(', ')}`,
      // Même réponse que la règle, mais un détail abîmé : rien à confirmer, rien à opposer. Sinon, l'essai cache peut-être une objection. Sans effet
      // reconnaissable, il pouvait viser n'importe quelle règle.
      doute:
        !muet && r.verdict === 'accord'
          ? r.doute
          : vises.length
            ? vises
            : e.attendu === 'applicable'
              ? []
              : p.regles.map((x) => x.cle),
    }
  }
  return essais.flatMap((e, i) => [confronterUn(e, i)].flat().map((r) => degrader(e, r)))

  function confronterUn(e: Essai, i: number): Resultat | Resultat[] {
    const confirme: Resultat['confirme'] = []
    let ignores: string[] = []
    let doute: string[] = []
    const rendre = (verdict: Verdict, regles: string[], detail: string, donnees: Donnees = {}): Resultat => ({
      confirme: verdict === 'accord' ? confirme : [],
      ignores,
      doute,
      essai: i,
      sens: e.attendu,
      verdict,
      regles,
      detail,
      donnees,
    })
    if (!place(e.effet))
      return rendre('invalide', [], `« ${e.effet.t} » n'est pas dans ${e.effet.s}, ou y est répété`)
    const faux = e.situation.find((d) => !place(d.cite))
    // L'effet se rattache, un fait est mal cité : l'essai ne tranche rien, mais il parle bien de cette règle.
    if (faux) doute = p.regles.filter((r) => score(r.effet, e.effet) >= 0.3).map((r) => r.cle)
    if (faux)
      return rendre('invalide', [], `« ${faux.cite.t} » n'est pas dans ${faux.cite.s}, ou y est répété`)
    const proches = p.regles
      .map((r) => ({ r, n: score(r.effet, e.effet), l: largeur(r.effet, e.effet) }))
      .filter((x) => x.n >= 0.3)
    const mieux = Math.max(...proches.map((x) => x.l))
    // Plusieurs règles peuvent poser le même effet : l'essai demande si l'une d'elles s'applique.
    const regles = proches.filter((x) => x.l >= mieux - 0.05).map((x) => x.r)
    if (!regles.length) {
      // L'essai vise un effet que rien ne reprend, mais avec les mots d'une règle : il parle peut-être d'elle.
      const vise = place(e.effet)
      doute = p.regles
        .filter((r) =>
          citationsDe(r, p.faits).some((c) => {
            const z = place(c)
            if (z === null || vise === null || z.s !== vise.s) return false
            // Deux noms pour une même grandeur : un essai chiffré dans le segment d'un calcul le concerne peut-être.
            return chevauchement(z, vise) > 0 || (r.calcul !== null && e.resultat !== null)
          }),
        )
        .map((r) => r.cle)
      return rendre('regle_absente', [], `« ${e.effet.t} » (${e.effet.s}) n'est l'effet d'aucune règle`)
    }
    const cles = regles.map((r) => r.cle)
    // Ces trois lectures ne dépendent d'aucune situation : elles se comparent d'abord.
    const genre = e.genre
    if (genre) {
      const autre = regles.find((r) => opposes(r.genre, genre))
      if (autre)
        return rendre('contraire', cles, `effet lu comme « ${genre} », décrit comme « ${autre.genre} »`)
      // « Statut » et « obligation » ne se contredisent pas, mais l'un n'établit pas l'autre.
      if (regles.every((r) => r.genre === genre)) confirme.push('genre')
    }
    // Un droit et l'obligation qui lui répond ne visent pas la même personne : rien à comparer, donc rien d'établi.
    const memeFace = regles.every(
      (r) => !genre || r.genre === genre || !(CORRELATIFS.includes(genre) && CORRELATIFS.includes(r.genre)),
    )
    const personne = memeFace && e.personne && place(e.personne) ? e.personne : null
    if (personne) {
      // « Les statuts déterminent le siège » : celui qui agit est nommé, sans être une personne tenue. L'essayeur le lit au même endroit.
      const vises = regles.flatMap((r) => {
        const c = quiAgit(r)
        return c ? [{ r, c }] : []
      })
      const lues = e.situation.map((d) => d.cite.t)
      const comparer = ({ r, c }: (typeof vises)[number]) =>
        comparerPersonnes(
          c.t,
          p.faits.filter((f) => faitsDe(r).includes(f.id)).map((f) => f.cite.t),
          personne.t,
          lues,
        )
      const ailleurs = vises.find((v) => v.c.s === personne.s && place(v.c) && comparer(v) === 'autre')?.c
      if (ailleurs)
        return rendre('contraire', cles, `personne lue : « ${personne.t} », décrite : « ${ailleurs.t} »`)
      const muette = regles.find(
        (r) => !quiAgit(r) && ['obligation', 'interdiction', 'faculte', 'droit'].includes(r.genre),
      )
      if (muette) return rendre('contraire', cles, `personne lue : « ${personne.t} », aucune décrite`)
      if (vises.length === regles.length && vises.every((v) => comparer(v) === 'meme'))
        confirme.push('personne')
    }
    if (e.acte && regles.every((r) => r.acte)) {
      const lu = e.acte
      const lues = regles.map((r) => ({
        r,
        ...comparerActes(r.acte as NonNullable<Regle['acte']>, lu, segments),
      }))
      const autre = lues.find((x) => x.accord === 'autre')
      if (autre?.role)
        return rendre(
          'contraire',
          cles,
          `${autre.role} lu : « ${lu[autre.role]?.t} », décrit : « ${autre.r.acte?.[autre.role]?.t} »`,
        )
      if (lu.verbe && lues.every((x) => x.accord === 'meme')) confirme.push('acte')
    }
    if (e.borne) {
      const autre = regles.find((r) => r.calcul && (r.borne ?? 'exacte') !== e.borne)
      if (autre)
        return rendre(
          'contraire',
          cles,
          `limite lue comme « ${e.borne} », décrite comme « ${autre.borne ?? 'exacte'} »`,
        )
      if (regles.some((r) => r.calcul)) confirme.push('borne')
    }
    const utiles = p.faits.filter((f) => regles.some((r) => faitsDe(r).includes(f.id)))
    const donnees: Donnees = {}
    const orphelins: { cite: Citation; valeur: Donnee }[] = []
    const discordants: string[] = []
    for (const d of e.situation) {
      const l = utiles
        .map((f) => ({ f, n: score(f.cite, d.cite), l: largeur(f.cite, d.cite) }))
        .filter((x) => x.n >= 0.5 && (!(x.f.id in donnees) || typeof donnees[x.f.id] === 'boolean'))
        .sort((a, b) => Number(compatible(b.f, d.valeur)) - Number(compatible(a.f, d.valeur)) || b.l - a.l)
      const f = l[0]?.f
      if (!f) orphelins.push(d)
      // Un événement daté a eu lieu : daté par l'essai, il est vrai pour une règle qui demande seulement s'il a eu lieu.
      else if (
        f.nature === 'oui_non' &&
        typeof d.valeur === 'string' &&
        jourDe(d.valeur) !== null &&
        !NEGATION.test(f.cite.t)
      )
        donnees[f.id] ??= true
      else if (
        typeof d.valeur === 'boolean' &&
        (opposees(f.cite, d.cite) || NEGATION.test(f.cite.t) !== NEGATION.test(d.cite.t))
      )
        discordants.push(d.cite.t)
      // Deux passages de l'essai pour un seul fait : ses mots ne sont exacts que si les deux le sont.
      else if (typeof d.valeur === 'boolean' && typeof donnees[f.id] === 'boolean')
        donnees[f.id] = donnees[f.id] === true && d.valeur
      else if (!compatible(f, d.valeur)) discordants.push(d.cite.t)
      else donnees[f.id] = d.valeur
    }
    // Nier la personne visée, ou un mot de l'effet que l'essai cite lui-même, ne dit rien d'une condition oubliée. Mais un mot
    // que seule la règle met dans son effet (« au salarié ayant accompli le stage ») est une condition qu'elle ne pose pas.
    const portes = regles.flatMap((r) => [
      ...(r.si || r.sauf.length ? [e.effet] : []),
      // L'essayeur ne nie la personne que si le texte la restreint : « le salarié licencié » cache alors une condition.
      ...(r.destinataire && !restreint(r.destinataire.t) ? [r.destinataire] : []),
    ])
    const candidats = orphelins.filter((o) => !portes.some((c) => score(c, o.cite) >= 0.5))
    const dits = regles.flatMap((r) => citationsDe(r, p.faits)).flatMap((c) => place(c) ?? [])
    // Un fait de l'essai se compare aux seules conditions : un effet cité trop large ne reprend pas ce que la condition a perdu.
    const conditions = regles
      .flatMap((r) => [
        ...faitsDe(r).flatMap((id) => p.faits.find((f) => f.id === id)?.cite ?? []),
        ...r.sauf.map((x) => x.cite),
        ...mesuresDe(r),
        ...(r.destinataire ? [r.destinataire] : []),
      ])
      .flatMap((c) => place(c) ?? [])
    const perdu =
      (par: Place[], modaux = false) =>
      (c: Citation) => {
        const z = place(c)
        return z !== null && decouverts(z, texteDe(c.s), par, modaux).length > 0
      }
    const compris = e.situation.filter((d) => !orphelins.includes(d)).map((d) => d.cite)
    ignores = [
      ...new Set(
        [
          ...candidats.map((o) => o.cite),
          ...compris.filter(perdu(conditions, true)),
          ...[e.effet, ...(personne ? [personne] : []), ...orphelins.map((d) => d.cite)].filter(perdu(dits)),
        ].map((c) => c.t),
      ),
    ]
    const m = monde(p.faits, donnees)
    const rendus = regles.map((r) => ({ r, ...appliquer(r, m) }))
    const issue = rendus.some((x) => x.issue === 'applicable')
      ? 'applicable'
      : rendus.every((x) => x.issue === 'non_applicable')
        ? 'non_applicable'
        : null
    if (discordants.length) doute = cles
    if (discordants.length)
      return rendre('non_concluant', cles, `lus autrement : ${discordants.join(' ; ')}`, donnees)
    if (issue === e.attendu) {
      if (e.attendu === 'non_applicable') return rendre('accord', cles, '', donnees)
      // Plusieurs règles peuvent répondre au même effet. Chacune répond pour elle : un essai qui dit « 33 » ne confirme pas la voisine
      // qui calcule 4, et n'établit rien pour celle qui ne s'applique pas dans ce cas.
      const juger = (x: (typeof rendus)[number]): 'accord' | 'contraire' | 'illisible' => {
        if (!x.r.calcul || e.resultat === null) return 'accord'
        const type = typer(x.r.calcul, new Map(p.faits.map((f) => [f.id, f])))
        const v = lireResultat(e.resultat, type, mesuresDe(x.r)[0]?.t)
        // Un résultat illisible peut contredire la règle : elle attend, elle n'est pas confirmée par défaut.
        if (!v || !x.valeur) return 'illisible'
        return compare(v, x.valeur) === 0 ? 'accord' : 'contraire'
      }
      const parVerdict = { accord: [] as string[], contraire: [] as string[], illisible: [] as string[] }
      for (const x of rendus.filter((y) => y.issue === 'applicable')) parVerdict[juger(x)].push(x.r.cle)
      const chiffrees =
        e.resultat !== null && regles.some((r) => r.calcul && parVerdict.accord.includes(r.cle))
      if (chiffrees) confirme.push('valeur')
      doute = parVerdict.illisible
      const sortie: Resultat[] = []
      if (parVerdict.accord.length) sortie.push(rendre('accord', parVerdict.accord, '', donnees))
      if (parVerdict.contraire.length)
        sortie.push(rendre('contraire', parVerdict.contraire, `valeur attendue ${e.resultat}`, donnees))
      if (parVerdict.illisible.length)
        sortie.push(
          rendre('non_concluant', parVerdict.illisible, `résultat « ${e.resultat} » non comparable`, donnees),
        )
      return sortie
    }
    // Une donnée manque, et l'essai en donne une autre que la règle ne connaît pas : c'est peut-être la même, nommée ailleurs.
    // Si ce rapprochement redonne la réponse de l'essai, il n'y a pas de contradiction. Sinon, la règle attend.
    const conciliable = () => {
      // Chaque donnée va au seul fait dont elle partage le mieux les mots : jamais d'échange entre « dû » et « versé ».
      const d: Donnees = { ...donnees }
      for (const o of orphelins) {
        const mots = new Set(pleins(o.cite.t))
        const l = utiles
          .filter(
            (f) =>
              compatible(f, o.valeur) &&
              (typeof o.valeur !== 'boolean' || NEGATION.test(f.cite.t) === NEGATION.test(o.cite.t)),
          )
          .map((f) => {
            const siens = new Set(pleins(f.cite.t))
            const communs = [...mots].filter((m) => siens.has(m)).length
            return { f, n: communs / (mots.size + siens.size - communs || 1) }
          })
          .sort((a, b) => b.n - a.n)
        const [un, deux] = l
        if (!un || un.n === 0 || (deux && deux.n === un.n)) return false
        if (un.f.id in d && d[un.f.id] !== o.valeur) return false
        d[un.f.id] = o.valeur
      }
      {
        const m = monde(p.faits, d)
        const l = regles.map((r) => ({ r, ...appliquer(r, m) }))
        if (e.attendu === 'non_applicable') return l.every((y) => y.issue === 'non_applicable')
        const y = l.find((z) => z.issue === 'applicable')
        if (!y) return false
        if (!y.r.calcul || e.resultat === null) return true
        const type = typer(y.r.calcul, new Map(p.faits.map((f) => [f.id, f])))
        const v = lireResultat(e.resultat, type, mesuresDe(y.r)[0]?.t)
        return v !== null && y.valeur !== null && compare(v, y.valeur) === 0
      }
    }
    if (issue === null && orphelins.length && !conciliable()) doute = cles
    if (issue === null)
      return rendre('non_concluant', cles, 'une donnée que la règle demande manque à l’essai', donnees)
    if (
      e.attendu === 'non_applicable' &&
      orphelins.length &&
      orphelins.every((o) => o.valeur === false && regles.every((r) => roleNomme(r, o.cite, segments)))
    )
      return rendre('non_vise', cles, orphelins.map((o) => o.cite.t).join(' ; '), donnees)
    // L'essai repose sur un fait que la règle ne connaît pas : c'est lui qui explique l'écart.
    if (e.attendu === 'non_applicable' && orphelins.length) {
      // Un fait que porte aussi, avec la même valeur, un essai où l'effet s'applique n'est pas ce qui l'écarte.
      const freres = essais.filter(
        (x) => !x.illisible && x.attendu === 'applicable' && score(x.effet, e.effet) >= 0.5,
      )
      const porte = (x: Essai, o: (typeof orphelins)[number]) =>
        x.situation.some((d) => d.valeur === o.valeur && score(d.cite, o.cite) >= 0.8)
      const nePorteQueLaPersonne = orphelins.every(
        (o) =>
          o.valeur === false &&
          regles.some(
            (r) => r.destinataire && !restreint(r.destinataire.t) && score(r.destinataire, o.cite) >= 0.5,
          ),
      )
      if (!nePorteQueLaPersonne) doute = cles
      // Tous ensemble, pas un par un : « ni âgé ni invalide » écarte l'effet même si chacun des deux, seul, ne l'écarte pas.
      if (!candidats.length || freres.some((x) => candidats.every((o) => porte(x, o))))
        return rendre('non_concluant', cles, 'l’essai ne change que la personne visée ou l’effet', donnees)
      const seuls = candidats.filter((o) => !freres.some((x) => porte(x, o)))
      const vus = seuls.length ? seuls : candidats
      return rendre('condition_absente', cles, vus.map((o) => o.cite.t).join(' ; '), donnees)
    }
    return rendre('contraire', cles, `attendu ${e.attendu}, obtenu ${issue}`, donnees)
  }
}

/** Sans unité, le nombre est dans celle du texte : « 2 » pour « deux ans » vaut vingt-quatre mois. */
function lireResultat(t: string, type: Valeur['unite'], modele = ''): Valeur | null {
  const f = (nature: Fait['nature'], unite?: string): Fait => ({
    id: 'r',
    cite: { s: '', t: '' },
    nature,
    unite,
  })
  const UNITE = /(ans?|années?|mois|jours?|semaines?|heures?)\s*$/i
  const u = (UNITE.exec(t) ?? UNITE.exec(modele))?.[1]
  const nu = t
    .replace(/^\s*\+\s*/, '')
    .replace(/\s*(?:€|euros?|eur|%|ans?|années?|mois|jours?|semaines?|heures?)\s*$/i, '')
  const v =
    type === 'centime'
      ? lireDonnee(f('montant'), nu)
      : type === 'part'
        ? lireDonnee(f('taux'), nu)
        : type === 'date'
          ? lireDonnee(f('date'), t)
          : lireDonnee(
              f(
                'nombre',
                u ??
                  ({ jour: 'jour', mois: 'mois', heure: 'heure' } as Record<string, string>)[type] ??
                  'unité',
              ),
              nu,
            )
  return v && typeof v === 'object' && v.unite === type ? v : null
}

export const essaisDeRegle = (r: Regle, l: Resultat[]) => l.filter((x) => x.regles.includes(r.cle))
