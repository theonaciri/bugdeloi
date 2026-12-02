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
    /version(?:\s+(?:en\s+vigueur|applicable))?\s+(?:du|depuis\s+le|à\s+compter\s+du)\s+(\d{4}-\d{2}-\d{2})/i.exec(
      header,
    )?.[1] ?? null
  )
}

/** Contenu de la section « ## Classement… », arrêté au prochain titre de niveau 2. */
function classificationSection(sheet: string): string | null {
  const after = sheet.split(/^##\s+Classement[^\n]*\n/im)[1]
  if (after === undefined) return null
  return after.split(/^##\s+/m)[0] ?? ''
}

/** Vrai si la section comporte le marqueur « calculable » hors négation « non calculable » du même élément. */
function hasCalculableClassification(section: string): boolean {
  return section
    .split(/\r?\n\s*\r?\n|\r?\n(?=\s*(?:[-*+]|\d+[.)])\s+)/)
    .some((segment) => /(?<!\bnon[\s-]+)\bcalculable\b/.test(segment.replace(/[*`]+/g, '')))
}

/** Vrai si la fiche classe au moins une disposition calculable ou d'appréciation (ouvre une traduction). */
export function sheetNeedsInterface(sheet: string): boolean {
  const section = (classificationSection(sheet) ?? sheet).toLowerCase()
  const plain = section.replace(/[*`]+/g, '')
  if (
    hasCalculableClassification(section) ||
    /\bentr[ée]es?\s+d['’]appr[ée]ciation\b|\bappr[ée]ciation_[\p{L}\p{N}_]+/u.test(plain)
  ) {
    return true
  }
  if (/hors[_\s-]p[ée]rim[èe]tre/.test(section) || /[àa]\s+pr[ée]ciser/.test(section)) return false
  return true
}

/**
 * Contrôles mécaniques de cohérence interne d'une fiche d'analyse :
 * - si une énumération de résultat déclare `HorsChamp`, la prose de la fiche précise quand ce cas est produit ;
 * - si l'interface déclare une entrée `appréciation_…`, le classement signale qu'une qualification est reçue ;
 * - si le classement renvoie à « note LEGI », la fiche comporte une section/ligne « Note LEGI » ;
 * - une fiche vN (N >= 2) indique ce qui change par rapport à la version précédente.
 */
export function sheetConsistencyErrors(sheet: string, versionNum: number): string[] {
  const errors: string[] = []
  const block = interfaceBlock(sheet)
  const classification = classificationSection(sheet) ?? ''
  const prose = sheet.replace(/```catala[\s\S]*?```/g, ' ')

  if (block && classification) {
    // 1. Variante HorsChamp dans une énumération de résultat non décrite dans la fiche.
    const enumsWithHorsChamp = new Set<string>()
    let currentEnum: string | null = null
    for (const line of block.split('\n')) {
      const enumHead = /^\s*déclaration\s+énumération\s+([^\s:]+)\s*:/.exec(line)
      if (enumHead?.[1]) {
        currentEnum = enumHead[1]
      } else if (currentEnum && /^\s*--\s+HorsChamp\b/.test(line)) {
        enumsWithHorsChamp.add(currentEnum)
      } else if (currentEnum && /^\s*\S/.test(line) && !/^\s*(?:--|#|donnée\s)/.test(line)) {
        currentEnum = null
      }
    }
    for (const m of block.matchAll(
      /^\s*résultat\s+\S+\s+contenu\s+(?:(?:optionnel|liste)\s+de\s+)*([^\s:]+)/gm,
    )) {
      if (m[1] && enumsWithHorsChamp.has(m[1]) && !/(?:HorsChamp|hors[\s-]champ)/i.test(prose)) {
        errors.push(`la variante de résultat « HorsChamp » (${m[1]}) doit être définie dans la fiche.`)
      }
    }

    // 2. Entrées appréciation_… mentionnées dans le classement.
    const appreciations = [...block.matchAll(/^\s*entrée\s+(appréciation_[^\s]+)\s+contenu\b/gm)]
      .map((m) => m[1])
      .filter((v): v is string => Boolean(v))
    if (
      appreciations.length > 0 &&
      !/(?:appr[ée]ciation|qualif|re[çc]ue|fournie|en\s+entr[ée]e)/i.test(classification)
    ) {
      errors.push(
        `le classement doit indiquer que les entrées d'appréciation sont reçues (${appreciations.join(', ')}).`,
      )
    }
  }

  // 3. Renvoi à « note LEGI » dans le classement sans texte reproduit dans la fiche.
  if (
    classification &&
    /\bnote\s+legi\b/i.test(classification) &&
    !/^(?:#{2,3}\s+)?note\s+legi\b/im.test(sheet)
  ) {
    errors.push(
      'le classement renvoie à la note LEGI sans en reproduire le texte dans une section « Note LEGI ».',
    )
  }

  // 4. Fiche vN (N >= 2) : explication du changement par rapport à une version antérieure (pas la seule mention de vN).
  if (versionNum >= 2) {
    const citesEarlier = [...prose.matchAll(/(?<![\p{L}\p{N}_])v(\d+)\b/giu)].some(
      (m) => Number(m[1]) >= 1 && Number(m[1]) < versionNum,
    )
    const explainsChange =
      /(?:version\s+pr[ée]c[ée]dente|par\s+rapport\s+[àa]|remplace|changement|[ée]volution)/i.test(prose)
    if (!citesEarlier && !explainsChange) {
      errors.push('une fiche vN (N >= 2) doit préciser ce qui change par rapport à la version précédente.')
    }
  }

  return errors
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
