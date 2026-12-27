/** Étiquette LEGI seule, sans résolution de la cible. Une réattribution du numéro reste possible. */
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { hintsAround, legalUnit, versionRef } from '../certificate.ts'
import { citationsOf, normalizeNum } from '../citations.ts'
import { excerptAround, paragraphsWithQuoteState } from '../text.ts'
import type { Candidate, Detector, LinkRow, ScanOptions, SweepContext, Version } from '../types.ts'
import { isConcordanceTable } from './ref-morte-texte.ts'

const name = 'ref-morte-hors-corpus'
const version = '1.1.0'
const abroge = /^(Code .+?) - art\. (.+) \((AbD?)\)$/iu
const cle = (l: LinkRow) => l.targetCid + '|' + normalizeNum(l.targetNum ?? '')

// Examiner toutes les citations de la projection, même au rejeu d'un seul article.
// Une autre étiquette d'état sur le même numéro suffit à suspendre le signal.
export function contradictions(ctx: SweepContext) {
  const cles = new Set<string>()
  for (const liens of ctx.citations.values())
    for (const l of liens) {
      if (
        l.targetNature === 'CODE' &&
        l.targetNum &&
        l.label &&
        /\([A-Za-z]+\)$/.test(l.label) &&
        !abroge.test(l.label)
      )
        cles.add(cle(l))
    }
  return cles
}

// La même règle peut être étalonnée en masquant les cibles des codes ingérés.
export function mention(source: Version, l: LinkRow, doutes: Set<string>) {
  if (
    l.sens !== 'source' ||
    l.typeLien !== 'CITATION' ||
    l.targetNature !== 'CODE' ||
    !l.targetNum ||
    !l.targetCid ||
    l.targetCid === source.textId ||
    !/^LEGITEXT\d{12}$/.test(l.targetCid) ||
    !/^LEGIARTI\d{12}$/.test(l.targetId ?? '') ||
    !l.label
  )
    return null
  const m = abroge.exec(l.label)
  if (!m?.[1] || !m[2] || !['Ab', 'AbD'].includes(m[3] ?? '') || doutes.has(cle(l))) return null
  const titre = m[1].replace(/\.$/, '')
  const num = normalizeNum(l.targetNum)
  if (titre.endsWith('..') || normalizeNum(m[2]) !== num || isConcordanceTable(source.paragraphs)) return null
  const attendu = titre.toLowerCase()
  const [citation] = paragraphsWithQuoteState([source.contentText])
  for (const c of citationsOf(source)) {
    if (c.num !== num || c.rangeRole || c.designation.kind === 'none' || c.designation.kind === 'self')
      continue
    const via = c.designation.via.toLowerCase().replace(/^du /, '')
    // Un préfixe commun ne suffit pas pour identifier deux codes.
    if (
      !via.startsWith(attendu) ||
      /^,?\s+applicables?\b/u.test(via.slice(attendu.length)) ||
      !/^(?:$|[.,;:)]| (?:sont|est|se|s['’]appliquent|ci-après|et dans|et les|et du|ou dans)\b)/u.test(
        via.slice(attendu.length),
      )
    )
      continue
    // La désignation extraite peut être tronquée avant la relative territoriale.
    const suite =
      source.contentText.slice(c.end).split(/[;!?]|\.(?=\s+(?![LRDA]\*?\.?\*?\s*\d)\p{Lu})/u, 1)[0] ?? ''
    if (
      /\bapplicables?\s+(?:à|en|dans|au|aux)\s+[\s\S]*?(?:Mayotte|collectivité|Nouvelle-Calédonie|Polynésie|Wallis|Saint-Pierre-et-Miquelon|territoire|outre-mer)/iu.test(
        suite,
      )
    )
      continue
    if (citation?.isQuoted(c.start)) continue
    if (
      hintsAround(source.contentText, c.start, c.end).length ||
      /transitoire|rédaction antérieure|jusqu’au prochain|jusqu'au prochain/iu.test(source.contentText)
    )
      continue
    return { titre, num, c, etat: m[3] }
  }
  return null
}

export function scan(ctx: SweepContext, options: ScanOptions = {}) {
  const candidates: Candidate[] = []
  const incomplete: string[] = []
  const doutes = contradictions(ctx)
  const codes = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  let articles = 0
  for (const source of ctx.inForce) {
    if ((options.only && !options.only.has(source.id)) || (options.codes && !options.codes.has(source.code)))
      continue
    const date = codes.get(source.textId)
    if (!date) continue
    articles++
    if (
      sha256Hex(source.contentText) !== source.textSha256 ||
      normalizeLegalText(source.paragraphs.join(' ')) !== source.contentText
    ) {
      incomplete.push(source.id)
      continue
    }
    const groupes = new Map<string, Map<string, LinkRow>>()
    for (const l of ctx.citations.get(source.id) ?? []) {
      if (!l.targetCid || codes.has(l.targetCid) || !l.targetId || ctx.lineageOf.has(l.targetId)) continue
      if (
        l.sens !== 'source' ||
        l.typeLien !== 'CITATION' ||
        l.targetNature !== 'CODE' ||
        !abroge.test(l.label ?? '')
      )
        continue
      if (!mention(source, l, doutes)) continue
      const groupe = groupes.get(cle(l)) ?? new Map<string, LinkRow>()
      groupe.set(JSON.stringify([l.targetId, l.label, l.targetNum]), l)
      groupes.set(cle(l), groupe)
    }
    for (const groupe of groupes.values()) {
      const liens = [...groupe.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([, l]) => l)
      const l = liens[0]
      if (!l?.targetCid) continue
      const lu = mention(source, l, doutes)
      if (!lu) continue
      const { titre, num, c, etat } = lu
      const e = excerptAround(source.contentText, c.start, c.end)
      candidates.push({
        type: 'REF_MORTE',
        subtype: 'etiquette_abrogation_hors_corpus',
        signal: 'faible',
        fingerprintParts: ['hors_corpus', source.id, l.targetCid, num],
        sourceId: source.id,
        legalUnits: [legalUnit(source)],
        claim: `Au ${date}, l’article ${source.num} du ${source.code} cite l’article ${l.targetNum} du ${titre}. Le lien LEGI porte la mention « (${etat}) ». Le numéro peut avoir été réattribué.`,
        proof: {
          method: `${name}@${version}`,
          projection_date: date,
          source: { ...versionRef(source), text_sha256: source.textSha256 },
          reading:
            "L'article visé n'est pas dans les codes ingérés ; son état vient de la seule étiquette du lien LEGI.",
          links: liens.map((l) => ({
            type_lien: l.typeLien,
            sens: l.sens,
            target_id: l.targetId,
            target_cid: l.targetCid,
            target_num: l.targetNum,
            target_nature: l.targetNature,
            label: l.label,
          })),
          text_mentions: {
            first: {
              start: e.start,
              end: e.end,
              cited: e.cited,
              excerpt: e.text,
              excerpt_offset: e.offset,
              designation: c.designation,
            },
          },
        },
      })
    }
  }
  return { candidates, incomplete, stats: { articles_controles: articles, candidats: candidates.length } }
}
export const detector: Detector = {
  name,
  version,
  family: name,
  types: ['REF_MORTE'],
  describe: 'Renvois explicites hors corpus avec étiquette LEGI (Ab) ou (AbD).',
  scan,
}
