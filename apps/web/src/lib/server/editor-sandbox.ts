/**
 * Éditeur de loi en ligne (`/editeur`) : lecture des traductions du corpus, liste blanche (AGENTS.md §8),
 * scénario typé, cas d'oracle et exécution bornée de `clerk test` / `clerk run` dans la sandbox Catala
 * (`podmanRunner` : Podman rootless, `--network=none --read-only`, image épinglée par digest).
 *
 * Le code soumis n'est jamais stocké : il est écrit dans un dossier temporaire supprimé dans un
 * `finally`, et seule la réponse JSON en garde la trace. Voir `docs/notes/editeur-en-ligne.md`.
 */
import { spawn } from 'node:child_process'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { chmod, mkdir, mkdtemp, realpath, rm, stat, writeFile } from 'node:fs/promises'
import { isIP } from 'node:net'
import { arch, tmpdir, type } from 'node:os'
import { join, resolve } from 'node:path'
import {
  extractScopeSchema,
  generateOracleCatalaFile,
  interfaceScopeName,
  isIndependentOracle,
  type OracleCase,
  type ScopeSchema,
  validateOracleCases,
} from '@bugdeloi/core/oracles'
import {
  checkSandboxServiceHealth,
  EDITOR_RUN_MARKER,
  runViaSandboxService,
  SandboxServiceError,
  validateSandboxServiceUrl,
} from '@bugdeloi/runner/client'
import {
  classifyCatalaMessage,
  compareRuns,
  type EditorDiagnostic,
  type EditorResponse,
  type EditorRun,
  type EditorTest,
  findPreset,
  parseAssertion,
  parseRunOutputs,
  type ScenarioResult,
} from '#lib/editor-presets.ts'

// ─── Limites ────────────────────────────────────────────────────────────────────────────────────

export const EDITOR_LIMITS = {
  /** Taille minimale autorisée pour le fichier soumis (64 Kio). */
  minBytes: 64 * 1024,
  /** Marge ajoutée à la taille du fichier officiel pour les plus gros articles. */
  marginBytes: 16 * 1024,
  /** Plafond absolu, quel que soit le fichier officiel. */
  maxBytes: 256 * 1024,
  /** Délai d'une exécution dans la sandbox. */
  timeoutMs: 10_000,
  /** Délai maximal pour confirmer `podman rm --force` après un dépassement de délai. */
  cleanupTimeoutMs: 3_000,
  /** Délai maximal de la sonde Podman / résolution d'image (asynchrone). */
  probeTimeoutMs: 2_500,
  /** Durée de conservation en mémoire d'un résultat d'essai avant expiration (5 min). */
  jobTtlMs: 5 * 60_000,
  /** Nombre maximal d'essais conservés simultanément en mémoire. */
  maxJobs: 128,
  /** Exécutions sandbox au plus par essai (reprise sans annexe comprise). */
  maxRunsPerRequest: 2,
  memoryMb: 512,
  cpus: 1,
  /** Exécutions simultanées sur l'hôte (4 cœurs partagés). */
  concurrency: 2,
  /** Essais par adresse IP et par minute. */
  perMinute: 6,
  /** Champs de scénario au plus. */
  maxScenarioFields: 40,
} as const

/** Taille maximale (octets UTF-8) admise pour une version modifiée de `official`. */
export function maxSourceBytes(official: string): number {
  const base = Buffer.byteLength(official, 'utf8') + EDITOR_LIMITS.marginBytes
  return Math.min(EDITOR_LIMITS.maxBytes, Math.max(EDITOR_LIMITS.minBytes, base))
}

// ─── Corpus ─────────────────────────────────────────────────────────────────────────────────────

/** Racine du dépôt : `apps/web` en production (WorkingDirectory systemd) comme en développement. */
export function repoRoot(): string | null {
  for (const dir of [process.cwd(), resolve(process.cwd(), '../..')]) {
    if (existsSync(join(dir, 'corpus', 'clerk.toml')) && existsSync(join(dir, 'packages', 'runner')))
      return dir
  }
  return null
}

export interface ArticleRef {
  num: string
  legiarti: string
}

export interface EditableFile {
  /** Chemin relatif à `corpus/`. */
  path: string
  code: 'cgi' | 'css' | 'cch'
  label: string
  articles: ArticleRef[]
  bytes: number
}

const ARTICLE_HEADING = /^#{2,6}\s+(Article [^|\n]+?)\s*\|\s*(LEGIARTI\d{12})\s*$/gmu
const FILE_NAME = /^[\p{L}\p{N}_.-]+\.catala_fr$/u

export function articleRefs(source: string): ArticleRef[] {
  const refs: ArticleRef[] = []
  for (const match of source.matchAll(ARTICLE_HEADING)) {
    if (match[1] && match[2]) refs.push({ num: match[1].trim(), legiarti: match[2] })
  }
  return refs
}

const CODE_NAMES = { cgi: 'CGI', css: 'CSS', cch: 'CCH' } as const

function fileLabel(code: EditableFile['code'], articles: ArticleRef[], path: string): string {
  if (articles.length === 0) return `${CODE_NAMES[code]} · ${path.split('/').at(-1) ?? path}`
  const nums = articles.map((a) => a.num.replace(/^Article\s+/u, ''))
  return `${CODE_NAMES[code]} · ${nums.length > 1 ? 'articles' : 'article'} ${nums.join(', ')}`
}

let fileCache: { root: string; files: EditableFile[] } | null = null

