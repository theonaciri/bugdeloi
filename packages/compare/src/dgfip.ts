import { chmod, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { runInSandbox } from '@bugdeloi/runner'
import type { Scenario } from '../../../replications/c0.8-openfisca/scenarios.ts'
import { hashOf } from '../../sweep/src/certificate.ts'
import irMapping from '../mappings/LEGIARTI000053542636.v1.dgfip-m.v1.json'
import type { SimulatorResult } from './engines.ts'
import type { Mapping } from './mapping.ts'
import { hostArch, mlangLocks, presenceLocks } from './platform.ts'

type Output = { variable: string; tolerance: number; excludeComponent?: string }
export type DgfipMapping = Omit<typeof irMapping, 'outputs'> & { outputs: Record<string, Output> }

export interface DgfipEngine {
  mapping: DgfipMapping
  run: (mapping: Mapping, scenarios: Scenario[], executablePath?: string) => Promise<SimulatorResult>
}

const binaryPath = resolve(import.meta.dir, '../../../.compare/mlang/dgfip-m')

export const dgfipMapping: DgfipMapping = irMapping

// DINR, déclaration des revenus 2025, p. 18. Le dossier donne le revenu imposable,
// l’impôt après décote et le montant payé par le célibataire.
// https://www.impots.gouv.fr/sites/default/files/media/1_metier/5_international/actualite/dossier-de-presse-dinr-revenus-2025_03_2026.pdf#page=18
const officialCases = [
  {
    id: 'ir-dinr-celibataire',
    revenuEuros: 17_370,
    situationFamiliale: 'Célibataire',
    expected: { RNI: 17_370, NBPT: 1, IDRS4: 25, IRN: 0 },
  },
  {
    id: 'ir-dinr-couple',
    revenuEuros: 34_200,
    situationFamiliale: 'ImpositionCommune',
    expected: { RNI: 34_200, NBPT: 2, IDRS4: 275 },
  },
] as const

export function dgfipInputs(scenario: Scenario, mapping: DgfipMapping) {
  const { inputs, period } = mapping
  if (scenario.agesEnfants.length > 8 || scenario.agesEnfants.some((age) => age >= 18)) {
    throw new Error(`Profil DGFiP hors champ (enfants mineurs, 8 au plus) : ${scenario.id}.`)
  }
  const fields: Record<string, number> = {
    [inputs.year]: period,
    [inputs.campaign]: period + 1,
    [inputs.millésime]: period,
    [inputs.region]: inputs.domiciles[scenario.domicileFiscal],
    [inputs.situations[scenario.situationFamiliale]]: 1,
    [inputs.birthDeclarant]: period - 40,
  }
  if (scenario.situationFamiliale === 'ImpositionCommune') fields[inputs.birthJoint] = period - 40
  if (scenario.agesEnfants.length) {
    fields[inputs.children] = scenario.agesEnfants.length
    scenario.agesEnfants.forEach((age, index) => {
      fields[`${inputs.birthChildPrefix}${index}`] = period - age
    })
    if (
      scenario.appreciationVitSeul &&
      (scenario.situationFamiliale === 'Célibataire' || scenario.situationFamiliale === 'Divorcé')
    )
      fields[inputs.singleParent] = 1
  }
  if (scenario.revenuEuros) fields[inputs.income] = scenario.revenuEuros
  return fields
}

// Ce que `%.17g` écrit pour un nombre fini. Ni hexadécimal, ni espace, ni signe « + ».
const NOMBRE_C = /^-?\d+(?:\.\d+)?(?:e[+-]\d{2,3})?$/

/** Un nombre écrit par le pont. Trop petit ou trop grand pour un double, il n'en vient pas : le lire donnerait un faux zéro ou l'infini. */
function nombreDuPont(v: string): boolean {
  if (!NOMBRE_C.test(v)) return false
  const n = Number(v)
  return Number.isFinite(n) && (n !== 0 || !/[1-9]/.test(v.split('e')[0] ?? ''))
}

/** Sorties du pont C. En protocole v2, `NA` dit qu'une variable n'est pas définie ; le v1, historique, écrit alors 0. */
export function lireSortiesM(
  stdout: string,
  foyers: number,
  outputs: string[],
  protocole: 1 | 2,
): Record<string, number | null>[] {
  // Seule la fin de ligne finale se retire : une tabulation en trop est une colonne en trop.
  const lines = stdout.replace(/\r?\n$/, '').split(/\r?\n/)
  if (lines.length !== foyers) throw new Error('Nombre de sorties DGFiP incohérent.')
  return lines.map((line) => {
    const fields = line.split('\t')
    const absente = (v: string) => protocole === 2 && v === 'NA'
    if (fields.length !== outputs.length || fields.some((v) => !absente(v) && !nombreDuPont(v))) {
      throw new Error('Sorties DGFiP invalides.')
    }
    return Object.fromEntries(
      outputs.map((name, i) => [name, absente(fields[i] ?? '') ? null : Number(fields[i])]),
    )
  })
}

/** Protocole historique, celui des certificats C0.10 : une variable non définie vaut 0. */
export async function runM(inputs: Record<string, number>[], outputs: string[], executablePath: string) {
  const { binarySha256 } = mlangLocks[hostArch()]
  const stdout = await executer(inputs, outputs, executablePath, binarySha256)
  return lireSortiesM(stdout, inputs.length, outputs, 1) as Record<string, number>[]
}

/** Protocole v2 : une variable non définie vaut `null`, un zéro calculé vaut 0. */
export async function runMPresence(
  inputs: Record<string, number>[],
  outputs: string[],
  executablePath: string,
) {
  const lock = presenceLocks[hostArch()]
  if (!lock) throw new Error(`Aucun binaire DGFiP v2 verrouillé pour ${hostArch()}.`)
  const stdout = await executer(inputs, outputs, executablePath, lock.binarySha256)
  return lireSortiesM(stdout, inputs.length, outputs, 2)
}

async function executer(
  inputs: Record<string, number>[],
  outputs: string[],
  executablePath: string,
  sha256: string,
) {
  const binary = Bun.file(executablePath)
  if (!(await binary.exists())) throw new Error('Construire le moteur DGFiP avec infra/mlang/build.sh.')
  const executable = await binary.bytes()
  const digest = new Bun.CryptoHasher('sha256').update(executable).digest('hex')
  if (digest !== sha256) throw new Error('Binaire DGFiP différent du verrou.')
  const workdir = await mkdtemp(join(tmpdir(), 'bdl-dgfip-'))
  try {
    await chmod(workdir, 0o755)
    const program = join(workdir, 'dgfip-m')
    await Bun.write(program, executable)
    await chmod(program, 0o755)
    await Bun.write(
      join(workdir, 'inputs.txt'),
      `${inputs.map((row) => Object.entries(row).flat().join(' ')).join('\n')}\n`,
    )
    const result = await runInSandbox({
      workdir,
      command: ['nice', 'sh', '-c', 'exec /work/dgfip-m "$@" </work/inputs.txt', 'dgfip-m', ...outputs],
      timeoutMs: 120_000,
      memoryMb: 512,
      cpus: 1,
      network: false,
    })
    if (result.timedOut || result.exitCode !== 0) {
      throw new Error(`Code M (état ${result.exitCode})\n${result.stderr}`)
    }
    return result.stdout
  } finally {
    await rm(workdir, { recursive: true, force: true })
  }
}

export const dgfipEngine: DgfipEngine = {
  mapping: dgfipMapping,
  async run(mapping, scenarios, executablePath = binaryPath) {
    if (mapping.id !== dgfipMapping.mapping || mapping.interface !== dgfipMapping.interface) {
      throw new Error(`Correspondance DGFiP absente pour ${mapping.id}.`)
    }
    const { inputs, outputs, period } = dgfipMapping
    const columns = [
      ...new Set([
        inputs.netIncome,
        ...Object.values(outputs).flatMap(({ variable, excludeComponent }) =>
          excludeComponent ? [variable, excludeComponent] : [variable],
        ),
      ]),
    ]
    const controls = officialCases.map(({ id, revenuEuros, situationFamiliale }) =>
      dgfipInputs(
        {
          id,
          revenuEuros,
          situationFamiliale,
          domaine: 'ir',
          agesEnfants: [],
          appreciationVitSeul: false,
          domicileFiscal: 'Métropole',
        },
        dgfipMapping,
      ),
    )
    const measured = await runM(
      [...controls, ...scenarios.map((scenario) => dgfipInputs(scenario, dgfipMapping))],
      columns,
      executablePath,
    )
    const controlResults = measured.splice(0, controls.length)
    for (const [i, { id, expected }] of officialCases.entries()) {
      for (const [variable, value] of Object.entries(expected)) {
        const observed = controlResults[i]?.[variable]
        if (observed !== value) {
          throw new Error(`Exemple officiel ${id} : ${variable} = ${observed}, attendu ${value}.`)
        }
      }
    }
    const lock = mlangLocks[hostArch()]
    const versions = {
      dgfip_m_commit: lock.dgfip.commit,
      dgfip_m_tree: lock.dgfip.tree2025,
      dgfip_m_period: String(period),
      mlang_commit: lock.mlang.commit,
      mlang_build_lock_sha256: hashOf(lock),
      dgfip_m_binary_sha256: lock.binarySha256,
    }
    const results = new Map<string, Record<string, number>>()
    for (const [i, scenario] of scenarios.entries()) {
      const row = measured[i]
      if (!row || row[inputs.netIncome] !== scenario.revenuEuros) {
        throw new Error(
          `Le revenu net imposable DGFiP diffère du foyer ${scenario.id} : ${row?.[inputs.netIncome]}.`,
        )
      }
      results.set(scenario.id, row)
    }
    return { versions, results }
  },
}
