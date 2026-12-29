import { CACHE } from '#lib/server/http.ts'
import { optional } from '#lib/server/optional.ts'
import { cachedSnapshot } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

/**
 * Page éditoriale. Les seuls nombres affichés (« Où en est la carte ») viennent de l'instantané
 * public, calculé par les mêmes requêtes que l'accueil ; `null` = indisponible, jamais zéro.
 */
export const load: PageServerLoad = async ({ setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.data })
  const snap = await optional(cachedSnapshot(), null, 'instantané des perspectives', 3000)
  if (!snap) return { state: null }
  const codes = snap.codes.filter((c) => c.ingested)
  return {
    state: {
      codes: codes.length,
      codeShorts: codes.map((c) => c.short),
      inForce: codes.reduce((sum, c) => sum + c.inForce, 0),
      // Même somme que « Articles traduits en programme » (/methode/archive-v0#compteur-formalisations) : N2 à N4, sans ★.
      translated: codes.reduce((sum, c) => sum + c.byLevel.N2 + c.byLevel.N3 + c.byLevel.N4, 0),
      anomalies: snap.findings.anomalies,
      renvois: snap.findings.renvois,
    },
  }
}
