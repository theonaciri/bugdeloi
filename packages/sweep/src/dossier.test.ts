import { expect, test } from 'bun:test'
import { findingEvidence } from '@bugdeloi/core/finding-certificate'
import { detector as decretAttendu } from './detectors/decret-attendu.ts'
import { detector as renvoiSubdivision } from './detectors/renvoi-subdivision.ts'
import { dossierEntry } from './dossier.ts'
import { ctxOf } from './fixtures.ts'
import type { Candidate } from './types.ts'

const source = { id: 'LEGIARTI000000000001', num: 'L100-1', etat: 'VIGUEUR', debut: '2020-01-01' }

function dossier(candidate: Candidate) {
  return dossierEntry({
    id: 'F-2099-0001',
    status: 'candidate',
    type: candidate.type,
    claim: candidate.claim,
    legalUnits: candidate.legalUnits,
    certificate: { proof: candidate.proof },
  })
}

test('le dossier de délégation surligne chaque occurrence et conserve son contexte', () => {
  const {
    candidates: [candidate],
  } = decretAttendu.scan(
    ctxOf([
      {
        ...source,
        html: '<p>Pour ces aides, un décret fixe les conditions.</p><p>Un arrêté définit les pièces.</p>',
      },
    ]),
  )
  if (!candidate) throw new Error('Délégation attendue')
  const entry = dossier(candidate)
  expect(entry).toContain('> Pour ces aides, **un décret fixe** les conditions\\.')
  expect(entry).toContain('> **Un arrêté définit** les pièces\\.')
  const { delegation } = candidate.proof
  expect(findingEvidence({ proof: { delegation } }).excerpts).toEqual([
    { before: 'Pour ces aides, ', marked: 'un décret fixe', after: ' les conditions.' },
  ])
})

test('le dossier de subdivision surligne le renvoi consigné à plat dans le certificat', () => {
  const {
    candidates: [candidate],
  } = renvoiSubdivision.scan(
    ctxOf([
      { ...source, html: "<p>Voir le IV de l'article L. 100-2 pour les modalités.</p>" },
      { ...source, id: 'LEGIARTI000000000002', num: 'L100-2', html: '<p>I. Règle.</p><p>II. Règle.</p>' },
    ]),
  )
  if (!candidate) throw new Error('Renvoi attendu')
  expect(dossier(candidate)).toContain("> Voir **le IV de l'article L\\. 100-2** pour les modalités\\.")
})

test('le dossier distingue la version cible projetée de la dernière version de sa lignée', () => {
  const entry = dossierEntry({
    id: 'F-2099-0001',
    status: 'candidate',
    type: 'NUMEROTATION',
    claim: 'Subdivision non retrouvée.',
    legalUnits: [],
    certificate: {
      proof: {
        target: {
          id: 'LEGIARTI000000000002',
          etat: 'MODIFIE',
          date_debut: '2020-01-01',
          date_fin: '2027-01-01',
        },
        target_lineage: {
          derniere_version: {
            id: 'LEGIARTI000000000003',
            etat: 'VIGUEUR',
            date_debut: '2027-01-01',
            date_fin: '2999-01-01',
          },
        },
      },
    },
  })
  expect(entry).toMatch(
    /Version cible projetée.*LEGIARTI000000000002.*état MODIFIE · début 2020-01-01 · fin 2027-01-01/u,
  )
  expect(entry).toMatch(
    /Dernière version connue de la cible.*LEGIARTI000000000003.*état VIGUEUR · début 2027-01-01 · fin 2999-01-01/u,
  )
})
