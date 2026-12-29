import { executerChasseFalaises, traiterPost } from '#lib/server/sociofiscal-api.ts'
import type { RequestHandler } from './$types'
export const POST: RequestHandler = ({ request }) => traiterPost(request, executerChasseFalaises)
