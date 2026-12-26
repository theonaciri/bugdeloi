/** Relevé de flux en lecture seule, indépendant des scores et de l'attribution des tâches. */
import { reasoningLevel } from '@bugdeloi/core/work-profile'
import { type Db, DESK_FAMILIES } from '@bugdeloi/db'
import { sql } from 'drizzle-orm'
import { MODEL_PATTERN } from '#lib/agent-stats.ts'
import {
  ALERT_LABELS,
  ALERT_MOTIF_LABELS,
  type AlertKind,
  type AlertKindRow,
  type AlertMotif,
  type BlindRow,
  type CycleRow,
  type FlowStage,
  type FlowStats,
  OBSTACLE_LABELS,
  type ObstacleCategory,
  type ObstacleRow,
  type QueueRow,
  type ThroughputRow,
} from '#lib/work-flow.ts'
import { alreadyTranslatedTask, currentDeskTask, neededDeskTask } from './desk-catalog.ts'

type Row = Record<string, unknown>
const number = (v: unknown) => Number(v ?? 0)
const nullable = (v: unknown) => (v == null ? null : Number(v))
const profile = (r: Row) => ({
  family: DESK_FAMILIES.includes(r.family as (typeof DESK_FAMILIES)[number]) ? String(r.family) : 'inconnu',
  model: typeof r.model === 'string' && MODEL_PATTERN.test(r.model) ? r.model : 'inconnu',
  reasoning: reasoningLevel(r.reasoning),
})

/** Pour une approbation, contexte du dépôt précédent si le contenu et l'auteur concordent.
 * Ne pas remonter à un homonyme plus ancien, ni prendre le raisonnement du bail du relecteur. */
const CONTENT_AUTHOR = sql`
  left join lateral (
    select case when s.family = w.family and s.model = w.model and s.step <> 'approbation'
      and (case when w.role = 'translate' then
        s.form->'regles' = w.form->'regles' and s.form->'internes' = w.form->'internes'
        and coalesce(s.form->'assertions', '[]') = coalesce(w.form->'assertions', '[]')
        else s.form = w.form end)
      then s.telemetry->>'reasoning' end as reasoning
    from work_submission s
    where w.step = 'approbation' and s.task_id = w.task_id and s.id < w.id
      and s.role = w.role and s.text_sha256 = w.text_sha256
      and coalesce(s.telemetry->>'cycle', '') = coalesce(w.telemetry->>'cycle', '')
      and coalesce(s.telemetry->>'contract', '') = coalesce(w.telemetry->>'contract', '')
    order by s.id desc limit 1
  ) auteur on true
`

