#!/usr/bin/env bun
/**
 * Consigne les 21 dossiers de `replications/anomalies/` dans `finding.certificate.independent_reproduction`
 * sur le modèle de `replications/c0.2-dila-xml/run.ts` (AGENTS.md / docs/agents/preuves.md §4.4).
 *
 *   bun replications/anomalies/consigner.ts            # mode à blanc (rejeu + base en lecture seule)
 *   bun replications/anomalies/consigner.ts --apply    # rejeu + vérif Git + écriture en une transaction
 */
import { readFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { createSql } from '@bugdeloi/db'

export const CHECKER = 'anomalies@1'
export const AGENT = 'google/gemini-helium'
export const SOURCE = 'dila/legi-xml'
export const EXPECTED_DOSSIER_COUNT = 21
const HERE = import.meta.dir

export type Verdict = 'confirmé' | 'infirmé' | 'indéterminé'
export type RefRole = 'source' | 'target' | 'target_last' | 'projected_target' | 'target_initial'

const ALL_REF_ROLES: readonly RefRole[] = [
  'source',
  'target',
  'target_last',
  'projected_target',
  'target_initial',
]
const CONTROL_KEYS = ['independent_reproduction', 'independent_reproduction_dila_xml'] as const
const HEX64_RE = /^[0-9a-f]{64}$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const LEGIARTI_RE = /^LEGIARTI\d+$/
const DASH_NORM_RE = /[‐-―−]/g
const HTML_TAG_RE = /<[^>]+>/g
const WS_RE = /\s+/g

export interface ProofRequirement {
  type: string
  expectedDetector: string
  allowedDossierDetectors: readonly string[]
  requiredRoles: readonly RefRole[]
  nonApplicableRoles: readonly RefRole[]
  requireProjectionDate: boolean
  requireLineageId: boolean
  requireVersions: boolean
}

/**
 * Table fermée des types, détecteur@version attendus en base et rôles obligatoires
 * ou sans objet par famille de dossier. Toute famille inconnue ou tout écart est refusé.
 * Pour 8 dossiers (`caduc_date` F-2026-1191 et `subdivision_absente`), le dossier conserve
 * la version historique initiale tandis que la base porte la version courante rejouée.
 */
export const PROOF_REQUIREMENTS: Readonly<Record<string, ProofRequirement>> = {
  caduc_date: {
    type: 'CADUC',
    expectedDetector: 'caduc@1.1.0',
    allowedDossierDetectors: ['caduc@1.0.0', 'caduc@1.1.0'],
    requiredRoles: ['source'],
    nonApplicableRoles: ['target', 'target_last', 'projected_target', 'target_initial'],
    requireProjectionDate: true,
    requireLineageId: false,
    requireVersions: false,
  },
  subdivision_absente: {
    type: 'NUMEROTATION',
    expectedDetector: 'renvoi-subdivision@1.0.9',
    allowedDossierDetectors: [
      'renvoi-subdivision@1.0.6',
      'renvoi-subdivision@1.0.7',
      'renvoi-subdivision@1.0.9',
    ],
    requiredRoles: ['source', 'target'],
    nonApplicableRoles: ['target_last', 'projected_target', 'target_initial'],
    requireProjectionDate: true,
    requireLineageId: false,
    requireVersions: false,
  },
  alinea_deplace: {
    type: 'NUMEROTATION',
    expectedDetector: 'renvoi-temporel@1.1.0',
    allowedDossierDetectors: ['renvoi-temporel@1.1.0'],
    requiredRoles: ['source', 'target', 'target_initial'],
    nonApplicableRoles: ['target_last', 'projected_target'],
    requireProjectionDate: true,
    requireLineageId: true,
    requireVersions: false,
  },
  numero_reutilise: {
    type: 'REF_MORTE',
    expectedDetector: 'numero-reutilise@1.1.2',
    allowedDossierDetectors: ['numero-reutilise@1.1.2'],
    requiredRoles: ['source', 'target', 'target_last', 'projected_target'],
    nonApplicableRoles: ['target_initial'],
    requireProjectionDate: true,
    requireLineageId: false,
    requireVersions: false,
  },
  falaise_ir: {
    type: 'FALAISE',
    expectedDetector: 'chaine-revenu@1.1.0',
    allowedDossierDetectors: ['chaine-revenu@1.1.0'],
    requiredRoles: ['source'],
    nonApplicableRoles: ['target', 'target_last', 'projected_target', 'target_initial'],
    requireProjectionDate: false,
    requireLineageId: false,
    requireVersions: true,
  },
}

export interface DossierSource {
  legiarti: string
  code: string
  num: string
  etat: string
  date_debut: string
  date_fin: string
  text_sha256: string
}

export interface DossierObjection {
  hypothese: string
  verification: string
  resultat: string
}

export interface Dossier {
  id: string
  type: string
  verification: string
  detecteur: string
  claim_publie: string
  dates_effet: Record<string, string>
  sources_officielles: DossierSource[]
  commande_rejeu: string
  conclusion: string
  motif_conclusion: string
  distinction_juridique: string
  ce_que_cela_change_concretement: string
  objections_essayees: DossierObjection[]
  limites: string[]
}

export interface FindingRow {
  id: string
  type: string
  status: string
  detector: string
  claim: string
  certificate: Record<string, unknown>
}

export interface ArticleTextRow {
  id: string
  content_html: string
  content_text: string
}

export interface IndependentReproduction {
  source: typeof SOURCE
  checker: typeof CHECKER
  agent: typeof AGENT
  verdict: Verdict
  reason: string
  checked_at: string
  reference_date: string
  commit: string
  dossier: string
  replay: string
  portee: string
  effet: string
  objections: DossierObjection[]
  limites: string[]
}

export interface PlanEntry {
  id: string
  type: string
  detector: string
  claim: string
  proofSha256: string
  status: string
  action: 'reproduce' | 'annotate_only' | 'skip_already_done' | 'skip_status'
  reproduction?: IndependentReproduction
}

export interface ReplayResult {
  id: string
  ok: boolean
  conclusion?: string
  errors?: string[]
}

export interface CommitCheck {
  commit: string
  repoRoot: string
  clean: boolean
  onMain: boolean
  contentMatchesCommit: boolean
  errors: string[]
}

const CITIZEN_FORBIDDEN: ReadonlyArray<[RegExp, string]> = [
  [/\bVIGUEUR(?:_DIFF)?\b/, 'VIGUEUR'],
  [/\bABROGE(?:_DIFF)?\b/, 'ABROGE'],
  [/\bNOTA\b/, 'NOTA'],
  [/\.xml\b/i, '.xml'],
  [/\.tar\.gz\b/i, '.tar.gz'],
  [/\.yaml\b/i, '.yaml'],
  [/\.ts\b/i, '.ts'],
  [/\.py\b/i, '.py'],
  [/<VERSIONS>/i, '<VERSIONS>'],
  [/\bincréments?\b/i, 'incrément'],
  [/\bnon_retenue\b/i, 'non_retenue'],
  [/\bnuance_relevée\b/i, 'nuance_relevée'],
  [/\bhors_archive\b/i, 'hors_archive'],
  [/\btext_sha256\b/i, 'text_sha256'],
  [/\bprojection_date\b/i, 'projection_date'],
  [/\bdila_reader\b/i, 'dila_reader'],
  [/\bLEGIARTI\d+\b/i, 'LEGIARTI'],
  [/\bJORFTEXT\d+\b/i, 'JORFTEXT'],
  [/\bLEGI\b/, 'LEGI'],
  [/\bdétecteur\b/i, 'détecteur'],
  [/(?:renvoi-subdivision|numero-reutilise|renvoi-temporel|chaine-revenu|caduc)@\d/i, 'version de détecteur'],
  [/\b\d{4}-\d{2}-\d{2}\b/, 'date ISO'],
  [/\b(?:CSS|CCH|CT|CASF|CGI|CMF|CCONS)\b/, 'code abrégé'],
]

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

/** JSON canonique identique à `packages/sweep/src/certificate.ts`. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value ?? null)
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`).join(',')}}`
}

function sha256Hex(text: string): string {
  return new Bun.CryptoHasher('sha256').update(text).digest('hex')
}

export function hashOf(value: unknown): string {
  return sha256Hex(canonicalJson(value))
}

/** Normalisation texte identique à `dila_reader.normalize_text` (avant remplacement des tirets). */
export function dilaNormalizeText(rawHtml: string): string {
  const noTags = rawHtml.replace(HTML_TAG_RE, ' ')
  const unescaped = noTags
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&amp;', '&')
  return unescaped.replaceAll('\u00a0', ' ').replaceAll('\u202f', ' ').replace(WS_RE, ' ').trim()
}

/**
 * Tolère un écart de `text_sha256` UNIQUEMENT lorsqu'il est intégralement expliqué
 * par la normalisation des tirets Unicode (`packages/core/src/legi.ts:61`) appliquée
 * au même `content_html` que celui lu dans l'archive DILA.
 */
export function isDashOnlyTextMatch(
  dbSha256: string,
  dossierSha256: string,
  article: ArticleTextRow | undefined,
): boolean {
  if (!article) return false
  const dilaText = dilaNormalizeText(article.content_html)
  return (
    sha256Hex(dilaText) === dossierSha256 &&
    sha256Hex(article.content_text) === dbSha256 &&
    article.content_text === dilaText.replace(DASH_NORM_RE, '-')
  )
}

/** Vérifie qu'une annotation publique ne contient aucun terme technique interdit. */
export function findCitizenTextIssues(reproduction: IndependentReproduction): string[] {
  const fields: Array<[string, string]> = [
    ['reason', reproduction.reason],
    ['portee', reproduction.portee],
    ['effet', reproduction.effet],
    ...reproduction.objections.flatMap(
      (o, i): Array<[string, string]> => [
        [`objections[${i}].hypothese`, o.hypothese],
        [`objections[${i}].verification`, o.verification],
        [`objections[${i}].resultat`, o.resultat],
      ],
    ),
    ...reproduction.limites.map((l, i): [string, string] => [`limites[${i}]`, l]),
  ]
  const issues: string[] = []
  for (const [name, value] of fields) {
    for (const [pattern, label] of CITIZEN_FORBIDDEN) {
      if (pattern.test(value)) issues.push(`${name} contient « ${label} »`)
    }
  }
  return issues
}

/** Exécute `verifier_tous.py --json` sur les 21 dossiers avant tout plan. */
export function runVerifierReplay(dir: string = HERE): ReplayResult[] {
  const proc = Bun.spawnSync(['python3', '-I', join(dir, 'verifier_tous.py'), '--json'], { stderr: 'pipe' })
  if (proc.exitCode !== 0) {
    throw new Error(
      `Rejeu verifier_tous.py échoué (code ${proc.exitCode}) : ${proc.stderr.toString().trim()}`,
    )
  }
  return JSON.parse(proc.stdout.toString()) as ReplayResult[]
}

/** Valide que le rejeu couvre exactement les dossiers attendus et concorde sur chaque conclusion. */
export function validateReplayResults(dossiers: Dossier[], replay: ReplayResult[]): Map<string, string> {
  const byId = new Map<string, ReplayResult>()
  for (const r of replay) {
    if (byId.has(r.id)) throw new Error(`Résultat de rejeu dupliqué pour ${r.id}.`)
    byId.set(r.id, r)
  }
  const expectedIds = new Set(dossiers.map((d) => d.id))
  for (const id of byId.keys()) {
    if (!expectedIds.has(id)) throw new Error(`Résultat de rejeu inattendu : ${id}.`)
  }
  const conclusions = new Map<string, string>()
  const errors: string[] = []
  for (const d of dossiers) {
    const r = byId.get(d.id)
    if (!r) {
      errors.push(`${d.id} : absent du rejeu verifier_tous.py`)
      continue
    }
    if (!r.ok) {
      errors.push(`${d.id} : rejeu en échec (${(r.errors ?? []).join(' ; ')})`)
      continue
    }
    if (!r.conclusion || r.conclusion !== d.conclusion) {
      errors.push(
        `${d.id} : conclusion divergente (dossier=${d.conclusion}, rejeu=${r.conclusion ?? 'absente'})`,
      )
      continue
    }
    conclusions.set(d.id, r.conclusion)
  }
  if (errors.length > 0) {
    throw new Error(`Rejeu indépendant non conforme :\n${errors.join('\n')}`)
  }
  return conclusions
}

function runGit(dir: string, args: string[]): { ok: boolean; stdout: string; stderr: string } {
  const proc = Bun.spawnSync(['git', '-C', dir, ...args], { stderr: 'pipe' })
  return {
    ok: proc.exitCode === 0,
    stdout: proc.stdout.toString(),
    stderr: proc.stderr.toString().trim(),
  }
}

/**
 * Vérifie la provenance sur le dépôt contenant `dir` (jamais `process.cwd()`):
 * arbre propre sur `dir`, `HEAD` ancêtre d'`origin/main`, exactement 21 dossiers
 * et contenu octet par octet identique à `git show <commit>:<relPath>`.
 */
export function inspectGitCommit(dir: string = HERE, expectedIds?: readonly string[]): CommitCheck {
  const absDir = resolve(dir)
  const rootRes = runGit(absDir, ['rev-parse', '--show-toplevel'])
  if (!rootRes.ok) {
    throw new Error(`Dépôt Git introuvable pour ${absDir} : ${rootRes.stderr}`)
  }
  const repoRoot = resolve(rootRes.stdout.trim())
  const relDir = relative(repoRoot, absDir) || '.'
  const headRes = runGit(repoRoot, ['rev-parse', 'HEAD'])
  if (!headRes.ok) throw new Error(`Impossible de lire HEAD dans ${repoRoot} : ${headRes.stderr}`)
  const commit = headRes.stdout.trim()

  const statusRes = runGit(repoRoot, ['status', '--porcelain', '--', relDir])
  if (!statusRes.ok) throw new Error(`Impossible de lire git status dans ${repoRoot} : ${statusRes.stderr}`)
  const clean = statusRes.stdout.trim() === ''

  const ancRes = runGit(repoRoot, ['merge-base', '--is-ancestor', commit, 'origin/main'])
  const onMain = ancRes.ok

  const errors: string[] = []
  if (!clean) errors.push(`Arbre Git non propre sur ${relDir}.`)
  if (!onMain) errors.push(`Le commit ${commit} n'est pas un ancêtre d'origin/main.`)

  let contentMatchesCommit = true
  const diskIds = [...new Bun.Glob('F-*/dossier.yaml').scanSync({ cwd: absDir })]
    .map((p) => p.split('/')[0] ?? '')
    .filter(Boolean)
    .sort()
  if (diskIds.length !== EXPECTED_DOSSIER_COUNT) {
    contentMatchesCommit = false
    errors.push(
      `Nombre de dossiers invalide sur disque : ${diskIds.length} (attendu ${EXPECTED_DOSSIER_COUNT}).`,
    )
  }
  const checkIds = expectedIds ? [...expectedIds].sort() : diskIds
  if (expectedIds && JSON.stringify(checkIds) !== JSON.stringify(diskIds)) {
    contentMatchesCommit = false
    errors.push('La liste des dossiers chargés diffère de celle présente sur disque.')
  }

  const treeRes = runGit(repoRoot, ['ls-tree', '-d', '--name-only', commit, `${relDir}/`])
  if (!treeRes.ok) {
    contentMatchesCommit = false
    errors.push(`Impossible de lister ${relDir} au commit ${commit}.`)
  } else {
    const commitIds = treeRes.stdout
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => line.split('/').at(-1) ?? '')
      .filter((name) => name.startsWith('F-'))
      .sort()
    if (JSON.stringify(commitIds) !== JSON.stringify(diskIds)) {
      contentMatchesCommit = false
      errors.push(`Les dossiers au commit ${commit} diffèrent de ceux sur disque.`)
    }
    for (const id of diskIds) {
      const relPath = relDir === '.' ? `${id}/dossier.yaml` : `${relDir}/${id}/dossier.yaml`
      const showRes = runGit(repoRoot, ['show', `${commit}:${relPath}`])
      if (!showRes.ok) {
        contentMatchesCommit = false
        errors.push(`${relPath} absent du commit ${commit}.`)
        continue
      }
      const diskContent = readFileSync(join(absDir, id, 'dossier.yaml'), 'utf8')
      if (showRes.stdout !== diskContent) {
        contentMatchesCommit = false
        errors.push(`${relPath} modifié par rapport au commit ${commit}.`)
      }
    }
  }
  return { commit, repoRoot, clean, onMain, contentMatchesCommit, errors }
}

