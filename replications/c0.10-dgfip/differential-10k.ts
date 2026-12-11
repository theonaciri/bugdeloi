#!/usr/bin/env bun
/**
 * Différentiel du noyau IR (Catala) contre le code M de la DGFiP (Mlang) sur au moins 10 000 foyers :
 * seuils ciblés du CGI 197 et 1657 à ± 1 €, puis un tirage à graine fixe. Un compte, pas une probabilité.
 *
 * Prérequis : `infra/mlang/build.sh`, venv C0.9 (docs/notes/comparateur.md), image Catala épinglée.
 * Rejeu : `nice bun replications/c0.10-dgfip/differential-10k.ts`.
 */
import { join } from 'node:path'
import { compare } from '../../packages/compare/src/compare.ts'
import { dgfipEngine } from '../../packages/compare/src/dgfip.ts'
import {
  assertPythonLock,
  catalaImage,
  corpusHead,
  engines,
  git,
} from '../../packages/compare/src/engines.ts'
import { loadMapping } from '../../packages/compare/src/mapping.ts'
import {
  calculExact,
  calculIR2026,
  domiciles,
  type Foyer,
  nombreDeDemiParts,
  situations,
} from '../c0.6/ir2026.ts'
import type { Scenario } from '../c0.8-openfisca/scenarios.ts'

const seed = 20261211
const totalMinimum = 12_000
const thresholdRevenueMax = 1_000_000
const randomRevenueMax = 250_000
const childAges = [10, 8, 6, 4, 4, 4]

const profiles: Foyer[] = domiciles.flatMap((domicileFiscal) =>
  situations.flatMap((situationFamiliale) =>
    [0, 1, 2, 3, 4, 5, 6].flatMap((enfantsAChargeExclusiveOuPrincipale) => {
      const alone =
        (situationFamiliale === 'Célibataire' || situationFamiliale === 'Divorcé') &&
        enfantsAChargeExclusiveOuPrincipale > 0
      return (alone ? [false, true] : [false]).map((appreciationVitSeul) => ({
        situationFamiliale,
        enfantsAChargeExclusiveOuPrincipale,
        appreciationVitSeul,
        domicileFiscal,
      }))
    }),
  ),
)

const exact = (r: number, f: Foyer) => calculExact(BigInt(r), f)
const liquidated = (r: number, f: Foyer) =>
  calculIR2026({ ...f, dateDeCalcul: '2026-07-01', revenuNetImposableCentimes: r * 100 })

/**
 * Seuils observés sur le revenu, par profil. L'indicateur est localisé par dichotomie, puis chaque
 * changement dans les 100 € autour est retenu (les arrondis à l'euro le font parfois osciller).
 */
const indicators: { id: string; source: string; on: (r: number, f: Foyer) => boolean }[] = [
  {
    id: 'entree-impot',
    source: 'CGI 197 I.4.a : premier impôt net positif',
    on: (r, f) => exact(r, f).net > 0n,
  },
  {
    id: 'sortie-decote',
    source: 'CGI 197 I.4.a : décote nulle (calcul exact)',
    on: (r, f) => exact(r, f).regimeDecote === 'nulle',
  },
  {
    id: 'sortie-decote-liquidee',
    source: 'CGI 197 I.4.a : décote nulle après liquidation et arrondi',
    on: (r, f) => {
      const res = liquidated(r, f)
      return res.impotApresPlafondQf > 0 && res.decote === 0
    },
  },
  {
    id: 'recouvrement-61',
    source: 'CGI 1657, 1 bis : impôt mis en recouvrement à partir de 61 €',
    on: (r, f) => liquidated(r, f).impotMisEnRecouvrement > 0,
  },
  {
    id: 'plafond-qf',
    source: 'CGI 197 I.2 : plafonnement du quotient familial',
    on: (r, f) => exact(r, f).qfPlafonne,
  },
  {
    id: 'plafond-refaction',
    source: 'CGI 197 I.3 : plafond de la réfaction (2 450 € ou 4 050 €)',
    on: (r, f) =>
      f.domicileFiscal !== 'Métropole' &&
      liquidated(r, f).refactionOutreMer >= (f.domicileFiscal === 'GuyaneMayotte' ? 405_000 : 245_000),
  },
]

