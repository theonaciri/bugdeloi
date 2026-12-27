#!/usr/bin/env bun
/**
 * Relève l'empreinte des textes et des preuves de la page « Constats choisis et expliqués ». À lancer après avoir relu chaque cas face à ses textes :
 * ce fichier dit « voici ce qui a été lu », et un écart retire le cas de la page.
 */
import {
  lireConstats,
  lireVersions,
  piecesDe,
  SELECTION,
  type Verrou,
} from '../apps/web/src/lib/server/selection.ts'
import { createDb } from '../packages/db/src/index.ts'

const { db, sql } = createDb()
const cas = SELECTION.flatMap((g) => g.cas)
const constats = await lireConstats(db)
const citees = await lireVersions([...new Set([...constats.values()].flatMap((c) => c.cite))], db)
const lu: Verrou = { articles: {}, constats: {} }
for (const id of cas.flatMap((c) => c.constats).sort()) {
  const c = constats.get(id)
  if (!c?.preuve) throw new Error(`${id} : constat inactif ou sans preuve, à retirer de la sélection.`)
  // Un certificat cite aussi des articles de décrets, que la base ne contient pas : seule l'empreinte de la preuve les couvre.
  lu.constats[id] = { preuve: c.preuve, versions: c.cite.filter((v) => citees.has(v)).sort() }
}
const versions = await lireVersions([...new Set(cas.flatMap((c) => piecesDe(c, lu)))], db)
for (const id of [...new Set(cas.flatMap((c) => piecesDe(c, lu)))].sort()) {
  const v = versions.get(id)
  if (!v) throw new Error(`${id} : version absente de la base.`)
  lu.articles[id] = { empreinte: v.empreinte, enVigueur: v.enVigueur }
}
await sql.end()
await Bun.write(
  new URL('../apps/web/src/lib/server/selection.lock.json', import.meta.url),
  `${JSON.stringify(lu, null, 2)}\n`,
)
console.log(`${Object.keys(lu.articles).length} versions, ${Object.keys(lu.constats).length} preuves`)
