#!/usr/bin/env bun
import { pieces } from '../apps/web/src/lib/server/selection.ts'
/**
 * Relève l'empreinte des textes et des preuves de la page « Constats choisis et expliqués ». À lancer après avoir relu chaque cas face à ses textes :
 * ce fichier dit « voici ce qui a été lu », et un écart retire le cas de la page.
 */
import { createDb } from '../packages/db/src/index.ts'

const { db, sql } = createDb()
const { articles, constats } = await pieces(db)
await sql.end()
const trier = <T>(l: [string, T][]) => Object.fromEntries(l.sort(([a], [b]) => a.localeCompare(b)))
await Bun.write(
  new URL('../apps/web/src/lib/server/selection.lock.json', import.meta.url),
  `${JSON.stringify(
    {
      articles: trier(
        [...articles].map(([id, { sha256, enVigueur }]) => [id, { sha256, enVigueur }] as [string, unknown]),
      ),
      constats: trier([...constats].map(([id, { preuve }]) => [id, preuve] as [string, unknown])),
    },
    null,
    2,
  )}\n`,
)
console.log(`${articles.size} versions, ${constats.size} preuves`)
