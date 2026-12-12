#!/usr/bin/env bun
/**
 * Exécuteur générique N4 Éprouvé pour tout article `.catala_fr` du corpus.
 *
 * Usage :
 *   bun scripts/run-n4.ts inspect <LEGIARTI>
 *     Compile l'article en Python via `clerk build` dans le conteneur Catala 1.3.2 épinglé
 *     et affiche la signature Python générée (fonction, classes, champs, énumérations) ainsi
 *     que le bloc de règles Catala (pour préparer les mutations).
 *
 *   bun scripts/run-n4.ts run <LEGIARTI> <spec.py> [--slug <slug>]
 *     Exécute dans le conteneur Catala 1.3.2 sans réseau :
 *     1. `spec.run_differential(mod, rt)` (>= 10 000 cas, `thresholdCasesIncluded > 0`,
 *        `thresholdsTested` non vide, 0 divergence non expliquée) ;
 *     2. Tests témoins `clerk test` sur l'article non modifié ;
 *     3. `clerk typecheck` puis `clerk test` sur chaque mutant de `spec.MUTANTS` (score >= 80 %).
 *     Écrit (sans écraser un dossier existant afin de préserver les contre-exemples acceptés) :
 *       - `corpus/redteam/reports/<legiarti>.differential.json`
 *       - `corpus/redteam/reports/<legiarti>.mutation.json`
 *       - `corpus/redteam/<legiarti>.yaml`
 *     Puis contrôle le dossier avec `runN4Checks('corpus')`.
 *
 *   bun scripts/run-n4.ts replay <LEGIARTI> [spec.py | --update]
 *     Refait les mêmes contrôles pour un dossier déjà publié et échoue si les mesures diffèrent des rapports.
 *     N'écrit rien, sauf avec --update : les deux rapports, si les critères tiennent.
 */
import {
  closeSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runN4Checks } from './check-n4.ts'
import { detectEngineAndImage } from './lib/catala-image.ts'
import { buildPythonHarness } from './lib/catala-python.ts'
import { provenanceYaml } from './n4-provenance.ts'

const LEGIARTI_RE = /^LEGIARTI\d{12}$/

interface ArticleMatch {
  relPath: string
  articleNumber: string
  legiarti: string
  scopeName: string
  declaredModule: string | null
  source: string
}

interface DifferentialReport {
  totalCases: number
  thresholdCasesIncluded: number
  thresholdsTested: string[]
  divergences: number
  unexplainedDivergences: number
  seed: number
  samples: unknown[]
}

interface MutationReport {
  totalMutants: number
  killedMutants: number
  killScorePct: number
  details?: { id: string; description: string; killed: boolean }[]
}

function extractEuroThresholds(source: string): number[] {
  const testIdx = source.indexOf('#[test]')
  const rulePart = testIdx >= 0 ? source.slice(0, testIdx) : source
  const codeBlocks = [...rulePart.matchAll(/```catala\n([\s\S]*?)```/g)].map((m) => m[1] ?? '').join('\n')
  const seen = new Set<number>()
  for (const m of codeBlocks.matchAll(
    /(?<![\d,.])([-−])?(\d(?:[ \u00A0\u202F]?\d)*)(?![,\d])[ \u00A0\u202F]*€/g,
  )) {
    if (m[1]) continue
    const val = Number((m[2] ?? '').replace(/[ \u00A0\u202F]+/g, ''))
    if (Number.isInteger(val) && val > 0) seen.add(val)
  }
  return [...seen].sort((a, b) => a - b)
}

