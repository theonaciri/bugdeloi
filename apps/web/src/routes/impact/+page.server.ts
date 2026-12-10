import { CACHE } from '#lib/server/http.ts'
import {
  buildImpactExamples,
  type ImpactResult,
  impactHref,
  listImpactCodes,
  parseImpactQuery,
  simulateAmendmentImpact,
} from '#lib/server/impact.ts'
import { optional } from '#lib/server/optional.ts'
import type { PageServerLoad } from './$types'

const SIMULATION_TIMEOUT_MS = 5000

export const load: PageServerLoad = async ({ url, setHeaders }) => {
  const codesResult = await optional(listImpactCodes(), null, 'liste des codes pour /impact', 2500)
  const codesUnavailable = codesResult === null
  const codes = codesResult ?? []
  const examples = buildImpactExamples(codes).map((ex) => ({
    ...ex,
    href: impactHref(ex),
  }))

  const parsed = parseImpactQuery(url.searchParams)
  if (parsed.status === 'empty') {
    setHeaders({ 'cache-control': codesUnavailable ? CACHE.none : CACHE.data })
    return {
      codes,
      codesUnavailable,
      examples,
      query: null,
      result: null,
    }
  }

  if (parsed.status === 'invalid') {
    setHeaders({ 'cache-control': codesUnavailable ? CACHE.none : CACHE.data })
    const result: ImpactResult = {
      status: 'invalid',
      query: parsed.query,
      reason: parsed.reason,
      message: parsed.message,
      durationMs: 0,
    }
    return {
      codes,
      codesUnavailable,
      examples,
      query: parsed.query,
      result,
    }
  }

  if (codesUnavailable) {
    setHeaders({ 'cache-control': CACHE.none })
    const result: ImpactResult = {
      status: 'unavailable',
      query: parsed.query,
      message: 'La liste des codes suivis est momentanément indisponible. Réessayez dans un instant.',
      durationMs: 0,
    }
    return {
      codes,
      codesUnavailable,
      examples,
      query: parsed.query,
      result,
    }
  }

  const t0 = performance.now()
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), SIMULATION_TIMEOUT_MS)

  let result: ImpactResult
  try {
    result = await simulateAmendmentImpact(parsed.query, codes, {
      deadlineMs: SIMULATION_TIMEOUT_MS,
      signal: controller.signal,
    })
  } catch (e: unknown) {
    console.error('[impact] simulation interrompue ou indisponible', e)
    result = {
      status: 'unavailable',
      query: parsed.query,
      message: 'La simulation n’a pas pu aboutir dans le délai imparti. Réessayez dans un instant.',
      durationMs: Math.round(performance.now() - t0),
    }
  } finally {
    clearTimeout(timer)
  }

  const isTemporaryFallback =
    result.status === 'unavailable' ||
    (result.status === 'ok' && (result.indirectUnavailable || result.directLimits.textUnavailable))

  setHeaders({ 'cache-control': isTemporaryFallback ? CACHE.none : CACHE.data })

  return {
    codes,
    codesUnavailable,
    examples,
    query: parsed.query,
    result,
  }
}
