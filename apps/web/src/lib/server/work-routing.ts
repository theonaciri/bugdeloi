import { sha256Hex } from '@bugdeloi/core/legi'
import { reasoningLevel } from '@bugdeloi/core/work-profile'
import {
  CRITIQUE_MIN,
  CRITIQUE_TAUX,
  type PerformanceRow,
  type RoutingCategory,
  type RoutingRow,
  wilsonFloor,
} from '#lib/model-stats.ts'

/** Les tests seuls et le classement partiel n'ont pas de jugement de fond attribuable. */
const ATTRIBUABLES = new Set<RoutingCategory>([
  'redaction',
  'correction',
  'relecture',
  'traduction',
  'arbitrage',
  'correction_traduction',
])
export type RoutingStage = Exclude<RoutingCategory, 'classement' | 'proposition'>
export const ROUTING_MIN_JUDGED = 20

type Profil = { famille: string; modele: string; raisonnement?: string }
const memeProfil = (r: Pick<RoutingRow, 'family' | 'model' | 'reasoning'>, p: Profil) =>
  r.family === p.famille && r.model === p.modele && r.reasoning === reasoningLevel(p.raisonnement)

export function critiqueProfil(rows: readonly PerformanceRow[], p: Profil): boolean | null {
  const r = rows.find((row) => row.group === 'validation' && memeProfil(row, p))
  if (!r || r.judged < CRITIQUE_MIN) return null
  return r.kept / r.judged >= CRITIQUE_TAUX
}

/** Une session sur cinq garde la distribution historique et essaie les étapes encore peu mesurées. */
export function explorer(session: string): boolean {
  return Number.parseInt(sha256Hex(`routage:${session}`).slice(0, 8), 16) % 5 === 0
}

export interface Recommandation {
  group: RoutingStage
  judged: number
  kept: number
  /** Avantage par rapport à la médiane des autres profils établis de cette même catégorie. */
  advantage: number
  floor: number
}

export function recommander(rows: readonly RoutingRow[], profil: Profil): Recommandation[] {
  const fortes = rows.filter((r) => r.judged >= ROUTING_MIN_JUDGED && ATTRIBUABLES.has(r.group))
  const siennes = fortes.filter((r) => memeProfil(r, profil))
  const choix: Recommandation[] = []
  for (const s of siennes) {
    const autres = fortes
      .filter((r) => r.group === s.group && !memeProfil(r, profil))
      .map((r) => wilsonFloor(r.kept, r.judged))
      .sort((a, b) => a - b)
    if (!autres.length) continue // Pas de comparaison entre tâches de difficulté inconnue.
    const floor = wilsonFloor(s.kept, s.judged)
    const milieu = Math.floor(autres.length / 2)
    const centre = autres[milieu] ?? 0
    const med = autres.length % 2 ? centre : ((autres[milieu - 1] ?? centre) + centre) / 2
    // Sans avantage observé, ne déforme pas la distribution : continue d'apprendre via l'ordre historique.
    if (floor <= med || floor <= 0) continue
    choix.push({
      group: s.group as RoutingStage,
      judged: s.judged,
      kept: s.kept,
      advantage: floor - med,
      floor,
    })
  }
  return choix.sort(
    (a, b) => b.advantage - a.advantage || b.floor - a.floor || a.group.localeCompare(b.group),
  )
}
