#!/usr/bin/env bun
/** `exporter <dossier>` écrit le lot des règles admises ; `verifier <dossier> [base]` le rejoue sans base ni modèle. */
import { exporter, verifierLot } from './lot.ts'
import { ouvrir } from './magasin.ts'

const [commande, dossier, base] = process.argv.slice(2)
if (commande === 'exporter' && dossier) {
  const url = process.env.COMPILATEUR_DATABASE_URL ?? process.env.PILOTE_DATABASE_URL
  if (!url) throw new Error('COMPILATEUR_DATABASE_URL manque.')
  const m = await ouvrir(url)
  const { articles } = await exporter(m, dossier)
  const l = Object.values(articles)
  console.log(`${l.length} articles, ${l.reduce((n, a) => n + a.admises.length, 0)} règles admises`)
  await m.fermer()
} else if (commande === 'verifier' && dossier) {
  const debut = performance.now()
  const c = await verifierLot(dossier, base)
  console.log(
    `${c.rejoues.length} rejoués, ${c.inchanges.length} inchangés, ${c.ecarts.length} écarts, ${Math.round(performance.now() - debut)} ms`,
  )
  for (const e of c.ecarts) console.error(`[ÉCART] ${e}`)
  if (c.ecarts.length) process.exitCode = 1
} else {
  console.error('Usage : cli.ts exporter <dossier> | verifier <dossier> [base]')
  process.exitCode = 2
}
