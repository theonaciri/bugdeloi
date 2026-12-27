#!/usr/bin/env bun
/**
 * Lot de l'épreuve d'expressivité (docs/ARCHITECTURE-IR.md, §5) : 14 articles de réglage, 40 articles de l'épreuve du 27/12 et le volet fiscal.
 * Ne lit que des fichiers déjà versionnés : LEGI n'est pas interrogé. Une donnée que ces fichiers n'établissent pas est écrite dans `reserves`.
 *
 *   bun replications/expressivite/extraire.ts             écrit lot.json
 *   bun replications/expressivite/extraire.ts --verifier  échoue si lot.json n'est pas exactement le résultat de l'extraction
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { CODES, LEGIARTI_RE, legalTextHash, sha256Hex } from '../../packages/core/src/legi.ts'
import { articlesNommes, citationsLitterales } from '../../packages/core/src/renvois.ts'
import { type Source, segmenter } from '../../packages/noyau/norme/lire.ts'
import {
  type ArticleLot,
  comparer,
  doubles,
  ecrire,
  enregistrer,
  ICI,
  type Lot,
  lireJson,
  RACINE,
  type Renvoi,
  rejeterSi,
} from './commun.ts'

type Brut = Source & { num: string; code?: string; note?: boolean; renvois?: Renvoi[] }
const FISCAUX = ['193', '194', '197', '1657']
const ORIGINES = [
  { nom: 'reglage', fichier: 'replications/compilateur-pilote/calibrage.json', volet: 'connu' },
  { nom: 'epreuve_27_12', fichier: 'replications/compilateur-pilote/epreuve.json', volet: 'connu' },
  { nom: 'fiscal', fichier: 'packages/noyau/norme/textes.json', volet: 'fiscal' },
] as const
/** Traduction du CGI déjà formalisée : elle dit quelles versions l'ont été. */
const FORMALISE = 'corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'

export function extraire(): Lot {
  const defauts: string[] = []
  const articles = new Map<string, ArticleLot>()
  const doublons: string[] = []
  const comptes: Record<string, number> = {}
  const formalises = readFileSync(join(RACINE, FORMALISE), 'utf8')
  for (const { nom, fichier, volet } of ORIGINES) {
    const lus = lireJson<(Brut | { source: Brut })[]>(join(RACINE, fichier))
      .map((x) => ('source' in x ? x.source : x))
      .filter((x) => volet === 'connu' || FISCAUX.includes(x.num))
    comptes[nom] = lus.length
    for (const s of lus) {
      if (articles.has(s.legiarti)) {
        doublons.push(`${s.legiarti} (${nom})`)
        if (articles.get(s.legiarti)?.sha256 !== s.sha256) defauts.push(`${s.legiarti} : deux textes`)
        continue
      }
      const sha256 = legalTextHash(s.html)
      const segments = segmenter(s)
      const code = volet === 'fiscal' ? 'CGI' : Object.values(CODES).find((c) => c.id === s.code)?.short
      if (!LEGIARTI_RE.test(s.legiarti)) defauts.push(`${s.legiarti} : identifiant illisible`)
      if (sha256 !== s.sha256) defauts.push(`${s.legiarti} : empreinte différente du texte`)
      if (!segments) defauts.push(`${s.legiarti} : découpage avec perte`)
      if (!code) defauts.push(`${s.legiarti} : code inconnu`)
      if (!s.date_debut) defauts.push(`${s.legiarti} : date de début absente`)
      if (volet === 'fiscal' && !formalises.includes(`Article ${s.num}|${s.legiarti}`))
        defauts.push(`${s.legiarti} : ce n'est pas la version formalisée du CGI ${s.num}`)
      const reserves: string[] = []
      if (s.note) reserves.push('LEGI porte une note sur cette version ; son texte n’est pas dans le dépôt.')
      const lies = s.renvois
      const renvois = (segments ?? []).flatMap((g) =>
        [...new Set(citationsLitterales(g.texte).flatMap(articlesNommes))].map((texte) => ({
          segment: g.id,
          texte,
          cibles: lies ? (lies.find((r) => r.segment === g.id && r.texte === texte)?.cibles ?? null) : null,
        })),
      )
      articles.set(s.legiarti, {
        volet,
        origine: nom,
        legiarti: s.legiarti,
        code: code ?? '',
        num: s.num,
        date_debut: s.date_debut,
        date_fin: s.date_fin,
        sha256,
        html: s.html,
        segments: segments ?? [],
        renvois,
        reserves,
      })
    }
  }
  const liste = [...articles.values()]
  for (const d of doubles(liste.map((a) => `${a.code}-${a.num}`))) defauts.push(`${d} : deux versions`)
  rejeterSi(defauts)
  const total = (l: ArticleLot[], f: (a: ArticleLot) => number) => l.reduce((n, a) => n + f(a), 0)
  for (const v of ['connu', 'fiscal'] as const) {
    const l = liste.filter((a) => a.volet === v)
    comptes[`articles_${v}`] = l.length
    comptes[`segments_${v}`] = total(l, (a) => a.segments.length)
    comptes[`renvois_${v}`] = total(l, (a) => a.renvois.length)
  }
  return {
    version: 1,
    origines: ORIGINES.map((o) => ({
      fichier: o.fichier,
      // Empreinte des articles repris, pas du fichier : un article ajouté à côté d'eux ne change pas le lot.
      sha256: sha256Hex(
        liste
          .filter((a) => a.origine === o.nom)
          .map((a) => [a.legiarti, a.sha256, a.date_debut, a.date_fin].join(' '))
          .join('\n'),
      ),
      articles: comptes[o.nom] ?? 0,
    })),
    comptes,
    doublons: doublons.sort(comparer),
    reserves: [
      'Les textes et les dates viennent de fichiers du dépôt épinglés avant cette épreuve. LEGI n’a pas été réinterrogé : rien ici ne dit que ces versions sont encore les dernières.',
      '`date_fin: null` : aucune fin connue lors du relevé. Une version peut avoir été remplacée depuis.',
      '`cibles: null` : le dépôt n’a pas résolu ce renvoi. Les renvois non littéraux (« le présent article ») ne sont pas relevés.',
    ],
    articles: liste,
  }
}

if (import.meta.main) {
  const [lot, chemin] = [extraire(), join(ICI, 'lot.json')]
  if (process.argv.includes('--verifier')) {
    if (readFileSync(chemin, 'utf8') !== `${ecrire(lot)}\n`)
      throw new Error('lot.json diffère de son extraction')
  } else enregistrer(chemin, lot)
  console.log(JSON.stringify(lot.comptes), 'doublons', lot.doublons.length)
  for (const a of lot.articles) for (const r of a.reserves) console.log(`${a.code} ${a.num} : ${r}`)
}