/** Charge et valide exactement 21 dossiers `F-*` via `schema.py` (aucune dépendance YAML externe). */
export function loadDossiers(dir: string = HERE): Dossier[] {
  const script = [
    'import json, pathlib, sys',
    'd = pathlib.Path(sys.argv[1])',
    'sys.path.insert(0, str(d))',
    'import schema',
    'out = []',
    'for p in sorted(d.glob("F-*/dossier.yaml")):',
    '    data = schema.load_dossier(p)',
    '    errs = schema.validate_dossier(data, expected_dir_name=p.parent.name)',
    '    if errs:',
    '        raise SystemExit(f"Schéma invalide ({p}): {errs}")',
    '    out.append(data)',
    'print(json.dumps(out, ensure_ascii=False))',
  ].join('\n')
  const proc = Bun.spawnSync(['python3', '-I', '-c', script, dir], { stderr: 'pipe' })
  if (proc.exitCode !== 0) {
    throw new Error(`Chargement des dossiers échoué : ${proc.stderr.toString().trim()}`)
  }
  const dossiers = JSON.parse(proc.stdout.toString()) as Dossier[]
  if (dossiers.length !== EXPECTED_DOSSIER_COUNT) {
    throw new Error(`Nombre de dossiers invalide : ${dossiers.length} (attendu ${EXPECTED_DOSSIER_COUNT}).`)
  }
  return dossiers
}

