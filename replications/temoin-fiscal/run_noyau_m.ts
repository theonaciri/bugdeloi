#!/usr/bin/env bun
/**
 * Exécute réellement le binaire DGFiP code M (protocole v2, `dgfip-m-presence`)
 * sur le périmètre `noyau_ir` (`CalculImpôtRevenu@v1`, revenus 2025) :
 * - les scénarios ciblés aux seuils de `replications/c0.8-openfisca/scenarios.ts`,
 * - les témoins de régression (44 650 € / 3 parts, 0 € seul/couple, 6 foyers C10-*),
 * - un tirage déterministe à graine fixe de 1 000 foyers.
 *
 * Usage :
 *   bun replications/temoin-fiscal/run_noyau_m.ts --out <fichier.json> [--binary <chemin>]
 */
import { mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { dgfipInputs, dgfipMapping, runMPresence } from '../../packages/compare/src/dgfip.ts'
import { hostArch, presenceLocks } from '../../packages/compare/src/platform.ts'
import { domiciles, situations } from '../c0.6/ir2026.ts'
import { type Scenario, scenariosIR } from '../c0.8-openfisca/scenarios.ts'

const OUTPUT_KEYS = [
  'parts',
  'bareme',
  'plafonnement_et_refaction',
  'decote',
  'cotisation_arrondie',
  'recouvrement',
] as const

const M_VARS = OUTPUT_KEYS.map((k) => dgfipMapping.outputs[k].variable)
const SEED = 20261229
const RANDOM_COUNT = 1000
const RANDOM_MAX_RNI = 250_000
const CHILD_AGES = [10, 8, 6, 4, 4, 4]

function mulberry32(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function buildScenarios(): Scenario[] {
  const seen = new Set<string>()
  const out: Scenario[] = []
  const push = (s: Scenario) => {
    const key = [
      s.situationFamiliale,
      s.domicileFiscal,
      s.agesEnfants.length,
      s.appreciationVitSeul ? 1 : 0,
      s.revenuEuros,
    ].join('|')
    if (seen.has(key)) return
    seen.add(key)
    out.push(s)
  }

  // Témoins de régression explicites (Codex PR #1741 + C0.10 critiques)
  const explicit: Scenario[] = [
    {
      id: 'reg-44650-couple-2-enfants',
      domaine: 'ir',
      revenuEuros: 44650,
      situationFamiliale: 'ImpositionCommune',
      agesEnfants: [10, 8],
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    },
    {
      id: 'reg-0-celibataire',
      domaine: 'ir',
      revenuEuros: 0,
      situationFamiliale: 'Célibataire',
      agesEnfants: [],
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    },
    {
      id: 'reg-0-couple',
      domaine: 'ir',
      revenuEuros: 0,
      situationFamiliale: 'ImpositionCommune',
      agesEnfants: [],
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    },
    {
      id: 'reg-c10-59159-famille-1-1',
      domaine: 'ir',
      revenuEuros: 59159,
      situationFamiliale: 'ImpositionCommune',
      agesEnfants: [10, 8],
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    },
    {
      id: 'reg-c10-23393-celibataire-1-enfant',
      domaine: 'ir',
      revenuEuros: 23393,
      situationFamiliale: 'Célibataire',
      agesEnfants: [10],
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    },
    {
      id: 'reg-c10-29579-gmr-celibataire',
      domaine: 'ir',
      revenuEuros: 29579,
      situationFamiliale: 'Célibataire',
      agesEnfants: [],
      appreciationVitSeul: false,
      domicileFiscal: 'GuadeloupeMartiniqueRéunion',
    },
  ]
  for (const s of explicit) push(s)
  for (const s of scenariosIR()) push(s)

  const rng = mulberry32(SEED)
  for (let i = 0; i < RANDOM_COUNT; i++) {
    const domicileFiscal = domiciles[Math.floor(rng() * domiciles.length)] ?? 'Métropole'
    const situationFamiliale = situations[Math.floor(rng() * situations.length)] ?? 'Célibataire'
    const enfants = Math.floor(rng() * 7)
    const canBeAlone =
      (situationFamiliale === 'Célibataire' || situationFamiliale === 'Divorcé') && enfants > 0
    const appreciationVitSeul = canBeAlone ? rng() < 0.5 : false
    const revenuEuros = Math.floor(rng() * (RANDOM_MAX_RNI + 1))
    push({
      id: `rand-${i}`,
      domaine: 'ir',
      revenuEuros,
      situationFamiliale,
      agesEnfants: CHILD_AGES.slice(0, enfants),
      appreciationVitSeul,
      domicileFiscal,
    })
  }
  return out
}

async function main() {
  let out = '.compare/temoin-noyau-m.json'
  let binary = resolve('.compare/mlang/dgfip-m-presence')
  const args = Bun.argv.slice(2)
  while (args.length) {
    const a = args.shift()
    if (a === '--out' && args[0]) out = args.shift() as string
    else if (a === '--binary' && args[0]) binary = resolve(args.shift() as string)
    else throw new Error(`Option inconnue : ${a}`)
  }
  const rows = buildScenarios()
  const inputs = rows.map((s) => dgfipInputs(s, dgfipMapping))
  const raw = await runMPresence(inputs, M_VARS, binary)
  const arch = hostArch()
  const lock = presenceLocks[arch]
  const rev = Bun.spawnSync(['git', 'rev-parse', 'HEAD'])
  const payload = {
    schema: 'bugdeloi/temoin-noyau-m@1',
    protocol: 'mlang-presence-v2',
    arch,
    binarySha256: lock?.binarySha256 ?? null,
    period: dgfipMapping.period,
    revision: rev.exitCode === 0 ? rev.stdout.toString().trim() : null,
    seed: SEED,
    outputs: M_VARS,
    totalFoyers: rows.length,
    foyers: rows.map((s, i) => ({
      id: s.id,
      input: s,
      m: Object.fromEntries(OUTPUT_KEYS.map((k, j) => [k, raw[i]?.[M_VARS[j] ?? ''] ?? null])),
    })),
  }
  await mkdir(dirname(out), { recursive: true })
  await Bun.write(out, `${JSON.stringify(payload, null, 2)}\n`)
  console.log(JSON.stringify({ totalFoyers: rows.length, out, binarySha256: lock?.binarySha256 }))
}

if (import.meta.main) await main()
