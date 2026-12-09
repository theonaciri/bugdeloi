/**
 * Conversion des résultats du harnais en candidats CONFLIT / VIDE. Fonction pure : testée sans
 * sandbox. Les autres erreurs Catala (division par zéro, date invalide…) ne sont pas des findings :
 * elles vont dans les notes du balayage, comme les fichiers que le harnais n'a pas pu exécuter.
 */
import { legifranceArticleUrl } from '@bugdeloi/core/legi'
import { legalUnit, versionRef } from '../certificate.ts'
import type { Candidate, ScanOptions, ScanResult, SweepContext } from '../types.ts'
import type { FileResult, FuzzError, FuzzRun } from './fuzz.ts'

export const FINDING_KINDS = {
  Conflict: { type: 'CONFLIT', subtype: 'conflit_exceptions' },
  NoValue: { type: 'VIDE', subtype: 'cas_non_couvert' },
} as const

export interface ArticleHeader {
  line: number
  legiarti: string
  title: string
}

const HEADER_RE = /^#{1,6}\s+(.+?)\|(LEGIARTI\d{12})\s*$/

/** Titres `#### Article …|LEGIARTI…` du fichier (convention §7), avec leur numéro de ligne (base 1). */
export function articleHeaders(source: string): ArticleHeader[] {
  const out: ArticleHeader[] = []
  source.split('\n').forEach((text, i) => {
    const m = HEADER_RE.exec(text)
    if (m?.[1] && m[2]) out.push({ line: i + 1, legiarti: m[2], title: m[1].trim() })
  })
  return out
}

/** Article dont le titre précède la ligne ; à défaut, le premier article du fichier. */
export function articleAt(headers: ArticleHeader[], line: number): ArticleHeader | undefined {
  let found: ArticleHeader | undefined
  for (const h of headers) if (h.line <= line) found = h
  return found ?? headers[0]
}

/** Lignes de code désignées par l'erreur, espaces normalisées : stables si le fichier se décale. */
export function excerpt(source: string, error: Pick<FuzzError, 'positions'>): string[] {
  const lines = source.split('\n')
  return error.positions.map((p) =>
    lines
      .slice(p.line - 1, p.end_line)
      .join(' ')
      .replace(/\s+/g, ' ')
      .trim(),
  )
}

export interface CatalaMeta {
  method: string
  harnessSha256: string
  imageDigest: string
  samples: number
  seed: string
}

