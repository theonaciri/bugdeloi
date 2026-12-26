#!/usr/bin/env bun
/** Rejuge les dernières pièces de chaque article avec les contrôles du jour, sans appeler de modèle ni rien écrire en base. */
import { ouvrir, type Rapport, verifier } from '@bugdeloi/compilateur'

const m = await ouvrir(process.env.PILOTE_DATABASE_URL ?? '')
const derniers = new Map<string, string>()
for (const r of await m.sql`select article, sortie from travail where genre = 'verifier' and sortie is not null order by fini`)
  derniers.set(r.article, r.sortie)
const [avant, apres, raisons]: Record<string, number>[] = [{}, {}, {}]
const plus = (o: Record<string, number> | undefined, k: string) => {
  if (o) o[k] = (o[k] ?? 0) + 1
}
const passages: string[] = []
let [anomaliesAvant, anomaliesApres] = [0, 0]
const file = [...derniers]
const travailler = async () => {
  for (let x = file.shift(); x; x = file.shift()) {
    const [article, sha] = x
    const r = await m.lire<Rapport>(sha)
    const [source, depot, cahier] = await Promise.all([
      m.lire(r.source),
      m.lire<{ proposition: unknown }>(r.proposition),
      m.lire<{ essais: unknown }>(r.essais),
    ])
    if (!depot.proposition) continue
    const v = await verifier(source as never, depot.proposition as never, cahier.essais as never, r.reveles)
    anomaliesAvant += r.anomalies.length
    anomaliesApres += v.analyse.anomalies.length
    for (const j of r.jugements) plus(avant, j.etat)
    for (const j of v.jugements) {
      plus(apres, j.etat)
      const a = r.jugements.find((y) => y.cle === j.cle)?.etat
      if (a !== j.etat) passages.push(`${article} ${j.cle} : ${a} → ${j.etat}`)
      if (j.etat !== 'admise')
        for (const q of new Set(j.motifs.map((y) => y.replace(/«.*$|essai \d+ : /g, '').slice(0, 70))))
          plus(raisons, `${j.etat} · ${q}`)
    }
  }
}
await Promise.all([travailler(), travailler(), travailler()])
console.log({ avant, apres, anomaliesAvant, anomaliesApres })
for (const [k, n] of Object.entries(raisons ?? {})
  .sort((a, b) => b[1] - a[1])
  .slice(0, 16))
  console.log(n, k)
console.log(passages.length, 'changements')
await m.fermer()
