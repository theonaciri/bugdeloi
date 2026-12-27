import { join } from 'node:path'
import type { Engines } from '../../packages/compare/src/engines.ts'
import { parseSortiePont } from '../c0.8-openfisca/bridge.ts'
import type { RequeteIR } from '../c0.8-openfisca/run.ts'
import { venv } from './moteur.ts'

/** Interventions sur OpenFisca seul, décrites dans contrefactuel.py. */
export const interventions = ['demi_haut', 'refaction_arrondie', 'cumul'] as const
export type Intervention = (typeof interventions)[number]
export type Variante = 'temoin' | Intervention

/** Requête IR du pont C0.8, avec une convention d'arrondi d'OpenFisca remplacée. */
export async function openfiscaModifie(variante: Variante, requete: RequeteIR) {
  const processus = Bun.spawn([venv, '-I', '-B', join(import.meta.dir, 'contrefactuel.py'), variante], {
    stdin: new TextEncoder().encode(JSON.stringify(requete)),
    env: { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' },
    stdout: 'pipe',
    stderr: 'pipe',
    timeout: 300_000,
  })
  const [stdout, stderr] = await Promise.all([
    new Response(processus.stdout).text(),
    new Response(processus.stderr).text(),
    processus.exited,
  ])
  if (stdout.trim() === '') throw new Error(`Contrefactuel ${variante} sans sortie : ${stderr.slice(-2000)}`)
  const sortie = parseSortiePont(stdout)
  if (sortie.status !== 'ok') throw new Error(`Contrefactuel ${variante} : ${sortie.message}`)
  return sortie
}

/** Même interface que le moteur OpenFisca du comparateur. */
export const moteurModifie =
  (variante: Variante): Engines['openfisca'] =>
  async (mapping, scenarios, period) => {
    const variables = [
      ...new Set(
        mapping.outputs.flatMap((o) => [o.openfisca, ...(o.excludeComponent ? [o.excludeComponent] : [])]),
      ),
    ]
    const { versions, results } = await openfiscaModifie(variante, { scenarios, period, variables })
    return { versions, results: new Map(results.map(({ id, details }) => [id, details])) }
  }

/**
 * Classe un écart selon les interventions qui le font disparaître. Une cause n'est nommée que si une seule des deux
 * interventions suffit. Tout écart qui survit au cumul reste non instruit.
 */
export function classer(disparait: Record<Intervention, boolean>) {
  const { demi_haut, refaction_arrondie, cumul } = disparait
  if (demi_haut && refaction_arrondie) return 'chacuneSuffit'
  if (demi_haut) return 'demiEuroVersLePair'
  if (refaction_arrondie) return 'refactionNonArrondie'
  return cumul ? 'lesDeuxEnsemble' : 'nonInstruit'
}

/** Rapproche deux ensembles de clés, au lieu de soustraire leurs totaux. */
export function rapprocher(avant: Iterable<string>, apres: Iterable<string>) {
  const a = new Set(avant)
  const b = new Set(apres)
  return {
    persistantes: [...a].filter((cle) => b.has(cle)),
    disparues: [...a].filter((cle) => !b.has(cle)),
    nouvelles: [...b].filter((cle) => !a.has(cle)),
  }
}
