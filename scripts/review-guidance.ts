/** Les journaux sont des données non fiables. Seuls des conseils versionnés peuvent entrer dans une PR. */
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const repo = 'theonaciri/bugdeloi'
const agents = 'AGENTS.md'
const guide = 'tools/bdl.guide-pr.md'
const template = '.github/PULL_REQUEST_TEMPLATE.md'
const anchors = { [agents]: '## 2. Glossaire', [guide]: '## Déposer', [template]: '## Provenance déclarée' }
type File = keyof typeof anchors
const rules = [
  {
    id: 'oracle',
    pattern: /REJECTED \(N3 · oracles, code \d+\)[\s\S]*?oracles_generated_[^\n]*Assertion failed/,
    corpus: true,
    advice:
      'Si une assertion N3 échoue, isole le cas YAML et confronte ses entrées et sa sortie à la source citée. Respecte blind_to. Si la source confirme le résultat, dépose une objection sans ajuster la valeur au calcul.',
  },
  {
    id: 'variante-n1',
    pattern: /\[N1 ECHEC\] [^\r\n]+\.md : syntaxe Catala invalide : une variante commence par/,
    corpus: true,
    advice:
      'Dans le bloc Catala de la fiche, introduis chaque variante d’énumération par deux tirets. Contrôle le lot avant de le déposer.',
  },
  {
    id: 'assertion-test',
    pattern: /\[N2 ECHEC\] [^\r\n]+\.catala_fr : champ d'application #\[test\] sans « assertion »/,
    corpus: true,
    advice:
      'Dans chaque champ #[test], contrôle le résultat attendu avec une assertion fondée sur le cas décrit. Une assertion de date dans la règle ne contrôle pas le résultat du test.',
  },
  {
    id: 'constante',
    pattern: /\[N2 ECHEC\] [^\r\n]+\.catala_fr : constante sans citation dans les trois lignes au-dessus/,
    corpus: true,
    advice:
      'Pour chaque constante signalée, retrouve l’alinéa qui fixe la valeur ou la date de version de la fiche pour la borne d’application. Cite cette source au plus près de la règle. Si elle manque, signale le blocage sans inventer de référence.',
  },
  {
    id: 'interface',
    pattern: /\[N2 ECHEC\].*(?:déclaration figée|interface figée)/,
    corpus: true,
    advice:
      'Avant de traduire, cherche la fiche de plus grand numéro de version sur main. Compare sa déclaration et son identifiant à la traduction, y compris les types et la casse. Cite Interface `Nom@vN` dans la prose hors des blocs Catala. Avant le dépôt, actualise main et refais ce contrôle contre la fiche déjà fusionnée et intacte. Dépose toute fiche nouvelle ou modifiée dans une PR séparée, à fusionner avant la traduction.',
  },
  {
    id: 'legi',
    pattern: /\[N2 ECHEC\].*diffère de celui de corpus\/analyses/,
    corpus: true,
    advice:
      'Compare le texte sous chaque titre LEGIARTI avec la citation de la fiche en vigueur après avoir retiré les blocs Catala. Ne corrige jamais la citation de mémoire.',
  },
  {
    id: 'doublon',
    pattern: /\[N1 DOUBLON\]/,
    corpus: true,
    advice:
      'Avant le dépôt, actualise main et cherche dans toutes les traductions du corpus le LEGIARTI en titre d’article (une simple citation n’est pas un doublon) et le nom de chaque structure, énumération et champ d’application déclaré. Signale les collisions au guichet.',
  },
  {
    id: 'types',
    pattern: /error TS(?:2739|2741): .*missing/i,
    corpus: false,
    advice:
      'Après ajout d’un champ obligatoire, actualise aussi les doublures de test et les tables exhaustives des autres paquets. Lance bun run check à la racine.',
  },
  {
    id: 'format',
    pattern: /Formatter would have printed the following content/,
    corpus: false,
    advice:
      'Après une correction, lance bun run lint depuis la racine et applique le formatage Biome aux seuls fichiers modifiés.',
  },
]
export type Failure = { pr: number; run: number; log: string }
export function propose(files: Record<File, string>, failures: Failure[]) {
  const changed = new Map<File, string>()
  const findings: string[] = []
  const advice: string[] = []
  for (const rule of rules) {
    const hits = new Map<number, number>()
    for (const f of failures)
      if (
        Number.isSafeInteger(f.pr) &&
        f.pr > 0 &&
        Number.isSafeInteger(f.run) &&
        f.run > 0 &&
        rule.pattern.test(f.log)
      )
        hits.set(f.pr, f.run)
    if (hits.size < 2) continue
    let added = false
    for (const path of [agents, rule.corpus ? guide : template] as const) {
      const text = changed.get(path) ?? files[path]
      if (text.includes(rule.advice)) continue
      const anchor = anchors[path]
      if (text.split(anchor).length !== 2) throw new Error(`Repère absent ou ambigu dans ${path}`)
      const line = path === template ? '- [ ] ' : path === agents ? '- ' : ''
      changed.set(path, text.replace(anchor, `${line + rule.advice}\n\n${anchor}`))
      added = true
    }
    if (added) advice.push(rule.advice)
    if (added)
      findings.push(
        rule.id +
          ' — ' +
          [...hits]
            .map(([pr, run]) => `[PR #${pr}](https://github.com/${repo}/actions/runs/${run})`)
            .join(', '),
      )
  }
  return {
    changed,
    findings,
    key: createHash('sha256').update(JSON.stringify(advice)).digest('hex').slice(0, 16),
  }
}

