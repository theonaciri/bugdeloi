#!/usr/bin/env bun
/**
 * Rejuge les mêmes propositions et les mêmes essais avec les contrôles d'une version du compilateur. Aucun modèle, aucune base.
 *   bun comparer-controles.ts <dossier du dépôt à la version voulue> [clé des états attendus, v21 ou v22]
 * Les réponses et les états obtenus sont dans mesure-controles.json. Sans clé, les états sont seulement affichés.
 */
import { resolve } from 'node:path'

const [depot = '.', cle] = process.argv.slice(2)
const { verifier, VERSION } = (await import(resolve(depot, 'packages/compilateur/src/index.ts'))) as {
  verifier: (...x: unknown[]) => Promise<{ jugements: { cle: string; etat: string }[] }>
  VERSION: string
}
interface Cas {
  essayeur: string
  source: { num: string }
  proposition: unknown
  essais: unknown[]
  reveles: number[]
  etats: Record<string, Record<string, string>>
}
const { cas } = (await Bun.file(new URL('mesure-controles.json', import.meta.url)).json()) as { cas: Cas[] }
const comptes: Record<string, Record<string, number>> = {}
let ecarts = 0
for (const c of cas) {
  const { jugements } = await verifier(c.source, c.proposition, c.essais, c.reveles)
  for (const j of jugements) {
    comptes[c.essayeur] ??= {}
    const n = comptes[c.essayeur] as Record<string, number>
    n[j.etat] = (n[j.etat] ?? 0) + 1
    const attendu = cle ? c.etats[cle]?.[j.cle] : j.etat
    if (attendu !== j.etat) {
      ecarts++
      console.log(`${c.essayeur} ${c.source.num} ${j.cle} : ${attendu} attendu, ${j.etat} obtenu`)
    }
  }
}
console.log(`version ${VERSION}`, JSON.stringify(comptes), `${ecarts} écart(s)`)
process.exit(ecarts ? 1 : 0)
