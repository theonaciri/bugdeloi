/**
 * Schéma des cas d'oracle YAML (AGENTS.md §4.3) et générateur de tests Catala `#[test]`.
 *
 * Module pur (sans dépendance à Bun ni à PostgreSQL) : le parseur YAML est fourni par l'appelant
 * (ex. `Bun.YAML.parse`), puis `validateOracleCases` contrôle la structure et `generateOracleCatalaFile`
 * produit un fichier `.catala_fr` autonome exécutable par `clerk test`.
 */

export const ORACLE_SOURCE_KINDS = [
  'bofip_example',
  'brochure_officielle',
  'inria_test',
  'dgfip_m',
  'openfisca_test',
  'derivation_manuelle',
  'llm_blind',
] as const
export type OracleSourceKind = (typeof ORACLE_SOURCE_KINDS)[number]

/** Sources non-LLM éligibles à elles seules pour le seuil N3 (AGENTS.md §4.1). */
export const NON_LLM_ORACLE_KINDS: readonly OracleSourceKind[] = [
  'bofip_example',
  'brochure_officielle',
  'inria_test',
  'dgfip_m',
  'openfisca_test',
]

export type OracleScalar = string | number | boolean
export type OracleValue = OracleScalar | null | OracleValue[] | { [key: string]: OracleValue }

export interface OracleSource {
  kind: OracleSourceKind
  ref: string
  url?: string
  retrieved: string
  legal_units: string[]
}

export interface OracleAuthor {
  handle: string
  role: string
  family: string
  model_declared?: string
}

export interface OracleCase {
  id: string
  interface: string
  module?: string
  source: OracleSource
  author: OracleAuthor
  blind_to: string[]
  inputs: Record<string, OracleValue>
  expected: Record<string, OracleValue>
  derivation?: string
}

export interface OracleValidationResult {
  cases: OracleCase[]
  errors: string[]
}

const ID_RE = /^[a-z0-9][a-z0-9._-]*$/i
const INTERFACE_RE = /^(\p{Lu}[\p{L}\p{N}_]*)@(v\d+)$/u
const LEGAL_UNIT_RE = /^(LEGIARTI\d{12})@(\d{4}-\d{2}-\d{2})$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const MAX_VALUE_DEPTH = 8
const MAX_VALUE_NODES = 10_000
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v) && !(v instanceof Date)
}

function isScalar(v: unknown): v is OracleScalar {
  return typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean'
}

function normalizeOracleValue(
  v: unknown,
  depth = 0,
  budget = { remaining: MAX_VALUE_NODES },
): { ok: true; value: OracleValue } | { ok: false; reason: string } {
  if (depth > MAX_VALUE_DEPTH) return { ok: false, reason: 'imbrication trop profonde' }
  if (budget.remaining <= 0) return { ok: false, reason: 'structure trop volumineuse' }
  budget.remaining -= 1
  if (v === null) return { ok: true, value: null }
  if (isScalar(v)) return { ok: true, value: v }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return { ok: false, reason: 'date invalide' }
    return { ok: true, value: v.toISOString().slice(0, 10) }
  }
  if (Array.isArray(v)) {
    const items: OracleValue[] = []
    for (const item of v) {
      const normalized = normalizeOracleValue(item, depth + 1, budget)
      if (!normalized.ok) return normalized
      items.push(normalized.value)
    }
    return { ok: true, value: items }
  }
  if (isRecord(v)) {
    const out: Record<string, OracleValue> = Object.create(null)
    for (const [k, val] of Object.entries(v)) {
      if (FORBIDDEN_KEYS.has(k)) return { ok: false, reason: `clé réservée \`${k}\` interdite` }
      const normalized = normalizeOracleValue(val, depth + 1, budget)
      if (!normalized.ok) return { ok: false, reason: `champ \`${k}\` (${normalized.reason})` }
      out[k] = normalized.value
    }
    return { ok: true, value: out }
  }
  return { ok: false, reason: 'type YAML non pris en charge' }
}

function isValidIsoCalendarDate(s: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m?.[1] || !m[2] || !m[3]) return false
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])
  if (month < 1 || month > 12 || day < 1 || day > 31) return false
  const dt = new Date(Date.UTC(year, month - 1, day))
  dt.setUTCFullYear(year)
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

function asDateString(v: unknown): string | null {
  if (typeof v === 'string') {
    const trimmed = v.trim()
    if (ISO_DATE_RE.test(trimmed) && isValidIsoCalendarDate(trimmed)) return trimmed
  }
  if (v instanceof Date && !Number.isNaN(v.getTime())) return v.toISOString().slice(0, 10)
  return null
}