function checkVersionRef(
  label: string,
  ref: unknown,
  byId: ReadonlyMap<string, DossierSource>,
  articlesById: ReadonlyMap<string, ArticleTextRow>,
  errors: string[],
): void {
  if (!isRecord(ref)) {
    errors.push(`${label} manquant ou invalide`)
    return
  }
  for (const field of ['id', 'text_sha256', 'etat', 'date_debut', 'date_fin'] as const) {
    if (typeof ref[field] !== 'string' || !ref[field].trim()) {
      errors.push(`${label}.${field} absent`)
    }
  }
  if (typeof ref.id !== 'string' || !LEGIARTI_RE.test(ref.id)) {
    errors.push(`${label}.id invalide`)
    return
  }
  const src = byId.get(ref.id)
  if (!src) {
    errors.push(`${label}=${ref.id} absent de sources_officielles`)
    return
  }
  if (typeof ref.text_sha256 === 'string') {
    if (!HEX64_RE.test(ref.text_sha256)) {
      errors.push(`${label}.text_sha256 invalide`)
    } else if (
      ref.text_sha256 !== src.text_sha256 &&
      !isDashOnlyTextMatch(ref.text_sha256, src.text_sha256, articlesById.get(ref.id))
    ) {
      errors.push(`${label}=${ref.id} : text_sha256 divergent`)
    }
  }
  for (const field of ['etat', 'date_debut', 'date_fin'] as const) {
    if (typeof ref[field] === 'string' && ref[field] !== src[field]) {
      errors.push(`${label}=${ref.id} : ${field} divergent (${ref[field]} vs ${src[field]})`)
    }
  }
}