function thresholdsOf(f: Foyer) {
  const incomes: { revenue: number; id: string }[] = []
  const { demiParts, demiPartsDeReference } = nombreDeDemiParts(f)
  for (const bracket of [11_600, 29_579, 84_577, 181_917]) {
    for (const halves of new Set([demiParts, demiPartsDeReference])) {
      const at = Math.floor((bracket * Number(halves)) / 2)
      for (const revenue of [at - 1, at, at + 1]) incomes.push({ revenue, id: 'bareme' })
    }
  }
  for (const { id, on } of indicators) {
    if (!on(thresholdRevenueMax, f)) continue
    let low = 0
    let high = thresholdRevenueMax
    while (low < high) {
      const middle = Math.floor((low + high) / 2)
      if (on(middle, f)) high = middle
      else low = middle + 1
    }
    for (let r = Math.max(1, low - 100); r <= low + 100; r++) {
      if (on(r, f) === on(r - 1, f)) continue
      for (const revenue of [r - 1, r, r + 1]) incomes.push({ revenue, id })
    }
  }
  return incomes
}

function mulberry32(start: number) {
  let a = start >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const slugs: Record<string, string> = {
  Célibataire: 'celib',
  Divorcé: 'divorce',
  Veuf: 'veuf',
  ImpositionCommune: 'couple',
  Métropole: 'metro',
  GuadeloupeMartiniqueRéunion: 'gmr',
  GuyaneMayotte: 'gm',
}

// Le binaire du code M est arrêté (état 137) sur un lot de 12 000 foyers : tranches de 2 000.
const batchSize = 2_000
const batchedDgfip: typeof dgfipEngine = {
  mapping: dgfipEngine.mapping,
  async run(mapping, scenarios, executablePath) {
    const results = new Map<string, Record<string, number>>()
    let versions: Record<string, string> = {}
    for (let start = 0; start < scenarios.length; start += batchSize) {
      const batch = await dgfipEngine.run(mapping, scenarios.slice(start, start + batchSize), executablePath)
      versions = batch.versions
      for (const [id, values] of batch.results) results.set(id, values)
    }
    return { versions, results }
  },
}

export function generate() {
  const seen = new Map<string, Scenario>()
  const add = (f: Foyer, revenue: number) => {
    const id = `ir-${slugs[f.domicileFiscal]}-${slugs[f.situationFamiliale]}-${f.enfantsAChargeExclusiveOuPrincipale}${
      f.appreciationVitSeul ? '-seul' : ''
    }-${revenue}`
    if (revenue >= 0 && !seen.has(id))
      seen.set(id, {
        id,
        domaine: 'ir',
        revenuEuros: revenue,
        situationFamiliale: f.situationFamiliale,
        agesEnfants: childAges.slice(0, f.enfantsAChargeExclusiveOuPrincipale),
        appreciationVitSeul: f.appreciationVitSeul,
        domicileFiscal: f.domicileFiscal,
      })
  }
  const thresholdCounts: Record<string, number> = {}
  for (const f of profiles) {
    add(f, 0)
    for (const { revenue, id } of thresholdsOf(f)) {
      const before = seen.size
      add(f, revenue)
      thresholdCounts[id] = (thresholdCounts[id] ?? 0) + seen.size - before
    }
  }
  const thresholdCases = Object.values(thresholdCounts).reduce((total, count) => total + count, 0)
  const zeroIncomeCases = seen.size - thresholdCases
  const random = mulberry32(seed)
  while (seen.size < totalMinimum) {
    const f = profiles[Math.floor(random() * profiles.length)] as Foyer
    add(f, Math.floor(random() * randomRevenueMax))
  }
  return { scenarios: [...seen.values()], thresholdCases, zeroIncomeCases, thresholdCounts }
}

if (import.meta.main) {
  await assertPythonLock()
  const { scenarios, thresholdCases, zeroIncomeCases, thresholdCounts } = generate()
  const mapping = await loadMapping('LEGIARTI000053542636.v1')
  const corpusCommit = corpusHead()
  const outcome = await compare(
    { ...engines, dgfip_m: batchedDgfip },
    mapping,
    corpusCommit,
    scenarios,
    'dgfip_m',
  )

  const outputs = outcome.tolerances.map(({ id, unit, tolerance }) => {
    let nonZero = 0
    let beyond = 0
    let maxDelta = 0
    // Les étapes intermédiaires du code M sont en euros entiers, celles de Catala au centime.
    let differsOnceRounded = 0
    for (const h of outcome.households) {
      const m = h.outputs[id]
      if (m?.dgfip_m === undefined) throw new Error(`Mesure absente : ${h.input.id} ${id}.`)
      const delta = Math.abs(m.catala - m.dgfip_m)
      if (delta > 1e-9) nonZero++
      if (delta > tolerance) beyond++
      if (unit === 'EUR' && Math.round(m.catala) !== m.dgfip_m) differsOnceRounded++
      maxDelta = Math.max(maxDelta, delta)
    }
    return {
      id,
      unit,
      tolerance,
      nonZeroDeltas: nonZero,
      beyondTolerance: beyond,
      maxDelta: Math.round(maxDelta * 1e6) / 1e6,
      ...(unit === 'EUR' ? { differsOnceRounded } : {}),
    }
  })
  const differences = outcome.households.flatMap((h) =>
    h.differences.map((d) => ({ input: h.input, measurement: h.outputs[d.output], ...d })),
  )
  const unexplained = differences.filter((d) => d.category === 'divergence_simulateur')
  const sourceFile = `corpus/${mapping.catala.file}`
  const source = git(['show', `${corpusCommit}:${sourceFile}`])
  if (source.exitCode !== 0) throw new Error(source.stderr.toString())

  const report = {
    note: 'Un compte, pas une probabilité. Catala compilé contre le code M de la DGFiP compilé par Mlang.',
    independent: true,
    independentEngine: 'code M DGFiP (revenus 2025), compilé par Mlang',
    seed,
    totalCases: outcome.households.length,
    thresholdCasesIncluded: thresholdCases,
    zeroIncomeCases,
    randomCases: outcome.households.length - thresholdCases - zeroIncomeCases,
    profiles: profiles.length,
    thresholdsTested: [
      'CGI 197 I.1 : 11 600 €, 29 579 €, 84 577 € et 181 917 € par part (parts du foyer et de référence), ± 1 €',
      ...indicators.map((i) => `${i.source}, ± 1 € autour de chaque bascule de revenu du profil`),
    ],
    thresholdCaseCounts: thresholdCounts,
    corpusCommit,
    catalaSource: sourceFile,
    catalaSourceSha256: new Bun.CryptoHasher('sha256').update(source.stdout).digest('hex'),
    catalaImage: await catalaImage(),
    versions: outcome.versions,
    outputs,
    divergences: differences.length,
    unexplainedDivergences: unexplained.length,
    samples: differences.slice(0, 50),
  }
  await Bun.write(join(import.meta.dir, 'differential-10k.json'), `${JSON.stringify(report, null, 2)}\n`)
  // Colonnes alignées comme Biome les écrit, pour qu'un rejeu ne change pas le formatage.
  const cells = [
    [
      'Sortie',
      'Tolérance',
      'Écarts non nuls',
      'Au-delà de la tolérance',
      'Écart maximal',
      'Différents après arrondi à l’euro',
    ],
    ...outputs.map((o) =>
      [
        `\`${o.id}\``,
        o.tolerance,
        o.nonZeroDeltas,
        o.beyondTolerance,
        o.maxDelta,
        o.differsOnceRounded ?? '—',
      ].map(String),
    ),
  ]
  const widths = (cells[0] as string[]).map((_, i) => Math.max(...cells.map((row) => row[i]?.length ?? 0)))
  const line = (row: string[]) =>
    `| ${row.map((cell, i) => (i ? cell.padStart(widths[i] ?? 0) : cell.padEnd(widths[i] ?? 0))).join(' | ')} |`
  const [head, ...body] = cells as [string[], ...string[][]]
  const table = [
    line(head),
    line(widths.map((width, i) => (i ? `${'-'.repeat(width - 1)}:` : '-'.repeat(width)))),
    ...body.map(line),
  ].join('\n')
  const md = `# Différentiel du noyau IR contre le code M : ${report.totalCases} foyers

_Fichier généré par \`bun replications/c0.10-dgfip/differential-10k.ts\`._
Détail rejouable : [differential-10k.json](differential-10k.json). **Un compte, pas une probabilité.**

Corpus \`${corpusCommit}\`, Catala \`${report.catalaImage}\`.
Code M \`${outcome.versions.dgfip_m_commit}\` (revenus ${outcome.versions.dgfip_m_period}), Mlang \`${outcome.versions.mlang_commit}\`,
binaire SHA-256 \`${outcome.versions.dgfip_m_binary_sha256}\`.

${report.totalCases} foyers sur ${profiles.length} profils : ${thresholdCases} aux seuils ciblés (± 1 €), ${zeroIncomeCases} à revenu nul et ${report.randomCases} tirés avec la graine ${seed}.

${table}

Écarts au-delà des tolérances : ${differences.length}, dont non expliqués : ${unexplained.length}.

## Classement (AGENTS.md §4.1)

- \`erreur_traduction\`, \`erreur_oracle\`, \`ambiguïté\` : ${unexplained.length === 0 ? 'aucun écart au-delà des tolérances.' : 'à instruire, voir le JSON.'}
- \`différence_de_périmètre\` : les écarts non nuls sur \`bareme\` et \`plafonnement_et_refaction\` viennent de
  la mesure. Catala restitue ces étapes au centime, le code M en euros entiers (tolérance 0,50 €,
  [méthode](../../docs/notes/comparateur.md)). La colonne « après arrondi » compte les foyers où
  l’arrondi de la valeur Catala diffère encore de celle du code M.

## Seuils ciblés

${report.thresholdsTested.map((t) => `- ${t}`).join('\n')}

## Limites

Le [dossier N4](../../corpus/redteam/noyau_ir.yaml) reste contesté. Le code M fournit
les sorties de référence. L’indépendance de la chaîne complète et la couverture de
chaque seuil restent à établir. Pour les bornes par part, le générateur prend la partie
entière du revenu du foyer avant de tester les deux euros voisins. Pour les autres
bascules, il cherche les changements dans une fenêtre de 100 € de chaque côté du
point trouvé par dichotomie. La fenêtre de red team du 26 novembre précède la
correction des arrondis de #283.

La [suite de mutations C0.10](mutation-summary.json) détecte 14 mutants sur 16 (87,5 %).
La [suite C0.6](../c0.6/REPORT.md) en détecte 15 sur 18 (83,33 %). Chaque score porte
sur son propre jeu de mutations.

Revenus nets imposables en euros entiers (l’arrondi des centimes du CGI 193 n’est pas comparé),
enfants mineurs (six au plus), métropole et deux régimes d’outre-mer. Hors champ : résidence
alternée, demi-parts spéciales, réductions, crédits et prélèvements propres aux autres impôts.
Les seuils sont localisés avec la transcription TypeScript du noyau (\`replications/c0.6/ir2026.ts\`),
qui sert seulement à choisir les entrées. Le moteur DGFiP est lancé par tranches de ${batchSize}.
Lors de la préparation, une reconstruction locale par \`infra/mlang/build.sh\` a produit un binaire
d’empreinte différente du verrou ; ce rejeu utilise le binaire conforme au verrou.
`
  await Bun.write(join(import.meta.dir, 'DIFFERENTIAL-10K.md'), md)
  console.log(
    JSON.stringify({
      total: report.totalCases,
      thresholdCases,
      zeroIncomeCases,
      thresholdCounts,
      outputs,
      divergences: differences.length,
    }),
  )
  if (unexplained.length) process.exitCode = 1
}
