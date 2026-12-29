import { FINDING_ID_RE, FINDING_STATUS_LABEL, isFindingStatus } from '@bugdeloi/core/findings'

export const categories = [
  {
    id: 'contre-exemple',
    title: 'Contre-exemple',
    question: 'Dans quelle situation précise le constat ne tient-il plus ?',
  },
  {
    id: 'version-renvoi',
    title: 'Version ou renvoi',
    question: 'Quelle version ou quelle disposition change la lecture du texte ?',
  },
  {
    id: 'ecart-calcul',
    title: 'Écart de calcul',
    question: 'Quelles entrées et quelles étapes permettent de reproduire l’écart ?',
  },
  {
    id: 'rejeu',
    title: 'Problème de rejeu',
    question: 'Quelle étape du rejeu échoue et dans quel environnement ?',
  },
] as const

/** Seuls le numéro public, le statut et les libellés prédéfinis partent vers GitHub. */
export function observation(id: string, status: string, category: string) {
  const choice = categories.find((c) => c.title === category)
  if (!choice || !FINDING_ID_RE.test(id) || !isFindingStatus(status)) return null
  const title = `[${id}] ${choice.title}`
  const body = [
    `Fiche : https://bugdeloi.theonaciri.fr/anomalies/${id}`,
    `Étape lors de la préparation : ${FINDING_STATUS_LABEL[status]}`,
    'Observation à examiner. Aucune modification du constat.',
    'Remplacez les questions par vos réponses. Ne publiez aucune donnée personnelle.',
    '### Situation',
    choice.question,
    '### Source et date',
    'Quel article, identifiant LEGIARTI, lien public et date de version avez-vous consultés ?',
    '### Résultat attendu',
    'Quel résultat attendiez-vous et pourquoi ?',
    '### Résultat observé',
    'Que constatez-vous ? Comment le retrouver avec un exemple fictif ?',
    '### Limites',
    'Que reste-t-il à contrôler ?',
  ].join('\n\n')
  const url = new URL('https://github.com/theonaciri/bugdeloi/issues/new')
  url.search = new URLSearchParams({ title, body }).toString()
  return { href: url.href, title, body }
}
