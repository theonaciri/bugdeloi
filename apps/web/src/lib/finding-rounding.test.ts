import { describe, expect, test } from 'bun:test'
import { isRoundingFinding } from './finding-rounding.ts'

describe('isRoundingFinding', () => {
  test('classe ARRONDI comme constat d’arrondi', () => {
    expect(isRoundingFinding({ type: 'ARRONDI', certificate: {} })).toBe(true)
  })

  test('classe divergence_kind === "arrondi" comme constat d’arrondi', () => {
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: { divergence_kind: 'arrondi' },
      }),
    ).toBe(true)
  })

  test('respecte divergence_kind explicite différent de arrondi', () => {
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          divergence_kind: 'structurel',
          cause: 'cotisation_arrondie',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1, openfisca: 1 },
              cotisation_arrondie: { catala: 100, openfisca: 101 },
            },
          },
        },
      }),
    ).toBe(false)
  })

  test('accepte un certificat sérialisé en JSON (cas de findingDetail)', () => {
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: JSON.stringify({ divergence_kind: 'arrondi' }),
      }),
    ).toBe(true)
  })

  test('ne classe pas les autres types sans divergence_kind arrondi', () => {
    expect(isRoundingFinding({ type: 'FALAISE', certificate: {} })).toBe(false)
    expect(isRoundingFinding({ type: 'CADUC', certificate: {} })).toBe(false)
    expect(isRoundingFinding({ type: 'CONFLIT', certificate: {} })).toBe(false)
    expect(isRoundingFinding({ type: 'REF_MORTE', certificate: {} })).toBe(false)
  })

  test('reconnaît les certificats historiques F-2026-1131 à F-2026-1135 (écart ≤ 1 €)', () => {
    // F-2026-1131 : cotisation_arrondie 3318 vs 3317
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'cotisation_arrondie',
          engine: 'dgfip_m',
          evidence: {
            outputs_a: {
              parts: { catala: 2.5, dgfip_m: 2.5 },
              bareme: { catala: 3317.5, dgfip_m: 3317 },
              plafonnement_et_refaction: { catala: 3317.5, dgfip_m: 3317 },
              decote: { catala: 0, dgfip_m: 0 },
              cotisation_arrondie: { catala: 3318, dgfip_m: 3317 },
              recouvrement: { catala: 3318, dgfip_m: 3317 },
            },
          },
        },
      }),
    ).toBe(true)

    // F-2026-1132 / F-2026-1135 : décote 598,69 vs 599 provoquant une bascule de recouvrement 61 vs 0
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'decote',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1.5, openfisca: 1.5 },
              bareme: { catala: 659.24, openfisca: 659.2299 },
              plafonnement_et_refaction: { catala: 659.24, openfisca: 659.2299 },
              decote: { catala: 598.69, openfisca: 599 },
              cotisation_arrondie: { catala: 61, openfisca: 60 },
              recouvrement: { catala: 61, openfisca: 0, openfisca_composant_exclu: 0 },
            },
          },
        },
      }),
    ).toBe(true)

    // F-2026-1133 : plafonnement_et_refaction 1384,38 vs 1385
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'plafonnement_et_refaction',
          engine: 'dgfip_m',
          evidence: {
            outputs_a: {
              parts: { catala: 1, dgfip_m: 1 },
              bareme: { catala: 1977.69, dgfip_m: 1978 },
              plafonnement_et_refaction: { catala: 1384.38, dgfip_m: 1385 },
              decote: { catala: 270.57, dgfip_m: 270 },
              cotisation_arrondie: { catala: 1114, dgfip_m: 1115 },
              recouvrement: { catala: 1114, dgfip_m: 1115 },
            },
          },
        },
      }),
    ).toBe(true)
  })

  test('rejette une divergence simulateur structurelle (> 1 € ou parts différentes)', () => {
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'bareme',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1.5, openfisca: 1.5 },
              bareme: { catala: 1500, openfisca: 1850 },
              cotisation_arrondie: { catala: 1500, openfisca: 1850 },
            },
          },
        },
      }),
    ).toBe(false)

    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'cotisation_arrondie',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1.5, openfisca: 2 },
              cotisation_arrondie: { catala: 100, openfisca: 101 },
            },
          },
        },
      }),
    ).toBe(false)

    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'cotisation_arrondie',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1, openfisca: 1 },
              cotisation_arrondie: { catala: 500, openfisca: 500 },
              recouvrement: { catala: 500, openfisca: 0 },
            },
          },
        },
      }),
    ).toBe(false)

    // Cotisations toutes deux au-dessus du seuil de 61 € malgré un écart de 1 € : pas une bascule de seuil.
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'cotisation_arrondie',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1, openfisca: 1 },
              cotisation_arrondie: { catala: 500, openfisca: 501 },
              recouvrement: { catala: 500, openfisca: 0 },
            },
          },
        },
      }),
    ).toBe(false)

    // Cotisations encadrant 61 € (60/61), mais recouvrement non conforme à la règle du seuil (0/60 au lieu de 0/61).
    expect(
      isRoundingFinding({
        type: 'DIVERGENCE_SIMULATEUR',
        certificate: {
          cause: 'cotisation_arrondie',
          engine: 'openfisca',
          evidence: {
            outputs_a: {
              parts: { catala: 1, openfisca: 1 },
              cotisation_arrondie: { catala: 60, openfisca: 61 },
              recouvrement: { catala: 0, openfisca: 60 },
            },
          },
        },
      }),
    ).toBe(false)
  })
})
