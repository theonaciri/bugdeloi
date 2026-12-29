/**
 * Observations déposées sans compte sur une fiche. Contrôle par programme, sans IA : le contrat, puis la
 * présence du passage dans LEGI. Rien sur l'auteur n'est enregistré ; l'explication ne sort jamais de la base
 * par le site. Détail : docs/notes/observations.md.
 */
import { FINDING_STATUSES } from '@bugdeloi/core/findings'
import { CODES, isInForce, sha256Hex } from '@bugdeloi/core/legi'
import {
  PASSAGE_MIN,
  QUEUE_FULL_DAYS,
  queueDays,
  RESERVES,
  type ReviewSlot,
} from '@bugdeloi/core/observations'
import { findingHashes, locatePassage } from '@bugdeloi/core/passage'
import {
  type Db,
  event,
  finding,
  legalArticle,
  observation,
  observationReview,
  REVIEW_PENDING,
} from '@bugdeloi/db'
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { formatInt, formatLegiDate } from '#lib/format.ts'
import {
  isDay,
  type ObservationField,
  type ObservationInput,
  parseSubmission,
} from '#lib/observation-contract.ts'
import { db } from './db.ts'
import { createDeskRateLimiter } from './desk-http.ts'
import { CACHE } from './http.ts'
import { optional } from './optional.ts'

export const OBSERVATIONS_PER_DAY = 100
export const OBSERVATIONS_PER_ADDRESS = 10
const ATTEMPTS_PER_MINUTE = 10
const LISTED = 20
/** Octets : les 3 000 caractères saisis au plus, échappements JSON compris. */
const MAX_BODY = 24 * 1024

/** Fermé si la variable est absente ou différente de « 1 ». */
export const observationsOpen = () => process.env.OBSERVATIONS_ENABLED === '1'
/** Même clé et mêmes réserves que le programme quotidien : sinon, aucun examen n'est proposé ni programmé. */
export const reviewsOpen = (reserves = RESERVES) =>
  process.env.OBSERVATIONS_EXAMEN === '1' && reserves.length === 0

/** Accusé de réception : des éléments publics, jamais l'explication. */
export interface ObservationReceipt {
  ok: true
  id: number
  kind: string
  article: string | null
  num: string | null
  version: string | null
  checkedOn: string | null
  inForce: boolean | null
  /** Suite donnée à l'accord. Nul sans accord. */
  slot: ReviewSlot | null
}
interface ObservationRejection {
  ok: false
  status: number
  field: ObservationField | null
  message: string
}
export type ObservationReply =
  ObservationReceipt | { ok: false; status: number; field: ObservationField | null; message: string }

const refuse = (status: number, field: ObservationField | null, message: string): ObservationRejection => ({
  ok: false,
  status,
  field,
  message,
})

/** `created` reste interne : un renvoi rend le reçu existant sans compter comme un nouveau dépôt. */
export interface StoredObservation {
  created: boolean
  reply: ObservationReply
}

/** Clé d'idempotence : un UUID aléatoire tiré par le navigateur, dans l'en-tête `Idempotency-Key`. */
const REQUEST_KEY = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/