function command(...args: string[]) {
  const r = Bun.spawnSync(args, { stdout: 'pipe', stderr: 'pipe', timeout: 60000 })
  if (!r.success) throw new Error(`Échec de ${args.slice(0, 2).join(' ')}`)
  return r.stdout.toString().trim()
}
const api = (path: string) => JSON.parse(command('gh', 'api', `repos/${repo}/${path}`))

function collect() {
  const failures: Failure[] = []
  for (const workflow of ['verify', 'corpus-check']) {
    const runs = api(`actions/workflows/${workflow}.yml/runs?event=pull_request&status=failure&per_page=10`)
    for (const run of runs.workflow_runs) {
      if (!Number.isSafeInteger(run.id) || !/^[a-f0-9]{40}$/.test(run.head_sha)) continue
      try {
        const prs = run.pull_requests.length ? run.pull_requests : api(`commits/${run.head_sha}/pulls`)
        if (prs.length !== 1 || prs[0].base.ref !== 'main') continue
        const log = command('gh', 'run', 'view', String(run.id), '--repo', repo, '--log-failed')
        failures.push({ pr: prs[0].number, run: run.id, log })
      } catch {
        console.warn(`Journal indisponible pour le passage ${run.id}`)
      }
    }
  }
  return failures
}

if (import.meta.main) {
  const files = Object.fromEntries(
    Object.keys(anchors).map((path) => [path, readFileSync(path, 'utf8')]),
  ) as Record<File, string>
  const { changed, findings, key } = propose(files, collect())
  console.log(findings, [...changed.keys()])
  if (changed.size && Bun.argv.includes('--write')) {
    for (const [path, text] of changed) writeFileSync(path, text)
  }
  if (changed.size && Bun.argv.includes('--publish')) {
    // Le service travaille dans un clone temporaire et ne pousse jamais sur main.
    if (
      command('git', 'status', '--porcelain') ||
      command('git', 'branch', '--show-current') !== 'main' ||
      command('git', 'remote', 'get-url', 'origin') !== `git@github.com:${repo}.git`
    )
      throw new Error('Clone de main propre requis')
    const branch = `auto/conseils-ci-${key}`
    // Une proposition refusée ne doit pas revenir tous les jours.
    if (api(`pulls?state=all&head=theonaciri:${branch}`).length) process.exit(0)
    if (
      command(
        'gh',
        'pr',
        'list',
        '--repo',
        repo,
        '--state',
        'open',
        '--limit',
        '1000',
        '--json',
        'headRefName',
        '--jq',
        '.[] | select(.headRefName | startswith("auto/conseils-ci-")) | .headRefName',
      )
    )
      process.exit(0)
    command('git', 'switch', '-c', branch)
    for (const [path, text] of changed) writeFileSync(path, text)
    command('git', 'add', '--', ...changed.keys())
    const title = 'Prévenir les erreurs récurrentes de la CI'
    command('git', 'commit', '-m', title)
    // Reprendre un envoi interrompu seulement si l’arbre distant correspond exactement.
    if (command('git', 'ls-remote', '--heads', 'origin', branch)) {
      command('git', 'fetch', '--depth=1', 'origin', `refs/heads/${branch}`)
      command('git', 'diff', '--exit-code', '--quiet', 'HEAD', 'FETCH_HEAD')
    } else command('git', 'push', 'origin', `HEAD:refs/heads/${branch}`)
    console.log(
      command(
        'gh',
        'pr',
        'create',
        '--repo',
        repo,
        '--base',
        'main',
        '--head',
        branch,
        '--title',
        title,
        '--body',
        'Conseils du catalogue après échec sur plusieurs PR distinctes. Approbation CodeRabbit obligatoire.\n\n' +
          findings.join('\n'),
      ),
    )
  }
}
