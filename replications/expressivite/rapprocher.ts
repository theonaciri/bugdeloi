#!/usr/bin/env bun
/**
 * Contrôle un inventaire, puis réunit deux inventaires de familles distinctes en un manifeste. Aucun effet n'est retiré : ce que l'autre lecture ne
 * confirme pas reste au dénominateur, marqué divergent, et ne pourra jamais être compté complet. Règles dans PROTOCOLE.md, seuils dans politique.json.
 *
 *   bun replications/expressivite/rapprocher.ts controler <inventaire.json>
 *   bun replications/expressivite/rapprocher.ts sceller <inventaire.json>        inscrit l'empreinte dans engagements.json
 *   bun replications/expressivite/rapprocher.ts <a.json> <b.json> [--verifier]   écrit manifeste.json, ou vérifie qu'il se refait à l'identique
 */
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { articlesNommes, citationsLitterales } from '../../packages/core/src/renvois.ts'
import type { Passage } from '../../packages/noyau/norme/format.ts'
import {
  type Citation,
  charger,
  communs,
  comparer,
  doubles,
  ecrire,
  empreinte,
  empreintesOutillage,
  enregistrer,
  ICI,
  type Lot,
  lettres,
  lireJson,
  rejeterSi,
  type Schema,
  situer,
  type Volet,
  valider,
} from './commun.ts'

export type Categorie = 'calcul' | 'condition_exception' | 'temporalite' | 'portee_renvoi' | 'modalite_acte'
export type Capacite = 'parts' | 'bareme' | 'decote' | 'plafonnement' | 'arrondi'
/** Ce que les cas d'un segment structurant doivent montrer : ARCHITECTURE-IR, §2. Contrôlé par `demontrer.ts`. */
export type Exigence = 'ordre' | 'terme' | 'champ' | 'prealable_seul' | 'actes_distincts'
export interface Politique {
  version: 1
  seuils: { ensemble: number; categorie: number; fiscal: number }
  categories: Categorie[]
  capacites: Capacite[]
  structurants: { article: string; segments: { id: string; exige: Exigence }[] }[]
  rapprochement: { paire_forte: number; paire: number; contenu: number; presence: number }
}
export interface Auteur {
  famille: string
  modele: string
  declaration: string
}
export interface EffetLu {
  id: string
  categorie: Categorie
  capacites: Capacite[]
  enonce: string
  citations: Citation[]
}
export interface FaitLu {
  id: string
  genre: 'evenement' | 'quantite' | 'etat' | 'appreciation'
  unite: 'euro' | 'part' | 'nombre' | null
  valeurs: { id: string; citations: Citation[] }[]
  sens: string
  citations: Citation[]
}
export interface Inventaire {
  version: 1
  lot_sha256: string
  auteur: Auteur
  articles: {
    legiarti: string
    effets: EffetLu[]
    faits: FaitLu[]
    sans_norme: { segment: string; motif: string }[]
  }[]
}
export interface EffetManifeste {
  id: string
  legiarti: string
  groupe: string
  volet: Volet
  /** Deux si les lectures diffèrent : l'effet compte alors dans les deux catégories. */
  categories: Categorie[]
  /** Capacités que les deux lectures reconnaissent. */
  capacites: Capacite[]
  accord: 'paire' | 'decoupage' | 'aucun'
  divergence: { cause: 'absent' | 'granularite'; sans: string } | null
  lectures: { famille: string; id: string; enonce: string }[]
  renvois: string[]
  /** Découpage : mots de la lecture large qu'aucun effet fin ne reprend. Rien ne dit auquel ils reviennent : chacun les porte, dans `citations`. */
  residu: Passage[]
  citations: Passage[]
}
export interface FaitManifeste {
  id: string
  groupe: string
  genre: FaitLu['genre']
  unite: FaitLu['unite']
  valeurs: { id: string; citations: Passage[] }[]
  /** Autres faits du même groupe qui citent en partie les mêmes mots : un cas les renseigne ensemble. */
  proches: string[]
  /** `commune` : la valeur du manifeste qui correspond à celle de cette lecture. */
  lectures: {
    famille: string
    id: string
    sens: string
    valeurs: { id: string; commune: string; citations: Passage[] }[]
  }[]
  citations: Passage[]
}
export interface Manifeste {
  version: 1
  lot_sha256: string
  outillage: Record<string, string>
  inventaires: { famille: string; modele: string; declaration: string; sha256: string; effets: number }[]
  comptes: Record<string, number>
  effets: EffetManifeste[]
  faits: FaitManifeste[]
  sans_norme: { legiarti: string; segment: string; lectures: { famille: string; motif: string }[] }[]
  /** Mots d'un segment qu'aucune des deux lectures ne cite. Publié, sans effet sur le compte. */
  non_cites: { legiarti: string; segment: string; texte: string }[]
}
export interface Engagement {
  famille: string
  modele: string
  sha256: string
  octets: number
  effets: number
}
export interface Engagements {
  version: 1
  inventaires: Engagement[]
  manifeste: string | null
  encodages: Engagement[]
}