/** Valide une liste de cas d'oracle déjà parsée depuis YAML. */
export function validateOracleCases(raw: unknown, fileLabel: string): OracleValidationResult {
  const errors: string[] = []
  const cases: OracleCase[] = []

  const list = Array.isArray(raw) ? raw : isRecord(raw) ? [raw] : null
  if (!list || list.length === 0) {
    return { cases: [], errors: [`${fileLabel} : le fichier YAML doit contenir au moins un cas d'oracle.`] }
  }

  const seenIds = new Set<string>()

  for (let i = 0; i < list.length; i++) {
    const entry = list[i]
    const prefix = `${fileLabel}[${i}]`
    if (!isRecord(entry)) {
      errors.push(`${prefix} : un cas d'oracle doit être un objet YAML.`)
      continue
    }

    const id = typeof entry.id === 'string' ? entry.id.trim() : ''
    if (!ID_RE.test(id)) {
      errors.push(`${prefix} : identifiant \`id\` invalide ou absent.`)
      continue
    }
    if (seenIds.has(id)) {
      errors.push(`${prefix} (${id}) : identifiant en doublon dans le fichier.`)
      continue
    }
    seenIds.add(id)

    const iface = typeof entry.interface === 'string' ? entry.interface.trim() : ''
    if (!INTERFACE_RE.test(iface)) {
      errors.push(`${prefix} (${id}) : \`interface\` doit respecter le format \`Nom@vN\`.`)
      continue
    }

    const mod = typeof entry.module === 'string' && entry.module.trim() ? entry.module.trim() : undefined

    if (!isRecord(entry.source)) {
      errors.push(`${prefix} (${id}) : bloc \`source\` absent.`)
      continue
    }
    const kind = entry.source.kind
    if (typeof kind !== 'string' || !(ORACLE_SOURCE_KINDS as readonly string[]).includes(kind)) {
      errors.push(`${prefix} (${id}) : \`source.kind\` inconnu (${String(kind)}).`)
      continue
    }
    const ref = typeof entry.source.ref === 'string' ? entry.source.ref.trim() : ''
    if (!ref) {
      errors.push(`${prefix} (${id}) : \`source.ref\` obligatoire.`)
      continue
    }
    const retrieved = asDateString(entry.source.retrieved)
    if (!retrieved) {
      errors.push(`${prefix} (${id}) : \`source.retrieved\` doit être une date AAAA-MM-JJ.`)
      continue
    }
    const rawUnits = entry.source.legal_units
    if (!Array.isArray(rawUnits) || rawUnits.length === 0) {
      errors.push(
        `${prefix} (${id}) : \`source.legal_units\` doit lister au moins une unité LEGIARTI@AAAA-MM-JJ.`,
      )
      continue
    }
    const legalUnits: string[] = []
    let badUnit = false
    for (const u of rawUnits) {
      if (typeof u !== 'string' || !LEGAL_UNIT_RE.test(u.trim())) {
        errors.push(`${prefix} (${id}) : unité légale invalide (${String(u)}).`)
        badUnit = true
      } else {
        legalUnits.push(u.trim())
      }
    }
    if (badUnit) continue

    const url =
      typeof entry.source.url === 'string' && entry.source.url.trim() ? entry.source.url.trim() : undefined

    if (!isRecord(entry.author)) {
      errors.push(`${prefix} (${id}) : bloc \`author\` absent.`)
      continue
    }
    const handle = typeof entry.author.handle === 'string' ? entry.author.handle.trim() : ''
    const role = typeof entry.author.role === 'string' ? entry.author.role.trim() : ''
    const family = typeof entry.author.family === 'string' ? entry.author.family.trim() : ''
    if (!handle || !role || !family) {
      errors.push(`${prefix} (${id}) : \`author\` requiert \`handle\`, \`role\` et \`family\`.`)
      continue
    }
    const modelDeclared =
      typeof entry.author.model_declared === 'string' && entry.author.model_declared.trim()
        ? entry.author.model_declared.trim()
        : undefined

    const blindTo = Array.isArray(entry.blind_to)
      ? entry.blind_to.filter((s): s is string => typeof s === 'string')
      : []

    if (!isRecord(entry.inputs) || Object.keys(entry.inputs).length === 0) {
      errors.push(`${prefix} (${id}) : \`inputs\` doit contenir au moins une entrée.`)
      continue
    }
    const inputs: Record<string, OracleValue> = Object.create(null)
    let badField = false
    for (const [k, v] of Object.entries(entry.inputs)) {
      if (FORBIDDEN_KEYS.has(k)) {
        errors.push(`${prefix} (${id}) : entrée \`${k}\` interdite.`)
        badField = true
        continue
      }
      const normalized = normalizeOracleValue(v)
      if (!normalized.ok) {
        errors.push(`${prefix} (${id}) : entrée \`${k}\` invalide (${normalized.reason}).`)
        badField = true
      } else {
        inputs[k] = normalized.value
      }
    }
    if (badField) continue

    if (!isRecord(entry.expected) || Object.keys(entry.expected).length === 0) {
      errors.push(`${prefix} (${id}) : \`expected\` doit contenir au moins une sortie attendue.`)
      continue
    }
    const expected: Record<string, OracleValue> = Object.create(null)
    for (const [k, v] of Object.entries(entry.expected)) {
      if (FORBIDDEN_KEYS.has(k)) {
        errors.push(`${prefix} (${id}) : sortie attendue \`${k}\` interdite.`)
        badField = true
        continue
      }
      const normalized = normalizeOracleValue(v)
      if (!normalized.ok) {
        errors.push(`${prefix} (${id}) : sortie attendue \`${k}\` invalide (${normalized.reason}).`)
        badField = true
      } else {
        expected[k] = normalized.value
      }
    }
    if (badField) continue

    const derivation =
      typeof entry.derivation === 'string' && entry.derivation.trim() ? entry.derivation.trim() : undefined
    if (kind === 'derivation_manuelle' && !derivation) {
      errors.push(`${prefix} (${id}) : \`derivation\` obligatoire pour \`kind: derivation_manuelle\`.`)
      continue
    }

    cases.push({
      id,
      interface: iface,
      ...(mod ? { module: mod } : {}),
      source: {
        kind: kind as OracleSourceKind,
        ref,
        ...(url ? { url } : {}),
        retrieved,
        legal_units: legalUnits,
      },
      author: {
        handle,
        role,
        family,
        ...(modelDeclared ? { model_declared: modelDeclared } : {}),
      },
      blind_to: blindTo,
      inputs,
      expected,
      ...(derivation ? { derivation } : {}),
    })
  }

  return { cases, errors }
}

/** Extrait les identifiants LEGIARTI d'un cas d'oracle (sans la date de version). */
export function oracleLegiartis(c: OracleCase): string[] {
  return c.source.legal_units.map((u) => LEGAL_UNIT_RE.exec(u)?.[1]).filter((id): id is string => Boolean(id))
}

/** Nom du champ d'application Catala extrait de `Nom@vN`. */
export function interfaceScopeName(iface: string): string | null {
  return INTERFACE_RE.exec(iface)?.[1] ?? null
}

/**
 * Un cas compte comme oracle N3 non-LLM s'il porte le rôle `oracle` (jamais `translate`)
 * et provient d'une source officielle / implémentation de référence, ou d'une dérivation
 * manuelle écrite par un humain.
 */
export function isQualifyingNonLlmOracle(c: OracleCase): boolean {
  if (c.author.role !== 'oracle') return false
  if (NON_LLM_ORACLE_KINDS.includes(c.source.kind)) return true
  return (
    c.source.kind === 'derivation_manuelle' && c.author.family === 'humain' && Boolean(c.derivation?.trim())
  )
}

/** Un cas d'oracle indépendant (non-LLM ou LLM aveugle au rôle `oracle`). */
export function isIndependentOracle(c: OracleCase): boolean {
  return c.author.role === 'oracle'
}

export interface FormatContext {
  moduleName: string | null
  enumConstructors: Map<string, string>
  structs?: Map<string, Map<string, string>>
  enums?: Map<string, Map<string, string | null>>
  /** Préfixes de modules explicitement liés (empêchent le repli sur un alias homonyme de `Stdlib_fr`). */
  shadowedStdlibPrefixes?: Set<string>
}

export interface ModuleUse {
  module: string
  alias: string | null
}

export interface ModuleTypes {
  moduleName: string | null
  structs: Map<string, Map<string, string>>
  enums: Map<string, Map<string, string | null>>
  usedModules: string[]
  moduleUses: ModuleUse[]
}

