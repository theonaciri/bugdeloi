import {
  FINDING_CATEGORIES,
  FINDING_ID_RE,
  FINDING_STAGES,
  FINDING_STATUSES,
  FINDING_TYPES,
  isFindingCategory,
  isFindingStage,
  isFindingStatus,
} from '@bugdeloi/core/findings'
import { LEGIARTI_RE, legifranceArticleUrl } from '@bugdeloi/core/legi'
import { DATE_DE_CALCUL } from '@bugdeloi/sociofiscal'
import summary from '../../../../../replications/c0.3/summary.json'
import { joinText } from '../join-text.ts'
import { readVerifications } from './c03-verifications.ts'
import { CACHE } from './http.ts'
import {
  article,
  CODE_KEYS,
  type CodeKey,
  cachedSnapshot,
  FINDINGS_LIMIT_MAX,
  FINDINGS_NOTE,
  FINDINGS_OFFSET_MAX,
  findingDetail,
  isCodeKey,
  isFindingType,
  isSearchQuery,
  SEARCH_LIMIT_MAX,
  SEARCH_QUERY_MAX,
  searchCatalog,
  type WorkingFindingsOptions,
  workingFindings,
} from './queries.ts'
import {
  catalogue,
  executerChasseFalaises,
  executerSimulation,
  executerSimulationReforme,
  executerTransition,
  lireEnquetes,
  schemas,
} from './sociofiscal-api.ts'

const protocolVersion = '2025-03-26'
const serverInfo = { name: 'bugdeloi', version: '0.2.0' }
const endpoint = '/api/mcp'

const instructions =
  'BugDeLoi 2.0 · Oracle Juridique. Les simulations dépendent des hypothèses indiquées. Les badges Compilé, Confronté et Éprouvé concernent un périmètre et une version de droit. Les niveaux suivants appartiennent aux archives. ' +
  'BugDeLoi documente la formalisation du droit français. N0 brut, N1 ancré, N2 compilé, N3 testé, ' +
  'N4 éprouvé. ★ indique une formalisation de référence externe de la version en vigueur ' +
  'dont la suite de tests a réussi dans notre environnement. ' +
  FINDINGS_NOTE

function tool(
  name: string,
  description: string,
  properties: Record<string, object> = {},
  required: string[] = [],
) {
  return {
    name,
    description,
    inputSchema: { type: 'object', properties, required, additionalProperties: false },
    annotations: { readOnlyHint: true, openWorldHint: false },
  }
}

const codeProperty = { type: 'string', enum: CODE_KEYS }
const oracle = [
  {
    name: 'simuler_situation',
    description:
      'Calculer l’impôt 2026, les allocations familiales, l’APL, le RSA et la prime d’activité avec la trace des alinéas LEGI. Logement et activité en métropole uniquement.',
    schema: schemas.simulation,
    run: executerSimulation,
  },
  {
    name: 'comparer_transition',
    description:
      'Comparer deux revenus annuels (+1 € par défaut), le taux marginal effectif et les étapes basculées. La variation doit être non nulle.',
    schema: schemas.transition,
    run: executerTransition,
  },
  {
    name: 'chasser_falaises',
    description:
      'Repérer les pertes et pics marginaux entre min et max (0 à 60 000 € par défaut, pas de 1 €). Un pas plus grand peut masquer des falaises.',
    schema: schemas.chasse,
    run: executerChasseFalaises,
  },
  {
    name: 'simuler_reforme',
    description: `Comparer le droit de référence au ${DATE_DE_CALCUL} et un scénario de réforme pour ce foyer et cinq foyers types, avec hypothèses. Le scénario n’est pas une prévision du droit futur.`,
    schema: schemas.reforme,
    run: executerSimulationReforme,
  },
  {
    name: 'lister_enquetes',
    description:
      'Lire les six enquêtes socio-fiscales ou un dossier par slug, avec son statut et ses limites.',
    schema: schemas.enquetes,
    run: (args: Record<string, unknown>) => lireEnquetes(args.slug),
  },
]
const tools = [
  tool(
    'get_project_snapshot',
    'Consulter les codes, les exécutions des tests C0.1, le balayage C0.2, le guichet et le journal.',
  ),
  tool(
    'search_articles',
    'Rechercher des articles en vigueur et des constats actifs.',
    {
      query: { type: 'string', minLength: 1, maxLength: SEARCH_QUERY_MAX },
      code: codeProperty,
      limit: { type: 'integer', minimum: 1, maximum: SEARCH_LIMIT_MAX },
    },
    ['query'],
  ),
  tool(
    'get_article',
    'Lire une version LEGI, son texte, son empreinte, son niveau et sa couverture.',
    {
      legiarti: { type: 'string', pattern: LEGIARTI_RE.source },
    },
    ['legiarti'],
  ),
  tool('list_findings', 'Parcourir les constats publics par catégorie, type ou étape.', {
    category: { type: 'string', enum: FINDING_CATEGORIES },
    stage: { type: 'string', enum: FINDING_STAGES },
    status: { type: 'string', enum: FINDING_STATUSES, description: 'Alias historique de stage.' },
    type: { type: 'string', enum: FINDING_TYPES },
    code: codeProperty,
    limit: { type: 'integer', minimum: 1, maximum: FINDINGS_LIMIT_MAX },
    offset: { type: 'integer', minimum: 0, maximum: FINDINGS_OFFSET_MAX },
  }),
  tool(
    'get_finding',
    'Lire le certificat, les extraits, la reproduction indépendante et la commande de reproduction.',
    {
      id: { type: 'string', pattern: FINDING_ID_RE.source, examples: ['F-2026-1120'] },
    },
    ['id'],
  ),
  tool(
    'get_c03_experiment',
    'Consulter les scores, les cas et les revues indépendantes de l’expérience C0.3.',
  ),
  ...oracle.map(({ name, description, schema }) =>
    tool(name, description, schema.properties, schema.required),
  ),
]

