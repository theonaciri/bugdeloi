import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import { runMPresence } from '../../packages/compare/src/dgfip.ts'
import { hostArch, mlangLocks, presenceLocks } from '../../packages/compare/src/platform.ts'
import { catala } from './catala.ts'
import {
  type CatalaObservation,
  calcul,
  expectedCatala,
  type Foyer,
  foyer,
  generate,
  personne,
  reference,
} from './reference.ts'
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
export const outputs = [
  'TSNV',
  'TSNC',
  'TSN1',
  'PRNV',
  'PRNC',
  'PRN1',
  'RNG',
  'ABMAR',
  'ABVIE',
  'RNI',
] as const
export const mappingVersion = 'assiette-ir-2025-v4'

// Contrôles positifs du mapping : chaque variable doit répondre à un cas non nul.
// Cas synthétiques délibérément simples, pas des exemples officiels ni des oracles N3.
export const controls: { id: string; input: Foyer; expected: Record<string, number> }[] = [
  {
    id: 'trois-personnes-salaires-pensions',
    input: { ...foyer(personne(10000, 10000), personne(10000, 10000)), enfant: personne(10000, 10000) },
    expected: {
      TSNV: 9000,
      TSNC: 9000,
      TSN1: 9000,
      PRNV: 9000,
      PRNC: 9000,
      PRN1: 9000,
      RNG: 54000,
      RNI: 54000,
    },
  },
  {
    id: 'rattachement',
    input: { ...foyer(personne(50000)), entier: 2 },
    expected: { ABMAR: 13710, RNG: 45000, RNI: 31290 },
  },
  {
    id: 'demi-rattachement',
    input: { ...foyer(personne(50000)), entier: 1, moitie: 1 },
    expected: { ABMAR: 10283, RNG: 45000, RNI: 34717 },
  },
  {
    id: 'age',
    input: { ...foyer(personne(10000)), ages: 1 },
    expected: { ABVIE: 2822, RNG: 9000, RNI: 6178 },
  },
]
/** Une ligne de M. `null` : M n'a pas défini la variable. */
type LigneM = Record<string, number | null>
export function assertMRow(row: LigneM | undefined) {
  if (
    !row ||
    outputs.some((name) => !Object.hasOwn(row, name) || (row[name] !== null && !Number.isFinite(row[name])))
  )
    throw new Error('Résultat M absent ou champ non numérique')
  return row as Record<(typeof outputs)[number], number | null>
}
export function checkMapping(rows: LigneM[]) {
  if (rows.length !== controls.length) throw new Error('Nombre de contrôles M incohérent')
  for (const [i, { id, expected }] of controls.entries()) {
    const row = assertMRow(rows[i])
    for (const [name, value] of Object.entries(expected)) {
      const observed = (row as LigneM)[name]
      if (observed !== value) throw new Error(`Mapping ${id} : ${name} = ${observed}, attendu ${value}`)
    }
  }
}

// Une grandeur non requise par les cases déclarées peut être indéfinie sans changer
// la composition (par exemple salaire du conjoint absent). Une grandeur requise
// que M n'a pas définie laisse le foyer indéterminé ; un zéro calculé est une valeur.
function requiredMOutputs(x: Foyer) {
  type Output = (typeof outputs)[number]
  const names: Output[] = ['RNG', 'RNI']
  const add = (a: Foyer['adultes'][number], salary: Output, pension: Output) => {
    if (a.s !== 0 || a.f !== undefined) names.push(salary)
    if (a.p !== 0) names.push(pension)
  }
  if (x.adultes[0]) add(x.adultes[0], 'TSNV', 'PRNV')
  if (x.adultes[1]) add(x.adultes[1], 'TSNC', 'PRNC')
  if (x.enfant) add(x.enfant, 'TSN1', 'PRN1')
  if (x.entier + x.moitie > 0) names.push('ABMAR')
  if (x.ages > 0) names.push('ABVIE')
  return names
}

const sameVector = (a: (number | null)[], b: (number | null)[]) =>
  a.length === b.length && a.every((v, i) => v === b[i])

