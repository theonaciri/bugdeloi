import { lireEnquetes, repondre } from '#lib/server/sociofiscal-api.ts'
import type { RequestHandler } from './$types'
export const GET: RequestHandler = ({ url }) =>
  repondre(() => {
    const params = url.searchParams
    if (params.size > 1 || (params.size && !params.has('slug')))
      throw new RangeError('Seul un slug est accepté.')
    return lireEnquetes(params.get('slug') ?? undefined)
  })
