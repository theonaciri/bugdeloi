import type facts from './fact-check.json'

type Fiche = (typeof facts.items)[number]

/** Une analyse à compléter demeure visible comme témoignage, jamais comme conclusion. */
export function publierFiche(item: Fiche) {
  if (item.relecture?.statut === 'lecture_limitee') return item
  return {
    id: item.id,
    title: item.title,
    claim: item.claim,
    origin: item.origin,
    relecture: item.relecture,
    verdict: 'a_completer',
    summary: 'Conclusion non publiée : la relecture des pièces est incomplète.',
    reasoning: [],
    missing: [],
    sources: item.sources.filter((source) => source.kind === 'claim'),
  }
}
