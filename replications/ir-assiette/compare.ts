import { runM } from '../../packages/compare/src/dgfip.ts'
import { catala } from './catala.ts'
import { calcul, type Foyer, generate, reference } from './reference.ts'
export function cases(x: Foyer) {
  const m: Record<string, number> = {
    ANREV: 2025,
    ANCSDED: 2026,
    V_MILLESIME: 2025,
    REGCO: 1,
    [x.adultes.length === 2 ? '0AM' : '0AC']: 1,
  }
  function add(k: string, { s, p, f }: Foyer['adultes'][number]) {
    if (s) m[`1${k}J`] = s
    if (p) m[`1${k}S`] = p
    if (f !== undefined) m[`1${k}K`] = f
  }
  x.adultes.forEach((a, i) => {
    const k = i ? 'B' : 'A'
    m[`0D${k}`] = i < x.ages ? 1950 : 1985
    add(k, a)
  })
  if (x.enfant) {
    m['0CF'] = 1
    m['0F0'] = 2015
    add('C', x.enfant)
  }
  if (x.entier) m['0DN'] = x.entier
  if (x.moitie) m['0DP'] = x.moitie
  return m
}
const outputs = ['TSNV', 'TSNC', 'TSN1', 'PRNV', 'PRNC', 'PRN1', 'RNG', 'ABMAR', 'ABVIE', 'RNI']
export function report(rows: Foyer[], ms: Record<string, number>[], compiled?: number[][]) {
  const stats: Record<string, number> = {}
  const cat = { ecartsM: 0, ecartsTexte: 0 }
  const raw = [0, 0, 0, 0, 0, 0]
  for (const [i, x] of rows.entries()) {
    const m = ms[i]
    if (!m) throw new Error('Résultat M absent')
    const actual = [
      Number(m.TSNV) + Number(m.TSNC) + Number(m.TSN1),
      Number(m.PRNV) + Number(m.PRNC) + Number(m.PRN1),
      m.RNG,
      m.ABMAR,
      m.ABVIE,
      m.RNI,
    ]
    const same = (v: number[]) => v.every((n, j) => n === actual[j])
    const exact = reference(x)
    exact.forEach((v, j) => {
      if (v !== actual[j]) raw[j] = Number(raw[j]) + 1
    })
    const c = compiled?.[i]
    if (c) {
      if (!same(c)) cat.ecartsM++
      if (c.some((v, j) => v !== exact[j])) cat.ecartsTexte++
      if ((!same(c) || c.some((v, j) => v !== exact[j])) && cat.ecartsM + cat.ecartsTexte <= 2)
        console.log({ i, x, exact, actual, c })
    }
    const key = same(exact)
      ? 'identique'
      : same(calcul(x, { arrondi: true }))
        ? 'arrondi'
        : same(calcul(x, { arrondi: true, favorable: true }))
          ? 'frais'
          : same(calcul(x, { arrondi: true, impute: true }))
            ? 'imputation'
            : same(calcul(x, { arrondi: true, favorable: true, impute: true }))
              ? 'cumul'
              : 'résidu'
    if (!stats[key] || key === 'résidu')
      console.log(JSON.stringify({ i, key, cases: cases(x), exact, actual }))
    stats[key] = (stats[key] ?? 0) + 1
  }
  console.log({ foyers: rows.length, stats, ecartsParSortie: raw, catala: compiled ? cat : undefined })
  if (stats.résidu) throw new Error('Écart M non classé')
}
if (import.meta.main) {
  const rows = generate()
  const compiled = Bun.argv[2] === '--catala' ? await catala(rows, Bun.argv[3]) : undefined
  const ms = await runM(rows.map(cases), outputs, '.compare/mlang/dgfip-m')
  report(rows, ms, compiled)
}
