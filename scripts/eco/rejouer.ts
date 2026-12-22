/** Compare les deux représentations des mêmes dépôts, sans appel de modèle ni écriture en base. */
import { isDeepStrictEqual } from 'node:util'
import { analyserCourt } from '../../apps/web/src/lib/server/eco.ts'
import { lireArticle } from '../../apps/web/src/lib/server/travail.ts'
import { type Champ, controler, decouper, lireFormulaire, relever } from '../../packages/core/src/fiche.ts'
import { createDb } from '../../packages/db/src/index.ts'

const champ = (c: Champ) => [c.nom, c.type, c.sens]
const { db, sql } = createDb()
let complet = 0,
  compact = 0,
  n = 0,
  ecarts = 0
try {
  const lignes = (await Bun.file(`${import.meta.dir}/calibration.csv`).text()).trim().split('\n').slice(1)
  for (const l of lignes) {
    const [id, hash] = l.split(',')
    if (!id) throw Error('Identifiant absent')
    const s = await db.transaction((tx) => lireArticle(tx, id), { accessMode: 'read only' })
    if (hash !== s.sha256) throw Error(id)
    const [depot] =
      await sql`select form from work_submission where node=${id} and text_sha256=${s.sha256} and model='subq-savant-1.4-free' and role='analyst' and status in ('refusee','integree') and created_at<'2026-12-22 11:10:00+00' order by created_at,id limit 1`
    if (!depot) throw Error(id)
    const f = lireFormulaire(depot.form)
    const court = {
      segments: f.segments.map((x) => [x.id, x.classe, x.raison]),
      mesures: f.mesures.map((x) => [x.id, x.usage, x.explication]),
      entrees: f.entrees.map(champ),
      resultats: f.resultats.map(champ),
      regles: f.regles.map((x) => [x.segments, x.si, x.alors, ...(x.sauf ? [x.sauf] : [])]),
      exemples: f.exemples.map((x) => [x.cas, x.mesures, x.donnees, x.resultat]),
      enumerations: f.enumerations,
      structures: f.structures,
      ambiguites: f.ambiguites,
      confirmations: f.confirmations,
    }
    const r = analyserCourt(s, court)
    const segments = decouper(s.html)
    if (
      !isDeepStrictEqual(r.form, f) ||
      !isDeepStrictEqual(r.erreurs, controler(f, segments, relever(segments)))
    ) {
      console.error(id, 'écart de formulaire ou de diagnostics')
      ecarts++
    }
    complet += JSON.stringify(f).length
    compact += JSON.stringify(court).length
    n++
  }
  console.log(JSON.stringify({ n, ecarts, complet, compact }))
  if (ecarts) process.exitCode = 1
} finally {
  await sql.end()
}
