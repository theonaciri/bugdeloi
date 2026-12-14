import { CACHE } from '#lib/server/http.ts'
import { taskJourney } from '#lib/server/work.ts'
import type { RequestHandler } from './$types'

/** Même définition d’intégration que /taches, sans texte ni données de réservation. */
export const GET: RequestHandler = async ({ params }) => {
  const task = await taskJourney(params.id)
  if (!task)
    return Response.json(
      { error: 'Tâche inconnue' },
      { status: 404, headers: { 'cache-control': 'no-store' } },
    )
  return Response.json(
    { id: params.id, column: task.column, level: task.articleLevel },
    { headers: { 'cache-control': CACHE.live } },
  )
}
