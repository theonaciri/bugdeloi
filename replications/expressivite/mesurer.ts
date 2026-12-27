#!/usr/bin/env bun
/**
 * Mesure la capacité du format : deux encodages indépendants, tous les cas des deux familles rejoués sur chacun, puis les seuils. Aucun modèle n'est
 * appelé. Un effet n'est complet que si rien ne manque ; dans le doute il ne l'est pas, avec sa cause.
 *
 *   bun replications/expressivite/mesurer.ts controler <encodage.json>
 *   bun replications/expressivite/mesurer.ts sceller <encodage.json>      inscrit l'empreinte dans engagements.json, avant tout échange
 *   bun replications/expressivite/mesurer.ts <a.json> <b.json>            écrit rapport.json et rapport.md
 */
import { statSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import type { Document, Passage } from '../../packages/noyau/norme/format.ts'
import { interroger } from '../../packages/noyau/norme/interprete.ts'
import { lire, usages } from '../../packages/noyau/norme/lire.ts'
import { compare, ecrireQ, lireQ, type Q } from '../../packages/noyau/norme/nombre.ts'
import {
  type Contexte,
  type ContexteLu,
  lireContexte,
  niveau,
  ordonne,
} from '../../packages/noyau/norme/question.ts'
import {
  type Citation,
  charger,
  communs,
  comparer,
  doubles,
  empreinte,
  empreintesOutillage,
  enregistrer,
  ICI,
  type Lot,
  lettres,
  lireJson,
  RACINE,
  rejeterSi,
  type Schema,
  situer,
  type Volet,
  valider,
} from './commun.ts'
import { defautCapacite, defautExigence, type Encode, type Eprouve } from './demontrer.ts'
import { defautUnique, distingue, INDETERMINES, pieces, type ReponseUnique, SORTIES } from './eprouver.ts'
import {
  type Auteur,
  type Categorie,
  type EffetManifeste,
  type Engagements,
  groupe,
  type Manifeste,
  obligatoires,
  type Politique,
} from './rapprocher.ts'

export interface Attendu {
  applicabilite: string | null
  conformite: string | null
  valeur: string | null
  echeance: string | null
  prealable: string | null
}
export interface Cas {
  id: string
  effet: string
  question: { droit: string; au: string; disposition: unknown; faits: Record<string, unknown> }
  attendu: Attendu
  sources: Citation[]
}
export interface EffetEncode {
  effet: string
  statut: 'exprime' | 'partiel' | 'impossible'
  obstacles: { code: string; detail: string }[]
  temoin: string | null
  noeuds: string[]
  dependances: { texte: string; etat: 'representee' | 'sans_effet' | 'non_resolue'; motif: string }[]
  /** Le texte n'admet qu'une réponse. Vérifié, jamais cru : voir `defautUnique`. */
  reponse_unique: ReponseUnique | null
}
export interface Encodage {
  version: 1
  manifeste_sha256: string
  auteur: Auteur
  documents: { groupe: string; document: unknown }[]
  effets: EffetEncode[]
  cas: Cas[]
}

export const STATUTS = ['complet', 'partiel', 'impossible', 'non_concluant'] as const
export type Statut = (typeof STATUTS)[number]
export type Code =
  | 'inventaire_divergent'
  | 'encodage_absent'
  | 'effet_non_traite'
  | 'document_refuse'
  | 'statuts_differents'
  | 'format_insuffisant'
  | 'noeud_absent'
  | 'couverture_incomplete'
  | 'dependance_non_resolue'
  | 'cas_manquant'
  | 'cas_invalide'
  | 'cas_non_discriminant'
  | 'derogation_refusee'
  | 'piece_non_eprouvee'
  | 'disposition_non_situee'
  | 'reponse_inconnue'
  | 'reponse_differente'
  | 'echec_technique'
/** `famille` : l'encodage en cause, `null` si aucun ne l'est seul. */
export interface Cause {
  code: Code
  famille: string | null
  detail: string
}
export interface Rejeu {
  cas: string
  auteur: string
  effet: string
  encodage: string
  attendu: Partial<Attendu>
  obtenu: Partial<Attendu> | null
  accord: boolean
  /** Faits posés par le cas que ce document ne consulte pas. */
  faits_ignores: string[]
  erreur: string | null
}
export interface Mesure {
  effet: string
  volet: Volet
  categories: Categorie[]
  statut: Statut
  causes: Cause[]
}
export interface Critere {
  nom: string
  complets: number
  total: number
  seuil: number
  atteint: boolean
  /** Pourquoi le critère manque, quand le compte ne le dit pas. */
  defauts: string[]
}
export interface Rapport {
  version: 1
  decision: 'poursuivre' | 'arreter' | 'non_concluant'
  motifs: string[]
  criteres: Critere[]
  comptes: Record<Volet, Record<Statut, number>>
  causes: Record<string, number>
  structurants: { article: string; complets: number; total: number; decrits: string; defauts: string[] }[]
  capacites: { capacite: string; demontree: boolean; effets: string[]; defauts: string[] }[]
  encodages: { famille: string; modele: string; cas: number; documents_refuses: string[] }[]
  mesures: Mesure[]
  rejeux: Rejeu[]
}

/** Extrait de LEGI que l'interprète consulte. Il n'est ni à l'auteur d'un encodage, ni à celui d'un cas. */
export const CONTEXTE = 'packages/noyau/norme/contexte.json'

/** Défauts qui rendent l'encodage entier inutilisable. Un document refusé ou un cas invalide ne touche que ses effets. */
export function controlerEncodage(x: unknown, m: Manifeste, schema: Schema): string[] {
  const forme = valider(x, schema)
  if (forme.length) return forme
  const e = x as Encodage
  const [effets, groupes] = [new Set(m.effets.map((f) => f.id)), new Set(m.effets.map((f) => f.groupe))]
  return [
    ...doubles(e.effets.map((f) => f.effet)).map((d) => `effet « ${d} » traité deux fois`),
    ...doubles(e.cas.map((c) => c.id)).map((d) => `cas « ${d} » : identifiant en double`),
    ...doubles(e.documents.map((d) => d.groupe)).map((d) => `groupe « ${d} » : deux documents`),
    ...e.effets.filter((f) => !effets.has(f.effet)).map((f) => `effet « ${f.effet} » hors du manifeste`),
    ...e.cas.filter((c) => !effets.has(c.effet)).map((c) => `cas « ${c.id} » : effet hors du manifeste`),
    ...e.documents.filter((d) => !groupes.has(d.groupe)).map((d) => `groupe « ${d.groupe} » inconnu`),
    ...e.effets
      .filter((f) => (f.statut === 'exprime') !== (f.obstacles.length === 0))
      .map(
        (f) => `effet « ${f.effet} » : un obstacle se déclare si, et seulement si, l'effet n'est pas exprimé`,
      ),
  ]
}

/** Document du groupe, ou les raisons du refus. Ses faits doivent être ceux du manifeste, à l'identique. */
function ouvrir(e: Encodage, g: string, m: Manifeste, lot: Lot): Document | string[] {
  const d = e.documents.find((x) => x.groupe === g)?.document
  if (!d) return ['aucun document']
  const lu = lire(
    d,
    lot.articles
      .filter((a) => groupe(a) === g)
      .map(({ legiarti, sha256, html, code, date_debut, date_fin }) => ({
        legiarti,
        sha256,
        html,
        code,
        date_debut,
        date_fin,
      })),
  )
  if (!lu.ok) return lu.defauts
  const ecarts = lu.document.faits.flatMap((f) => {
    const v = m.faits.find((x) => x.groupe === g && x.id === f.id)
    if (!v) return [`fait « ${f.id} » hors du vocabulaire du manifeste : aucun cas ne peut le renseigner`]
    const unite = f.genre === 'quantite' ? f.unite : null
    const valeurs = f.genre === 'etat' ? f.valeurs.map((y) => y.id) : []
    const memes =
      v.genre === f.genre &&
      v.unite === unite &&
      [...valeurs].sort().join() ===
        v.valeurs
          .map((y) => y.id)
          .sort()
          .join()
    return memes ? [] : [`fait « ${f.id} » : genre, unité ou valeurs différents du manifeste`]
  })
  return ecarts.length ? ecarts : lu.document
}

const egal = (cle: (typeof SORTIES)[number], attendu: string, obtenu: string | null) => {
  if (cle !== 'valeur' || obtenu === null) return attendu === obtenu
  const [a, b] = [lireQ(attendu), lireQ(obtenu)]
  return !!a && !!b && compare(a, b) === 0
}
export function rejouer(
  d: Document,
  temoin: string,
  c: Cas,
  contexte: ContexteLu,
): Pick<Rejeu, 'obtenu' | 'accord' | 'faits_ignores' | 'erreur'> {
  const connus = new Set(d.faits.map((f) => f.id))
  const entrees = Object.entries(c.question.faits)
  const faits_ignores = entrees.flatMap(([k]) => (connus.has(k) ? [] : [k])).sort(comparer)
  try {
    const faits = Object.fromEntries(entrees.filter(([k]) => connus.has(k)))
    const r = interroger(d, { ...c.question, faits }, contexte).get(temoin)
    if (!r) return { obtenu: null, accord: false, faits_ignores, erreur: `nœud « ${temoin} » absent` }
    const tout = { ...r, valeur: r.valeur && ecrireQ(r.valeur as Q) }
    const cles = SORTIES.filter((k) => c.attendu[k] !== null)
    return {
      obtenu: Object.fromEntries(cles.map((k) => [k, tout[k]])),
      accord: cles.every((k) => egal(k, c.attendu[k] as string, tout[k])),
      faits_ignores,
      erreur: null,
    }
  } catch (e) {
    return { obtenu: null, accord: false, faits_ignores, erreur: e instanceof Error ? e.message : String(e) }
  }
}

/** Un cas mal posé ne prouve rien : fait hors vocabulaire, aucune réponse attendue, source introuvable. */
function defautCas(c: Cas, f: EffetManifeste, m: Manifeste, lot: Lot, contexte: ContexteLu): string | null {
  if (c.question.droit > contexte.controle_au)
    return `droit du ${c.question.droit}, après le dernier contrôle de LEGI (${contexte.controle_au})`
  if (SORTIES.every((k) => c.attendu[k] === null)) return 'aucune réponse attendue'
  for (const id of Object.keys(c.question.faits))
    if (!m.faits.some((x) => x.groupe === f.groupe && x.id === id))
      return `fait « ${id} » hors du vocabulaire`
  for (const s of c.sources) {
    const p = situer(lot, s)
    if (typeof p === 'string') return p
    if (!lot.articles.some((a) => a.legiarti === s.legiarti && groupe(a) === f.groupe))
      return `${s.legiarti} : source d'un autre groupe`
  }
  return null
}
/**
 * L'extrait de LEGI est-il la cause d'une réponse inconnue ? Oui seulement si une façon de compléter ce qu'il ignore de la disposition en jeu donne la
 * réponse attendue. Sinon il manque autre chose, un fait par exemple, et compléter l'extrait n'y changerait rien.
 */
export function extraitEnCause(d: Document, temoin: string, c: Cas, contexte: ContexteLu): boolean {
  const { droit, disposition } = c.question
  if (!disposition || typeof disposition !== 'object') return false
  const { code, article } = disposition as Record<string, string>
  if (!code || !article) return false
  const versions = Object.hasOwn(contexte.articles, code) ? contexte.articles[code] : undefined
  const ici = (versions && Object.hasOwn(versions, article) ? versions[article] : undefined)?.find(
    (v) => v.date_debut <= droit && (v.date_fin === null || droit < v.date_fin),
  )
  if (ici?.complet) return false
  const connu = ici?.chemin ?? []
  // Les seules places qui comptent : celles que le document vise, et ailleurs.
  const visees = d.noeuds
    .flatMap((n) => n.champ)
    .flatMap((x) => (x.genre === 'dispositions' ? x.liste : []))
    .flatMap((v) => (v.genre === 'division' ? [v.chemin] : []))
  const chemins = [connu, ...visees.map((v) => [...new Set([...connu, ...v])])]
    .map((l) => [...l].sort((a, b) => niveau(a) - niveau(b)))
    .filter(ordonne)
  const parties = ici?.partie ? [ici.partie] : ([null, 'legislative', 'reglementaire'] as const)
  return chemins.some((chemin) =>
    parties.some((partie) => {
      const essai = structuredClone(contexte) as Contexte
      essai.articles[code] = {
        ...essai.articles[code],
        [article]: [{ partie, chemin, complet: true, date_debut: droit, date_fin: null }],
      }
      return rejouer(d, temoin, c, lireContexte(essai)).accord
    }),
  )
}

/** Mots d'un segment que ces effets ne citent pas. Seule la conjonction qui relie deux actes coordonnés peut manquer. */
function nonCites(lot: Lot, legiarti: string, segment: string, effets: EffetManifeste[]): string[] {
  const texte =
    lot.articles.find((a) => a.legiarti === legiarti)?.segments.find((s) => s.id === segment)?.texte ?? ''
  const cites = lettres(effets.flatMap((f) => f.citations))
  return [...texte.matchAll(/[\p{L}\p{N}]+/gu)]
    .filter((x) => [...x[0]].some((_, i) => !cites.has(`${legiarti}/${segment}/${x.index + i}`)))
    .map((x) => x[0])
    .filter((x) => !['et', 'ou', 'ni'].includes(x.toLowerCase()))
}

export function mesurer(
  encodages: (Encodage | null)[],
  m: Manifeste,
  lot: Lot,
  politique: Politique,
  contexte: ContexteLu,
): Rapport {
  const presents = encodages
    .filter((e) => e !== null)
    .sort((a, b) => comparer(a.auteur.famille, b.auteur.famille))
  if (new Set(presents.map((e) => e.auteur.famille)).size !== presents.length)
    rejeterSi(['les deux encodages sont de la même famille'])
  if (!m.effets.length) rejeterSi(['manifeste sans effet'])
  const documents = new Map<string, Document | string[]>()
  for (const e of presents)
    for (const g of new Set(m.effets.map((f) => f.groupe)))
      documents.set(`${e.auteur.famille}/${g}`, ouvrir(e, g, m, lot))

  const rejeux: Rejeu[] = []
  /** Par effet : les cas valides et les encodages lisibles. */
  const eprouves = new Map<string, Eprouve>()
  const mesures = m.effets.map((f): Mesure => {
    const causes: Cause[] = []
    const dire = (code: Code, famille: string | null, detail: string) =>
      void causes.push({ code, famille, detail })
    const finir = (statut: Statut): Mesure => ({
      effet: f.id,
      volet: f.volet,
      categories: f.categories,
      statut,
      causes,
    })
    if (presents.length < 2) dire('encodage_absent', null, 'deux encodages valides sont nécessaires')

    const cas = presents.flatMap((e) =>
      e.cas.filter((c) => c.effet === f.id).map((c) => ({ c, auteur: e.auteur.famille })),
    )
    const bons = cas.filter(({ c, auteur }) => {
      const d = defautCas(c, f, m, lot, contexte)
      if (d) dire('cas_invalide', auteur, `${c.id} : ${d}`)
      return !d
    })
    const lignes = presents.map((e) => ({
      famille: e.auteur.famille,
      ligne: e.effets.find((x) => x.effet === f.id),
      document: documents.get(`${e.auteur.famille}/${f.groupe}`) as Document | string[],
    }))
    const encodages: Encode[] = []
    eprouves.set(f.id, { effet: f.id, cas: bons.map((b) => b.c), encodages })
    for (const { famille, ligne, document } of lignes) {
      if (!ligne) {
        dire('effet_non_traite', famille, 'aucune ligne pour cet effet')
        continue
      }
      for (const r of f.renvois) {
        const d = ligne.dependances.find((x) => x.texte === r)
        if (!d) dire('dependance_non_resolue', famille, `renvoi « ${r} » passé sous silence`)
        else if (d.etat === 'non_resolue') dire('dependance_non_resolue', famille, `${r} : ${d.motif}`)
      }
      if (ligne.statut !== 'exprime') {
        for (const o of ligne.obstacles) dire('format_insuffisant', famille, `${o.code} : ${o.detail}`)
        continue
      }
      if (Array.isArray(document)) {
        dire('document_refuse', famille, document.slice(0, 5).join(' ; '))
        continue
      }
      const noeuds = document.noeuds.filter((n) => ligne.noeuds.includes(n.id))
      const temoin = noeuds.find((n) => n.id === ligne.temoin)
      if (!temoin || noeuds.length !== new Set(ligne.noeuds).size) {
        dire('noeud_absent', famille, 'témoin ou nœud déclaré absent du document')
        continue
      }
      encodages.push({ famille, document, temoin: temoin.id, noeuds: ligne.noeuds })
      // Les mots de l'effet doivent être cités par ses nœuds, ou par les faits et concepts qu'ils consultent.
      const u = usages(noeuds)
      const cites: Passage[] = [
        ...u.passages,
        ...usages(document.faits.filter((x) => u.faits.has(x.id))).passages,
        ...usages(document.concepts.filter((x) => u.concepts.has(x.id))).passages,
      ]
      const [demandes, portes] = [lettres(f.citations), lettres(cites)]
      const manque = demandes.size - communs(demandes, portes)
      if (manque) dire('couverture_incomplete', famille, `${manque} lettres sur ${demandes.size} non citées`)
      let tenus = 0
      for (const { c, auteur } of bons) {
        const r = rejouer(document, temoin.id, c, contexte)
        const attendu = Object.fromEntries(Object.entries(c.attendu).filter(([, v]) => v !== null))
        rejeux.push({ cas: c.id, auteur, effet: f.id, encodage: famille, attendu, ...r })
        if (r.accord) {
          tenus++
          continue
        }
        const detail = `${c.id} (${auteur}) : attendu ${JSON.stringify(attendu)}, obtenu ${JSON.stringify(r.obtenu)}`
        if (r.erreur !== null) dire('echec_technique', famille, `${c.id} (${auteur}) : ${r.erreur}`)
        else if (
          SORTIES.every((k) => {
            const [voulu, eu] = [c.attendu[k], r.obtenu?.[k] ?? null]
            return voulu === null || egal(k, voulu, eu) || eu === null || INDETERMINES.includes(eu)
          })
        )
          dire(
            extraitEnCause(document, temoin.id, c, contexte) ? 'disposition_non_situee' : 'reponse_inconnue',
            famille,
            detail,
          )
        else dire('reponse_differente', famille, detail)
      }
      // Une pièce que l'on peut neutraliser sans qu'aucun cas n'échoue aurait pu manquer à l'autre encodage : rien ne l'aurait montré.
      if (!bons.length || tenus < bons.length) continue
      for (const { quoi, neutralises } of pieces(document, temoin.id, ligne.noeuds))
        if (!neutralises.some((d) => bons.some(({ c }) => !rejouer(d, temoin.id, c, contexte).accord)))
          dire('piece_non_eprouvee', famille, `${quoi} : aucun cas n'en dépend`)
    }
    const statuts = lignes.map((l) => l.ligne?.statut)
    const [s1, s2] = statuts
    if (statuts.length === 2 && s1 && s2 && s1 !== s2)
      dire('statuts_differents', null, lignes.map((l) => `${l.famille} : ${l.ligne?.statut}`).join(', '))
    if (statuts.includes('exprime')) {
      for (const { famille } of lignes)
        if (!bons.some((b) => b.auteur === famille)) dire('cas_manquant', famille, 'aucun cas exécutable')
      const derogation = lignes.some((l) => l.ligne?.reponse_unique)
        ? defautUnique(
            lignes.map((l) => ({
              famille: l.famille,
              unique: l.ligne?.reponse_unique,
              document: l.document,
              temoin: l.ligne?.temoin ?? null,
            })),
            bons,
            f.categories,
          )
        : undefined
      if (derogation) dire('derogation_refusee', null, derogation)
      if (derogation !== null)
        for (const categorie of f.categories)
          if (
            !distingue(
              bons.map((b) => b.c),
              categorie,
            )
          )
            dire('cas_non_discriminant', null, `rien ne distingue deux réponses de catégorie ${categorie}`)
    }
    if (f.divergence) {
      const { cause, sans } = f.divergence
      causes.unshift({ code: 'inventaire_divergent', famille: sans, detail: cause })
      return finir('non_concluant')
    }
    if (!causes.length) return finir('complet')
    if (s1 !== undefined && s1 === s2 && s1 !== 'exprime') return finir(s1)
    // Les deux l'expriment et s'accordent sur tous les cas, mais des mots de l'effet ne sont portés par aucun nœud.
    if (causes.every((c) => c.code === 'couverture_incomplete')) return finir('partiel')
    return finir('non_concluant')
  })

  const complet = new Set(mesures.filter((x) => x.statut === 'complet').map((x) => x.effet))
  const critere = (nom: string, l: { effet: string }[], seuil: number): Critere => {
    const complets = l.filter((x) => complet.has(x.effet)).length
    return {
      nom,
      complets,
      total: l.length,
      seuil,
      atteint: l.length > 0 && 100 * complets >= seuil * l.length,
      defauts: [],
    }
  }
  const [connu, fiscal] = [
    mesures.filter((x) => x.volet === 'connu'),
    mesures.filter((x) => x.volet === 'fiscal'),
  ]
  const eprouve = (f: { id: string }) => eprouves.get(f.id) ?? { effet: f.id, cas: [], encodages: [] }
  const structurants = politique.structurants.map(({ article }) => {
    const a = lot.articles.find((x) => `${x.code}-${x.num}` === article)
    const l = m.effets.filter((f) => f.legiarti === a?.legiarti)
    const faits = l.filter((f) => complet.has(f.id))
    const defauts = a ? [] : ['article absent du lot']
    const sur = (f: EffetManifeste, id: string) =>
      f.citations.some((p) => p.legiarti === f.legiarti && p.segment === id)
    const segments = a ? obligatoires(politique, a) : []
    for (const { id, exige } of segments) {
      if (m.sans_norme.some((x) => x.legiarti === a?.legiarti && x.segment === id))
        defauts.push(`${id} : dit sans norme`)
      const muets = nonCites(lot, a?.legiarti ?? '', id, faits)
      if (muets.length) defauts.push(`${id} : aucun effet complet ne cite « ${muets.join(' ')} »`)
      const touches = faits.filter((f) => sur(f, id)).map(eprouve)
      const d = defautExigence(exige, touches, a?.legiarti ?? '', id, contexte)
      if (d) defauts.push(`${id} : ${d}`)
    }
    const decrits = l.filter((f) => segments.some(({ id }) => sur(f, id)))
    return {
      article,
      complets: faits.length,
      total: l.length,
      decrits: `${decrits.filter((f) => complet.has(f.id)).length}/${decrits.length}`,
      defauts,
    }
  })
  // Une capacité ne se démontre que par une valeur calculée, attendue par chaque famille, et par l'opération que les cas font jouer dans les deux encodages.
  const capacites = politique.capacites.map((capacite) => {
    const effets: string[] = []
    const defauts: string[] = []
    for (const f of m.effets) {
      if (f.volet !== 'fiscal' || !f.capacites.includes(capacite) || !complet.has(f.id)) continue
      const { cas, encodages: l } = eprouve(f)
      const refus = [
        ...presents
          .filter((e) => !e.cas.some((c) => c.effet === f.id && c.attendu.valeur !== null))
          .map((e) => `${f.id} (${e.auteur.famille}) : aucune valeur attendue`),
        ...l.flatMap((x) => {
          const d = defautCapacite(capacite, x, cas, contexte)
          return d ? [`${f.id} (${x.famille}) : ${d}`] : []
        }),
      ]
      if (refus.length || l.length < 2) defauts.push(...refus)
      else effets.push(f.id)
    }
    if (!effets.length && !defauts.length) defauts.push('aucun effet complet ne la porte')
    return { capacite, demontree: effets.length > 0, effets, defauts: effets.length ? [] : defauts }
  })
  const criteres = [
    critere('ensemble', connu, politique.seuils.ensemble),
    ...politique.categories.flatMap((c) => {
      const l = connu.filter((x) => x.categories.includes(c))
      return l.length ? [critere(`catégorie ${c}`, l, politique.seuils.categorie)] : []
    }),
    ...structurants.map((s) => ({
      nom: `structurant ${s.article}`,
      complets: s.complets,
      total: s.total,
      seuil: 100,
      atteint: s.total > 0 && s.complets === s.total && !s.defauts.length,
      defauts: s.defauts,
    })),
    critere('volet fiscal', fiscal, politique.seuils.fiscal),
    ...capacites.map((c) => ({
      nom: `capacité ${c.capacite}`,
      complets: c.demontree ? 1 : 0,
      total: 1,
      seuil: 100,
      atteint: c.demontree,
      defauts: c.defauts,
    })),
  ]
  const manques = criteres.filter((c) => !c.atteint)
  const comptes = Object.fromEntries(
    [
      ['connu', connu],
      ['fiscal', fiscal],
    ].map(([v, l]) => [
      v,
      Object.fromEntries(STATUTS.map((s) => [s, (l as Mesure[]).filter((x) => x.statut === s).length])),
    ]),
  ) as Rapport['comptes']
  const causes: Record<string, number> = {}
  for (const x of mesures)
    for (const code of new Set(x.causes.map((c) => c.code))) causes[code] = (causes[code] ?? 0) + 1
  return {
    version: 1,
    decision: presents.length < 2 ? 'non_concluant' : manques.length ? 'arreter' : 'poursuivre',
    motifs:
      presents.length < 2
        ? ['un encodage manque ou n’est pas valide']
        : manques.map((c) =>
            [`${c.nom} : ${c.complets}/${c.total}, seuil ${c.seuil} %`, ...c.defauts].join(' ; '),
          ),
    criteres,
    comptes,
    causes: Object.fromEntries(Object.entries(causes).sort(([a], [b]) => comparer(a, b))),
    structurants,
    capacites,
    encodages: presents.map((e) => ({
      famille: e.auteur.famille,
      modele: e.auteur.modele,
      cas: e.cas.length,
      documents_refuses: [...documents]
        .filter(([k, d]) => k.startsWith(`${e.auteur.famille}/`) && Array.isArray(d))
        .map(([k]) => k.split('/')[1] ?? ''),
    })),
    mesures,
    rejeux,
  }
}

/** Ce qu'un encodage ne démontre pas avec ses propres cas, avant le scellé. L'encodage de l'autre famille n'y est pas. */
export function demonstrations(
  e: Encodage,
  m: Manifeste,
  lot: Lot,
  politique: Politique,
  contexte: ContexteLu,
): string[] {
  const eprouver = (f: EffetManifeste): Eprouve => {
    const ligne = e.effets.find((x) => x.effet === f.id && x.statut === 'exprime')
    const document = ouvrir(e, f.groupe, m, lot)
    const lisible = ligne?.temoin && !Array.isArray(document)
    return {
      effet: f.id,
      cas: e.cas.filter((c) => c.effet === f.id && !defautCas(c, f, m, lot, contexte)),
      encodages: lisible
        ? [{ famille: e.auteur.famille, document, temoin: ligne.temoin ?? '', noeuds: ligne.noeuds }]
        : [],
    }
  }
  const capacites = politique.capacites.flatMap((k) => {
    const refus = m.effets
      .filter((f) => f.volet === 'fiscal' && f.capacites.includes(k))
      .map((f) => {
        const { cas, encodages } = eprouver(f)
        const x = encodages[0]
        const d = x ? defautCapacite(k, x, cas, contexte) : 'non exprimé'
        return d && `capacité ${k}, ${f.id} : ${d}`
      })
    return refus.includes(null) ? [] : refus.length ? refus : [`capacité ${k} : aucun effet ne la porte`]
  })
  const structurants = lot.articles.flatMap((a) =>
    obligatoires(politique, a).flatMap(({ id, exige }) => {
      const l = m.effets.filter((f) => f.legiarti === a.legiarti).map(eprouver)
      const d = defautExigence(exige, l, a.legiarti, id, contexte)
      return d ? [`${a.code}-${a.num} ${id} : ${d}`] : []
    }),
  )
  return [...capacites, ...structurants].filter((d) => d !== null)
}

/** Refuse toute pièce qui n'est plus celle qu'on a figée. */
export function controlerGel(
  gel: Engagements,
  m: Manifeste,
  lu: {
    manifeste: string
    encodages: { famille: string; sha256: string }[]
    outillage: Record<string, string>
  },
): void {
  const defauts: string[] = []
  if (gel.manifeste !== lu.manifeste) defauts.push('manifeste.json : modifié depuis son gel')
  for (const f of new Set([...Object.keys(m.outillage), ...Object.keys(lu.outillage)]))
    if (m.outillage[f] !== lu.outillage[f]) defauts.push(`${f} : modifié depuis le manifeste`)
  for (const i of m.inventaires)
    if (!gel.inventaires.some((x) => x.famille === i.famille && x.sha256 === i.sha256))
      defauts.push(`inventaire ${i.famille} : absent des engagements`)
  for (const e of lu.encodages)
    if (!gel.encodages.some((x) => x.famille === e.famille && x.sha256 === e.sha256))
      defauts.push(`encodage ${e.famille} : absent des engagements, ou modifié depuis`)
  rejeterSi(defauts)
}

/** Ce qu'un encodeur peut voir et corriger seul, avant de sceller. */
const A_CORRIGER = new Set<Code>([
  'cas_invalide',
  'cas_non_discriminant',
  'couverture_incomplete',
  'derogation_refusee',
  'disposition_non_situee',
  'piece_non_eprouvee',
])
const TITRES = {
  poursuivre: 'Poursuivre',
  arreter: 'Arrêter avant l’étape 2',
  non_concluant: 'Non concluant',
}
export function rediger(r: Rapport): string {
  const tableau = (tetes: string[], lignes: (string | number)[][]) => [
    `| ${tetes.join(' | ')} |`,
    `| ${tetes.map(() => '---').join(' | ')} |`,
    ...lignes.map((l) => `| ${l.map((x) => String(x).replace(/\|/g, '\\|')).join(' | ')} |`),
    '',
  ]
  return [
    '# Épreuve d’expressivité : rapport',
    '',
    'Écrit par `mesurer.ts`, sans intervention d’un modèle. Une capacité observée du format, pas une preuve de fidélité à la loi.',
    '',
    `**Décision : ${TITRES[r.decision]}.**`,
    '',
    ...r.motifs.map((m) => `- ${m}`),
    '',
    '## Critères',
    '',
    ...tableau(
      ['Critère', 'Complets', 'Total', 'Seuil', 'Atteint'],
      r.criteres.map((c) => [c.nom, c.complets, c.total, `${c.seuil} %`, c.atteint ? 'oui' : 'non']),
    ),
    'Un effet que les deux lectures classent différemment compte dans les deux catégories. Les petits effectifs ne permettent pas d’extrapoler.',
    '',
    '## Statuts',
    '',
    ...tableau(
      ['Volet', ...STATUTS],
      Object.entries(r.comptes).map(([v, c]) => [v, ...STATUTS.map((s) => c[s])]),
    ),
    '## Causes',
    '',
    'Nombre d’effets touchés. Un effet peut avoir plusieurs causes.',
    '',
    ...tableau(['Cause', 'Effets'], Object.entries(r.causes)),
    '## Cas structurants',
    '',
    'Le critère porte sur tous les effets de l’article, et demande que le cas décrit par ARCHITECTURE-IR soit cité en entier et montré par des cas.',
    '',
    ...tableau(
      ['Article', 'Complets', 'Total', 'Cas décrit', 'Ce qui manque'],
      r.structurants.map((s) => [s.article, s.complets, s.total, s.decrits, s.defauts.join(' ; ')]),
    ),
    '## Capacités de calcul',
    '',
    ...tableau(
      ['Capacité', 'Démontrée par', 'Ce qui manque'],
      r.capacites.map((c) => [c.capacite, c.effets.join(', '), c.defauts.join(' ; ')]),
    ),
    '## Effets non complets',
    '',
    ...tableau(
      ['Effet', 'Statut', 'Causes'],
      r.mesures
        .filter((x) => x.statut !== 'complet')
        .map((x) => [
          x.effet,
          x.statut,
          [...new Set(x.causes.map((c) => (c.famille ? `${c.code} (${c.famille})` : c.code)))].join(', '),
        ]),
    ),
  ]
    .join('\n')
    .trimEnd()
    .concat('\n')
}

if (import.meta.main) {
  const ici = (f: string) => join(ICI, f)
  const args = process.argv.slice(2)
  const m = lireJson<Manifeste>(ici('manifeste.json'))
  const gel = lireJson<Engagements>(ici('engagements.json'))
  const [lot, contexte, schema, manifeste] = [
    lireJson<Lot>(ici('lot.json')),
    lireContexte(lireJson<unknown>(join(RACINE, CONTEXTE))),
    charger('encodage.schema.json'),
    empreinte(ici('manifeste.json')),
  ]
  const politique = lireJson<Politique>(ici('politique.json'))
  const commande = args[0] === 'controler' || args[0] === 'sceller' ? args.shift() : null
  const fichiers = args.map((f) => ({ f, x: lireJson<Encodage>(f), sha256: empreinte(f) }))
  controlerGel(gel, m, {
    manifeste,
    outillage: empreintesOutillage(),
    encodages: commande ? [] : fichiers.map((e) => ({ famille: e.x.auteur?.famille, sha256: e.sha256 })),
  })
  const defauts = (x: Encodage) => [
    ...controlerEncodage(x, m, schema),
    ...(x.manifeste_sha256 === manifeste ? [] : ['encodage fait sur un autre manifeste']),
  ]
  if (commande) {
    const e = fichiers[0]
    if (!e) throw new Error('fichier attendu')
    rejeterSi(defauts(e.x))
    const refus = [...new Set(m.effets.map((f) => f.groupe))].flatMap((g) => {
      const d = ouvrir(e.x, g, m, lot)
      return Array.isArray(d) ? [`${g} : ${d.join(' ; ')}`] : []
    })
    for (const d of refus) console.log('document refusé,', d)
    const seul = mesurer([e.x], m, lot, politique, contexte)
    for (const r of seul.rejeux)
      if (!r.accord) console.log('cas non tenu,', r.cas, r.erreur ?? JSON.stringify(r.obtenu))
    for (const x of seul.mesures)
      for (const c of x.causes) if (A_CORRIGER.has(c.code)) console.log(`${c.code},`, x.effet, c.detail)
    // Un seul encodage ne rend aucun effet complet : on lui montre ce que ses propres cas ne démontrent pas.
    for (const d of demonstrations(e.x, m, lot, politique, contexte)) console.log('non démontré,', d)
    const { famille, modele } = e.x.auteur
    const s = { famille, modele, sha256: e.sha256, octets: statSync(e.f).size, effets: e.x.effets.length }
    if (commande === 'sceller') {
      if (gel.encodages.some((y) => y.famille === famille))
        rejeterSi([`${famille} : encodage déjà scellé, il ne se remplace pas`])
      gel.encodages.push(s)
      enregistrer(ici('engagements.json'), gel)
    }
    console.log(JSON.stringify(s))
  } else {
    const valides = fichiers.map((e) => {
      const d = defauts(e.x)
      for (const x of d) console.error(`${e.f} : ${x}`)
      return d.length ? null : e.x
    })
    const r = mesurer(valides, m, lot, politique, contexte)
    enregistrer(ici('rapport.json'), r)
    writeFileSync(ici('rapport.md'), rediger(r))
    console.log(TITRES[r.decision])
    if (r.decision !== 'poursuivre') process.exitCode = 1
  }
}