function findArticle(legiarti: string, corpusDir = 'corpus'): ArticleMatch {
  const files = Array.from(new Bun.Glob('**/*.catala_fr').scanSync({ cwd: corpusDir })).sort()
  for (const rel of files) {
    const raw = readFileSync(join(corpusDir, rel), 'utf8')
    const header = new RegExp(`^####\\s+Article\\s+([^|\\n]+)\\|${legiarti}\\b`, 'm').exec(raw)
    if (!header?.[1]) continue
    const scopeMatch = /déclaration\s+champ d'application\s+([^\s:]+)\s*:/m.exec(raw)
    if (!scopeMatch?.[1]) {
      throw new Error(`Aucun champ d'application trouvé dans corpus/${rel}.`)
    }
    const firstLines = raw.split('\n').slice(0, 8).join('\n')
    const modMatch = /^>\s*Module\s+([A-Za-z0-9_]+)/m.exec(firstLines)
    return {
      relPath: rel,
      articleNumber: header[1].trim(),
      legiarti,
      scopeName: scopeMatch[1].trim(),
      declaredModule: modMatch?.[1] ?? null,
      source: raw,
    }
  }
  throw new Error(`Article ${legiarti} introuvable dans ${corpusDir}/**/*.catala_fr.`)
}

async function runInspect(article: ArticleMatch) {
  const { engine, image } = await detectEngineAndImage()
  const modName = article.declaredModule ?? `N4_${article.legiarti}`
  const script = `${buildPythonHarness(article.relPath, modName, article.declaredModule !== null)}
info = {"module": "${modName}", "functions": [], "structs": {}, "enums": {}}
for name, obj in inspect.getmembers(mod):
    if name.startswith('_'):
        continue
    if inspect.isfunction(obj) and obj.__module__ == mod.__name__:
        sig = str(inspect.signature(obj))
        info["functions"].append({"name": name, "signature": sig})
    elif inspect.isclass(obj) and obj.__module__ == mod.__name__:
        if hasattr(obj, 'Code'):
            info["enums"][name] = [c.name for c in obj.Code]
        elif hasattr(obj, 'fields'):
            info["structs"][name] = dict(obj.fields)
print(json.dumps(info, indent=2, ensure_ascii=False))
`
  const proc = Bun.spawnSync(
    [
      engine,
      'run',
      '-i',
      '--rm',
      '--network=none',
      '-v',
      `${resolve('corpus')}:/corpus:ro`,
      '-w',
      '/tmp',
      image,
      'python3',
      '-',
    ],
    { stdin: Buffer.from(script), stdout: 'pipe', stderr: 'pipe' },
  )
  if (proc.exitCode !== 0) {
    console.error(proc.stderr.toString())
    process.exit(proc.exitCode ?? 1)
  }
  console.log(`Article ${article.articleNumber} (${article.legiarti})`)
  console.log(`Fichier : corpus/${article.relPath}`)
  console.log(`Scope   : ${article.scopeName}`)
  console.log('\n--- Interface Python générée par Catala 1.3.2 ---')
  console.log(proc.stdout.toString().trim())
  console.log(
    '\nRappel runtime Python : constructeurs CatalaStruct en arguments nommés ; rt.Date((aaaa, mm, jj)), rt.Bool(b), rt.Money(centimes), rt.AssertionFailed.',
  )
  const testIdx = article.source.indexOf('#[test]')
  const rulePart = testIdx >= 0 ? article.source.slice(0, testIdx) : article.source
  console.log('\n--- Bloc de règles Catala (hors #[test]) ---')
  console.log(rulePart.trim())
}