/**
 * Vérification fermée base/dossier : type, détecteur@version, claim, `proof_sha256`
 * recalculé en JSON canonique, rôles obligatoires complets et rôles sans objet absents.
 */
export function verifyMatch(
  row: FindingRow,
  dossier: Dossier,
  articlesById: ReadonlyMap<string, ArticleTextRow> = new Map(),
): string[] {
  const errors: string[] = []
  const req = PROOF_REQUIREMENTS[dossier.verification]
  if (!req) return [`${dossier.id} : famille inconnue (${dossier.verification})`]
  if (row.id !== dossier.id) errors.push(`id divergent : base=${row.id} vs dossier=${dossier.id}`)
  if (row.type !== dossier.type || row.type !== req.type) {
    errors.push(
      `${dossier.id} : type divergent (base=${row.type}, dossier=${dossier.type}, attendu=${req.type})`,
    )
  }
  if (row.detector !== req.expectedDetector) {
    errors.push(`${dossier.id} : détecteur divergent (base=${row.detector}, attendu=${req.expectedDetector})`)
  }
  if (!req.allowedDossierDetectors.includes(dossier.detecteur)) {
    errors.push(
      `${dossier.id} : détecteur dossier inattendu (${dossier.detecteur}, autorisés=${req.allowedDossierDetectors.join(',')})`,
    )
  }
  if (row.claim.trim() !== dossier.claim_publie.trim()) {
    errors.push(`${dossier.id} : claim divergent`)
  }
  const proof = row.certificate.proof
  if (!isRecord(proof)) {
    errors.push(`${dossier.id} : certificate.proof manquant ou invalide`)
    return errors
  }
  const storedSha = row.certificate.proof_sha256
  if (typeof storedSha !== 'string' || !HEX64_RE.test(storedSha)) {
    errors.push(`${dossier.id} : certificate.proof_sha256 absent ou invalide`)
  } else if (hashOf(proof) !== storedSha) {
    errors.push(`${dossier.id} : certificate.proof_sha256 incohérent`)
  }

  const byId = new Map(dossier.sources_officielles.map((s) => [s.legiarti, s]))
  for (const role of req.requiredRoles) {
    checkVersionRef(`${dossier.id} : ${role}`, proof[role], byId, articlesById, errors)
  }
  for (const role of req.nonApplicableRoles) {
    if (proof[role] !== undefined && proof[role] !== null) {
      errors.push(`${dossier.id} : rôle sans objet présent (${role})`)
    }
  }
  if (req.requiredRoles.length + req.nonApplicableRoles.length !== ALL_REF_ROLES.length) {
    errors.push(`${dossier.id} : table des rôles incomplète`)
  }
  if (req.requireProjectionDate) {
    if (typeof proof.projection_date !== 'string' || !ISO_DATE_RE.test(proof.projection_date)) {
      errors.push(`${dossier.id} : projection_date absente ou invalide`)
    }
  }
  if (req.requireLineageId) {
    if (typeof proof.target_lineage_id !== 'string' || !LEGIARTI_RE.test(proof.target_lineage_id)) {
      errors.push(`${dossier.id} : target_lineage_id absent ou invalide`)
    }
  }
  if (req.requireVersions) {
    if (!Array.isArray(proof.versions) || proof.versions.length === 0) {
      errors.push(`${dossier.id} : versions absentes ou vides`)
    } else {
      const seen = new Set<string>()
      for (const [i, v] of proof.versions.entries()) {
        checkVersionRef(`${dossier.id} : versions[${i}]`, v, byId, articlesById, errors)
        if (isRecord(v) && typeof v.id === 'string') seen.add(v.id)
      }
      for (const src of dossier.sources_officielles) {
        if (!seen.has(src.legiarti)) {
          errors.push(`${dossier.id} : ${src.legiarti} absent de proof.versions`)
        }
      }
    }
  }
  return errors
}

