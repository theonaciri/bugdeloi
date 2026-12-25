/** Lecture d'une fiche d'analyse (`corpus/analyses/`), partagée par les contrôles du corpus. */
import { ETIQUETTE_EFFET } from '../packages/core/src/fiche.ts'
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

/**
 * Vrai si la section annonce une entrée d'appréciation non niée, ou nomme une entrée `appréciation_…`.
 * « aucune entrée d'appréciation », « sans entrée d'appréciation », « pas d'entrée d'appréciation » ou
 * « ni entrée d'appréciation » disent justement qu'il n'y en a pas : ils n'ouvrent pas de traduction.
 */
function hasAppreciationInput(plain: string): boolean {
  if (/\bappr[ée]ciation_[\p{L}\p{N}_]+/u.test(plain)) return true
  return /(?<!\b(?:aucune?|sans|pas|ni|jamais|nulle)\s+(?:d['’]\s*|de\s+|des\s+)?)\bentr[ée]es?\s+d['’]appr[ée]ciation\b/u.test(
    plain,
  )
}

/** Vrai si la fiche classe au moins une disposition calculable ou d'appréciation (ouvre une traduction). */
export function sheetNeedsInterface(sheet: string): boolean {
  const section = (classificationSection(sheet) ?? sheet).toLowerCase()
  const plain = section.replace(/[*`]+/g, '')
  if (hasCalculableClassification(section) || hasAppreciationInput(plain)) {
    return true
  }
  if (
    /hors[_\s-]p[ée]rim[èe]tre/.test(section) ||
    ETIQUETTE_EFFET.test(section) ||
    /[àa]\s+pr[ée]ciser/.test(section)
  )
    return false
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
    /(?<!\b(?:aucune|sans|pas\s+de|ni)\s+)\bnote\s+legi\b/i.test(classification) &&
    !/^(?:#{2,3}\s+)?note\s+legi\b/im.test(sheet)
  ) {
    errors.push(
      'le classement contient les mots « note LEGI », mais la fiche n’a pas de section « Note LEGI » qui la reproduit. Sans note, retire ces mots.',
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

/** Tournures qui posent souvent une condition, un délai, un seuil ou une mention à respecter. */
const RULE_WORDING =
  /(?<![\p{L}\p{N}_])(?:(?:lorsqu|en cas d)[’']|(?:lorsque|en cas de|sous réserve|à défaut|à condition|sauf|sans délai|préalablement|au plus tard|dans (?:un|le) délai|au moins|supérieure?s?|inférieure?s?|excède(?:nt)?|excéder|atteint|atteignent|doit|doivent|ne peu(?:t|vent)|mentionne(?:nt)?|indique(?:nt)?|précise(?:nt)?|comporte(?:nt)? les mentions)(?![\p{L}\p{N}_]))/iu

/** Phrases du texte cité, sans couper les numéros d'articles (« L. 341-8 », « art. 2 »). */
function sentences(text: string): string[] {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.;:])\s+(?=[A-ZÉÈÀÊÎÔ0-9«IVX])/)
    .reduce<string[]>((all, part) => {
      const last = all.at(-1)
      if (last !== undefined && /\b(?:[LRDA]\*?|art|al)\.$/i.test(last))
        all[all.length - 1] = `${last} ${part}`
      else all.push(part)
      return all
    }, [])
    .map((sentence) => sentence.trim())
    .filter(Boolean)
}

/**
 * Points à relire dans une fiche, tirés des défauts que la revue relève le plus souvent
 * (docs/notes/retours-agents.md). Ce sont des indices, jamais des refus : un mot ne décide pas du sens d'un texte.
 */
export function sheetHints(sheet: string): string[] {
  const hints: string[] = []
  const block = interfaceBlock(sheet)
  const text = sheet
    .split('\n')
    .filter((line) => line.startsWith('>'))
    .map((line) => line.replace(/^>\s?/, ''))
    .join('\n')
  if (!block) {
    const rules = sentences(text).filter((sentence) => RULE_WORDING.test(sentence))
    for (const sentence of rules.slice(0, 4)) {
      const shown = sentence.length > 160 ? `${sentence.slice(0, 157)}…` : sentence
      hints.push(
        `sans interface, dis pourquoi cette phrase ne calcule rien, ou donne-lui une entrée : « ${shown} »`,
      )
    }
    if (rules.length > 4) hints.push(`même question pour ${rules.length - 4} autre(s) phrase(s).`)
    return hints
  }

  // Variantes partagées : Catala refuse le nom seul dès que deux énumérations du même fichier le portent.
  const owners = new Map<string, Set<string>>()
  let current: string | null = null
  for (const line of block.split('\n')) {
    const head = /^déclaration\s+énumération\s+([^\s:]+)/.exec(line)
    if (head?.[1]) current = head[1]
    else if (/^\S/.test(line)) current = null
    const variant = /^\s*--\s+([^\s#]+)/.exec(line)?.[1]
    if (current && variant) owners.set(variant, (owners.get(variant) ?? new Set()).add(current))
  }
  for (const [variant, enums] of owners)
    if (enums.size > 1)
      hints.push(
        `la variante « ${variant} » est dans ${[...enums].join(' et ')} : donne un nom propre à chacune.`,
      )

  const optionalDates = [
    ...block.matchAll(/^\s+(?:entrée|donnée)\s+(\S+)\s+contenu\s+optionnel\s+de\s+date/gm),
  ]
    .map((match) => match[1])
    .filter((name) => name !== undefined)
  if (optionalDates.length)
    hints.push(
      `que vaut \`Absent\` pour ${optionalDates.join(', ')} : le fait n'a pas eu lieu, ou sa date est inconnue ? Si les deux sont possibles, il faut trois variantes.`,
    )

  if (/^###\s+Candidat\s+AMBIGUITE/im.test(sheet)) {
    if (!/qualif/i.test(block))
      hints.push(
        'une ambiguïté est exposée, mais aucune sortie ne dit « à qualifier » quand les lectures divergent.',
      )
    if (!/^\s+entrée\s+\S*(?:appréciation|lecture)/im.test(block))
      hints.push('une ambiguïté est exposée, mais aucune entrée ne permet de choisir la lecture.')
  }
  if (/\bplus\s+d(?:e|u|es|['’])/i.test(text) && /\battei(?:gn|nt)/i.test(text))
    hints.push(
      'le texte dit « plus de » et « atteindre » : le premier exclut l’égalité au seuil, le second l’inclut.',
    )

  const prose = sheet.replace(/```catala[\s\S]*?```/g, ' ')
  const allInputs = [...block.matchAll(/^\s+entrée\s+([\p{Ll}_][\p{L}\p{N}_']*)\s+contenu\b/gmu)]
    .map((m) => m[1])
    .filter((name): name is string => Boolean(name && name !== 'date_d_application'))
  const unusedInputs = allInputs.filter((name) => !prose.includes(name))
  if (unusedInputs.length > 0 && unusedInputs.length < allInputs.length) {
    hints.push(
      `entrée(s) déclarée(s) dans le bloc Catala mais jamais citées dans la prose (${unusedInputs.join(', ')}) : vérifie qu'elles sont bien utilisées par une règle ou retire-les.`,
    )
  }

  const headerLine = sheet.split('\n')[0] ?? ''
  if (/(?:CSS|Code de la sécurité sociale)/i.test(headerLine) && /\bCasf\p{Lu}/u.test(block)) {
    hints.push('préfixe « Casf… » détecté dans un article du Code de la sécurité sociale : utilise « Css… ».')
  }
  const artRef = /\bArticle\s+([LRD])\*?\s*(\d+[\w-]*)/i.exec(headerLine)
  if (artRef?.[1] && artRef[2]) {
    const expectedLetter = artRef[1].toUpperCase()
    const numNorm = artRef[2].replace(/-/g, '_')
    const wrongLetterRe = new RegExp(
      `(?<![A-Z])([LRD])${numNorm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![0-9_])`,
      'g',
    )
    for (const m of block.matchAll(wrongLetterRe)) {
      if (m[1] && m[1] !== expectedLetter) {
        hints.push(
          `le préfixe « ${m[0]} » ne correspond pas à la lettre de l'article « ${expectedLetter}${artRef[2]} ».`,
        )
        break
      }
    }
  }

  if (
    /\bpeut\s+se\s+borner\s+[àa]\s/i.test(text) &&
    !/\b(?:facult[ée]|soit\b|au\s+choix|option)\b/i.test(prose)
  ) {
    hints.push(
      'le texte dit « peut se borner à » (faculté) : vérifie que la forme complète reste aussi acceptée, pas seulement la forme simplifiée.',
    )
  }

  return hints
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
  const text = sheet.replace(/\r\n/g, '\n')
  const section = text.split(/^##\s+Interface[^\n]*\n/im)[1]?.split(/^##\s+/m)[0] ?? ''
  return /```catala[ \t]*\n([\s\S]*?)```/.exec(section)?.[1] ?? null
}
