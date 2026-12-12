import { join } from 'node:path'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'
import { replayCatala, sourceFile } from './catala-replay.ts'
import { calculIR2026, domiciles, type EntreeIR2026, type ResultatIR2026, situations } from './ir2026.ts'

/**
 * Implémentation de contrôle en arithmétique rationnelle exacte (numérateur / dénominateur),
 * suivant littéralement l'ordre de la loi : division par le nombre de parts (art. 193),
 * application du barème à une part (art. 197 I.1), puis multiplication par le nombre de parts.
 */
interface Rat {
  n: bigint
  d: bigint
}

const rat = (n: bigint, d = 1n): Rat => ({ n, d })
const addR = (a: Rat, b: Rat): Rat => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d })
const subR = (a: Rat, b: Rat): Rat => ({ n: a.n * b.d - b.n * a.d, d: a.d * b.d })
const mulR = (a: Rat, b: Rat): Rat => ({ n: a.n * b.n, d: a.d * b.d })
const divR = (a: Rat, b: Rat): Rat => ({ n: a.n * b.d, d: a.d * b.n })
const gtR = (a: Rat, b: Rat) => a.n * b.d > b.n * a.d
const minR = (a: Rat, b: Rat) => (gtR(a, b) ? b : a)
const maxR = (a: Rat, b: Rat) => (gtR(a, b) ? a : b)

function halfUpRat(r: Rat): bigint {
  if (r.n <= 0n) return 0n
  return (2n * r.n + r.d) / (2n * r.d)
}

function baremeParPart(revenuParPart: Rat): Rat {
  const s1 = rat(11_600n)
  const s2 = rat(29_579n)
  const s3 = rat(84_577n)
  const s4 = rat(181_917n)
  let c = rat(0n)
  if (gtR(revenuParPart, s1)) c = addR(c, mulR(subR(minR(revenuParPart, s2), s1), rat(11n, 100n)))
  if (gtR(revenuParPart, s2)) c = addR(c, mulR(subR(minR(revenuParPart, s3), s2), rat(30n, 100n)))
  if (gtR(revenuParPart, s3)) c = addR(c, mulR(subR(minR(revenuParPart, s4), s3), rat(41n, 100n)))
  if (gtR(revenuParPart, s4)) c = addR(c, mulR(subR(revenuParPart, s4), rat(45n, 100n)))
  return c
}

function calculRationnelIR2026(e: EntreeIR2026) {
  const rev = rat(halfUpRat(rat(BigInt(e.revenuNetImposableCentimes), 100n)))
  const isCouple = e.situationFamiliale === 'ImpositionCommune'
  const refParts = isCouple ? rat(2n) : rat(1n)
  const kids = BigInt(e.enfantsAChargeExclusiveOuPrincipale)
  const kidParts = kids <= 2n ? rat(kids, 2n) : rat(1n + (kids - 2n))
  const isParentIsole =
    (e.situationFamiliale === 'Célibataire' || e.situationFamiliale === 'Divorcé') &&
    e.appreciationVitSeul &&
    kids >= 1n
  const isVeufEnfants = e.situationFamiliale === 'Veuf' && kids >= 1n
  const parts = addR(
    addR(refParts, kidParts),
    addR(isParentIsole ? rat(1n, 2n) : rat(0n), isVeufEnfants ? rat(1n) : rat(0n)),
  )

  const brut = mulR(baremeParPart(divR(rev, parts)), parts)
  const refImpot = mulR(baremeParPart(divR(rev, refParts)), refParts)
  const extraHalfParts = mulR(subR(parts, refParts), rat(2n))
  const baseMaxReduction = isParentIsole
    ? addR(rat(4262n), mulR(subR(extraHalfParts, rat(2n)), rat(1807n)))
    : mulR(extraHalfParts, rat(1807n))
  const maxReduction = addR(baseMaxReduction, isVeufEnfants ? rat(2011n) : rat(0n))
  const apresQf = maxR(brut, subR(refImpot, maxReduction))

  // CGI 1657, 1 : cotisation puis réductions arrondies à l’euro.
  const cotisation = rat(halfUpRat(apresQf))
  let refaction = rat(0n)
  if (e.domicileFiscal === 'GuadeloupeMartiniqueRéunion') {
    refaction = minR(rat(2450n), mulR(cotisation, rat(30n, 100n)))
  } else if (e.domicileFiscal === 'GuyaneMayotte') {
    refaction = minR(rat(4050n), mulR(cotisation, rat(40n, 100n)))
  }

  refaction = rat(halfUpRat(refaction))
  const apresRef = subR(cotisation, refaction)
  const forfaitDecote = isCouple ? rat(1483n) : rat(897n)
  const decote = minR(apresRef, rat(halfUpRat(subR(forfaitDecote, mulR(apresRef, rat(4525n, 10000n))))))
  const net = subR(apresRef, decote)
  const arrondiEuro = Number(halfUpRat(net)) * 100
  const recouvrement = arrondiEuro < 6100 ? 0 : arrondiEuro

  return {
    nombreDeParts: Number(parts.n) / Number(parts.d),
    impotBrutSansPlafond: Number(halfUpRat(mulR(brut, rat(100n)))),
    impotApresPlafondQf: Number(halfUpRat(mulR(apresQf, rat(100n)))),
    refactionOutreMer: Number(halfUpRat(mulR(refaction, rat(100n)))),
    decote: Number(halfUpRat(mulR(decote, rat(100n)))),
    impotNetAvantCredits: Number(halfUpRat(mulR(net, rat(100n)))),
    impotArrondiEuro: arrondiEuro,
    impotMisEnRecouvrement: recouvrement,
  }
}