/** Traductions du corpus (`corpus/{cgi,css,cch}/**.catala_fr`), triées par code puis chemin. */
export function listEditableFiles(root = repoRoot()): EditableFile[] {
  if (!root) return []
  if (fileCache?.root === root) return fileCache.files
  const files: EditableFile[] = []
  for (const code of ['cgi', 'css', 'cch'] as const) {
    const dir = join(root, 'corpus', code)
    if (!existsSync(dir)) continue
    for (const rel of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!rel.endsWith('.catala_fr')) continue
      const path = `${code}/${rel.split('\\').join('/')}`
      const full = join(root, 'corpus', path)
      const source = readFileSync(full, 'utf8')
      if (!/```catala\n/u.test(source)) continue
      const articles = articleRefs(source)
      files.push({ path, code, label: fileLabel(code, articles, path), articles, bytes: statSync(full).size })
    }
  }
  files.sort((a, b) => a.path.localeCompare(b.path, 'fr'))
  fileCache = { root, files }
  return files
}

/** Lit un fichier de la liste ; refuse tout chemin qui n'en fait pas partie. */
export function readEditableFile(path: string, root = repoRoot()): string | null {
  if (!root || !listEditableFiles(root).some((file) => file.path === path)) return null
  return readFileSync(join(root, 'corpus', path), 'utf8')
}

export interface OfficialSection {
  num: string
  legiarti: string
  paragraphs: string[]
  notes: string[]
}

/** Frontière explicite du format du corpus entre la citation LEGI et les notes d'interface/traduction. */
const INTERFACE_NOTE_BOUNDARY = /^Interface\s+`[^`]+`/u

/**
 * Texte des articles tel que cité sous chaque titre `#### Article N|LEGIARTI…`, hors blocs de code.
 * Les paragraphes à partir de la ligne `Interface \`…\`` sont séparés dans `notes` et ne sont jamais
 * présentés comme du texte officiel LEGI.
 */
export function officialText(source: string): OfficialSection[] {
  const sections: OfficialSection[] = []
  let current: OfficialSection | null = null
  let inNotes = false
  let fenced = false
  let inHtmlComment = false
  for (const rawLine of source.split('\n')) {
    if (/^\s*```/u.test(rawLine)) {
      fenced = !fenced
      continue
    }
    if (fenced) continue
    let line = rawLine
    while (true) {
      if (inHtmlComment) {
        const end = line.indexOf('-->')
        if (end === -1) {
          line = ''
          break
        }
        line = line.slice(end + 3)
        inHtmlComment = false
      }
      const start = line.indexOf('<!--')
      if (start === -1) break
      const end = line.indexOf('-->', start + 4)
      if (end === -1) {
        line = line.slice(0, start)
        inHtmlComment = true
        break
      }
      line = line.slice(0, start) + line.slice(end + 3)
    }
    const heading = /^#{2,6}\s+(Article [^|\n]+?)\s*\|\s*(LEGIARTI\d{12})\s*$/u.exec(line)
    if (heading?.[1] && heading[2]) {
      current = { num: heading[1].trim(), legiarti: heading[2], paragraphs: [], notes: [] }
      inNotes = false
      sections.push(current)
      continue
    }
    if (/^#{1,6}\s/u.test(line)) {
      current = null
      inNotes = false
      continue
    }
    const trimmed = line.trim()
    if (!current || !trimmed || trimmed.startsWith('>')) continue
    if (INTERFACE_NOTE_BOUNDARY.test(trimmed)) inNotes = true
    if (inNotes) current.notes.push(trimmed)
    else current.paragraphs.push(trimmed)
  }
  return sections
}

// ─── Liste blanche (AGENTS.md §8) ───────────────────────────────────────────────────────────────

const ALLOWED_FENCES = new Set(['catala', 'catala-metadata'])
const DIRECTIVE_KEYWORD = /^\s*>\s*(Inclusion|Include|Usage|Using|Use|Module|Import)\b/iu

function directiveLines(source: string): Set<string> {
  return new Set(
    source
      .split('\n')
      .filter((line) => line.startsWith('>'))
      .map((line) => line.trim()),
  )
}

/**
 * Contrôle le fichier soumis avant toute exécution. Refuse :
 * - un texte mal formé (UTF-16 isolé, caractère de contrôle) ou trop volumineux ;
 * - toute directive (`> Inclusion`, `> Usage de`, `> Module`…) absente du fichier officiel ;
 * - tout bloc de code autre que `catala` / `catala-metadata` (les tests en ligne de commande
 *   `catala-test-cli` lanceraient Catala avec des options arbitraires) ;
 * - le mot-clé `externe` (code hôte arbitraire) et tout attribut autre que `#[test]`.
 */
export function checkEditorSource(source: unknown, official: string): string[] {
  if (typeof source !== 'string') return ['Le code soumis doit être un texte.']
  const errors: string[] = []
  const limit = maxSourceBytes(official)
  const bytes = Buffer.byteLength(source, 'utf8')
  if (bytes > limit)
    errors.push(`Le fichier fait ${bytes} octets ; la limite pour cet article est de ${limit} octets.`)
  if (!source.isWellFormed()) errors.push('Le texte n’est pas de l’UTF-8 valide (caractère isolé).')
  // biome-ignore lint/suspicious/noControlCharactersInRegex: on refuse justement ces caractères.
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(source))
    errors.push('Le texte contient un caractère de contrôle.')
  if (errors.length) return errors

  const allowedDirectives = directiveLines(official)
  let fenced = false
  const lines = source.split('\n')
  for (const [index, raw] of lines.entries()) {
    const line = raw.replace(/\r$/u, '')
    const at = `ligne ${index + 1}`
    const fence = /^\s*```(.*)$/u.exec(line)
    if (fence) {
      const info = (fence[1] ?? '').trim()
      if (!fenced) {
        if (!ALLOWED_FENCES.has(info))
          errors.push(
            `${at} : bloc « \`\`\`${info} » refusé ; seuls \`\`\`catala et \`\`\`catala-metadata sont permis.`,
          )
        fenced = true
      } else {
        if (info) errors.push(`${at} : un bloc de code se ferme par \`\`\` seul.`)
        fenced = false
      }
      continue
    }
    if (!fenced) {
      if (line.startsWith('>') && !allowedDirectives.has(line.trim()))
        errors.push(
          `${at} : directive « ${line.trim().slice(0, 80)} » refusée (liste blanche, AGENTS.md §8).`,
        )
      continue
    }
    if (DIRECTIVE_KEYWORD.test(line) && !allowedDirectives.has(line.trim()))
      errors.push(`${at} : directive « ${line.trim().slice(0, 80)} » refusée (liste blanche, AGENTS.md §8).`)
    const code = line.replace(/#(?!\[).*$/u, '')
    if (/\b(externe|external)\b/u.test(code))
      errors.push(`${at} : le mot-clé « externe » (code hôte arbitraire) est refusé.`)
    for (const attribute of code.matchAll(/#\[([^\]]*)\]/gu)) {
      if (attribute[1]?.trim() !== 'test') errors.push(`${at} : seul l’attribut #[test] est permis.`)
    }
  }
  if (fenced) errors.push('Un bloc de code n’est pas fermé (``` manquant).')
  return errors.slice(0, 20)
}

// ─── Scénario typé ──────────────────────────────────────────────────────────────────────────────

export type FieldKind = 'argent' | 'entier' | 'décimal' | 'booléen' | 'date' | 'énumération' | 'condition'

export interface ScenarioField {
  name: string
  type: string
  kind: FieldKind
  optional: boolean
  /** Constructeurs proposés (énumérations). */
  options: string[]
  /** Valeur initiale, forme saisie (montant en euros « 17624 », date ISO, « vrai »…). */
  value: string
}

export interface ScenarioForm {
  scope: string
  fields: ScenarioField[]
  /** Raison pour laquelle le scénario n'est pas proposé. */
  unsupported: string | null
}

const TEST_SCOPE = /#\[test\]\s*\ndéclaration champ d'application\s+([^\s:]+)\s*:/gu
const SCOPE_DECL = /déclaration champ d'application\s+([^\s:]+)\s*:/gu

function scopeNames(source: string): { tests: Set<string>; all: string[] } {
  const tests = new Set([...source.matchAll(TEST_SCOPE)].map((m) => m[1] ?? ''))
  const all = [...new Set([...source.matchAll(SCOPE_DECL)].map((m) => m[1] ?? ''))].filter(Boolean)
  return { tests, all }
}

/** Champ d'application le plus souvent appelé par les tests : c'est l'interface de l'article. */
export function mainScope(source: string): string | null {
  const { tests, all } = scopeNames(source)
  const candidates = all.filter((name) => !tests.has(name))
  if (candidates.length === 0) return null
  const uses = new Map<string, number>()
  for (const m of source.matchAll(/^\s+\S+\s+champ d'application\s+([^\s:]+)\s*$/gmu)) {
    if (m[1]) uses.set(m[1], (uses.get(m[1]) ?? 0) + 1)
  }
  return [...candidates].sort((a, b) => (uses.get(b) ?? 0) - (uses.get(a) ?? 0))[0] ?? null
}

function fieldFor(name: string, type: string, schema: ScopeSchema): ScenarioField | null {
  if (schema.conditionInputs?.has(name))
    return { name, type: 'condition', kind: 'condition', optional: false, options: [], value: 'faux' }
  const optional = /^optionnel\s+de\s+(.+)$/u.exec(type)
  const inner = (optional?.[1] ?? type).trim()
  const base = { name, type, optional: Boolean(optional), options: [] as string[] }
  if (inner === 'argent' || inner === 'entier' || inner === 'décimal')
    return { ...base, kind: inner, value: optional ? '' : '0' }
  if (inner === 'booléen') return { ...base, kind: 'booléen', value: optional ? '' : 'faux' }
  if (inner === 'date') return { ...base, kind: 'date', value: optional ? '' : '2026-01-01' }
  const variants = schema.enums?.get(inner)
  if (!variants || inner.includes('.')) return null
  const options = [...variants].filter(([, payload]) => payload === null).map(([ctor]) => ctor)
  if (options.length === 0) return null
  return { ...base, kind: 'énumération', options, value: optional ? '' : (options[0] ?? '') }
}

/** Valeur saisie à partir d'un littéral Catala d'un test (`17 624€`, `|2026-01-01|`, `Présent contenu vrai`). */
export function literalToFormValue(literal: string, field: ScenarioField): string | null {
  let lit = literal
    .trim()
    .replace(/^\((.*)\)$/u, '$1')
    .trim()
  if (field.optional) {
    if (lit === 'Absent') return ''
    const present = /^Présent contenu\s+(.+)$/u.exec(lit)
    if (!present?.[1]) return null
    lit = present[1]
      .trim()
      .replace(/^\((.*)\)$/u, '$1')
      .trim()
  }
  switch (field.kind) {
    case 'argent': {
      const money = lit.replace(/[\s\u00a0\u202f]/gu, '').replace(/€$/u, '')
      return /^-?\d+(,\d+)?$/u.test(money) ? money.replace(',', '.') : null
    }
    case 'entier':
      return /^-?\d+$/u.test(lit) ? lit : null
    case 'décimal':
      return /^-?\d+(,\d+)?$/u.test(lit) ? lit.replace(',', '.') : null
    case 'booléen':
      return lit === 'vrai' || lit === 'faux' ? lit : null
    case 'date':
      return /^\|(\d{4}-\d{2}-\d{2})\|$/u.exec(lit)?.[1] ?? null
    case 'énumération': {
      const ctor = lit.split('.').at(-1) ?? ''
      return field.options.includes(ctor) ? ctor : null
    }
    default:
      return null
  }
}

/** Valeurs du premier test qui appelle `scope` (définitions `sous.champ égal à …`). */
function testDefaults(source: string, scope: string): Map<string, string> {
  const { tests } = scopeNames(source)
  for (const test of tests) {
    const decl = new RegExp(
      `déclaration champ d'application ${escapeRegExp(test)}\\s*:\\s*\\n\\s+(\\S+)\\s+champ d'application ${escapeRegExp(scope)}\\s*\\n`,
      'u',
    ).exec(source)
    const sub = decl?.[1]
    if (!sub) continue
    const body = new RegExp(
      `\\nchamp d'application ${escapeRegExp(test)}\\s*:\\s*\\n([\\s\\S]*?)(?:\\n\`\`\`|\\n#\\[test\\]|$)`,
      'u',
    ).exec(source)?.[1]
    if (!body) continue
    const values = new Map<string, string>()
    for (const m of body.matchAll(
      new RegExp(`^\\s+définition ${escapeRegExp(sub)}\\.(\\S+) égal à (.+)$`, 'gmu'),
    )) {
      if (m[1] && m[2]) values.set(m[1], m[2])
    }
    if (values.size) return values
  }
  return new Map()
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
}

/** Formulaire de scénario pour `scope` (ou le champ d'application principal du fichier). */
export function scenarioForm(official: string, scope?: string | null): ScenarioForm {
  const name = scope ?? mainScope(official)
  if (!name) return { scope: '', fields: [], unsupported: 'Aucun champ d’application à exécuter.' }
  const schema = extractScopeSchema(official, name, null)
  if (!schema || schema.inputs.size === 0)
    return { scope: name, fields: [], unsupported: 'Ce champ d’application n’a pas d’entrée à saisir.' }
  if (schema.inputs.size > EDITOR_LIMITS.maxScenarioFields)
    return { scope: name, fields: [], unsupported: 'Trop d’entrées pour un formulaire.' }
  const defaults = testDefaults(official, name)
  const fields: ScenarioField[] = []
  for (const [input, type] of schema.inputs) {
    const field = fieldFor(input, type, schema)
    if (!field)
      return {
        scope: name,
        fields: [],
        unsupported: `L’entrée « ${input} » (${type}) ne se saisit pas dans un formulaire ; écrivez un test #[test].`,
      }
    const literal = defaults.get(input)
    const value = literal === undefined ? null : literalToFormValue(literal, field)
    fields.push({ ...field, value: value ?? field.value })
  }
  return { scope: name, fields, unsupported: null }
}

/** Littéral Catala d'une valeur saisie, après contrôle strict de sa forme. */
export function formValueToLiteral(field: ScenarioField, raw: unknown): string {
  if (typeof raw !== 'string' || raw.length > 64) throw new Error(`Valeur invalide pour « ${field.name} ».`)
  const value = raw.trim()
  if (field.optional && value === '') return 'Absent'
  const wrap = (lit: string) => (field.optional ? `(Présent contenu (${lit}))` : lit)
  const fail = (what: string) => new Error(`« ${field.name} » : ${what} attendu.`)
  const number = value.replace(/[\s\u00a0\u202f]/gu, '').replace(',', '.')
  switch (field.kind) {
    case 'argent': {
      const m = /^(-?)(\d{1,13})(?:\.(\d{1,2}))?$/u.exec(number)
      if (!m) throw fail('un montant en euros (deux décimales au plus)')
      return wrap(`${m[1]}${m[2]},${(m[3] ?? '').padEnd(2, '0')}€`)
    }
    case 'entier':
      if (!/^-?\d{1,15}$/u.test(number)) throw fail('un nombre entier')
      return wrap(number)
    case 'décimal': {
      const m = /^(-?\d{1,15})(?:\.(\d{1,12}))?$/u.exec(number)
      if (!m) throw fail('un nombre décimal')
      return wrap(`${m[1]},${m[2] ?? '0'}`)
    }
    case 'booléen':
    case 'condition':
      if (value !== 'vrai' && value !== 'faux') throw fail('« vrai » ou « faux »')
      return field.kind === 'condition' ? value : wrap(value)
    case 'date': {
      const m = /^(\d{4})-(\d{2})-(\d{2})$/u.exec(value)
      const date = m ? new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))) : null
      if (!m || !date || date.toISOString().slice(0, 10) !== value) throw fail('une date AAAA-MM-JJ')
      return wrap(`|${value}|`)
    }
    case 'énumération': {
      if (!field.options.includes(value)) throw fail(`une valeur parmi ${field.options.join(', ')}`)
      const type = (/^optionnel\s+de\s+(.+)$/u.exec(field.type)?.[1] ?? field.type).trim()
      return wrap(`${type}.${value}`)
    }
  }
}

export const SCENARIO_SCOPE = 'ScénarioÉditeurBugDeLoi'

/** Champ d'application ajouté au fichier pour exécuter le scénario avec `clerk run`. */
export function scenarioBlock(form: ScenarioForm, values: Record<string, unknown>): string {
  const lines = [
    `déclaration champ d'application ${SCENARIO_SCOPE}:`,
    `  résultat calcul champ d'application ${form.scope}`,
    '',
    `champ d'application ${SCENARIO_SCOPE}:`,
  ]
  for (const field of form.fields) {
    const raw = Object.hasOwn(values, field.name) ? values[field.name] : field.value
    const literal = formValueToLiteral(field, raw)
    lines.push(
      field.kind === 'condition'
        ? `  règle calcul.${field.name} ${literal === 'vrai' ? 'rempli' : 'non rempli'}`
        : `  définition calcul.${field.name} égal à ${literal}`,
    )
  }
  return lines.join('\n')
}

// ─── Cas d'oracle ───────────────────────────────────────────────────────────────────────────────

let oracleCache: { root: string; cases: OracleCase[] } | null = null

function loadOracleCases(root: string): OracleCase[] {
  if (oracleCache?.root === root) return oracleCache.cases
  const cases: OracleCase[] = []
  const dir = join(root, 'corpus', 'oracles')
  if (existsSync(dir)) {
    for (const rel of readdirSync(dir, { recursive: true, encoding: 'utf8' })) {
      if (!rel.endsWith('.yaml')) continue
      try {
        const parsed = Bun.YAML.parse(readFileSync(join(dir, rel), 'utf8'))
        cases.push(...validateOracleCases(parsed, rel).cases.filter(isIndependentOracle))
      } catch {
        // Un fichier illisible est déjà refusé par la CI (`check-oracles.ts`) ; l'éditeur l'ignore.
      }
    }
  }
  oracleCache = { root, cases }
  return cases
}

export interface OracleBlock {
  text: string
  names: string[]
  count: number
}

/** Cas d'oracle indépendants qui visent un champ d'application et un LEGIARTI du fichier. */
export function oracleBlock(official: string, cases: OracleCase[]): OracleBlock | null {
  const ids = new Set(articleRefs(official).map((a) => a.legiarti))
  const { tests, all } = scopeNames(official)
  const scopes = new Set(all.filter((name) => !tests.has(name)))
  const moduleName = /^>\s*Module\s+(\S+)/mu.exec(official)?.[1] ?? null
  const byScope = new Map<string, OracleCase[]>()
  for (const c of cases) {
    const scope = interfaceScopeName(c.interface)
    if (!scope || !scopes.has(scope)) continue
    if (c.module && c.module !== moduleName) continue
    if (!c.source.legal_units.some((unit) => ids.has(unit.split('@')[0] ?? ''))) continue
    byScope.set(scope, [...(byScope.get(scope) ?? []), c])
  }
  const bodies: string[] = []
  const names: string[] = []
  let count = 0
  for (const [scope, list] of byScope) {
    const schema = extractScopeSchema(official, scope, null)
    if (!schema) continue
    try {
      const generated = generateOracleCatalaFile({ ...schema, moduleName: null, sourcePath: 'editeur' }, list)
      const body = /```catala\n([\s\S]*?)\n```/u.exec(generated)?.[1]
      if (!body) continue
      bodies.push(body)
      names.push(...[...body.matchAll(SCOPE_DECL)].map((m) => m[1] ?? ''))
      count += list.length
    } catch {
      // Cas incompatibles avec l'interface officielle : signalés par la CI, ignorés ici.
    }
  }
  return bodies.length ? { text: bodies.join('\n\n'), names, count } : null
}

export function oraclesFor(official: string, root = repoRoot()): OracleBlock | null {
  return root ? oracleBlock(official, loadOracleCases(root)) : null
}

// ─── Exécution ──────────────────────────────────────────────────────────────────────────────────

export interface SandboxRunOptions {
  workdir: string
  command: string[]
  timeoutMs: number
  memoryMb: number
  cpus: number
  network: false
  signal?: AbortSignal
}

export interface SandboxEditorRunOptions {
  files: Record<string, string>
  entryFile: string
  scenarioScope: string | null
  timeoutMs: number
  signal?: AbortSignal
}

export interface SandboxRunResult {
  exitCode: number
  stdout: string
  stderr: string
  durationMs: number
  timedOut: boolean
  truncated?: boolean
  /** Renseigné si le nettoyage du conteneur après timeout n'a pas pu être confirmé. */
  cleanupError?: string
}

export interface SandboxRunner {
  run(options: SandboxRunOptions): Promise<SandboxRunResult>
  /** Exécution directe en mémoire pour le service HTTP `bugdeloi-sandbox` (sans dossier temporaire côté web). */
  runEditor?(options: SandboxEditorRunOptions): Promise<SandboxRunResult>
  available(signal?: AbortSignal): Promise<boolean>
}

const OUTPUT_LIMIT_BYTES = 16 * 1024 * 1024
const DIGEST_PATTERN = /^sha256:[a-f0-9]{64}$/u

function execAsync(
  command: string,
  args: string[],
  timeoutMs: number,
  onTimeout?: () => Promise<string | null>,
  signal?: AbortSignal,
): Promise<SandboxRunResult> {
  return new Promise((resolvePromise, rejectPromise) => {
    if (signal?.aborted) {
      rejectPromise(new EditorTimeout('L’exécution dans la sandbox a été annulée.'))
      return
    }
    const started = performance.now()
    const child = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    let outBytes = 0
    let errBytes = 0
    let outTruncated = false
    let errTruncated = false
    const outDecoder = new TextDecoder('utf-8')
    const errDecoder = new TextDecoder('utf-8')
    let timedOut = false
    let aborted = false
    let cleanupPromise: Promise<string | null> | null = null
    const triggerCleanup = () => {
      if (onTimeout && !cleanupPromise) {
        cleanupPromise = Promise.resolve()
          .then(() => onTimeout())
          .then((err) => err ?? null)
          .catch((error: unknown) =>
            error instanceof Error && error.message
              ? `échec du nettoyage (${error.message.slice(0, 200)})`
              : 'échec du nettoyage du conteneur',
          )
      }
    }
    const onAbort = () => {
      aborted = true
      child.kill('SIGKILL')
      triggerCleanup()
    }
    signal?.addEventListener('abort', onAbort, { once: true })
    const timer = setTimeout(() => {
      timedOut = true
      child.kill('SIGKILL')
      triggerCleanup()
    }, timeoutMs)

    child.stdout?.on('data', (chunk: Buffer) => {
      const remaining = OUTPUT_LIMIT_BYTES - outBytes
      if (remaining > 0) {
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk
        if (chunk.length > remaining) outTruncated = true
        stdout += outDecoder.decode(slice, { stream: true })
        outBytes += slice.length
      } else {
        outTruncated = true
      }
    })
    child.stderr?.on('data', (chunk: Buffer) => {
      const remaining = OUTPUT_LIMIT_BYTES - errBytes
      if (remaining > 0) {
        const slice = chunk.length > remaining ? chunk.subarray(0, remaining) : chunk
        if (chunk.length > remaining) errTruncated = true
        stderr += errDecoder.decode(slice, { stream: true })
        errBytes += slice.length
      } else {
        errTruncated = true
      }
    })
    child.on('error', (err) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      rejectPromise(err)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      stdout += outDecoder.decode()
      stderr += errDecoder.decode()
      const finish = (cleanupError: string | null) => {
        if (aborted && !timedOut) {
          if (cleanupError) {
            console.error('[editeur] suppression de conteneur non confirmée :', cleanupError)
            rejectPromise(
              new EditorFailure(
                `L’exécution a été annulée et la suppression du conteneur n’a pas pu être confirmée (${cleanupError}).`,
              ),
            )
            return
          }
          rejectPromise(new EditorTimeout('L’exécution dans la sandbox a été annulée.'))
          return
        }
        resolvePromise({
          exitCode: code ?? 1,
          stdout,
          stderr,
          durationMs: Math.round(performance.now() - started),
          timedOut,
          truncated: outTruncated || errTruncated,
          ...(cleanupError ? { cleanupError } : {}),
        })
      }
      if (cleanupPromise) void cleanupPromise.then(finish)
      else finish(null)
    })
  })
}

/**
 * Supprime un conteneur Podman après dépassement de délai et attend la confirmation (délai borné).
 * Retourne `null` lorsque la suppression est confirmée, ou un message explicite en cas d'échec.
 */
export async function removeTimedOutContainer(
  name: string,
  exec: (command: string, args: string[], timeoutMs: number) => Promise<SandboxRunResult> = execAsync,
  timeoutMs: number = EDITOR_LIMITS.cleanupTimeoutMs,
): Promise<string | null> {
  try {
    const res = await exec('podman', ['rm', '--force', '--time=0', '--ignore', name], timeoutMs)
    if (res.timedOut) {
      return `la suppression forcée du conteneur a dépassé ${timeoutMs / 1000} s`
    }
    if (res.exitCode !== 0) {
      const detail = cleanMessage(res.stderr || res.stdout).slice(0, 200)
      return detail
        ? `podman rm a échoué (code ${res.exitCode} : ${detail})`
        : `podman rm a échoué (code ${res.exitCode})`
    }
    return null
  } catch (error) {
    const detail = error instanceof Error ? error.message.slice(0, 200) : ''
    return detail ? `échec de podman rm (${detail})` : 'échec de podman rm'
  }
}

async function resolveImageAsync(root: string, timeoutMs: number): Promise<string | null> {
  const started = performance.now()
  const lockPath = join(root, 'infra', 'catala', 'image.lock.json')
  if (!existsSync(lockPath)) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(readFileSync(lockPath, 'utf8'))
  } catch {
    return null
  }
  if (typeof parsed !== 'object' || parsed === null) return null
  const lock = parsed as {
    catala?: unknown
    image?: unknown
    digest?: unknown
    arch?: unknown
  }
  if (
    typeof lock.catala !== 'string' ||
    !/^\d+\.\d+\.\d+$/u.test(lock.catala) ||
    lock.image !== `localhost/bugdeloi-catala:${lock.catala}` ||
    typeof lock.digest !== 'string' ||
    !DIGEST_PATTERN.test(lock.digest) ||
    (lock.arch !== 'arm64' && lock.arch !== 'amd64')
  ) {
    return null
  }
  const nativeArch = arch() === 'x64' ? 'amd64' : arch()
  if (type() !== 'Linux' || lock.arch !== nativeArch) return null

  const rem = () => Math.max(100, Math.round(timeoutMs - (performance.now() - started)))
  const rootless = await execAsync(
    'podman',
    ['info', '--format', '{{.Host.Security.Rootless}}'],
    rem(),
  ).catch(() => null)
  if (!rootless || rootless.timedOut || rootless.exitCode !== 0 || rootless.stdout.trim() !== 'true') {
    return null
  }
  for (const reference of [`${lock.image.split(':')[0]}@${lock.digest}`, lock.image]) {
    const remaining = timeoutMs - (performance.now() - started)
    if (remaining <= 0) return null
    const info = await execAsync(
      'podman',
      ['image', 'inspect', '--format', '{{.Digest}} {{.Id}} {{.Architecture}}', reference],
      Math.max(100, Math.round(remaining)),
    ).catch(() => null)
    if (!info || info.timedOut || info.exitCode !== 0) continue
    const [actualDigest, id, actualArch] = info.stdout.trim().split(' ')
    if (actualDigest === lock.digest && actualArch === lock.arch && id && /^[a-f0-9]{64}$/u.test(id)) {
      return id
    }
  }
  return null
}

/**
 * Exécute Podman rootless de façon strictement asynchrone (jamais `spawnSync` dans le processus web),
 * avec délai borné couvrant à la fois la résolution de l'image épinglée et l'exécution du conteneur.
 */
export function podmanRunner(root = repoRoot()): SandboxRunner {
  let cachedImage: { at: number; id: string | null } | null = null
  const getImage = async (timeoutMs: number): Promise<string | null> => {
    if (cachedImage && Date.now() - cachedImage.at < 60_000) return cachedImage.id
    if (!root) return null
    const id = await resolveImageAsync(root, timeoutMs)
    cachedImage = { at: Date.now(), id }
    return id
  }
  return {
    available: async () => (await getImage(EDITOR_LIMITS.probeTimeoutMs)) !== null,
    run: async (options) => {
      const started = performance.now()
      const image = await getImage(Math.min(EDITOR_LIMITS.probeTimeoutMs, options.timeoutMs))
      if (!image) throw new EditorFailure('Image Catala indisponible.')
      const remainingMs = Math.max(100, Math.round(options.timeoutMs - (performance.now() - started)))
      const source = await realpath(options.workdir)
      if (/[\0,\r\n]/u.test(source) || !(await stat(source)).isDirectory()) {
        throw new TypeError('Le dossier de travail est invalide.')
      }
      const name = `bugdeloi-catala-${randomUUID()}`
      return execAsync(
        'podman',
        [
          'run',
          '--rm',
          '--name',
          name,
          '--pull=never',
          '--network=none',
          '--read-only',
          '--read-only-tmpfs=false',
          '--security-opt=no-new-privileges',
          '--cap-drop=ALL',
          '--http-proxy=false',
          '--log-driver=none',
          '--ipc=private',
          '--user=65534:65534',
          '--tmpfs=/tmp:rw,nodev,nosuid,size=128m,mode=1777',
          '--tmpfs=/build:rw,nodev,nosuid,exec,size=1g,mode=1777',
          `--memory=${options.memoryMb}m`,
          `--memory-swap=${options.memoryMb}m`,
          `--cpus=${options.cpus}`,
          '--pids-limit=128',
          `--timeout=${Math.ceil(remainingMs / 1000) + 1}`,
          '--env=CLERK_BUILD_DIR=/build',
          '--env=CLERK_TARGET_DIR=/build/targets',
          '--workdir=/work',
          '--mount',
          `type=bind,src=${source},dst=/work,ro,bind-nonrecursive`,
          image,
          ...options.command,
        ],
        remainingMs,
        () => removeTimedOutContainer(name),
        options.signal,
      )
    },
  }
}

/** Valide `BUGDELOI_SANDBOX_URL` (boucle locale uniquement). Retourne `null` si la variable est absente ou vide. */
export function resolveSandboxServiceUrl(
  raw: string | undefined = process.env.BUGDELOI_SANDBOX_URL,
): string | null {
  if (!raw || raw.trim() === '') return null
  return validateSandboxServiceUrl(raw.trim())
}

/**
 * Runner HTTP qui délègue l'exécution et la disponibilité au service local `bugdeloi-sandbox`
 * (`@bugdeloi/runner/client`), sans jamais appeler Podman dans le processus web.
 */
export function sandboxServiceRunner(
  url: string,
  options: { fetch?: typeof fetch; probeTimeoutMs?: number; networkTimeoutMs?: number } = {},
): SandboxRunner {
  const baseUrl = validateSandboxServiceUrl(url)
  const probeTimeoutMs = options.probeTimeoutMs ?? EDITOR_LIMITS.probeTimeoutMs

  const runEditor = async (runOptions: SandboxEditorRunOptions): Promise<SandboxRunResult> => {
    const result = await runViaSandboxService(
      baseUrl,
      {
        files: runOptions.files,
        entryFile: runOptions.entryFile,
        mode: 'editor',
        scenarioScope: runOptions.scenarioScope,
        timeoutMs: runOptions.timeoutMs,
      },
      {
        signal: runOptions.signal,
        fetch: options.fetch,
        ...(options.networkTimeoutMs !== undefined ? { networkTimeoutMs: options.networkTimeoutMs } : {}),
      },
    )
    return {
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      durationMs: result.durationMs,
      timedOut: result.timedOut,
    }
  }

  return {
    available: async (signal?: AbortSignal) => {
      try {
        const health = await checkSandboxServiceHealth(baseUrl, {
          networkTimeoutMs: probeTimeoutMs,
          signal,
          fetch: options.fetch,
        })
        return health.ok === true && health.podman === true
      } catch {
        return false
      }
    },
    runEditor,
    run: async (runOptions) => {
      const files: Record<string, string> = {}
      for (const entry of readdirSync(runOptions.workdir, { encoding: 'utf8' })) {
        if (!FILE_NAME.test(entry)) continue
        files[entry] = readFileSync(join(runOptions.workdir, entry), 'utf8')
      }
      const commandEntry = runOptions.command[4]
      const entryFile =
        commandEntry && Object.hasOwn(files, commandEntry) ? commandEntry : (Object.keys(files)[0] ?? '')
      const rawScope = runOptions.command[5]
      const scenarioScope = rawScope && rawScope !== '-' ? rawScope : null
      return runEditor({
        files,
        entryFile,
        scenarioScope,
        timeoutMs: runOptions.timeoutMs,
        signal: runOptions.signal,
      })
    },
  }
}

function mapSandboxServiceError(error: SandboxServiceError): Extract<EditorResponse, { ok: false }> {
  switch (error.code) {
    case 'timeout':
      return {
        ok: false,
        error: 'timeout',
        messages: ['Le délai d’exécution dans la sandbox a été dépassé.'],
      }
    case 'aborted':
      return { ok: false, error: 'timeout', messages: ['L’exécution dans la sandbox a été annulée.'] }
    case 'busy':
      return {
        ok: false,
        error: 'busy',
        messages: ['La sandbox est momentanément saturée. Réessayez dans quelques secondes.'],
      }
    case 'unavailable':
      console.error('[editeur] service sandbox indisponible :', error)
      return {
        ok: false,
        error: 'unavailable',
        messages: ['La sandbox Catala est momentanément indisponible. Réessayez dans un instant.'],
      }
    case 'invalid':
      return {
        ok: false,
        error: 'rejected',
        messages: ['Le code soumis a été refusé par la sandbox.'],
      }
    case 'failed':
      console.error('[editeur] échec du service sandbox :', error)
      return {
        ok: false,
        error: 'failed',
        messages: ['L’exécution dans la sandbox a échoué.'],
      }
  }
}

export class EditorTimeout extends Error {}
export class EditorFailure extends Error {}

const MARKER = EDITOR_RUN_MARKER
/** Script constant : le nom de fichier et le champ d'application passent en arguments positionnels. */
const SCRIPT = [
  'f="$1"; s="$2"',
  'clerk test --json --color=never --backend=interpret --build-dir=/build/b --target-dir=/build/t "$f"',
  `printf '\\n${MARKER}\\n'`,
  'if [ "$s" != "-" ]; then clerk run --color=never --build-dir=/build/b --target-dir=/build/t -s "$s" "$f" 2>&1; fi',
].join('\n')

interface ClerkError {
  location?: { file?: string; range?: { start?: { line?: number } } }
  message?: string
}
interface ClerkScope {
  scope_name?: string
  success?: boolean
  errors?: ClerkError[]
}

function cleanMessage(message: string): string {
  return message
    .replace(/[┌└│─┬┴├┤╭╰➤]+/gu, ' ')
    .replace(/\[(ERROR|WARNING|RESULT)\]/gu, '')
    .replace(/[ \t]+/gu, ' ')
    .replace(/\n\s*\n+/gu, '\n')
    .trim()
    .slice(0, 1200)
}

/** Lit la sortie de `clerk test --json` et de `clerk run` pour un fichier de `userLines` lignes. */
export function parseSandboxOutput(
  stdout: string,
  context: { fileName: string; lines: string[]; userLines: number; oracleNames: Set<string> },
): Omit<EditorRun, 'durationMs' | 'cached' | 'appendedSkipped'> & { appendedBroken: boolean } {
  const [testPart = '', runPart = ''] = stdout.split(`\n${MARKER}\n`)
  const jsonLine = testPart.split('\n').find((line) => line.startsWith('{"test-results"'))
  if (!jsonLine) throw new EditorFailure(cleanMessage(testPart).slice(0, 600) || 'Sortie de Clerk illisible.')
  const parsed = JSON.parse(jsonLine) as { 'test-results'?: { tests?: { scopes?: ClerkScope[] } }[] }
  const compileErrors: EditorDiagnostic[] = []
  const tests: EditorTest[] = []
  let appendedBroken = false
  const diagnostic = (error: ClerkError, compilation: boolean): EditorDiagnostic => {
    const message = (error.message ?? '').trim()
    const start = error.location?.range?.start?.line
    const sameFile = (error.location?.file ?? '').split('/').at(-1) === context.fileName
    const index = sameFile && typeof start === 'number' ? start : null
    const inUser = index !== null && index < context.userLines
    if (compilation && index !== null && !inUser) appendedBroken = true
    const kind = classifyCatalaMessage(message, compilation)
    const assertion = kind === 'assertion' ? parseAssertion(message) : null
    return {
      kind,
      message: message.slice(0, 1200),
      line: inUser && index !== null ? index + 1 : null,
      excerpt: index !== null ? (context.lines[index]?.trim().slice(0, 240) ?? null) : null,
      ...(assertion ?? {}),
    }
  }
  for (const result of parsed['test-results'] ?? []) {
    for (const scope of result.tests?.scopes ?? []) {
      const name = scope.scope_name ?? ''
      if (name === 'compilation') {
        if (!scope.success) compileErrors.push(...(scope.errors ?? []).map((e) => diagnostic(e, true)))
        continue
      }
      tests.push({
        name,
        origin: context.oracleNames.has(name) ? 'oracle' : 'test',
        passed: scope.success === true,
        diagnostics: (scope.errors ?? []).map((e) => diagnostic(e, false)),
      })
    }
  }
  let scenario: ScenarioResult | null = null
  if (runPart.trim() && compileErrors.length === 0) {
    if (runPart.includes('[RESULT]')) scenario = { outputs: parseRunOutputs(runPart), diagnostics: [] }
    else {
      const message = cleanMessage(runPart)
      scenario = {
        outputs: [],
        diagnostics: [{ kind: classifyCatalaMessage(message, false), message, line: null, excerpt: null }],
      }
    }
  }
  return { compiled: compileErrors.length === 0, compileErrors, tests, scenario, appendedBroken }
}

interface Appendix {
  oracles: OracleBlock | null
  scenario: string | null
}

function withAppendix(source: string, appendix: Appendix): string {
  const parts = [appendix.oracles?.text, appendix.scenario].filter(Boolean)
  if (!parts.length) return source
  return `${source.replace(/\n*$/u, '\n')}\n## Cas ajoutés par l’éditeur en ligne\n\n\`\`\`catala\n${parts.join('\n\n')}\n\`\`\`\n`
}

async function executeOnce(
  runner: SandboxRunner,
  fileName: string,
  source: string,
  userLines: number,
  appendix: Appendix,
  signal?: AbortSignal,
): Promise<ReturnType<typeof parseSandboxOutput> & { durationMs: number }> {
  const full = withAppendix(source, appendix)
  let result: SandboxRunResult
  if (runner.runEditor) {
    result = await runner.runEditor({
      files: { [fileName]: full },
      entryFile: fileName,
      scenarioScope: appendix.scenario ? SCENARIO_SCOPE : null,
      timeoutMs: EDITOR_LIMITS.timeoutMs,
      signal,
    })
  } else {
    const parent = await mkdtemp(join(tmpdir(), 'bugdeloi-editeur-'))
    const workdir = join(parent, 'work')
    try {
      // Dossier parent privé (0700) : aucun autre compte local de l'hôte ne peut traverser vers le code soumis,
      // tout en laissant le sous-dossier monté en lecture seule lisible par l'utilisateur 65534 du conteneur.
      await chmod(parent, 0o700)
      await mkdir(workdir, { mode: 0o755 })
      await chmod(workdir, 0o755)
      await writeFile(join(workdir, fileName), full, { encoding: 'utf8', mode: 0o644 })
      result = await runner.run({
        workdir,
        command: ['sh', '-c', SCRIPT, 'editeur', fileName, appendix.scenario ? SCENARIO_SCOPE : '-'],
        timeoutMs: EDITOR_LIMITS.timeoutMs,
        memoryMb: EDITOR_LIMITS.memoryMb,
        cpus: EDITOR_LIMITS.cpus,
        network: false,
        signal,
      })
    } finally {
      await rm(parent, { recursive: true, force: true })
    }
  }
  if (result.timedOut) {
    if (result.cleanupError) {
      console.error('[editeur] suppression de conteneur non confirmée :', result.cleanupError)
      throw new EditorFailure(
        `L’exécution a dépassé ${EDITOR_LIMITS.timeoutMs / 1000} s et la suppression du conteneur n’a pas pu être confirmée (${result.cleanupError}).`,
      )
    }
    throw new EditorTimeout(`L’exécution a dépassé ${EDITOR_LIMITS.timeoutMs / 1000} s et a été arrêtée.`)
  }
  if (result.truncated)
    throw new EditorFailure('La sortie du bac à sable a dépassé la limite autorisée et a été tronquée.')
  const parsed = parseSandboxOutput(result.stdout, {
    fileName,
    lines: full.split('\n'),
    userLines,
    oracleNames: new Set(appendix.oracles?.names ?? []),
  })
  return { ...parsed, durationMs: result.durationMs }
}

/** Exécute avec oracles et scénario ; s'ils ne compilent plus, recommence sans eux dans la limite du budget. */
async function execute(
  runner: SandboxRunner,
  fileName: string,
  source: string,
  appendix: Appendix,
  budget: { remaining: number },
  signal?: AbortSignal,
): Promise<EditorRun> {
  if (budget.remaining <= 0) {
    return {
      compiled: false,
      compileErrors: [
        {
          kind: 'autre',
          message:
            'Le budget de deux exécutions par requête est atteint (reprise de la version officielle). Relancez l’essai : la version officielle est désormais en cache.',
          line: null,
          excerpt: null,
        },
      ],
      tests: [],
      scenario: null,
      appendedSkipped: false,
      cached: false,
      durationMs: 0,
    }
  }
  const userLines = source.split('\n').length
  budget.remaining--
  const first = await executeOnce(runner, fileName, source, userLines, appendix, signal)
  if (!first.appendedBroken || (!appendix.oracles && !appendix.scenario)) {
    const { appendedBroken: _, ...run } = first
    return { ...run, appendedSkipped: false, cached: false }
  }
  if (budget.remaining <= 0) {
    const { appendedBroken: _, ...run } = first
    return {
      ...run,
      appendedSkipped: false,
      cached: false,
      compileErrors: [
        ...run.compileErrors,
        {
          kind: 'autre',
          message:
            'Les cas d’oracle ou le scénario ne compilent plus avec votre modification et le budget de deux exécutions par requête est atteint. Relancez l’essai : la version officielle est désormais en cache.',
          line: null,
          excerpt: null,
        },
      ],
    }
  }
  budget.remaining--
  const second = await executeOnce(
    runner,
    fileName,
    source,
    userLines,
    { oracles: null, scenario: null },
    signal,
  )
  const { appendedBroken: _, ...run } = second
  return { ...run, appendedSkipped: true, cached: false, durationMs: first.durationMs + second.durationMs }
}

// ─── Débit, concurrence et cache ────────────────────────────────────────────────────────────────

export function createEditorRateLimiter(perMinute: number = EDITOR_LIMITS.perMinute, maxClients = 4096) {
  const requests = new Map<string, number>()
  let windowEnd = 0
  return (address: string, now = Date.now()): number | null => {
    if (now >= windowEnd) {
      requests.clear()
      windowEnd = now + 60_000
    }
    const ip = isIP(address) ? address : ''
    const count = requests.get(ip) ?? 0
    if (count >= perMinute || (count === 0 && requests.size >= maxClients))
      return Math.ceil((windowEnd - now) / 1000)
    requests.set(ip, count + 1)
    return null
  }
}

export function createSemaphore(limit: number) {
  let active = 0
  return {
    tryAcquire(): (() => void) | null {
      if (active >= limit) return null
      active++
      let released = false
      return () => {
        if (!released) {
          released = true
          active--
        }
      }
    },
    get active() {
      return active
    },
  }
}

class Lru<V> {
  #map = new Map<string, V>()
  constructor(readonly size: number) {}
  get(key: string): V | undefined {
    const value = this.#map.get(key)
    if (value !== undefined) {
      this.#map.delete(key)
      this.#map.set(key, value)
    }
    return value
  }
  set(key: string, value: V) {
    this.#map.delete(key)
    this.#map.set(key, value)
    if (this.#map.size > this.size) this.#map.delete(this.#map.keys().next().value as string)
  }
}

// ─── Point d'entrée ─────────────────────────────────────────────────────────────────────────────

export interface EditorRequest {
  file: unknown
  code: unknown
  scenario?: unknown
}

export interface EditorDeps {
  runner: SandboxRunner
  root: string | null
  officialCache: Lru<EditorRun>
}

export function createEditorDeps(
  options: { sandboxUrl?: string | null; root?: string | null } = {},
): EditorDeps {
  const root = options.root !== undefined ? options.root : repoRoot()
  const sandboxUrl =
    options.sandboxUrl === null
      ? null
      : resolveSandboxServiceUrl(
          options.sandboxUrl !== undefined ? options.sandboxUrl : process.env.BUGDELOI_SANDBOX_URL,
        )
  const runner = sandboxUrl ? sandboxServiceRunner(sandboxUrl) : podmanRunner(root)
  return { runner, root, officialCache: new Lru<EditorRun>(64) }
}

export interface ParsedEditorPayload {
  file: string
  code: string
  scenario: Record<string, unknown> | null
}

/** Valide le schéma complet du corps JSON avant toute acquisition de créneau ou exécution. */
export function parseEditorPayload(
  body: unknown,
): { ok: true; value: ParsedEditorPayload } | { ok: false; messages: string[] } {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { ok: false, messages: ['Objet JSON attendu.'] }
  }
  const record = body as Record<string, unknown>
  if (typeof record.file !== 'string' || !record.file.trim() || record.file.length > 300) {
    return { ok: false, messages: ['Champ « file » invalide.'] }
  }
  if (typeof record.code !== 'string') {
    return { ok: false, messages: ['Champ « code » invalide : texte attendu.'] }
  }
  let scenario: Record<string, unknown> | null = null
  if (record.scenario !== undefined && record.scenario !== null) {
    if (typeof record.scenario !== 'object' || Array.isArray(record.scenario)) {
      return { ok: false, messages: ['Champ « scenario » invalide : objet ou null attendu.'] }
    }
    const entries = Object.entries(record.scenario as Record<string, unknown>)
    if (entries.length > EDITOR_LIMITS.maxScenarioFields) {
      return { ok: false, messages: ['Trop de champs dans « scenario ».'] }
    }
    for (const [k, v] of entries) {
      if (v !== null && typeof v !== 'string' && typeof v !== 'number' && typeof v !== 'boolean') {
        return { ok: false, messages: [`Champ de scénario « ${k} » invalide.`] }
      }
    }
    scenario = record.scenario as Record<string, unknown>
  }
  return { ok: true, value: { file: record.file, code: record.code, scenario } }
}

/** File en mémoire bornée des essais asynchrones (`POST` -> `202`, suivi par `GET ?job=…`). */
export const JOB_ID_PATTERN = /^[a-f0-9]{32}$/u

export type EditorJobEntry =
  | { status: 'pending'; createdAt: number; updatedAt: number }
  | { status: 'done'; createdAt: number; updatedAt: number; result: EditorResponse }

export function createEditorJobQueue(options: { ttlMs?: number; maxJobs?: number; now?: () => number } = {}) {
  const ttlMs = options.ttlMs ?? EDITOR_LIMITS.jobTtlMs
  const maxJobs = options.maxJobs ?? EDITOR_LIMITS.maxJobs
  const nowFn = options.now ?? (() => Date.now())
  const jobs = new Map<string, EditorJobEntry>()

  const prune = (now = nowFn()) => {
    for (const [id, entry] of jobs) {
      if (now - entry.updatedAt > ttlMs) jobs.delete(id)
    }
    if (jobs.size > maxJobs) {
      for (const [id, entry] of jobs) {
        if (jobs.size <= maxJobs) break
        if (entry.status === 'done') jobs.delete(id)
      }
      for (const id of jobs.keys()) {
        if (jobs.size <= maxJobs) break
        jobs.delete(id)
      }
    }
  }

  return {
    submit(run: () => Promise<EditorResponse>, onSettled?: () => void): string {
      const started = nowFn()
      prune(started)
      const jobId = randomBytes(16).toString('hex')
      jobs.set(jobId, { status: 'pending', createdAt: started, updatedAt: started })
      prune(started)
      void (async () => {
        try {
          const result = await run()
          jobs.set(jobId, { status: 'done', createdAt: started, updatedAt: nowFn(), result })
        } catch (error) {
          console.error('[editeur] essai asynchrone en échec :', error)
          jobs.set(jobId, {
            status: 'done',
            createdAt: started,
            updatedAt: nowFn(),
            result: { ok: false, error: 'failed', messages: ['L’exécution a échoué côté serveur.'] },
          })
        } finally {
          onSettled?.()
          prune(nowFn())
        }
      })()
      return jobId
    },
    get(jobId: string): EditorJobEntry | null {
      const now = nowFn()
      prune(now)
      if (!JOB_ID_PATTERN.test(jobId)) return null
      const entry = jobs.get(jobId)
      if (!entry) return null
      if (now - entry.updatedAt > ttlMs) {
        jobs.delete(jobId)
        return null
      }
      return entry
    },
    get size() {
      return jobs.size
    },
  }
}

export interface PreparedEditorRun {
  file: string
  fileName: string
  official: string
  code: string
  scenario: string | null
}

/**
 * Valide une requête d'essai (schéma, fichier du corpus, liste blanche §8, scénario, disponibilité
 * de la sandbox) sans lancer d'exécution longue.
 */
export async function prepareEditorRun(
  request: EditorRequest,
  deps: EditorDeps,
  options: { signal?: AbortSignal } = {},
): Promise<
  { ok: true; prepared: PreparedEditorRun } | { ok: false; response: Extract<EditorResponse, { ok: false }> }
> {
  const parsedPayload = parseEditorPayload(request)
  if (!parsedPayload.ok) {
    const isCodeError = parsedPayload.messages.some((m) => m.includes('« code »'))
    return {
      ok: false,
      response: { ok: false, error: isCodeError ? 'rejected' : 'invalid', messages: parsedPayload.messages },
    }
  }
  const { file, code: rawCode, scenario: rawScenario } = parsedPayload.value
  const official = readEditableFile(file, deps.root ?? undefined)
  const fileName = file.split('/').at(-1) ?? ''
  if (official === null || !FILE_NAME.test(fileName))
    return { ok: false, response: { ok: false, error: 'invalid', messages: ['Fichier inconnu.'] } }
  const rejected = checkEditorSource(rawCode, official)
  if (rejected.length) return { ok: false, response: { ok: false, error: 'rejected', messages: rejected } }
  const code = rawCode.replace(/\r\n/gu, '\n')

  const form = scenarioForm(official, findPreset(file)?.scenarioScope ?? null)
  let scenario: string | null = null
  if (!form.unsupported && rawScenario !== null) {
    try {
      scenario = scenarioBlock(form, rawScenario)
    } catch (error) {
      return { ok: false, response: { ok: false, error: 'invalid', messages: [(error as Error).message] } }
    }
  }
  if (!(await deps.runner.available(options.signal)))
    return {
      ok: false,
      response: {
        ok: false,
        error: 'unavailable',
        messages: ['La sandbox Catala n’est pas disponible sur cette instance. Aucun code n’a été exécuté.'],
      },
    }

  return { ok: true, prepared: { file, fileName, official, code, scenario } }
}

/** Exécute dans la sandbox un essai déjà validé par `prepareEditorRun`. */
export async function executePreparedEditorRun(
  prepared: PreparedEditorRun,
  deps: EditorDeps,
  options: { signal?: AbortSignal } = {},
): Promise<EditorResponse> {
  const { file, fileName, official, code, scenario } = prepared
  const appendix: Appendix = { oracles: oraclesFor(official, deps.root ?? undefined), scenario }
  const budget = { remaining: EDITOR_LIMITS.maxRunsPerRequest }
  try {
    const key = createHash('sha256')
      .update(JSON.stringify([file, official, appendix.oracles?.text ?? '', scenario ?? '']))
      .digest('hex')
    let officialRun = deps.officialCache.get(key)
    if (officialRun) officialRun = { ...officialRun, cached: true }
    else {
      officialRun = await execute(deps.runner, fileName, official, appendix, budget, options.signal)
      deps.officialCache.set(key, officialRun)
    }
    const identical = code === official
    const modified = identical
      ? { ...officialRun }
      : await execute(deps.runner, fileName, code, appendix, budget, options.signal)
    return {
      ok: true,
      official: officialRun,
      modified,
      comparison: compareRuns(officialRun, modified),
      identical,
    }
  } catch (error) {
    if (error instanceof SandboxServiceError) return mapSandboxServiceError(error)
    if (error instanceof EditorTimeout) return { ok: false, error: 'timeout', messages: [error.message] }
    if (error instanceof EditorFailure) return { ok: false, error: 'failed', messages: [error.message] }
    console.error('[editeur]', error)
    return { ok: false, error: 'failed', messages: ['L’exécution a échoué côté serveur.'] }
  }
}

/** Compare la version officielle et la version modifiée d'un fichier du corpus. */
export async function runEditor(
  request: EditorRequest,
  deps: EditorDeps,
  options: { signal?: AbortSignal } = {},
): Promise<EditorResponse> {
  const prepared = await prepareEditorRun(request, deps, options)
  if (!prepared.ok) return prepared.response
  return executePreparedEditorRun(prepared.prepared, deps, options)
}