export interface ScopeSchema extends FormatContext {
  sourcePath: string | null
  scopeName: string
  /** Identifiant versionné déclaré pour la portée (`Nom@vN`, par défaut `Nom@v1`). */
  interfaceId?: string
  inputs: Map<string, string>
  outputs: Map<string, string>
  /** Entrées de portée déclarées avec `condition` (définies via `règle c.<champ> rempli / non rempli`). */
  conditionInputs?: Set<string>
  /** Modules importés par le fichier source (`> Usage de ...`). */
  usedModules?: string[]
  /** Directives `> Usage de <Module> [en tant que <Alias>]` du fichier source. */
  moduleUses?: ModuleUse[]
  /** Modules explicitement importés (directement ou transitivement via `> Usage de ...`). */
  explicitModules?: Set<string>
}

const USE_DIRECTIVE_RE =
  /^>\s*Usage\s+de\s+(\p{Lu}[\p{L}\p{N}_]*)(?:\s+en\s+tant\s+que\s+(\p{Lu}[\p{L}\p{N}_]*))?\s*$/gmu

/** Retire tous les blocs Markdown clôturés (```...```) afin de ne pas lire de directives d'exemple. */
function stripFencedBlocks(source: string): string {
  return source.replace(/^```[^\n]*\n[\s\S]*?^```[ \t]*$/gm, '')
}

/**
 * Extrait l'identifiant d'interface versionné (`Nom@vN`) explicitement cité hors blocs clôturés
 * par `Interface \`Nom@vN\`` pour la portée demandée, ou `Nom@v1` par défaut.
 */
export function extractDeclaredInterfaceId(catalaSource: string, scopeName: string): string {
  const proseOnly = stripFencedBlocks(catalaSource)
  for (const m of proseOnly.matchAll(/Interface\s+`(\p{Lu}[\p{L}\p{N}_]*@v\d+)`/gu)) {
    const candidate = m[1]
    if (candidate && interfaceScopeName(candidate) === scopeName) return candidate
  }
  return `${scopeName}@v1`
}

/** Extrait les directives `> Usage de <Module> [en tant que <Alias>]` hors blocs clôturés (identifiants Unicode Catala 1.3.2). */
export function parseModuleUses(catalaSource: string): ModuleUse[] {
  const prose = stripFencedBlocks(catalaSource)
  const seenUses = new Set<string>()
  const moduleUses: ModuleUse[] = []
  for (const m of prose.matchAll(USE_DIRECTIVE_RE)) {
    const mod = m[1]
    if (!mod) continue
    const alias = m[2] ?? null
    const key = `${mod}:${alias ?? ''}`
    if (seenUses.has(key)) continue
    seenUses.add(key)
    moduleUses.push({ module: mod, alias })
  }
  return moduleUses
}

/** Retire les parenthèses englobantes équilibrées autour d'un type Catala (`(Revenu)` -> `Revenu`). */
function unwrapType(typeName: string): string {
  let t = typeName.trim()
  while (t.startsWith('(') && t.endsWith(')')) {
    let depth = 0
    let wrapsWhole = true
    for (let i = 0; i < t.length - 1; i++) {
      if (t[i] === '(') depth++
      else if (t[i] === ')') depth--
      if (depth === 0) {
        wrapsWhole = false
        break
      }
    }
    if (!wrapsWhole) break
    t = t.slice(1, -1).trim()
  }
  return t
}

/**
 * Résout une seule fois, dans le contexte du module déclarant :
 * 1. les alias explicites (`Alias.Type` -> `Module.Type`) ;
 * 2. les références qualifiées à `Stdlib_fr` (`Date.Mois` -> `Date_fr.Mois`, etc.)
 *    uniquement lorsque le préfixe n'est pas visiblement lié dans ce module.
 */
function resolveSourceTypeExpr(
  typeExpr: string,
  aliasMap: Map<string, string>,
  visibleBindings: Set<string>,
): string {
  const t = unwrapType(typeExpr)
  const opt = /^optionnel\s+de\s+(.+)$/.exec(t)
  if (opt?.[1]) return `optionnel de ${resolveSourceTypeExpr(opt[1], aliasMap, visibleBindings)}`
  const list = /^liste\s+de\s+(.+)$/.exec(t)
  if (list?.[1]) return `liste de ${resolveSourceTypeExpr(list[1], aliasMap, visibleBindings)}`
  const dot = t.indexOf('.')
  if (dot > 0) {
    const prefix = t.slice(0, dot)
    const realMod = aliasMap.get(prefix)
    if (realMod) return `${realMod}${t.slice(dot)}`
    if (!visibleBindings.has(prefix)) {
      const stdlibCanon = STDLIB_FR_CANONICAL_TYPES.get(t)
      if (stdlibCanon) return stdlibCanon
    }
  }
  return t
}

function buildAliasMap(moduleUses: ModuleUse[]): Map<string, string> {
  const map = new Map<string, string>()
  for (const use of moduleUses) {
    if (use.alias) map.set(use.alias, use.module)
  }
  return map
}

function unaliasedModuleSet(
  moduleUses: ModuleUse[] | undefined,
  usedModules: string[] | undefined,
): Set<string> {
  const set = new Set<string>()
  const declared = new Set<string>()
  for (const use of moduleUses ?? []) {
    declared.add(use.module)
    if (use.alias === null) set.add(use.module)
  }
  for (const mod of usedModules ?? []) {
    if (!declared.has(mod)) set.add(mod)
  }
  return set
}

/**
 * Noms de modules effectivement liés dans l'espace de noms source d'un fichier Catala.
 * Avec `> Usage de Date en tant que D`, seul `D` est lié (et non `Date`, qui reste `Stdlib_fr`).
 */
function visibleModuleBindings(
  moduleUses: ModuleUse[] | undefined,
  usedModules: string[] | undefined,
): Set<string> {
  const bindings = new Set<string>()
  const declaredModules = new Set<string>()
  for (const use of moduleUses ?? []) {
    declaredModules.add(use.module)
    bindings.add(use.alias ?? use.module)
  }
  for (const mod of usedModules ?? []) {
    if (!declaredModules.has(mod)) bindings.add(mod)
  }
  return bindings
}

