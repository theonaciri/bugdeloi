#!/usr/bin/env bun
/**
 * Relit les fusions récentes de main (#1584) : chaque contrôle exigé avait-il réussi, sur la tête fusionnée, avant la fusion ?
 *   bun scripts/verifier-fusions.ts [nombre de commits de main, 30 par défaut]
 * La liste vient des commits de main, pas des PR fermées : aucune fusion ne peut y manquer, et un commit sans PR se voit.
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
  /** GitHub ne dit pas si elle a été demandée avant ou après la fusion. */
  ambigue?: boolean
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
  // Une date illisible rend toute comparaison fausse, donc silencieuse : on s'arrête là.
  if (Number.isNaN(t)) return ['date de fusion illisible']
  const illisible = (d: string | null) => d !== null && Number.isNaN(Date.parse(d))
  const manquent: string[] = []
  for (const [nom, workflow] of Object.entries(WORKFLOWS)) {
    const siennes = tentatives.filter(
      (e) => e.workflow === workflow && e.event === 'pull_request' && e.pourLaPr !== false,
    )
    if (
      siennes.some(
        (e) => illisible(e.debut) || e.jobs.some((j) => j.name === nom && illisible(j.completed_at)),
      )
    ) {
      manquent.push(`${nom} : date illisible`)
      continue
    }
    const avant = siennes.filter((e) => Date.parse(e.debut) <= t)
    if (orphelins.includes(nom) || avant.some((e) => e.pourLaPr === null)) {
      manquent.push(`${nom} : provenance inconnue`)
      continue
    }
    if (siennes.some((e) => e.ambigue)) {
      manquent.push(`${nom} : relance de date inconnue`)
      continue
    }
    const dernier = Math.max(...avant.map((e) => Date.parse(e.debut)))
    // À départ égal, toutes doivent avoir réussi.
    const dernieres = avant.filter((e) => Date.parse(e.debut) === dernier)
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
  const gardes = statuts.filter((s) => s.context === 'coderabbit-gate' && s.auteur === `${ACTIONS}[bot]`)
  const garde = gardes
    .filter((s) => Date.parse(s.created_at) <= t)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]
  if (gardes.some((s) => illisible(s.created_at))) manquent.push('coderabbit-gate : date illisible')
  else if (garde?.state !== 'success') manquent.push(`coderabbit-gate : ${garde?.state ?? 'absente'}`)
  return manquent
}

export interface Pr {
  number: number
  created_at: string
  closed_at: string | null
  merged_at: string | null
  merge_commit_sha: string | null
  /** `repo` est vide quand le dépôt d'origine a été supprimé. */
  head: { sha: string; ref: string; repo: { full_name: string } | null }
}

/**
 * L'exécution vise-t-elle cette PR ? GitHub vide souvent `pull_requests` après la fusion. Le nom de la branche ne suffit pas : il a pu
 * servir à plusieurs PR. `deLaBranche` les donne toutes, ouvertes ou fermées ; celle qui vivait à la création de l'exécution compte.
 */
export function viseLaPr(
  run: Pick<Run, 'pull_requests' | 'head_branch' | 'head_repository' | 'created_at'>,
  pr: Pr,
  deLaBranche: readonly Pr[],
): boolean | null {
  if (run.pull_requests.length) return run.pull_requests.some((p) => p.number === pr.number)
  // Une branche est identifiée par son dépôt et son nom : un fork peut porter le même nom et le même commit.
  const depot = pr.head.repo?.full_name
  if (!depot || run.head_repository?.full_name !== depot) return null
  if (run.head_branch !== pr.head.ref || !deLaBranche.some((p) => p.number === pr.number)) return null
  const t = Date.parse(run.created_at)
  const lisible = (p: Pr) => {
    const [debut, fin] = [Date.parse(p.created_at), p.closed_at === null ? null : Date.parse(p.closed_at)]
    return !Number.isNaN(debut) && (fin === null || fin >= debut)
  }
  if (Number.isNaN(t) || !deLaBranche.every(lisible)) return null
  const vivantes = deLaBranche.filter(
    (p) => !(Date.parse(p.created_at) > t || (p.closed_at !== null && Date.parse(p.closed_at) < t)),
  )
  if (vivantes.length !== 1) return null
  return vivantes[0]?.number === pr.number
}

