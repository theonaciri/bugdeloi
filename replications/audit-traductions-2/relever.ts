#!/usr/bin/env bun
/**
 * Relevé du rejeu : écrit dans `rejeu.json` les essais que clerk a réellement exécutés et réussis.
 *
 *   bun replications/audit-traductions-2/relever.ts <dossier de travail> [tirage|contre-cas]
 *
 * `rejouer.sh` l'appelle après clerk. `<dossier>/clerk.json` est la sortie de `clerk test --json`, `<dossier>/corpus` la
 * copie exécutée. Rien n'est écrit si un fichier diffère du tirage, si un essai déclaré manque ou si un essai échoue.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import { arbreAu } from '../audit-traductions/tirer.ts'
import { lireTirage } from './tirer.ts'

export interface Execution {
  fichier: string
  /** Empreinte du fichier au commit lu, avant l'ajout éventuel d'un contre-cas. */
  sha256: string
  /** Contre-cas ajouté au fichier, et son empreinte. */
  contre_cas?: string
  sha256_contre_cas?: string
  /** Champs d'application `#[test]` exécutés et réussis, séparés par une espace. */
  essais: string
}
export interface Rejeu {
  image: string
  lu: string
  sha256_tirage: string
  tirage: Execution[]
  contre_cas: Execution[]
}
export interface RapportClerk {
  'test-results': { file: string; tests: { scopes: { scope_name: string; success: boolean }[] } }[]
}

const ici = import.meta.dir
const texte = (nom: string) => readFileSync(join(ici, nom), 'utf8')
export const sha256Tirage = () => sha256Hex(texte('tirage.json'))
export const lireRejeu = (): Rejeu => JSON.parse(texte('rejeu.json'))
export const imageDuRejeu = () => /^image=(\S+)$/m.exec(texte('rejouer.sh'))?.[1] ?? ''

/** Noms des essais déclarés dans une source. */
export const essaisDeclares = (source: string) =>
  [...source.matchAll(/^#\[test\]\s*déclaration champ d'application\s+([^\s:]+)/gm)].map((m) => m[1] ?? '')

/** Chemin d'un fichier du corpus dans la copie de `tools/stage-corpus.sh` : tirets des dossiers remplacés. */
const cheminCopie = (fichier: string) => {
  const parties = fichier.replace(/^corpus\//, '').split('/')
  const nom = parties.pop() ?? ''
  return ['/work', ...parties.map((p) => p.replaceAll('-', '_')), nom].join('/')
}

/** Essais réussis d'un fichier selon clerk ; refuse un essai déclaré et non exécuté, un échec ou un fichier absent. */
export function essaisReussis(rapport: RapportClerk, fichier: string, source: string): string[] {
  const chemin = cheminCopie(fichier)
  const resultats = rapport['test-results'].filter((r) => r.file === chemin).flatMap((r) => r.tests.scopes)
  const echecs = resultats.filter((s) => !s.success).map((s) => s.scope_name)
  if (echecs.length) throw new Error(`${fichier} : essai(s) en échec : ${echecs.join(', ')}`)
  const executes = resultats.map((s) => s.scope_name).sort()
  const declares = essaisDeclares(source).sort()
  if (!declares.length || executes.join(' ') !== declares.join(' '))
    throw new Error(`${fichier} : ${declares.length} essai(s) déclaré(s), ${executes.length} exécuté(s)`)
  return executes
}

/** Nombre d'essais que le relevé atteste pour cette source ; refuse un relevé absent ou d'une autre version. */
export function essaisAttestes(rejeu: Rejeu, lu: string, fichier: string, source: string): number {
  if (rejeu.lu !== lu || rejeu.sha256_tirage !== sha256Tirage() || rejeu.image !== imageDuRejeu())
    throw new Error('rejeu.json ne vient pas de ce tirage ou de cette image : relancer rejouer.sh')
  const execution = rejeu.tirage.find((e) => e.fichier === fichier)
  if (!execution) throw new Error(`${fichier} : aucun rejeu relevé`)
  if (execution.sha256 !== sha256Hex(source)) throw new Error(`${fichier} : rejeu d'une autre version`)
  if (execution.essais !== essaisDeclares(source).sort().join(' '))
    throw new Error(`${fichier} : le relevé ne couvre pas les essais déclarés`)
  return execution.essais.split(' ').length
}

if (import.meta.main) {
  const [travail, partie = 'tirage'] = parseArgs({ allowPositionals: true }).positionals
  if (!travail) throw new Error('dossier de travail nécessaire')
  const tirage = lireTirage()
  const rapport: RapportClerk = JSON.parse(readFileSync(join(travail, 'clerk.json'), 'utf8'))
  const sources = await arbreAu(tirage.lu, 'corpus/**/*.catala_fr')
  const empreintes = new Map(tirage.tires.map((u) => [u.fichier, u.sha256]))
  const relever = (fichier: string, cas?: string): Execution => {
    const source = sources.get(fichier) ?? ''
    if (sha256Hex(source) !== empreintes.get(fichier)) throw new Error(`${fichier} : hors du tirage`)
    const contreCas = cas ? texte(`contre-cas/${cas}`) : ''
    const attendu = cas
      ? `${source}\n\`\`\`catala\n${contreCas.slice(contreCas.indexOf('\n') + 1)}\`\`\`\n`
      : source
    if (readFileSync(join(travail, fichier), 'utf8') !== attendu)
      throw new Error(`${fichier} : la copie exécutée diffère du fichier attendu`)
    const essais = essaisReussis(rapport, fichier, attendu).join(' ')
    const base = { fichier, sha256: sha256Hex(source) }
    return cas
      ? { ...base, contre_cas: cas, sha256_contre_cas: sha256Hex(contreCas), essais }
      : { ...base, essais }
  }
  const entete = { image: imageDuRejeu(), lu: tirage.lu, sha256_tirage: sha256Tirage() }
  const ancien = existsSync(join(ici, 'rejeu.json')) ? lireRejeu() : undefined
  const garde = ancien && Object.entries(entete).every(([cle, v]) => ancien[cle as keyof Rejeu] === v)
  const rejeu: Rejeu = {
    ...entete,
    tirage: garde ? ancien.tirage : [],
    contre_cas: garde ? ancien.contre_cas : [],
  }
  if (partie === 'contre-cas')
    rejeu.contre_cas = readdirSync(join(ici, 'contre-cas'))
      .sort()
      .map((cas) => relever(texte(`contre-cas/${cas}`).split('\n')[0]?.slice(2) ?? '', cas))
  else rejeu.tirage = [...new Set(tirage.tires.map((u) => u.fichier))].sort().map((f) => relever(f))
  writeFileSync(join(ici, 'rejeu.json'), `${JSON.stringify(rejeu, null, 2)}\n`)
  const releves = partie === 'contre-cas' ? rejeu.contre_cas : rejeu.tirage
  const total = releves.reduce((n, e) => n + e.essais.split(' ').length, 0)
  console.log(`${total} essais exécutés et réussis dans ${releves.length} fichiers ; relevé dans rejeu.json`)
}
