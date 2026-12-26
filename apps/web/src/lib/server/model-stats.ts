/**
 * Statistiques du travail des IA, calculées sur les dépôts du guichet (`work_submission`). La méthode est décrite sur
 * `/modeles#methode` ; un changement ici se répercute là-bas.
 */
import type { Db } from '@bugdeloi/db'
import { sql } from 'drizzle-orm'
import { MODEL_PATTERN } from '#lib/agent-stats.ts'
import type { CostRow, DirectiveRow, ErrorRow, ModelRow, PassageRow, WorkStats } from '#lib/model-stats.ts'
import { performanceQuery, performanceRows, routingQuery, routingRows } from './model-performance.ts'

/**
 * Un texte déposé, son auteur et son sort. Le même contenu recopié par une validation reste un seul texte : son sort
 * est celui de la dernière copie. Une lecture que la double lecture remplace n'est pas jugée : c'est le déroulé normal.
 *
 * Traduction : les tests d'un second agent s'ajoutent au code, ce qui change le fichier sans changer le programme. On
 * suit donc le programme (`internes`, `regles` et `assertions`). S'il a changé à l'arbitrage, la traduction a été reprise. S'il est
 * resté le même, elle garde le sort de l'arbitrage, et l'arbitre, qui n'a touché qu'aux tests, n'est pas jugé dessus.
 * Des tests qui passent du premier coup approuvent la traduction : ils comptent alors comme un texte du testeur, sans
 * jugement, comme ceux qui mènent à un arbitrage.
 */
