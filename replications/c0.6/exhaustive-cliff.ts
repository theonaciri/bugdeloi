#!/usr/bin/env bun
/**
 * Preuve par épuisement des baisses de revenu net au pas de 1 € : chaque euro entier de 0 € à
 * 1 000 000 € de revenu net imposable, évalué par le noyau IR compilé par Catala (image épinglée).
 * Un compte, pas une probabilité. Rejeu : `nice bun replications/c0.6/exhaustive-cliff.ts`.
 */
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readImageLock, runInSandbox } from '../../packages/runner/src/index.ts'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'

const root = resolve(import.meta.dir, '../..')
const sourcePath = 'corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'
const reportPath = join(import.meta.dir, 'exhaustive-cliff-report.json')
const maxEuros = 1_000_000

// CGI 1657, 1 bis (LEGIARTI000051219510@2025-02-16), recopié à l'identique.
const alinea =
  "1 bis. Les cotisations initiales d'impôt sur le revenu ne sont pas mises en recouvrement lorsque leur montant, avant imputation de tout crédit d'impôt, est inférieur à 61 €."

const profiles = [
  { id: 'celibataire-1-part', situationFamiliale: 'Célibataire', enfants: 0 },
  { id: 'couple-2-parts', situationFamiliale: 'ImpositionCommune', enfants: 0 },
  { id: 'couple-2-enfants-3-parts', situationFamiliale: 'ImpositionCommune', enfants: 2 },
].map((p) => ({ ...p, appreciationVitSeul: false, domicileFiscal: 'Métropole' }))

type Row = [number, number, number, number, number, number]

const source = await Bun.file(join(root, sourcePath)).text()
if (!source.includes(alinea)) throw new Error('Texte de l’article 1657, 1 bis différent du corpus.')
const adapter = await Bun.file(join(import.meta.dir, 'exhaustive-cliff.py')).text()
const lock = await readImageLock()

async function sweep(profile: (typeof profiles)[number]) {
  const dir = await mkdtemp(join(tmpdir(), 'bdl-cliff-'))
  try {
    await chmod(dir, 0o755)
    await Bun.write(join(dir, 'noyau_ir.catala_fr'), source)
    await Bun.write(
      join(dir, 'run.py'),
      `${buildPythonHarness('noyau_ir.catala_fr', 'Noyau_ir', true, '/work')}\n${adapter}`,
    )
    await Bun.write(join(dir, 'input.json'), JSON.stringify({ ...profile, maxEuros }))
    const run = await runInSandbox({
      workdir: dir,
      command: ['nice', 'python3', '/work/run.py'],
      timeoutMs: 3_600_000,
      memoryMb: 768,
      cpus: 1,
      network: false,
    })
    if (run.exitCode !== 0 || run.timedOut) throw new Error(`${profile.id} : ${run.stderr}\n${run.stdout}`)
    const { evaluations, transitions } = JSON.parse(run.stdout) as { evaluations: number; transitions: Row[] }
    if (evaluations !== maxEuros + 1) throw new Error(`${profile.id} : ${evaluations} évaluations.`)
    return { profile, evaluations, transitions }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const results = await Promise.all(profiles.map(sweep))

const summary = results.map(({ profile, evaluations, transitions }) => {
  const rows = transitions.map(([revenuAvant, revenuApres, avant, apres, arrondiAvant, arrondiApres]) => ({
    revenuAvant,
    revenuApres,
    impotRecouvreAvant: avant,
    impotRecouvreApres: apres,
    perteRevenuNet: apres - avant - 1,
    // Seuil franchi : le montant passe d'un impôt non recouvré à un impôt recouvré.
    mecanisme:
      avant === 0 && arrondiApres >= 61 && arrondiAvant < 61 ? 'recouvrement_61' : 'arrondi_a_l_euro',
  }))
  const count = (m: string) => rows.filter((r) => r.mecanisme === m).length
  return {
    ...profile,
    evaluations,
    transitionsTotal: rows.length,
    transitionsRecouvrement61: count('recouvrement_61'),
    transitionsArrondiEuro: count('arrondi_a_l_euro'),
    perteMaximaleEuros: Math.max(0, ...rows.map((r) => r.perteRevenuNet)),
    revenuPremiereTransition: rows[0]?.revenuAvant ?? null,
    revenuDerniereTransition: rows.at(-1)?.revenuAvant ?? null,
    transitions: rows,
  }
})

const report = {
  note: 'Exhaustif sur [0 € ; 1 000 000 €] au pas de 1 € pour ces profils : un compte, pas une probabilité.',
  perimetre:
    'Revenu net après impôt = revenu net imposable − impôt mis en recouvrement. Métropole, année couverte par le noyau, avant réductions et crédits. Les autres profils, les centimes et les autres prélèvements restent hors du balayage.',
  legalUnit: 'LEGIARTI000051219510@2025-02-16',
  alineaSeuil: alinea,
  mecanismes: {
    recouvrement_61: 'Franchissement du seuil de 61 € du CGI 1657, 1 bis.',
    arrondi_a_l_euro:
      'Impôt qui monte de plus de 1 € pour 1 € de revenu : arrondis successifs à l’euro du CGI 1657, 1 (cotisation puis décote).',
  },
  catalaImage: `${lock.image.split(':')[0]}@${lock.digest}`,
  catalaSource: sourcePath,
  catalaSourceSha256: new Bun.CryptoHasher('sha256').update(source).digest('hex'),
  range: { min: 0, max: maxEuros, step: 1 },
  profiles: summary,
}

await Bun.write(reportPath, `${JSON.stringify(report, null, 2)}\n`)
for (const p of summary) {
  console.log(
    `${p.id} : ${p.evaluations} évaluations, ${p.transitionsTotal} baisses (${p.transitionsRecouvrement61} au seuil de 61 €, ${p.transitionsArrondiEuro} d’arrondi), perte maximale ${p.perteMaximaleEuros} €.`,
  )
}