/** Critères mécaniques d'un dossier N4 (AGENTS.md §4.1), communs à `run` et à `replay`. */
export function criteriaFailures(
  article: Pick<ArticleMatch, 'source'>,
  diff: DifferentialReport,
  mut: MutationReport,
): string[] {
  const failures: string[] = []
  if (diff.totalCases < 10_000 || diff.unexplainedDivergences !== 0) {
    failures.push(
      `Différentiel insuffisant : ${diff.totalCases} cas, ${diff.unexplainedDivergences} divergence(s) non expliquée(s).`,
    )
  }
  if (diff.thresholdCasesIncluded <= 0 || diff.thresholdsTested.length === 0) {
    failures.push(
      'Le rapport différentiel doit inclure des cas aux seuils/bornes (thresholdCasesIncluded > 0 et thresholdsTested non vide).',
    )
  }
  const joined = diff.thresholdsTested
    .join(' | ')
    .replace(/(?<=\d)[ \u00A0\u202F]+(?=\d)/g, '')
    .replace(/\s+/g, ' ')
  const hasToken = (n: number) => new RegExp(`(?<![\\d,.\\-−])${n}(?![\\d,.])`).test(joined)
  for (const threshold of extractEuroThresholds(article.source)) {
    const hasPm = new RegExp(
      `(?<![\\d,.\\-−])${threshold}(?![\\d,.])[\\s€]*(?:±|\\+/-)\\s*1(?![\\d,.])`,
    ).test(joined)
    if (!hasToken(threshold) || !(hasToken(threshold - 1) || hasPm) || !(hasToken(threshold + 1) || hasPm)) {
      failures.push(
        `Seuil monétaire ${threshold} € de l'article non couvert à −1 €, exact et +1 € dans thresholdsTested.`,
      )
    }
  }
  if (mut.killScorePct < 80) {
    failures.push(
      `Score de mutation insuffisant : ${mut.killedMutants}/${mut.totalMutants} (${mut.killScorePct} % < 80 %).`,
    )
  }
  return failures
}

/** Ce qu'un rejeu doit retrouver : graine, compteurs, seuils essayés, échantillons et sort de chaque mutant. */
export function measured(diff: DifferentialReport, mut: MutationReport): string {
  return JSON.stringify([
    diff.totalCases,
    diff.thresholdCasesIncluded,
    diff.thresholdsTested,
    diff.divergences,
    diff.unexplainedDivergences,
    diff.seed,
    diff.samples,
    mut.totalMutants,
    mut.killedMutants,
    (mut.details ?? []).map(({ id, description, killed }) => [id, description, killed]),
  ])
}

