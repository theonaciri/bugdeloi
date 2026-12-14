#!/usr/bin/env bun
/**
 * Contrôle aveugle des tâches oracle : chaque fichier YAML est validé contre la signature publique de son propre
 * bail (`context_pack.objective`), sans lire aucun fichier de `blind_to`.
 *
 *   bun scripts/check-oracle-lease.ts <cas.yaml> <bail.json> [<cas.yaml> <bail.json>…]
 *
 * Un bail vide ('') limite le contrôle au schéma et aux sources. Appelé par `tools/bdl.ts` et `tools/bdl.sh`
 * depuis la racine du dépôt.
 */
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, relative } from 'node:path'
import {
  extractModuleTypes,
  extractScopeSchema,
  generateOracleCatalaFile,
  interfaceScopeName,
  isQualifyingNonLlmOracle,
  mergeImportedTypes,
  validateOracleCases,
} from '../packages/core/src/oracles.ts'

type ModuleTypes = ReturnType<typeof extractModuleTypes>
interface LeaseFile {
  task?: {
    interface?: string
    module?: string | null
    blind_to?: unknown[]
    context_pack?: { objective?: string }
  }
}

const INTERFACES = 'corpus/interfaces'

function fail(message: string): never {
  console.error(message)
  process.exit(1)
}

/** Types des modules publics, sans suivre de lien symbolique ni ouvrir un fichier à garder aveugle. */
function readPublicModules(blind: Set<string>): Map<string, ModuleTypes> {
  const modules = new Map<string, ModuleTypes>()
  if (!existsSync(INTERFACES)) return modules
  const directory = lstatSync(INTERFACES)
  if (!directory.isDirectory() || directory.isSymbolicLink()) return modules
  const root = realpathSync(INTERFACES)
  for (const entry of readdirSync(INTERFACES, { withFileTypes: true })) {
    if (!entry.name.endsWith('.catala_fr') || entry.isSymbolicLink() || !entry.isFile()) continue
    if (blind.has(`interfaces/${entry.name}`)) continue
    const path = join(INTERFACES, entry.name)
    const info = lstatSync(path)
    if (info.isSymbolicLink() || !info.isFile()) continue
    const real = realpathSync(path)
    if (relative(root, real) !== entry.name) continue
    const types = extractModuleTypes(readFileSync(real, 'utf8'))
    if (types.moduleName) modules.set(types.moduleName, types)
  }
  return modules
}

const args = process.argv.slice(2)
if (args.length === 0 || args.length % 2)
  fail('Usage : check-oracle-lease.ts <cas.yaml> <bail.json> [<cas.yaml> <bail.json>…]')

let total = 0
for (let i = 0; i < args.length; i += 2) {
  const path = args[i] ?? ''
  const leasePath = args[i + 1]
  const task = leasePath ? (JSON.parse(readFileSync(leasePath, 'utf8')) as LeaseFile).task : undefined
  const { cases, errors } = validateOracleCases(Bun.YAML.parse(readFileSync(path, 'utf8')), path)
  if (errors.length) fail(errors.map((error) => `[N3 ORACLE SCHEMA] ${error}`).join('\n'))
  if (!cases.some(isQualifyingNonLlmOracle))
    fail(
      `[N3 ORACLE SOURCE] ${path} : aucun cas issu d'une source non-LLM (bofip_example, brochure_officielle, openfisca_test, inria_test, dgfip_m). Ajoute au moins un cas non-LLM vérifiable (bun tools/bdl.ts bofip "<requête>").`,
    )
  total += cases.length

  const objective = task?.context_pack?.objective
  if (!task || !objective) continue
  const modulePinned = Object.hasOwn(task, 'module')
  const expectedModule = task.module ?? null
  const byScope = new Map<string, typeof cases>()
  for (const item of cases) {
    if (task.interface && item.interface !== task.interface)
      fail(
        `[N3 ORACLE INTERFACE] Cas ${item.id} : interface "${item.interface}" différente de celle du bail ("${task.interface}").`,
      )
    if (modulePinned && item.module && item.module !== expectedModule)
      fail(
        `[N3 ORACLE MODULE] Cas ${item.id} : module "${item.module}" incompatible avec celui du bail (${expectedModule ?? 'aucun'}).`,
      )
    const scope = interfaceScopeName(item.interface)
    if (scope) byScope.set(scope, [...(byScope.get(scope) ?? []), item])
  }

  const blind = new Set((task.blind_to ?? []).map((item) => String(item).replace(/^corpus\//, '')))
  const publicModules = readPublicModules(blind)
  const referenced = [...objective.matchAll(/(?<![\p{L}\p{N}_])(\p{Lu}[\p{L}\p{N}_]*)\.\p{Lu}/gu)]
    .map((match) => match[1] ?? '')
    .filter((name) => publicModules.has(name))
  for (const [scope, scoped] of byScope) {
    const extracted = extractScopeSchema(objective, scope, 'blind-interface')
    if (!extracted)
      fail(`[N3 ORACLE INTERFACE] Champ d'application ${scope} introuvable dans la signature du bail.`)
    const usedModules = [...new Set([...(extracted.usedModules ?? []), ...referenced])]
    try {
      generateOracleCatalaFile(mergeImportedTypes({ ...extracted, usedModules }, publicModules), scoped)
    } catch (error) {
      fail(`[N3 ORACLE TYPE] ${error instanceof Error ? error.message : String(error)}`)
    }
  }
}
console.log(`[OK] Schéma d’oracles valide (${args.length / 2} fichier(s), ${total} cas).`)