/**
 * Traduit un dossier en annotation `certificate.independent_reproduction`.
 * `F-2026-2404` reste `indéterminé` : seule la partie fiscale est recalculée, pas toute la chaîne de paie.
 */
export function buildReproduction(
  dossier: Dossier,
  checkedAt: string,
  commit: string,
  replayedConclusion: string = dossier.conclusion,
): IndependentReproduction {
  let verdict: Verdict
  let reason: string
  if (dossier.id === 'F-2026-2404' || dossier.verification === 'seuil_61_euros') {
    verdict = 'indéterminé'
    reason =
      "Notre vérification indépendante recalcule uniquement l'impôt sur le revenu à partir du revenu net imposable, et non toute la chaîne de paie (cotisations et frais professionnels). La baisse de 61,21 € observée avec arrondi intermédiaire n'est donc pas rejouée de bout en bout."
  } else if (replayedConclusion === 'reproduit') {
    verdict = 'confirmé'
    reason = dossier.motif_conclusion
  } else if (replayedConclusion === 'réfuté') {
    verdict = 'infirmé'
    reason = dossier.motif_conclusion
  } else {
    verdict = 'indéterminé'
    reason = dossier.motif_conclusion
  }
  const refDate = dossier.dates_effet.projection
  if (!refDate) throw new Error(`${dossier.id} : dates_effet.projection absent.`)
  return {
    source: SOURCE,
    checker: CHECKER,
    agent: AGENT,
    verdict,
    reason,
    checked_at: checkedAt,
    reference_date: refDate,
    commit,
    dossier: `replications/anomalies/${dossier.id}/dossier.yaml`,
    replay: dossier.commande_rejeu,
    portee: dossier.distinction_juridique,
    effet: dossier.ce_que_cela_change_concretement,
    objections: dossier.objections_essayees.map((o) => ({
      hypothese: o.hypothese,
      verification: o.verification,
      resultat: o.resultat,
    })),
    limites: [...dossier.limites],
  }
}