/** Groupe d'un article : lui-même, ou le volet fiscal entier, dont les règles se citent les unes les autres. */
export const groupe = (a: { volet: Volet; legiarti: string }) =>
  a.volet === 'fiscal' ? 'fiscal' : a.legiarti

/** Segments d'un cas structurant : l'épreuve porte sur la norme qu'ils posent. */
export const obligatoires = (politique: Pick<Politique, 'structurants'>, a: { code: string; num: string }) =>
  politique.structurants.find((s) => s.article === `${a.code}-${a.num}`)?.segments ?? []

/** Défauts d'un inventaire. Une liste vide ne dit rien de sa justesse. */
export function controler(
  inv: unknown,
  lot: Lot,
  lotSha: string,
  schema: Schema,
  politique: Pick<Politique, 'structurants'>,
): string[] {
  const forme = valider(inv, schema)
  if (forme.length) return forme
  const { articles, lot_sha256 } = inv as Inventaire
  const defauts: string[] = []
  if (lot_sha256 !== lotSha) defauts.push('inventaire fait sur un autre lot')
  for (const d of doubles(articles.map((a) => a.legiarti))) defauts.push(`${d} : article en double`)
  for (const d of doubles(articles.flatMap((a) => a.effets.map((e) => e.id))))
    defauts.push(`effet « ${d} » : identifiant en double`)
  const parGroupe: string[] = []
  for (const a of articles) {
    const s = lot.articles.find((x) => x.legiarti === a.legiarti)
    if (!s) {
      defauts.push(`${a.legiarti} : hors du lot`)
      continue
    }
    const permis = new Set(lot.articles.filter((x) => groupe(x) === groupe(s)).map((x) => x.legiarti))
    const citer = (l: Citation[], ou: string) => {
      for (const c of l) {
        const p = situer(lot, c)
        if (typeof p === 'string') defauts.push(`${ou} : ${p}`)
        else if (!permis.has(c.legiarti)) defauts.push(`${ou} : ${c.legiarti} est d'un autre groupe`)
      }
    }
    for (const e of a.effets) {
      citer(e.citations, e.id)
      if (!e.citations.some((c) => c.legiarti === a.legiarti))
        defauts.push(`${e.id} : ne cite pas son article`)
      if (s.volet !== 'fiscal' && e.capacites.length)
        defauts.push(`${e.id} : une capacité de calcul ne se déclare que dans le volet fiscal`)
      if (doubles(e.capacites).length) defauts.push(`${e.id} : capacité en double`)
    }
    for (const f of a.faits) {
      const ou = `${s.num}, fait « ${f.id} »`
      parGroupe.push(`${groupe(s)}/${f.id}`)
      citer([...f.citations, ...f.valeurs.flatMap((v) => v.citations)], ou)
      if ((f.genre === 'quantite') !== (f.unite !== null))
        defauts.push(`${ou} : une quantité, et elle seule, a une unité`)
      if (f.genre === 'etat' ? f.valeurs.length < 2 : f.valeurs.length > 0)
        defauts.push(`${ou} : un état a deux valeurs au moins, un autre fait n'en a aucune`)
      for (const d of doubles(f.valeurs.map((v) => v.id))) defauts.push(`${ou} : valeur « ${d} » en double`)
    }
    for (const d of doubles(a.sans_norme.map((x) => x.segment)))
      defauts.push(`${s.num}/${d} : justifié deux fois`)
    for (const { segment } of a.sans_norme) {
      if (!s.segments.some((g) => g.id === segment)) defauts.push(`${s.num}/${segment} : segment inconnu`)
      if (obligatoires(politique, s).some((g) => g.id === segment))
        defauts.push(
          `${s.num}/${segment} : cas structurant, il pose une norme et ne peut être dit sans norme`,
        )
    }
  }
  for (const d of doubles(parGroupe)) defauts.push(`fait « ${d} » : identifiant en double`)
  // Chaque segment du lot est cité par un effet ou justifié, jamais les deux.
  const cites = new Set(
    articles.flatMap((a) => a.effets.flatMap((e) => e.citations.map((c) => `${c.legiarti}/${c.segment}`))),
  )
  for (const s of lot.articles) {
    const a = articles.find((x) => x.legiarti === s.legiarti)
    if (!a) defauts.push(`${s.legiarti} : article omis`)
    for (const g of s.segments) {
      const [cite, vide] = [
        cites.has(`${s.legiarti}/${g.id}`),
        !!a?.sans_norme.some((x) => x.segment === g.id),
      ]
      if (a && !cite && !vide) defauts.push(`${s.legiarti}/${g.id} : segment omis`)
      if (cite && vide) defauts.push(`${s.legiarti}/${g.id} : cité par un effet et dit sans norme`)
    }
  }
  return defauts
}