// L'âge part du dépôt déclencheur, jamais d'une prise/libération qui rajeunit touched_at.
// Les exclusions suivent la famille des dépôts effectivement utilisés dans urgentTask ; les sessions
// déjà utilisées, les abandons, le profil et les quotas restent des contraintes indépendantes.
const QUEUES = sql`
  with ouvertes as (
    select desk_task.id, desk_task.role, desk_task.payload, desk_task.priority,
      coalesce(desk_task.lease_expires_at > now(), false) as leased,
      case when desk_task.role = 'analyst' and priority = 25 then 'critique'
        when desk_task.role = 'translate' and priority = 10 then 'tests'
        when desk_task.role = 'translate' and priority = 20 then 'arbitrage'
        when desk_task.role = 'analyst' and priority = -4 then 'desaccord'
        when desk_task.role = 'translate' and priority = -2 then 'attend_fiche'
        when desk_task.role = 'translate' and priority = -1 then 'obstacle' end as stage
    from desk_task
    where completed_at is null and ${currentDeskTask} and not ${alreadyTranslatedTask}
      and ((${neededDeskTask} and ((role = 'analyst' and priority = 25) or
        (role = 'translate' and priority in (10,20)))) or
        (role = 'analyst' and priority = -4) or (role = 'translate' and priority in (-1,-2)))
  ), suivi as (
    select o.*, w.family, w.model, w.telemetry->>'reasoning' as reasoning,
      case when o.stage = 'arbitrage' then dernier.created_at else w.created_at end as depuis,
      case when o.stage in ('critique','tests') and w.id is not null then
        array(select distinct s.family from work_submission s
          where s.task_id = o.id and
            ((o.stage = 'critique' and s.status = 'a_critiquer') or
             (o.stage = 'tests' and s.status = 'lecture' and
              s.created_at > coalesce((o.payload->'retraduction'->>'depuis')::timestamptz, '-infinity')))
          order by s.family)
      end as exclusions
    from ouvertes o
    left join lateral (
      select * from work_submission s where s.task_id = o.id
        and s.text_sha256 = o.payload->'legal_units'->0->>'text_sha256'
        and ((o.stage in ('critique','desaccord') and s.status = 'a_critiquer') or
          (o.stage in ('tests','arbitrage') and s.status = 'lecture' and s.step = 'traduction'
           and s.created_at > coalesce((o.payload->'retraduction'->>'depuis')::timestamptz, '-infinity')))
      order by s.id desc limit 1
    ) w on true
    left join lateral (
      select s.created_at from work_submission s
      where o.stage = 'arbitrage' and s.task_id = o.id and s.id > w.id
        and s.status = 'lecture' and s.step = 'tests' and s.text_sha256 = w.text_sha256
        and coalesce(s.telemetry->>'contract','') = coalesce(w.telemetry->>'contract','')
        and coalesce(s.telemetry->>'cycle','') = coalesce(w.telemetry->>'cycle','')
      order by s.id desc limit 1
    ) dernier on true
  ), trains as (
    select distinct on (w.task_id) w.role, w.status as stage, w.family, w.model,
      case when w.step = 'approbation' then auteur.reasoning else w.telemetry->>'reasoning' end as reasoning,
      false as leased, w.created_at as depuis, null::text[] as exclusions
    from work_submission w
    ${CONTENT_AUTHOR}
    where w.status in ('retenue','en_pr') and w.role in ('analyst','translate')
    order by w.task_id, w.id desc
  ), mesures as (
    select role, stage, family, model, reasoning, leased, depuis, exclusions from suivi
    union all select role, stage, family, model, reasoning, leased, depuis, exclusions from trains
  )
  select role, stage, family, model, reasoning, exclusions, count(*) as n,
    count(*) filter (where leased) as leased,
    count(*) filter (where depuis <= now() - interval '24 hours') as aged,
    count(*) filter (where depuis <= now()) as timed,
    percentile_cont(0.5) within group (order by extract(epoch from now() - depuis)) filter (where depuis <= now()) as median,
    max(extract(epoch from now() - depuis)) filter (where depuis <= now()) as oldest
  from mesures group by role, stage, family, model, reasoning, exclusions
`

const THROUGHPUT = sql`
  with actions as (
    select case when role = 'analyst' then 'critique'
      when step = 'arbitrage' then 'arbitrage' else 'tests' end as stage,
      case when step = 'approbation' then reviewer_family else family end as family,
      case when step = 'approbation' then reviewer_model else model end as model,
      case when step = 'approbation' and started_at >= created_at then null else telemetry->>'reasoning' end as reasoning,
      created_at as instant
    from work_submission where created_at >= now() - interval '7 days'
      and ((role = 'analyst' and step in ('critique','approbation'))
        or (role = 'translate' and step in ('tests','approbation','arbitrage')))
    union all
    select 'admission', w.family, w.model,
      case when w.step = 'approbation' then auteur.reasoning else w.telemetry->>'reasoning' end,
      w.integrated_at
    from work_submission w ${CONTENT_AUTHOR}
    where w.status = 'integree' and w.integrated_at >= now() - interval '7 days'
  )
  select stage, family, model, reasoning, count(*) filter (where instant >= now() - interval '24 hours') as day,
    count(*) as week from actions group by stage, family, model, reasoning
`

