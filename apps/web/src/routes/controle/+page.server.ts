import { fail } from '@sveltejs/kit'
import { CACHE } from '#lib/server/http.ts'
import { MAX_TEXT_LENGTH, runTextCheck } from '#lib/server/text-check.ts'
import type { Actions, PageServerLoad } from './$types'
import { EXAMPLES } from './examples.ts'

export const load: PageServerLoad = ({ request, url, setHeaders }) => {
  // Après un envoi sans JavaScript, la réponse porte le texte : l'action l'a déjà marquée non conservable.
  if (request.method === 'GET') setHeaders({ 'cache-control': CACHE.editorial })
  return {
    maxLength: MAX_TEXT_LENGTH,
    examples: EXAMPLES,
    example: EXAMPLES.find((e) => e.id === url.searchParams.get('exemple')) ?? null,
  }
}

export const actions: Actions = {
  default: async ({ request, getClientAddress, setHeaders }) => {
    setHeaders({ 'cache-control': CACHE.none })
    const outcome = await runTextCheck(request, getClientAddress)
    if (outcome.ok) {
      const { report, text, code } = outcome
      return { report, text, code, message: null }
    }
    if (outcome.retryAfter) setHeaders({ 'retry-after': String(outcome.retryAfter) })
    const { message, text, code } = outcome
    return fail(outcome.status, { report: null, text, code, message })
  },
}
