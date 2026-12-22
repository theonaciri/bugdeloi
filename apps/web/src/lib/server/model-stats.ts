/**
 * Statistiques du travail des IA, calculées sur les dépôts du guichet (`work_submission`). La méthode est décrite sur
 * `/modeles#methode` ; un changement ici se répercute là-bas.
 */
import type { Db } from '@bugdeloi/db'
import { sql } from 'drizzle-orm'
import { MODEL_PATTERN } from '#lib/agent-stats.ts'
import type { DirectiveRow, ErrorRow, ModelRow, PassageRow, StepGroup, WorkStats } from '#lib/model-stats.ts'

/**
 * Un texte déposé, son auteur et son sort. Le même contenu recopié par une validation reste un seul texte : son sort
 * est celui de la dernière copie. Une lecture que la double lecture remplace n'est pas jugée : c'est le déroulé normal.
 */
const TEXTES = sql`
  depot as (
    select id, task_id, node, role, family, model, status, refusals, directives, started_at, created_at,
      coalesce(step, case when role = 'translate' then 'traduction' end) as step,
      reviewer_family, reviewer_model, md5(content) as empreinte
    from work_submission
  ),
  contenu as (
    select task_id, empreinte, min(id) as id, (array_agg(status order by id desc))[1] as sort
    from depot group by task_id, empreinte
  ),
  suivi as (
    select d.*, c.sort,
      lead(d.step) over (partition by d.task_id order by d.id) as etape_suivante,
      lead(c.sort) over (partition by d.task_id order by d.id) as sort_suivant
    from contenu c join depot d on d.id = c.id
  ),
  texte as (
    select *,
      -- Les tests d'un second agent s'ajoutent au code validé : le programme, lui, n'a pas changé.
      case when etape_suivante = 'approbation' then sort_suivant else sort end as issue
    from suivi where step is not null and step <> 'approbation'
  ),
  juge as (
    select *,
      issue in ('integree', 'refusee') or (issue = 'ecartee' and etape_suivante in ('critique', 'correction')) as connu,
      issue = 'integree' as garde
    from texte
  )`

const GROUPE = sql`case
  when step in ('lecture', 'seconde_lecture', 'arbitrage', 'revision') then 'redaction'
  when step in ('correction', 'critique') then 'correction'
  else 'traduction' end`
const DUREE = sql`extract(epoch from created_at - started_at)`

const entier = (v: unknown) => Number(v ?? 0)
const ouNul = (v: unknown) => (v === null || v === undefined ? null : Number(v))
type Ligne = Record<string, unknown>

