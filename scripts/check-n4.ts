#!/usr/bin/env bun
/**
 * Contrôle N4 Éprouvé (`corpus/redteam/<module>.yaml`) :
 * Vérifie les trois critères cumulatifs d'AGENTS.md §4.1 :
 * 1. Différentiel sur >= 10 000 entrées (dont seuils ± 1 €), 0 divergence non expliquée.
 * 2. Score de mutation >= 80 %.
 * 3. Fenêtre de red team ouverte >= 7 jours sans contre-exemple accepté.
 *
 * Tant que la fenêtre de 7 jours n'est pas écoulée, l'article reste N3 et le script
 * renvoie le dossier en `pendingRedteam` (avec date d'échéance) pour traçabilité.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

interface N4Objection {
  target: string
  claim: string
  cites: string
  failing_input: Record<string, unknown>
  proposed_fix: string
}

export interface N4Manifest {
  id: string
  module: string
  legal_units: string[]
  differential_report: string
  mutation_report: string
  redteam_opened_at: string
  accepted_counterexamples: unknown[]
  objection?: N4Objection
}

export interface N4ArticleStatus {
  legiarti: string
  manifestId: string
  differentialCases: number
  unexplainedDivergences: number
  mutationScorePct: number
  redteamOpenedAt: string
  redteamEligibleAt: string
  elapsedDays: number
  acceptedCounterexamples: number
  eligible: boolean
}

export interface N4CheckResult {
  ok: boolean
  errors: string[]
  eligibleN4: N4ArticleStatus[]
  pendingN4: N4ArticleStatus[]
  contestedN4: {
    legiarti: string
    manifestId: string
    objection?: N4Objection
    acceptedCounterexamples: number
  }[]
}

export function n4ContestFlags(currentFlags: string[], hadN4ContestFlag: boolean, contested: boolean) {
  const hasContestFlag = currentFlags.includes('contested')
  if (contested) {
    return {
      flags: hasContestFlag ? currentFlags : [...currentFlags, 'contested'],
      addedByN4: hadN4ContestFlag || !hasContestFlag,
    }
  }
  return {
    flags: hadN4ContestFlag ? currentFlags.filter((flag) => flag !== 'contested') : currentFlags,
    addedByN4: false,
  }
}

export function contestReason({ objection, acceptedCounterexamples }: N4CheckResult['contestedN4'][number]) {
  return (
    objection?.claim ??
    (acceptedCounterexamples === 1
      ? '1 contre-exemple accepté'
      : `${acceptedCounterexamples} contre-exemples acceptés`)
  )
}

const MIN_DIFFERENTIAL_CASES = 10_000
const MIN_MUTATION_PCT = 80
const MIN_REDTEAM_DAYS = 7

export function runN4Checks(workdir = 'corpus', now = new Date(), onlyRel?: string): N4CheckResult {
  const errors: string[] = []
  const eligibleN4: N4ArticleStatus[] = []
  const pendingN4: N4ArticleStatus[] = []
  const contestedN4: N4CheckResult['contestedN4'] = []
  const assigned = new Set<string>()

  const manifests = onlyRel
    ? [onlyRel]
    : Array.from(new Bun.Glob('redteam/*.yaml').scanSync({ cwd: workdir })).sort()
  for (const rel of manifests) {
    const full = join(workdir, rel)
    let raw: unknown
    try {
      raw = Bun.YAML.parse(readFileSync(full, 'utf8'))
    } catch (e) {
      errors.push(`${rel} : YAML illisible (${e instanceof Error ? e.message : String(e)})`)
      continue
    }
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      errors.push(`${rel} : un objet YAML est attendu.`)
      continue
    }
    const m = raw as Partial<N4Manifest>
    if (
      !m.id ||
      !m.module ||
      !Array.isArray(m.legal_units) ||
      m.legal_units.length === 0 ||
      !m.legal_units.every((id) => typeof id === 'string' && /^LEGIARTI\d{12}$/.test(id))
    ) {
      errors.push(`${rel} : champs id, module et legal_units obligatoires.`)
      continue
    }
    if (!m.differential_report || !existsSync(m.differential_report)) {
      errors.push(`${rel} : differential_report introuvable (${m.differential_report ?? 'absent'}).`)
      continue
    }
    if (!m.mutation_report || !existsSync(m.mutation_report)) {
      errors.push(`${rel} : mutation_report introuvable (${m.mutation_report ?? 'absent'}).`)
      continue
    }
    const openedMs = Date.parse(String(m.redteam_opened_at ?? ''))
    if (!Number.isFinite(openedMs)) {
      errors.push(`${rel} : redteam_opened_at doit être une date ISO-8601 valide.`)
      continue
    }

    if (
      new Set(m.legal_units).size !== m.legal_units.length ||
      m.legal_units.some((id) => assigned.has(id))
    ) {
      errors.push(`${rel} : un article ne peut figurer que dans un seul dossier N4.`)
      continue
    }
    for (const id of m.legal_units) assigned.add(id)

    if (m.accepted_counterexamples !== undefined && !Array.isArray(m.accepted_counterexamples)) {
      errors.push(`${rel} : accepted_counterexamples doit être une liste.`)
      continue
    }
    const acceptedCounterexamples = m.accepted_counterexamples?.length ?? 0

    if (m.objection !== undefined) {
      const o = m.objection
      if (
        !o ||
        ![o.target, o.claim, o.cites, o.proposed_fix].every((v) => typeof v === 'string' && v.trim()) ||
        !o.failing_input ||
        typeof o.failing_input !== 'object' ||
        Array.isArray(o.failing_input)
      ) {
        errors.push(`${rel} : objection incomplète.`)
        continue
      }
    }
    // Une contestation gèle l’article même si les rapports ne permettent plus sa promotion.
    if (m.objection || acceptedCounterexamples > 0) {
      for (const legiarti of m.legal_units) {
        contestedN4.push({
          legiarti,
          manifestId: m.id,
          ...(m.objection ? { objection: m.objection } : {}),
          acceptedCounterexamples,
        })
      }
      continue
    }

    const diff = JSON.parse(readFileSync(m.differential_report, 'utf8')) as {
      independent?: unknown
      totalCases?: unknown
      thresholdCasesIncluded?: unknown
      thresholdsTested?: unknown
      unexplainedDivergences?: unknown
    }
    const mut = JSON.parse(readFileSync(m.mutation_report, 'utf8')) as {
      killScorePct?: unknown
    }

    if (diff.independent === false) {
      errors.push(`${rel} : differential_report indique une comparaison sans implémentation indépendante.`)
      continue
    }
    if (
      typeof diff.totalCases !== 'number' ||
      !Number.isInteger(diff.totalCases) ||
      diff.totalCases < MIN_DIFFERENTIAL_CASES
    ) {
      errors.push(
        `${rel} : differential_report doit couvrir >= ${MIN_DIFFERENTIAL_CASES} cas (${String(diff.totalCases ?? 'absent')} trouvé).`,
      )
      continue
    }
    if (
      typeof diff.thresholdCasesIncluded !== 'number' ||
      !Number.isInteger(diff.thresholdCasesIncluded) ||
      diff.thresholdCasesIncluded <= 0
    ) {
      errors.push(
        `${rel} : differential_report doit inclure des cas aux seuils/bornes (entier thresholdCasesIncluded > 0).`,
      )
      continue
    }
    if (
      diff.thresholdsTested !== undefined &&
      (!Array.isArray(diff.thresholdsTested) ||
        diff.thresholdsTested.length === 0 ||
        !diff.thresholdsTested.every((t) => typeof t === 'string' && t.trim().length > 0))
    ) {
      errors.push(
        `${rel} : differential_report.thresholdsTested doit être une liste non vide de descriptions de seuils/bornes.`,
      )
      continue
    }
    if (
      typeof diff.unexplainedDivergences !== 'number' ||
      !Number.isInteger(diff.unexplainedDivergences) ||
      diff.unexplainedDivergences !== 0
    ) {
      errors.push(
        `${rel} : differential_report présente ${String(diff.unexplainedDivergences ?? 'absent')} divergence(s) non expliquée(s).`,
      )
      continue
    }
    if (
      typeof mut.killScorePct !== 'number' ||
      !Number.isFinite(mut.killScorePct) ||
      mut.killScorePct < MIN_MUTATION_PCT
    ) {
      errors.push(
        `${rel} : mutation_report sous le seuil N4 (${String(mut.killScorePct ?? 'absent')} % < ${MIN_MUTATION_PCT} %).`,
      )
      continue
    }

    const differentialCases = diff.totalCases
    const unexplainedDivergences = diff.unexplainedDivergences
    const mutationScorePct = mut.killScorePct

    const elapsedDays = Math.max(0, (now.getTime() - openedMs) / (1000 * 60 * 60 * 24))
    const eligibleAt = new Date(openedMs + MIN_REDTEAM_DAYS * 24 * 60 * 60 * 1000).toISOString()

    const eligible = elapsedDays >= MIN_REDTEAM_DAYS

    for (const legiarti of m.legal_units) {
      const entry: N4ArticleStatus = {
        legiarti,
        manifestId: m.id,
        differentialCases,
        unexplainedDivergences,
        mutationScorePct,
        redteamOpenedAt: new Date(openedMs).toISOString(),
        redteamEligibleAt: eligibleAt,
        elapsedDays: Math.round(elapsedDays * 100) / 100,
        acceptedCounterexamples,
        eligible,
      }
      if (eligible) {
        eligibleN4.push(entry)
      } else {
        pendingN4.push(entry)
      }
    }
  }

  return { ok: errors.length === 0, errors, eligibleN4, pendingN4, contestedN4 }
}

if (import.meta.main) {
  const res = runN4Checks('corpus')
  if (!res.ok) {
    for (const err of res.errors) console.error(`[N4 ECHEC] ${err}`)
    process.exit(1)
  }
  console.log(
    `[N4 OK] ${res.eligibleN4.length} article(s) éligibles N4 Éprouvé, ${res.pendingN4.length} en fenêtre red team 7 j.`,
  )
  for (const a of res.contestedN4) {
    console.log(`  - ${a.legiarti} [CONTESTÉ] : ${contestReason(a)}`)
  }
  for (const a of res.eligibleN4) {
    console.log(
      `  - ${a.legiarti} [ELIGIBLE N4] : ${a.differentialCases} cas (0 div.), mutation ${a.mutationScorePct} %, red team ${a.elapsedDays} j`,
    )
  }
  for (const a of res.pendingN4) {
    console.log(
      `  - ${a.legiarti} [RED TEAM EN COURS] : ${a.differentialCases} cas (0 div.), mutation ${a.mutationScorePct} %, ${a.elapsedDays}/7 j (échéance ${a.redteamEligibleAt})`,
    )
  }
}