/** Extrait les déclarations de structures et d'énumérations d'un module Catala (y compris multi-lignes). */
export function extractModuleTypes(catalaSource: string): ModuleTypes {
  const modMatch = /^>\s*Module\s+(\p{Lu}[\p{L}\p{N}_]*)\s*$/mu.exec(stripFencedBlocks(catalaSource))
  const moduleName = modMatch?.[1] ?? null
  const moduleUses = parseModuleUses(catalaSource)
  const usedModules = [...new Set(moduleUses.map((u) => u.module))]
  const aliasMap = buildAliasMap(moduleUses)
  const visibleBindings = visibleModuleBindings(moduleUses, usedModules)

  const fenced = [...catalaSource.matchAll(/```(?:catala-metadata|catala)\n([\s\S]*?)```/g)].map(
    (m) => m[1] ?? '',
  )
  const blocks = fenced.length > 0 ? fenced : [catalaSource]
  const structs = new Map<string, Map<string, string>>()
  const enums = new Map<string, Map<string, string | null>>()

  for (const block of blocks) {
    let mode: 'none' | 'enum' | 'struct' = 'none'
    let currentType = ''
    let pending = ''
    const flushMember = () => {
      if (!pending || !currentType) {
        pending = ''
        return
      }
      if (mode === 'struct') {
        const dataMatch = /^donnée\s+([^\s]+)\s+contenu\s+(.+?)\s*$/.exec(pending)
        if (dataMatch?.[1] && dataMatch[2]) {
          structs
            .get(currentType)
            ?.set(dataMatch[1], resolveSourceTypeExpr(dataMatch[2], aliasMap, visibleBindings))
        } else {
          const condMatch = /^condition\s+([^\s]+)\s*$/.exec(pending)
          if (condMatch?.[1]) structs.get(currentType)?.set(condMatch[1], 'booléen')
        }
      } else if (mode === 'enum') {
        const m = /^--\s+([^\s:]+)(?:\s+contenu\s+(.+?))?\s*$/.exec(pending)
        if (m?.[1]) {
          enums
            .get(currentType)
            ?.set(m[1], m[2] ? resolveSourceTypeExpr(m[2], aliasMap, visibleBindings) : null)
        }
      }
      pending = ''
    }

    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/#.*/, '').trimEnd()
      const trimmed = line.trim()
      if (!trimmed) continue
      const structHead = /^déclaration\s+structure\s+([^\s:]+)\s*:/.exec(trimmed)
      if (structHead?.[1]) {
        flushMember()
        mode = 'struct'
        currentType = structHead[1]
        if (!structs.has(currentType)) structs.set(currentType, new Map())
        continue
      }
      const enumHead = /^déclaration\s+énumération\s+([^\s:]+)\s*:/.exec(trimmed)
      if (enumHead?.[1]) {
        flushMember()
        mode = 'enum'
        currentType = enumHead[1]
        if (!enums.has(currentType)) enums.set(currentType, new Map())
        continue
      }
      if (
        /^déclaration\s+/.test(trimmed) ||
        /^champ d'application\s+/.test(trimmed) ||
        /^#\[/.test(trimmed)
      ) {
        flushMember()
        mode = 'none'
        continue
      }
      if (mode === 'struct' && currentType) {
        if (/^(?:donnée|condition)(?:\s+|$)/.test(trimmed)) {
          flushMember()
          pending = trimmed
        } else if (pending) {
          pending = `${pending} ${trimmed}`
        }
      } else if (mode === 'enum' && currentType) {
        if (/^--(?:\s+|$)/.test(trimmed)) {
          flushMember()
          pending = trimmed
        } else if (pending) {
          pending = `${pending} ${trimmed}`
        }
      }
    }
    flushMember()
  }
  return { moduleName, structs, enums, usedModules, moduleUses }
}

/**
 * Types composites de la bibliothèque standard française de Catala 1.3.2 (`Stdlib_fr`),
 * disponibles implicitement dans tout fichier Catala sans directive `> Usage de ...`.
 */
const STDLIB_FR_STRUCTS: ReadonlyArray<readonly [string, ReadonlyArray<readonly [string, string]>]> = [
  [
    'Période.Période',
    [
      ['début', 'date'],
      ['fin', 'date'],
    ],
  ],
  [
    'Period_fr.Période',
    [
      ['début', 'date'],
      ['fin', 'date'],
    ],
  ],
  [
    'MoisAnnée.MoisAnnée',
    [
      ['nom_mois', 'Date_fr.Mois'],
      ['année', 'entier'],
    ],
  ],
  [
    'MonthYear_fr.MoisAnnée',
    [
      ['nom_mois', 'Date_fr.Mois'],
      ['année', 'entier'],
    ],
  ],
]