export function planConsignation(
  rows: FindingRow[],
  dossiers: Dossier[],
  checkedAt: string,
  commit: string,
  articlesById: ReadonlyMap<string, ArticleTextRow> = new Map(),
  replayedConclusions?: ReadonlyMap<string, string>,
): { entries: PlanEntry[]; mismatchErrors: string[] } {
  const byId = new Map(rows.map((r) => [r.id, r]))
  const mismatchErrors: string[] = []
  const entries: PlanEntry[] = []

  for (const d of dossiers) {
    const row = byId.get(d.id)
    if (!row) {
      mismatchErrors.push(`${d.id} : introuvable en base`)
      continue
    }
    const replayed = replayedConclusions ? replayedConclusions.get(d.id) : d.conclusion
    if (!replayed) {
      mismatchErrors.push(`${d.id} : résultat de rejeu absent`)
      continue
    }
    const reproduction = buildReproduction(d, checkedAt, commit, replayed)
    const baseEntry = {
      id: d.id,
      type: row.type,
      detector: row.detector,
      claim: row.claim,
      proofSha256: typeof row.certificate.proof_sha256 === 'string' ? row.certificate.proof_sha256 : '',
      status: row.status,
    }

    // Tout contrôle indépendant existant contraire (ou illisible) bloque l'écriture.
    let conflict = false
    for (const key of CONTROL_KEYS) {
      if (!Object.hasOwn(row.certificate, key)) continue
      const existing = row.certificate[key]
      const existingVerdict = isRecord(existing) ? existing.verdict : undefined
      if (typeof existingVerdict !== 'string' || existingVerdict !== reproduction.verdict) {
        mismatchErrors.push(
          `${d.id} : conflit avec ${key} (existant=${String(existingVerdict ?? 'illisible')}, proposé=${reproduction.verdict})`,
        )
        conflict = true
      }
    }
    if (conflict) continue

    if (Object.hasOwn(row.certificate, 'independent_reproduction')) {
      entries.push({ ...baseEntry, action: 'skip_already_done' })
      continue
    }
    if (row.status !== 'candidate') {
      entries.push({ ...baseEntry, action: 'skip_status' })
      continue
    }
    const errs = verifyMatch(row, d, articlesById)
    if (errs.length > 0) {
      mismatchErrors.push(...errs)
      continue
    }
    const textIssues = findCitizenTextIssues(reproduction)
    if (textIssues.length > 0) {
      mismatchErrors.push(`${d.id} : texte public non conforme (${textIssues.join(' ; ')})`)
      continue
    }
    entries.push({
      ...baseEntry,
      action: reproduction.verdict === 'confirmé' ? 'reproduce' : 'annotate_only',
      reproduction,
    })
  }
  return { entries, mismatchErrors }
}

