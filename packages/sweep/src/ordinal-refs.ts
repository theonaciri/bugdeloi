/** Lecture prudente des renvois ordinaux absolus à un article (pas des plages ni des sous-portées).
 * Les autres détecteurs conservent leur grammaire propre ; le relevé temporel peut donc évoluer sans
 * modifier les empreintes existantes.
 */
import { designationAfter, extractCitations, type TextCitation } from './citations.ts'

const MOTS = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
  'onzième',
  'douzième',
  'treizième',
  'quatorzième',
  'quinzième',
]
const ORDINAL = '(?:' + MOTS.join('|') + '|second|\\d{1,3}(?:er|e|ème))'
const SEP = '(?:,\\s*(?:et\\s+|ou\\s+)?|\\s+(?:et|ou)\\s+)'
const LIST = ORDINAL + '(?:' + SEP + ORDINAL + '){0,31}'
const GROUP = new RegExp('^(' + LIST + ') alinéas?$', 'iu')
const PREFIX = new RegExp(' (?:au|aux|du|des|le|les) (' + LIST + ") alinéas? de l'$", 'iu')
const PARENTHESIS = /^ \(([^()]{1,256})\)/u
const CONTINUATION = /^(?:, *(?:et |ou )?| (?:et|ou) )/u

function ranks(raw: string) {
  const match = GROUP.exec(raw.trim())
  if (!match?.[1]) return null
  const ns = match[1]
    .toLowerCase()
    .split(new RegExp(SEP, 'u'))
    .map((part) => {
      if (part === 'second') return 2
      if (/^\d/u.test(part)) return Number.parseInt(part, 10)
      return MOTS.indexOf(part) + 1
    })
  return ns.every((n) => n >= 1) && new Set(ns).size === ns.length ? ns : null
}

export interface OrdinalReference {
  citation: TextCitation
  ranks: number[]
  start: number
  end: number
}

interface ParenthesizedCitation {
  citation: TextCitation
  ranks: number[] | null
  end: number
}

/** Un item qui suit directement un autre numéro d'article avec incise : « , R. 742-7 (1er...) ».
 * La grammaire d'article commune lit le numéro ; le préfixe artificiel n'est jamais conservé dans la preuve.
 */
function continuation(text: string, at: number): ParenthesizedCitation | null {
  const separator = CONTINUATION.exec(text.slice(at))
  if (!separator) return null
  const start = at + separator[0].length
  const lead = 'article '
  const parsed = extractCitations(lead + text.slice(start, start + 350)).find((c) => c.matchStart === 0)
  if (!parsed || parsed.listSize !== 1) return null
  const end = start + parsed.end - lead.length
  const parenthesis = PARENTHESIS.exec(text.slice(end))
  if (!parenthesis) return null
  return {
    citation: { ...parsed, start: start + parsed.start - lead.length, matchStart: start, end },
    ranks: ranks(parenthesis[1] ?? ''),
    end: end + parenthesis[0].length,
  }
}

/** Positions UTF-16 dans l'alinéa. Seuls des rangs explicites absolus sont lus :
 * « au septième alinéa de l'article R. 1-1 », « aux 2e et 7e alinéas de l'article … »,
 * « articles R. 1-1 (2e, 7e alinéa), R. 1-2 (1er et 2e alinéa) ».
 * Une incise plus complexe ne reçoit aucune résolution ; on garde la suite de l'énumération
 * pour lire sa désignation de code, et on la marque incomplète.
 */
export function ordinalReferencesIn(text: string, isQuoted: (offset: number) => boolean = () => false) {
  const references: OrdinalReference[] = []
  let incomplete = false
  let consumedUntil = 0
  for (const citation of extractCitations(text)) {
    if (citation.matchStart < consumedUntil || isQuoted(citation.matchStart)) continue
    const parenthesis = PARENTHESIS.exec(text.slice(citation.end))
    const prefixText = ' ' + text.slice(Math.max(0, citation.matchStart - 512), citation.matchStart)
    const prefix = PREFIX.exec(prefixText)
    // Une plage ou une liste d'articles suivie d'une seule subdivision ne dit pas à quel article elle appartient.
    if (citation.listSize !== 1 || citation.rangeRole) {
      if (prefix || (parenthesis && /\balinéas?\b/iu.test(parenthesis[1] ?? ''))) incomplete = true
      continue
    }
    if (prefix && !parenthesis) {
      const start = Math.max(0, citation.matchStart - 512) + prefix.index
      // Ne jamais isoler le dernier rang d’une plage (« du 2e au 7e »,
      // « entre le deuxième et le septième », « entre les 2e et 7e »).
      const preceding = prefixText.slice(0, prefix.index).trim()
      if (
        /\bentre$/iu.test(preceding) ||
        new RegExp(ORDINAL + '(?: alinéas?)?(?: (?:et|ou|à))?$', 'iu').test(preceding)
      ) {
        incomplete = true
        continue
      }
      const ns = ranks((prefix[1] ?? '') + ' alinéa')
      if (ns && !isQuoted(start) && !isQuoted(citation.end - 1))
        references.push({ citation, ranks: ns, start, end: citation.end })
      else incomplete = true
      continue
    }
    if (!parenthesis || !/\balinéas?\b/iu.test(parenthesis[1] ?? '')) {
      // Rang relatif, sous-portée ou grammaire non reconnue : la source n'est pas entièrement lue.
      if (/\balinéas?\b[^.;]{0,80} de l'$/iu.test(prefixText)) incomplete = true
      continue
    }
    if (prefix) {
      incomplete = true
      continue
    }
    const items: ParenthesizedCitation[] = [
      {
        citation,
        ranks: ranks(parenthesis[1] ?? ''),
        end: citation.end + parenthesis[0].length,
      },
    ]
    let end = items[0]?.end ?? citation.end
    for (let i = 1; i < 32; i++) {
      const next = continuation(text, end)
      if (!next) break
      items.push(next)
      end = next.end
    }
    consumedUntil = end
    // Un autre item suivi d'une incise non lue ou d'une désignation de norme peut modifier le code
    // de toute la série. Ne pas lui substituer par défaut le code de l'article citant.
    const tail = text.slice(end)
    if (/^(?:, *(?:et |ou )?| (?:et|ou) )(?:(?:articles? )?[LRDA]\.? ?\d|\d+(?:er)?\b)/u.test(tail)) {
      incomplete = true
      continue
    }
    const designation = designationAfter(text, end)
    for (const item of items) {
      const start = item.citation.matchStart
      if (!item.ranks || isQuoted(start) || isQuoted(item.end - 1)) {
        incomplete = true
        continue
      }
      references.push({
        citation: { ...item.citation, designation },
        ranks: item.ranks,
        start,
        end: item.end,
      })
    }
  }
  return { references, incomplete }
}
