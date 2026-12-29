import { expect, test } from 'bun:test'
import { FINDING_STATUS_LABEL, FINDING_STATUSES } from '@bugdeloi/core/findings'
import { categories, observation } from './observation.ts'

test('le lien prépare une discussion publique sur la bonne fiche, quel que soit son statut', () => {
  for (const status of FINDING_STATUSES)
    for (const c of categories) {
      const draft = observation('F-2099-7022', status, c.title)
      if (!draft) throw Error('Brouillon absent')
      const url = new URL(draft.href)
      expect(url.origin + url.pathname).toBe('https://github.com/theonaciri/bugdeloi/issues/new')
      expect(url.searchParams.get('title')).toBe(`[F-2099-7022] ${c.title}`)
      expect(url.searchParams.get('body')).toBe(draft.body)
      expect(draft.body).toContain('https://bugdeloi.theonaciri.fr/anomalies/F-2099-7022')
      expect(draft.body).toContain(FINDING_STATUS_LABEL[status])
      expect(draft.body).toContain(c.question)
      for (const field of ['Source et date', 'Résultat attendu', 'Résultat observé', 'Limites'])
        expect(draft.body).toContain(field)
    }
})

test('aucune saisie libre ne peut entrer dans le lien', () => {
  expect(observation('F-2099-7022&labels=bug', 'candidate', 'Contre-exemple')).toBeNull()
  expect(observation('F-2099-7022', 'inconnu', 'Contre-exemple')).toBeNull()
  expect(observation('F-2099-7022', 'candidate', 'texte libre')).toBeNull()
})