const EPISODES = sql`
  base as (
    select id, task_id, text_sha256, role, step, family, model, telemetry, started_at, created_at, refusals, status,
      coalesce(telemetry->>'cycle', '') as cycle, coalesce(telemetry->>'contract','') as contrat
    from work_submission where role in ('analyst','translate') and step is not null and step <> 'tri'
  ), premier as (
    select distinct on (task_id, text_sha256, contrat, cycle)
      task_id, text_sha256, contrat, cycle, role, family, model, telemetry->>'reasoning' as reasoning,
      refusals, started_at, created_at, id
    from base where step in ('lecture','seconde_lecture','revision','correction','traduction')
    order by task_id, text_sha256, contrat, cycle, id
  ), sort as (
    select distinct on (task_id,text_sha256,contrat,cycle)
      task_id,text_sha256,contrat,cycle,status
    from base order by task_id,text_sha256,contrat,cycle,id desc
  )
`

// Distribution des derniers états enregistrés ; un dépôt refusé peut avoir une tâche de correction encore ouverte.
const CYCLES = sql`with ${EPISODES}
  select p.role, p.family, p.model, p.reasoning, count(*) as started,
    count(*) filter (where p.model <> 'externe' and p.started_at < p.created_at) as sent,
    count(*) filter (where p.model <> 'externe' and p.started_at < p.created_at and p.refusals = 0) as clean,
    count(*) filter (where s.status = 'integree') as admitted,
    count(*) filter (where s.status = 'refusee') as refused,
    count(*) filter (where s.status not in ('integree','refusee')) as other
  from premier p join sort s using(task_id,text_sha256,contrat,cycle)
  group by p.role,p.family,p.model,p.reasoning`

// La présence d'un diagnostic ne suffit pas à attribuer une erreur de droit au traducteur. Le sous-ensemble strict
// conserve TOUS les couples entrées/résultats du testeur dans une version intégrée dont le code (pas la prose) change.
const BLIND = sql`
  with suite as (
    select id, family, model, session, telemetry, form, step,
      lead(id) over w as next_id, lead(id,2) over w as third_id
    from work_submission where role = 'translate' and step is not null
    window w as (partition by task_id,text_sha256,coalesce(telemetry->>'contract',''),coalesce(telemetry->>'cycle','') order by id)
  ), essais as (
    select c.family,c.model,c.telemetry->>'reasoning' as reasoning,
      (t.step = 'approbation' and t.reviewer_family is not null and t.reviewer_family <> c.family
        and t.session <> c.session and c.family = t.family and c.model = t.model
        and c.form->'regles' = t.form->'regles' and c.form->'internes' = t.form->'internes'
        and coalesce(c.form->'assertions', '[]') = coalesce(t.form->'assertions', '[]')
        and jsonb_array_length(case when jsonb_typeof(t.form->'aveugles')='array' then t.form->'aveugles' else '[]'::jsonb end) > 0) as passed,
      (t.step = 'tests' and t.family <> c.family and t.session <> c.session
        and jsonb_array_length(case when jsonb_typeof(t.divergences)='array' then t.divergences else '[]'::jsonb end) > 0) as failed,
      (a.step = 'arbitrage' and a.status = 'integree') as arbitrated,
      (a.step = 'arbitrage' and a.status = 'integree' and
        jsonb_typeof(c.form->'regles') = 'array' and jsonb_typeof(a.form->'regles') = 'array' and
        (c.form->'internes' is distinct from a.form->'internes' or
          coalesce(c.form->'assertions', '[]') is distinct from coalesce(a.form->'assertions', '[]') or
          (select jsonb_agg(x->'code' order by ord) from jsonb_array_elements(case when jsonb_typeof(c.form->'regles')='array' then c.form->'regles' else '[]'::jsonb end) with ordinality r(x,ord)) is distinct from
          (select jsonb_agg(x->'code' order by ord) from jsonb_array_elements(case when jsonb_typeof(a.form->'regles')='array' then a.form->'regles' else '[]'::jsonb end) with ordinality r(x,ord)))
        and jsonb_typeof(t.form->'tests') = 'array' and jsonb_array_length(case when jsonb_typeof(t.form->'tests')='array' then t.form->'tests' else '[]'::jsonb end) > 0
        and jsonb_typeof(a.form->'tests') = 'array'
        and not exists (
          select 1 from jsonb_array_elements(case when jsonb_typeof(t.form->'tests')='array' then t.form->'tests' else '[]'::jsonb end) bt
          where bt->'entrees' is null or bt->'resultats' is null or not exists (
            select 1 from jsonb_array_elements(case when jsonb_typeof(a.form->'tests')='array' then a.form->'tests' else '[]'::jsonb end) at
            where at->'entrees' = bt->'entrees' and at->'resultats' = bt->'resultats'
          )
        )) as cases_kept
    from suite c join work_submission t on t.id = c.next_id
    left join work_submission a on a.id = c.third_id
    where c.step = 'traduction'
  )
  select family,model,reasoning,count(*) filter(where passed) as passed,count(*) filter(where failed) as failed,
    count(*) filter(where failed and arbitrated) as arbitrated,
    count(*) filter(where failed and cases_kept) as retained
  from essais group by family,model,reasoning having bool_or(passed or failed)
`

