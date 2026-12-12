import { CODES } from '@bugdeloi/core/legi'
import { CACHE } from '#lib/server/http.ts'
import { getLevelCounts } from '#lib/server/level-counts.ts'
import { availableByRole, availableTasks, type DeskRole } from '#lib/server/work.ts'
import type { PageServerLoad } from './$types'

const PAGE_SIZE = 40
type CodeKey = keyof typeof CODES

/** Libellés courts du filtre ; le type impose une entrée par code suivi. */
const CODE_FILTER_LABEL: Record<CodeKey, string> = {
  CGI: 'Impôts',
  CSS: 'Sécurité sociale',
  CCH: 'Construction et habitation',
  CT: 'Travail',
  CASF: 'Action sociale et familles',
  CR: 'Route',
  CCONS: 'Consommation',
  CMF: 'Monétaire et financier',
}
const CODE_OPTIONS = [
  { key: '', label: 'Tous les codes' },
  ...(Object.keys(CODES) as CodeKey[]).map((key) => ({ key, label: `${CODE_FILTER_LABEL[key]} (${key})` })),
]

function parseRole(raw: string | null): DeskRole {
  if (raw === 'translate') return 'translate'
  if (raw === 'oracle') return 'oracle'
  return 'analyst'
}

function parseCode(raw: string | null): CodeKey | null {
  return raw && Object.hasOwn(CODES, raw) ? (raw as CodeKey) : null
}

/** Numéro d'article : lettres, chiffres, tirets, espaces (« L821-2 », « 278 bis »). */
function parseQuery(raw: string | null): string | null {
  const q = raw?.trim() ?? ''
  return /^[\p{L}\d][\p{L}\d .-]{0,23}$/u.test(q) ? q : null
}

export const load: PageServerLoad = async ({ url, setHeaders }) => {
  setHeaders({ 'cache-control': CACHE.live })
  const role = parseRole(url.searchParams.get('role'))
  const code = parseCode(url.searchParams.get('code'))
  const q = parseQuery(url.searchParams.get('q'))
  const page = Math.max(1, Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1)

  const [byRole, list, levels] = await Promise.all([
    availableByRole(),
    availableTasks({ role, code: code ? CODES[code].id : null, q }, page, PAGE_SIZE),
    getLevelCounts(),
  ])

  return {
    role,
    code,
    codeOptions: CODE_OPTIONS,
    q,
    page,
    pageSize: PAGE_SIZE,
    total: list.total,
    totalPages: Math.max(1, Math.ceil(list.total / PAGE_SIZE)),
    items: list.items,
    byRole,
    /** Articles au niveau N1 (analysés), pour expliquer une liste de traductions vide. */
    analysed: levels.N1,
    enabled: process.env.DESK_ENABLED === '1',
  }
}
