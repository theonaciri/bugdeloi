import { legiBatch } from '#lib/server/text-check-batch.ts'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = ({ url, getClientAddress }) => legiBatch(url, getClientAddress)
