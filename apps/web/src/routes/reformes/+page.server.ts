import { FOYERS_TYPES, REFORMES_CATALOGUE } from '@bugdeloi/sociofiscal/reforms'
import { type ResumeReforme, resumerReforme } from '#lib/reformes.ts'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

const depart = FOYERS_TYPES.find((f) => f.id === 'couple-2-enfants-modeste')?.situation
if (!depart) throw new Error('Foyer de départ introuvable')
const DEFAUT = 'lissage-sortie-rsa-apl'

/** Un résumé par réforme du catalogue, pour le foyer de départ : au plus sept calculs par processus. */
const resumes = new Map<string, ResumeReforme>()

export const load: PageServerLoad = ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.editorial })
  const demande = url.searchParams.get('reforme')
  const id = REFORMES_CATALOGUE.find((r) => r.id === demande)?.id ?? DEFAUT
  const resume = resumes.get(id) ?? resumerReforme(depart, id)
  resumes.set(id, resume)
  return { reformes: REFORMES_CATALOGUE, id, depart, resume }
}
