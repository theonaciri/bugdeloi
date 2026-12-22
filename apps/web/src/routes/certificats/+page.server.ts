import { certificats } from '#lib/server/certificats.ts'
import { db } from '#lib/server/db.ts'
import { CACHE } from '#lib/server/http.ts'
import type { PageServerLoad } from './$types'

export const load: PageServerLoad = async ({ setHeaders }) => {
  const releve = await certificats(db()).catch((error) => {
    console.error('[certificats] lecture impossible', error)
    return null
  })
  setHeaders({ 'cache-control': releve ? CACHE.releve : CACHE.notFound })
  return { releve }
}
