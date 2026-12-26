/** Diagnostic à la demande, hors registre : aucun type public du §4.4 ne décrit cette absence. */
import { normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { versionRef } from '../certificate.ts'
import { extractCitations, normalizeNum } from '../citations.ts'
import { ordinalReferencesIn } from '../ordinal-refs.ts'
import { lineagesWithNum } from '../resolve.ts'
import { paragraphsWithQuoteState } from '../text.ts'
import type { SweepContext, Version } from '../types.ts'
import { targetTextId } from './ref-morte-texte.ts'
import { readOrdinalSegments } from './renvoi-temporel.ts'
import { checkBalance } from './syntaxe.ts'

const remplacement = /les mots *:? *"([^"]+)" sont remplacés par les mots *:? *"([^"]+)"/giu
const historique =
  /rédaction|résultant de|tel(?:le)?s? qu[' ]|en vigueur (?:au|à|avant)|antérieurement|modifié par|adapté par/iu
const intact = (v: Version) => v.contentText.length > 0 && sha256Hex(v.contentText) === v.textSha256
const ref = (v: Version) => ({ ...versionRef(v), text_id: v.textId, text_sha256: v.textSha256 })

// Une ressemblance ne sert qu'à s'abstenir. Neutraliser déterminants, ponctuation et
// flexions courantes, y compris les pluriels en -aux, sans modifier la citation.
function cle(s: string) {
  return (
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .match(/[\p{L}\d]+/gu) ?? []
  )
    .filter((w) => !/^(?:le|la|les|l|un|une|des|du|de|d|a|au|aux|ce|cet|cette|ces)$/u.test(w))
    .map((w) => w.replace(/(?:aux|ails?|als?)$/u, 'a').replace(/([a-z]{2})[sx]$/u, '$1'))
    .join('')
}
export function presence(texte: string, mots: string) {
  if (texte.toLowerCase().includes(mots.toLowerCase())) return 'présent'
  if (cle(texte).includes(cle(mots))) return 'variante'
  return 'absent'
}

export function lireSubstitutions(ctx: SweepContext) {
  const stats = {
    articles: 0,
    lisibles: 0,
    citation_unique: 0,
    cibles_chargees: 0,
    absences_brutes_article: 0,
    absences_brutes_alinea_seul: 0,
  }
  const substitutions = []
  const dates = new Map(ctx.codes.map((c) => [c.textId, c.asOf]))
  for (const source of ctx.inForce) {
    if (
      !/remplacés par les mots/iu.test(source.contentText) ||
      !/mots.*remplacés par les mots/iu.test(source.contentText)
    )
      continue
    stats.articles++
    const asOf = dates.get(source.textId)
    if (!asOf || !intact(source)) continue
    const doute = historique.test(source.contentText) || checkBalance(source.paragraphs).imbalances.length > 0
    for (const { text, isQuoted } of paragraphsWithQuoteState(source.paragraphs)) {
      const phrase = normalizeLegalText(text)
      if (!source.contentText.includes(phrase)) continue
      for (const m of phrase.matchAll(remplacement)) {
        const avant = m[1]?.trim(),
          apres = m[2]?.trim()
        if (!avant || !apres) continue
        stats.lisibles++
        const prefixe = phrase.slice(0, m.index)
        const citations = extractCitations(prefixe)
        const citation = citations[0]
        if (!citation || citations.length !== 1 || citation.listSize !== 1 || citation.rangeRole) continue
        stats.citation_unique++
        const textId = targetTextId(ctx, source, citation)
        if (!textId || dates.get(textId) !== asOf) continue
        const versions = lineagesWithNum(ctx, textId, citation.num)
          .flatMap((l) => l.inForce)
          .filter((v) => v.num && normalizeNum(v.num) === citation.num)
        const cible = versions[0]
        if (versions.length !== 1 || !cible || !intact(cible) || source.id === cible.id) continue
        stats.cibles_chargees++
        // Mesure exploratoire avant les exclusions. Un segment brut n'est pas encore un alinéa utilisable.
        const position = prefixe.slice(citation.end)
        const numero = /^, alinéa ([1-9]\d{0,2}), $/iu.exec(position)
        const rang = numero ? Number(numero[1]) : ordinalReferencesIn(prefixe).references[0]?.ranks[0]
        if (!cible.contentText.toLowerCase().includes(avant.toLowerCase())) stats.absences_brutes_article++
        else if (
          rang &&
          cible.paragraphs[rang - 1] &&
          !normalizeLegalText(cible.paragraphs[rang - 1]!)
            .toLowerCase()
            .includes(avant.toLowerCase())
        )
          stats.absences_brutes_alinea_seul++
        if (doute || isQuoted(0) || isQuoted(text.length)) continue
        // Une seule instruction locale, sans préambule susceptible de changer la norme désignée.
        const debut = prefixe.slice(0, citation.matchStart).replace(/^(?:\d+° |[a-z]\) )+/iu, '')
        if (numero && /alinéa/iu.test(debut)) continue
        if (
          !/^(?:[àa] l'|dans l'|pour l'application de l'|(?:au|dans le|pour l'application du) [\p{L}\d]+ alinéa de l')$/iu.test(
            debut,
          ) ||
          (!numero && !/^(?: du présent code)?(?: à Mayotte)?, $/iu.test(position)) ||
          !/^ *[.;]?$/u.test(phrase.slice(m.index + m[0].length))
        )
          continue

        if (/alinéa/iu.test(debut) && !rang) continue
        if (
          ctx.citations
            .get(source.id)
            ?.some(
              (l) =>
                l.targetNum &&
                normalizeNum(l.targetNum) === citation.num &&
                (!l.targetId || ctx.lineageOf.get(l.targetId)?.id !== ctx.lineageOf.get(cible.id)?.id),
            )
        )
          continue
        substitutions.push({ source, cible, asOf, phrase, avant, apres, rang })
      }
    }
  }
  substitutions.sort((a, b) => a.source.id.localeCompare(b.source.id))
  return { stats, substitutions }
}

export function relever(plan: ReturnType<typeof lireSubstitutions>, html: Map<string, string>) {
  const candidats = []
  const stats = {
    ...plan.stats,
    retenues: plan.substitutions.length,
    article: 0,
    alinea: 0,
    variantes: 0,
    rangs_illisibles: 0,
  }
  for (const { source, cible, asOf, phrase, avant, apres, rang } of plan.substitutions) {
    const article = presence(cible.contentText, avant)
    if (article === 'variante') {
      stats.variantes++
      continue
    }
    let segment: NonNullable<ReturnType<typeof readOrdinalSegments>>[number] | undefined
    if (article === 'présent') {
      if (!rang) continue
      const contentHtml = html.get(cible.id)
      segment = contentHtml
        ? readOrdinalSegments(cible, {
            contentText: cible.contentText,
            contentHtml,
            notaHtml: null,
            provenance: [],
          })?.[rang - 1]
        : undefined
      if (!segment) {
        stats.rangs_illisibles++
        continue
      }
      const local = presence(segment.text, avant)
      if (local === 'variante') stats.variantes++
      if (local !== 'absent') continue
      stats.alinea++
    } else stats.article++
    candidats.push({
      status: 'candidate',
      subtype: 'substitution_lexicale_non_resolue',
      method: 'substitution-mots@1.0.0',
      asOf,
      source: ref(source),
      target: ref(cible),
      citation: phrase,
      avant,
      apres,
      rang: rang ?? null,
      absence: segment ? 'alinéa cité seulement' : 'article entier',
      segment: segment ?? null,
      ...(segment ? { html_sha256: sha256Hex(html.get(cible.id)!) } : {}),
      limite:
        'La version applicable sur le territoire n’est pas établie par ces données. La comparaison porte sur la version nationale en vigueur à la date de projection.',
    })
  }
  return { stats, candidats }
}
