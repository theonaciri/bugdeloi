import { isFindingCategory, isFindingStage, isFindingStatus } from '@bugdeloi/core/findings'
import { CACHE } from '#lib/server/http.ts'
import {
  FINDINGS_LIMIT_MAX,
  FINDINGS_NOTE,
  FINDINGS_OFFSET_MAX,
  isCodeKey,
  isFindingType,
  workingFindings,
} from '#lib/server/queries.ts'
import type { RequestHandler } from './$types'

export const GET: RequestHandler = async ({ url }) => {
  const params = url.searchParams
  const stage = params.get('stage') ?? undefined
  const status = params.get('status') ?? undefined
  const category = params.get('category') ?? undefined
  const type = params.get('type') ?? undefined
  const code = params.get('code') ?? undefined
  const limit = params.get('limit') ?? '20'
  const offset = params.get('offset') ?? '0'
  const keys = new Set(params.keys())

  if (
    keys.size !== params.size ||
    [...keys].some(
      (key) => !['category', 'stage', 'status', 'type', 'code', 'limit', 'offset'].includes(key),
    ) ||
    (stage !== undefined && (!isFindingStage(stage) || status !== undefined)) ||
    (status !== undefined && !isFindingStatus(status)) ||
    (category !== undefined && !isFindingCategory(category)) ||
    (type !== undefined && !isFindingType(type)) ||
    (code !== undefined && !isCodeKey(code)) ||
    !/^[1-9]\d{0,2}$/u.test(limit) ||
    Number(limit) > FINDINGS_LIMIT_MAX ||
    !/^\d{1,10}$/u.test(offset) ||
    Number(offset) > FINDINGS_OFFSET_MAX
  ) {
    return Response.json(
      { error: 'invalid_parameters' },
      { status: 400, headers: { 'cache-control': CACHE.none } },
    )
  }

  const result = await workingFindings({
    category,
    stage: stage ?? status,
    type,
    code,
    limit: Number(limit),
    offset: Number(offset),
  })
  return Response.json(
    {
      ...result,
      category: category ?? null,
      stage: stage ?? status ?? null,
      status: stage === 'removed' ? null : (stage ?? status ?? null),
      note: FINDINGS_NOTE,
    },
    { headers: { 'cache-control': CACHE.live } },
  )
}