/** Réunit des passages, dans l'ordre du texte : ceux que ne sépare aucune lettre ni aucun chiffre n'en font qu'un, et un renvoi coupé en deux redevient lisible. */
function unir(lot: Lot, l: Passage[]): Passage[] {
  const rang = (p: Passage) => {
    const i = lot.articles.findIndex((a) => a.legiarti === p.legiarti)
    return i * 1000 + (lot.articles[i]?.segments.findIndex((s) => s.id === p.segment) ?? 0)
  }
  const tries = [...l].sort((a, b) => rang(a) - rang(b) || a.debut - b.debut || a.fin - b.fin)
  const unis: Passage[] = []
  for (const p of tries) {
    const d = unis.at(-1)
    const t = texteDe(lot, p)
    if (!d || rang(d) !== rang(p) || /[\p{L}\p{N}]/u.test(t.slice(d.fin, p.debut))) unis.push({ ...p })
    else if (p.fin > d.fin) Object.assign(d, { fin: p.fin, texte: t.slice(d.debut, p.fin) })
  }
  return unis
}

const texteDe = (lot: Lot, p: { legiarti: string; segment: string }): string =>
  lot.articles.find((a) => a.legiarti === p.legiarti)?.segments.find((s) => s.id === p.segment)?.texte ?? ''
/** Suites de mots de `l` dont aucune lettre n'est dans `mots`. */
function reste(lot: Lot, l: Passage[], mots: Set<string>): Passage[] {
  const out: Passage[] = []
  for (const p of unir(lot, l)) {
    let [debut, fin] = [-1, -1]
    const clore = () => {
      if (debut >= 0) out.push({ ...p, debut, fin, texte: texteDe(lot, p).slice(debut, fin) })
      debut = -1
    }
    for (let i = p.debut; i < p.fin; i++) {
      if (mots.has(`${p.legiarti}/${p.segment}/${i}`)) clore()
      else if (/[\p{L}\p{N}]/u.test(p.texte[i - p.debut] ?? '')) {
        if (debut < 0) debut = i
        fin = i + 1
      }
    }
    clore()
  }
  return out
}

