import { isDeepStrictEqual } from 'node:util'
import type { OracleCase } from '../packages/core/src/oracles.ts'

export type OracleTarget = { interface: string; module: string | null }
export type OracleMigration = { from: OracleTarget; to: OracleTarget }

function targets(entry: OracleCase, target: OracleTarget) {
  return entry.interface === target.interface && (!entry.module || entry.module === target.module)
}

/** Une re-liaison ne crée aucune preuve et n'étend pas le scénario qui l'a fournie. */
export function checkOracleRebinding(
  previous: OracleCase[],
  current: OracleCase[],
  migrations: OracleMigration[],
): string[] {
  const failures: string[] = []
  const byId = new Map(current.map((entry) => [entry.id, entry]))
  const previousIds = new Set(previous.map((entry) => entry.id))
  let moved = 0
  for (const entry of current) {
    if (!previousIds.has(entry.id))
      failures.push(`nouveau cas ${entry.id} : le déposer en PR N3 indépendante`)
  }
  for (const before of previous) {
    const after = byId.get(before.id)
    if (!after) {
      failures.push(`cas ${before.id} supprimé`)
      continue
    }
    if (isDeepStrictEqual(before, after)) continue
    const candidates = migrations.filter(({ from, to }) => targets(before, from) && targets(after, to))
    if (candidates.length !== 1) {
      failures.push(
        `cas ${before.id} retouché hors d’un rebranchement de scope effectivement migré et non ambigu`,
      )
      continue
    }
    const { interface: _beforeInterface, module: _beforeModule, inputs: oldInputs, ...oldProof } = before
    const { interface: _afterInterface, module: _afterModule, inputs: newInputs, ...newProof } = after
    if (!isDeepStrictEqual(oldProof, newProof)) {
      failures.push(`cas ${before.id} : provenance, source et attendus doivent rester identiques`)
      continue
    }
    const changed = Object.keys(oldInputs).filter(
      (name) => !Object.hasOwn(newInputs, name) || !isDeepStrictEqual(oldInputs[name], newInputs[name]),
    )
    const additions = Object.keys(newInputs).filter((name) => !Object.hasOwn(oldInputs, name))
    // Un nouvel « Absent » optionnel encode l'ignorance déjà présente ; sa forme est contrôlée en N3.
    // Aucun autre fait n'est imputé par défaut, même si le code ne lit pas l'entrée dans ce scénario.
    const asserted = additions.filter((name) => newInputs[name] !== null)
    if (changed.length || asserted.length) {
      failures.push(
        `cas ${before.id} : faits non préservés (${[...changed, ...asserted].join(', ')}). Pas de valeur concrète ni de remappage non prouvé en PR N2`,
      )
      continue
    }
    moved++
  }
  if (moved === 0 && failures.length === 0)
    failures.push('aucun cas rebranché sur le contrat effectivement migré')
  return failures
}
