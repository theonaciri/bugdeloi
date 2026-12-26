/** Règles tirées au hasard (graine fixe) : ce que Z3 affirme doit tenir devant l'évaluateur, et réciproquement. */
import { expect, test } from 'bun:test'
import type { Citation, Fait, Formule, Terme } from './contrat.ts'
import { type Donnees, evaluer, interroger, monde, type Question, typerFormule } from './logique.ts'

const c = (t: string): Citation => ({ s: 'A1', t })
const FAITS: Fait[] = [
  { id: 'a', cite: c('a'), nature: 'montant' },
  { id: 'b', cite: c('b'), nature: 'montant' },
  { id: 'taux', cite: c('taux'), nature: 'taux' },
  { id: 'n', cite: c('n'), nature: 'nombre', unite: 'mois' },
  { id: 'd', cite: c('d'), nature: 'date' },
  { id: 'e', cite: c('e'), nature: 'date' },
  { id: 'p', cite: c('p'), nature: 'oui_non' },
  { id: 'q', cite: c('q'), nature: 'oui_non' },
]
const carte = new Map(FAITS.map((f) => [f.id, f]))
let etat = 20261226
const alea = () => {
  etat = (Math.imul(etat, 1_103_515_245) + 12_345) >>> 0
  return (etat >>> 8) / 2 ** 24
}
const un = <T>(l: readonly T[]): T => l[Math.floor(alea() * l.length)] as T

const MONTANTS = ['10 euros', '199,50 euros', '43 000 000 euros', '3 euros']
const TAUX = ['2 %', '33 %', '7,5 %']
const DUREES = ['trois mois', '15 jours', '2 ans', 'un mois']
const DATES = ['1er janvier 2015', '31 janvier 1998', '29 février 2024', '1er juillet 2045']

function montant(p = 0): Terme {
  const x = alea()
  if (p > 1 || x < 0.45) return un([{ fait: 'a' }, { fait: 'b' }])
  if (x < 0.65) return { mesure: c(un(MONTANTS)) }
  if (x < 0.8)
    return {
      fois: [montant(p + 1), un([{ mesure: c(un(TAUX)) }, { mesure: c(un(TAUX)) }, { fait: 'taux' }])],
    }
  const [y, z] = [montant(p + 1), montant(p + 1)]
  return un([{ plus: [y, z] }, { moins: [y, z] }, { min: [y, z] }, { max: [y, z] }])
}
function date(p = 0): Terme {
  const x = alea()
  if (p > 1 || x < 0.45) return un([{ fait: 'd' }, { fait: 'e' }])
  if (x < 0.65) return { mesure: c(un(DATES)) }
  return { decale: date(p + 1), de: c(un(DUREES)), sens: un([1, -1] as const) }
}
const CMP = ['<', '<=', '>', '>=', '='] as const
function formule(p = 0): Formule {
  const x = alea()
  if (p < 2 && x < 0.2) return { non: formule(p + 1) }
  if (p < 2 && x < 0.55) {
    const l = Array.from({ length: 2 + Math.floor(alea() * 2) }, () => formule(p + 1))
    return alea() < 0.6 ? { et: l } : { ou: l }
  }
  if (x < 0.65) return { vrai: un(['p', 'q']) }
  if (x < 0.8) return { cmp: un(CMP), a: montant(), b: montant() }
  if (x < 0.95) return { cmp: un(CMP), a: date(), b: date() }
  return { cmp: un(CMP), a: { fait: 'n' }, b: { mesure: c(un(['trois mois', '2 ans'])) } }
}
const iso = (j: number) => new Date(j * 86_400_000).toISOString().slice(0, 10)
const JOURS = ['2015-01-01', '1998-01-31', '2024-02-29', '2045-07-01', '2014-12-31', '1998-02-28'].map(
  (x) => Date.parse(x) / 86_400_000,
)
const donnees = (): Donnees => {
  const euros = () =>
    un([
      `${Math.floor(alea() * 400)}.${10 + Math.floor(alea() * 90)}`,
      '43000000',
      '43000000.01',
      '10',
      '199.5',
      '0',
    ])
  const jour = () => iso(un(JOURS) + un([-1, 0, 0, 1, 15, 28, 31, 90, -31, 365]))
  return {
    a: euros(),
    b: euros(),
    taux: un(['2', '33', '7.5', '0', '100']),
    n: String(un([0, 2, 3, 4, 24, 25])),
    d: jour(),
    e: jour(),
    p: alea() < 0.5,
    q: alea() < 0.5,
  }
}

const REGLES = Array.from({ length: 1200 }, () => formule())
/** Un arrondi ou un mois est majoré dans le solveur : son `sat` est une piste, à rejouer. */
const approche = (f: Formule) => /"fois"|"decale"/.test(JSON.stringify(f))

test('« impossible » selon Z3 n’est contredit par aucune situation tirée', async () => {
  for (const f of REGLES) typerFormule(f, carte)
  const questions: Question[] = REGLES.map((f, i) => ({
    id: String(i),
    faits: FAITS.map((x) => x.id),
    poser: (e, m) => e.formule(f, m),
  }))
  const rep = await interroger(questions, FAITS)
  const fautes: string[] = []
  const vus = { sat: 0, unsat: 0, unknown: 0 }
  REGLES.forEach((f, i) => {
    const r = rep.get(String(i))
    if (!r) throw new Error('sans réponse')
    vus[r.etat]++
    if (r.etat === 'sat' && !approche(f) && evaluer(f, monde(FAITS, r.donnees)) !== true)
      fautes.push(`sat démenti : ${JSON.stringify(f)} ${JSON.stringify(r.donnees)}`)
    if (r.etat === 'unsat')
      for (let k = 0; k < 400; k++) {
        const d = donnees()
        if (evaluer(f, monde(FAITS, d)) !== true) continue
        fautes.push(`unsat démenti : ${JSON.stringify(f)} ${JSON.stringify(d)}`)
        break
      }
  })
  if (process.env.HASARD) console.log(vus, fautes.length, fautes.slice(0, 12))
  expect(fautes).toEqual([])
  expect(vus.unsat).toBeGreaterThan(20)
}, 60_000)

test('une réponse donnée malgré une inconnue ne change avec aucune valeur de cette inconnue', () => {
  let tenues = 0
  for (const f of REGLES)
    for (let k = 0; k < 4; k++) {
      const d = donnees()
      const cache = un(FAITS).id
      const v = evaluer(f, monde(FAITS, { ...d, [cache]: null }))
      if (v === null) continue
      tenues++
      for (let j = 0; j < 5; j++)
        expect(evaluer(f, monde(FAITS, { ...d, [cache]: donnees()[cache] ?? null }))).toBe(v)
    }
  expect(tenues).toBeGreaterThan(1000)
})