const resources = [
  { uri: 'bugdeloi://enquetes', name: 'Enquêtes socio-fiscales', mimeType: 'application/json' },
  { uri: 'bugdeloi://reformes', name: 'Catalogue des réformes', mimeType: 'application/json' },
  { uri: 'bugdeloi://snapshot', name: 'Instantané du projet', mimeType: 'application/json' },
  { uri: 'bugdeloi://c03-experiment', name: 'Expérience C0.3', mimeType: 'application/json' },
  { uri: 'bugdeloi://join-instructions', name: 'Instructions de participation', mimeType: 'text/plain' },
]

export function mcpManifest(origin: string) {
  const url = new URL(endpoint, origin).href
  return {
    name: 'bugdeloi-mcp',
    version: serverInfo.version,
    protocolVersion,
    endpoint,
    tools,
    resources,
    usage: {
      'Claude Code': `claude mcp add --transport http bugdeloi ${url}`,
      Codex: `codex mcp add bugdeloi --url ${url}`,
      Cursor: JSON.stringify({ mcpServers: { bugdeloi: { url } } }, null, 2),
    },
  }
}

function c03Experiment(reports: Record<string, string>) {
  const reportsUrl = 'https://github.com/theonaciri/bugdeloi/blob/main/docs/audits/verifications'
  return {
    ...summary,
    currency: 'EUR',
    cases: summary.cases.map((row) => ({
      ...row,
      expected: typeof row.expected === 'number' ? row.expected / 100 : row.expected,
      actual: typeof row.actual === 'number' ? row.actual / 100 : row.actual,
    })),
    verifications: {
      Test3: readVerifications('Test3', reports, reportsUrl),
      Test12: readVerifications('Test12', reports, reportsUrl),
    },
  }
}

type SearchOptions = { code?: CodeKey; limit?: number }
type McpSources = {
  snapshot: () => Promise<object>
  search: (query: string, options: SearchOptions) => Promise<object>
  article: (id: string) => Promise<object | null>
  findings: (options: WorkingFindingsOptions) => Promise<object>
  finding: (id: string) => Promise<object | null>
  experiment: () => object
  join: () => string
}

function dataSources(origin: string, reports: Record<string, string>): McpSources {
  return {
    snapshot: () => cachedSnapshot(),
    search: searchCatalog,
    async article(id) {
      const result = await article(id)
      return result && { ...result, url: legifranceArticleUrl(id) }
    },
    async findings(options) {
      return {
        ...(await workingFindings(options)),
        category: options.category ?? null,
        stage: options.stage ?? null,
        status: options.stage === 'removed' ? null : (options.stage ?? null),
        note: FINDINGS_NOTE,
      }
    },
    async finding(id) {
      const detail = await findingDetail(id)
      if (!detail) return null
      const certificate: unknown = JSON.parse(detail.certificate)
      return { ...detail, certificate }
    },
    experiment: () => c03Experiment(reports),
    join: () => joinText(origin, process.env.DESK_ENABLED === '1'),
  }
}

type RpcId = number | string | null
const errors = {
  [-32700]: 'Parse error',
  [-32600]: 'Invalid Request',
  [-32601]: 'Method not found',
  [-32602]: 'Invalid params',
  [-32603]: 'Internal error',
  [-32002]: 'Resource not found',
} as const
type RpcCode = keyof typeof errors
const rpcError = (id: RpcId, code: RpcCode, message: string = errors[code]) => ({
  jsonrpc: '2.0',
  id,
  error: { code, message },
})
const rpcResult = (id: RpcId, result: object) => ({ jsonrpc: '2.0', id, result })

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRpcId(value: unknown): value is string | number {
  return typeof value === 'string' || (typeof value === 'number' && Number.isInteger(value))
}

