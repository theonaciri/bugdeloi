/**
 * Connexion du serveur web à Postgres : **en lecture seule** (`default_transaction_read_only`) :
 * seules les transactions du desk demandent explicitement l'écriture. Le LISTEN reste autorisé.
 * Une seule instance par process (survit au rechargement à chaud en dev via globalThis).
 */
import { createSql, databaseUrl, schema } from '@bugdeloi/db'
import { drizzle } from 'drizzle-orm/postgres-js'

function connect() {
  const sql = createSql(databaseUrl(), {
    max: 8,
    idle_timeout: 30,
    connect_timeout: 5,
    // Bornes côté client, en secondes. max_pipeline 1 : une requête n'attend jamais derrière une autre
    // sur la même connexion (meilleure latence moyenne mesurée sous rafale). Pas de queue_timeout : une
    // rafale ne doit jamais faire échouer une requête indispensable (instantané, article), elle attend.
    // query_timeout 60 (attente + exécution) libère une connexion devenue muette (annulée, puis fermée
    // après cancel_timeout). Il ne peut couper une requête valide qu'après 50 s d'attente d'une
    // connexion, quand la page a de toute façon déjà échoué pour le visiteur. Le statement_timeout
    // serveur de 10 s borne, lui, les requêtes abandonnées par optional().
    max_pipeline: 1,
    query_timeout: 60,
    cancel_timeout: 2,
    connection: {
      application_name: 'bugdeloi-web',
      default_transaction_read_only: true,
      // Borne côté serveur : une requête abandonnée par `optional()` (repli après 1,5 s) libère sa
      // connexion au plus tard après 10 s, au lieu d'occuper le pool indéfiniment.
      statement_timeout: 10_000,
    },
  })
  return { sql, db: drizzle(sql, { schema }) }
}

type Conn = ReturnType<typeof connect>
const g = globalThis as typeof globalThis & { __bugdeloiWebDb?: Conn }

export function conn(): Conn {
  g.__bugdeloiWebDb ??= connect()
  return g.__bugdeloiWebDb
}

export const db = () => conn().db

/**
 * Pool du guichet (/desk/*) : réservations, battements et libérations. Séparé du pool des pages
 * publiques pour que leurs délais courts (statement_timeout 10 s, query_timeout 16 s) ne fassent
 * jamais échouer une libération qui attend un verrou de ligne. Seule l'attente d'une connexion libre
 * est bornée, sous le délai du client.
 */
function connectDesk(max = 6, application_name = 'bugdeloi-desk') {
  const sql = createSql(databaseUrl(), {
    max,
    idle_timeout: 30,
    connect_timeout: 5,
    // Le client (tools/bdl.sh) abandonne un appel au guichet après 15 s : le serveur renonce avant lui,
    // pour ne jamais valider une réservation que l'agent n'a pas reçue. Attente d'une connexion ≤ 8 s,
    // puis transaction entière ≤ 6 s (transaction_timeout, PostgreSQL 17+ : annulée côté serveur, donc
    // jamais validée). 8 + 6 < 15. Une libération ainsi refusée est signalée et réessayable.
    queue_timeout: 8,
    connection: {
      application_name,
      default_transaction_read_only: true,
      transaction_timeout: 6_000,
    },
  })
  return { sql, db: drizzle(sql, { schema }) }
}

const gd = globalThis as typeof globalThis & { __bugdeloiDeskDb?: Conn }

export const deskDb = () => {
  gd.__bugdeloiDeskDb ??= connectDesk()
  return gd.__bugdeloiDeskDb.db
}

const gt = globalThis as typeof globalThis & { __bugdeloiTravailDb?: Conn }

/** Pool du guichet MCP, séparé de /desk/* : une flotte ne fait pas expirer les battements des autres clients. */
export const travailDb = () => {
  gt.__bugdeloiTravailDb ??= connectDesk(8, 'bugdeloi-travail')
  return gt.__bugdeloiTravailDb.db
}

/** Nom de la base (sans identifiants) pour la page d'état. */
export function databaseName(): string {
  try {
    return new URL(databaseUrl()).pathname.replace(/^\//, '') || '?'
  } catch {
    return '?'
  }
}

/** Ferme le pool et la connexion LISTEN : sans cela, la boucle d'événements ne se vide jamais. */
export async function closeDb(): Promise<void> {
  const c = g.__bugdeloiWebDb
  const d = gd.__bugdeloiDeskDb
  g.__bugdeloiWebDb = undefined
  gd.__bugdeloiDeskDb = undefined
  const t = gt.__bugdeloiTravailDb
  gt.__bugdeloiTravailDb = undefined
  await Promise.all([c, d, t].map((x) => x?.sql.end({ timeout: 5 })))
}
