#!/usr/bin/env bun
/**
 * Tire l'échantillon de l'épreuve : articles en vigueur dont une fiche de l'ancien guichet est fusionnée, dans l'ordre des
 * empreintes, sans strate ni choix. Aucun n'a servi au pilote ni au réglage. À lancer une seule fois : le fichier fait foi.
 */
import { sha256Hex } from '@bugdeloi/core/legi'
import { createSql } from '../../packages/db/src/client.ts'
import { charger, epingler } from './preparer.ts'

const NOMBRE = 40
const sql = createSql(undefined, { max: 4, connection: { default_transaction_read_only: true } })
const vus = new Set<string>()
for (const f of ['sources', 'calibrage', 'calibrage-long'])
  for (const x of await Bun.file(new URL(`${f}.json`, import.meta.url)).json()) vus.add(x.source.legiarti)
const vivier = (
  await sql`select distinct w.node as id from work_submission w join legal_article a on a.id = w.node and a.text_sha256 = w.text_sha256
    where w.role = 'analyst' and w.status = 'integree' and length(a.content_text) between 60 and 4000
      and a.date_debut <= current_date and (a.date_fin is null or a.date_fin > current_date)`
)
  .map((r) => r.id as string)
  .filter((id) => !vus.has(id))
const cle = (id: string) => sha256Hex(`epreuve-1 ${id}`)
const ids = vivier.sort((a, b) => (cle(a) < cle(b) ? -1 : 1)).slice(0, NOMBRE)
const lignes = new Map((await charger(ids)).map((l) => [l.id, l]))
const liste = []
for (const id of ids) {
  const l = lignes.get(id)
  if (l) liste.push({ strate: 'epreuve', source: await epingler(l) })
}
await Bun.write(new URL('epreuve.json', import.meta.url), `${JSON.stringify(liste, null, 2)}\n`)
console.log(
  'vivier',
  vivier.length,
  'tirés',
  liste.length,
  'notes à lire',
  liste.filter((x) => x.source.note).length,
)
await sql.end()
process.exit()