export function scanFuzzRun(
  ctx: SweepContext,
  run: Pick<FuzzRun, 'results'>,
  meta: CatalaMeta,
  options: ScanOptions = {},
): ScanResult {
  const candidates: Candidate[] = []
  const seen = new Set<string>()
  const others: Array<Record<string, unknown>> = []
  const failures: Array<Record<string, unknown>> = []
  const unmapped: Array<Record<string, unknown>> = []
  const stats = {
    traductions: 0,
    traductions_en_cache: 0,
    champs_executes: 0,
    appels: 0,
    entrees_ecartees_par_assertion: 0,
    echecs: 0,
    erreurs_par_type: {} as Record<string, number>,
  }
  const asOfByText = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))

  for (const result of run.results) {
    const headers = articleHeaders(result.source)
    stats.traductions++
    if (result.cached) stats.traductions_en_cache++
    for (const record of result.records) {
      if (record.status !== 'ok' && record.status !== 'fin') {
        if (record.status !== 'aucun_champ') {
          stats.echecs++
          failures.push({
            file: result.file,
            scope: record.scope ?? null,
            status: record.status,
            error: record.error ?? null,
          })
        }
        continue
      }
      if (record.status === 'fin') continue
      const appels = Number(record.stats?.appels ?? 0)
      // Génération impossible dès la première entrée : le champ n'a pas été exécuté (voir les notes).
      if (!(record.stats?.generation && appels === 0)) stats.champs_executes++
      stats.appels += appels
      stats.entrees_ecartees_par_assertion +=
        Number(record.stats?.ecartees_garde ?? 0) + Number(record.stats?.ecartees_assertion ?? 0)
      if (record.stats?.generation)
        failures.push({
          file: result.file,
          scope: record.scope,
          status: 'generation',
          error: record.stats.generation,
        })
      for (const error of record.errors ?? []) {
        stats.erreurs_par_type[error.kind] = (stats.erreurs_par_type[error.kind] ?? 0) + 1
        const header = articleAt(headers, error.positions[0]?.line ?? 1)
        const where = {
          file: result.file,
          scope: record.scope,
          kind: error.kind,
          legiarti: header?.legiarti ?? null,
          lines: error.positions.map((p) => p.line),
          code: excerpt(result.source, error),
          input: error.input,
        }
        const kind = FINDING_KINDS[error.kind as keyof typeof FINDING_KINDS]
        if (!kind) {
          others.push(where)
          continue
        }
        const version = header ? ctx.versions.get(header.legiarti) : undefined
        if (!header || !version) {
          unmapped.push({ ...where, reason: header ? 'article_absent_de_la_base' : 'aucun_titre_LEGIARTI' })
          continue
        }
        if (options.only && !options.only.has(version.id)) continue
        if (options.codes && !options.codes.has(version.code)) continue
        const candidate = buildCandidate(
          ctx,
          result,
          record.scope ?? '',
          error,
          header,
          kind,
          meta,
          asOfByText.get(version.textId) ?? '',
        )
        // Deux erreurs aux positions différentes mais au même code donnent la même empreinte : on garde
        // la première dans l'ordre déterministe (fichier, champ, erreurs triées par le harnais).
        const key = candidate.fingerprintParts.join('\u0000')
        if (seen.has(key)) continue
        seen.add(key)
        candidates.push(candidate)
      }
    }
  }
  return {
    candidates,
    stats,
    incomplete: [
      ...new Set(
        run.results
          .filter(
            (r) =>
              !r.records.some((x) => x.status === 'fin') ||
              r.records.some(
                (x) =>
                  x.status === 'echec' || x.status === 'scope_introuvable' || Boolean(x.stats?.generation),
              ),
          )
          .flatMap((r) => articleHeaders(r.source).map((h) => h.legiarti)),
      ),
    ].sort(),
    notes: {
      erreurs_hors_conflit_vide: others,
      traductions_non_executees: failures,
      erreurs_sans_article: unmapped,
    },
  }
}

function buildCandidate(
  ctx: SweepContext,
  result: FileResult,
  scope: string,
  error: FuzzError,
  header: ArticleHeader,
  kind: (typeof FINDING_KINDS)[keyof typeof FINDING_KINDS],
  meta: CatalaMeta,
  asOf: string,
): Candidate {
  const version = ctx.versions.get(header.legiarti)
  if (!version) throw new Error(`Version absente : ${header.legiarti}`)
  const code = excerpt(result.source, error)
  const lines = error.positions.map((p) => p.line).join(', ')
  const what =
    kind.type === 'CONFLIT'
      ? "deux règles applicables en même temps sans qu'aucune ne soit une exception de l'autre (erreur Catala de conflit)"
      : 'aucune règle applicable (erreur Catala de cas non couvert)'
  const proof = {
    method: meta.method,
    reading:
      "Entrées générées depuis les types de l'interface et les constantes du code, graine fixe. Les entrées qui violent une assertion ne portant que sur les entrées sont écartées avant le calcul. Lignes numérotées à partir de 1 dans le fichier du corpus.",
    projection_date: asOf,
    source: { ...versionRef(version), text_sha256: version.textSha256 },
    translation: {
      file: `corpus/${result.file}`,
      sha256: result.sha256,
      article_title: header.title,
      scope,
    },
    error: {
      catala: error.kind,
      positions: error.positions,
      code,
      input: error.input,
      occurrences: error.count,
    },
    pinned: {
      catala_image_digest: meta.imageDigest,
      harness_sha256: meta.harnessSha256,
      samples: meta.samples,
      seed: meta.seed,
    },
    urls: { source: legifranceArticleUrl(version.id) },
  }
  return {
    type: kind.type,
    subtype: kind.subtype,
    fingerprintParts: ['catala-defauts', version.id, scope, error.kind, ...code],
    claim: `La traduction Catala de l'article ${version.num ?? '(sans numéro)'} du ${version.code} (${version.id}, corpus/${result.file}, champ d'application ${scope}, ligne ${lines}) trouve ${what} pour l'entrée consignée dans le certificat.`,
    legalUnits: [legalUnit(version)],
    sourceId: version.id,
    proof,
  }
}
