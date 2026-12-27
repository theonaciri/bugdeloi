#!/usr/bin/env bun
/**
 * Rejuge les mêmes propositions et les mêmes essais avec les contrôles de la version 21 ou 22 du compilateur. Aucun modèle, aucune base.
 *   bun comparer-controles.ts <dossier du dépôt au SHA de cette version> v21|v22 [mesure-controles|reglage-astra]
 * Le rejeu échoue s'il est incomplet : lot changé, cas ou règle manquants ou en trop, version ou code différents, écart d'état.
 */
import { resolve } from 'node:path'

type Version = 'v21' | 'v22'
/** `seulement` : ces réponses n'ont pas d'acte, les contrôles 22 ne peuvent pas les juger. */
interface Attendu {
  cas: number
  regles: number
  seulement?: Version
}
const LOTS: Record<string, { sha256: string; attendu: Record<string, Attendu> }> = {
  'mesure-controles': {
    sha256: '8200354264f05aa1822ee943cec31e28f8b2e3ade23e919984ec46426642c9ce',
    attendu: { muse: { cas: 14, regles: 30 }, deepseek: { cas: 13, regles: 27 } },
  },
  'reglage-astra': {
    sha256: '590d15f4004448847a9552182dce81a7efb94ec0da446f422bac9132b1262476',
    attendu: { 'astra-v22': { cas: 14, regles: 31 }, 'astra-v21': { cas: 14, regles: 31, seulement: 'v21' } },
  },
}
/** Le commit entier : le compilateur importe aussi `core`, `noyau` et `runner`. */
const CODE = {
  v21: { version: '21', commit: '845a45bff469ec829c8c2916368143b4a62b2470' },
  v22: { version: '22', commit: 'd4bde84cc6b06f0052e5c7a18fb951b2aa9019a8' },
} as const

const echouer = (message: string): never => {
  console.error(`Rejeu refusé : ${message}`)
  process.exit(2)
}
const [depot, cle, nom = 'mesure-controles'] = process.argv.slice(2)
if (!depot || (cle !== 'v21' && cle !== 'v22')) echouer('usage : comparer-controles.ts <dépôt> v21|v22 [lot]')
const lot = (Object.hasOwn(LOTS, nom) ? LOTS[nom] : undefined) ?? echouer(`lot inconnu : ${nom}`)
const code = CODE[cle as keyof typeof CODE]
const racine = resolve(depot as string)
const git = (...x: string[]) => {
  const p = Bun.spawnSync(['git', '-C', racine, ...x], { stderr: 'pipe' })
  if (p.exitCode !== 0) echouer(`git ${x[0]} : ${p.stderr.toString().trim()}`)
  return p.stdout.toString().trim()
}
if (resolve(git('rev-parse', '--show-toplevel')) !== resolve(racine))
  echouer(`${racine} n'est pas la racine d'un dépôt`)
const commit = git('rev-parse', 'HEAD')
if (commit !== code.commit) echouer(`commit ${commit}, attendu ${code.commit}`)
const change = git('status', '--porcelain', '--untracked-files=all')
if (change) echouer(`dossier modifié :\n${change.split('\n').slice(0, 5).join('\n')}`)
const { verifier, VERSION } = (await import(resolve(racine, 'packages/compilateur/src/index.ts'))) as {
  verifier: (...x: unknown[]) => Promise<{ jugements: { cle: string; etat: string }[] }>
  VERSION: string
}
if (VERSION !== code.version) echouer(`version ${VERSION}, attendue ${code.version}`)

const brut = await Bun.file(new URL(`${nom}.json`, import.meta.url)).text()
const empreinte = new Bun.CryptoHasher('sha256').update(brut).digest('hex')
if (empreinte !== lot.sha256) echouer(`lot différent de celui qui a été mesuré (${empreinte})`)
interface Cas {
  essayeur: string
  source: { legiarti: string; num: string }
  proposition: { regles: { cle: string }[] }
  essais: unknown[]
  reveles: number[]
  etats: Record<string, Record<string, string>>
}
const { cas: tous } = JSON.parse(brut) as { cas: Cas[] }
if (new Set(tous.map((c) => `${c.essayeur} ${c.source.legiarti}`)).size !== tous.length)
  echouer('cas en double')
for (const [e, n] of Object.entries(lot.attendu)) {
  const siens = tous.filter((c) => c.essayeur === e)
  const regles = siens.reduce((s, c) => s + c.proposition.regles.length, 0)
  if (siens.length !== n.cas || regles !== n.regles) echouer(`${e} : ${siens.length} cas et ${regles} règles`)
}

const cas = tous.filter((c) => {
  const a = lot.attendu[c.essayeur] ?? echouer(`essayeur inattendu : ${c.essayeur}`)
  return !a.seulement || a.seulement === cle
})

const comptes: Record<string, Record<string, number>> = {}
const ecarts: string[] = []
const juger = async (c: Cas) => {
  const attendus = c.etats[cle as string] ?? echouer(`${c.source.num} : aucun état ${cle}`)
  const { jugements } = await verifier(c.source, c.proposition, c.essais, c.reveles)
  const obtenus = new Map(jugements.map((j) => [j.cle, j.etat]))
  if (obtenus.size !== jugements.length) ecarts.push(`${c.essayeur} ${c.source.num} : règle jugée deux fois`)
  // Dans les deux sens : une règle attendue que rien n'a jugée est un écart, une règle en trop aussi.
  for (const r of new Set([
    ...Object.keys(attendus),
    ...obtenus.keys(),
    ...c.proposition.regles.map((x) => x.cle),
  ]))
    if (!attendus[r] || attendus[r] !== obtenus.get(r))
      ecarts.push(
        `${c.essayeur} ${c.source.num} ${r} : ${attendus[r] ?? 'rien'} attendu, ${obtenus.get(r) ?? 'rien'} obtenu`,
      )
  comptes[c.essayeur] ??= {}
  const n = comptes[c.essayeur] as Record<string, number>
  for (const etat of obtenus.values()) n[etat] = (n[etat] ?? 0) + 1
}
// Trois à la fois : chaque cas compile son propre programme, dans son propre dossier.
const file = [...cas]
await Promise.all(
  [0, 1, 2].map(async () => {
    for (let c = file.shift(); c; c = file.shift()) await juger(c)
  }),
)
for (const e of ecarts.sort()) console.log(e)
// Le dépôt épingle son code, `bun.lock` et l'image Catala. Bun et le contenu de node_modules viennent de la machine : ils sont dits, pas contrôlés.
console.log(`commit ${commit}, bun ${Bun.version}, ${process.platform}/${process.arch}`)
console.log(`${cle}, ${cas.length} cas`, JSON.stringify(comptes), `${ecarts.length} écart(s)`)
process.exit(ecarts.length ? 1 : 0)
