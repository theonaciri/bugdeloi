import { createObservationHandler } from '#lib/server/observations.ts'
import type { RequestHandler } from './$types'

const receive = createObservationHandler()

/** Dépôt d'une observation sans compte, depuis une fiche du site seulement. */
export const POST: RequestHandler = ({ request, url, getClientAddress }) =>
  receive(request, url.origin, getClientAddress)
