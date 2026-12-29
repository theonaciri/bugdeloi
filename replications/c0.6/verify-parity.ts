/**
 * Parité entre le moteur du simulateur web (`ir2026.ts`) et le noyau Catala.
 * Rejeu : `nice bun replications/c0.6/verify-parity.ts` (image Catala épinglée requise).
 */
import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { readImageLock, runInSandbox } from '../../packages/runner/src/index.ts'
import { buildPythonHarness } from '../../scripts/lib/catala-python.ts'
import { echecEssais, stagedPath, withStagedCorpus } from '../../scripts/stage-corpus.ts'
import { generate } from '../c0.10-dgfip/differential-10k.ts'
import cliffs from './exhaustive-cliff-report.json'
import { auCentime, calculExact, calculIR2026, type EntreeIR2026, type ResultatIR2026 } from './ir2026.ts'

const repoRoot = resolve(import.meta.dir, '../..')
const corpusDir = join(repoRoot, 'corpus')
const catalaFile = 'cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'
const oracleFile = join(corpusDir, 'oracles/noyau_ir/cgi_197_2026.yaml')

function parseEuroCents(raw: unknown): number {
  if (typeof raw === 'number') return Math.round(raw * 100)
  if (typeof raw !== 'string') throw new Error(`Montant inattendu : ${String(raw)}`)
  const cleaned = raw.replace(/\s|€/gu, '').replace(',', '.')
  return Math.round(Number.parseFloat(cleaned) * 100)
}

interface OracleCase {
  id: string
  inputs: {
    date_de_calcul: string
    revenu_net_imposable: string
    situation_familiale: EntreeIR2026['situationFamiliale']
    enfants_à_charge_exclusive_ou_principale: number
    appréciation_vit_seul: boolean
    domicile_fiscal: EntreeIR2026['domicileFiscal']
  }
  expected: {
    nombre_de_parts: number
    impôt_brut_sans_plafond: string
    impôt_après_plafond_qf: string
    réfaction_outre_mer: string
    décote: string
    impôt_net_avant_crédits: string
  }
}

/**
 * Foyers comparés : les 12 000 du différentiel C0.10 (seuils ± 1 € et tirage à graine fixe), les deux
 * côtés de chaque baisse du balayage exhaustif et, en centimes, l'arrondi du CGI 193.
 */
export function parityCases(): EntreeIR2026[] {
  const entry = (
    revenuNetImposableCentimes: number,
    foyer: Omit<EntreeIR2026, 'dateDeCalcul' | 'revenuNetImposableCentimes'>,
  ): EntreeIR2026 => ({ ...foyer, dateDeCalcul: '2026-07-01', revenuNetImposableCentimes })
  const households = generate().scenarios.map((s, i) =>
    // Un foyer sur dix reçoit 49, 50 ou 51 centimes.
    entry(s.revenuEuros * 100 + (i % 10 === 0 ? 49 + (i % 3) : 0), {
      situationFamiliale: s.situationFamiliale,
      enfantsAChargeExclusiveOuPrincipale: s.agesEnfants.length,
      appreciationVitSeul: s.appreciationVitSeul,
      domicileFiscal: s.domicileFiscal,
    }),
  )
  const transitions = cliffs.profiles.flatMap((p) =>
    p.transitions.flatMap((t) =>
      [t.revenuAvant, t.revenuApres].map((revenu) =>
        entry(revenu * 100, {
          situationFamiliale: p.situationFamiliale as EntreeIR2026['situationFamiliale'],
          enfantsAChargeExclusiveOuPrincipale: p.enfants,
          appreciationVitSeul: p.appreciationVitSeul,
          domicileFiscal: p.domicileFiscal as EntreeIR2026['domicileFiscal'],
        }),
      ),
    ),
  )
  return [...households, ...transitions]
}