const TEXTES = sql`
  depot as (
    select id, task_id, node, role, step, status, refusals, directives, started_at, created_at,
      case when role = 'translate' and step = 'approbation' then reviewer_family else family end as family,
      case when role = 'translate' and step = 'approbation' then reviewer_model else model end as model,
      reviewer_family, reviewer_model, md5(content) as empreinte,
      case when role = 'translate' then md5(coalesce(form->'internes', '[]')::text || (form->'regles')::text ||
        coalesce(nullif(form->'assertions', '[]')::text, '')) end
        as programme
    from work_submission where step is not null and step <> 'tri'
  ),
  contenu as (
    select task_id, empreinte, min(id) as id, (array_agg(status order by id desc))[1] as sort
    from depot group by task_id, empreinte
  ),
  suivi as (
    select d.*, c.sort,
      lead(d.step) over apres as etape_suivante, lead(c.sort) over apres as sort_suivant,
      lead(d.step, 2) over apres as etape_2, lead(c.sort, 2) over apres as sort_2, lead(d.programme, 2) over apres as programme_2,
      lag(d.step, 2) over apres as etape_avant, lag(d.programme, 2) over apres as programme_avant
    from contenu c join depot d on d.id = c.id
    window apres as (partition by d.task_id order by d.id)
  ),
  texte as (
    select *,
      case
        when role = 'translate' and step in ('tests', 'approbation') then null
        when role = 'translate' and step = 'arbitrage' and etape_avant = 'traduction' and programme = programme_avant
          then null
        when role = 'translate' and etape_suivante = 'approbation' then sort_suivant
        when role = 'translate' and step = 'traduction' and etape_suivante = 'tests' and etape_2 = 'arbitrage'
          then case when programme = programme_2 then sort_2 else 'refusee' end
        when sort = 'ecartee' and etape_suivante in ('critique', 'correction') then 'refusee'
        else sort
      end as issue
    from suivi where step <> 'approbation' or (role = 'translate' and model is not null)
  ),
  juge as (
    select *, coalesce(issue in ('integree', 'refusee'), false) as connu, coalesce(issue = 'integree', false) as garde,
      case
        when role = 'translate' then 'traduction'
        when step in ('correction', 'critique') then 'correction'
        else 'redaction'
      end as groupe
    from texte
  )`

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
        select family, model, coalesce(groupe, 'all') as groupe, count(*) as depots, count(*) filter (where refusals = 0) as propres, count(*) as envois,
          count(*) filter (where connu) as juges, count(*) filter (where connu and garde) as gardes,
          percentile_cont(0.5) within group (order by ${DUREE}) filter (where started_at < created_at) as mediane,
          count(*) filter (where started_at < created_at) as chronometres, max(created_at) as dernier
        from juge group by grouping sets ((family, model, groupe), (family, model))`)
      const validations = await lire(sql`with ${TEXTES}
        select reviewer_family as family, reviewer_model as model, 'validation' as groupe, count(*) as depots,
          count(*) filter (where refusals = 0 and started_at < created_at) as propres,
          count(*) filter (where started_at < created_at) as envois,
          count(*) filter (where status in ('integree', 'refusee')) as juges,
          count(*) filter (where status = 'integree') as gardes,
          percentile_cont(0.5) within group (order by ${DUREE}) filter (where started_at < created_at) as mediane,
          count(*) filter (where started_at < created_at) as chronometres, max(created_at) as dernier
        from depot where step = 'approbation' and role = 'analyst' and reviewer_model is not null group by 1, 2`)
      const [total] = await lire(sql`
        with article as (
          select node, min(created_at) as debut, bool_or(status = 'integree') as integre,
            max(integrated_at) as fusion, bool_or(status = 'integree' and integrated_at is null) as sans_date, count(*) filter (where pr_number is not null) as passages
          from work_submission where step is distinct from 'tri' group by node
        )
        select count(*) as articles, count(*) filter (where sans_date) as sans_date, count(*) filter (where integre) as integres,
          count(*) filter (where fusion > now() - interval '24 hours') as jour,
          avg(passages) filter (where integre) as passages,
          percentile_cont(0.5) within group (order by extract(epoch from fusion - debut)) filter (where fusion is not null)
            as mediane,
          (select count(*) from work_submission where step is distinct from 'tri') as depots,
          (select min(created_at) from work_submission where step is distinct from 'tri') as depuis,
          (select count(*) from work_submission where step is null) as inconnus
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
      // Le coût suit l'article, pas l'auteur du texte final : sinon les brouillons d'un modèle sont à sa charge, et la
      // réussite va à celui qui les a terminés.
      const couts = await lire(sql`
        with fiche as (
          select node, count(*) as depots,
            (array_agg(family order by id) filter (where step is distinct from 'tri'))[1] as family,
            (array_agg(model order by id) filter (where step is distinct from 'tri'))[1] as model,
            count(distinct pr_number) filter (where status in ('integree', 'refusee')) as relectures,
            count(distinct pr_number) filter (where status = 'refusee') as refus,
            -- Un article requalifié « sans règle » après coup coûte, mais n'est pas une fiche avec règle intégrée.
            bool_or(status = 'integree' and jsonb_array_length(coalesce(form->'regles', '[]')) > 0) as integre
          from work_submission where role = 'analyst'
          group by node
          -- La fiche jugée est celle qui pose une règle : un brouillon écarté ne suffit pas.
          having bool_or(jsonb_array_length(coalesce(form->'regles', '[]')) > 0
            and status in ('integree', 'refusee') and pr_number is not null)
        )
        select family, model, count(*) as articles, count(*) filter (where integre) as integres,
          sum(depots) as depots, sum(relectures) as relectures, sum(refus) as refus
        from fiche group by 1, 2 order by 3 desc, 2`)
      const erreurs = await lire(sql`
        select code, count(*) as n, count(distinct model) as modeles
        from work_error where ts > now() - interval '7 days' and code not in ('ABANDON', 'ECO_PRISE')
        group by code order by n desc, code limit 8`)
      // Le tirage se fait par tâche : chaque tâche compte une fois, par son premier texte jugé. Compter tous ses textes
      // laisserait un seul article difficile peser plusieurs fois du même côté.
      const consignes = await lire(sql`with ${TEXTES},
        premier as (
          select distinct on (d.id, j.task_id) d.id, j.garde, j.directives @> to_jsonb(d.id) as avec
          from directive d
          -- Tâche prise après la création de la consigne, et du côté que le tirage lui donne (\`recoitEssai\`) : une
          -- tâche tirée au sort mais servie sans la consigne ne compte d'aucun côté.
          join juge j on j.connu and j.role = d.role and j.started_at > d.created_at
            and (j.directives @> to_jsonb(d.id))
              = (get_byte(sha256(convert_to(d.id || ':' || j.task_id, 'UTF8')), 0) % 2 = 0)
            and (d.pattern is null or exists (
              select 1 from legal_article a where a.id = j.node and a.content_text ~* d.pattern))
          where d.status <> 'retiree'
          order by d.id, j.task_id, j.id
        )
        select d.id, d.body, d.status,
          count(p.id) filter (where p.avec) as avec, count(p.id) filter (where p.avec and p.garde) as avec_gardes,
          count(p.id) filter (where not p.avec) as sans, count(p.id) filter (where not p.avec and p.garde) as sans_gardes
        from directive d left join premier p on p.id = d.id
        where d.status <> 'retiree'
        group by d.id order by d.id`)

      const performance = performanceRows(await lire(performanceQuery))
      const routing = routingRows(await lire(routingQuery))

      // Avec des dates en moins, le compte du jour serait trop bas : il n'est pas affiché.
      const complet = entier(total?.sans_date) === 0
      const rows: ModelRow[] = [...textes, ...validations]
        // Le nom est déclaré par l'agent : il n'est affiché que s'il a la forme d'un nom de modèle.
        .filter((r) => MODEL_PATTERN.test(String(r.model)))
        .map((r) => ({
          family: String(r.family),
          model: String(r.model),
          group: r.groupe as ModelRow['group'],
          deposits: entier(r.depots),
          clean: entier(r.propres),
          sent: entier(r.envois),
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
        integratedDay: complet ? entier(total?.jour) : null,
        unclassified: entier(total?.inconnus),
        passagesPerArticle: ouNul(total?.passages),
        medianArticleSeconds: complet ? ouNul(total?.mediane) : null,
        active: actifs
          .filter((r) => MODEL_PATTERN.test(String(r.model)))
          .map((r) => ({ family: String(r.family), model: String(r.model), agents: entier(r.agents) })),
        rows,
        ...performance,
        routing,
        passages: passages.map(
          (r): PassageRow => ({
            passage: entier(r.rang),
            accepted: entier(r.acceptes),
            total: entier(r.total),
          }),
        ),
        costs: couts
          .filter((r) => MODEL_PATTERN.test(String(r.model)))
          .map(
            (r): CostRow => ({
              family: String(r.family),
              model: String(r.model),
              articles: entier(r.articles),
              integrated: entier(r.integres),
              deposits: entier(r.depots),
              reviews: entier(r.relectures),
              refusals: entier(r.refus),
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