/** Lance le différentiel puis les mutations dans le conteneur. N'écrit rien dans le dépôt. */
async function measure(article: ArticleMatch, specPath: string) {
  if (!existsSync(specPath)) {
    throw new Error(`Fichier spec introuvable : ${specPath}`)
  }
  const { engine, image } = await detectEngineAndImage()
  const modName = article.declaredModule ?? `N4_${article.legiarti}`
  const diffScript = `${buildPythonHarness(article.relPath, modName, article.declaredModule !== null)}
import contextlib, importlib.util
spec_loader = importlib.util.spec_from_file_location('n4_spec', '/spec.py')
n4_spec = importlib.util.module_from_spec(spec_loader)

def _req_int(name, val):
    if isinstance(val, bool) or not isinstance(val, int):
        raise TypeError(f"{name} doit être un entier strict (reçu {val!r}).")
    return val

# Catala imprime les valeurs d'une assertion échouée sur stdout avant de lever rt.AssertionFailed.
# Redirige stdout vers stderr pendant le chargement et l'exécution de spec.py afin de réserver stdout au JSON.
with contextlib.redirect_stdout(sys.stderr):
    spec_loader.loader.exec_module(n4_spec)
    diff_raw = n4_spec.run_differential(mod, rt)

thresholds_tested = [str(x).strip() for x in diff_raw.get("thresholdsTested", []) if str(x).strip()]
if "divergences" in diff_raw:
    divergences = _req_int("divergences", diff_raw["divergences"])
    unexplained = _req_int("unexplainedDivergences", diff_raw.get("unexplainedDivergences", divergences))
elif "unexplainedDivergences" in diff_raw:
    unexplained = _req_int("unexplainedDivergences", diff_raw["unexplainedDivergences"])
    divergences = unexplained
else:
    raise KeyError("divergences ou unexplainedDivergences requis dans le retour de run_differential.")

diff_report = {
    "totalCases": _req_int("totalCases", diff_raw["totalCases"]),
    "thresholdCasesIncluded": _req_int("thresholdCasesIncluded", diff_raw.get("thresholdCasesIncluded", 0)),
    "thresholdsTested": thresholds_tested,
    "divergences": divergences,
    "unexplainedDivergences": unexplained,
    "samples": list(diff_raw.get("samples", [])),
    "seed": _req_int("seed", diff_raw.get("seed", getattr(n4_spec, "SEED", 20261203))),
    "note": diff_raw.get("note", "Un compte, pas une probabilité. Différentiel Catala 1.3.2 (cible Python) contre implémentation indépendante de l'article ${article.articleNumber} (${article.legiarti})."),
}
mutants = []
for m in list(getattr(n4_spec, "MUTANTS", [])):
    if isinstance(m, dict):
        mutants.append([str(m["id"]), str(m["description"]), str(m["old"]), str(m["new"])])
    else:
        a, b, c, d = m
        mutants.append([str(a), str(b), str(c), str(d)])
print(json.dumps({"diff": diff_report, "mutants": mutants, "translation": getattr(n4_spec, "TRANSLATION_FAMILY", None), "reference": getattr(n4_spec, "REFERENCE_FAMILY", None)}, indent=2, ensure_ascii=False))
`

  const diffProc = Bun.spawnSync(
    [
      engine,
      'run',
      '-i',
      '--rm',
      '--network=none',
      '-v',
      `${resolve('corpus')}:/corpus:ro`,
      '-v',
      `${resolve(specPath)}:/spec.py:ro`,
      // Modules communs aux spécifications (replications/n4/commun.py).
      '-v',
      `${resolve(specPath, '..')}:/n4lib:ro`,
      '-w',
      '/tmp',
      image,
      'python3',
      '-',
    ],
    { stdin: Buffer.from(diffScript), stdout: 'pipe', stderr: 'pipe' },
  )
  if (diffProc.exitCode !== 0) {
    console.error(diffProc.stderr.toString())
    process.exit(diffProc.exitCode ?? 1)
  }

  const diffOut = JSON.parse(diffProc.stdout.toString()) as {
    diff: DifferentialReport
    translation: unknown
    reference: unknown
    mutants: [string, string, string, string][]
  }

  const provenance = provenanceYaml(diffOut.translation, diffOut.reference)
  // Exécution isolée des tests témoins et des mutations (sans importer spec.py dans ce processus)
  const mutScript = `${buildPythonHarness(article.relPath, modName, article.declaredModule !== null)}
target_file = '${modName}.catala_fr'
base_run = subprocess.run(['clerk', 'test', '--color=never', target_file], cwd='/tmp/work', capture_output=True, text=True)
if base_run.returncode != 0:
    raise RuntimeError("Les tests témoins de l'article original échouent avant mutation :\\n" + base_run.stdout + base_run.stderr)

mutants = json.loads(${JSON.stringify(JSON.stringify(diffOut.mutants))})
if not mutants:
    raise RuntimeError("MUTANTS doit contenir au moins un mutant de règle Catala.")

details = []
killed = 0
for mid, desc, old, new in mutants:
    if old not in content:
        raise RuntimeError(f"Cible introuvable dans le source Catala pour le mutant {mid}: {old!r}")
    open(f'/tmp/work/{target_file}', 'w', encoding='utf-8').write(content.replace(old, new, 1))
    tc = subprocess.run(['clerk', 'typecheck', '--color=never', target_file], cwd='/tmp/work', capture_output=True, text=True)
    if tc.returncode != 0:
        raise RuntimeError(f"Le mutant {mid} ne compile/typecheck pas (ne peut pas compter comme tué) :\\n{tc.stdout}{tc.stderr}")
    mr = subprocess.run(['clerk', 'test', '--color=never', target_file], cwd='/tmp/work', capture_output=True, text=True)
    is_killed = mr.returncode != 0
    if is_killed:
        killed += 1
    details.append({"id": mid, "description": desc, "killed": is_killed, "killedBy": "clerk test" if is_killed else None})
open(f'/tmp/work/{target_file}', 'w', encoding='utf-8').write(content)

pct = round(100.0 * killed / len(mutants), 2)
mut_report = {
    "totalMutants": len(mutants),
    "killedMutants": killed,
    "survivedMutants": len(mutants) - killed,
    "killScorePct": pct,
    "thresholdN4Pct": 80,
    "meetsN4Threshold": pct >= 80,
    "note": "Un compte, pas une probabilité. Score de mutation sur les règles Catala de l'article ${article.articleNumber} (${article.legiarti}).",
    "details": details,
}
print(json.dumps(mut_report, indent=2, ensure_ascii=False))
`

  const mutProc = Bun.spawnSync(
    [
      engine,
      'run',
      '-i',
      '--rm',
      '--network=none',
      '-v',
      `${resolve('corpus')}:/corpus:ro`,
      '-w',
      '/tmp',
      image,
      'python3',
      '-',
    ],
    { stdin: Buffer.from(mutScript), stdout: 'pipe', stderr: 'pipe' },
  )
  if (mutProc.exitCode !== 0) {
    console.error(mutProc.stderr.toString())
    process.exit(mutProc.exitCode ?? 1)
  }

  return {
    diff: diffOut.diff,
    mut: JSON.parse(mutProc.stdout.toString()) as MutationReport,
    provenance,
  }
}

