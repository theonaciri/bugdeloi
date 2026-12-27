#!/usr/bin/env bun
/**
 * Ce que le noyau garantit et refuse aujourd'hui, figé avant l'unification des formats (docs/ARCHITECTURE.md). Un nouveau format doit
 * redonner les mêmes réponses, tenir les mêmes obligations et refuser les mêmes altérations.
 * Rien n'est repris du certificat sans être recalculé depuis le texte épinglé, et chaque obligation est prouvée de nouveau.
 *   bun replications/noyau/conservation.ts [--smt <nouveau dossier>] [--certificats <dossier>]   compare à la référence, sans l'écrire
 *   bun replications/noyau/conservation.ts --actualiser-reference                              remplace la référence, à relire
 * Code 1 : une garantie a changé. Code 2 : le solveur n'a pas pu retrouver une issue ici ; rien ne la contredit, rien ne la confirme.
 */
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import type { Certificat } from '../../packages/noyau/src/certificat.ts'
import { equivalence, obligations } from '../../packages/noyau/src/preuves.ts'
import { type Programme, programmer } from '../../packages/noyau/src/semantique.ts'
import { prouver } from '../../packages/noyau/src/solveur.ts'
import { verifier } from '../../scripts/noyau.ts'
import {
  type Alteration,
  alterations,
  classer,
  comparer,
  empreintes,
  nomQuestion,
  tenir,
  texteQuestion,
} from './controles-conservation.ts'

const racine = join(import.meta.dir, '../..')
const option = (nom: string) =>
  process.argv.includes(nom) ? process.argv[process.argv.indexOf(nom) + 1] : undefined
const dossierCertificats = option('--certificats') ?? join(racine, 'certificats')
const smtVers = option('--smt')
const actualiser = process.argv.includes('--actualiser-reference')
if (smtVers && existsSync(smtVers))
  throw new Error(`${smtVers} existe déjà : l'export demande un dossier neuf.`)
if (smtVers && actualiser) throw new Error('Exporter ou actualiser la référence, pas les deux.')
const questions = new Map<string, string>()
// Chaque certificat est d'abord recalculé depuis son texte épinglé : une constante changée à la main ne passe pas cette étape.
const { erreurs } = await verifier(dossierCertificats)
if (erreurs.length) throw new Error(`Certificats altérés ou périmés : ${erreurs.slice(0, 3).join(' ; ')}`)
const certificats = readdirSync(dossierCertificats)
  .filter((d) => d.startsWith('LEGIARTI'))
  .sort()
  .map((d) => ({
    c: JSON.parse(readFileSync(join(dossierCertificats, d, 'certificat.json'), 'utf8')) as Certificat,
    source: readFileSync(join(dossierCertificats, d, 'programme.catala_fr'), 'utf8'),
  }))

const file: (() => Promise<void>)[] = []
const articles = []
for (const { c, source } of certificats) {
  const prog = programmer(c.representation.primitives)
  const liste = obligations(prog)
  for (const o of liste) questions.set(nomQuestion(c.article.legiarti, o), texteQuestion(o))
  const a = {
    legiarti: c.article.legiarti,
    num: c.article.num,
    portee: c.portee,
    validite: c.validite,
    // Ce que le certificat affirme, et ce qu'il dit ne pas couvrir.
    ...empreintes(c, source),
    texte: c.article.text_sha256,
    noyau: c.representation.origine,
    perimetre: c.perimetre,
    controles: c.controles,
    dependances: c.dependances.map((d) => `${d.legiarti} ${d.text_sha256}`),
    preuves: await tenir(liste),
    alterations: [] as Alteration[],
  }
  prog.sorties.forEach((s, rang) => {
    s.internes.forEach((i, k) => {
      alterations(i.formule).forEach((formule, n) => {
        const id = `${s.nom}/${i.nom}#${n}`
        const place = a.alterations.push({ id, issue: 'MANQUÉE', par: [], non_tranchees: [] }) - 1
        file.push(async () => {
          const p: Programme = programmer(c.representation.primitives)
          const cible = p.sorties[rang]?.internes[k]
          const [origine, change] = [prog.sorties[rang], p.sorties[rang]]
          if (!cible || !origine || !change) throw new Error('sortie absente')
          cible.formule = formule
          const siennes = obligations(p).filter((o) => o.id.startsWith(`${change.nom}.`))
          const [egale, ...r] = await prouver([equivalence(p, origine, change), ...siennes])
          a.alterations[place] = classer(id, egale, r)
        })
      })
    })
  })
  articles.push(a)
}
const total = file.length
await Promise.all(
  Array.from({ length: 3 }, async () => {
    for (let t = file.shift(); t; t = file.shift()) await t()
  }),
)
const toutes = articles.flatMap((a) => a.alterations)
const compter = (i: string) => toutes.filter((x) => x.issue === i).length
const bilan = JSON.parse(readFileSync(join(dossierCertificats, 'bilan.json'), 'utf8')) as {
  articles: number
  certifies: number
  abstentions: object
}
const reference = {
  certificats: articles.length,
  transcriptions: articles.filter((a) => a.portee === 'transcription').length,
  regles: articles.filter((a) => a.portee === 'règles').length,
  obligations: articles.reduce((n, a) => n + a.preuves.length, 0),
  alterations: {
    total,
    refusees: compter('refusée'),
    sans_effet: compter('sans effet'),
    indeterminees: compter('indéterminée'),
    manquees: compter('MANQUÉE'),
  },
  abstentions: bilan.abstentions,
  articles,
}
if (reference.alterations.manquees) throw new Error('Une altération n’est refusée par aucune obligation.')
const chemin = join(import.meta.dir, 'conservation.json')
const { articles: _, ...resume } = reference
if (actualiser) {
  if (reference.alterations.indeterminees)
    throw new Error('Une référence ne contient aucune issue indéterminée.')
  writeFileSync(chemin, `${JSON.stringify(reference, null, 1)}\n`)
  console.log(JSON.stringify(resume))
  process.exit(0)
}
type Reference = Omit<typeof reference, 'alterations'>
const lue = JSON.parse(readFileSync(chemin, 'utf8')) as Reference
const sansAlterations = (r: Reference) =>
  JSON.stringify({
    ...r,
    alterations: undefined,
    articles: r.articles.map((a) => ({ ...a, alterations: undefined })),
  })
const { contraires, indecis } = comparer(
  lue.articles.flatMap((a) => a.alterations),
  toutes,
)
if (sansAlterations(lue) !== sansAlterations(reference))
  contraires.unshift('certificats, textes, périmètres ou obligations différents')
const muettes = toutes.filter((a) => a.non_tranchees.length).length
console.log(JSON.stringify({ ...resume, alterations_avec_question_non_tranchee_ici: muettes }))
if (contraires.length) {
  console.error(
    `Le noyau ne garantit plus ce que la référence décrit :\n${contraires.slice(0, 20).join('\n')}`,
  )
  process.exit(1)
}
// Toutes les obligations sont tenues et identiques à la référence. Le dossier n'apparaît qu'une fois entier.
if (smtVers) {
  const provisoire = mkdtempSync(join(dirname(resolve(smtVers)), '.questions-'))
  try {
    for (const [nom, texte] of questions) writeFileSync(join(provisoire, nom), texte)
    renameSync(provisoire, smtVers)
  } catch (e) {
    rmSync(provisoire, { recursive: true, force: true })
    throw e
  }
}
if (indecis.length) {
  console.error(`Non concluant ici, faute de réponse du solveur :\n${indecis.slice(0, 20).join('\n')}`)
  process.exit(2)
}
