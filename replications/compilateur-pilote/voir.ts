#!/usr/bin/env bun
/** Montre un article : texte, règles, essais et verdicts. `voir.ts <LEGIARTI…>` ; sans argument, tous. */
import { ouvrir, type Source, segmenter } from '@bugdeloi/compilateur'

const m = await ouvrir(process.env.PILOTE_DATABASE_URL ?? '')
const ids = process.argv.slice(2)
for (const {
  article,
  rapport,
} of await m.sql`select distinct on (article) article, sortie as rapport from travail where genre = 'verifier' and sortie is not null order by article, (entree->>'tour')::int desc`) {
  if (ids.length && !ids.includes(article)) continue
  const r = await m.lire<any>(rapport)
  const [s, p, e] = await Promise.all([
    m.lire<Source>(r.source),
    m.lire<any>(r.proposition),
    m.lire<any>(r.essais),
  ])
  console.log(`\n═══ ${s.num} ${article}`)
  for (const x of segmenter(s)) console.log(`[${x.id}] ${x.texte}`)
  for (const x of p.proposition?.segments ?? [])
    if (x.statut !== 'regle') console.log(`  ${x.s} ${x.statut} ${x.motif}`)
  for (const x of p.proposition?.faits ?? [])
    console.log(`  · ${x.id} (${x.nature}${x.unite ? ` ${x.unite}` : ''}) « ${x.cite.t} »`)
  for (const x of p.proposition?.regles ?? []) {
    const j = r.jugements.find((y: any) => y.cle === x.cle)
    console.log(
      `  ▸ ${x.cle} [${x.genre}] « ${x.effet.t} » si ${JSON.stringify(x.si)} sauf ${JSON.stringify(x.sauf.map((y: any) => y.si))} ${x.calcul ? JSON.stringify(x.calcul) : ''}\n     → ${j?.etat} ${j?.motifs.join(' | ')}`,
    )
  }
  for (const d of r.diagnostics) console.log(`  ! ${d.regle ?? d.segment} ${d.code} ${d.message}`)
  for (const x of r.resultats) {
    const c = e.essais[x.essai]
    console.log(
      `  ${x.verdict}${r.reveles.includes(x.essai) ? '*' : ''} ${x.essai} ${c.attendu} « ${c.effet.t} » ${c.situation.map((d: any) => `${d.cite.t}=${d.valeur}`).join(' ; ')} ${c.resultat ?? ''} → ${x.regles} ${x.detail}`,
    )
  }
}
await m.fermer()