async function runN4(article: ArticleMatch, specPath: string, customSlug?: string) {
  const lowerId = article.legiarti.toLowerCase()
  const manifestPath = `corpus/redteam/${lowerId}.yaml`
  if (existsSync(manifestPath)) {
    throw new Error(
      `Le dossier ${manifestPath} existe déjà. Ne l'écrase pas afin de préserver les contre-exemples acceptés et la date d'ouverture red team. Pour le rejouer : bun scripts/run-n4.ts replay ${article.legiarti}`,
    )
  }
  const { provenance, ...parsed } = await measure(article, specPath)

  const failures = criteriaFailures(article, parsed.diff, parsed.mut)
  if (failures.length > 0) {
    for (const failure of failures) console.error(`[N4 ECHEC] ${failure}`)
    process.exit(1)
  }

  const reportsDir = join('corpus', 'redteam', 'reports')
  mkdirSync(reportsDir, { recursive: true })

  const diffPath = `corpus/redteam/reports/${lowerId}.differential.json`
  const mutPath = `corpus/redteam/reports/${lowerId}.mutation.json`
  const diffContent = `${JSON.stringify(parsed.diff, null, 2)}\n`
  const mutContent = `${JSON.stringify(parsed.mut, null, 2)}\n`

  const now = new Date()
  const openedIso = `${now.toISOString().slice(0, 19)}Z`
  const codeSlug = article.relPath.split('/')[0] ?? 'cgi'
  const artSlug = article.articleNumber
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  const manifestId = customSlug ?? `n4-${codeSlug}-${artSlug || lowerId}`

  const manifestRel = `redteam/${lowerId}.yaml`
  const buildYaml = (
    dPath: string,
    mPath: string,
  ) => `# Dossier N4 Éprouvé — Article ${article.articleNumber} (${article.legiarti}, ${article.scopeName}).
# Critères mécaniques satisfaits (différentiel >= 10 000 cas, mutation >= 80 %).
# Red team ouverte sans échéance depuis le ${openedIso}.
id: ${manifestId}
module: ${article.scopeName}
${provenance}legal_units:
  - ${article.legiarti}
differential_report: ${dPath}
mutation_report: ${mPath}
redteam_opened_at: "${openedIso}"
accepted_counterexamples: []
`

  // Validation dans un répertoire temporaire avant toute écriture dans corpus/redteam/
  const stageDir = mkdtempSync(join(tmpdir(), 'bugdeloi-n4-stage-'))
  try {
    mkdirSync(join(stageDir, 'redteam', 'reports'), { recursive: true })
    const sDiff = join(stageDir, 'redteam', 'reports', `${lowerId}.differential.json`)
    const sMut = join(stageDir, 'redteam', 'reports', `${lowerId}.mutation.json`)
    writeFileSync(sDiff, diffContent, 'utf8')
    writeFileSync(sMut, mutContent, 'utf8')
    writeFileSync(join(stageDir, manifestRel), buildYaml(sDiff, sMut), 'utf8')
    const check = runN4Checks(stageDir, manifestRel)
    if (!check.ok) {
      for (const err of check.errors) console.error(`[N4 ECHEC] ${err}`)
      process.exit(1)
    }
  } finally {
    rmSync(stageDir, { recursive: true, force: true })
  }

  const written: string[] = []
  const writeExclusive = (filePath: string, content: string) => {
    const fd = openSync(filePath, 'wx')
    written.push(filePath)
    try {
      writeFileSync(fd, content, 'utf8')
    } finally {
      closeSync(fd)
    }
  }
  try {
    writeExclusive(diffPath, diffContent)
    writeExclusive(mutPath, mutContent)
    writeExclusive(manifestPath, buildYaml(diffPath, mutPath))
  } catch (e) {
    for (const p of written) rmSync(p, { force: true })
    throw e
  }

  console.log(
    `[N4 RUN OK] ${article.legiarti} (art. ${article.articleNumber}) : ${parsed.diff.totalCases} cas (${parsed.diff.thresholdCasesIncluded} aux seuils, 0 div.), mutation ${parsed.mut.killedMutants}/${parsed.mut.totalMutants} (${parsed.mut.killScorePct} %).`,
  )
  console.log(`  - ${manifestPath}`)
  console.log(`  - ${diffPath}`)
  console.log(`  - ${mutPath}`)
}

