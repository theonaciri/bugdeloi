import { CODES } from '@bugdeloi/core/legi'
import { error } from '@sveltejs/kit'
import { CACHE } from '#lib/server/http.ts'
import { type CodeKey, ingestedCodeKeys, isCodeKey, mapData, sectionCode } from '#lib/server/queries.ts'
import type { PageServerLoad } from './$types'

/**
 * /carte?code=CGI[&s=LEGISCTA…] : la fenêtre de la carte est calculée côté serveur ;
 * la disposition (treemap) est refaite côté navigateur à la largeur de l'écran.
 * Seuls les codes chargés en base sont proposés ; un code suivi mais pas encore chargé retombe sur
 * le premier code chargé (ou sur CGI si aucun ne l'est).
 */
export const load: PageServerLoad = async ({ url, setHeaders }) => {
  const s = url.searchParams.get('s')
  const requested = url.searchParams.get('code')?.toUpperCase() ?? null
  const loaded = await ingestedCodeKeys()
  const fallback: CodeKey = loaded[0] ?? 'CGI'
  const unavailableRequested =
    !s && isCodeKey(requested) && !loaded.includes(requested)
      ? { key: requested, title: CODES[requested].title }
      : null
  let code: CodeKey = isCodeKey(requested) && loaded.includes(requested) ? requested : fallback
  if (s) {
    const owner = await sectionCode(s)
    if (!owner) error(404, 'Section introuvable')
    code = owner
  }
  const map = await mapData(code, s)
  if (!map) error(404, 'Section introuvable')
  setHeaders({ 'cache-control': CACHE.data })
  return {
    map,
    unavailableRequested,
    codes: (loaded.length > 0 ? loaded : [fallback]).map((key) => ({ key, title: CODES[key].title })),
  }
}
