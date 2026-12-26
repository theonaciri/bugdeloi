#!/usr/bin/env bun
/**
 * Relit les fusions récentes de main (#1584) : chaque contrôle exigé avait-il réussi, sur la tête fusionnée, avant la fusion ?
 *   bun scripts/verifier-fusions.ts [nombre de PR, 30 par défaut]
 * Lecture seule. Code 1 s'il y a un écart ou si la protection ne couvre plus les administrateurs. Une donnée qui manque est un écart,
 * jamais une absence d'écart.
 */
const REPO = 'theonaciri/bugdeloi'
const ACTIONS = 'github-actions'
/** Un contrôle ne compte que s'il vient de ce workflow, lancé pour une PR : le nom seul peut être repris par un autre. */
const WORKFLOWS: Record<string, string> = {
  verify: '.github/workflows/verify.yml',
  'corpus-check': '.github/workflows/corpus-check.yml',
}

/** Une tentative d'exécution. Elle existe dès sa création, avant même que le contrôle final n'apparaisse. */
export interface Tentative {
  workflow: string
  event: string
  /** Elle vise la PR examinée ; `null` si GitHub ne permet pas de le dire. */
  pourLaPr: boolean | null
  debut: string
  /** Contrôles de cette tentative. */
  jobs: { name: string; conclusion: string | null; completed_at: string | null }[]
}
export interface Statut {
  context: string
  state: string
  created_at: string
  auteur: string
}

/**
 * Contrôles exigés qui n'avaient pas réussi au moment de la fusion. Seule compte la dernière tentative créée avant elle : un succès plus
 * ancien ne couvre pas une relance en file ou en cours. `orphelins` : contrôles de GitHub Actions dont l'exécution n'a pas été retrouvée.
 */
export function ecarts(
  fusion: string,
  tentatives: Tentative[],
  statuts: Statut[],
  orphelins: string[] = [],
): string[] {
  const t = Date.parse(fusion)
  const manquent: string[] = []
  for (const [nom, workflow] of Object.entries(WORKFLOWS)) {
    const siennes = tentatives.filter(
      (e) =>
        e.workflow === workflow &&
        e.event === 'pull_request' &&
        e.pourLaPr !== false &&
        Date.parse(e.debut) <= t,
    )
    if (orphelins.includes(nom) || siennes.some((e) => e.pourLaPr === null)) {
      manquent.push(`${nom} : provenance inconnue`)
      continue
    }
    const dernier = Math.max(...siennes.map((e) => Date.parse(e.debut)))
    // À départ égal, toutes doivent avoir réussi.
    const dernieres = siennes.filter((e) => Date.parse(e.debut) === dernier)
    if (dernieres.length === 0) manquent.push(`${nom} : absent`)
    const defauts = dernieres.flatMap((e) => {
      const jobs = e.jobs.filter((j) => j.name === nom)
      if (jobs.length === 0) return ['non terminé']
      return jobs.flatMap((j) => {
        if (!j.completed_at || Date.parse(j.completed_at) > t) return ['non terminé']
        return j.conclusion === 'success' ? [] : [String(j.conclusion)]
      })
    })
    if (defauts[0]) manquent.push(`${nom} : ${defauts[0]}`)
  }
  const garde = statuts
    .filter(
      (s) =>
        s.context === 'coderabbit-gate' && s.auteur === `${ACTIONS}[bot]` && Date.parse(s.created_at) <= t,
    )
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
  if (garde?.state !== 'success') manquent.push(`coderabbit-gate : ${garde?.state ?? 'absente'}`)
  return manquent
}

/**
 * L'exécution vise-t-elle cette PR ? GitHub vide souvent `pull_requests` après la fusion : la branche départage alors, sauf si
 * plusieurs PR ont porté cette même tête.
 */
export function viseLaPr(
  run: { pull_requests: { number: number }[]; head_branch: string | null },
  pr: { number: number; branche: string },
  autresPr: number,
): boolean | null {
  if (run.pull_requests.length) return run.pull_requests.some((p) => p.number === pr.number)
  if (autresPr > 0) return null
  return run.head_branch === pr.branche ? true : null
}