export async function computeWorkStats(database: Db): Promise<WorkStats> {
  // Une seule vue de la base : les totaux et les lignes par modèle concordent.
  return database.transaction(
    async (tx) => {
      const lire = async (q: ReturnType<typeof sql>) => (await tx.execute(q)) as unknown as Ligne[]
      const textes = await lire(sql`with ${TEXTES}
        select family, model, ${GROUPE} as groupe, count(*) as depots, count(*) filter (where refusals = 0) as propres,
          count(*) filter (where connu) as juges, count(*) filter (where connu and garde) as gardes,
          percentile_cont(0.5) within group (order by ${DUREE}) filter (where started_at < created_at) as mediane,
          count(*) filter (where started_at < created_at) as chronometres, max(created_at) as dernier
        from juge group by 1, 2, 3`)
      const validations = await lire(sql`with ${TEXTES}
        select reviewer_family as family, reviewer_model as model, 'validation' as groupe, count(*) as depots,
          count(*) filter (where refusals = 0) as propres,
          count(*) filter (where status in ('integree', 'refusee')) as juges,
          count(*) filter (where status = 'integree') as gardes,
          percentile_cont(0.5) within group (order by ${DUREE}) filter (where started_at < created_at) as mediane,
          count(*) filter (where started_at < created_at) as chronometres, max(created_at) as dernier
        from depot where step = 'approbation' and reviewer_model is not null group by 1, 2`)
      const [total] = await lire(sql`
        with article as (
          select node, min(created_at) as debut, bool_or(status = 'integree') as integre,
            max(created_at) filter (where status = 'integree') as fin,
            count(*) filter (where pr_number is not null) as passages
          from work_submission group by node
        )
        select count(*) as articles, count(*) filter (where integre) as integres,
          count(*) filter (where integre and fin > now() - interval '24 hours') as jour,
          avg(passages) filter (where integre) as passages,
          percentile_cont(0.5) within group (order by extract(epoch from fin - debut)) filter (where integre) as mediane,
          (select count(*) from work_submission) as depots, (select min(created_at) from work_submission) as depuis
        from article`)
      // Le modèle n'est connu que des tâches prises au guichet MCP.
      const actifs = await lire(sql`
        select lease_family as family, lease_context->>'model' as model, count(*) as agents
        from desk_task
        where completed_at is null and lease_expires_at > now() and lease_context->>'model' is not null
        group by 1, 2 order by 3 desc, 2`)
      const passages = await lire(sql`
        with passage as (
          select status, row_number() over (partition by task_id order by id) as rang
          from work_submission
          where pr_number is not null and role = 'analyst' and jsonb_array_length(form->'regles') > 0
        )
        select least(rang, 4) as rang, count(*) filter (where status = 'integree') as acceptes,
          count(*) filter (where status in ('integree', 'refusee')) as total
        from passage group by 1 order by 1`)
      const erreurs = await lire(sql`
        select code, count(*) as n, count(distinct model) as modeles
        from work_error where ts > now() - interval '7 days' and code <> 'ABANDON'
        group by code order by n desc, code limit 8`)
      const consignes = await lire(sql`with ${TEXTES}
        select d.id, d.body, d.status,
          count(*) filter (where j.connu and j.directives @> to_jsonb(d.id)) as avec,
          count(*) filter (where j.connu and j.garde and j.directives @> to_jsonb(d.id)) as avec_gardes,
          count(*) filter (where j.connu and not j.directives @> to_jsonb(d.id)) as sans,
          count(*) filter (where j.connu and j.garde and not j.directives @> to_jsonb(d.id)) as sans_gardes
        from directive d
        left join juge j on j.role = d.role and j.created_at > d.created_at
          and (d.pattern is null or exists (
            select 1 from legal_article a where a.id = j.node and a.content_text ~* d.pattern))
        where d.status <> 'retiree'
        group by d.id order by d.id`)

      const rows: ModelRow[] = [...textes, ...validations]
        // Le nom est déclaré par l'agent : il n'est affiché que s'il a la forme d'un nom de modèle.
        .filter((r) => MODEL_PATTERN.test(String(r.model)))
        .map((r) => ({
          family: String(r.family),
          model: String(r.model),
          group: r.groupe as StepGroup,
          deposits: entier(r.depots),
          clean: entier(r.propres),
          judged: entier(r.juges),
          kept: entier(r.gardes),
          medianSeconds: ouNul(r.mediane),
          timed: entier(r.chronometres),
          lastAt: new Date(String(r.dernier)).toISOString(),
        }))
      return {
        at: new Date().toISOString(),
        since: total?.depuis ? new Date(String(total.depuis)).toISOString() : null,
        deposits: entier(total?.depots),
        models: new Set(rows.map((r) => `${r.family}/${r.model}`)).size,
        articles: entier(total?.articles),
        integrated: entier(total?.integres),
        integratedDay: entier(total?.jour),
        passagesPerArticle: ouNul(total?.passages),
        medianArticleSeconds: ouNul(total?.mediane),
        active: actifs
          .filter((r) => MODEL_PATTERN.test(String(r.model)))
          .map((r) => ({ family: String(r.family), model: String(r.model), agents: entier(r.agents) })),
        rows,
        passages: passages.map(
          (r): PassageRow => ({
            passage: entier(r.rang),
            accepted: entier(r.acceptes),
            total: entier(r.total),
          }),
        ),
        errors: erreurs.map(
          (r): ErrorRow => ({ code: String(r.code), count: entier(r.n), models: entier(r.modeles) }),
        ),
        directives: consignes.map(
          (r): DirectiveRow => ({
            id: entier(r.id),
            body: String(r.body),
            status: r.status as DirectiveRow['status'],
            withCount: entier(r.avec),
            withKept: entier(r.avec_gardes),
            withoutCount: entier(r.sans),
            withoutKept: entier(r.sans_gardes),
          }),
        ),
      }
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

const TTL_MS = 60_000
let garde: { at: number; value: Promise<WorkStats> } | null = null

/** Relevé partagé par tous les visiteurs, refait au plus une fois par minute. Un échec n'est pas gardé. */
export function workStats(database: Db): Promise<WorkStats> {
  if (garde && Date.now() - garde.at < TTL_MS) return garde.value
  const value = computeWorkStats(database)
  const courant = { at: Date.now(), value }
  garde = courant
  value.catch(() => {
    if (garde === courant) garde = null
  })
  return value
}