async function compareWithCatala() {
  const cases = parityCases()
  const dir = await mkdtemp(join(tmpdir(), 'bdl-parity-'))
  let compiled: ResultatIR2026[]
  try {
    await chmod(dir, 0o755)
    await Bun.write(join(dir, 'noyau_ir.catala_fr'), await Bun.file(join(corpusDir, catalaFile)).text())
    await Bun.write(
      join(dir, 'run.py'),
      `${buildPythonHarness('noyau_ir.catala_fr', 'Noyau_ir', true, '/work')}\n${await Bun.file(join(import.meta.dir, 'verify-parity.py')).text()}`,
    )
    await Bun.write(join(dir, 'input.json'), JSON.stringify(cases))
    const run = await runInSandbox({
      workdir: dir,
      command: ['nice', 'python3', '/work/run.py'],
      timeoutMs: 300_000,
      memoryMb: 768,
      cpus: 1,
      network: false,
    })
    if (run.exitCode !== 0 || run.timedOut) throw new Error(`${run.stderr}\n${run.stdout}`)
    compiled = JSON.parse(run.stdout) as ResultatIR2026[]
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
  if (compiled.length !== cases.length) throw new Error('Nombre de sorties Catala incohérent.')
  for (const [i, input] of cases.entries()) {
    const web = calculIR2026(input)
    const catala = compiled[i] as ResultatIR2026
    for (const field of Object.keys(web) as (keyof ResultatIR2026)[]) {
      if (web[field] !== catala[field]) {
        throw new Error(
          `Écart de parité : ${JSON.stringify(input)} ${field}, web ${web[field]}, Catala ${catala[field]}.`,
        )
      }
    }
  }
  return cases.length
}

export async function verifyParity() {
  const lock = await readImageLock()
  const stagedFile = stagedPath(catalaFile)
  const sandbox = await withStagedCorpus(
    corpusDir,
    (staged) =>
      runInSandbox({
        workdir: staged,
        command: ['clerk', 'test', '-I', '.', '--color=never', stagedFile],
        timeoutMs: 60_000,
        memoryMb: 1536,
        cpus: 2,
        network: false,
      }),
    [catalaFile],
  )
  const echec = echecEssais([catalaFile], sandbox)
  if (echec) {
    throw new Error(
      `Échec clerk test dans le bac à sable Catala : ${echec} :\n${sandbox.stdout}\n${sandbox.stderr}`,
    )
  }

  const parsed = Bun.YAML.parse(await Bun.file(oracleFile).text()) as OracleCase[]
  let checked = 0
  for (const item of parsed) {
    // Ces cas historiques décrivent le calcul avant les arrondis de liquidation du CGI 1657.
    const centimes = BigInt(parseEuroCents(item.inputs.revenu_net_imposable))
    const out = calculExact((centimes + 50n) / 100n, {
      situationFamiliale: item.inputs.situation_familiale,
      enfantsAChargeExclusiveOuPrincipale: item.inputs.enfants_à_charge_exclusive_ou_principale,
      appreciationVitSeul: item.inputs.appréciation_vit_seul,
      domicileFiscal: item.inputs.domicile_fiscal,
    })
    const checks: [string, number, number][] = [
      ['nombre_de_parts', Number(out.demiParts) / 2, item.expected.nombre_de_parts],
      ['impôt_brut_sans_plafond', auCentime(out.brut), parseEuroCents(item.expected.impôt_brut_sans_plafond)],
      [
        'impôt_après_plafond_qf',
        auCentime(out.apresPlafond),
        parseEuroCents(item.expected.impôt_après_plafond_qf),
      ],
      ['réfaction_outre_mer', auCentime(out.refaction), parseEuroCents(item.expected.réfaction_outre_mer)],
      ['décote', auCentime(out.decote), parseEuroCents(item.expected.décote)],
      ['impôt_net_avant_crédits', auCentime(out.net), parseEuroCents(item.expected.impôt_net_avant_crédits)],
    ]
    for (const [field, got, want] of checks) {
      if (got !== want) {
        throw new Error(`Écart de parité sur ${item.id}.${field} : obtenu ${got}, attendu ${want}`)
      }
    }
    checked++
  }

  const comparedCases = await compareWithCatala()

  return {
    comparedCases,
    catalaVersion: lock.catala,
    catalaDigest: lock.digest,
    catalaTestsPassed: true,
    oracleCasesChecked: checked,
    durationMs: sandbox.durationMs,
  }
}

if (import.meta.main) {
  const result = await verifyParity()
  console.log(JSON.stringify(result, null, 2))
}