async function api<T>(chemin: string): Promise<T> {
  const p = Bun.spawn(['gh', 'api', `repos/${REPO}/${chemin}`], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const [sortie, erreur, code] = await Promise.all([
    new Response(p.stdout).text(),
    new Response(p.stderr).text(),
    p.exited,
  ])
  if (code !== 0) throw new Error(`gh api ${chemin} : ${erreur.slice(0, 200)}`)
  return JSON.parse(sortie) as T
}

/** Toutes les pages d'une liste. Un total annoncé qui n'est pas atteint arrête l'audit. */
async function toutes<T>(chemin: string, cle?: string): Promise<T[]> {
  const lignes: T[] = []
  for (let page = 1; ; page++) {
    const r = await api<T[] | (Record<string, T[]> & { total_count: number })>(
      `${chemin}${chemin.includes('?') ? '&' : '?'}per_page=100&page=${page}`,
    )
    const lot = Array.isArray(r) ? r : (r[cle ?? ''] ?? [])
    lignes.push(...lot)
    if (lot.length === 100) continue
    if (!Array.isArray(r) && r.total_count !== lignes.length)
      throw new Error(`${chemin} : ${lignes.length} lignes reçues sur ${r.total_count}`)
    return lignes
  }
}

interface Pr {
  number: number
  merged_at: string | null
  head: { sha: string; ref: string }
}
interface Run {
  id: number
  check_suite_id: number
  path: string
  event: string
  run_attempt: number
  created_at: string
  run_started_at: string
  head_branch: string | null
  pull_requests: { number: number }[]
}

async function relire(p: Pr): Promise<string[]> {
  const fusion = p.merged_at ?? ''
  const sha = p.head.sha
  const [runs, controles, statuts, prs] = await Promise.all([
    toutes<Run>(`actions/runs?head_sha=${sha}`, 'workflow_runs'),
    toutes<{ name: string; app: { slug: string }; check_suite: { id: number } }>(
      `commits/${sha}/check-runs?filter=all`,
      'check_runs',
    ),
    toutes<{ context: string; state: string; created_at: string; creator: { login: string } }>(
      `commits/${sha}/statuses`,
    ),
    toutes<Pr>(`commits/${sha}/pulls`),
  ])
  const autres = prs.filter((x) => x.number !== p.number && x.head.sha === sha).length
  const suites = new Set(runs.map((r) => r.check_suite_id))
  const orphelins = controles
    .filter((c) => c.app.slug === ACTIONS && c.name in WORKFLOWS && !suites.has(c.check_suite.id))
    .map((c) => c.name)
  const tentatives: Tentative[] = []
  for (const run of runs.filter(
    (r) => r.event === 'pull_request' && Object.values(WORKFLOWS).includes(r.path),
  )) {
    // La liste ne montre que la dernière tentative : si elle suit la fusion, la précédente est celle qui comptait.
    for (let n = run.run_attempt; n > 0; n--) {
      const e = n === run.run_attempt ? run : await api<Run>(`actions/runs/${run.id}/attempts/${n}`)
      const debut = n === 1 ? run.created_at : e.run_started_at
      if (Date.parse(debut) > Date.parse(fusion)) continue
      tentatives.push({
        workflow: run.path,
        event: run.event,
        pourLaPr: viseLaPr(run, { number: p.number, branche: p.head.ref }, autres),
        debut,
        jobs: await toutes(`actions/runs/${run.id}/attempts/${n}/jobs`, 'jobs'),
      })
      break
    }
  }
  return ecarts(
    fusion,
    tentatives,
    statuts.map((s) => ({ ...s, auteur: s.creator.login })),
    orphelins,
  )
}

if (import.meta.main) {
  const n = Math.min(100, Number(process.argv[2] ?? 30))
  let faute = false
  if (!(await api<{ enabled: boolean }>('branches/main/protection/enforce_admins')).enabled) {
    console.log('La protection de main ne couvre pas les administrateurs.')
    faute = true
  }
  const prs = (
    await api<Pr[]>(`pulls?state=closed&base=main&sort=updated&direction=desc&per_page=${n}`)
  ).filter((p) => p.merged_at)
  const file = [...prs]
  // Quatre PR à la fois : assez pour finir vite, sans déclencher la limite de GitHub.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let p = file.shift(); p; p = file.shift()) {
        const pr = p
        const e = await relire(pr).catch((erreur) => [`audit inconcluant : ${erreur.message}`])
        if (e.length === 0) continue
        faute = true
        console.log(`#${pr.number} fusionnée le ${pr.merged_at} : ${e.join(' ; ')}`)
      }
    }),
  )
  console.log(`${prs.length} fusions relues.`)
  process.exit(faute ? 1 : 0)
}