const readReport = <T>(path: string) => JSON.parse(readFileSync(path, 'utf8')) as T

/**
 * Refuse un rejeu dont les familles ne sont pas celles du dossier : ses mesures passeraient pour celles d'une
 * autre référence, et le dossier pourrait garder à tort sa condition « autre famille » (AGENTS.md §4.1).
 */
export function assertSameProvenance(manifest: string, provenance: string): void {
  const { translation_family, reference_family } = Bun.YAML.parse(manifest) as Record<string, unknown>
  if (provenanceYaml(translation_family, reference_family) !== provenance) {
    throw new Error(
      'Les familles déclarées par la spécification diffèrent de celles du dossier. Rejeu refusé.',
    )
  }
}

/** Remplace des fichiers puis les contrôle. Si une écriture ou le contrôle échoue, remet les contenus d'origine. */
export function replaceTogether(files: [path: string, content: string][], check: () => void): void {
  const originals = files.map(([path]) => [path, readFileSync(path, 'utf8')] as const)
  let started = 0
  try {
    for (const [path, content] of files) {
      started += 1
      writeFileSync(path, content)
    }
    check()
  } catch (cause) {
    // Un fichier protégé en écriture est resté intact : seuls ceux qui ont changé sont réécrits.
    for (const [path, content] of originals.slice(0, started)) {
      if (readFileSync(path, 'utf8') !== content) writeFileSync(path, content)
    }
    throw cause
  }
}

/**
 * Rejoue un dossier N4 publié avec l'image de l'architecture et compare les compteurs aux rapports déposés.
 * Le dossier, ses contre-exemples et sa date d'ouverture restent tels quels. `update` remplace les seuls
 * rapports, si les mesures ont changé (mutateur amélioré) et si les critères tiennent toujours. Rend `false` si
 * un critère ne tient plus, ou si les mesures diffèrent des rapports et qu'ils n'ont pas été mis à jour.
 */