const STDLIB_FR_ENUMS: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
  [
    'Date.Mois',
    [
      'Janvier',
      'Février',
      'Mars',
      'Avril',
      'Mai',
      'Juin',
      'Juillet',
      'Août',
      'Septembre',
      'Octobre',
      'Novembre',
      'Décembre',
    ],
  ],
  [
    'Date_fr.Mois',
    [
      'Janvier',
      'Février',
      'Mars',
      'Avril',
      'Mai',
      'Juin',
      'Juillet',
      'Août',
      'Septembre',
      'Octobre',
      'Novembre',
      'Décembre',
    ],
  ],
  ['Date.Jour_de_la_semaine', ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']],
  ['Date_fr.Jour_de_la_semaine', ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche']],
]

/**
 * Canonicalise chaque référence implicite `Stdlib_fr` (`Période`, `Période.Période`,
 * `MoisAnnée`, `MoisAnnée.MoisAnnée`, `Date.Mois`, `Date.Jour_de_la_semaine`) vers son
 * module runtime réel (`Period_fr`, `MonthYear_fr`, `Date_fr`) dans le contexte du module
 * déclarant, afin d'éviter toute collision avec un module corpus homonyme (`Date`, etc.).
 */
const STDLIB_FR_CANONICAL_TYPES: ReadonlyMap<string, string> = new Map([
  ['Période', 'Period_fr.Période'],
  ['Période.Période', 'Period_fr.Période'],
  ['MoisAnnée', 'MonthYear_fr.MoisAnnée'],
  ['MoisAnnée.MoisAnnée', 'MonthYear_fr.MoisAnnée'],
  ['Date.Mois', 'Date_fr.Mois'],
  ['Date.Jour_de_la_semaine', 'Date_fr.Jour_de_la_semaine'],
])

const STDLIB_FR_IMPLICIT_ALIASES = new Set([
  'Date',
  'Durée',
  'MoisAnnée',
  'Période',
  'Argent',
  'Entier',
  'Décimal',
  'Liste',
])

const STDLIB_FR_RUNTIME_MODULES = ['Date_fr', 'Period_fr', 'MonthYear_fr'] as const
const STDLIB_FR_RUNTIME_MODULE_SET = new Set<string>(STDLIB_FR_RUNTIME_MODULES)

const STDLIB_FR_STRUCT_MAP: ReadonlyMap<string, Map<string, string>> = new Map(
  STDLIB_FR_STRUCTS.map(([name, fields]) => [name, new Map(fields)]),
)

const STDLIB_FR_ENUM_MAP: ReadonlyMap<string, Map<string, string | null>> = new Map(
  STDLIB_FR_ENUMS.map(([name, variants]) => [name, new Map(variants.map((v) => [v, null]))]),
)

function seedStdlibTypes(
  structs: Map<string, Map<string, string>>,
  enums: Map<string, Map<string, string | null>>,
  shadowedAliases: Set<string>,
): void {
  for (const [name, fields] of STDLIB_FR_STRUCTS) {
    const prefix = name.slice(0, name.indexOf('.'))
    if (!STDLIB_FR_RUNTIME_MODULE_SET.has(prefix) && shadowedAliases.has(prefix)) continue
    if (!structs.has(name)) structs.set(name, new Map(fields))
  }
  for (const [name, variants] of STDLIB_FR_ENUMS) {
    const prefix = name.slice(0, name.indexOf('.'))
    if (!STDLIB_FR_RUNTIME_MODULE_SET.has(prefix) && shadowedAliases.has(prefix)) continue
    if (!enums.has(name)) enums.set(name, new Map(variants.map((v) => [v, null])))
  }
}

function qualifyTypeExpr(
  typeExpr: string,
  ownModule: string | null,
  localNames: Set<string>,
  unaliasedUses: Set<string>,
  visibleBindings: Set<string>,
  modules: Map<string, ModuleTypes>,
): string {
  const t = unwrapType(typeExpr)
  const opt = /^optionnel\s+de\s+(.+)$/.exec(t)
  if (opt?.[1]) {
    return `optionnel de ${qualifyTypeExpr(opt[1], ownModule, localNames, unaliasedUses, visibleBindings, modules)}`
  }
  const list = /^liste\s+de\s+(.+)$/.exec(t)
  if (list?.[1]) {
    return `liste de ${qualifyTypeExpr(list[1], ownModule, localNames, unaliasedUses, visibleBindings, modules)}`
  }
  if (!t.includes('.')) {
    if (localNames.has(t)) return ownModule ? `${ownModule}.${t}` : t
    if (unaliasedUses.has(t)) {
      const target = modules.get(t)
      if (target && (target.structs.has(t) || target.enums.has(t))) return `${t}.${t}`
    }
    if (!visibleBindings.has(t)) {
      const stdlibCanon = STDLIB_FR_CANONICAL_TYPES.get(t)
      if (stdlibCanon) return stdlibCanon
    }
  }
  return t
}

/**
 * Complète un `ScopeSchema` avec les types composites implicites de la bibliothèque standard
 * Catala (`Période.Période`, `MoisAnnée.MoisAnnée`, `Date.Mois`, `Date.Jour_de_la_semaine`)
 * ainsi que les structures et énumérations qualifiées (`Module.Type`) déclarées dans les modules
 * importés (`> Usage de ...`), en conservant leur identité par module et la visibilité Catala 1.3.2.
 */
export function mergeImportedTypes(schema: ScopeSchema, modules: Map<string, ModuleTypes>): ScopeSchema {
  const initialModules = [
    ...new Set([...(schema.usedModules ?? []), ...(schema.moduleUses ?? []).map((u) => u.module)]),
  ]
  const schemaLocalNames = new Set(
    [...(schema.structs?.keys() ?? []), ...(schema.enums?.keys() ?? [])].filter((k) => !k.includes('.')),
  )
  const schemaUnaliased = unaliasedModuleSet(schema.moduleUses, schema.usedModules)
  const schemaVisibleBindings = visibleModuleBindings(schema.moduleUses, schema.usedModules)

  const inputs = new Map<string, string>()
  for (const [k, ftype] of schema.inputs) {
    inputs.set(
      k,
      qualifyTypeExpr(ftype, null, schemaLocalNames, schemaUnaliased, schemaVisibleBindings, modules),
    )
  }
  const outputs = new Map<string, string>()
  for (const [k, ftype] of schema.outputs) {
    outputs.set(
      k,
      qualifyTypeExpr(ftype, null, schemaLocalNames, schemaUnaliased, schemaVisibleBindings, modules),
    )
  }
  const structs = new Map<string, Map<string, string>>()
  for (const [structName, fields] of schema.structs ?? []) {
    const nextFields = new Map<string, string>()
    for (const [f, ftype] of fields) {
      nextFields.set(
        f,
        qualifyTypeExpr(ftype, null, schemaLocalNames, schemaUnaliased, schemaVisibleBindings, modules),
      )
    }
    structs.set(structName, nextFields)
  }
  const enums = new Map<string, Map<string, string | null>>()
  for (const [enumName, variants] of schema.enums ?? []) {
    const nextVariants = new Map<string, string | null>()
    for (const [ctor, ptype] of variants) {
      nextVariants.set(
        ctor,
        ptype === null
          ? null
          : qualifyTypeExpr(ptype, null, schemaLocalNames, schemaUnaliased, schemaVisibleBindings, modules),
      )
    }
    enums.set(enumName, nextVariants)
  }

  const visited = new Set<string>()
  const allExplicitModules = new Set<string>([
    ...(schema.moduleUses ?? []).map((u) => u.module),
    ...(schema.explicitModules ?? []),
  ])
  const queue = [...initialModules]
  while (queue.length > 0) {
    const modName = queue.shift()
    if (!modName || visited.has(modName)) continue
    visited.add(modName)
    const mod = modules.get(modName)
    if (!mod) continue
    for (const use of mod.moduleUses) allExplicitModules.add(use.module)
    const localNames = new Set([...mod.structs.keys(), ...mod.enums.keys()])
    const modUnaliased = unaliasedModuleSet(mod.moduleUses, mod.usedModules)
    const modVisibleBindings = visibleModuleBindings(mod.moduleUses, mod.usedModules)
    for (const [structName, fields] of mod.structs) {
      const qualName = `${modName}.${structName}`
      if (!structs.has(qualName)) {
        const qualFields = new Map<string, string>()
        for (const [f, ftype] of fields) {
          qualFields.set(
            f,
            qualifyTypeExpr(ftype, modName, localNames, modUnaliased, modVisibleBindings, modules),
          )
        }
        structs.set(qualName, qualFields)
      }
    }
    for (const [enumName, variants] of mod.enums) {
      const qualName = `${modName}.${enumName}`
      if (!enums.has(qualName)) {
        const qualVariants = new Map<string, string | null>()
        for (const [ctor, ptype] of variants) {
          qualVariants.set(
            ctor,
            ptype === null
              ? null
              : qualifyTypeExpr(ptype, modName, localNames, modUnaliased, modVisibleBindings, modules),
          )
        }
        enums.set(qualName, qualVariants)
      }
    }
    for (const dep of mod.usedModules) {
      if (!visited.has(dep)) queue.push(dep)
    }
  }

  // Les imports explicites ont priorité : on n'amorce `Stdlib_fr` qu'en repli après leur résolution.
  // Les modules runtime canoniques (`Date_fr`, `Period_fr`, `MonthYear_fr`) restent disponibles même
  // si un alias local porte leur nom (seul un vrai module corpus homonyme déjà résolu ci-dessus prime).
  const shadowedAliases = new Set([...schemaVisibleBindings, ...allExplicitModules])
  seedStdlibTypes(structs, enums, shadowedAliases)

  const allUsedModules = [...new Set([...initialModules, ...visited])]
  return {
    ...schema,
    inputs,
    outputs,
    structs,
    enums,
    usedModules: allUsedModules,
    explicitModules: allExplicitModules,
    shadowedStdlibPrefixes: shadowedAliases,
  }
}

/**
 * Lit les déclarations d'un fichier `.catala_fr` (nom de module éventuel, structures, énumérations,
 * types des entrées/sorties d'un champ d'application, y compris multi-lignes).
 */
export function extractScopeSchema(
  catalaSource: string,
  scopeName: string,
  sourcePath: string | null = null,
): ScopeSchema | null {
  const { moduleName, structs, enums, usedModules, moduleUses } = extractModuleTypes(catalaSource)
  const aliasMap = buildAliasMap(moduleUses)
  const visibleBindings = visibleModuleBindings(moduleUses, usedModules)
  const fenced = [...catalaSource.matchAll(/```(?:catala-metadata|catala)\n([\s\S]*?)```/g)].map(
    (m) => m[1] ?? '',
  )
  // Accepte aussi une signature publique nue (ex. `context_pack.objective` d'une tâche oracle).
  const blocks = fenced.length > 0 ? fenced : [catalaSource]
  const inputs = new Map<string, string>()
  const outputs = new Map<string, string>()
  const conditionInputs = new Set<string>()
  const enumConstructors = new Map<string, string>()
  for (const [enumName, variants] of enums) {
    for (const ctor of variants.keys()) enumConstructors.set(ctor, enumName)
  }
  let foundScope = false

  for (const block of blocks) {
    let mode: 'none' | 'scope' = 'none'
    let pending = ''
    const flushField = () => {
      if (!pending || mode !== 'scope') {
        pending = ''
        return
      }
      const withoutStates = pending.replace(/(?:\s+état\s+[^\s]+)+\s*$/, '')
      const fieldMatch =
        /^((?:(?:entrée|résultat|contexte)\s+)+)([^\s]+)\s+(?:contenu\s+(.+?)|condition)\s*$/.exec(
          withoutStates,
        )
      if (fieldMatch?.[1] && fieldMatch[2]) {
        const quals = new Set(fieldMatch[1].trim().split(/\s+/))
        const fieldName = fieldMatch[2]
        const rawType = fieldMatch[3]
        const isCondition = rawType === undefined
        const fieldType = isCondition ? 'booléen' : resolveSourceTypeExpr(rawType, aliasMap, visibleBindings)
        if (quals.has('entrée') || quals.has('contexte')) {
          inputs.set(fieldName, fieldType)
          if (isCondition) conditionInputs.add(fieldName)
        }
        if (quals.has('résultat')) {
          outputs.set(fieldName, fieldType)
        }
      }
      pending = ''
    }

    for (const rawLine of block.split('\n')) {
      const line = rawLine.replace(/#.*/, '').trimEnd()
      const trimmed = line.trim()
      if (!trimmed) continue
      const scopeHead = /^déclaration\s+champ d'application\s+([^\s:]+)\s*:/.exec(trimmed)
      if (scopeHead) {
        flushField()
        mode = scopeHead[1] === scopeName ? 'scope' : 'none'
        if (mode === 'scope') foundScope = true
        continue
      }
      if (
        /^déclaration\s+/.test(trimmed) ||
        /^champ d'application\s+/.test(trimmed) ||
        /^#\[/.test(trimmed)
      ) {
        flushField()
        mode = 'none'
        continue
      }
      if (mode === 'scope') {
        const isQualifierOnly = /^(?:(?:entrée|résultat|contexte)\s*)+$/.test(pending)
        if (
          /^(?:(?:entrée|résultat|contexte|interne)(?:\s+|$)|[^\s]+\s+champ d'application\b)/.test(trimmed) &&
          !(isQualifierOnly && /^(?:entrée|résultat|contexte)(?:\s+|$)/.test(trimmed))
        ) {
          flushField()
          pending = trimmed
        } else if (pending) {
          pending = `${pending} ${trimmed}`
        }
      }
    }
    flushField()
  }

  if (!foundScope) return null
  const interfaceId = extractDeclaredInterfaceId(catalaSource, scopeName)

  const localNames = new Set([...structs.keys(), ...enums.keys()])
  const emptyModules = new Map<string, ModuleTypes>()
  const emptyUnaliased = new Set<string>()
  for (const [k, ftype] of inputs) {
    inputs.set(k, qualifyTypeExpr(ftype, null, localNames, emptyUnaliased, visibleBindings, emptyModules))
  }
  for (const [k, ftype] of outputs) {
    outputs.set(k, qualifyTypeExpr(ftype, null, localNames, emptyUnaliased, visibleBindings, emptyModules))
  }
  for (const [, fields] of structs) {
    for (const [f, ftype] of fields) {
      fields.set(f, qualifyTypeExpr(ftype, null, localNames, emptyUnaliased, visibleBindings, emptyModules))
    }
  }
  for (const [, variants] of enums) {
    for (const [ctor, ptype] of variants) {
      if (ptype !== null) {
        variants.set(
          ctor,
          qualifyTypeExpr(ptype, null, localNames, emptyUnaliased, visibleBindings, emptyModules),
        )
      }
    }
  }
  return {
    moduleName,
    sourcePath,
    scopeName,
    interfaceId,
    inputs,
    outputs,
    conditionInputs,
    enumConstructors,
    structs,
    enums,
    usedModules,
    moduleUses,
    shadowedStdlibPrefixes: visibleBindings,
  }
}

/** Formate un montant YAML (`"1200 €"`, `"1 200,50 €"`, `1200`) en littéral Catala `argent`. */
function formatCatalaMoney(value: OracleScalar): string {
  if (typeof value === 'number') {
    const fixed = Number.isInteger(value) ? String(value) : value.toFixed(2).replace('.', ',')
    return `${fixed}€`
  }
  const cleaned = String(value)
    .replace(/€/g, '')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace('.', ',')
    .trim()
  if (!/^-?\d+(?:,\d{1,2})?$/.test(cleaned)) {
    throw new Error(`Montant Catala invalide : "${String(value)}"`)
  }
  return `${cleaned}€`
}

/** Formate une durée YAML (`"1 an"`, `"3 mois"`, `"15 jours"`, `"1 an + 2 mois"`) en littéral Catala `durée`. */
function formatCatalaDuration(value: OracleScalar): string {
  const s = String(value).trim()
  const first = /^(-?\d+)\s+(ans?|mois|jours?)(.*)$/i.exec(s)
  if (!first?.[1] || !first[2]) throw new Error(`Durée Catala invalide : "${s}"`)
  const normUnit = (unit: string) => {
    const low = unit.toLowerCase()
    if (low === 'an' || low === 'ans') return 'an'
    if (low === 'jour' || low === 'jours') return 'jour'
    return 'mois'
  }
  const parts = [`${first[1]} ${normUnit(first[2])}`]
  let rest = (first[3] ?? '').trim()
  while (rest.length > 0) {
    const next = /^([+-])\s*(\d+)\s+(ans?|mois|jours?)(.*)$/i.exec(rest)
    if (!next?.[1] || !next[2] || !next[3]) throw new Error(`Durée Catala invalide : "${s}"`)
    parts.push(`${next[1]} ${next[2]} ${normUnit(next[3])}`)
    rest = (next[4] ?? '').trim()
  }
  return parts.length > 1 ? `(${parts.join(' ')})` : (parts[0] as string)
}

/** Formate une valeur YAML (scalaire ou composite) en littéral Catala français selon le type déclaré. */
export function formatCatalaLiteral(
  value: OracleValue,
  typeName: string,
  enumConstructorsOrCtx: Map<string, string> | FormatContext,
  moduleName: string | null = null,
): string {
  const ctx: FormatContext =
    enumConstructorsOrCtx instanceof Map
      ? { moduleName, enumConstructors: enumConstructorsOrCtx }
      : enumConstructorsOrCtx
  const t = unwrapType(typeName)

  const optMatch = /^optionnel\s+de\s+(.+)$/.exec(t)
  if (optMatch?.[1]) {
    const inner = unwrapType(optMatch[1])
    if (value === null || value === 'Absent') return 'Absent'
    if (isRecord(value)) {
      const keys = Object.keys(value)
      if (keys.length === 1 && keys[0] === 'Absent' && value.Absent === null) return 'Absent'
      if (keys.length === 1 && keys[0] === 'Présent') {
        return `(Présent contenu (${formatCatalaLiteral(value.Présent as OracleValue, inner, ctx)}))`
      }
    }
    return `(Présent contenu (${formatCatalaLiteral(value, inner, ctx)}))`
  }

  const listMatch = /^liste\s+de\s+(.+)$/.exec(t)
  if (listMatch?.[1]) {
    if (!Array.isArray(value)) {
      throw new Error(`Liste attendue pour le type Catala "${t}"`)
    }
    const inner = unwrapType(listMatch[1])
    if (value.length === 0) return '[]'
    return `[${value.map((item) => formatCatalaLiteral(item, inner, ctx)).join('; ')}]`
  }

  const dotIdx = t.indexOf('.')
  const typePrefix = dotIdx > 0 ? t.slice(0, dotIdx) : ''
  const allowStdlibFallback =
    !typePrefix ||
    STDLIB_FR_RUNTIME_MODULE_SET.has(typePrefix) ||
    !ctx.shadowedStdlibPrefixes?.has(typePrefix)

  const structFields = ctx.structs?.get(t) ?? (allowStdlibFallback ? STDLIB_FR_STRUCT_MAP.get(t) : undefined)
  if (structFields) {
    if (!isRecord(value)) {
      throw new Error(`Objet YAML attendu pour la structure Catala "${t}"`)
    }
    for (const key of Object.keys(value)) {
      if (!structFields.has(key)) {
        throw new Error(`Champ inconnu "${key}" pour la structure Catala "${t}"`)
      }
    }
    const parts: string[] = []
    for (const [fieldName, fieldType] of structFields) {
      if (!Object.hasOwn(value, fieldName)) {
        throw new Error(`Champ obligatoire "${fieldName}" absent pour la structure Catala "${t}"`)
      }
      parts.push(`-- ${fieldName}: ${formatCatalaLiteral(value[fieldName] as OracleValue, fieldType, ctx)}`)
    }
    const qual = t.includes('.') ? t : ctx.moduleName ? `${ctx.moduleName}.${t}` : t
    return `${qual} { ${parts.join(' ')} }`
  }

  const enumVariants = ctx.enums?.get(t) ?? (allowStdlibFallback ? STDLIB_FR_ENUM_MAP.get(t) : undefined)
  if (enumVariants) {
    const qual = t.includes('.') ? t : ctx.moduleName ? `${ctx.moduleName}.${t}` : t
    if (typeof value === 'string') {
      const ctor = value.trim()
      if (!enumVariants.has(ctor)) {
        throw new Error(`Variante inconnue "${ctor}" pour l'énumération Catala "${t}"`)
      }
      const payloadType = enumVariants.get(ctor)
      if (payloadType !== null && payloadType !== undefined) {
        throw new Error(`La variante "${ctor}" de "${t}" attend un contenu de type "${payloadType}"`)
      }
      return `${qual}.${ctor}`
    }
    if (isRecord(value)) {
      const keys = Object.keys(value)
      if (keys.length !== 1 || !keys[0]) {
        throw new Error(`Objet à une seule clé (nom de variante) attendu pour l'énumération Catala "${t}"`)
      }
      const ctor = keys[0]
      if (!enumVariants.has(ctor)) {
        throw new Error(`Variante inconnue "${ctor}" pour l'énumération Catala "${t}"`)
      }
      const payloadType = enumVariants.get(ctor)
      const payload = value[ctor] as OracleValue
      if (payloadType === null || payloadType === undefined) {
        if (payload === null) return `${qual}.${ctor}`
        throw new Error(`La variante "${ctor}" de "${t}" n'accepte pas de contenu`)
      }
      return `(${qual}.${ctor} contenu (${formatCatalaLiteral(payload, payloadType, ctx)}))`
    }
    throw new Error(`Valeur incompatible avec l'énumération Catala "${t}"`)
  }

  if (!isScalar(value)) {
    throw new Error(`Valeur non scalaire incompatible avec le type Catala "${t}"`)
  }

  if (t === 'booléen') {
    if (typeof value === 'boolean') return value ? 'vrai' : 'faux'
    if (value === 'vrai' || value === 'true') return 'vrai'
    if (value === 'faux' || value === 'false') return 'faux'
    throw new Error(`Booléen Catala invalide : "${String(value)}"`)
  }
  if (t === 'argent') {
    return formatCatalaMoney(value)
  }
  if (t === 'entier') {
    if (typeof value === 'number') {
      if (!Number.isInteger(value)) throw new Error(`Entier Catala invalide : "${String(value)}"`)
      if (!Number.isSafeInteger(value)) {
        throw new Error(
          `Entier Catala hors plage sûre IEEE-754 : "${String(value)}" (entourez la valeur de guillemets dans le YAML)`,
        )
      }
      return String(value)
    }
    if (typeof value === 'string') {
      const cleaned = value.replace(/[\s\u00a0\u202f]/g, '')
      if (!/^-?\d+$/.test(cleaned)) throw new Error(`Entier Catala invalide : "${value}"`)
      if (/^-?0+$/.test(cleaned)) return '0'
      return cleaned.startsWith('-') ? `-${cleaned.slice(1).replace(/^0+/, '')}` : cleaned.replace(/^0+/, '')
    }
    throw new Error(`Entier Catala invalide : "${String(value)}"`)
  }
  if (t === 'décimal') {
    if (typeof value === 'number') {
      return Number.isInteger(value) ? `${value},0` : String(value).replace('.', ',')
    }
    const s = String(value).trim()
    if (s.endsWith('%')) {
      const pct = s
        .slice(0, -1)
        .replace(/[\s\u00a0\u202f]/g, '')
        .replace('.', ',')
      if (!/^-?\d+(?:,\d+)?$/.test(pct)) throw new Error(`Pourcentage Catala invalide : "${s}"`)
      return `${pct}%`
    }
    const dec = s.replace(/[\s\u00a0\u202f]/g, '').replace('.', ',')
    if (!/^-?\d+(?:,\d+)?$/.test(dec)) throw new Error(`Décimal Catala invalide : "${s}"`)
    return dec.includes(',') ? dec : `${dec},0`
  }
  if (t === 'date') {
    const s = String(value).trim()
    if (!ISO_DATE_RE.test(s) || !isValidIsoCalendarDate(s)) {
      throw new Error(`Date Catala invalide : "${s}"`)
    }
    return `|${s}|`
  }
  if (t === 'durée') {
    return formatCatalaDuration(value)
  }
  // Constructeur d'énumération (module externe qualifié ou table de compatibilité)
  const ctor = String(value).trim()
  if (t.includes('.') && /^\p{Lu}[\p{L}\p{N}_]*$/u.test(ctor)) {
    return `${t}.${ctor}`
  }
  const enumName = ctx.enumConstructors.get(ctor)
  if (enumName) {
    return ctx.moduleName ? `${ctx.moduleName}.${enumName}.${ctor}` : `${enumName}.${ctor}`
  }
  throw new Error(`Valeur "${ctor}" incompatible avec le type Catala "${t}"`)
}

function sanitizeScopeId(id: string): string {
  const ascii = id
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return `TestOracle_${ascii || 'Cas'}`
}

/**
 * Génère un fichier `.catala_fr` contenant un scope `#[test]` par cas d'oracle,
 * prêt à être exécuté par `clerk test` contre le module Catala cible.
 */
export function generateOracleCatalaFile(schema: ScopeSchema, cases: OracleCase[]): string {
  const headerDirective = schema.moduleName
    ? `> Usage de ${schema.moduleName}`
    : schema.sourcePath
      ? `> Inclusion: ${schema.sourcePath}`
      : null
  if (!headerDirective) {
    throw new Error(`Le schéma ${schema.scopeName} doit fournir moduleName ou sourcePath`)
  }
  const scopeRef = schema.moduleName ? `${schema.moduleName}.${schema.scopeName}` : schema.scopeName
  const bodyLines: string[] = []
  const usedNames = new Set<string>()

  for (const c of cases) {
    let testScope = sanitizeScopeId(c.id)
    let suffix = 2
    while (usedNames.has(testScope)) {
      testScope = `${sanitizeScopeId(c.id)}_${suffix++}`
    }
    usedNames.add(testScope)

    bodyLines.push(`# Oracle ${c.id} · source : ${c.source.kind} (${c.source.ref})`)
    bodyLines.push('#[test]')
    bodyLines.push(`déclaration champ d'application ${testScope}:`)
    bodyLines.push(`  c champ d'application ${scopeRef}`)
    bodyLines.push('')
    bodyLines.push(`champ d'application ${testScope}:`)

    for (const [field, val] of Object.entries(c.inputs)) {
      const typeName = schema.inputs.get(field)
      if (!typeName) {
        throw new Error(`Oracle ${c.id} : entrée "${field}" absente de ${scopeRef}`)
      }
      const lit = formatCatalaLiteral(val, typeName, schema)
      if (schema.conditionInputs?.has(field)) {
        bodyLines.push(`  règle c.${field} ${lit === 'vrai' ? 'rempli' : 'non rempli'}`)
      } else {
        bodyLines.push(`  définition c.${field} égal à ${lit}`)
      }
    }

    for (const [field, val] of Object.entries(c.expected)) {
      const typeName = schema.outputs.get(field)
      if (!typeName) {
        throw new Error(`Oracle ${c.id} : sortie "${field}" absente de ${scopeRef}`)
      }
      const lit = formatCatalaLiteral(val, typeName, schema)
      bodyLines.push(`  assertion c.${field} = ${lit}`)
    }

    bodyLines.push('')
  }

  const bodyText = bodyLines.join('\n')
  const explicitMods = new Set([
    ...(schema.moduleUses ?? []).map((u) => u.module),
    ...(schema.explicitModules ?? []),
  ])
  const candidateUses = [...new Set([...(schema.usedModules ?? []), ...STDLIB_FR_RUNTIME_MODULES])]
  const extraUses = candidateUses
    .filter(
      (mod) =>
        mod !== schema.moduleName &&
        (!STDLIB_FR_IMPLICIT_ALIASES.has(mod) || explicitMods.has(mod)) &&
        bodyText.includes(`${mod}.`),
    )
    .map((mod) => `> Usage de ${mod}`)

  const lines: string[] = [
    headerDirective,
    ...extraUses,
    '',
    `# Tests d'oracle générés automatiquement pour ${scopeRef}`,
    '',
    '```catala',
    ...bodyLines,
    '```',
    '',
  ]
  return lines.join('\n')
}
