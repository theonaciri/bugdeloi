import { catalogue, executerSimulationReforme, repondre, traiterPost } from '#lib/server/sociofiscal-api.ts'
import type { RequestHandler } from './$types'
export const GET: RequestHandler = () => repondre(() => catalogue)
export const POST: RequestHandler = ({ request }) => traiterPost(request, executerSimulationReforme)