async function replayN4(article: ArticleMatch, specPath: string, update: boolean): Promise<boolean> {
  const base = `corpus/redteam/reports/${article.legiarti.toLowerCase()}`
  const before = {
    diff: readReport<DifferentialReport>(`${base}.differential.json`),
    mut: readReport<MutationReport>(`${base}.mutation.json`),
  }
  const manifest = `redteam/${article.legiarti.toLowerCase()}.yaml`
  const { diff, mut, provenance } = await measure(article, specPath)
  assertSameProvenance(readFileSync(`corpus/${manifest}`, 'utf8'), provenance)
  const failures = criteriaFailures(article, diff, mut)
  const holds = failures.length === 0
  const same = measured(diff, mut) === measured(before.diff, before.mut)
  const line = (d: DifferentialReport, m: MutationReport) =>
    `${d.totalCases} cas, ${d.unexplainedDivergences} div., mutation ${m.killedMutants}/${m.totalMutants} (${m.killScorePct} %)`
  console.log(
    `[N4 REJEU ${!holds ? 'CRITÈRES NON TENUS' : same ? 'IDENTIQUE' : 'CRITÈRES TENUS, MESURES DIFFÉRENTES'}] ${article.legiarti} (art. ${article.articleNumber})`,
  )
  console.log(`  déposé : ${line(before.diff, before.mut)}`)
  console.log(`  rejoué : ${line(diff, mut)}`)
  for (const failure of failures) console.log(`  ${failure}`)
  for (const m of mut.details ?? []) if (!m.killed) console.log(`  survivant : ${m.id} ${m.description}`)
  if (update && holds && !same) {
    const reports: [string, string][] = [
      [`${base}.differential.json`, `${JSON.stringify(diff, null, 2)}\n`],
      [`${base}.mutation.json`, `${JSON.stringify(mut, null, 2)}\n`],
    ]
    replaceTogether(reports, () => {
      const check = runN4Checks('corpus', manifest)
      if (!check.ok) throw new Error(`Dossier refusé, rapports remis en place :\n${check.errors.join('\n')}`)
    })
    console.log('  rapports mis à jour')
    return true
  }
  return holds && same
}

if (import.meta.main) {
  const [cmd, legiarti, specPath, ...rest] = process.argv.slice(2)
  if (!cmd || !legiarti || !LEGIARTI_RE.test(legiarti)) {
    console.error(
      'Usage:\n  bun scripts/run-n4.ts inspect <LEGIARTI>\n  bun scripts/run-n4.ts run <LEGIARTI> <spec.py> [--slug <id>]\n  bun scripts/run-n4.ts replay <LEGIARTI> [spec.py | --update]',
    )
    process.exit(2)
  }
  const article = findArticle(legiarti)
  if (cmd === 'inspect') {
    await runInspect(article)
  } else if (cmd === 'run') {
    if (!specPath) {
      console.error('Usage : bun scripts/run-n4.ts run <LEGIARTI> <spec.py> [--slug <id>]')
      process.exit(2)
    }
    const slugIdx = rest.indexOf('--slug')
    const customSlug = slugIdx >= 0 ? rest[slugIdx + 1] : undefined
    await runN4(article, specPath, customSlug)
  } else if (cmd === 'replay') {
    const options = [specPath, ...rest].filter((value) => value !== undefined)
    const spec = options.find((value) => !value.startsWith('--'))
    const update = options.includes('--update')
    if (spec && update) {
      console.error('--update remplace les rapports publiés : il n’accepte que la spécification du dossier.')
      process.exit(2)
    }
    const path = spec ?? `replications/n4/${legiarti.toLowerCase()}.py`
    if (!(await replayN4(article, path, update))) process.exit(1)
  } else {
    console.error(`Commande inconnue : ${cmd} (attendu : inspect | run | replay)`)
    process.exit(2)
  }
}