function validInteger(value: unknown, min: number, max: number): value is number | undefined {
  return (
    value === undefined ||
    (typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max)
  )
}

function validCode(value: unknown): value is CodeKey | undefined {
  return value === undefined || (typeof value === 'string' && isCodeKey(value))
}

function validIdentifier(id: unknown, pattern: RegExp): id is string {
  return typeof id === 'string' && id.length <= 64 && pattern.test(id) && !/\s/u.test(id)
}

async function callTool(params: Record<string, unknown>, sources: McpSources) {
  const { name, arguments: args = {} } = params
  const definition = tools.find((tool) => tool.name === name)
  if (
    !definition ||
    !isRecord(args) ||
    Object.keys(args).some((key) => !Object.hasOwn(definition.inputSchema.properties, key))
  ) {
    return null
  }
  const operation = oracle.find((o) => o.name === name)
  if (operation) {
    try {
      return operation.run(args)
    } catch (e) {
      if (e instanceof RangeError) return e
      throw e
    }
  }
  switch (name) {
    case 'get_project_snapshot':
      return sources.snapshot()
    case 'search_articles': {
      const { query, code, limit } = args
      if (isSearchQuery(query) && validCode(code) && validInteger(limit, 1, SEARCH_LIMIT_MAX)) {
        return sources.search(query.trim(), { code, limit })
      }
      return null
    }
    case 'get_article':
      return validIdentifier(args.legiarti, LEGIARTI_RE)
        ? ((await sources.article(args.legiarti)) ?? { article: null })
        : null
    case 'list_findings': {
      const { category, stage, status, type, code, limit, offset } = args
      if (
        (category === undefined || isFindingCategory(category)) &&
        (stage === undefined || (isFindingStage(stage) && status === undefined)) &&
        (status === undefined || isFindingStatus(status)) &&
        (type === undefined || (typeof type === 'string' && isFindingType(type))) &&
        validCode(code) &&
        validInteger(limit, 1, FINDINGS_LIMIT_MAX) &&
        validInteger(offset, 0, FINDINGS_OFFSET_MAX)
      ) {
        return sources.findings({ category, stage: stage ?? status, type, code, limit, offset })
      }
      return null
    }
    case 'get_finding':
      return validIdentifier(args.id, FINDING_ID_RE)
        ? ((await sources.finding(args.id)) ?? { finding: null })
        : null
    case 'get_c03_experiment':
      return sources.experiment()
    default:
      return null
  }
}

/** Ce qu'un point d'accès MCP expose. Le protocole est commun au serveur public et au guichet. */
export interface McpSurface {
  serverInfo: { name: string; version: string }
  instructions: string
  tools: object[]
  resources: { uri: string; mimeType: string }[]
  /** Résultat complet d'un outil, ou `null` si les paramètres sont invalides. */
  call: (params: Record<string, unknown>) => Promise<object | null>
  read: (uri: string) => Promise<string>
}

function publicSurface(sources: McpSources): McpSurface {
  return {
    serverInfo,
    instructions,
    tools,
    resources,
    async call(params) {
      const data = await callTool(params, sources)
      if (data instanceof RangeError)
        return { isError: true, content: [{ type: 'text', text: data.message }] }
      return (
        data && {
          content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
          structuredContent: data,
        }
      )
    },
    async read(uri) {
      if (uri === 'bugdeloi://enquetes') return JSON.stringify(lireEnquetes())
      if (uri === 'bugdeloi://reformes') return JSON.stringify(catalogue)
      return uri === 'bugdeloi://join-instructions'
        ? sources.join()
        : JSON.stringify(
            uri === 'bugdeloi://snapshot' ? await sources.snapshot() : sources.experiment(),
            null,
            2,
          )
    },
  }
}

