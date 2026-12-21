/**
 * Identifiants LEGI utilisables côté navigateur. `@bugdeloi/core/legi` importe `node:crypto`
 * (empreintes) et ne doit pas entrer dans le bundle client : on ne réexpose ici que le motif.
 * Doit rester identique à `LEGIARTI_RE` de core (vérifié par `ids.test.ts`).
 */
export const LEGIARTI_PATTERN = /^LEGIARTI\d{12}$/

export function isLegiarti(value: string | null | undefined): value is string {
  return !!value && LEGIARTI_PATTERN.test(value)
}

/**
 * Identifiant de tâche du guichet (`analyst-…`, ou `analyst-…-vN` à partir de v2 pour une fiche réécrite, `translate-…[-vN]`, `oracle-…`). Seule forme acceptée
 * pour un paramètre d'URL recopié dans une consigne d'agent : tout autre texte serait une injection.
 */
export const TASK_ID_PATTERN =
  /^(analyst)-(LEGIARTI\d{12})(?:-v(?:[2-9]|[1-9]\d+))?$|^(translate)-(LEGIARTI\d{12})(?:-(v\d+))?$|^(oracle)-(LEGIARTI\d{12})$/

export function isTaskId(value: string | null | undefined): value is string {
  return !!value && TASK_ID_PATTERN.test(value)
}
