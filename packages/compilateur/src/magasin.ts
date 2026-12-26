/** Persistance : artefacts immuables, file unique, état courant des règles et journal. */
import { randomUUID } from 'node:crypto'
import { sha256Hex } from '@bugdeloi/core/legi'
import postgres from 'postgres'
import type { Jugement } from './etats.ts'

export type Genre = 'proposer' | 'eprouver' | 'verifier' | 'reparer'
export interface Travail {
  cle: string
  genre: Genre
  article: string
  categorie: string
  entree: Record<string, unknown>
  tentatives: number
  jeton: string
}
/** Ordre de service : finir ce qui est commencé avant d'ouvrir du neuf. */
const PRIORITES: Record<Genre, number> = { verifier: 30, reparer: 20, eprouver: 10, proposer: 0 }
const TENTATIVES = 3

/** JSON à clés triées : la même valeur a toujours la même empreinte. */
export const canonique = (x: unknown): string =>
  JSON.stringify(x, (_, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  )
export const empreinte = (x: unknown) => sha256Hex(canonique(x))

/** Tout vit dans son propre schéma : une base partagée ne mélange jamais candidats et tables publiques. */
export async function ouvrir(url: string, schema = 'compilateur') {
  if (!/^[a-z_][a-z0-9_]*$/.test(schema)) throw new Error('Nom de schéma refusé')
  const sql = postgres(url, { max: 12, onnotice: () => {}, connection: { search_path: schema } })
  const migration = await Bun.file(new URL('../migration.sql', import.meta.url)).text()
  // Deux processus qui ouvrent la même base ne la préparent pas en même temps.
  await sql.begin(async (tx) => {
    await tx`select pg_advisory_xact_lock(hashtext(${`compilateur ${schema}`}))`
    await tx`create schema if not exists ${tx(schema)}`
    await tx.unsafe(migration)
  })
  const json = (x: unknown) => sql.json(x as postgres.JSONValue)

  const deposer = async (genre: string, corps: unknown): Promise<string> => {
    const sha = empreinte({ genre, corps })
    await sql`insert into artefact (sha, genre, corps) values (${sha}, ${genre}, ${json(corps)}) on conflict do nothing`
    return sha
  }
  const lire = async <T>(sha: string): Promise<T> => {
    const [r] = await sql`select corps from artefact where sha = ${sha}`
    if (!r) throw new Error(`Artefact ${sha} absent`)
    return r.corps as T
  }
  const noter = (type: string, article: string, sujet: string | null, donnees: unknown) =>
    sql`insert into journal (type, article, sujet, donnees) values (${type}, ${article}, ${sujet}, ${json(donnees)})`

  /** Idempotent : la clé est l'empreinte de l'entrée. Rend faux si ce travail existait déjà. */
  const demander = async (
    genre: Genre,
    article: string,
    categorie: string,
    entree: Record<string, unknown>,
  ) => {
    const cle = empreinte({ genre, article, entree })
    const r = await sql`insert into travail (cle, genre, article, categorie, entree, priorite)
      values (${cle}, ${genre}, ${article}, ${categorie}, ${json(entree)}, ${PRIORITES[genre]}) on conflict do nothing returning cle`
    return r.length > 0
  }
  /** Rétropression : au-delà de `plafond` vérifications en attente, aucune nouvelle proposition n'est ouverte. */
  const prendre = async (genres: Genre[], plafond: number, bailMs = 600_000): Promise<Travail | null> => {
    const [attente] =
      await sql`select count(*)::int as n from travail where genre in ('verifier', 'reparer') and fini is null`
    const admis = (attente?.n ?? 0) > plafond ? genres.filter((g) => g !== 'proposer') : genres
    if (!admis.length) return null
    const jeton = randomUUID()
    const [t] =
      await sql`update travail set bail = now() + ${bailMs} * interval '1 millisecond', jeton = ${jeton}, tentatives = tentatives + 1
      where cle = (select cle from travail where fini is null and genre in ${sql(admis)} and (bail is null or bail < now())
        order by priorite desc, cree limit 1 for update skip locked) returning *`
    return (t as unknown as Travail) ?? null
  }
  /** Un jeton périmé ne clôt rien : un second agent a repris le travail. */
  const finir = async (t: Travail, sortie: string) =>
    (
      await sql`update travail set fini = now(), sortie = ${sortie}, bail = null where cle = ${t.cle} and jeton = ${t.jeton} and fini is null returning cle`
    ).length > 0
  const echouer = async (t: Travail, message: string) => {
    const [r] =
      await sql`update travail set bail = null, echec = ${message.slice(0, 2000)}, fini = case when tentatives >= ${TENTATIVES} then now() end
      where cle = ${t.cle} and jeton = ${t.jeton} and fini is null returning fini`
    await noter('echec', t.article, t.genre, { message: message.slice(0, 500), abandon: Boolean(r?.fini) })
  }

  /** Panne extérieure : le travail attend et garde tous ses essais. */
  const reporter = async (t: Travail, message: string, attenteMs = 300_000) => {
    await sql`update travail set bail = now() + ${attenteMs} * interval '1 millisecond', jeton = null, tentatives = tentatives - 1
      where cle = ${t.cle} and jeton = ${t.jeton} and fini is null`
    await noter('report', t.article, t.genre, { message: message.slice(0, 200) })
  }

  /** Un changement d'état et son écriture au journal sont une seule transaction. */
  /**
   * Termine une vérification et installe ses états, ensemble ou pas du tout. Un travail dont le bail a été repris, ou qu'une
   * vérification plus récente du même article a dépassé, ne touche ni aux états ni au journal.
   */
  const conclure = (
    t: Travail,
    rapport: string,
    l: (Jugement & { empreinte: string })[],
    note: Record<string, unknown> = {},
  ): Promise<boolean> =>
    sql.begin(async (tx) => {
      const article = t.article
      await tx`select pg_advisory_xact_lock(hashtext(${`compilateur ${article}`}))`
      const [mien] =
        await tx`select 1 from travail where cle = ${t.cle} and jeton = ${t.jeton} and fini is null for update`
      if (!mien) return false
      // Dates comparées dans PostgreSQL : une date JavaScript perd les microsecondes, et l'ancien paraissait plus récent.
      const [plusRecent] = await tx`select 1 from travail where article = ${article} and genre = ${t.genre}
        and cle <> ${t.cle} and fini is not null and sortie is not null
        and cree > (select cree from travail where cle = ${t.cle}) limit 1`
      await tx`update travail set fini = now(), sortie = ${rapport}, bail = null where cle = ${t.cle}`
      if (plusRecent) return false
      await tx`insert into journal (type, article, sujet, donnees) values ('verification', ${article}, null, ${json(note)})`
      const avant = await tx`select cle, etat, empreinte from regle where article = ${article} for update`
      for (const j of l) {
        const a = avant.find((x) => x.cle === j.cle)
        await tx`insert into regle (article, cle, empreinte, etat, motifs, rapport)
          values (${article}, ${j.cle}, ${j.empreinte}, ${j.etat}, ${json(j.motifs)}, ${rapport})
          on conflict (article, cle) do update set empreinte = excluded.empreinte, etat = excluded.etat, motifs = excluded.motifs, rapport = excluded.rapport`
        if (a?.etat !== j.etat || a.empreinte !== j.empreinte)
          await tx`insert into journal (type, article, sujet, donnees) values ('etat', ${article}, ${j.cle}, ${json({ de: a?.etat ?? null, vers: j.etat, motifs: j.motifs })})`
      }
      for (const a of avant.filter((x) => !l.some((j) => j.cle === x.cle))) {
        await tx`delete from regle where article = ${article} and cle = ${a.cle}`
        await tx`insert into journal (type, article, sujet, donnees) values ('retiree', ${article}, ${a.cle}, ${json({ de: a.etat, empreinte: a.empreinte })})`
      }
      return true
    })
  /** Règles dont l'empreinte attendue a changé : elles seules quittent les instantanés. */
  const perimer = (article: string, cles: string[], cause: string) =>
    sql.begin(async (tx) => {
      const l =
        await tx`update regle set etat = 'perimee' where article = ${article} and cle in ${tx(cles)} and etat <> 'perimee' returning cle`
      for (const r of l)
        await tx`insert into journal (type, article, sujet, donnees) values ('etat', ${article}, ${r.cle}, ${json({ vers: 'perimee', motifs: [cause] })})`
      return l.length
    })
  return {
    sql,
    deposer,
    lire,
    noter,
    demander,
    prendre,
    finir,
    echouer,
    reporter,
    conclure,
    perimer,
    fermer: () => sql.end(),
  }
}
export type Magasin = Awaited<ReturnType<typeof ouvrir>>