/** PRNG déterministe Mulberry32 pour rejeu identique sur toute machine. */
function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function generateCases(totalCases: number) {
  const rand = mulberry32(20260701)
  const cases: EntreeIR2026[] = []

  // 1. Seuils légaux critiques ± 1 € (barème, entrée IR, falaise 61 €, sortie décote, plafond QF)
  const keyRevenues = [
    0, 1, 11599, 11600, 11601, 17214, 17215, 17216, 17592, 17593, 17595, 17596, 17597, 19064, 29578, 29579,
    29580, 29593, 29594, 29595, 29596, 32481, 32482, 32483, 32860, 32861, 41222, 44082, 45295, 52994, 52995,
    52996, 64595, 71463, 71464, 71465, 84576, 84577, 84578, 181916, 181917, 181918, 250000,
  ]
  for (const r of keyRevenues) {
    for (const sit of situations) {
      for (const dom of domiciles) {
        cases.push({
          dateDeCalcul: '2026-07-01',
          revenuNetImposableCentimes: r * 100,
          situationFamiliale: sit,
          enfantsAChargeExclusiveOuPrincipale: sit === 'ImpositionCommune' ? 2 : sit === 'Veuf' ? 1 : 0,
          appreciationVitSeul: sit === 'Divorcé',
          domicileFiscal: dom,
        })
      }
    }
  }

  // 2. Complément aléatoire déterministe jusqu'à totalCases
  while (cases.length < totalCases) {
    const sit = situations[Math.floor(rand() * situations.length)] ?? 'Célibataire'
    const dom = domiciles[Math.floor(rand() * domiciles.length)] ?? 'Métropole'
    const enfants = Math.floor(rand() * 6)
    const vitSeul = rand() < 0.35
    const revenuEuros = Math.floor(rand() * 250_000)
    const centimes = rand() < 0.2 ? Math.floor(rand() * 100) : 0
    cases.push({
      dateDeCalcul: '2026-07-01',
      revenuNetImposableCentimes: revenuEuros * 100 + centimes,
      situationFamiliale: sit,
      enfantsAChargeExclusiveOuPrincipale: enfants,
      appreciationVitSeul: vitSeul,
      domicileFiscal: dom,
    })
  }

  return {
    inputs: cases.slice(0, totalCases),
    thresholdCasesIncluded: Math.min(totalCases, keyRevenues.length * situations.length * domiciles.length),
  }
}

function compareResults(inputCases: EntreeIR2026[], results: ResultatIR2026[]) {
  if (results.length !== inputCases.length) throw new Error('Nombre de sorties incohérent.')
  let divergences = 0
  const samples: { input: EntreeIR2026; field: string; observed: number; expected: number }[] = []
  for (const [index, input] of inputCases.entries()) {
    const actual = results[index]
    if (!actual) throw new Error(`Résultat manquant pour le cas ${index}.`)
    const expected = calculRationnelIR2026(input)
    for (const field of Object.keys(expected) as (keyof ResultatIR2026)[]) {
      if (actual[field] === expected[field]) continue
      divergences++
      if (samples.length < 10)
        samples.push({ input, field, observed: actual[field], expected: expected[field] })
    }
  }
  return { divergences, samples }
}

export function runDifferential(totalCases = 10_000) {
  const { inputs } = generateCases(totalCases)
  return compareResults(inputs, inputs.map(calculIR2026))
}

if (import.meta.main) {
  const { inputs, thresholdCasesIncluded } = generateCases(10_000)
  const harness = buildPythonHarness(sourceFile, 'Noyau_ir', true, '/work')
  const adapter = await Bun.file(join(import.meta.dir, 'differential.py')).text()
  const { results, ...pins } = await replayCatala<{ results: ResultatIR2026[] }>(
    `${harness}\n${adapter}`,
    inputs,
  )
  const diff = compareResults(inputs, results)
  const result = {
    ...pins,
    totalCases: inputs.length,
    thresholdCasesIncluded,
    independent: false,
    ...diff,
    unexplainedDivergences: diff.divergences,
    seed: 20260701,
    note: 'Un compte, pas une probabilité. Catala compilé face à la lecture rationnelle interne de C0.6. Source insuffisamment indépendante pour le N4. Sélection de bornes de revenu, couverture non exhaustive des seuils par profil.',
  }
  await Bun.write(join(import.meta.dir, 'differential-summary.json'), `${JSON.stringify(result, null, 2)}\n`)
  console.log(`Différentiel C0.6 : ${result.totalCases} foyers, ${result.divergences} divergence(s).`)
  if (result.divergences > 0) process.exitCode = 1
}