type Place<T> = T & { famille: string; passages: Passage[]; mots: Set<string> }
/** Paires les plus ressemblantes d'abord. Une égalité se départage par les identifiants : le résultat ne dépend pas de l'ordre des fichiers. */
function apparier<T extends { id: string; mots: Set<string> }>(
  a: T[],
  b: T[],
  minimum: number,
  permis: (x: T, y: T) => boolean = () => true,
): [T, T][] {
  const notes = a.flatMap((x) =>
    b
      .filter((y) => permis(x, y))
      .map((y) => {
        const n = communs(x.mots, y.mots)
        return { x, y, note: (100 * n) / (x.mots.size + y.mots.size - n || 1) }
      }),
  )
  notes.sort((p, r) => r.note - p.note || comparer(p.x.id, r.x.id) || comparer(p.y.id, r.y.id))
  const pris = new Set<T>()
  const paires: [T, T][] = []
  for (const { x, y, note } of notes)
    if (note >= minimum && !pris.has(x) && !pris.has(y)) {
      pris.add(x).add(y)
      paires.push([x, y])
    }
  return paires
}

/**
 * Valeurs de deux états, chacune face à sa correspondante, ou `null` si la correspondance n'est pas sûre. Un même identifiant doit citer les mêmes mots :
 * deux lectures qui les croisent disent le contraire l'une de l'autre sous le même nom. Les autres valeurs se répondent par leurs mots, sans choix possible.
 */
function correspondre<T extends { id: string; mots: Set<string> }>(a: T[], b: T[], minimum: number) {
  if (a.length !== b.length) return null
  const proches = (x: T, y: T) => {
    const n = communs(x.mots, y.mots)
    return 100 * n >= minimum * (x.mots.size + y.mots.size - n)
  }
  const nommee = (l: T[], x: T) => l.find((y) => y.id === x.id)
  const libres = b.filter((y) => !nommee(a, y))
  const paires = new Map<T, T>()
  for (const x of a) {
    const meme = nommee(b, x)
    const l = meme ? [meme].filter((y) => proches(x, y)) : libres.filter((y) => proches(x, y))
    if (l.length !== 1) return null
    paires.set(x, l[0] as T)
  }
  return new Set(paires.values()).size === b.length ? paires : null
}