/** PR dont la fusion a produit ce commit de main. */
export const prDuCommit = (sha: string, associees: readonly Pr[]) =>
  associees.find((p) => p.merged_at && p.merge_commit_sha === sha)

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

interface Run {
  id: number
  check_suite_id: number
  path: string
  event: string
  run_attempt: number
  created_at: string
  run_started_at: string
  head_branch: string | null
  head_repository: { full_name: string } | null
  pull_requests: { number: number }[]
}

async function relire(p: Pr): Promise<string[]> {
  const proprietaire = p.head.repo?.full_name.split('/')[0]
  if (!proprietaire) return ['dépôt d’origine de la PR inconnu']
  const fusion = p.merged_at ?? ''
  const sha = p.head.sha
  const [runs, controles, statuts, deLaBranche] = await Promise.all([
    toutes<Run>(`actions/runs?head_sha=${sha}`, 'workflow_runs'),
    toutes<{ name: string; app: { slug: string }; check_suite: { id: number } }>(
      `commits/${sha}/check-runs?filter=all`,
      'check_runs',
    ),
    toutes<{ context: string; state: string; created_at: string; creator: { login: string } }>(
      `commits/${sha}/statuses`,
    ),
    toutes<Pr>(`pulls?state=all&head=${proprietaire}:${encodeURIComponent(p.head.ref)}`),
  ])
  const suites = new Set(runs.map((r) => r.check_suite_id))
  const orphelins = controles
    .filter((c) => c.app.slug === ACTIONS && c.name in WORKFLOWS && !suites.has(c.check_suite.id))
    .map((c) => c.name)
  const tentatives: Tentative[] = []
  for (const run of runs.filter(
    (r) => r.event === 'pull_request' && Object.values(WORKFLOWS).includes(r.path),
  )) {
    const pourLaPr = viseLaPr(run, p, deLaBranche)
    if (pourLaPr === false) continue
    let ambigue = false
    // La liste ne montre que la dernière tentative : si elle suit la fusion, une précédente a pu compter.
    for (let n = run.run_attempt; n > 0; n--) {
      const e = n === run.run_attempt ? run : await api<Run>(`actions/runs/${run.id}/attempts/${n}`)
      const debut = n === 1 ? run.created_at : e.run_started_at
      if (Date.parse(debut) > Date.parse(fusion)) {
        // Le départ d'une relance n'est pas l'heure de sa demande : elle a pu attendre en file pendant la fusion.
        if (n > 1 && Date.parse(run.created_at) <= Date.parse(fusion)) ambigue = true
        continue
      }
      tentatives.push({
        workflow: run.path,
        event: run.event,
        pourLaPr,
        debut,
        ambigue,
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
  if (!Number.isInteger(n) || n < 1) throw new Error('Nombre de commits attendu, de 1 à 100.')
  let faute = false
  if (!(await api<{ enabled: boolean }>('branches/main/protection/enforce_admins')).enabled) {
    console.log('La protection de main ne couvre pas les administrateurs.')
    faute = true
  }
  const commits = await api<{ sha: string; commit: { committer: { date: string } } }[]>(
    `commits?sha=main&per_page=${n}`,
  )
  const file = [...commits]
  let relues = 0
  // Quatre commits à la fois : assez pour finir vite, sans déclencher la limite de GitHub.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let c = file.shift(); c; c = file.shift()) {
        const { sha } = c
        let nom = sha.slice(0, 9)
        const e = await (async () => {
          const pr = prDuCommit(sha, await toutes<Pr>(`commits/${sha}/pulls`))
          if (!pr) return ['commit de main sans PR fusionnée']
          nom = `#${pr.number} fusionnée le ${pr.merged_at}`
          return relire(pr)
        })().catch((erreur) => [`audit inconcluant : ${erreur.message}`])
        relues++
        if (e.length === 0) continue
        faute = true
        console.log(`${nom} : ${e.join(' ; ')}`)
      }
    }),
  )
  const dates = commits.map((c) => c.commit.committer.date).sort()
  console.log(`${relues} commits de main relus sur ${n} demandés, du ${dates[0]} au ${dates.at(-1)}.`)
  if (relues === 0) faute = true
  process.exit(faute ? 1 : 0)
}
