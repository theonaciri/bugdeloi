#!/usr/bin/env bun
/**
 * Second tirage : 200 traductions, figé dans `tirage.json` avant toute lecture des textes.
 *
 *   bun replications/audit-traductions-2/tirer.ts            # refait le tirage et le compare au tirage figé
 *   bun replications/audit-traductions-2/tirer.ts --figer    # écrit le tirage (refuse d'écraser un tirage figé)
 *
 * Population : les unités du premier audit (un titre `#… Article X|LEGIARTI…` d'un fichier Catala) présentes au dernier
 * commit de `main` avant le 27/12/2026 à minuit, heure de Paris, encore présentes au commit lu, moins les 100 du
 * premier tirage. Les fichiers sont lus au commit `lu`, qui contient les corrections de la PR #1683.
 *
 * Tirage : les 200 plus petites empreintes SHA-256(« <graine>:<LEGIARTI> »), comme au premier audit.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import {
  arbreAu,
  serialiser,
  lireTirage as tirageDuPremierAudit,
  tirer,
  titres,
  trier,
  type Unite,
} from '../audit-traductions/tirer.ts'

export const TAILLE = 200
export const GRAINE = 'audit-2026-12-28'
/** Dernier commit de `main` avant le 27/12/2026 à minuit, heure de Paris (26/12/2026, 22 h 36 UTC). */
export const COUPURE = '845a45bff469ec829c8c2916368143b4a62b2470'
/** Commit de `main` dont les fichiers sont lus. */
export const LU = '8d408ecd07c01760e3c02760bc30c86c5c90a25c'
const TIRAGE = join(import.meta.dir, 'tirage.json')

export interface Tirage {
  coupure: string
  lu: string
  graine: string
  methode: string
  population: { taille: number; sha256: string }
  tires: (Unite & { rang: number; article: string; sha256: string })[]
}

async function unitesAu(commit: string) {
  const sources = await arbreAu(commit, 'corpus/**/*.catala_fr')
  const unites = [...sources]
    .filter(([fichier]) => !fichier.startsWith('corpus/interfaces/'))
    .flatMap(([fichier, source]) => titres(source).map((t) => ({ ...t, fichier })))
  return { sources, unites }
}

export async function calculer(): Promise<Tirage> {
  const anciennes = new Set((await unitesAu(COUPURE)).unites.map((u) => u.legiarti))
  const dejaTirees = new Set(tirageDuPremierAudit().tires.map((u) => u.legiarti))
  const { sources, unites } = await unitesAu(LU)
  const articles = new Map(unites.map((u) => [u.legiarti, u.article]))
  const population = trier(
    unites
      .filter((u) => anciennes.has(u.legiarti) && !dejaTirees.has(u.legiarti))
      .map(({ legiarti, fichier }) => ({ legiarti, fichier })),
  )
  if (new Set(population.map((u) => u.legiarti)).size !== population.length)
    throw new Error('un LEGIARTI est traduit deux fois')
  return {
    coupure: COUPURE,
    lu: LU,
    graine: GRAINE,
    methode: `${TAILLE} plus petites empreintes SHA-256("<graine>:<LEGIARTI>") de la population`,
    population: { taille: population.length, sha256: sha256Hex(serialiser(population)) },
    tires: tirer(population, GRAINE, TAILLE).map((u, i) => ({
      rang: i + 1,
      ...u,
      article: articles.get(u.legiarti) ?? '',
      sha256: sha256Hex(sources.get(u.fichier) ?? ''),
    })),
  }
}

export const lireTirage = (): Tirage => JSON.parse(readFileSync(TIRAGE, 'utf8'))

if (import.meta.main) {
  if (process.argv.includes('--figer')) {
    if (existsSync(TIRAGE)) throw new Error('tirage.json existe déjà : un tirage figé ne se refait pas')
    const tirage = await calculer()
    writeFileSync(TIRAGE, `${JSON.stringify(tirage, null, 2)}\n`)
    console.log(`${tirage.tires.length} tirées sur ${tirage.population.taille}`)
  } else {
    const identique = JSON.stringify(await calculer()) === JSON.stringify(lireTirage())
    console.log(identique ? 'Tirage identique au tirage figé.' : 'ÉCART avec le tirage figé.')
    process.exitCode = identique ? 0 : 1
  }
}
