/**
 * Contrôle d'un texte collé, côté serveur (`/controle`) : limite de débit par adresse, validation du
 * formulaire, puis détecteurs de `@bugdeloi/sweep/text-check` sur la base en lecture seule.
 *
 * Le texte n'est écrit nulle part. Les erreurs sont journalisées par leur seul nom et leur code : un
 * message d'exception pourrait citer le texte.
 */
import {
  createDraftChecker,
  DRAFT_CODES,
  type DraftCode,
  type DraftError,
  type DraftReport,
  type DraftResult,
  MAX_CHAIN_LEVELS,
  MAX_CITATIONS,
  MAX_DELEGATION_WORDS,
  MAX_PARAGRAPH_LENGTH,
  MAX_TEXT_LENGTH,
} from '@bugdeloi/sweep/text-check'
import { formatInt } from '#lib/format.ts'
import { db } from './db.ts'
import { createDeskRateLimiter } from './desk-http.ts'

export { DRAFT_CODES, MAX_TEXT_LENGTH }

const MESSAGES: Record<DraftError, { status: number; message: string }> = {
  empty: { status: 400, message: 'Collez un texte avant de lancer le contrôle.' },
  too_long: {
    status: 413,
    message: `Le texte dépasse ${formatInt(MAX_TEXT_LENGTH)} caractères. Contrôlez-le en plusieurs parties.`,
  },
  long_paragraph: {
    status: 400,
    message: `Un alinéa dépasse ${formatInt(MAX_PARAGRAPH_LENGTH)} caractères. Ajoutez des retours à la ligne.`,
  },
  deep_chain: {
    status: 400,
    message: `Un renvoi enchaîne plus de ${formatInt(MAX_CHAIN_LEVELS)} subdivisions. La page ne le lit pas.`,
  },
  too_many_citations: {
    status: 400,
    message: `Le texte compte plus de ${formatInt(MAX_CITATIONS)} renvois. Contrôlez-le en plusieurs parties.`,
  },
  too_many_delegations: {
    status: 400,
    message: `Le texte compte plus de ${formatInt(MAX_DELEGATION_WORDS)} mentions de décret ou d’arrêté. Contrôlez-le en plusieurs parties.`,
  },
  unavailable: {
    status: 503,
    message: 'Le contrôle est indisponible pour le moment. Réessayez dans quelques minutes.',
  },
}

export interface TextCheckSuccess {
  report: DraftReport
  text: string
  code: DraftCode | null
}

export interface TextCheckRefusal {
  ok: false
  status: number
  message: string
  text: string
  code: DraftCode | null
  retryAfter?: number
}

export type TextCheckOutcome = ({ ok: true } & TextCheckSuccess) | TextCheckRefusal

const failure = (error: DraftError, text = '', code: DraftCode | null = null): TextCheckRefusal => ({
  ok: false,
  ...MESSAGES[error],
  text,
  code,
})

/** Le formulaire : un texte et, au choix, le code qu'il modifie. Toute autre valeur est refusée. */
export function parseTextCheckForm(form: FormData): { text: string; code: DraftCode | null } | null {
  const text = form.get('texte')
  const code = form.get('code') ?? ''
  if (typeof text !== 'string' || typeof code !== 'string') return null
  const known = DRAFT_CODES.find((c) => c === code)
  if (code !== '' && !known) return null
  // Un navigateur envoie les retours à la ligne en CRLF ; la zone de saisie les compte pour un.
  return { text: text.replace(/\r\n?/g, '\n'), code: known ?? null }
}

export function createTextCheck(
  check: (text: string, code: DraftCode | null) => Promise<DraftResult>,
  limit = createDeskRateLimiter(),
) {
  return async function run(request: Request, getClientAddress: () => string): Promise<TextCheckOutcome> {
    let address = ''
    try {
      address = getClientAddress()
    } catch {
      // Sans adresse fournie par l'adaptateur, les requêtes partagent le même quota.
    }
    // La limite s'applique avant de lire le corps de la requête.
    const limited = limit(address)
    if (limited) {
      const retryAfter = Number(limited.headers.get('retry-after') ?? 60)
      return {
        ok: false,
        status: 429,
        message: `Trop de contrôles depuis votre adresse. Réessayez dans ${formatInt(retryAfter)} secondes.`,
        text: '',
        code: null,
        retryAfter,
      }
    }
    const input = parseTextCheckForm(await request.formData().catch(() => new FormData()))
    if (!input) return { ...failure('empty'), message: 'Le formulaire reçu est illisible.' }
    // Le texte est renvoyé avec chaque refus : sans JavaScript, la zone de saisie le garde.
    try {
      const result = await check(input.text, input.code)
      if (!result.ok) return failure(result.error, input.text, input.code)
      return { ok: true, report: result.report, ...input }
    } catch (error) {
      const { name, code } = error as { name?: string; code?: string }
      console.warn('[controle] échec :', name ?? 'Error', code ?? '')
      return failure('unavailable', input.text, input.code)
    }
  }
}

export const runTextCheck = createTextCheck(createDraftChecker(db))