export async function runConsignation(options: {
  apply: boolean
  databaseUrl?: string
  dossiersDir?: string
  checkedAt?: string
  replayRunner?: (dir: string) => ReplayResult[]
  commitInspector?: (dir: string, expectedIds: readonly string[]) => CommitCheck
}) {
  const dossiersDir = resolve(options.dossiersDir ?? HERE)
  const dossiers = loadDossiers(dossiersDir)
  // Rejeu obligatoire avant tout plan, dans la même exécution que l'écriture éventuelle.
  const replay = (options.replayRunner ?? runVerifierReplay)(dossiersDir)
  const replayedConclusions = validateReplayResults(dossiers, replay)

  const commitCheck = (options.commitInspector ?? inspectGitCommit)(
    dossiersDir,
    dossiers.map((d) => d.id),
  )
  if (options.apply && (commitCheck.errors.length > 0 || !commitCheck.contentMatchesCommit)) {
    throw new Error(`--apply refusé :\n${commitCheck.errors.join('\n')}`)
  }

  const ids = dossiers.map((d) => d.id)
  const checkedAt = options.checkedAt ?? new Date().toISOString()
  const commit = commitCheck.commit
  const sql = createSql(options.databaseUrl, { max: 2 })
  const articleIds = [...new Set(dossiers.flatMap((d) => d.sources_officielles.map((s) => s.legiarti)))]
  try {
    if (!options.apply) {
      const { entries, mismatchErrors } = await sql.begin('read only', async (tx) => {
        const rows = (await tx`
          select id, type, status, detector, claim, certificate
            from finding
           where id = any(${ids})
           order by id`) as unknown as FindingRow[]
        const articles = (await tx`
          select id, content_html, content_text
            from legal_article
           where id = any(${articleIds})`) as unknown as ArticleTextRow[]
        return planConsignation(
          rows,
          dossiers,
          checkedAt,
          commit,
          new Map(articles.map((a) => [a.id, a])),
          replayedConclusions,
        )
      })
      const totals = { confirmé: 0, infirmé: 0, indéterminé: 0 }
      const actions = { reproduce: 0, annotate_only: 0, skip_already_done: 0, skip_status: 0 }
      for (const e of entries) {
        actions[e.action]++
        if (e.reproduction) totals[e.reproduction.verdict]++
      }
      return {
        applied: false,
        commit,
        commitCheck,
        replayedCount: replayedConclusions.size,
        checkedAt,
        totals,
        actions,
        mismatchErrors,
        entries,
      }
    }

    const applied = { reproduced: 0, annotated_only: 0, skipped_already_done: 0, skipped_status: 0 }
    const writtenTotals = { confirmé: 0, infirmé: 0, indéterminé: 0 }
    const writtenPairs: Array<[string, Verdict]> = []
    await sql.begin(async (tx) => {
      // Verrouiller les lignes avant validation pour empêcher toute dérive concurrente.
      const rows = (await tx`
        select id, type, status, detector, claim, certificate
          from finding
         where id = any(${ids})
         order by id
           for update`) as unknown as FindingRow[]
      const articles = (await tx`
        select id, content_html, content_text
          from legal_article
         where id = any(${articleIds})`) as unknown as ArticleTextRow[]
      const { entries, mismatchErrors } = planConsignation(
        rows,
        dossiers,
        checkedAt,
        commit,
        new Map(articles.map((a) => [a.id, a])),
        replayedConclusions,
      )
      if (mismatchErrors.length > 0) {
        throw new Error(`Correspondance base/dossier refusée :\n${mismatchErrors.join('\n')}`)
      }
      for (const e of entries) {
        if (e.action === 'skip_already_done') {
          applied.skipped_already_done++
          continue
        }
        if (e.action === 'skip_status' || !e.reproduction) {
          applied.skipped_status++
          continue
        }
        if (e.action === 'reproduce') {
          const n = await tx`
            update finding
               set certificate = certificate || jsonb_build_object('independent_reproduction', ${tx.json(e.reproduction as unknown as Record<string, unknown>)}::jsonb),
                   status = 'reproduced'
             where id = ${e.id}
               and status = 'candidate'
               and type = ${e.type}
               and detector = ${e.detector}
               and claim = ${e.claim}
               and certificate->>'proof_sha256' = ${e.proofSha256}
               and not certificate ? 'independent_reproduction'`
          if (n.count > 0) {
            await tx`insert into event (type, actor, subject) values ('finding.reproduced', ${AGENT}, ${e.id})`
            applied.reproduced += n.count
            writtenTotals[e.reproduction.verdict] += n.count
            writtenPairs.push([e.id, e.reproduction.verdict])
          }
        } else {
          const n = await tx`
            update finding
               set certificate = certificate || jsonb_build_object('independent_reproduction', ${tx.json(e.reproduction as unknown as Record<string, unknown>)}::jsonb)
             where id = ${e.id}
               and status = 'candidate'
               and type = ${e.type}
               and detector = ${e.detector}
               and claim = ${e.claim}
               and certificate->>'proof_sha256' = ${e.proofSha256}
               and not certificate ? 'independent_reproduction'`
          if (n.count > 0) {
            applied.annotated_only += n.count
            writtenTotals[e.reproduction.verdict] += n.count
            writtenPairs.push([e.id, e.reproduction.verdict])
          }
        }
      }
      if (writtenPairs.length > 0) {
        const subject = `anomalies:${sha256Hex(JSON.stringify(writtenPairs))}`
        const already =
          await tx`select 1 from event where type = 'reproduction.finished' and subject = ${subject} limit 1`
        if (already.length === 0) {
          await tx`insert into event (type, actor, subject, payload)
                   values ('reproduction.finished', ${AGENT}, ${subject}, ${tx.json(writtenTotals)})`
        }
      }
    })
    return { applied: true, commit, commitCheck, checkedAt, totals: writtenTotals, counts: applied }
  } finally {
    await sql.end({ timeout: 5 })
  }
}

if (import.meta.main) {
  const args = process.argv.slice(2)
  const unknown = args.filter((a) => a !== '--apply')
  if (unknown.length > 0) {
    console.error(`Option non reconnue : ${unknown.join(', ')} (seule --apply est acceptée)`)
    process.exit(2)
  }
  const apply = args.includes('--apply')
  const result = await runConsignation({ apply })
  console.log(JSON.stringify(result, null, 2))
  if (!apply && result.mismatchErrors && result.mismatchErrors.length > 0) {
    process.exitCode = 1
  }
}
