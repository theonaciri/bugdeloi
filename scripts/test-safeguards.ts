#!/usr/bin/env bun
/**
 * Mutation des garde-fous du corpus : chaque mutant altère une copie temporaire de `corpus/`, puis
 * le contrôle réel (`check-corpus-pr.ts`, ou `check-oracles.ts` pour une valeur d'oracle) doit la
 * rejeter. Le dépôt n'est jamais modifié. Un compte, pas une probabilité.
 *
 * Rejeu : `bun scripts/test-safeguards.ts`.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { availableParallelism, tmpdir } from 'node:os'
import { basename, join, resolve } from 'node:path'
import { runOracleChecks } from './check-oracles.ts'

const root = resolve(import.meta.dir, '..')

export type Family = 'citation' | 'constante' | 'assertion' | 'oracle'

export interface Mutant {
  id: string
  family: Family
  file: string
  /** Fichier muté, ou `null` si le fichier ne se prête pas à cette altération. */
  mutate: (raw: string) => string | null
  check: 'corpus' | 'oracles'
  /** Motif attendu dans le message de rejet : un rejet pour une autre cause ne compte pas. */
  expect: RegExp
}

/** Un caractère changé dans le texte officiel de l'article, hors code et titres. */
export function alterCitation(raw: string): string | null {
  let inCode = false
  let underArticle = false
  const lines = raw.split('\n')
  for (const [i, line] of lines.entries()) {
    if (line.startsWith('```')) inCode = !inCode
    else if (!inCode && /^#{1,6}\s.*\|LEGIARTI\d+\s*$/.test(line)) underArticle = true
    else if (!inCode && underArticle && /^[^#>\s]/.test(line) && line.length > 40) {
      const at = line.slice(20).search(/[a-z]/) + 20
      if (at < 20) continue
      lines[i] = `${line.slice(0, at)}${line[at] === 'x' ? 'y' : 'x'}${line.slice(at + 1)}`
      return lines.join('\n')
    }
  }
  return null
}

/** Retire les commentaires de citation des trois lignes qui couvrent la première constante. */
export function removeCitation(raw: string): string | null {
  const lines = raw.split('\n')
  let inCode = false
  let inTest = false
  for (const [i, line] of lines.entries()) {
    if (line.startsWith('```')) inCode = line.startsWith('```catala')
    else if (/^#\[test\]/.test(line)) inTest = true
    else if (inCode && /^(déclaration\s+)?champ d'application\s+(?!Test)/.test(line)) inTest = false
    if (!inCode || inTest) continue
    const code = line.replace(/#.*/, '')
    if (!/(?<![\p{L}\p{N}_])\d/u.test(code) || /^\s*(entrée|résultat|interne|contexte|donnée)\b/.test(code))
      continue
    for (let j = Math.max(0, i - 3); j <= i; j++) {
      lines[j] = (lines[j] ?? '').replace(/#(?!\[).*/, '')
    }
    return lines.join('\n')
  }
  return null
}

/** Retire les assertions d'un seul champ d'application `#[test]` ; les autres gardent les leurs. */
export function removeAssertions(raw: string): string | null {
  const name = /#\[test\]\s*\ndéclaration champ d'application\s+([^\s:]+)\s*:/.exec(raw)?.[1]
  if (!name) return null
  const lines = raw.split('\n')
  let inside = false
  let skipping = -1
  let removed = 0
  const kept = lines.filter((line) => {
    if (line.startsWith("champ d'application ")) inside = line.slice(20).split(/[\s:]/)[0] === name
    else if (/^(```|déclaration\s|#\[)/.test(line)) inside = false
    const indent = line.search(/\S/)
    // Une assertion peut se poursuivre sur des lignes plus indentées.
    if (skipping >= 0 && indent > skipping) return false
    skipping = -1
    if (!inside || !/^\s*assertion\b/.test(line)) return true
    skipping = indent
    removed++
    return false
  })
  return removed ? kept.join('\n') : null
}

const WITH_SHEET = ['cgi/livre1/partie1/titre1/chapitre1/section1/ii/article_11.catala_fr']
const NO_SHEET = [
  'cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr',
  'cgi/livre1/partie1/titre2/chapitre1/section5/i/a/article_278.catala_fr',
  'css/decrets-simples/livre8/titre4/chapitre6/article_d846-1.catala_fr',
]

/**
 * Une traduction qui cite une fiche dépassée est refusée dès qu'elle change, avant que son texte soit comparé. L'altérer
 * n'éprouve donc pas la comparaison du texte : l'échantillon l'écarte.
 */
export function suitSaFiche(raw: string, fiches: string[]): boolean {
  const id = /\|(LEGIARTI\d+)\s*$/m.exec(raw)?.[1]
  const cite = Number(/Interface `[^`]+@v(\d+)`/.exec(raw)?.[1] ?? 1)
  const versions = fiches.flatMap((f) => {
    const v = /^(LEGIARTI\d+)(?:\.v(\d+))?\.md$/.exec(f)
    return v?.[1] === id ? [Number(v?.[2] ?? 1)] : []
  })
  return versions.every((v) => v <= cite)
}

function corpusMutants(corpus: string): Mutant[] {
  const fiches = Array.from(new Bun.Glob('*.md').scanSync({ cwd: join(corpus, 'analyses') }))
  const parArticle = new Map<string, string[]>()
  for (const f of fiches) {
    const id = f.split('.')[0] as string
    parArticle.set(id, [...(parArticle.get(id) ?? []), f])
  }
  const files = Array.from(new Bun.Glob('**/*.catala_fr').scanSync({ cwd: corpus }))
    .filter((f) => !f.startsWith('interfaces/'))
    .sort()
  const read = (f: string) => readFileSync(join(corpus, f), 'utf8')
  // Échantillon déterministe réparti sur le corpus, plus des fichiers nommés (avec et sans fiche).
  const sample = (count: number, mutate: (raw: string) => string | null) => {
    const usable = files.filter((f) => {
      const raw = read(f)
      const id = /\|(LEGIARTI\d+)\s*$/m.exec(raw)?.[1] ?? ''
      return mutate(raw) !== null && suitSaFiche(raw, parArticle.get(id) ?? [])
    })
    return Array.from({ length: count }, (_, i) => usable[Math.floor((i * usable.length) / count)] as string)
  }
  const family = (
    name: Family,
    mutate: (raw: string) => string | null,
    named: string[],
    expect: RegExp,
  ): Mutant[] =>
    [...new Set([...named, ...sample(8, mutate)])].map((file) => ({
      id: `${name}:${file}`,
      family: name,
      file,
      mutate,
      check: 'corpus',
      expect,
    }))
  return [
    ...family('citation', alterCitation, [...WITH_SHEET, ...NO_SHEET], /N2 ECHEC\].*(texte|diffère)/s),
    ...family('constante', removeCitation, NO_SHEET.slice(0, 1), /constante sans citation/),
    ...family('assertion', removeAssertions, NO_SHEET.slice(0, 1), /assertion/),
  ]
}

const oracleSuite = 'oracles/noyau_ir/openfisca_ir_2026.yaml'

function oracleMutants(): Mutant[] {
  const replace = (from: RegExp, to: (m: string) => string) => (raw: string) =>
    from.test(raw) ? raw.replace(from, to) : null
  return [
    {
      id: 'oracle:valeur-attendue',
      family: 'oracle',
      file: oracleSuite,
      // Premier montant attendu non nul, augmenté de 1 €.
      mutate: (raw) => {
        const found = /(impôt_mis_en_recouvrement: ")([1-9][\d ]*)( €")/.exec(raw)
        if (!found?.[2]) return null
        const value = Number(found[2].replace(/\s/g, '')) + 1
        return raw.replace(found[0], `${found[1]}${value}${found[3]}`)
      },
      check: 'oracles',
      expect: /clerk test sur les oracles a échoué/,
    },
    {
      id: 'oracle:nom-de-sortie',
      family: 'oracle',
      file: oracleSuite,
      mutate: replace(/impôt_mis_en_recouvrement:/, () => 'impôt_recouvre:'),
      check: 'corpus',
      expect: /N3 ORACLE/,
    },
    {
      id: 'oracle:interface',
      family: 'oracle',
      file: oracleSuite,
      mutate: replace(/interface: \S+/, () => 'interface: CalculImpotRevenu@v9'),
      check: 'corpus',
      expect: /N3 ORACLE/,
    },
    {
      id: 'oracle:source-retiree',
      family: 'oracle',
      file: oracleSuite,
      mutate: replace(/\n {4}kind: \S+/, () => ''),
      check: 'corpus',
      expect: /N3 ORACLE/,
    },
  ]
}

/** Copie de travail : le corpus et les rapports que les dossiers N4 référencent. */
function copyTree(target: string) {
  cpSync(join(root, 'corpus'), join(target, 'corpus'), { recursive: true })
  mkdirSync(join(target, 'replications'))
  for (const dir of ['c0.6', 'c0.10-dgfip', 'n4']) {
    cpSync(join(root, 'replications', dir), join(target, 'replications', dir), {
      recursive: true,
      filter: (source) => !['node_modules', '__pycache__'].includes(basename(source)),
    })
  }
}

/** Fixe une base Git réelle pour la copie jetable : le témoin doit passer le même contrôle qu’en CI. */
function snapshotBaseline(tree: string) {
  function git(...args: string[]): string {
    const result = Bun.spawnSync(['git', ...args], { cwd: tree })
    if (result.exitCode !== 0) throw new Error(result.stderr.toString().trim() || args.join(' '))
    return result.stdout.toString().trim()
  }
  git('init', '--quiet')
  // Le ménage automatique tourne en arrière-plan et déplace des objets pendant que ce dépôt est copié.
  git('config', 'gc.auto', '0')
  git('config', 'maintenance.auto', 'false')
  // Les objets du dépôt sont lus sur place, jamais écrits : seul un fichier non commité est encore stocké dans la copie.
  // Sans cela, `git add` compresse chaque fichier du corpus, et chaque double recopie ces milliers d'objets.
  const objects = Bun.spawnSync(['git', 'rev-parse', '--git-path', 'objects'], { cwd: root })
  if (objects.exitCode === 0)
    writeFileSync(
      join(tree, '.git/objects/info/alternates'),
      `${resolve(root, objects.stdout.toString().trim())}\n`,
    )
  git('add', '--', 'corpus')
  git(
    '-c',
    'user.name=Corpus tests',
    '-c',
    'user.email=tests@example.invalid',
    'commit',
    '--quiet',
    '-m',
    'Témoin',
  )
  return git('rev-parse', '--verify', 'HEAD')
}

/** Double exact d'une copie préparée. `cp` évite de recopier des milliers de fichiers un par un en JavaScript. */
async function duplicate(source: string, target: string) {
  const run = Bun.spawn(['cp', '-R', `${source}/.`, target], { stdout: 'ignore', stderr: 'pipe' })
  const [err, code] = await Promise.all([new Response(run.stderr).text(), run.exited])
  if (code !== 0) throw new Error(`Copie de travail incomplète (code ${code}).\n${err}`)
}

async function runCheck(check: Mutant['check'], tree: string, base: string) {
  if (check === 'oracles') {
    const result = await runOracleChecks(join(tree, 'corpus'))
    return { rejected: !result.ok, output: result.errors.join('\n') }
  }
  const run = Bun.spawn([process.execPath, join(root, 'scripts/check-corpus-pr.ts'), '--base', base], {
    cwd: tree,
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [out, err, code] = await Promise.all([
    new Response(run.stdout).text(),
    new Response(run.stderr).text(),
    run.exited,
  ])
  return { rejected: code !== 0, output: `${out}${err}` }
}

/** Lignes du rapport qui nomment ce fichier : un refus dû à un autre mutant ne compte pas pour celui-ci. */
const linesAbout = (output: string, file: string) =>
  output
    .split('\n')
    .filter((line) => line.includes(file))
    .join('\n')

/**
 * Vagues de mutants qui touchent des fichiers différents : un seul passage les juge tous. Le premier mutant de chaque famille
 * passe seul, pour établir qu'il suffit à faire échouer le contrôle.
 */
export function waves(mutants: Mutant[]): Mutant[][] {
  const seen = new Set<string>()
  const alone: Mutant[][] = []
  const shared: Mutant[][] = []
  for (const mutant of mutants) {
    // Les messages d'oracle ne nomment pas tous leur fichier : ces mutants restent seuls.
    if (!seen.has(mutant.family) || mutant.family === 'oracle' || mutant.check !== 'corpus') {
      seen.add(mutant.family)
      alone.push([mutant])
      continue
    }
    const wave = shared.find((w) => w.every((m) => m.file !== mutant.file))
    if (wave) wave.push(mutant)
    else shared.push([mutant])
  }
  return [...alone, ...shared]
}

/** `withSandbox: false` écarte les mutants qui exigent l'image Catala (CI sans Podman ARM64). */
export async function testSafeguards({
  withSandbox,
  copies = Math.min(4, availableParallelism()),
  extra = [],
}: {
  withSandbox: boolean
  copies?: number
  /** Mutants ajoutés par un test, pour vérifier qu'un survivant est bien vu. */
  extra?: Mutant[]
}) {
  // Chaque passage relit tout le corpus : les vagues se partagent plusieurs copies.
  const trees = Array.from({ length: Math.max(1, copies) }, () =>
    mkdtempSync(join(tmpdir(), 'bdl-safeguards-')),
  )
  try {
    // Une seule copie est préparée, dépôt Git compris ; les autres en sont des doubles exacts.
    const [first, ...others] = trees as [string, ...string[]]
    copyTree(first)
    const base = snapshotBaseline(first)
    const all = [...corpusMutants(join(first, 'corpus')), ...oracleMutants(), ...extra]
    const mutants = all.filter((m) => withSandbox || m.check === 'corpus')
    // Attendre toutes les copies avant de lever : aucune ne doit être supprimée pendant qu'elle s'écrit.
    const copied = await Promise.allSettled(others.map((tree) => duplicate(first, tree)))
    const incomplete = copied.find((r) => r.status === 'rejected')
    if (incomplete) throw incomplete.reason
    const control = await runCheck('corpus', first, base)
    if (control.rejected) throw new Error(`Témoin rejeté sans mutation :\n${control.output}`)
    if (withSandbox) {
      const oracles = await runCheck('oracles', first, base)
      if (oracles.rejected) throw new Error(`Témoin d'oracle rejeté sans mutation :\n${oracles.output}`)
    }
    const survivors: string[] = []
    const queue = waves(mutants)
    let tried = 0
    const settled = await Promise.allSettled(
      trees.map(async (tree) => {
        for (let wave = queue.shift(); wave; wave = queue.shift()) {
          const originals = new Map<string, string>()
          try {
            for (const mutant of wave) {
              const path = join(tree, 'corpus', mutant.file)
              const original = readFileSync(path, 'utf8')
              const altered = mutant.mutate(original)
              if (altered === null || altered === original)
                throw new Error(`Mutant sans effet : ${mutant.id}.`)
              originals.set(path, original)
              writeFileSync(path, altered)
            }
            const { rejected, output } = await runCheck((wave[0] as Mutant).check, tree, base)
            for (const mutant of wave) {
              const report = wave.length === 1 ? output : linesAbout(output, mutant.file)
              if (!rejected || !mutant.expect.test(report)) survivors.push(mutant.id)
              tried++
            }
          } finally {
            for (const [path, original] of originals) writeFileSync(path, original)
          }
        }
      }),
    )
    // Attendre toutes les copies avant de lever : aucune ne doit être supprimée pendant qu'un contrôle la lit.
    const failed = settled.find((r) => r.status === 'rejected')
    if (failed) throw failed.reason
    if (tried !== mutants.length) throw new Error(`${tried} mutants essayés sur ${mutants.length}.`)
    return {
      total: mutants.length,
      rejected: mutants.length - survivors.length,
      skipped: all.length - mutants.length,
      survivors: survivors.sort(),
    }
  } finally {
    await Promise.all(trees.map((tree) => rm(tree, { recursive: true, force: true })))
  }
}

if (import.meta.main) {
  const { resolveSandboxImage } = await import('../packages/runner/src/index.ts')
  const withSandbox = await resolveSandboxImage().then(
    () => true,
    () => false,
  )
  const result = await testSafeguards({ withSandbox })
  console.log(
    `${result.rejected}/${result.total} mutants rejetés${result.skipped ? `, ${result.skipped} non exécuté(s) (image Catala absente)` : ''}.`,
  )
  for (const id of result.survivors) console.log(`  survivant : ${id}`)
  if (result.survivors.length) process.exitCode = 1
}
