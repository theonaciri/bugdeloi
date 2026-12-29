import { expect, test } from 'bun:test'
import { independentControls } from './finding-control.ts'
import { reviewText } from './finding-review.ts'

const complete = {
  source: 'réexamen fictif',
  checker: 'essai',
  agent: 'famille fictive',
  verdict: 'infirmé',
  reason: 'Raison fictive',
  checked_at: '2099-01-02T10:00:00.000Z',
  reference_date: '2099-01-01',
  commit: 'a'.repeat(40),
  dossier: 'docs/dossiers/F-2099-7022.md',
  replay: 'bun rejeu-fictif.ts',
  portee: 'Portée fictive',
  effet: 'Effet fictif',
  objections: [{ hypothese: 'Un texte transitoire', verification: 'Recherche', resultat: 'Rien trouvé' }],
  limites: ['Limite fictive'],
}
const certificate = (value: unknown) => JSON.stringify({ independent_reproduction: value })

test('un réexamen complet est lu, avec son dossier au commit indiqué', () => {
  const [control] = independentControls(certificate(complete))
  expect(control).toMatchObject({ effet: 'Effet fictif', portee: 'Portée fictive', replay: complete.replay })
  expect(control?.objections).toHaveLength(1)
  expect(control?.limites).toEqual(['Limite fictive'])
  expect(control?.dossierUrl).toBe(
    `https://github.com/theonaciri/bugdeloi/blob/${complete.commit}/${complete.dossier}`,
  )
})

test('un contrôle ancien reste lisible, et une valeur mal formée n’est pas affichée', () => {
  const [old] = independentControls(certificate({ source: 'ancien', verdict: 'confirmé' }))
  expect(old).toMatchObject({ dossier: null, effet: null, objections: [], limites: [] })
  const [bad] = independentControls(
    certificate({ ...complete, dossier: '../secret', objections: [{ hypothese: 'seule' }], limites: 'x' }),
  )
  expect(bad).toMatchObject({ dossierUrl: null, objections: [], limites: [] })
  expect(independentControls(certificate({ source: 'sans verdict' }))).toEqual([])
})

test('la consigne cite les objections déjà essayées', () => {
  const item = {
    id: 'F-2099-7022',
    type: 'REF_MORTE',
    status: 'candidate',
    statusLabel: 'Détectée',
    claim: 'Cas de test',
    source: null,
    target: null,
    projectedTarget: null,
    articles: [],
  }
  const { prompt } = reviewText({ ...item, certificate: certificate(complete) })
  expect(prompt).toContain('déjà essayées')
  expect(prompt).toContain('Un texte transitoire → Rien trouvé')
  expect(reviewText(item).prompt).not.toContain('déjà essayées')
})

test('seul un chemin canonique donne un lien', () => {
  const link = (dossier: string) => independentControls(certificate({ ...complete, dossier }))[0]?.dossierUrl
  expect(link('replications/anomalies/F-2099-7022/dossier.yaml')).toContain('/blob/')
  for (const dossier of ['.', 'docs/./a.md', 'docs//a.md', 'docs/', '/docs/a.md', 'docs/../a.md'])
    expect(link(dossier)).toBeNull()
})
