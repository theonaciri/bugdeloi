#!/usr/bin/env bun
/**
 * Relit les fusions récentes de main (#1584) : chaque contrôle exigé avait-il réussi, sur la tête fusionnée, avant la fusion ?
 *   bun scripts/verifier-fusions.ts [nombre de PR, 30 par défaut]
 * Lecture seule. Code 1 s'il y a un écart ou si la protection ne couvre plus les administrateurs.
 */
const REPO = 'theonaciri/bugdeloi'
const ACTIONS = 'github-actions'
/** Un contrôle ne compte que s'il vient de ce workflow, lancé pour une PR : le nom seul peut être repris par un autre. */
const WORKFLOWS: Record<string, string> = {
  verify: '.github/workflows/verify.yml',
  'corpus-check': '.github/workflows/corpus-check.yml',
}

export interface Controle {
  name: string
  app: string
  /** Fichier et événement du workflow qui l'a lancé ; vides si inconnus. */
  workflow: string
  event: string
  status: string
  conclusion: string | null
  started_at: string | null
  completed_at: string | null
}
export interface Statut {
  context: string
  state: string
  created_at: string
  auteur: string
}

/**
 * Contrôles exigés qui n'avaient pas réussi au moment de la fusion. Seul compte le dernier lancé avant elle : un succès plus ancien
 * ne couvre pas une relance encore en cours. Un homonyme d'un autre programme ou d'un autre workflow ne compte pas.
 */
export function ecarts(fusion: string, controles: Controle[], statuts: Statut[]): string[] {
  const t = Date.parse(fusion)
  const manquent: string[] = []
  for (const [nom, workflow] of Object.entries(WORKFLOWS)) {
    const siens = controles.filter(
      (c) => c.name === nom && c.app === ACTIONS && c.workflow === workflow && c.event === 'pull_request',
    )
    // Sans heure de départ, on ne peut pas dire qu'il est postérieur à la fusion : il compte.
    const depart = (c: Controle) => (c.started_at ? Date.parse(c.started_at) : t)
    // À départ égal, le plus tardif, donc celui qui n'a pas fini.
    const arrivee = (c: Controle) => (c.completed_at ? Date.parse(c.completed_at) : Number.MAX_SAFE_INTEGER)
    const dernier = siens
      .filter((c) => depart(c) <= t)
      .sort((a, b) => depart(b) - depart(a) || arrivee(b) - arrivee(a))[0]
    const fini = dernier?.completed_at && Date.parse(dernier.completed_at) <= t
    if (!dernier) manquent.push(`${nom} : absent`)
    else if (!fini) manquent.push(`${nom} : non terminé`)
    else if (dernier.conclusion !== 'success') manquent.push(`${nom} : ${dernier.conclusion}`)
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

function api<T>(chemin: string): T {
  const p = Bun.spawnSync(['gh', 'api', `repos/${REPO}/${chemin}`], { stdin: 'ignore' })
  if (!p.success) throw new Error(`gh api ${chemin} : ${p.stderr.toString().slice(0, 200)}`)
  return JSON.parse(p.stdout.toString()) as T
}

if (import.meta.main) {
  const n = Math.min(100, Number(process.argv[2] ?? 30))
  let faute = false
  if (!api<{ enabled: boolean }>('branches/main/protection/enforce_admins').enabled) {
    console.log('La protection de main ne couvre pas les administrateurs.')
    faute = true
  }
  const prs = api<{ number: number; merged_at: string | null; head: { sha: string } }[]>(
    `pulls?state=closed&base=main&sort=updated&direction=desc&per_page=${n}`,
  ).filter((p) => p.merged_at)
  for (const p of prs) {
    const { check_runs } = api<{
      check_runs: (Omit<Controle, 'app' | 'workflow' | 'event'> & {
        app: { slug: string }
        check_suite: { id: number }
      })[]
    }>(`commits/${p.head.sha}/check-runs?per_page=100&filter=all`)
    const { workflow_runs } = api<{
      workflow_runs: { check_suite_id: number; path: string; event: string }[]
    }>(`actions/runs?head_sha=${p.head.sha}&per_page=100`)
    const suites = new Map(workflow_runs.map((w) => [w.check_suite_id, w]))
    const statuts = api<{ context: string; state: string; created_at: string; creator: { login: string } }[]>(
      `commits/${p.head.sha}/statuses?per_page=100`,
    )
    const e = ecarts(
      p.merged_at ?? '',
      check_runs.map((c) => {
        const w = suites.get(c.check_suite.id)
        return { ...c, app: c.app.slug, workflow: w?.path ?? '', event: w?.event ?? '' }
      }),
      statuts.map((s) => ({ ...s, auteur: s.creator.login })),
    )
    if (e.length) {
      faute = true
      console.log(`#${p.number} fusionnée le ${p.merged_at} : ${e.join(' ; ')}`)
    }
  }
  console.log(`${prs.length} fusions relues.`)
  process.exit(faute ? 1 : 0)
}
