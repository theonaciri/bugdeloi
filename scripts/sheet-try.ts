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

/** Champs d'application déclarés par la fiche, avec leurs entrées et leurs résultats. */
export function signatures(block: string): Signature[] {
  const parts = block.split(/^(?=déclaration\s)/m)
  return parts.flatMap((part) => {
    const scope = /^déclaration\s+champ\s+d['’]application\s+([^\s:]+)\s*:/.exec(part)?.[1]
    if (!scope) return []
    const fields = (keyword: string) =>
      [...part.matchAll(new RegExp(`^\\s+${keyword}\\s+(\\S+)\\s+contenu\\s+([^#\\n]+)`, 'gm'))].map((m) => ({
        name: m[1] as string,
        type: (m[2] as string).trim(),
      }))
    return [{ scope, inputs: fields('entrée'), outputs: fields('résultat') }]
  })
}

/** Valeurs laissées à écrire par le modèle. */
const PLACEHOLDER = '??'

const LITERALS: [RegExp, string][] = [
  [/^optionnel de /, 'Absent, ou Présent contenu …'],
  [/^liste de /, '[], ou [a; b]'],
  [/^date$/, '|2026-01-31|'],
  [/^booléen$/, 'vrai ou faux'],
  [/^argent$/, '1 000 €'],
  [/^entier$/, '3'],
  [/^décimal$/, '0,25 ou 20%'],
  [/^durée$/, '8 jour, 3 mois ou 2 an'],
]

function described(type: string): string {
  const example = LITERALS.find(([pattern]) => pattern.test(type))?.[1]
  return `# ${type}${example ? ` : ${example}` : ', une variante de la fiche'}`
}

export function template(declared: Signature[]): string {
  return declared
    .map(({ scope, inputs, outputs }) =>
      [
        '```catala',
        `champ d'application ${scope}:`,
        "  # Suis le classement et les formules de la fiche. Si un cas n'y a pas de réponse, complète la fiche, pas",
        "  # l'essai. `selon … sous forme` oblige à traiter chaque variante. Syntaxe : corpus/CATALA.md.",
        '  # La déclaration vient de la fiche : pour un calcul réutilisé, écris une fonction (« Calcul réutilisé »).',
        ...outputs.map((o) => `  définition ${o.name} égal à ${PLACEHOLDER} ${described(o.type)}`),
        '```',
        '',
        '```catala',
        '#[test]',
        `déclaration champ d'application Essai_${scope}:`,
        `  cas1 champ d'application ${scope}`,
        `champ d'application Essai_${scope}:`,
        '  # Un cas par issue de la fiche, un par lecture ouverte, un par donnée inconnue, et chaque borne.',
        ...inputs.map((i) => `  définition cas1.${i.name} égal à ${PLACEHOLDER} ${described(i.type)}`),
        ...outputs.map((o) => `  assertion cas1.${o.name} = ${PLACEHOLDER} ${described(o.type)}`),
        '```',
        '',
      ].join('\n'),
    )
    .join('\n')
}

/** Motifs de refus d'un essai avant de lancer Catala : il doit contrôler chaque résultat de la fiche. */
export function trialErrors(trial: string, declared: Signature[]): string[] {
  const errors: string[] = []
  const code = [...trial.replace(/\r\n/g, '\n').matchAll(/^```catala[ \t]*\n([\s\S]*?)^```/gm)]
    .map((m) => m[1])
    .join('\n')
  if (!code) return ['aucun bloc ```catala : Catala ne compile que le contenu de ces blocs.']
  const active = code
    .split('\n')
    .map((line) => (/^\s*#\[test\]/.test(line) ? line : line.replace(/#.*/, '')))
    .join('\n')
  if (active.includes(PLACEHOLDER))
    errors.push(`il reste ${active.split(PLACEHOLDER).length - 1} valeur(s) « ${PLACEHOLDER} » à écrire.`)
  if (!/^\s*#\[test\]/m.test(active)) errors.push('aucun champ « #[test] » : rien ne serait contrôlé.')
  // Une égalité réflexive ne teste aucune valeur. Comparaison syntaxique uniquement.
  const asserted = new Set(
    [
      ...active.matchAll(
        /^\s*assertion\b([\s\S]*?)(?=^\s*(?:assertion|définition|déclaration|champ|#)|(?![\s\S]))/gm,
      ),
    ].flatMap((assertion) => {
      const expression = assertion[1] ?? ''
      const sides = expression.split('=')
      if (sides.length === 2) {
        const [left, right] = sides.map((side) =>
          side
            .trim()
            .replace(/\s+/g, ' ')
            .replace(/^[( ]*([\p{L}\p{N}_]+(?:\.[\p{L}\p{N}_]+)+)[) ]*$/u, '$1'),
        )
        if (left === right) return []
      }
      return [...expression.matchAll(/\.([\p{L}\p{N}_]+)/gu)].map((m) => m[1])
    }),
  )
  const missing = declared.flatMap((d) => d.outputs.map((o) => o.name)).filter((name) => !asserted.has(name))
  if (missing.length)
    errors.push(`aucun cas ne contrôle ${missing.join(', ')} : écris « assertion cas1.${missing[0]} = … ».`)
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
  const declared = signatures(block)
  if (declared.length === 0) {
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
  const errors = trialErrors(trial, declared)
  if (errors.length) {
    for (const error of errors) console.error(`${trialPath} : ${error}`)
    process.exit(1)
  }
  writeFileSync(join(directory, 'clerk.toml'), '')
  writeFileSync(join(directory, 'essai.catala_fr'), `\`\`\`catala\n${block.trimEnd()}\n\`\`\`\n\n${trial}`)
}
