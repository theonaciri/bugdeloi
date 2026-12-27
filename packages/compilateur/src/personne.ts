/** « Le salarié licencié » restreint la personne ; « le comité d'entreprise » la nomme seulement. */
export const ARTICLES = new Set(
  'le la les l un une tout toute tous toutes chaque au aux ce cet cette ces son sa ses leur leurs'.split(' '),
)
export const DE = new Set(['de', 'du', 'des', 'd'])
export const restreint = (t: string) => {
  const mots = t
    .toLowerCase()
    .split(/[^\p{L}-]+/u)
    .filter((m) => m && !ARTICLES.has(m))
  const i = mots.findIndex((m, j) => j > 0 && DE.has(m))
  const plein = (l: string[]) => l.filter((m) => !DE.has(m)).length
  // Un complément d'un seul mot (« d'entreprise ») nomme la personne ; plus long (« de nationalité française »), il la restreint.
  return plein(i < 0 ? mots : mots.slice(0, i)) > 1 || (i >= 0 && plein(mots.slice(i)) > 1)
}
