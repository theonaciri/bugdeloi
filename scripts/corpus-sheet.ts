/** Lecture d'une fiche d'analyse (`corpus/analyses/`), partagée par les contrôles du corpus. */
import { normalizeLegalText, sha256Hex } from '../packages/core/src/legi.ts'

// Mots-clés d'un seul mot du lexer français de Catala 1.3.2 (compiler/surface/lexer_fr.cppo.ml) qu'un
// agent est tenté d'employer comme nom : le compilateur n'en donne qu'une erreur de syntaxe obscure.
export const RESERVED = new Set([
  'résultat',
  'entrée',
  'interne',
  'contexte',
  'donnée',
  'condition',
  'conséquence',
  'état',
  'étiquette',
  'exception',
  'type',
  'règle',
  'structure',
  'somme',
  'contenu',
  'date',
  'durée',
  'argent',
  'entier',
  'décimal',
  'booléen',
  'an',
  'mois',
  'jour',
  'minimum',
  'maximum',
  'définition',
  'assertion',
  'déclaration',
])

/** Empreinte annoncée par la fiche (« SHA-256 `…` »). */
export function sheetHash(sheet: string): string | null {
  return /SHA-256\s*`([0-9a-f]{64})`/.exec(sheet)?.[1] ?? null
}

/** Texte cité en `>`, seulement si son empreinte est celle que la fiche annonce. */
export function citedText(sheet: string): string | null {
  const hash = sheetHash(sheet)
  const quote = sheet
    .split('\n')
    .filter((l) => l.startsWith('>'))
    .map((l) => l.replace(/^>\s?/, ''))
    .join('\n')
  return hash && quote && sha256Hex(normalizeLegalText(quote)) === hash ? quote : null
}

/** Date de début de la version analysée, lue dans l'en-tête (avant la première section). */
export function sheetVersion(sheet: string): string | null {
  const header = sheet.split(/^##\s/m)[0] ?? ''
  return (
    /version(?:\s+en\s+vigueur)?\s+(?:du|depuis\s+le|à\s+compter\s+du)\s+(\d{4}-\d{2}-\d{2})/i.exec(
      header,
    )?.[1] ?? null
  )
}

/**
 * Vrai si le code porte, hors commentaires, « assertion date_d_application >= |date| ». Les assertions
 * des tests (« cas.date_d_application ») ne comptent pas.
 */
export function boundsVersion(code: string, date: string): boolean {
  const bounds = code
    .replace(/#.*/g, '')
    .matchAll(/^\s*assertion\s+\(?\s*date_d_application\s*>=\s*\|(\d{4}-\d{2}-\d{2})\|/gm)
  return [...bounds].some((match) => match[1] === date)
}

/** Bloc ```catala de la section « Interface proposée ». */
export function interfaceBlock(sheet: string): string | null {
  const section = sheet.split(/^##\s+Interface[^\n]*\n/im)[1]?.split(/^##\s+/m)[0] ?? ''
  return /```catala\n([\s\S]*?)```/.exec(section)?.[1] ?? null
}