export function sameCatala(c: CatalaObservation, expected: CatalaObservation) {
  return (
    sameVector(c.values, expected.values) &&
    c.salaryUnqualified === expected.salaryUnqualified &&
    c.pensionConflict === expected.pensionConflict &&
    c.ageBoundaryUnqualified === expected.ageBoundaryUnqualified &&
    c.balance === expected.balance &&
    c.deficit === expected.deficit &&
    c.exactAttachment === expected.exactAttachment
  )
}
export function report(rows: Foyer[], ms: LigneM[], compiled?: CatalaObservation[]) {
  if (rows.length !== ms.length || (compiled && rows.length !== compiled.length))
    throw new Error('Nombre de sorties incohérent')
  const stats: Record<string, number> = {}
  const diagnosticStats: Record<string, number> = {}
  const cat = { ecartsM: 0, ecartsContrat: 0, abstentions: 0, abstentionsImprevues: 0 }
  const raw = [0, 0, 0, 0, 0, 0]
  const records = []
  for (const [i, x] of rows.entries()) {
    const m = assertMRow(ms[i])
    const requisesAbsentes = requiredMOutputs(x).filter((name) => m[name] === null)
    // Une variable non définie et non requise (le salaire d'un conjoint qui n'existe pas) ne contribue pas au total. Si elle est requise, le foyer
    // est déjà indéterminé : le vecteur ne sert plus qu'au diagnostic.
    const v = (name: (typeof outputs)[number]) => m[name] ?? 0
    const actual = [
      v('TSNV') + v('TSNC') + v('TSN1'),
      v('PRNV') + v('PRNC') + v('PRN1'),
      v('RNG'),
      v('ABMAR'),
      v('ABVIE'),
      v('RNI'),
    ]
    const same = (v: number[]) => sameVector(v, actual)
    const exact = reference(x)
    exact.forEach((v, j) => {
      if (v !== actual[j]) raw[j] = Number(raw[j]) + 1
    })
    const c = compiled?.[i]
    if (compiled && !c) throw new Error('Résultat Catala absent')
    const expected = compiled ? expectedCatala(x) : undefined
    if (c && expected) {
      const abstains = c.values.some((v) => v === null)
      if (abstains) cat.abstentions++
      if (c.values.some((v, j) => v === null && expected.values[j] !== null)) cat.abstentionsImprevues++
      if (!abstains && !requisesAbsentes.length && !sameVector(c.values, actual)) cat.ecartsM++
      if (!sameCatala(c, expected)) cat.ecartsContrat++
    }
    const key = same(exact)
      ? 'identique'
      : same(calcul(x, { arrondi: true }))
        ? 'arrondi'
        : same(calcul(x, { arrondi: true, arrondiParPersonne: true }))
          ? 'arrondi_par_personne'
          : same(calcul(x, { arrondi: true, favorable: true }))
            ? 'frais'
            : same(calcul(x, { arrondi: true, impute: true }))
              ? 'imputation'
              : same(calcul(x, { arrondi: true, favorable: true, impute: true }))
                ? 'cumul'
                : 'résidu'
    diagnosticStats[key] = (diagnosticStats[key] ?? 0) + 1
    const classeM = requisesAbsentes.length ? 'indéterminé' : key
    stats[classeM] = (stats[classeM] ?? 0) + 1
    records.push({
      id: `foyer-${i}`,
      input: x,
      mapping: cases(x),
      reference: exact,
      rawM: m,
      absentesM: outputs.filter((name) => m[name] === null),
      actualM: actual,
      absentesMRequises: requisesAbsentes,
      classeM,
      diagnosticM: key,
      catala: c,
      attenduContrat: expected,
    })
  }
  return {
    foyers: rows.length,
    stats,
    diagnosticStats,
    ecartsParSortie: raw,
    catala: compiled ? cat : undefined,
    records,
  }
}

export function ensureChecks(result: ReturnType<typeof report>, strict: boolean) {
  if (result.diagnosticStats.résidu) throw new Error('Écart M non classé')
  if (strict && (!result.catala || result.catala.ecartsContrat || result.catala.abstentionsImprevues))
    throw new Error('Échec strict : résultats Catala divergents ou abstentions imprévues')
  if (strict && result.stats.indéterminé) throw new Error('Échec strict : sortie M requise non définie')
}

if (import.meta.main) {
  let runCatala = false
  let path: string | undefined
  let strict = false
  let out = '.compare/ir-assiette-replay.json'
  const args = Bun.argv.slice(2)
  while (args.length) {
    const arg = args.shift()
    if (arg === '--catala') {
      runCatala = true
      if (args[0] && !args[0].startsWith('--')) path = args.shift()
    } else if (arg === '--strict') strict = true
    else if (arg === '--out' && args[0]) out = args.shift() as string
    else throw new Error(`Option inconnue ou incomplète : ${arg}`)
  }
  if (strict && !runCatala) throw new Error('--strict exige --catala')
  const rows = generate()
  const compiled = runCatala ? await catala(rows, path) : undefined
  const ms = await runMPresence(
    [...controls.map((c) => cases(c.input)), ...rows.map(cases)],
    [...outputs],
    '.compare/mlang/dgfip-m-presence',
  )
  const controlRows = ms.splice(0, controls.length)
  checkMapping(controlRows)
  const result = report(rows, ms, compiled?.values)
  const revision = Bun.spawnSync(['git', 'rev-parse', 'HEAD'])
  const lock = mlangLocks[hostArch()]
  await mkdir(dirname(out), { recursive: true })
  await Bun.write(
    out,
    JSON.stringify(
      {
        mappingVersion,
        revision: revision.exitCode === 0 ? revision.stdout.toString().trim() : null,
        mlangLock: lock,
        mlangPresenceLock: presenceLocks[hostArch()],
        catalaSources: compiled?.fingerprints,
        controls: controls.map((c, i) => ({ ...c, observed: controlRows[i] })),
        ...result,
      },
      null,
      2,
    ),
  )
  const { records: _records, ...summary } = result
  console.log({ ...summary, artefact: out })
  ensureChecks(result, strict)
}
