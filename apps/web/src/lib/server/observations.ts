/**
 * Observations déposées sans compte sur une fiche. Contrôle par programme, sans IA : le contrat, puis la
 * présence du passage dans LEGI. Rien sur l'auteur n'est enregistré ; l'explication ne sort jamais de la base
 * par le site. Détail : docs/notes/observations.md.
 */
import { FINDING_STATUSES } from '@bugdeloi/core/findings'
import { CODES, isInForce, normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { type Db, event, finding, legalArticle, observation } from '@bugdeloi/db'
import { and, asc, count, desc, eq, inArray, sql } from 'drizzle-orm'
import { formatInt, formatLegiDate } from '#lib/format.ts'
import {
  isDay,
  type ObservationField,
  type ObservationInput,
  PASSAGE_MIN,
  parseObservation,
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

export type ObservationReply =
  | { ok: true; id: number; article: string; num: string | null; version: string | null; applicable: boolean }
  | { ok: false; status: number; field: ObservationField | null; message: string; duplicate?: number }

const refuse = (
  status: number,
  field: ObservationField | null,
  message: string,
  duplicate?: number,
): ObservationReply => ({ ok: false, status, field, message, ...(duplicate ? { duplicate } : {}) })

/** Date à laquelle le constat a lu les textes : celle du certificat, sinon celle de son enregistrement. */
function findingDate(row: Pick<typeof finding.$inferSelect, 'certificate' | 'createdAt'>): string {
  const proof = row.certificate.proof
  const day = proof && typeof proof === 'object' && 'projection_date' in proof ? proof.projection_date : null
  return typeof day === 'string' && isDay(day) ? day : row.createdAt.toISOString().slice(0, 10)
}

/**
 * Retrouve un passage dans le texte LEGI, avec les règles de normalisation du dépôt (espaces, apostrophes,
 * guillemets, tirets). Renvoie le texte de LEGI, pas la saisie. `cut` : trouvé, mais en coupant un mot.
 */
export function locatePassage(text: string, input: string): { passage: string } | 'cut' | 'short' | null {
  const wanted = normalizeLegalText(input)
  if (wanted.length < PASSAGE_MIN) return 'short'
  const word = /[\p{L}\p{N}]/u
  const splits = (a: string | undefined, b: string | undefined) => word.test(a ?? '') && word.test(b ?? '')
  let found = false
  for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + 1)) {
    found = true
    const end = at + wanted.length
    if (!splits(text[at - 1], text[at]) && !splits(text[end - 1], text[end]))
      return { passage: text.slice(at, end) }
  }
  return found ? 'cut' : null
}

/** Contrôle le dépôt contre LEGI, puis l'enregistre avec son événement public dans la même transaction. */
export async function storeObservation(
  input: ObservationInput,
  database: Pick<Db, 'transaction'> = db(),
  perDay = OBSERVATIONS_PER_DAY,
): Promise<ObservationReply> {
  return database.transaction(
    async (tx) => {
      const [target] = await tx
        .select({ certificate: finding.certificate, createdAt: finding.createdAt })
        .from(finding)
        .where(and(eq(finding.id, input.constat), inArray(finding.status, FINDING_STATUSES)))
      if (!target) return refuse(404, 'constat', `Le constat ${input.constat} n’existe pas.`)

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
        .where(eq(legalArticle.id, input.article))
      if (!article)
        return refuse(
          422,
          'article',
          `${input.article} est absent des textes suivis par BugDeLoi. Vérifiez les 12 chiffres dans l’adresse Légifrance.`,
        )
      if (input.version && input.version !== article.dateDebut)
        return refuse(
          422,
          'version',
          article.dateDebut
            ? `Cette version commence le ${formatLegiDate(article.dateDebut)}, pas le ${formatLegiDate(input.version)}. Corrigez la date ou l’identifiant.`
            : 'LEGI ne donne pas de date de début pour cette version. Laissez la date vide.',
        )

      const located = locatePassage(article.text, input.passage)
      if (located === 'short')
        return refuse(422, 'passage', `Collez au moins ${PASSAGE_MIN} caractères du texte de l’article.`)
      if (located === 'cut')
        return refuse(
          422,
          'passage',
          'Le passage commence ou finit au milieu d’un mot. Copiez les mots entiers.',
        )
      if (!located)
        return refuse(
          422,
          'passage',
          `Passage introuvable dans ${input.article}. Copiez-le depuis cette version, mot pour mot, sans points de suspension.`,
        )

      const day = findingDate(target)
      const applicable = isInForce(article, day)
      if (!applicable && !input.autre_date) {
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
          `Cette version ne s’appliquait pas le ${formatLegiDate(day)}, date du constat. ${current ? `Citez ${current.id}, ou` : 'Choisissez une autre version, ou'} cochez la case si vous la citez volontairement.`,
        )
      }

      // Un seul dépôt à la fois : le doublon et le plafond se lisent sans course.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext('bugdeloi.observation'))`)
      const fingerprint = sha256Hex(
        JSON.stringify([
          input.constat,
          input.type,
          input.article,
          located.passage,
          normalizeLegalText(input.explication),
        ]),
      )
      const [same] = await tx
        .select({ id: observation.id })
        .from(observation)
        .where(eq(observation.fingerprint, fingerprint))
      if (same)
        return refuse(409, null, `Cette observation est déjà enregistrée sous le n° ${same.id}.`, same.id)
      const [today] = await tx
        .select({ total: count() })
        .from(observation)
        .where(sql`${observation.createdAt} > now() - interval '1 day'`)
      if ((today?.total ?? 0) >= perDay)
        return refuse(429, null, 'Le nombre d’observations acceptées par jour est atteint. Réessayez demain.')

      const [saved] = await tx
        .insert(observation)
        .values({
          findingId: input.constat,
          kind: input.type,
          articleId: input.article,
          versionStart: article.dateDebut,
          applicable,
          passage: located.passage,
          explanation: input.explication,
          fingerprint,
        })
        .returning({ id: observation.id })
      if (!saved) throw new Error('Observation non enregistrée')
      await tx.insert(event).values({
        type: 'observation.received',
        actor: 'citizen:anonymous',
        subject: input.constat,
        payload: { observation: saved.id, kind: input.type, article: input.article },
      })
      return {
        ok: true,
        id: saved.id,
        article: input.article,
        num: article.num,
        version: article.dateDebut,
        applicable,
      }
    },
    { accessMode: 'read write' },
  )
}