// Un refus opérationnel est observable, un lien causal entre un signalement et une correction ne l'est pas.
const RETURNS = sql`
  select
    (select count(*) from work_error where code = 'RELECTURE' and source = 'relecture') as reviews,
    (select count(*) from work_error where code = 'CI' and source = 'ci') as ci,
    (select count(*) from work_submission w where w.status = 'integree' and w.role = 'analyst'
      and exists(select 1 from work_submission p where p.task_id = w.task_id and p.step = 'revision' and p.id <= w.id
        and p.text_sha256 = w.text_sha256)
      and exists(select 1 from work_submission p where p.node = w.node and p.role = w.role and p.status = 'integree'
        and p.text_sha256 = w.text_sha256 and p.task_id <> w.task_id and p.integrated_at < w.started_at)
    ) as revisions,
    (select count(*) from work_submission w where w.status = 'integree' and w.role = 'translate'
      and w.telemetry->>'rework' = 'true'
      and exists(select 1 from work_submission p where p.node = w.node and p.role = w.role and p.status = 'integree'
        and p.text_sha256 = w.text_sha256 and p.id <> w.id and p.integrated_at < w.started_at)
    ) as reworks
`

// Les messages historiques sont libres. Ne reconnaître que les préfixes exacts de la nouvelle convention,
// et ne jamais renvoyer le motif brut, l'empreinte elle-même ni le segment au navigateur.
const OBSTACLE_PREFIX = String.raw`^\[obstacle (INTERFACE_INCOMPLETE|RENVOI_NON_RESOLU|DUREE_INFRAJOUR|ALGORITHME_NON_EXPRIMABLE|PRORATA_DONNEES_ABSENTES|AUTRE)\] `
const ALERT_PREFIX = String.raw`^\[alerte ([0-9a-f]{64})\] Contrat [^;\r\n]+ ; LEGI [^;\r\n]+ ; (cas_non_representable|conclusion_contraire|ambiguite_non_declaree) ; segment `
const ALERT_MOTIF_SUFFIX =
  ' ; motif déclaré : (QUALITE_ABSENTE|QUALITES_FUSIONNEES|SORTIE_INDETERMINEE_ABSENTE|DATE_CHARNIERE_ABSENTE|SEUIL_TERRITOIRE_ABSENT|RENVOI_VERSION|INCOHERENCE_TEXTE_FICHE|AUTRE)$'
const DECLARED_ISSUES = sql`
  with parsed as (
    select code, task_id,
      case when code = 'ABANDON' then regexp_match(message, ${OBSTACLE_PREFIX})
        else regexp_match(message, ${ALERT_PREFIX}) end as slots,
      case when code = 'ALERTE_FICHE' then regexp_match(message, ${ALERT_MOTIF_SUFFIX}) end as suffix
    from work_error where source = 'guichet' and code in ('ABANDON','ALERTE_FICHE')
  ), classified as (
    select code, task_id,
      case when code = 'ABANDON' then coalesce(slots[1], 'NON_CATEGORISE')
        else coalesce(slots[2], 'NON_STRUCTUREE') end as category,
      case when code = 'ALERTE_FICHE' then slots[1] end as fingerprint,
      case when code = 'ALERTE_FICHE' and slots is not null then coalesce(suffix[1], 'NON_RENSEIGNE')
        else 'NON_RENSEIGNE' end as motif
    from parsed
  )
  select code, category, motif, count(*) as events, count(distinct task_id) as tasks,
    count(distinct (task_id,fingerprint)) filter (where fingerprint is not null) as fingerprints
  from classified group by code, category, motif order by events desc, category, motif
`

