import { readdirSync } from 'node:fs'
import { join } from 'node:path'

const identifier = /^[a-z][a-z0-9_]*$/i
export const mappingId = /^LEGIARTI\d{12}\.v[1-9]\d*$/
const legalUnit = /^LEGIARTI\d{12}@\d{4}-\d{2}-\d{2}$/
const sourceFile = /^(?:[a-z0-9_-]+\/)+[a-z0-9_-]+\.catala_fr$/
const domains = ['ir', 'prestations', 'autre'] as const
const sourceFields = [
  'revenuEuros',
  'situationFamiliale',
  'agesEnfants',
  'appreciationVitSeul',
  'domicileFiscal',
  'dateApplication',
]

function invalid(field: string): never {
  throw new Error(`Correspondance invalide (${field}).`)
}

export function record(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalid(field)
  return value as Record<string, unknown>
}

export function array(value: unknown, field: string): unknown[] {
  return Array.isArray(value) ? value : invalid(field)
}

function string(value: unknown, field: string, pattern = /\S/) {
  return typeof value === 'string' && pattern.test(value) ? value : invalid(field)
}

export function number(value: unknown, field: string) {
  return typeof value === 'number' && Number.isFinite(value) ? value : invalid(field)
}

function integer(value: unknown, field: string, min: number, max: number) {
  const n = number(value, field)
  return Number.isInteger(n) && n >= min && n <= max ? n : invalid(field)
}

function choice<const T extends string>(value: unknown, field: string, values: readonly T[]): T {
  const match = values.find((v) => value === v)
  return match ?? invalid(field)
}

function amounts(value: unknown, units: string[]) {
  const o = record(value, 'seuil')
  const source = string(o.source, 'seuil.source')
  if (!units.some((unit) => source.startsWith(`${unit},`))) invalid('seuil.source')
  return { source, euros: array(o.euros, 'euros').map((v) => integer(v, 'euros', 0, 10_000_000)) }
}

export function parseMapping(data: unknown) {
  const o = record(data, 'racine')
  const id = string(o.id, 'id', mappingId)
  const legalUnits = array(o.legalUnits, 'legalUnits').map((v) => string(v, 'LEGIARTI', legalUnit))
  if (!legalUnits.some((unit) => unit.startsWith(`${id.split('.')[0]}@`))) invalid('legalUnits')
  if (new Set(legalUnits.map((unit) => unit.split('@')[0])).size !== legalUnits.length) invalid('legalUnits')
  const catala = record(o.catala, 'catala')
  const of = record(o.openfisca, 'openfisca')
  const period = integer(of.period, 'openfisca.period', 1900, 9999)
  const referencePeriod =
    of.referencePeriod === undefined
      ? undefined
      : integer(of.referencePeriod, 'openfisca.referencePeriod', 1900, 9999)
  if (referencePeriod === period) invalid('openfisca.referencePeriod')
  const thresholds = record(o.thresholds, 'thresholds')
  const outputs = array(o.outputs, 'outputs').map((v) => {
    const row = record(v, 'outputs[]')
    const tolerance = number(row.tolerance, 'tolerance')
    if (tolerance < 0) invalid('tolerance')
    const optionalField = (key: string) =>
      row[key] === undefined ? undefined : string(row[key], key, identifier)
    const conversion = choice(row.conversion, 'conversion', ['decimal', 'money', 'integer', 'bool'])
    const unit = choice(row.unit, 'unit', ['part', 'EUR', 'bool', 'ratio', 'jour'])
    if ((conversion === 'money') !== (unit === 'EUR')) invalid('unit')
    if ((conversion === 'bool') !== (unit === 'bool')) invalid('unit')
    return {
      id: string(row.id, 'output.id', identifier),
      label: row.label === undefined ? undefined : string(row.label, 'output.label'),
      catala: string(row.catala, 'output.catala', identifier),
      openfisca: string(row.openfisca, 'output.openfisca', identifier),
      subtract: optionalField('subtract'),
      excludeComponent: optionalField('excludeComponent'),
      sign: row.sign === -1 ? -1 : row.sign === undefined ? 1 : invalid('sign'),
      unit,
      conversion,
      tolerance,
      upstream: array(row.upstream ?? [], 'upstream').map((field) => string(field, 'upstream', identifier)),
    }
  })
  const seen = new Set<string>()
  for (const output of outputs) {
    if (seen.has(output.id) || output.upstream.some((parent) => !seen.has(parent)))
      invalid('outputs (ordre ou doublon)')
    seen.add(output.id)
  }
  if (!seen.size) invalid('outputs')
  const inputNames = record(of.inputs, 'openfisca.inputs')
  const inputs = Object.fromEntries(
    Object.entries(record(catala.inputs, 'catala.inputs')).map(([name, v]) => {
      const pair = array(v, name)
      if (pair.length !== 2) invalid(name)
      const field = choice(pair[0], name, sourceFields)
      string(inputNames[field], 'openfisca.inputs')
      return [string(name, name, identifier), [field, string(pair[1], name, identifier)]]
    }),
  )
  return {
    id,
    domain: o.domain === undefined ? ('ir' as const) : choice(o.domain, 'domain', domains),
    interface: string(o.interface, 'interface', /^\p{L}[\p{L}\p{N}_]*@v[1-9]\d*$/u),
    legalUnits,
    catala: {
      file: string(catala.file, 'catala.file', sourceFile),
      module: string(catala.module, 'catala.module', identifier),
      scope: string(catala.scope, 'catala.scope', identifier),
      inputType: string(catala.inputType, 'catala.inputType', identifier),
      inputs,
    },
    openfisca: {
      version: string(of.version, 'openfisca.version', /^\d+\.\d+\.\d+$/),
      period,
      referencePeriod,
      inputs: Object.fromEntries(
        Object.entries(inputNames).map(([field, value]) => [field, string(value, field)]),
      ),
    },
    outputs,
    thresholds: {
      brackets: thresholds.brackets === undefined ? undefined : amounts(thresholds.brackets, legalUnits),
      amounts: array(thresholds.amounts, 'thresholds.amounts').map((v) => amounts(v, legalUnits)),
      probeMax: integer(thresholds.probeMax, 'probeMax', 1, 10_000_000),
      probes: array(thresholds.probes, 'probes').map((v) => {
        const probe = record(v, 'probe')
        const op = choice(probe.op, 'probe.op', ['positive', 'zeroAfter', 'greaterThan', 'plateau'])
        return {
          id: string(probe.id, 'probe.id'),
          op,
          field: string(probe.field, 'probe.field', identifier),
          other:
            op === 'zeroAfter' || op === 'greaterThan'
              ? string(probe.other, 'probe.other', identifier)
              : undefined,
          exclude: probe.exclude === undefined ? undefined : string(probe.exclude, 'probe.exclude'),
        }
      }),
    },
  }
}

export type Mapping = ReturnType<typeof parseMapping>

export async function loadMapping(id: string) {
  if (!mappingId.test(id)) invalid('id')
  const mapping = parseMapping(await Bun.file(join(import.meta.dir, '../mappings', `${id}.json`)).json())
  if (mapping.id !== id) invalid('id du fichier')
  return mapping
}

/** Liste les identifiants de correspondances versionnées disponibles dans `packages/compare/mappings/`. */
export function listMappings(): string[] {
  const dir = join(import.meta.dir, '../mappings')
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .map((file) => file.slice(0, -'.json'.length))
    .filter((id) => mappingId.test(id))
    .sort()
}