/** Gestionnaire de `POST /api/observations`. Les adresses ne vivent qu'en mémoire, le temps des limites. */
export function createObservationHandler(store = (input: ObservationInput) => storeObservation(input)) {
  const limit = createDeskRateLimiter(ATTEMPTS_PER_MINUTE)
  const accepted = new Map<string, number>()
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
      accepted.clear()
      acceptedDay = day
    }
    if ((accepted.get(address) ?? 0) >= OBSERVATIONS_PER_ADDRESS)
      return answer(
        refuse(429, null, 'Votre connexion a atteint sa limite pour aujourd’hui. Réessayez demain.'),
      )

    let body: unknown
    try {
      // Sans longueur annoncée, l'adaptateur borne déjà le corps à 512 Ko.
      const text = await request.text()
      if (Buffer.byteLength(text) > MAX_BODY) return answer(tooLarge)
      body = JSON.parse(text)
    } catch {
      return answer(refuse(400, null, 'Contenu JSON illisible.'))
    }
    const parsed = parseObservation(body)
    if (!parsed.ok) return answer(refuse(400, parsed.field, parsed.message))
    try {
      const reply = await store(parsed.value)
      if (reply.ok) accepted.set(address, (accepted.get(address) ?? 0) + 1)
      return answer(reply)
    } catch (error) {
      // Jamais le message : celui d'une requête en échec contient ses paramètres, donc l'explication.
      const { name, code } = error as { name?: string; code?: string }
      console.warn('[observations] échec :', name ?? 'Error', code ?? '')
      return answer(
        refuse(503, null, 'Enregistrement impossible pour le moment. Réessayez dans quelques minutes.'),
      )
    }
  }
}

const codeOf = (textId: string | null) => Object.values(CODES).find((c) => c.id === textId)?.short ?? null

/** Colonnes publiques, et elles seules. `explanation` et `fingerprint` n'y figurent jamais. */
const publicColumns = {
  id: observation.id,
  findingId: observation.findingId,
  kind: observation.kind,
  articleId: observation.articleId,
  versionStart: observation.versionStart,
  applicable: observation.applicable,
  passage: observation.passage,
  state: observation.state,
  createdAt: observation.createdAt,
  num: legalArticle.num,
  textId: legalArticle.textId,
}

const publicObservations = (database: Db) =>
  database
    .select(publicColumns)
    .from(observation)
    .leftJoin(legalArticle, eq(legalArticle.id, observation.articleId))
    .$dynamic()

type PublicRow = Awaited<ReturnType<typeof publicObservations>>[number]
const publicObservation = ({ textId, createdAt, ...row }: PublicRow) => ({
  ...row,
  code: codeOf(textId),
  date: createdAt.toISOString(),
})
export type PublicObservation = ReturnType<typeof publicObservation>

export async function observationDetail(id: string, database = db()): Promise<PublicObservation | null> {
  if (!/^[1-9]\d{0,14}$/.test(id)) return null
  const [row] = await publicObservations(database).where(eq(observation.id, Number(id)))
  return row ? publicObservation(row) : null
}

/** Ce que la fiche montre : ouverture du dépôt, articles proposés en un clic, observations reçues. */
export async function findingObservations(id: string, articleIds: string[], database = db()) {
  const nothing = { articles: [], observations: [], total: 0 }
  const read = async () => {
    const [articles, rows, [all]] = await Promise.all([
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
    ])
    return {
      articles: articles.map(({ textId, ...a }) => ({ ...a, code: codeOf(textId) })),
      observations: rows.map(publicObservation),
      total: all?.total ?? 0,
    }
  }
  return { open: observationsOpen(), ...(await optional(read(), nothing, 'observations')) }
}
