#!/usr/bin/env bun
/**
 * Retire un mot plein au début ou à la fin de chaque citation d'une règle admise, puis la rejuge avec les mêmes essais. Une règle
 * encore admise a perdu un mot sans que personne ne le voie. Catala n'est pas rappelé : le sens calculé ne change pas.
 */
import { type Rapport, rejeter } from '../../packages/compilateur/src/chaine.ts'
import type { Citation, Proposition } from '../../packages/compilateur/src/contrat.ts'
import { controler } from '../../packages/compilateur/src/controle.ts'
import { confronter, type Essai } from '../../packages/compilateur/src/essais.ts'
import { juger } from '../../packages/compilateur/src/etats.ts'
import { analyser } from '../../packages/compilateur/src/logique.ts'
import { ouvrir } from '../../packages/compilateur/src/magasin.ts'
import { type Source, segmenter } from '../../packages/compilateur/src/source.ts'

const VIDES = new Set(
  'le la les l un une du de des d au aux à en par pour dans sur ce cet cette ces son sa ses leur leurs est sont a ont doit doivent peut peuvent qui que qu n ne s se y il ils elle elles tout toute tous toutes chaque cas'.split(
    ' ',
  ),
)
const m = await ouvrir(process.env.PILOTE_DATABASE_URL ?? '')
const derniers = new Map<string, string>()
for (const r of await m.sql`select article, sortie from travail where genre = 'verifier' and sortie is not null order by fini`)
  derniers.set(r.article, r.sortie)

/** La même citation sans son premier ou son dernier mot plein. */
function raccourcir(c: Citation): Citation[] {
  const l = [...c.t.matchAll(/[\p{L}\d]+(?:-[\p{L}\d]+)*/gu)]
  const pleins = l.filter((x) => !VIDES.has(x[0].toLowerCase()))
  if (pleins.length < 2) return []
  const [premier, dernier] = [pleins[0], pleins.at(-1)]
  const debut = l.find((x) => x.index > (premier?.index ?? 0))
  const fin = l.findLast((x) => x.index < (dernier?.index ?? 0))
  return [
    ...(debut ? [{ ...c, t: c.t.slice(debut.index) }] : []),
    ...(fin ? [{ ...c, t: c.t.slice(0, fin.index + fin[0].length) }] : []),
  ]
}
let [admises, essayees] = [0, 0]
const survivantes: string[] = []
for (const [article, sha] of derniers) {
  const r = await m.lire<Rapport>(sha)
  const [source, depot, cahier] = await Promise.all([
    m.lire<Source>(r.source),
    m.lire<{ proposition: Proposition | null }>(r.proposition),
    m.lire<{ essais: Essai[] }>(r.essais),
  ])
  const p = depot.proposition
  if (!p) continue
  const g = segmenter(source)
  const juge = async (q: Proposition, cle: string) => {
    const regle = q.regles.find((x) => x.cle === cle)
    if (!regle) return ''
    return juger(regle, {
      proposition: q,
      diagnostics: controler(q, source, g),
      analyse: await analyser(q),
      resultats: confronter(q, cahier.essais, g),
      catala: new Set(q.regles.map((x) => x.cle)),
      rejete: rejeter(q, cahier.essais, g, r.reveles),
      reveles: r.reveles,
    }).etat
  }
  for (const regle of p.regles) {
    if ((await juge(p, regle.cle)) !== 'admise') continue
    admises++
    const remplacer = (quoi: string, q: Proposition) => ({ quoi, q })
    const avec = (x: Partial<typeof regle>): Proposition => ({
      ...p,
      regles: p.regles.map((y) => (y === regle ? { ...y, ...x } : y)),
    })
    const texte = JSON.stringify([regle.si, regle.sauf, regle.calcul])
    const variantes = [
      ...raccourcir(regle.effet).map((c) =>
        remplacer(`effet « ${regle.effet.t} » → « ${c.t} »`, avec({ effet: c })),
      ),
      ...(regle.destinataire ? raccourcir(regle.destinataire) : []).map((c) =>
        remplacer(`personne « ${regle.destinataire?.t} » → « ${c.t} »`, avec({ destinataire: c })),
      ),
      ...p.faits
        .filter((f) => texte.includes(`"${f.id}"`))
        .flatMap((f) =>
          raccourcir(f.cite).map((c) =>
            remplacer(`fait « ${f.cite.t} » → « ${c.t} »`, {
              ...p,
              faits: p.faits.map((x) => (x === f ? { ...x, cite: c } : x)),
            }),
          ),
        ),
    ]
    for (const v of variantes) {
      essayees++
      if ((await juge(v.q, regle.cle)) === 'admise') survivantes.push(`${article} ${regle.cle} ${v.quoi}`)
    }
  }
}
console.log(survivantes.join('\n'))
console.log({ admises, essayees, survivantes: survivantes.length })
await m.fermer()
