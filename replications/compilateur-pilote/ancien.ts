#!/usr/bin/env bun
/**
 * Mesure l'ancien circuit : le code du guichet, inchangé, sur une base isolée, avec les mêmes articles et les mêmes modèles
 * que le nouveau. Seule l'analyse (N0 à « retenue ») est rejouée : la PR, la CI, la traduction et ses tests viennent en plus.
 *
 *   DATABASE_URL=<base isolée et migrée> bun ancien.ts charger 16
 *   DATABASE_URL=<base isolée> bun ancien.ts lancer
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { clients, extraire, type Mesure, PROFILS, type Source } from '@bugdeloi/compilateur'
import type postgres from 'postgres'
import { newDeskTask } from '../../apps/web/src/lib/server/desk-catalog.ts'
import { travailSurface } from '../../apps/web/src/lib/server/travail-mcp.ts'
import { createDb, createSql, DEFAULT_DATABASE_URL } from '../../packages/db/src/client.ts'
import { deskTask } from '../../packages/db/src/schema.ts'
import sources from './sources.json'

const url = process.env.DATABASE_URL ?? ''
if (!url || /\/bugdeloi(?:\?|$)/.test(url)) throw new Error('DATABASE_URL doit viser une base isolée.')
const { db, sql } = createDb(url)
const journal = new URL(process.env.APPELS ?? 'ancien-appels.jsonl', import.meta.url)

if (process.argv[2] === 'charger') {
  const prod = createSql(DEFAULT_DATABASE_URL, {
    max: 2,
    connection: { default_transaction_read_only: true },
  })
  // Un article sur deux du vivier du guichet, dans l'ordre du tirage : les 17 cas d'audit, souvent abrogés, n'y passent pas.
  const ids = (sources as { strate: string; source: Source }[])
    .filter((x) => x.strate !== 'erreur_echappee')
    .filter((_, i) => i % 2 === 0)
    .slice(0, Number(process.argv[3] ?? 16))
    .map((x) => x.source.legiarti)
  const copier = async (table: string, lignes: postgres.RowList<postgres.Row[]>) => {
    const [c] =
      await sql`select string_agg(quote_ident(column_name), ', ') as l from information_schema.columns where table_name = ${table} and is_generated = 'NEVER'`
    for (const { j } of lignes)
      await sql.unsafe(
        `insert into ${table} (${c?.l}) select ${c?.l} from jsonb_populate_record(null::${table}, $1::text::jsonb) on conflict do nothing`,
        [j],
      )
  }
  await copier('legal_text', await prod`select to_jsonb(x)::text as j from legal_text x`)
  await copier(
    'legal_section',
    await prod`with recursive s as (select x.* from legal_section x join legal_article a on a.section_id = x.id where a.id in ${prod(ids)}
      union select p.* from legal_section p join s on s.parent_id = p.id) select to_jsonb(s)::text as j from s`,
  )
  const lies =
    await prod`select distinct target_id as id from legal_link where article_id in ${prod(ids)} and target_id like 'LEGIARTI%'`
  await copier(
    'legal_article',
    await prod`select to_jsonb(x)::text as j from legal_article x where id in ${prod([...ids, ...lies.map((x) => x.id as string)])}`,
  )
  await copier(
    'legal_link',
    await prod`select to_jsonb(x)::text as j from legal_link x where article_id in ${prod(ids)}`,
  )
  // Les articles liés servent d'extraits, comme en production : déjà traités, ils ne sont pas distribués.
  await sql`insert into article_status (article_id, level) select id, 'N4' from legal_article where not id in ${sql(ids)} on conflict do nothing`
  for (const a of await prod`select a.*, t.title from legal_article a join legal_text t on t.id = a.text_id where a.id in ${prod(ids)}`) {
    await sql`insert into article_status (article_id, level) values (${a.id}, 'N0') on conflict do nothing`
    const jour = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : null)
    const t = newDeskTask(
      {
        id: a.id,
        text: a.content_text,
        hash: a.text_sha256,
        dateDebut: jour(a.date_debut),
        dateFin: jour(a.date_fin),
        codeTitle: a.title,
        articleNumber: a.num,
        notaHtml: a.nota_html,
      } as never,
      'analyst',
    )
    await db
      .insert(deskTask)
      .values(t as never)
      .onConflictDoNothing()
  }
  console.log(ids.length, 'articles,', lies.length, 'articles liés')
  await prod.end()
  await sql.end()
  process.exit()
}

const surface = travailSurface(() => db)
const appeler = clients(mkdtempSync(join(tmpdir(), 'bdl-ancien-')))
const consigne = `${surface.instructions}\nTu n'as pas d'outil ici : réponds seulement par l'objet JSON du paramètre "formulaire" de deposer_travail, sans autre mot.`
const ecrire = async (x: unknown) => {
  const f = Bun.file(journal)
  await Bun.write(journal, `${(await f.exists()) ? await f.text() : ''}${JSON.stringify(x)}\n`)
}
let verrou = Promise.resolve()
const noter = (x: { mesure: Mesure } & Record<string, unknown>) => {
  verrou = verrou.then(() => ecrire(x))
  return verrou
}
const FIN = Date.now() + Number(process.env.BUDGET_MS ?? 900_000)

async function agent(p: (typeof PROFILS)[keyof typeof PROFILS], n: number) {
  const args = {
    modele: p.modele,
    famille: p.famille,
    raisonnement: p.effort,
    role: 'analyser',
    pseudo: `pilote-${n}`,
  }
  let vides = 0
  while (Date.now() < FIN && vides < 12) {
    // Une session neuve par tâche : le contexte le plus court que l'ancien circuit permette.
    let r = await surface.call({ name: 'prendre_travail', arguments: args })
    let texte = String((r as { content: { text: string }[] }).content[0]?.text)
    const bail = /^BAIL : (\S+)/m.exec(texte)?.[1]
    if (!bail) {
      vides++
      await Bun.sleep(5000)
      continue
    }
    vides = 0
    const tache = /LEGIARTI\d{12}/.exec(texte)?.[0]
    let fil = texte
    for (let essai = 1; essai <= 8; essai++) {
      const { texte: rep, mesure } = await appeler(p, consigne, fil)
      const formulaire = extraire(rep)
      r = await surface.call({ name: 'deposer_travail', arguments: { bail, formulaire: formulaire ?? {} } })
      texte = String((r as { content: { text: string }[] }).content[0]?.text)
      const issue = /^(?:DÉJÀ )?ACCEPTÉ/.test(texte)
        ? 'accepte'
        : /^À CORRIGER/.test(texte)
          ? 'refuse'
          : 'suite'
      await noter({ article: tache, essai, issue, mesure })
      // L'accusé remet déjà la tâche suivante à la même session : elle est rendue pour rester à une tâche par contexte.
      const suivant = /^BAIL : (\S+)/m.exec(texte)?.[1]
      if (suivant && suivant !== bail) {
        await sql`update desk_task set lease_digest = null, lease_handle = null, lease_family = null, lease_started_at = null, lease_expires_at = null, lease_context = null where lease_expires_at > now() and lease_context->>'session' = ${/^SESSION : (\S+)/m.exec(texte)?.[1] ?? ''}`
        break
      }
      if (issue === 'accepte' || /clos|Tâche rendue|TERMINÉE/.test(texte)) break
      fil = `${fil}\n\n<ta réponse>\n${rep}\n</ta réponse>\n\n${texte}`
    }
  }
}
const profil = (nom: string) => PROFILS[nom as keyof typeof PROFILS]
const [A, B] = [profil(process.env.AUTEUR ?? 'astra'), profil(process.env.ESSAYEUR ?? 'helium')]
const debut = performance.now()
await Promise.all([1, 2, 3, 4].flatMap((n) => [agent(A, n), agent(B, n)]))
await verrou
console.log('durée', Math.round((performance.now() - debut) / 1000), 's')
console.table(
  await sql`select status, step, count(*)::int as n from work_submission group by 1, 2 order by 3 desc`,
)
await sql.end()
