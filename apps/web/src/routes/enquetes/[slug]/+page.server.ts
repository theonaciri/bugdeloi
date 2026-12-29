import { ENQUETES, trouverEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { error } from '@sveltejs/kit'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = ({ params, setHeaders }) => {
  const enquete = trouverEnquete(params.slug)
  if (!enquete) error(404, 'Enquête introuvable')
  setHeaders({ 'cache-control': CACHE.editorial })
  const suivante = ENQUETES[(ENQUETES.indexOf(enquete) + 1) % ENQUETES.length] ?? enquete
  return { enquete, suivante: { slug: suivante.slug, titre: suivante.titre } }
}
