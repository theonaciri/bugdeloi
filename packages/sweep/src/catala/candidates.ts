/**
 * Conversion des résultats du harnais en candidats CONFLIT, VIDE et FALAISE (discontinuité locale,
 * avec la force de l'indice). Fonction pure : testée sans
 * sandbox. Les autres erreurs Catala (division par zéro, date invalide…) ne sont pas des findings :
 * elles vont dans les notes du balayage, comme les fichiers que le harnais n'a pas pu exécuter.
 */
import type { FindingSignal } from '@bugdeloi/core/findings'
import { legifranceArticleUrl } from '@bugdeloi/core/legi'
import { legalUnit, versionRef } from '../certificate.ts'
import type { Candidate, ScanOptions, ScanResult, SweepContext, Version } from '../types.ts'
import type { FileResult, FuzzCliff, FuzzError, FuzzRun } from './fuzz.ts'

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
  // Fichiers dont une falaise n'a pas pu être rattachée à un article.
  const unattributed = new Set<string>()
  const stats = {
    traductions: 0,
    traductions_en_cache: 0,
    champs_executes: 0,
    appels: 0,
    entrees_ecartees_par_assertion: 0,
    echecs: 0,
    echecs_de_sonde: 0,
    erreurs_par_type: {} as Record<string, number>,
    falaises_par_signal: {} as Record<string, number>,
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
      // Échec inattendu de la sonde de falaise : compté et listé, la traduction est incomplète.
      if (Number(record.stats?.sonde_echecs ?? 0) > 0) {
        stats.echecs_de_sonde += Number(record.stats?.sonde_echecs)
        failures.push({
          file: result.file,
          scope: record.scope,
          status: 'sonde',
          occurrences: Number(record.stats?.sonde_echecs),
          error: String(record.stats?.sonde_exemple ?? `${record.stats?.sonde_echecs} échec(s) de sonde`),
        })
      }
      for (const cliff of record.cliffs ?? []) {
        const header = cliffArticle(headers, result.source, cliff.output_field)
        const version = header ? ctx.versions.get(header.legiarti) : undefined
        if (!header || !version) {
          unmapped.push({ file: result.file, scope: record.scope, kind: 'falaise', cliff })
          unattributed.add(result.file)
          continue
        }
        if (options.only && !options.only.has(version.id)) continue
        if (options.codes && !options.codes.has(version.code)) continue
        const candidate = buildCliffCandidate(
          result,
          record.scope ?? '',
          cliff,
          header,
          version,
          meta,
          asOfByText.get(version.textId) ?? '',
        )
        stats.falaises_par_signal[candidate.signal ?? 'faible'] =
          (stats.falaises_par_signal[candidate.signal ?? 'faible'] ?? 0) + 1
        candidates.push(candidate)
      }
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
  const incomplete = [
    ...new Set(
      run.results
        .filter(
          (r) =>
            !r.records.some((x) => x.status === 'fin') ||
            r.records.some(
              (x) =>
                x.status === 'echec' ||
                x.status === 'scope_introuvable' ||
                // Aucun champ hors `#[test]` : rien n'a été exécuté, la source n'est pas couverte.
                x.status === 'aucun_champ' ||
                Boolean(x.stats?.generation) ||
                // La sonde de falaise a échoué hors erreur Catala : une falaise existante a pu échapper.
                Number(x.stats?.sonde_echecs ?? 0) > 0,
            ),
        )
        .flatMap((r) => articleHeaders(r.source).map((h) => h.legiarti))
        // Une source absente de la base n'est jamais rattachée à un candidat : la réconciliation ne
        // doit pas conclure à sa disparition.
        .concat(
          run.results
            .flatMap((r) => articleHeaders(r.source).map((h) => h.legiarti))
            .filter((id) => !ctx.versions.has(id)),
        )
        // Une falaise non rattachée (définitions homonymes) n'est pas une falaise disparue : les
        // articles du fichier ne sont pas réconciliés, et leurs falaises déjà écrites restent actives.
        .concat(
          run.results
            .filter((r) => unattributed.has(r.file))
            .flatMap((r) => articleHeaders(r.source).map((h) => h.legiarti)),
        ),
    ),
  ].sort()
  // Sources effectivement exécutées en entier : seule leur disparition vaut correction.
  // Chaque champ exécuté est aussi déclaré (`LEGIARTI#champ`) : un finding dont le champ n'est plus exécuté
  // (devenu `#[test]`, renommé) n'est pas couvert, même si un autre champ de l'article l'est.
  const covered = [
    ...new Set(
      run.results.flatMap((r) => {
        const ids = articleHeaders(r.source).map((h) => h.legiarti)
        // Un champ n'est couvert que si au moins un calcul a abouti : si la garde ou les erreurs ont écarté
        // toutes les entrées, rien n'a été observé, et l'absence d'un finding n'y prouve rien.
        const scopes = r.records
          .filter((x) => x.status === 'ok' && x.scope && Number(x.stats?.sans_erreur ?? 0) > 0)
          .map((x) => x.scope as string)
        return [...ids, ...ids.flatMap((id) => scopes.map((s) => `${id}#${s}`))]
      }),
    ),
  ]
    .filter((key) => !incomplete.includes(key.split('#')[0] as string))
    .sort()
  return {
    candidates,
    stats,
    incomplete,
    covered,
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

/** Ligne (base 1) de la déclaration du champ d'application, pour le rattacher à son article. */
const plain = (name: string) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/**
 * Article qui porte la règle d'une sortie : le titre qui précède la première `définition` de cette sortie.
 * Le nom Python généré perd les accents du nom Catala. Sans définition repérée, ou sans titre avant elle,
 * la falaise reste non rattachée : on ne choisit pas le premier article du fichier par défaut.
 */
export function cliffArticle(
  headers: ArticleHeader[],
  source: string,
  outputField: string,
): ArticleHeader | undefined {
  const target = plain(outputField)
  const owners = new Set<ArticleHeader | undefined>()
  source.split('\n').forEach((l, i) => {
    const m = /^\s*définition\s+([\p{L}\p{N}_.']+)/u.exec(l)
    const name = m?.[1]?.split('.').pop()
    if (name === undefined || plain(name) !== target) return
    let found: ArticleHeader | undefined
    for (const h of headers) if (h.line <= i + 1) found = h
    owners.add(found)
  })
  // Des définitions homonymes sous plusieurs articles : le bon article n'est pas déterminé.
  if (owners.size !== 1) return undefined
  return [...owners][0]
}

export function scopeLine(source: string, scope: string): number {
  const lines = source.split('\n')
  const i = lines.findIndex((l) => new RegExp(`déclaration champ d'application\\s+${scope}\\s*:`).test(l))
  return i >= 0 ? i + 1 : 1
}

const euros = (cents: number) =>
  `${(cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`

/** Force de l'indice d'une falaise locale, selon l'écart provoqué par 1 € d'entrée. */
export function cliffSignal(delta: number): FindingSignal {
  const abs = Math.abs(delta)
  return abs >= 10_000 ? 'fort' : abs >= 1_000 ? 'moyen' : 'faible'
}

function buildCliffCandidate(
  result: FileResult,
  scope: string,
  cliff: FuzzCliff,
  header: ArticleHeader,
  version: Version,
  meta: CatalaMeta,
  asOf: string,
): Candidate {
  const signal = cliffSignal(cliff.delta)
  const proof = {
    method: meta.method,
    reading:
      "Après chaque appel réussi, une entrée argent tirée au sort est augmentée de 1 €, puis de 2 €, et le champ d'application est recalculé. Une sortie argent est relevée quand la variation du premier euro et celle du second diffèrent de plus de 1 € : c'est un saut, et non une pente. L'exemple consigné est celui du plus grand saut. Indice fort à partir de 100 €, moyen à partir de 10 €, faible au-delà de 1 €. Le sens de l'écart pour le revenu disponible n'est pas établi.",
    projection_date: asOf,
    source: { ...versionRef(version), text_sha256: version.textSha256 },
    translation: { file: `corpus/${result.file}`, sha256: result.sha256, article_title: header.title, scope },
    cliff: {
      input_field: cliff.input_field,
      output_field: cliff.output_field,
      input_before_cents: cliff.input_before,
      input_after_cents: cliff.input_before + 100,
      output_before_cents: cliff.output_before,
      output_after_cents: cliff.output_after,
      input_after2_cents: cliff.input_before + 200,
      output_after2_cents: cliff.output_after2,
      jump_cents: cliff.delta,
      occurrences: cliff.count,
      input: cliff.input,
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
    type: 'FALAISE',
    subtype: 'discontinuite_locale',
    signal,
    fingerprintParts: ['catala-falaise', version.id, scope, cliff.input_field, cliff.output_field],
    claim: `Dans la traduction Catala de l'article ${version.num ?? '(sans numéro)'} du ${version.code} (${version.id}, champ d'application ${scope}), quand l'entrée ${cliff.input_field} passe de ${euros(cliff.input_before)} à ${euros(cliff.input_before + 100)}, la sortie ${cliff.output_field} passe de ${euros(cliff.output_before)} à ${euros(cliff.output_after)}, puis à ${euros(cliff.output_after2)} pour ${euros(cliff.input_before + 200)} : l'euro suivant la fait varier de ${euros(cliff.output_after2 - cliff.output_after)}.`,
    legalUnits: [legalUnit(version)],
    sourceId: version.id,
    proof,
  }
}
