/** Mesures par profil déclaré et travail réellement demandé, sans confondre compilation et jugement de fond. */
import { reasoningLevel } from '@bugdeloi/core/work-profile'
import { sql } from 'drizzle-orm'
import { MODEL_PATTERN } from '#lib/agent-stats.ts'
import {
  type HistoryRow,
  type PerformanceRow,
  type RoutingRow,
  WORK_CATEGORY_IDS,
  type WorkCategory,
} from '#lib/model-stats.ts'

// L'étape "approbation" recopie le travail de l'auteur : c'est une action du critique/testeur, pas un second texte
// rédigé par l'auteur. Les anciens dépôts ont un profil/contrat/cycle inconnu, jamais deviné d'après le modèle.
const COHORT = sql`
  brut as (
    select *,
      coalesce(telemetry->>'reasoning', 'unknown') as reasoning,
      coalesce(telemetry->>'contract', '') as contrat,
      coalesce(telemetry->>'cycle', '') as cycle,
      case when step = 'approbation' then reviewer_family else family end as actor_family,
      case when step = 'approbation' then reviewer_model else model end as actor_model,
      case
        when jsonb_typeof(telemetry->'costMicros') = 'number'
          then case when (telemetry->>'costMicros')::numeric between 0 and 1000000000
            then (telemetry->>'costMicros')::numeric / 1000000 end
      end as cost_usd,
      case
        when step = 'approbation' then case when role = 'translate' then 'tests' else 'validation' end
        when role = 'translate' then
          case step when 'tests' then 'tests' when 'arbitrage' then 'arbitrage'
            when 'correction' then 'correction_traduction'
            else case when telemetry->>'rework' = 'true' then 'correction_traduction' else 'traduction' end end
        when step = 'tri' or telemetry->>'classified' = 'true' then 'classement'
        when step = 'critique' then 'critique'
        when step in ('correction', 'revision') then 'correction'
        else 'redaction'
      end as category,
      md5(form::text) as form_hash,
      md5(coalesce((form->'internes')::text, '[]') || coalesce((form->'regles')::text, '[]') ||
        coalesce(nullif(form->'assertions', '[]')::text, '')) as program_hash
    from work_submission where step is not null and role in ('analyst', 'translate')
  ),
  suivis as (
    select *,
      lead(step) over suite as next_step,
      lead(status) over suite as next_status,
      lead(family) over suite as next_family,
      lead(model) over suite as next_model,
      lead(form_hash) over suite as next_form,
      lead(program_hash) over suite as next_program,
      lead(step, 2) over suite as step_2,
      lead(status, 2) over suite as status_2,
      lead(program_hash, 2) over suite as program_2,
      lag(step, 2) over suite as previous_step_2,
      lag(program_hash, 2) over suite as previous_program_2,
      bool_or(status in ('integree', 'refusee')) over suite_finale as terminal_suivant
    from brut
    window suite as (partition by task_id, text_sha256, contrat, cycle order by id),
      suite_finale as (partition by task_id, text_sha256, contrat, cycle order by id rows between current row and unbounded following)
  ),
  avec_verdict as (
    select *,
      case
        -- Le test seul n'a pas de jugement indépendant du test. Le classement partiel non plus.
        when category = 'tests' or step = 'tri' then null
        -- L'arbitrage qui n'a changé que les essais ne devient pas un nouveau programme jugé.
        when role = 'translate' and step = 'arbitrage' and previous_step_2 = 'traduction'
          and program_hash = previous_program_2 then null
        when status in ('integree', 'refusee') then status = 'integree'
        -- Une approbation conserve les auteurs mais peut ajouter une mention au contenu ou des tests.
        -- Vérifier la forme de la fiche (ou le programme) ainsi que l'auteur dans le même cycle.
        when status = 'ecartee' and next_step = 'approbation' and family = next_family and model = next_model
          and (case when role = 'translate' then program_hash = next_program else form_hash = next_form end)
          and next_status in ('integree', 'refusee') then next_status = 'integree'
        -- Un critique a changé la fiche avant le verdict final : le texte initial n'a pas été gardé.
        -- Une simple double lecture historique ou une annulation (texte/contrat changé) n'est pas un jugement.
        when role = 'analyst' and status = 'ecartee' and next_step = 'critique'
          and form_hash <> next_form and next_family <> family and terminal_suivant then false
        when role = 'translate' and step = 'traduction' and status = 'ecartee'
          and next_step = 'tests' and step_2 = 'arbitrage' and status_2 in ('integree', 'refusee')
          then program_hash = program_2 and status_2 = 'integree'
      end as kept
    from suivis
    where actor_family is not null and actor_model is not null
  ),
  episodes as (
    select id, '' as tie, task_id, text_sha256, contrat, cycle, actor_family, actor_model, reasoning,
      category, started_at, created_at, cost_usd, refusals, step, kept
    from avec_verdict
    union all
    select null, digest, 'prop:' || article, hash, abstention, '', family, model,
      coalesce(telemetry->>'reasoning', 'unknown'), 'proposition', started_at, submitted_at,
      case when jsonb_typeof(telemetry->'costMicros') = 'number'
        then case when (telemetry->>'costMicros')::numeric between 0 and 1000000000
          then (telemetry->>'costMicros')::numeric / 1000000 end end,
      attempts, 'proposition', null
    from kernel_proposal
    where submitted_at is not null and form is not null and outcome in ('aucune', 'hypothèse')
  ),
  cohortes as (
    select *,
      (created_at at time zone 'UTC')::date as period,
      case when category in ('critique', 'validation') then 'relecture' else category end as routage,
      case when started_at < created_at then extract(epoch from created_at - started_at) end as duree,
      row_number() over (
        partition by task_id, text_sha256, contrat, cycle, actor_family, actor_model, reasoning, category
        order by (kept is not null) desc, created_at, id, tie
      ) as rang,
      row_number() over (
        partition by task_id, text_sha256, contrat, cycle, actor_family, actor_model, reasoning,
          case when category in ('critique', 'validation') then 'relecture' else category end
        order by (kept is not null) desc, created_at, id, tie
      ) as rang_routage
    from episodes
  ),
  mesure as (
    select *,
      -- Un seul premier résultat jugé par tâche/version/profil/catégorie.
      rang = 1 and kept is not null as judged,
      rang = 1 and kept is true as retained
    from cohortes
  )
`

