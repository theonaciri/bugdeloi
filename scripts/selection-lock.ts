#!/usr/bin/env bun
/**
 * Relève l'empreinte des textes et des preuves de la page « Constats choisis et expliqués ». À lancer après avoir relu chaque cas face à ses textes :
 * ce fichier dit « voici ce qui a été lu », et un écart retire le cas de la page. Rien n'est écrit si une seule version manque.
 */
import {
  HORS_CODES,
  lireConstats,
  lireVersions,
  piecesDe,
  releverVerrou,
  SELECTION,
} from '../apps/web/src/lib/server/selection.ts'
import { createDb } from '../packages/db/src/index.ts'

const { db, sql } = createDb()
const constats = await lireConstats(db)
const declarees = SELECTION.flatMap((g) => g.cas.flatMap((c) => piecesDe(c, { articles: {}, constats: {} })))
const versions = await lireVersions(
  [...new Set([...declarees, ...[...constats.values()].flatMap((c) => c.cite)])],
  db,
)
await sql.end()
const lu = releverVerrou(SELECTION, constats, versions, HORS_CODES)
await Bun.write(
  new URL('../apps/web/src/lib/server/selection.lock.json', import.meta.url),
  `${JSON.stringify(lu, null, 2)}\n`,
)
console.log(`${Object.keys(lu.articles).length} versions, ${Object.keys(lu.constats).length} preuves`)
