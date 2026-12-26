#!/usr/bin/env bun
/**
 * Relit les fusions récentes de main (#1584) : chaque contrôle exigé avait-il réussi, sur la tête fusionnée, avant la fusion ?
 *   bun scripts/verifier-fusions.ts [nombre de PR, 30 par défaut]
 * Lecture seule. Code 1 s'il y a un écart ou si la protection ne couvre plus les administrateurs.
 */
const REPO = 'theonaciri/bugdeloi'
const ACTIONS = 'github-actions'

export interface Controle {
  name: string
  app: string
  status: string
  conclusion: string | null
  completed_at: string | null
}
export interface Statut {
  context: string
  state: string
  created_at: string
  auteur: string
}

/** Contrôles exigés qui n'avaient pas réussi au moment de la fusion. Un homonyme publié par un autre programme ne compte pas. */
export function ecarts(fusion: string, controles: Controle[], statuts: Statut[]): string[] {
  const t = Date.parse(fusion)
  const manquent: string[] = []
  for (const nom of ['verify', 'corpus-check']) {
    const finis = controles
      .filter((c) => c.name === nom && c.app === ACTIONS && c.completed_at && Date.parse(c.completed_at) <= t)
      .sort((a, b) => Date.parse(b.completed_at ?? '') - Date.parse(a.completed_at ?? ''))
    if (finis[0]?.conclusion !== 'success') manquent.push(`${nom} : ${finis[0]?.conclusion ?? 'non terminé'}`)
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
    const { check_runs } = api<{ check_runs: (Omit<Controle, 'app'> & { app: { slug: string } })[] }>(
      `commits/${p.head.sha}/check-runs?per_page=100&filter=all`,
    )
    const statuts = api<{ context: string; state: string; created_at: string; creator: { login: string } }[]>(
      `commits/${p.head.sha}/statuses?per_page=100`,
    )
    const e = ecarts(
      p.merged_at ?? '',
      check_runs.map((c) => ({ ...c, app: c.app.slug })),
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