const AGGREGATE = sql`
  count(*) as deposits,
  count(*) filter (where refusals = 0 and (step <> 'approbation' or duree is not null)) as clean,
  count(*) filter (where step <> 'approbation' or duree is not null) as sent,
  count(*) filter (where judged) as judged,
  count(*) filter (where retained) as kept,
  percentile_cont(0.5) within group (order by duree) as median_seconds,
  count(duree) as timed,
  max(created_at) as last_at,
  avg(cost_usd) as cost_usd,
  count(cost_usd) as cost_sample,
  count(cost_usd) filter (where judged) as cost_judged,
  count(cost_usd) filter (where retained) as cost_kept,
  avg(cost_usd) filter (where judged) as cost_judged_usd,
  count(duree) filter (where judged) as judged_timed,
  count(duree) filter (where retained) as judged_timed_kept,
  percentile_cont(0.5) within group (order by duree) filter (where judged) as judged_median_seconds
`

export const performanceQuery = sql`with ${COHORT}
  select actor_family, actor_model, reasoning, category, period::text, ${AGGREGATE}
  from mesure
  group by grouping sets (
    (actor_family, actor_model, reasoning, category),
    (actor_family, actor_model, reasoning, category, period)
  )
  having grouping(period) = 1 or period >= (now() at time zone 'UTC')::date - 89`

export const routingQuery = sql`with ${COHORT}
  select actor_family, actor_model, reasoning, routage,
    count(*) filter (where rang_routage = 1 and kept is not null) as judged,
    count(*) filter (where rang_routage = 1 and kept is true) as kept
  from cohortes
  group by actor_family, actor_model, reasoning, routage`

type Ligne = Record<string, unknown>
const n = (v: unknown) => Number(v ?? 0)
const numberOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v))
const profile = (v: Ligne) => ({
  family: String(v.actor_family),
  model: String(v.actor_model),
  reasoning: reasoningLevel(v.reasoning),
})
const modelOk = (v: Ligne) => MODEL_PATTERN.test(String(v.actor_model))

export function performanceRows(lignes: Ligne[]): { performance: PerformanceRow[]; history: HistoryRow[] } {
  const performance: PerformanceRow[] = []
  const history: HistoryRow[] = []
  for (const v of lignes) {
    if (!modelOk(v) || !WORK_CATEGORY_IDS.includes(v.category as WorkCategory)) continue
    const row: PerformanceRow = {
      ...profile(v),
      group: v.category as WorkCategory,
      deposits: n(v.deposits),
      clean: n(v.clean),
      sent: n(v.sent),
      judged: n(v.judged),
      kept: n(v.kept),
      medianSeconds: numberOrNull(v.median_seconds),
      timed: n(v.timed),
      lastAt: new Date(String(v.last_at)).toISOString(),
      costUsd: numberOrNull(v.cost_usd),
      costSample: n(v.cost_sample),
      costSource: n(v.cost_sample) > 0 ? 'reported' : 'unknown',
      costJudged: n(v.cost_judged),
      costKept: n(v.cost_kept),
      costJudgedUsd: numberOrNull(v.cost_judged_usd),
      judgedTimed: n(v.judged_timed),
      judgedTimedKept: n(v.judged_timed_kept),
      judgedMedianSeconds: numberOrNull(v.judged_median_seconds),
    }
    if (v.period != null) history.push({ ...row, period: String(v.period) })
    else performance.push(row)
  }
  return { performance, history }
}

export function routingRows(lignes: Ligne[]): RoutingRow[] {
  return lignes.filter(modelOk).map((v) => ({
    ...profile(v),
    group: v.routage as RoutingRow['group'],
    judged: n(v.judged),
    kept: n(v.kept),
  }))
}
