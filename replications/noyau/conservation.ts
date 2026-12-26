#!/usr/bin/env bun
/**
 * Ce que le noyau garantit et refuse aujourd'hui, figé avant l'unification des formats (docs/ARCHITECTURE.md). Un nouveau format doit
 * redonner les mêmes réponses, tenir les mêmes obligations et refuser les mêmes altérations.
 *   bun replications/noyau/conservation.ts [--verifier] [--smt <dossier>]
 */
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import type { Certificat } from '../../packages/noyau/src/certificat.ts'
import type { Formule } from '../../packages/noyau/src/formule.ts'
import { equivalence, type Obligation, obligations } from '../../packages/noyau/src/preuves.ts'
import { type Programme, programmer } from '../../packages/noyau/src/semantique.ts'
import { prouver } from '../../packages/noyau/src/solveur.ts'

/** Mêmes altérations que l'essai du noyau : opérateur, borne décalée, membre oublié. */
export function alterations(f: Formule): Formule[] {
  if (f.f === 'cmp') {
    const autre = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': '<=' } as const
    return [{ ...f, op: autre[f.op] }]
  }
  if (f.f === 'non') return alterations(f.a).map((a) => ({ f: 'non', a }))
  if (f.f === 'var') return []
  return [
    ...f.l.map((_, i): Formule => ({ f: f.f, l: f.l.filter((__, k) => k !== i) })),
    ...f.l.flatMap((x, i) =>
      alterations(x).map((y): Formule => ({ f: f.f, l: f.l.map((z, k) => (k === i ? y : z)) })),
    ),
  ]
}
const racine = join(import.meta.dir, '../..')
const smtVers = process.argv.includes('--smt') ? process.argv[process.argv.indexOf('--smt') + 1] : undefined
if (smtVers) mkdirSync(smtVers, { recursive: true })
const ecrireSmt = (nom: string, o: Obligation) => {
  if (smtVers)
    writeFileSync(
      join(smtVers, `${nom}.${sha256Hex(o.id).slice(0, 10)}.${o.attendu}.smt2`),
      `; ${o.id}\n; ${o.enonce}\n(set-logic ALL)\n${o.smt}\n(check-sat)\n`,
    )
}
const certificats = readdirSync(join(racine, 'certificats'))
  .filter((d) => d.startsWith('LEGIARTI'))
  .sort()
  .map(
    (d) => JSON.parse(readFileSync(join(racine, 'certificats', d, 'certificat.json'), 'utf8')) as Certificat,
  )

const file: (() => Promise<void>)[] = []
const articles = certificats.map((c) => {
  const prog = programmer(c.representation.primitives)
  const liste = obligations(prog)
  for (const o of liste) ecrireSmt(c.article.legiarti, o)
  const a = {
    legiarti: c.article.legiarti,
    num: c.article.num,
    portee: c.portee,
    validite: c.validite,
    // Ce que le certificat affirme, et ce qu'il dit ne pas couvrir.
    representation: c.empreintes.representation,
    programme: c.empreintes.programme,
    perimetre: c.perimetre,
    controles: c.controles,
    dependances: c.dependances.map((d) => `${d.legiarti} ${d.text_sha256}`),
    obligations: liste.map((o) => ({ id: o.id, enonce: o.enonce, attendu: o.attendu })),
    alterations: [] as { id: string; issue: 'refusée' | 'sans effet' | 'MANQUÉE'; par: string[] }[],
  }
  prog.sorties.forEach((s, rang) => {
    s.internes.forEach((i, k) => {
      alterations(i.formule).forEach((formule, n) => {
        const id = `${s.nom}/${i.nom}#${n}`
        const place = a.alterations.push({ id, issue: 'MANQUÉE', par: [] }) - 1
        file.push(async () => {
          const p: Programme = programmer(c.representation.primitives)
          const cible = p.sorties[rang]?.internes[k]
          const [origine, change] = [prog.sorties[rang], p.sorties[rang]]
          if (!cible || !origine || !change) throw new Error('sortie absente')
          cible.formule = formule
          const siennes = obligations(p).filter((o) => o.id.startsWith(`${change.nom}.`))
          const [egale, ...r] = await prouver([equivalence(p, origine, change), ...siennes])
          const par = r.filter((x) => !x.tenue).map((x) => `${x.id} : ${x.reponse}`)
          a.alterations[place] = {
            id,
            issue: par.length ? 'refusée' : egale?.tenue ? 'sans effet' : 'MANQUÉE',
            par,
          }
        })
      })
    })
  })
  return a
})
const total = file.length
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let t = file.shift(); t; t = file.shift()) await t()
  }),
)
const toutes = articles.flatMap((a) => a.alterations)
const compter = (i: string) => toutes.filter((x) => x.issue === i).length
const bilan = JSON.parse(readFileSync(join(racine, 'certificats/bilan.json'), 'utf8')) as {
  articles: number
  certifies: number
  abstentions: object
}
const reference = {
  certificats: articles.length,
  transcriptions: articles.filter((a) => a.portee === 'transcription').length,
  regles: articles.filter((a) => a.portee === 'règles').length,
  obligations: articles.reduce((n, a) => n + a.obligations.length, 0),
  alterations: {
    total,
    refusees: compter('refusée'),
    sans_effet: compter('sans effet'),
    manquees: compter('MANQUÉE'),
  },
  abstentions: bilan.abstentions,
  articles,
}
const chemin = join(import.meta.dir, 'conservation.json')
const texte = `${JSON.stringify(reference, null, 1)}\n`
const normal = (s: string) => JSON.stringify(JSON.parse(s))
if (process.argv.includes('--verifier')) {
  if (normal(readFileSync(chemin, 'utf8')) !== normal(texte)) {
    console.error('Le noyau ne garantit plus, ou ne refuse plus, exactement ce que la référence décrit.')
    process.exit(1)
  }
} else writeFileSync(chemin, texte)
const { articles: _, ...resume } = reference
console.log(JSON.stringify(resume))
