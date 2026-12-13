#!/usr/bin/env bun
/**
 * Essai d'une interface d'analyse dans Catala, pour son auteur et pour son relecteur.
 *
 *   bun scripts/sheet-try.ts <fiche.md> <essai.catala_fr> <dossier>
 *
 * Sans essai, écrit un modèle : une définition par sortie et un cas de test à remplir. Avec un essai, assemble
 * dans <dossier> la déclaration de la fiche, recopiée telle quelle, et l'essai ; `tools/bdl.sh try` lance alors
 * `clerk test`. L'essai reste local : il montre que chaque issue de la fiche s'exprime et se calcule.
 * Codes de sortie : 0 prêt à lancer, 1 refusé, 3 modèle écrit.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { interfaceBlock } from './corpus-sheet.ts'

export interface Signature {
  scope: string
  inputs: { name: string; type: string }[]
  outputs: { name: string; type: string }[]
}

/** Champ d'application déclaré par la fiche : le dernier du bloc, après les types qu'il utilise. */
export function signature(block: string): Signature | null {
  const heads = [...block.matchAll(/^déclaration\s+champ\s+d['’]application\s+([^\s:]+)\s*:/gm)]
  const head = heads.at(-1)
  if (!head?.[1]) return null
  const body = block.slice(head.index + head[0].length).split(/^déclaration\s/m)[0] ?? ''
  const fields = (keyword: string) =>
    [...body.matchAll(new RegExp(`^\\s+${keyword}\\s+(\\S+)\\s+contenu\\s+([^#\\n]+)`, 'gm'))].map((m) => ({
      name: m[1] as string,
      type: (m[2] as string).trim(),
    }))
  return { scope: head[1], inputs: fields('entrée'), outputs: fields('résultat') }
}

/** Valeurs laissées à écrire par le modèle. */
const PLACEHOLDER = '??'

export function template({ scope, inputs, outputs }: Signature): string {
  const test = `Essai_${scope}`
  return `${[
    '```catala',
    `champ d'application ${scope}:`,
    "  # Suis la table des sorties de la fiche. Si un cas n'a pas de ligne dans la fiche, c'est la fiche qu'il faut",
    "  # compléter, pas l'essai. `selon … sous forme` oblige à traiter chaque variante.",
    ...outputs.map((o) => `  définition ${o.name} égal à ${PLACEHOLDER} # ${o.type}`),
    '```',
    '',
    '```catala',
    '#[test]',
    `déclaration champ d'application ${test}:`,
    `  cas1 champ d'application ${scope}`,
    `champ d'application ${test}:`,
    '  # Un cas par issue de la fiche, un par lecture ouverte, un par donnée inconnue, et chaque borne.',
    ...inputs.map((i) => `  définition cas1.${i.name} égal à ${PLACEHOLDER} # ${i.type}`),
    ...outputs.map((o) => `  assertion cas1.${o.name} = ${PLACEHOLDER} # ${o.type}`),
    '```',
  ].join('\n')}\n`
}

/** Motifs de refus d'un essai avant de lancer Catala : un essai sans test ou sans assertion réussirait toujours. */
export function trialErrors(trial: string): string[] {
  const errors: string[] = []
  const code = [...trial.matchAll(/^```catala\n([\s\S]*?)^```/gm)].map((m) => m[1]).join('\n')
  const active = code.replace(/(?<!#\[test\].*)#(?!\[test\]).*/g, '')
  if (!code) errors.push('aucun bloc ```catala : Catala ne compile que le contenu de ces blocs.')
  else if (active.includes(PLACEHOLDER))
    errors.push(`il reste ${active.split(PLACEHOLDER).length - 1} valeur(s) « ${PLACEHOLDER} » à écrire.`)
  if (code && !/^#\[test\]/m.test(code)) errors.push('aucun champ « #[test] » : rien ne serait contrôlé.')
  if (code && !/^\s*assertion\s+\S/m.test(active))
    errors.push('aucune assertion : le test réussirait toujours.')
  return errors
}

if (import.meta.main) {
  const [sheetPath, trialPath, directory] = process.argv.slice(2)
  if (!sheetPath || !trialPath || !directory) {
    console.error('Usage : bun scripts/sheet-try.ts <fiche.md> <essai.catala_fr> <dossier>')
    process.exit(1)
  }
  const block = interfaceBlock(readFileSync(sheetPath, 'utf8'))
  if (!block) {
    console.error('Cette fiche ne déclare aucune interface : il n’y a rien à essayer.')
    process.exit(1)
  }
  const declared = signature(block)
  if (!declared) {
    console.error('Le bloc de la fiche ne déclare aucun champ d’application.')
    process.exit(1)
  }
  if (!existsSync(trialPath)) {
    writeFileSync(trialPath, template(declared))
    console.log(`Modèle écrit : ${trialPath}`)
    console.log('Remplace chaque « ?? », ajoute un cas par issue, puis relance la même commande.')
    process.exit(3)
  }
  const trial = readFileSync(trialPath, 'utf8')
  const errors = trialErrors(trial)
  if (errors.length) {
    for (const error of errors) console.error(`${trialPath} : ${error}`)
    process.exit(1)
  }
  writeFileSync(join(directory, 'clerk.toml'), '')
  writeFileSync(join(directory, 'essai.catala_fr'), `\`\`\`catala\n${block.trimEnd()}\n\`\`\`\n\n${trial}`)
}