export function rapprocher(
  lus: { inventaire: unknown; sha256: string }[],
  lot: Lot,
  politique: Politique,
  schema: Schema,
  epingles: { lot: string; outillage: Record<string, string> },
): Manifeste {
  const defauts = lus.flatMap((l, i) =>
    controler(l.inventaire, lot, epingles.lot, schema, politique).map((d) => `inventaire ${i + 1} : ${d}`),
  )
  if (lus.length !== 2) defauts.push('deux inventaires attendus')
  rejeterSi(defauts)
  const tries = lus
    .map((l) => ({ ...(l.inventaire as Inventaire), sha256: l.sha256 }))
    .sort((x, y) => comparer(x.auteur.famille, y.auteur.famille))
  const [A, B] = tries as [(typeof tries)[number], (typeof tries)[number]]
  if (A.auteur.famille === B.auteur.famille) rejeterSi(['les deux inventaires sont de la même famille'])
  const { paire_forte, paire, contenu, presence } = politique.rapprochement
  const placer = <T extends { citations: Citation[] }>(famille: string, e: T): Place<T> => {
    const passages = e.citations.map((c) => situer(lot, c)).filter((p) => typeof p !== 'string')
    return { ...e, famille, passages, mots: lettres(passages) }
  }

  const effets: EffetManifeste[] = []
  const faits: FaitManifeste[] = []
  const nonCites: Manifeste['non_cites'] = []
  const aRelire: { legiarti: string; segment: string; texte: string }[] = []
  const sansNorme: Manifeste['sans_norme'] = []
  const total = { paires: 0, decoupages: 0, divergents: 0, categories_divergentes: 0 }
  for (const s of lot.articles) {
    const [a, b] = tries.map(
      (i) =>
        i.articles.find((x) => x.legiarti === s.legiarti)?.effets.map((e) => placer(i.auteur.famille, e)) ??
        [],
    ) as [Place<EffetLu>[], Place<EffetLu>[]]
    const pris = new Set<Place<EffetLu>>()
    const libres = (l: Place<EffetLu>[]) => l.filter((e) => !pris.has(e))
    const unites: { lus: Place<EffetLu>[]; accord: EffetManifeste['accord']; residu: Passage[] }[] = []
    const marier = (minimum: number) => {
      for (const p of apparier(libres(a), libres(b), minimum)) {
        for (const e of p) pris.add(e)
        unites.push({ lus: p, accord: 'paire', residu: [] })
      }
    }
    marier(paire_forte)
    // Une lecture en a fait un effet, l'autre plusieurs, sur les mêmes mots : les plus fins sont retenus. Le dénominateur n'en devient que plus grand.
    for (const [gros, fins] of [
      [a, b],
      [b, a],
    ] as const)
      for (const g of [...gros].sort((x, y) => y.mots.size - x.mots.size || comparer(x.id, y.id))) {
        if (pris.has(g)) continue
        const parts = libres(fins).filter((f) => 100 * communs(f.mots, g.mots) >= contenu * f.mots.size)
        const reunis = new Set(parts.flatMap((f) => [...f.mots]))
        if (parts.length < 2 || 100 * communs(g.mots, reunis) < contenu * g.mots.size) continue
        pris.add(g)
        const residu = reste(lot, g.passages, reunis)
        for (const f of parts) {
          pris.add(f)
          unites.push({ lus: [f, g], accord: 'decoupage', residu })
        }
      }
    marier(paire)
    for (const e of [...libres(a), ...libres(b)]) unites.push({ lus: [e], accord: 'aucun', residu: [] })

    const rang = (p: Passage | undefined) =>
      p ? s.segments.findIndex((g) => g.id === p.segment) * 100_000 + p.debut : 0
    const finis = unites.map((u) => {
      // Un découpage garde les mots de l'effet fin, plus ceux de l'effet large que personne ne reprend.
      const siens = unir(
        lot,
        (u.accord === 'decoupage' ? u.lus.slice(0, 1) : u.lus).flatMap((e) => e.passages),
      )
      const propre = siens.filter((p) => p.legiarti === s.legiarti)
      const passages = unir(lot, [...siens, ...u.residu])
      return { ...u, passages, ordre: rang(propre[0]), cle: u.lus.map((e) => e.id).join() }
    })
    finis.sort((x, y) => x.ordre - y.ordre || y.passages.length - x.passages.length || comparer(x.cle, y.cle))
    finis.forEach((u, i) => {
      const seul = u.lus.length === 1 ? (u.lus[0] ?? null) : null
      const autres = seul && new Set((seul.famille === A.auteur.famille ? b : a).flatMap((e) => [...e.mots]))
      const categories = [...new Set(u.lus.map((e) => e.categorie))].sort(comparer)
      if (u.accord === 'paire') total.paires++
      if (u.accord === 'decoupage') total.decoupages++
      if (seul) total.divergents++
      if (categories.length > 1) total.categories_divergentes++
      effets.push({
        id: `${s.code}-${s.num.replace(/ /g, '_')}.${String(i + 1).padStart(2, '0')}`,
        legiarti: s.legiarti,
        groupe: groupe(s),
        volet: s.volet,
        categories,
        capacites: politique.capacites.filter((c) => !seul && u.lus.every((e) => e.capacites.includes(c))),
        accord: u.accord,
        divergence: seul && {
          cause:
            100 * communs(seul.mots, autres ?? new Set()) < presence * seul.mots.size
              ? 'absent'
              : 'granularite',
          sans: seul.famille === A.auteur.famille ? B.auteur.famille : A.auteur.famille,
        },
        lectures: [...u.lus]
          .sort((x, y) => comparer(x.famille, y.famille))
          .map(({ famille, id, enonce }) => ({ famille, id, enonce })),
        renvois: [
          ...new Set(u.passages.flatMap((p) => citationsLitterales(p.texte).flatMap(articlesNommes))),
        ].sort(comparer),
        residu: u.residu,
        citations: u.passages,
      })
    })

    for (const g of s.segments) {
      const lectures = tries.flatMap((i) =>
        (i.articles.find((x) => x.legiarti === s.legiarti)?.sans_norme ?? [])
          .filter((x) => x.segment === g.id)
          .map(({ motif }) => ({ famille: i.auteur.famille, motif })),
      )
      if (lectures.length) sansNorme.push({ legiarti: s.legiarti, segment: g.id, lectures })
      if (lectures.length < 2) aRelire.push({ legiarti: s.legiarti, segment: g.id, texte: g.texte })
    }
  }

  // Le compte se fait sur le manifeste écrit, pas sur les inventaires : un mot lu puis perdu par le rapprochement se verrait ici.
  const retenus = lettres(effets.flatMap((e) => e.citations))
  const perdus = tries.flatMap((i) =>
    i.articles.flatMap((x) =>
      x.effets.filter((e) => {
        const { mots } = placer(i.auteur.famille, e)
        return communs(mots, retenus) < mots.size
      }),
    ),
  )
  rejeterSi(perdus.map((e) => `effet « ${e.id} » : des mots cités ne sont plus dans le manifeste`))
  for (const { legiarti, segment, texte } of aRelire)
    for (const p of reste(lot, [{ legiarti, segment, debut: 0, fin: texte.length, texte }], retenus))
      nonCites.push({ legiarti, segment, texte: p.texte })

  // Vocabulaire commun : les cas d'une famille ne sont rejouables sur l'autre encodage que si les deux nomment les faits de la même façon.
  for (const g of [...new Set(lot.articles.map(groupe))]) {
    const dedans = (id: string) => lot.articles.some((s) => s.legiarti === id && groupe(s) === g)
    const [a, b] = tries.map((i) =>
      i.articles
        .filter((x) => dedans(x.legiarti))
        .flatMap((x) => x.faits.map((f) => placer(i.auteur.famille, f))),
    ) as [Place<FaitLu>[], Place<FaitLu>[]]
    const valeurs = (f: FaitLu) => f.valeurs.map((v) => placer('', v))
    const memes = (x: Place<FaitLu>, y: Place<FaitLu>) =>
      x.genre === y.genre && x.unite === y.unite && correspondre(valeurs(x), valeurs(y), paire) !== null
    const paires = apparier(a, b, paire, memes)
    const seuls = [...a, ...b].filter((f) => !paires.some((p) => p.includes(f)))
    const reunis = [...paires, ...seuls.map((f) => [f])]
    const noms = new Set<string>()
    const poses = reunis.map((l) => {
      const f = l[0] as Place<FaitLu>
      let id = f.id
      for (let n = 2; noms.has(id); n++) id = `${f.id}_${n}`
      noms.add(id)
      return {
        id,
        f,
        l,
        passages: unir(
          lot,
          l.flatMap((x) => x.passages),
        ),
      }
    })
    for (const { id, f, l, passages } of poses) {
      const lues = l.map((x) => {
        const face = correspondre(valeurs(f), valeurs(x), paire) ?? new Map()
        return {
          famille: x.famille,
          id: x.id,
          sens: x.sens,
          valeurs: [...face].map(([v, w]) => ({ id: w.id, commune: v.id, citations: w.passages })),
        }
      })
      faits.push({
        id,
        groupe: g,
        genre: f.genre,
        unite: f.unite,
        valeurs: f.valeurs.map((v) => ({
          id: v.id,
          citations: unir(
            lot,
            lues.flatMap((x) => x.valeurs.filter((w) => w.commune === v.id).flatMap((w) => w.citations)),
          ),
        })),
        proches: poses
          .filter((o) => o.id !== id && communs(lettres(o.passages), lettres(passages)) > 0)
          .map((o) => o.id)
          .sort(comparer),
        lectures: lues,
        citations: passages,
      })
    }
  }
  const compter = (v: Volet) => effets.filter((e) => e.volet === v).length
  return {
    version: 1,
    lot_sha256: epingles.lot,
    outillage: epingles.outillage,
    inventaires: tries.map((i) => ({
      ...i.auteur,
      sha256: i.sha256,
      effets: i.articles.reduce((n, x) => n + x.effets.length, 0),
    })),
    comptes: {
      effets_connu: compter('connu'),
      effets_fiscal: compter('fiscal'),
      ...total,
      faits: faits.length,
    },
    effets,
    faits,
    sans_norme: sansNorme,
    non_cites: nonCites,
  }
}

