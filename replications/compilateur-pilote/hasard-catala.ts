/** bun replications/compilateur-pilote/hasard-catala.ts [graine] [situations]
 * Tirages adaptés de logique.hasard.test.ts. Les assertions de programme utilisent appliquer.
 */
import { programme } from '../../packages/compilateur/src/catala.ts'
import { executer } from '../../packages/compilateur/src/chaine.ts'
import type { Citation, Fait, Formule, Regle, Terme } from '../../packages/compilateur/src/contrat.ts'
import type { Donnees } from '../../packages/compilateur/src/logique.ts'

const graine = Number(process.argv[2] ?? 20261226)
const total = Number(process.argv[3] ?? 10000)
if (
  !Number.isInteger(graine) ||
  graine < 0 ||
  graine > 0xffffffff ||
  !Number.isSafeInteger(total) ||
  total < 1
)
  throw Error('Graine uint32 et nombre positif attendus')
const c = (t: string): Citation => ({ s: 'A1', t })
const FAITS: Fait[] = [
  { id: 'a', cite: c('a'), nature: 'montant' },
  { id: 'b', cite: c('b'), nature: 'montant' },
  { id: 'taux', cite: c('taux'), nature: 'taux' },
  { id: 'n', cite: c('n'), nature: 'nombre', unite: 'mois' },
  { id: 'sem', cite: c('sem'), nature: 'nombre', unite: 'semaine' },
  { id: 'an', cite: c('an'), nature: 'nombre', unite: 'an' },
  { id: 'd', cite: c('d'), nature: 'date' },
  { id: 'e', cite: c('e'), nature: 'date' },
  { id: 'p', cite: c('p'), nature: 'oui_non' },
  { id: 'q', cite: c('q'), nature: 'oui_non' },
]
let etat = graine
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
    const l = Array.from({ length: Math.floor(alea() * 4) }, () => formule(p + 1))
    return alea() < 0.6 ? { et: l } : { ou: l }
  }
  if (x < 0.65) return { vrai: un(['p', 'q']) }
  if (x < 0.8) return { cmp: un(CMP), a: montant(), b: montant() }
  if (x < 0.95) return { cmp: un(CMP), a: date(), b: date() }
  return { cmp: un(CMP), a: { fait: 'n' }, b: { mesure: c(un(['trois mois', '2 ans'])) } }
}
const iso = (j: number) => new Date(j * 86_400_000).toISOString().slice(0, 10)
const JOURS = ['1960-02-29', '1998-01-31', '2024-02-29', '2045-07-01', '2014-12-31', '1998-02-28'].map(
  (x) => Date.parse(x) / 86_400_000,
)
const donnees = (): Donnees => {
  const euros = () =>
    un([
      `${Math.floor(alea() * 400)}.${10 + Math.floor(alea() * 90)}`,
      '43000000',
      '43000000.01',
      '0.01',
      '0.03',
      '0.05',
      '10',
      '199.5',
      '0',
    ])
  const jour = () => iso(un(JOURS) + un([-1, 0, 0, 1, 15, 28, 31, 90, -31, 365]))
  return {
    a: euros(),
    b: euros(),
    taux: un(['2', '33', '7.5', '50', '50', '0', '100']),
    n: String(un([0, 2, 3, 4, 24, 25])),
    sem: String(un([0, 1, 7])),
    an: String(un([0, 1, 2])),
    d: jour(),
    e: jour(),
    p: alea() < 0.5,
    q: alea() < 0.5,
  }
}

const a = { fait: 'a' },
  b = { fait: 'b' },
  t = { fait: 'taux' },
  d = { fait: 'd' },
  e = { fait: 'e' }
const produit: Terme = { fois: [{ moins: [a, b] }, t] }
const cibles: Terme[] = [
  { fois: [a, { mesure: c('50 %') }] },
  produit,
  { fois: [t, produit] },
  ...[1, -1].flatMap((sens) =>
    ['un mois', '2 ans'].map((de) => ({ decale: d, de: c(de), sens: sens as 1 | -1 })),
  ),
  { moins: [d, e] },
  { plus: [{ fait: 'an' }, { fait: 'n' }] },
  { max: [{ fait: 'sem' }, { mesure: c('15 jours') }] },
  { min: [a, b] },
  { max: [produit, a] },
  t,
]
const source = {
  num: '1',
  legiarti: 'Simulation',
  code: '',
  date_debut: '',
  date_fin: null,
  html: '',
  sha256: '',
  note: false,
  renvois: [],
}
type Serie = { r: Regle; cas: Donnees[] }
async function tester(l: Serie[]): Promise<void> {
  const code = programme(
    source,
    l.map((x) => x.r),
    FAITS,
    new Map(l.map((x) => [x.r.cle, x.cas])),
  )
  const ok = await executer(
    code,
    l.map((x) => x.r.cle),
  )
  if (ok.size === l.length) return
  if (l.length > 1) {
    for (const x of l) await tester([x])
  } else {
    const x = l[0] as Serie
    if (x.cas.length === 1) throw Error('Échec Catala (compilation ou assertion) ' + JSON.stringify(x))
    const m = Math.floor(x.cas.length / 2)
    await tester([{ ...x, cas: x.cas.slice(0, m) }])
    await tester([{ ...x, cas: x.cas.slice(m) }])
  }
}
let comparees = 0,
  i = 0
while (comparees < total) {
  const lot: Serie[] = []
  let taille = 0
  while (taille < 400 && comparees + taille < total) {
    const cible = i % 24
    const calcul = cibles[cible] ?? un([montant(), date(), { moins: [date(), date()] }] as Terme[])
    const si: Formule = cible < cibles.length ? { et: [] } : cible === cibles.length ? { ou: [] } : formule()
    const r: Regle = {
      cle: 'cas' + i++,
      genre: 'valeur',
      effet: c('simulation'),
      destinataire: null,
      si,
      sauf: [],
      calcul,
      borne: 'exacte',
      incertitudes: [],
    }
    const cas = Array.from({ length: Math.min(40, total - comparees - taille) }, (_, j) => {
      const x = donnees()
      if (j < 4)
        Object.assign(x, {
          a: cible === 0 && j === 0 ? '0.001' : j % 2 ? '0' : '0.01',
          b: j % 2 ? '0.01' : '0',
          taux: '50',
          d: ['1960-02-29', '1900-01-31', '2000-03-31', '2024-02-29'][j],
        })
      else if (j < 4 + FAITS.length) x[(FAITS[j - 4] as Fait).id] = null
      else for (const f of FAITS) if (alea() < 0.1) x[f.id] = null
      return x
    })
    lot.push({ r, cas })
    taille += cas.length
  }
  await tester(lot)
  comparees += taille
  console.log({ graine, comparees })
}
