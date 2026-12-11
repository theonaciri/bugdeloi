import { describe, expect, test } from 'bun:test'
import { ctxOf } from '../fixtures.ts'
import { detector, extensionsBetween, type HistoryContent, scan } from './prorogation-tardive.ts'

const text = (date: string) =>
  `La réduction d'impôt s'applique aux investissements réalisés jusqu'au ${date}.`

function run(nextStart: string, nota: string | null = null, next = text('31 décembre 2027')) {
  const before = {
    id: 'LEGIARTI000000000001',
    num: 'L100-1',
    etat: 'MODIFIE',
    debut: '2020-01-01',
    fin: nextStart,
    html: `<p>${text('31 décembre 2024')}</p>`,
  }
  const after = {
    id: 'LEGIARTI000000000002',
    num: 'L100-1',
    etat: 'VIGUEUR',
    debut: nextStart,
    html: `<p>${next}</p>`,
    versionIds: ['LEGIARTI000000000001', 'LEGIARTI000000000002'],
  }
  const ctx = ctxOf([before, after])
  // Le contexte commun ne garde pas le texte des anciennes versions : l'étape préalable le fournit.
  const contents = new Map<string, HistoryContent>([
    [before.id, { contentText: text('31 décembre 2024'), nota: null }],
    [after.id, { contentText: next, nota }],
  ])
  return scan(ctx, {}, contents)
}

describe('prorogation-tardive', () => {
  test('signale une échéance repoussée après son terme', () => {
    const { candidates } = run('2025-02-16')
    expect(candidates).toHaveLength(1)
    expect(candidates[0]).toMatchObject({
      type: 'CADUC',
      subtype: 'prorogation_tardive',
      signal: 'moyen',
      sourceId: 'LEGIARTI000000000002',
      fingerprintParts: [
        'prorogation-tardive',
        'LEGIARTI000000000001',
        'LEGIARTI000000000002',
        '2024-12-31',
        '2027-12-31',
      ],
      proof: {
        gap_days: 47,
        retroactivity_hint: null,
        previous_version: { expiry: '2024-12-31' },
        next_version: { expiry: '2027-12-31' },
      },
    })
  })

  test.each([
    ['2024-06-01', 'prorogations_a_temps'],
    ['2024-12-31', 'prorogations_a_temps'],
    ['2025-01-01', 'prorogations_au_lendemain'],
  ])('ignore une version qui débute le %s', (start, counter) => {
    const { candidates, stats } = run(start)
    expect(candidates).toEqual([])
    expect(stats[counter]).toBe(1)
  })

  test('signale à partir du surlendemain', () => {
    expect(run('2025-01-02').candidates).toHaveLength(1)
  })

  test.each([
    'Ces dispositions ont un effet rétroactif.',
    "Conformément à la loi, ces dispositions s'appliquent à compter du 1er janvier 2025.",
  ])('plafonne l’indice à faible : %s', (nota) => {
    expect(run('2025-02-16', nota).candidates.map((c) => c.signal)).toEqual(['faible'])
  })

  test('un nota à effet non rétroactif laisse l’indice moyen', () => {
    const nota = "Ces dispositions s'appliquent à compter du 1er janvier 2026."
    expect(run('2025-02-16', nota).candidates.map((c) => c.signal)).toEqual(['moyen'])
  })

  test('ne rapproche pas deux échéances aux contextes différents', () => {
    const other = "Les demandes de remboursement sont reçues par l'administration jusqu'au 31 décembre 2027."
    expect(run('2025-02-16', null, other).candidates).toEqual([])
  })

  test('une date raccourcie ou inchangée n’est pas une prorogation', () => {
    expect(extensionsBetween(text('31 décembre 2024'), text('31 décembre 2023'))).toEqual([])
    expect(extensionsBetween(text('31 décembre 2024'), text('31 décembre 2024'))).toEqual([])
  })

  test('reste hors du balayage par défaut et exige son étape préalable', () => {
    expect(detector.onDemand).toBe(true)
    expect(() => scan(ctxOf([]))).toThrow('historique non chargé')
  })
})