if (import.meta.main) {
  const ici = (f: string) => join(ICI, f)
  const args = process.argv.slice(2).filter((a) => a !== '--verifier')
  const [lot, lotSha, schema] = [
    lireJson<Lot>(ici('lot.json')),
    empreinte(ici('lot.json')),
    charger('inventaire.schema.json'),
  ]
  if (args[0] === 'controler' || args[0] === 'sceller') {
    const f = args[1] ?? ''
    const inv = lireJson<Inventaire>(f)
    rejeterSi(controler(inv, lot, lotSha, schema, lireJson<Politique>(ici('politique.json'))))
    const effets = inv.articles.reduce((n, a) => n + a.effets.length, 0)
    const { famille, modele } = inv.auteur
    const e = { famille, modele, sha256: empreinte(f), octets: statSync(f).size, effets }
    if (args[0] === 'sceller') {
      const g = lireJson<Engagements>(ici('engagements.json'))
      if (g.manifeste) rejeterSi(['le manifeste est déjà figé'])
      if (g.inventaires.some((x) => x.famille === famille))
        rejeterSi([`${famille} : inventaire déjà scellé, il ne se remplace pas`])
      g.inventaires.push(e)
      enregistrer(ici('engagements.json'), g)
    }
    console.log(JSON.stringify(e))
  } else {
    const engagements = lireJson<Engagements>(ici('engagements.json'))
    const lus = args.map((f) => ({ inventaire: lireJson(f), sha256: empreinte(f) }))
    for (const l of lus)
      if (!engagements.inventaires.some((e) => e.sha256 === l.sha256))
        rejeterSi([`${l.sha256} : inventaire absent des engagements, ou modifié depuis`])
    const m = rapprocher(lus, lot, lireJson(ici('politique.json')), schema, {
      lot: lotSha,
      outillage: empreintesOutillage(),
    })
    if (process.argv.includes('--verifier')) {
      if (readFileSync(ici('manifeste.json'), 'utf8') !== `${ecrire(m)}\n`)
        rejeterSi(['manifeste.json ne se refait pas à l’identique'])
    } else {
      if (engagements.manifeste) rejeterSi(['le manifeste est déjà figé'])
      enregistrer(ici('manifeste.json'), m)
      engagements.manifeste = empreinte(ici('manifeste.json'))
      enregistrer(ici('engagements.json'), engagements)
    }
    console.log(JSON.stringify(m.comptes))
  }
}
