#!/usr/bin/env bun
/**
 * Tirage déterministe de 100 traductions intégrées, figé dans `tirage.json` et `population.tsv`.
 *
 *   bun replications/audit-traductions/tirer.ts            # refait le tirage et le compare aux fichiers figés
 *   bun replications/audit-traductions/tirer.ts --figer    # écrit le tirage (refuse d'écraser un tirage figé)
 *
 * Unité : un titre `#… Article X|LEGIARTI…` d'un fichier `corpus/**\/*.catala_fr` hors `corpus/interfaces/`, dans
 * un fichier qui contient au moins un bloc ```catala. Un fichier qui traduit plusieurs articles compte autant
 * d'unités. La liste vient de l'arbre Git du commit nommé, jamais du dossier de travail.
 *
 * Tirage : les unités sont classées par SHA-256(« <commit>:<LEGIARTI> ») et les 100 premières sont retenues. Changer
 * une seule unité de la population ne déplace donc pas les autres.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'

export const TAILLE = 100
const RACINE = join(import.meta.dir, '../..')
const TIRAGE = join(import.meta.dir, 'tirage.json')
const POPULATION = join(import.meta.dir, 'population.tsv')

export interface Unite {
  legiarti: string
  fichier: string
}

export interface Tirage {
  commit: string
  graine: string
  methode: string
  population: { taille: number; fichiers: number; sha256: string }
  tires: (Unite & { rang: number; article: string; sha256: string })[]
}

const TITRE = /^#{1,6}\s+(.*)\|(LEGIARTI\d{12})\s*$/gm

/** Articles traduits par un fichier : titre et identifiant. */
export function titres(source: string): { article: string; legiarti: string }[] {
  if (!/```catala[ \t]*\n/.test(source)) return []
  return [...source.matchAll(TITRE)].map((m) => ({ article: (m[1] ?? '').trim(), legiarti: m[2] ?? '' }))
}

export const serialiser = (unites: Unite[]) =>
  `${unites.map((u) => `${u.legiarti}\t${u.fichier}`).join('\n')}\n`

export function deserialiser(tsv: string): Unite[] {
  return tsv
    .split('\n')
    .filter(Boolean)
    .map((ligne) => {
      const [legiarti = '', fichier = ''] = ligne.split('\t')
      return { legiarti, fichier }
    })
}

export function trier(unites: Unite[]): Unite[] {
  return [...unites].sort((a, b) => (`${a.legiarti}\t${a.fichier}` < `${b.legiarti}\t${b.fichier}` ? -1 : 1))
}

/** Les `taille` premières unités dans l'ordre des empreintes « graine:LEGIARTI ». */
export function tirer(population: Unite[], graine: string, taille = TAILLE): Unite[] {
  return population
    .map((unite) => ({ unite, cle: sha256Hex(`${graine}:${unite.legiarti}`) }))
    .sort((a, b) => (a.cle < b.cle ? -1 : 1))
    .slice(0, taille)
    .map((x) => x.unite)
}

function git(...args: string[]): string {
  const r = Bun.spawnSync(['git', '-c', 'core.quotePath=false', ...args], { cwd: RACINE })
  if (r.exitCode !== 0) throw new Error(`git ${args[0]} : ${r.stderr.toString().trim()}`)
  return r.stdout.toString()
}

/** Fichiers de `corpus/` au commit donné, lus en une seule passe de `git archive`. */
export async function arbreAu(commit: string, motif: string): Promise<Map<string, string>> {
  const archive = Bun.spawnSync(['git', 'archive', '--format=tar', commit, 'corpus'], { cwd: RACINE })
  if (archive.exitCode !== 0) throw new Error(`git archive : ${archive.stderr.toString().trim()}`)
  const fichiers = new Map<string, string>()
  for (const [chemin, fichier] of await new Bun.Archive(archive.stdout).files(motif))
    fichiers.set(chemin, await fichier.text())
  return fichiers
}

export async function calculer(commit: string): Promise<{ population: Unite[]; tirage: Tirage }> {
  const sources = await arbreAu(commit, 'corpus/**/*.catala_fr')
  const population = trier(
    [...sources]
      .filter(([fichier]) => !fichier.startsWith('corpus/interfaces/'))
      .flatMap(([fichier, source]) => titres(source).map(({ legiarti }) => ({ legiarti, fichier }))),
  )
  const uniques = new Set(population.map((u) => u.legiarti))
  if (uniques.size !== population.length) throw new Error('un LEGIARTI est traduit deux fois')
  const tires = tirer(population, commit).map((u, i) => {
    const source = sources.get(u.fichier) ?? ''
    const article = titres(source).find((t) => t.legiarti === u.legiarti)?.article ?? ''
    return { rang: i + 1, ...u, article, sha256: sha256Hex(source) }
  })
  return {
    population,
    tirage: {
      commit,
      graine: commit,
      methode: `${TAILLE} plus petites empreintes SHA-256("<graine>:<LEGIARTI>") de la population`,
      population: {
        taille: population.length,
        fichiers: new Set(population.map((u) => u.fichier)).size,
        sha256: sha256Hex(serialiser(population)),
      },
      tires,
    },
  }
}

export const lireTirage = (): Tirage => JSON.parse(readFileSync(TIRAGE, 'utf8'))
export const lirePopulation = (): string => readFileSync(POPULATION, 'utf8')

if (import.meta.main) {
  if (process.argv.includes('--figer')) {
    if (existsSync(TIRAGE)) throw new Error('tirage.json existe déjà : un tirage figé ne se refait pas')
    const { population, tirage } = await calculer(git('rev-parse', 'HEAD').trim())
    writeFileSync(POPULATION, serialiser(population))
    writeFileSync(TIRAGE, `${JSON.stringify(tirage, null, 2)}\n`)
    console.log(`${tirage.tires.length} tirées sur ${tirage.population.taille}, commit ${tirage.commit}`)
  } else {
    const fige = lireTirage()
    const { population, tirage } = await calculer(fige.commit)
    const identique =
      serialiser(population) === lirePopulation() && JSON.stringify(tirage) === JSON.stringify(fige)
    console.log(identique ? 'Tirage identique au tirage figé.' : 'ÉCART avec le tirage figé.')
    process.exitCode = identique ? 0 : 1
  }
}
