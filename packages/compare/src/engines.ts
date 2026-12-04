import { chmod, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { readImageLock, runInSandbox } from '@bugdeloi/runner'
import { hashOf } from '@bugdeloi/sweep'
import { appelerPont } from '../../../replications/c0.8-openfisca/run.ts'
import { foyerIR, PROFILS_IR, type Scenario } from '../../../replications/c0.8-openfisca/scenarios.ts'
import { buildPythonHarness } from '../../../scripts/lib/catala-python.ts'
import type { DgfipEngine } from './dgfip.ts'
import { array, type Mapping, number, record } from './mapping.ts'

const root = resolve(import.meta.dir, '../../..')
const requirements = join(root, 'replications/c0.9-compare/requirements.lock.txt')
const python = join(root, 'replications/c0.8-openfisca/.venv/bin/python')

type Values = Record<string, number>
export interface CatalaResult {
  scenario: Scenario
  values: Values
}

export interface SimulatorResult {
  versions: Record<string, string>
  results: Map<string, Values>
}

export interface Engines {
  catala: (mapping: Mapping, corpusCommit: string, scenarios?: Scenario[]) => Promise<CatalaResult[]>
  dgfip_m?: DgfipEngine
  openfisca: (mapping: Mapping, scenarios: Scenario[], period: number) => Promise<SimulatorResult>
}

export function git(args: string[]) {
  return Bun.spawnSync(['git', ...args], { cwd: root, stdout: 'pipe', stderr: 'pipe' })
}

export function corpusHead() {
  const cmd = git(['rev-parse', 'HEAD'])
  if (cmd.exitCode !== 0) throw new Error(cmd.stderr.toString())
  return cmd.stdout.toString().trim()
}

export const catalaImage = async () => {
  const lock = await readImageLock()
  return `${lock.image.split(':')[0]}@${lock.digest}`
}

export const pythonLock = async () => hashOf(await Bun.file(requirements).text())

function sourceAt(commit: string, file: string) {
  if (!/^[a-f0-9]{40}$/.test(commit)) throw new Error('Commit du corpus invalide.')
  const result = git(['show', `${commit}:corpus/${file}`])
  if (result.exitCode !== 0) throw new Error(result.stderr.toString())
  return result.stdout.toString()
}

const profiles = [
  ...PROFILS_IR,
  ...[0, 1, 2, 3, 4, 5, 6, 7]
    .flatMap((enfants) =>
      (['Célibataire', 'ImpositionCommune', 'Veuf'] as const).map((situationFamiliale, index) => ({
        id: `famille-${index}-${enfants}`,
        situationFamiliale,
        enfants,
      })),
    )
    .filter(
      (profile) =>
        !PROFILS_IR.some(
          (existing) =>
            existing.situationFamiliale === profile.situationFamiliale &&
            existing.enfants === profile.enfants &&
            !existing.domicileFiscal &&
            !existing.appreciationVitSeul,
        ),
    ),
]

export function parseScenario(value: unknown): Scenario {
  const o = record(value, 'foyer')
  const revenuEuros = number(o.revenuEuros, 'revenuEuros')
  const agesEnfants = array(o.agesEnfants, 'agesEnfants').map((age) => number(age, 'âge'))
  const famille = (['Célibataire', 'Divorcé', 'Veuf', 'ImpositionCommune'] as const).find(
    (v) => v === o.situationFamiliale,
  )
  const domicile = (['Métropole', 'GuadeloupeMartiniqueRéunion', 'GuyaneMayotte'] as const).find(
    (v) => v === o.domicileFiscal,
  )
  if (
    typeof o.id !== 'string' ||
    !/^ir-[a-z0-9-]+$/.test(o.id) ||
    o.domaine !== 'ir' ||
    !famille ||
    !domicile ||
    typeof o.appreciationVitSeul !== 'boolean' ||
    !Number.isSafeInteger(revenuEuros) ||
    revenuEuros < 0 ||
    revenuEuros > 10_000_001 ||
    agesEnfants.length > 25 ||
    agesEnfants.some((age) => !Number.isInteger(age) || age < 0 || age > 25)
  ) {
    throw new Error('Foyer IR invalide.')
  }
  return {
    id: o.id,
    domaine: 'ir',
    revenuEuros,
    agesEnfants,
    situationFamiliale: famille,
    domicileFiscal: domicile,
    appreciationVitSeul: o.appreciationVitSeul,
  }
}

async function catala(mapping: Mapping, commit: string, scenarios?: Scenario[]): Promise<CatalaResult[]> {
  const { file, module } = mapping.catala
  const source = sourceAt(commit, file)
  for (const unit of mapping.legalUnits) {
    if (
      !source
        .split('\n')
        .some((line) => line.startsWith('#### Article ') && line.endsWith(`|${unit.split('@')[0]}`))
    ) {
      throw new Error(`Unité ${unit} absente de ${file} au commit ${commit}.`)
    }
  }
  const declared = /^> Module (\w+)/m.exec(source)?.[1]
  if (declared && declared !== module) throw new Error(`Module déclaré différent de ${module}.`)
  const dir = await mkdtemp(join(tmpdir(), 'bdl-compare-'))
  try {
    await chmod(dir, 0o755)
    const sourcePath = join(dir, file)
    await mkdir(dirname(sourcePath), { recursive: true })
    await Bun.write(sourcePath, source)
    if (source.includes('Prologue_france')) {
      const prologue = 'interfaces/prologue_france.catala_fr'
      await mkdir(join(dir, 'interfaces'))
      await Bun.write(join(dir, prologue), sourceAt(commit, prologue))
    }
    const harness = buildPythonHarness(file, module, !!declared, '/work')
    const adapter = await Bun.file(join(import.meta.dir, 'catala_ir.py')).text()
    await Bun.write(
      join(dir, 'run.py'),
      `${harness}\n${adapter}\nprint(json.dumps(run(mod, rt, json.load(open('/work/input.json'))), allow_nan=False))\n`,
    )
    await Bun.write(
      join(dir, 'input.json'),
      JSON.stringify({
        mapping,
        scenarios: scenarios ?? null,
        profiles: profiles.map((profile) => foyerIR(profile, 0)),
        witnesses: [0, 30_000, 60_000, 120_000, 300_000],
      }),
    )
    const result = await runInSandbox({
      workdir: dir,
      command: ['nice', 'python3', '/work/run.py'],
      timeoutMs: 120_000,
      memoryMb: 768,
      cpus: 1,
      network: false,
    })
    if (result.exitCode !== 0 || result.timedOut) {
      throw new Error(`Échec Catala : ${result.stderr}\n${result.stdout}`)
    }
    return array(JSON.parse(result.stdout), 'sortie Catala').map((value) => {
      const o = record(value, 'sortie Catala')
      const values = record(o.values, 'values')
      return {
        scenario: parseScenario(o.scenario),
        values: Object.fromEntries(mapping.outputs.map(({ id }) => [id, number(values[id], id)])),
      }
    })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

export async function assertPythonLock() {
  const check = Bun.spawnSync(
    [
      python,
      '-I',
      '-B',
      '-c',
      [
        'from importlib.metadata import version',
        'import sys',
        'for line in open(sys.argv[1]):',
        '    name, expected = line.strip().split("==")',
        '    if version(name) != expected: raise ValueError(f"{name}: {expected} requis")',
      ].join('\n'),
      requirements,
    ],
    { env: { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' } },
  )
  if (check.exitCode !== 0) throw new Error(`Installer le verrou Python C0.9. ${check.stderr.toString()}`)
}

async function openfisca(mapping: Mapping, scenarios: Scenario[], period: number): Promise<SimulatorResult> {
  const variables = [
    ...new Set(
      mapping.outputs.flatMap((o) => [o.openfisca, ...(o.excludeComponent ? [o.excludeComponent] : [])]),
    ),
  ]
  const result = await appelerPont({ scenarios, period, variables }, python)
  if (result.status !== 'ok') throw new Error(`OpenFisca (${result.code}) : ${result.message}`)
  if (
    result.versions.openfisca_france !== mapping.openfisca.version ||
    result.periode.utilisee !== period ||
    result.periode.demandee !== period
  ) {
    throw new Error('Versions ou période OpenFisca différentes de la correspondance.')
  }
  const results = new Map(result.results.map(({ id, details }) => [id, details]))
  if (result.results.length !== scenarios.length || results.size !== scenarios.length) {
    throw new Error('Nombre de sorties OpenFisca incohérent.')
  }
  return { versions: result.versions, results }
}

export const engines: Engines = { catala, openfisca }