async function dispatch(message: unknown, surface: McpSurface) {
  if (!isRecord(message) || message.jsonrpc !== '2.0') return rpcError(null, -32600)
  const id = message.id
  if (typeof message.method !== 'string') {
    // Les réponses du client n’ont aucun effet sur ce serveur sans session.
    if (!Object.hasOwn(message, 'method') && isRpcId(id)) {
      if (Object.hasOwn(message, 'result') && !Object.hasOwn(message, 'error')) return null
      const error = message.error
      if (
        !Object.hasOwn(message, 'result') &&
        isRecord(error) &&
        typeof error.code === 'number' &&
        Number.isInteger(error.code) &&
        typeof error.message === 'string'
      )
        return null
    }
    return rpcError(null, -32600)
  }
  if (id !== undefined && !isRpcId(id)) return rpcError(null, -32600)
  const params = message.params ?? {}
  if (id === undefined) return null
  if (!isRecord(params) || message.params === null) return rpcError(id, -32602)

  try {
    switch (message.method) {
      case 'initialize': {
        const { protocolVersion: requested, capabilities, clientInfo } = params
        if (
          typeof requested !== 'string' ||
          !requested ||
          !isRecord(capabilities) ||
          !isRecord(clientInfo) ||
          typeof clientInfo.name !== 'string' ||
          typeof clientInfo.version !== 'string'
        )
          return rpcError(id, -32602)
        return rpcResult(id, {
          protocolVersion,
          capabilities: { tools: {}, resources: {} },
          serverInfo: surface.serverInfo,
          instructions: surface.instructions,
        })
      }
      case 'ping':
        return rpcResult(id, {})
      case 'tools/list':
        return rpcResult(id, { tools: surface.tools })
      case 'tools/call': {
        const result = await surface.call(params)
        return result ? rpcResult(id, result) : rpcError(id, -32602)
      }
      case 'resources/list':
        return rpcResult(id, { resources: surface.resources })
      case 'resources/read': {
        if (typeof params.uri !== 'string') return rpcError(id, -32602)
        const resource = surface.resources.find(({ uri }) => uri === params.uri)
        if (!resource) return rpcError(id, -32002)
        const { uri, mimeType } = resource
        const text = await surface.read(uri)
        return rpcResult(id, { contents: [{ uri, mimeType, text }] })
      }
      default:
        return rpcError(id, -32601)
    }
  } catch (error) {
    console.error('[mcp]', error)
    return rpcError(id, -32603)
  }
}

export function mcpOriginAllowed(request: Request, origin: string): boolean {
  const header = request.headers.get('origin')
  return header === null || header === origin
}

export function acceptsSse(request: Request): boolean {
  return accepts(request, 'text/event-stream')
}

function accepts(request: Request, type: string): boolean {
  return (
    request.headers
      .get('accept')
      ?.split(',')
      .some((entry) => {
        const [media, ...params] = entry.trim().toLowerCase().split(';')
        return media?.trim() === type && !params.some((param) => /^\s*q\s*=\s*0(?:\.0*)?\s*$/u.test(param))
      }) ?? false
  )
}

const noStore = { 'cache-control': CACHE.none }
const maxMessages = 32

/** Transport stateless. Une requête POST reçoit une réponse JSON ou un 202 vide. */
export async function handleMcpPost(
  request: Request,
  origin: string,
  reports: Record<string, string> = {},
  sources: Partial<McpSources> = {},
): Promise<Response> {
  return serveMcp(request, origin, publicSurface({ ...dataSources(origin, reports), ...sources }))
}

/** `sequentiel` : les appels d'un lot se suivent, pour qu'un seul client n'occupe pas tout le pool. */
export async function serveMcp(
  request: Request,
  origin: string,
  surface: McpSurface,
  sequentiel = false,
): Promise<Response> {
  if (!mcpOriginAllowed(request, origin)) return new Response(null, { status: 403, headers: noStore })
  if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json') {
    return new Response(null, { status: 415, headers: noStore })
  }
  if (
    request.headers.has('accept') &&
    !['application/json', 'application/*', '*/*'].some((type) => accepts(request, type))
  ) {
    return new Response(null, { status: 406, headers: noStore })
  }

  let payload: unknown
  try {
    payload = await request.json()
  } catch {
    return Response.json(rpcError(null, -32700), { status: 400, headers: noStore })
  }
  if (Array.isArray(payload)) {
    if (payload.length === 0 || payload.length > maxMessages) {
      return Response.json(rpcError(null, -32600), { headers: noStore })
    }
    const lourds = payload.filter(
      (m) =>
        isRecord(m) &&
        m.method === 'tools/call' &&
        isRecord(m.params) &&
        (m.params.name === 'chasser_falaises' || m.params.name === 'simuler_reforme'),
    )
    if (lourds.length > 1)
      return Response.json(
        rpcError(null, -32602, 'Un seul appel à chasser_falaises ou simuler_reforme est autorisé par lot.'),
        { headers: noStore },
      )
    const responses: object[] = []
    if (sequentiel) {
      for (const message of payload) {
        const response = await dispatch(message, surface)
        if (response) responses.push(response)
      }
    } else {
      const all = await Promise.all(payload.map((message: unknown) => dispatch(message, surface)))
      responses.push(...all.filter((response) => response !== null))
    }
    return responses.length > 0
      ? Response.json(responses, { headers: noStore })
      : new Response(null, { status: 202, headers: noStore })
  }

  const response = await dispatch(payload, surface)
  return response
    ? Response.json(response, { headers: noStore })
    : new Response(null, { status: 202, headers: noStore })
}