export async function computeFlowStats(database: Db): Promise<FlowStats> {
  return database.transaction(
    async (tx) => {
      const read = async (q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as Row[]
      const queues = (await read(QUEUES)).map(
        (r): QueueRow => ({
          ...profile(r),
          stage: r.stage as FlowStage,
          role: r.role as QueueRow['role'],
          eligible: Array.isArray(r.exclusions)
            ? DESK_FAMILIES.filter((f) => !(r.exclusions as string[]).includes(f))
            : null,
          count: number(r.n),
          leased: number(r.leased),
          aged: number(r.aged),
          timed: number(r.timed),
          medianSeconds: nullable(r.median),
          oldestSeconds: nullable(r.oldest),
        }),
      )
      const throughput = (await read(THROUGHPUT)).map(
        (r): ThroughputRow => ({
          ...profile(r),
          stage: r.stage as ThroughputRow['stage'],
          day: number(r.day),
          week: number(r.week),
        }),
      )
      const cycles = (await read(CYCLES)).map(
        (r): CycleRow => ({
          ...profile(r),
          role: r.role as CycleRow['role'],
          started: number(r.started),
          sent: number(r.sent),
          clean: number(r.clean),
          admitted: number(r.admitted),
          refused: number(r.refused),
          other: number(r.other),
        }),
      )
      const blind = (await read(BLIND)).map(
        (r): BlindRow => ({
          ...profile(r),
          passed: number(r.passed),
          failed: number(r.failed),
          arbitrated: number(r.arbitrated),
          retainedCases: number(r.retained),
        }),
      )
      const alerts = (
        await read(sql`select model, count(*) as n from work_error where code = 'ALERTE_FICHE'
      and source = 'guichet' group by model order by n desc`)
      ).map((r) => ({ model: profile(r).model, count: number(r.n) }))
      const obstacles: ObstacleRow[] = []
      const alertKinds: AlertKindRow[] = []
      for (const r of await read(DECLARED_ISSUES)) {
        const common = { events: number(r.events), tasks: number(r.tasks) }
        const category = String(r.category)
        if (r.code === 'ABANDON' && Object.hasOwn(OBSTACLE_LABELS, category))
          obstacles.push({ category: category as ObstacleCategory, ...common })
        if (r.code === 'ALERTE_FICHE' && Object.hasOwn(ALERT_LABELS, category))
          alertKinds.push({
            kind: category as AlertKind,
            motif: Object.hasOwn(ALERT_MOTIF_LABELS, String(r.motif))
              ? (r.motif as AlertMotif)
              : 'NON_RENSEIGNE',
            ...common,
            fingerprints: category === 'NON_STRUCTUREE' ? null : number(r.fingerprints),
          })
      }
      const [totals] = await read(RETURNS)
      return {
        at: new Date().toISOString(),
        families: [...DESK_FAMILIES],
        queues,
        throughput,
        cycles,
        blind,
        alerts,
        obstacles,
        alertKinds,
        revisionAdmitted: number(totals?.revisions),
        translationReworkAdmitted: number(totals?.reworks),
        reviewReturns: number(totals?.reviews),
        ciReturns: number(totals?.ci),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

let cached: { at: number; value: Promise<FlowStats> } | null = null
export function flowStats(database: Db): Promise<FlowStats> {
  if (cached && Date.now() - cached.at < 60_000) return cached.value
  const value = computeFlowStats(database)
  const current = { at: Date.now(), value }
  cached = current
  value.catch(() => {
    if (cached === current) cached = null
  })
  return value
}