/** Date à laquelle le constat a lu les textes, si son certificat la donne. Aucune date de remplacement. */
function checkedDay(certificate: Record<string, unknown>): string | null {
  const { proof } = certificate
  const day = proof && typeof proof === 'object' && 'projection_date' in proof ? proof.projection_date : null
  return typeof day === 'string' && isDay(day) ? day : null
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

/** Contrôle l'article cité contre LEGI. Renvoie ce qui sera enregistré, ou la raison du refus. */
async function checkArticle(tx: Tx, input: ObservationInput, id: string, day: string | null) {
  const [article] = await tx
    .select({
      num: legalArticle.num,
      key: legalArticle.articleKey,
      etat: legalArticle.etat,
      dateDebut: legalArticle.dateDebut,
      dateFin: legalArticle.dateFin,
      text: legalArticle.contentText,
    })
    .from(legalArticle)
    .where(eq(legalArticle.id, id))
  if (!article)
    return refuse(
      422,
      'article',
      `${id} est absent des textes suivis par BugDeLoi. Vérifiez les 12 chiffres dans l’adresse Légifrance.`,
    )
  if (input.version && input.version !== article.dateDebut)
    return refuse(
      422,
      'version',
      article.dateDebut
        ? `Cette version commence le ${formatLegiDate(article.dateDebut)}, pas le ${formatLegiDate(input.version)}. Corrigez la date ou l’identifiant.`
        : 'LEGI ne donne pas de date de début pour cette version. Laissez la date vide.',
    )

  const located = input.passage === null ? { passage: null } : locatePassage(article.text, input.passage)
  if (located === 'short')
    return refuse(422, 'passage', `Collez au moins ${PASSAGE_MIN} caractères du texte de l’article.`)
  if (located === 'cut')
    return refuse(422, 'passage', 'Le passage commence ou finit au milieu d’un mot. Copiez les mots entiers.')
  if (!located)
    return refuse(
      422,
      'passage',
      `Passage introuvable dans ${id}. Copiez-le depuis cette version, mot pour mot, sans points de suspension.`,
    )

  const inForce = day ? isInForce(article, day) : null
  if (day && !inForce && !input.autre_date) {
    const versions = article.key
      ? await tx
          .select({
            id: legalArticle.id,
            etat: legalArticle.etat,
            dateDebut: legalArticle.dateDebut,
            dateFin: legalArticle.dateFin,
          })
          .from(legalArticle)
          .where(eq(legalArticle.articleKey, article.key))
          .orderBy(asc(legalArticle.id))
      : []
    const current = versions.find((v) => isInForce(v, day))
    return refuse(
      422,
      'autre_date',
      `LEGI ne signale pas cette version en vigueur le ${formatLegiDate(day)}, date du contrôle. ${current ? `Citez ${current.id}, ou` : 'Choisissez une autre version, ou'} cochez la case si vous la citez volontairement.`,
    )
  }
  return {
    ok: true as const,
    num: article.num,
    version: article.dateDebut,
    inForce,
    passage: located.passage,
    textSha256: sha256Hex(article.text),
  }
}

const NO_ARTICLE = {
  ok: true as const,
  num: null,
  version: null,
  inForce: null,
  passage: null,
  textSha256: null,
}

/**
 * Contrôle le dépôt contre LEGI, puis l'enregistre avec son événement public dans la même transaction.
 * Aucune réponse ne dépend de l'explication d'autrui : elle n'est jamais comparée.
 */
export async function storeObservation(
  input: ObservationInput,
  requestKey: string,
  aiConsent = false,
  database: Pick<Db, 'transaction'> = db(),
  perDay = OBSERVATIONS_PER_DAY,
  mayCreate = true,
  reviews = reviewsOpen(),
): Promise<StoredObservation> {
  const unsaved = (reply: ObservationReply) => ({ created: false, reply })
  return database.transaction(
    async (tx) => {
      // Un seul dépôt à la fois : la clé de renvoi et le plafond se lisent sans course.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bugdeloi.observation'))`)
      const [same] = await tx
        .select({
          id: observation.id,
          kind: observation.kind,
          article: observation.articleId,
          num: legalArticle.num,
          version: observation.versionStart,
          checkedOn: observation.checkedOn,
          inForce: observation.inForce,
          slot: observation.reviewSlot,
        })
        .from(observation)
        .leftJoin(legalArticle, eq(legalArticle.id, observation.articleId))
        .where(eq(observation.requestKey, requestKey))
      if (same) return unsaved({ ok: true, ...same })
      if (!mayCreate)
        return unsaved(
          refuse(429, null, 'Votre connexion a atteint sa limite pour aujourd’hui. Réessayez demain.'),
        )

      const [target] = await tx
        .select({ claim: finding.claim, certificate: finding.certificate })
        .from(finding)
        .where(and(eq(finding.id, input.constat), inArray(finding.status, FINDING_STATUSES)))
      if (!target) return unsaved(refuse(404, 'constat', `Le constat ${input.constat} n’existe pas.`))

      const checkedOn = checkedDay(target.certificate)
      const checked = input.article ? await checkArticle(tx, input, input.article, checkedOn) : NO_ARTICLE
      if (!checked.ok) return unsaved(checked)
      const { num, version, inForce, passage, textSha256 } = checked

      const [today] = await tx
        .select({ total: count() })
        .from(observation)
        .where(sql`${observation.createdAt} > now() - interval '1 day'`)
      if ((today?.total ?? 0) >= perDay)
        return unsaved(
          refuse(429, null, 'Le nombre d’observations acceptées par jour est atteint. Réessayez demain.'),
        )

      const slot: ReviewSlot | null = !aiConsent
        ? null
        : !reviews
          ? 'examen_ferme'
          : queueDays(await pendingReviews(tx)) > QUEUE_FULL_DAYS
            ? 'file_pleine'
            : 'programme'
      const [saved] = await tx
        .insert(observation)
        .values({
          findingId: input.constat,
          kind: input.type,
          articleId: input.article,
          versionStart: version,
          checkedOn,
          checkedFrom: checkedOn ? 'certificat' : 'inconnue',
          inForce,
          textSha256,
          passage,
          explanation: input.explication,
          aiConsent,
          reviewSlot: slot,
          ...findingHashes(target.claim, target.certificate),
          requestKey,
        })
        .returning({ id: observation.id })
      if (!saved) throw new Error('Observation non enregistrée')
      await tx.insert(event).values({
        type: 'observation.received',
        actor: 'citizen:anonymous',
        subject: input.constat,
        payload: {
          observation: saved.id,
          kind: input.type,
          ...(input.article ? { article: input.article } : {}),
        },
      })
      return {
        created: true,
        reply: {
          ok: true,
          id: saved.id,
          kind: input.type,
          article: input.article,
          num,
          version,
          checkedOn,
          inForce,
          slot,
        },
      }
    },
    { accessMode: 'read write' },
  )
}

/** Observations qui attendent un examen, même règle que le programme quotidien. */
async function pendingReviews(database: Pick<Db, 'execute'>): Promise<number> {
  const rows = await database.execute<{ total: number }>(
    sql.raw(
      `select count(*)::int as total from observation o left join observation_review r on r.observation_id = o.id where ${REVIEW_PENDING}`,
    ),
  )
  return rows[0]?.total ?? 0
}

/** Gestionnaire de `POST /api/observations`. Les adresses ne vivent qu'en mémoire, le temps des limites. */
export function createObservationHandler(
  store = (input: ObservationInput, requestKey: string, mayCreate: boolean, aiConsent: boolean) =>
    storeObservation(input, requestKey, aiConsent, undefined, undefined, mayCreate),
) {
  const limit = createDeskRateLimiter(ATTEMPTS_PER_MINUTE)
  // Une table par jour : une place rendue après minuit ne touche pas le compte du lendemain.
  let accepted = new Map<string, number>()
  let acceptedDay = ''

  const answer = (reply: ObservationReply, headers: Record<string, string> = {}) =>
    Response.json(reply, {
      status: reply.ok ? 201 : reply.status,
      headers: { 'cache-control': CACHE.none, ...headers },
    })

  return async (request: Request, origin: string, getClientAddress: () => string): Promise<Response> => {
    if (!observationsOpen())
      return answer(refuse(503, null, 'Le dépôt est fermé pour le moment. Utilisez le brouillon GitHub.'))
    if (request.headers.get('origin') !== origin)
      return answer(refuse(403, null, 'Envoyez votre observation depuis la fiche du constat.'))
    if (request.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase() !== 'application/json')
      return answer(refuse(415, null, 'Contenu JSON attendu.'))
    const tooLarge = refuse(413, null, 'Le contenu envoyé est trop volumineux.')
    const requestKey = request.headers.get('idempotency-key') ?? ''
    if (!REQUEST_KEY.test(requestKey))
      return answer(refuse(400, null, 'Clé d’envoi absente ou illisible. Rechargez la fiche.'))
    if (Number(request.headers.get('content-length') ?? 0) > MAX_BODY) return answer(tooLarge)

    let address = ''
    try {
      address = getClientAddress()
    } catch {
      // Sans adresse fournie par l'adaptateur, les requêtes partagent le même quota.
    }
    const limited = limit(address)
    if (limited) {
      const retry = Number(limited.headers.get('retry-after') ?? 60)
      return answer(refuse(429, null, `Trop d’envois. Réessayez dans ${formatInt(retry)} secondes.`), {
        'retry-after': String(retry),
      })
    }
    const day = new Date().toISOString().slice(0, 10)
    if (day !== acceptedDay) {
      accepted = new Map()
      acceptedDay = day
    }
    const places = accepted
    const taken = places.get(address) ?? 0
    // Place prise avant la première attente, rendue si rien n'est créé. Sans place, seul un reçu existant est rendu.
    const mayCreate = taken < OBSERVATIONS_PER_ADDRESS
    if (mayCreate) places.set(address, taken + 1)
    let kept = !mayCreate
    try {
      let body: unknown
      try {
        // Sans longueur annoncée, l'adaptateur borne déjà le corps à 512 Ko.
        const text = await request.text()
        if (Buffer.byteLength(text) > MAX_BODY) return answer(tooLarge)
        body = JSON.parse(text)
      } catch {
        return answer(refuse(400, null, 'Contenu JSON illisible.'))
      }
      const parsed = parseSubmission(body)
      if (!parsed.ok) return answer(refuse(400, parsed.field, parsed.message))
      try {
        const { created, reply } = await store(parsed.value, requestKey, mayCreate, parsed.aiConsent)
        kept ||= created
        return answer(reply)
      } catch (error) {
        // Jamais le message : celui d'une requête en échec contient ses paramètres, donc l'explication.
        const { name, code } = error as { name?: string; code?: string }
        console.warn('[observations] échec :', name ?? 'Error', code ?? '')
        return answer(
          refuse(503, null, 'Enregistrement impossible pour le moment. Réessayez dans quelques minutes.'),
        )
      }
    } finally {
      if (!kept) {
        const left = (places.get(address) ?? 1) - 1
        if (left > 0) places.set(address, left)
        else places.delete(address)
      }
    }
  }
}

const codeOf = (textId: string | null) => Object.values(CODES).find((c) => c.id === textId)?.short ?? null

/** Colonnes publiques, et elles seules. `explanation` et `requestKey` n'y figurent jamais. */
const publicColumns = {
  id: observation.id,
  findingId: observation.findingId,
  kind: observation.kind,
  articleId: observation.articleId,
  versionStart: observation.versionStart,
  checkedOn: observation.checkedOn,
  inForce: observation.inForce,
  passage: observation.passage,
  state: observation.state,
  createdAt: observation.createdAt,
  aiConsent: observation.aiConsent,
  slot: observation.reviewSlot,
  attempts: observationReview.attempts,
  outcome: observationReview.outcome,
  closed: observationReview.closed,
  reason: observationReview.reason,
  objection: observationReview.objection,
  erased: sql<boolean>`${observation.explanation} is null`,
  reviewPassages: observationReview.passages,
  families: observationReview.families,
  reviewedAt: observationReview.reviewedAt,
  num: legalArticle.num,
  textId: legalArticle.textId,
}

const publicObservations = (database: Db) =>
  database
    .select(publicColumns)
    .from(observation)
    .leftJoin(legalArticle, eq(legalArticle.id, observation.articleId))
    .leftJoin(observationReview, eq(observationReview.observationId, observation.id))
    .$dynamic()

type PublicRow = Awaited<ReturnType<typeof publicObservations>>[number]
const publicObservation = ({ textId, createdAt, reviewedAt, ...row }: PublicRow) => ({
  ...row,
  code: codeOf(textId),
  date: createdAt.toISOString(),
  reviewedAt: reviewedAt?.toISOString() ?? null,
})
export type PublicObservation = ReturnType<typeof publicObservation>

export async function observationDetail(id: string, database = db()) {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null
  const [row] = await publicObservations(database).where(eq(observation.id, Number(id)))
  if (!row) return null
  const [read] = await database
    .select({ sha256: observation.textSha256, now: legalArticle.contentText })
    .from(observation)
    .leftJoin(legalArticle, eq(legalArticle.id, observation.articleId))
    .where(eq(observation.id, row.id))
  const text = !read?.sha256
    ? null
    : read.now === null
      ? 'absent'
      : sha256Hex(read.now) === read.sha256
        ? 'identique'
        : 'modifie'
  return { ...publicObservation(row), text }
}

/** Ce que la fiche montre : ouverture du dépôt, articles proposés en un clic, observations reçues. */
export async function findingObservations(
  id: string,
  articleIds: string[],
  database = db(),
  reviews = reviewsOpen(),
) {
  const nothing = { articles: [], observations: [], total: 0, queue: 0 }
  const read = async () => {
    const [articles, rows, [all], pending] = await Promise.all([
      articleIds.length
        ? database
            .select({
              id: legalArticle.id,
              num: legalArticle.num,
              textId: legalArticle.textId,
              dateDebut: legalArticle.dateDebut,
            })
            .from(legalArticle)
            .where(inArray(legalArticle.id, articleIds))
            .orderBy(asc(legalArticle.id))
        : [],
      publicObservations(database)
        .where(eq(observation.findingId, id))
        .orderBy(desc(observation.id))
        .limit(LISTED),
      database.select({ total: count() }).from(observation).where(eq(observation.findingId, id)),
      observationsOpen() ? pendingReviews(database) : 0,
    ])
    return {
      articles: articles.map(({ textId, ...a }) => ({ ...a, code: codeOf(textId) })),
      observations: rows.map(publicObservation),
      total: all?.total ?? 0,
      queue: queueDays(pending),
    }
  }
  return {
    open: observationsOpen(),
    reviews,
    ...(await optional(read(), nothing, 'observations')),
  }
}
