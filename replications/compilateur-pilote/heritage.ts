#!/usr/bin/env bun
/** Passe toutes les fiches du dépôt dans l'adaptateur. Base LEGI en lecture seule. */
import { readdirSync, readFileSync } from 'node:fs'
import { heriter, type Source } from '@bugdeloi/compilateur'
import { createSql } from '../../packages/db/src/client.ts'

const sql = createSql(undefined, { max: 2, connection: { default_transaction_read_only: true } })
const dossier = new URL('../../corpus/analyses/', import.meta.url).pathname
const fiches = new Map<string, string>()
for (const f of readdirSync(dossier)
  .filter((x) => /^LEGIARTI\d{12}(?:\.v\d+)?\.md$/.test(x))
  .sort((a, b) => a.localeCompare(b, 'fr', { numeric: true })))
  fiches.set(f.slice(0, 20), f)
const n: Record<string, number> = {}
let [segments, classes, refus] = [0, 0, 0]
const ids = [...fiches.keys()]
for (let i = 0; i < ids.length; i += 1000)
  for (const a of await sql`select id, num, text_id, date_debut::text as debut, content_html as html, text_sha256 as sha from legal_article where id in ${sql(ids.slice(i, i + 1000))}`) {
    try {
      const h = heriter(readFileSync(dossier + fiches.get(a.id), 'utf8'), {
        legiarti: a.id,
        num: a.num,
        code: a.text_id,
        date_debut: a.debut,
        date_fin: null,
        html: a.html,
        sha256: a.sha,
        note: false,
        renvois: [],
      } satisfies Source)
      n[h.priorite] = (n[h.priorite] ?? 0) + 1
      segments += h.segments.length
      classes += h.segments.filter((s) => s.classe).length
    } catch {
      refus++
    }
  }
console.log({ fiches: fiches.size, ...n, segments, classes, decoupage_refuse: refus })
await sql.end()
