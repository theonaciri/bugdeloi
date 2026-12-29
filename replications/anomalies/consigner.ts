#!/usr/bin/env bun
/**
 * Consigne les 21 dossiers de `replications/anomalies/` dans `finding.certificate.independent_reproduction`
 * sur le modèle de `replications/c0.2-dila-xml/run.ts` (AGENTS.md / docs/agents/preuves.md §4.4).
 *
 *   bun replications/anomalies/consigner.ts            # mode à blanc (base en lecture seule)
 *   bun replications/anomalies/consigner.ts --apply    # écrit en une seule transaction (idempotent)
 */
import { createSql } from '@bugdeloi/db'

export const CHECKER = 'anomalies@1'
export const AGENT = 'google/gemini-helium'
export const SOURCE = 'dila/legi-xml'
const HERE = import.meta.dir

export type Verdict = 'confirmé' | 'infirmé' | 'indéterminé'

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

const DASH_NORM_RE = /[‐-―−]/g
const HTML_TAG_RE = /<[^>]+>/g
const WS_RE = /\s+/g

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

function sha256Hex(text: string): string {
  return new Bun.CryptoHasher('sha256').update(text).digest('hex')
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
  status: string
  action: 'reproduce' | 'annotate_only' | 'skip_already_done' | 'skip_status'
  reproduction?: IndependentReproduction
}

/** Charge et valide tous les dossiers `F-*` via `schema.py` (aucune dépendance YAML externe). */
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
  return JSON.parse(proc.stdout.toString()) as Dossier[]
}

function currentCommit(): string {
  const proc = Bun.spawnSync(['git', 'rev-parse', 'HEAD'])
  if (proc.exitCode !== 0) throw new Error('Impossible de lire le commit Git courant.')
  return proc.stdout.toString().trim()
}

/**
 * Vérifie que la ligne en base correspond exactement au dossier : même identifiant,
 * même énoncé publié (`claim`), mêmes articles et empreintes de texte dans la preuve.
 */
export function verifyMatch(
  row: FindingRow,
  dossier: Dossier,
  articlesById: ReadonlyMap<string, ArticleTextRow> = new Map(),
): string[] {
  const errors: string[] = []
  if (row.id !== dossier.id) errors.push(`id divergent : base=${row.id} vs dossier=${dossier.id}`)
  if (row.claim.trim() !== dossier.claim_publie.trim()) {
    errors.push(`claim divergent pour ${dossier.id}`)
  }
  const proof = (row.certificate.proof ?? {}) as Record<string, unknown>
  const byId = new Map(dossier.sources_officielles.map((s) => [s.legiarti, s]))
  for (const role of ['source', 'target', 'target_last', 'projected_target', 'target_initial'] as const) {
    const ref = proof[role]
    if (!ref || typeof ref !== 'object' || Array.isArray(ref)) continue
    const rec = ref as Record<string, unknown>
    const legiarti = rec.id
    if (typeof legiarti !== 'string') continue
    const src = byId.get(legiarti)
    if (!src) {
      errors.push(`${dossier.id} : ${role}=${legiarti} absent de sources_officielles`)
      continue
    }
    if (
      typeof rec.text_sha256 === 'string' &&
      rec.text_sha256 !== src.text_sha256 &&
      !isDashOnlyTextMatch(rec.text_sha256, src.text_sha256, articlesById.get(legiarti))
    ) {
      errors.push(`${dossier.id} : text_sha256 divergent sur ${role}=${legiarti}`)
    }
    if (typeof rec.etat === 'string' && rec.etat !== src.etat) {
      errors.push(`${dossier.id} : état divergent sur ${role}=${legiarti} (${rec.etat} vs ${src.etat})`)
    }
    if (typeof rec.date_debut === 'string' && rec.date_debut !== src.date_debut) {
      errors.push(`${dossier.id} : date_debut divergente sur ${role}=${legiarti}`)
    }
    if (typeof rec.date_fin === 'string' && rec.date_fin !== src.date_fin) {
      errors.push(`${dossier.id} : date_fin divergente sur ${role}=${legiarti}`)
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
): IndependentReproduction {
  let verdict: Verdict
  let reason: string
  if (dossier.id === 'F-2026-2404' || dossier.verification === 'seuil_61_euros') {
    verdict = 'indéterminé'
    reason =
      "Notre vérification indépendante recalcule uniquement l'impôt sur le revenu à partir du revenu net imposable, et non toute la chaîne de paie (cotisations et frais professionnels). La baisse de 61,21 € observée avec arrondi intermédiaire n'est donc pas rejouée de bout en bout."
  } else if (dossier.conclusion === 'reproduit') {
    verdict = 'confirmé'
    reason = dossier.motif_conclusion
  } else if (dossier.conclusion === 'réfuté') {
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
    if (Object.hasOwn(row.certificate, 'independent_reproduction')) {
      entries.push({ id: d.id, status: row.status, action: 'skip_already_done' })
      continue
    }
    if (row.status !== 'candidate') {
      entries.push({ id: d.id, status: row.status, action: 'skip_status' })
      continue
    }
    const errs = verifyMatch(row, d, articlesById)
    if (errs.length > 0) {
      mismatchErrors.push(...errs)
      continue
    }
    const reproduction = buildReproduction(d, checkedAt, commit)
    entries.push({
      id: d.id,
      status: row.status,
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
  commit?: string
  checkedAt?: string
}) {
  const dossiers = loadDossiers(options.dossiersDir)
  const ids = dossiers.map((d) => d.id)
  const checkedAt = options.checkedAt ?? new Date().toISOString()
  const commit = options.commit ?? currentCommit()
  const sql = createSql(options.databaseUrl, { max: 2 })
  const articleIds = [...new Set(dossiers.flatMap((d) => d.sources_officielles.map((s) => s.legiarti)))]
  try {
    if (!options.apply) {
      const { entries, mismatchErrors } = await sql.begin('read only', async (tx) => {
        const rows = (await tx`
          select id, status, detector, claim, certificate
            from finding
           where id = any(${ids})
           order by id`) as unknown as FindingRow[]
        const articles = (await tx`
          select id, content_html, content_text
            from legal_article
           where id = any(${articleIds})`) as unknown as ArticleTextRow[]
        return planConsignation(rows, dossiers, checkedAt, commit, new Map(articles.map((a) => [a.id, a])))
      })
      const totals = { confirmé: 0, infirmé: 0, indéterminé: 0 }
      const actions = { reproduce: 0, annotate_only: 0, skip_already_done: 0, skip_status: 0 }
      for (const e of entries) {
        actions[e.action]++
        if (e.reproduction) totals[e.reproduction.verdict]++
      }
      return { applied: false, commit, checkedAt, totals, actions, mismatchErrors, entries }
    }

    const applied = { reproduced: 0, annotated_only: 0, skipped_already_done: 0, skipped_status: 0 }
    const totals = { confirmé: 0, infirmé: 0, indéterminé: 0 }
    await sql.begin(async (tx) => {
      const rows = (await tx`
        select id, status, detector, claim, certificate
          from finding
         where id = any(${ids})
         order by id`) as unknown as FindingRow[]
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
        totals[e.reproduction.verdict]++
        if (e.action === 'reproduce') {
          const n = await tx`
            update finding
               set certificate = certificate || jsonb_build_object('independent_reproduction', ${tx.json(e.reproduction as unknown as Record<string, unknown>)}::jsonb),
                   status = 'reproduced'
             where id = ${e.id} and status = 'candidate'
               and not certificate ? 'independent_reproduction'`
          if (n.count > 0) {
            await tx`insert into event (type, actor, subject) values ('finding.reproduced', ${AGENT}, ${e.id})`
            applied.reproduced += n.count
          }
        } else {
          const n = await tx`
            update finding
               set certificate = certificate || jsonb_build_object('independent_reproduction', ${tx.json(e.reproduction as unknown as Record<string, unknown>)}::jsonb)
             where id = ${e.id} and status = 'candidate'
               and not certificate ? 'independent_reproduction'`
          applied.annotated_only += n.count
        }
      }
      const digest = new Bun.CryptoHasher('sha256')
        .update(
          JSON.stringify(entries.filter((e) => e.reproduction).map((e) => [e.id, e.reproduction?.verdict])),
        )
        .digest('hex')
      const subject = `anomalies:${digest}`
      const already =
        await tx`select 1 from event where type = 'reproduction.finished' and subject = ${subject} limit 1`
      if (already.length === 0 && applied.reproduced + applied.annotated_only > 0) {
        await tx`insert into event (type, actor, subject, payload)
                 values ('reproduction.finished', ${AGENT}, ${subject}, ${tx.json(totals)})`
      }
    })
    return { applied: true, commit, checkedAt, totals, counts: applied }
  } finally {
    await sql.end({ timeout: 5 })
  }
}

if (import.meta.main) {
  const apply = process.argv.includes('--apply')
  const result = await runConsignation({ apply })
  console.log(JSON.stringify(result, null, 2))
  if (!apply && result.mismatchErrors && result.mismatchErrors.length > 0) {
    process.exitCode = 1
  }
}
