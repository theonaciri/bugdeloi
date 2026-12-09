import { describe, expect, test } from 'bun:test'
import { analyzeHousehold, households } from './detect-kinks.ts'
import { runDifferential } from './differential.ts'
import { calculIR2026 } from './ir2026.ts'
import { runMutationTests } from './mutation.ts'

describe('J5 / C0.5 · noyau Impôt sur le revenu 2026 (CGI 193, 194, 197)', () => {
  test('applique le barème 2026, le plafonnement et la décote arrondie', () => {
    const celibDecote = calculIR2026({
      dateDeCalcul: '2026-07-01',
      revenuNetImposableCentimes: 22_000_00,
      situationFamiliale: 'Célibataire',
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    })
    expect(celibDecote.impotBrutSansPlafond).toBe(1144_00)
    expect(celibDecote.decote).toBe(379_00)
    expect(celibDecote.impotNetAvantCredits).toBe(765_00)

    const couplePlafonne = calculIR2026({
      dateDeCalcul: '2026-07-01',
      revenuNetImposableCentimes: 120_000_00,
      situationFamiliale: 'ImpositionCommune',
      enfantsAChargeExclusiveOuPrincipale: 2,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    })
    expect(couplePlafonne.nombreDeParts).toBe(3)
    expect(couplePlafonne.impotBrutSansPlafond).toBe(15311_97)
    expect(couplePlafonne.impotApresPlafondQf).toBe(18593_98)

    const guyaneCap = calculIR2026({
      dateDeCalcul: '2026-07-01',
      revenuNetImposableCentimes: 80_000_00,
      situationFamiliale: 'Célibataire',
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: 'GuyaneMayotte',
    })
    expect(guyaneCap.refactionOutreMer).toBe(4050_00)
    expect(guyaneCap.impotNetAvantCredits).toBe(13054_00)
  })
})

describe('CGI 1657 · arrondis de liquidation', () => {
  // CGI 197 I.1, I.3 et I.4.a (LEGIARTI000053542636) et 1657, 1 et 1 bis (LEGIARTI000051219510).
  // Les deux premières lignes reprennent les RNI de la paire de paies 2 148 € / 2 149 €.
  // Cas d'essai synthétique : les autres revenus isolent les bornes du noyau Catala.
  test.each([
    // RNI en centimes, DOM 30 %, brut au centime, réfaction, décote, net et recouvrement en euros.
    [17_592_22, false, 659_12, 0, 599, 60, 0],
    [17_593_04, false, 659_23, 0, 599, 60, 0],
    [17_595_00, false, 659_45, 0, 599, 60, 0],
    [17_596_00, false, 659_56, 0, 598, 62, 62],
    [18_059_00, false, 710_49, 0, 576, 134, 134],
    [18_050_00, false, 709_50, 0, 576, 134, 134],
    [18_041_00, false, 708_51, 0, 576, 133, 133],
    [20_760_00, true, 1007_60, 302, 578, 128, 128],
    [20_823_00, true, 1014_53, 305, 576, 134, 134],
    [20_796_00, true, 1011_56, 304, 577, 131, 131],
    [50_216_00, true, 8168_79, 2450, 0, 5719, 5719],
    [19_064_00, false, 821_04, 0, 525, 296, 296],
    [20_691_00, false, 1000_01, 0, 445, 555, 555],
    [18_678_00, false, 778_58, 0, 545, 234, 234],
    [17_213_00, false, 617_43, 0, 617, 0, 0],
    [17_214_00, false, 617_54, 0, 617, 1, 0],
    [29_591_00, false, 1981_29, 0, 1, 1980, 1980],
    [29_592_00, false, 1981_59, 0, 0, 1982, 1982],
  ])('liquide un RNI de %i centimes', (rni, dom, brut, refaction, decote, net, recouvrement) => {
    const resultat = calculIR2026({
      dateDeCalcul: '2026-07-01',
      revenuNetImposableCentimes: rni,
      situationFamiliale: 'Célibataire',
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: dom ? 'GuadeloupeMartiniqueRéunion' : 'Métropole',
    })
    expect(resultat).toMatchObject({
      impotBrutSansPlafond: brut,
      refactionOutreMer: refaction * 100,
      decote: decote * 100,
      impotNetAvantCredits: net * 100,
      impotArrondiEuro: net * 100,
      impotMisEnRecouvrement: recouvrement * 100,
    })
  })

  // Cas d'essai synthétique : 16 429,50 € par part donnent 531,245 € par part, soit 1 062,49 € pour deux
  // parts. CGI 1657, 1 n'arrondit qu'à l'euro : sans arrondi au centime par part, l'impôt vaut 60 €.
  test('ne fait aucun arrondi au centime par part avant l’arrondi à l’euro', () => {
    const resultat = calculIR2026({
      dateDeCalcul: '2026-07-01',
      revenuNetImposableCentimes: 32_859_00,
      situationFamiliale: 'ImpositionCommune',
      enfantsAChargeExclusiveOuPrincipale: 0,
      appreciationVitSeul: false,
      domicileFiscal: 'Métropole',
    })
    expect(resultat).toMatchObject({
      impotBrutSansPlafond: 1062_49,
      decote: 1002_00,
      impotArrondiEuro: 60_00,
      impotMisEnRecouvrement: 0,
    })
  })
})

describe('C0.6 · détecteur de coudes et falaises', () => {
  test('retrouve le coude de la décote (~15,98 %) et 0 falaise sur le barème pur', () => {
    const single = households[0]
    if (!single) throw new Error('Foyer célibataire absent')
    const analysis = analyzeHousehold(single, 100_000)

    expect(analysis.cliffs).toEqual([])
    expect(analysis.tmeZoneDecotePct).not.toBeNull()
    expect(Math.abs((analysis.tmeZoneDecotePct ?? 0) - 15.98)).toBeLessThan(0.05)
    expect(analysis.finDecoteEuros).toBeGreaterThan(29_000)
    expect(analysis.finDecoteEuros).toBeLessThan(30_000)
    expect(analysis.kinks.some((k) => k.tmeAvantPct === 0 && Math.abs(k.tmeApresPct - 15.98) < 0.05)).toBe(
      true,
    )
    expect(
      analysis.kinks.some(
        (k) => Math.abs(k.tmeAvantPct - 15.98) < 0.05 && Math.abs(k.tmeApresPct - 43.58) < 0.05,
      ),
    ).toBe(true)
    expect(analysis.kinks.some((k) => Math.abs(k.tmeAvantPct - 43.58) < 0.05 && k.tmeApresPct === 30)).toBe(
      true,
    )
  })

  test('retrouve le déclenchement du plafonnement du quotient familial pour un couple avec 2 enfants', () => {
    const couple2 = households[2]
    if (!couple2) throw new Error('Foyer couple 2 enfants absent')
    const analysis = analyzeHousehold(couple2, 100_000)

    expect(analysis.cliffs).toEqual([])
    expect(analysis.seuilPlafondQfEuros).not.toBeNull()
    expect(analysis.seuilPlafondQfEuros ?? 0).toBeGreaterThan(65_000)
    expect(analysis.seuilPlafondQfEuros ?? 0).toBeLessThan(80_000)
  })

  test('détecte le franchissement du seuil avec 62 € recouvrés pour un célibataire', () => {
    const single = households[0]
    if (!single) throw new Error('Foyer célibataire absent')
    const analysis = analyzeHousehold(single, 35_000)

    expect(analysis.cliff1657).not.toBeNull()
    expect(analysis.cliff1657?.revenuAvantEuros).toBe(17595)
    expect(analysis.cliff1657?.revenuApresEuros).toBe(17596)
    expect(analysis.cliff1657?.impotAvantEuros).toBe(0)
    expect(analysis.cliff1657?.impotApresEuros).toBe(62)
    expect(analysis.cliff1657?.tmePct).toBe(6200)
  })

  test('différentiel indépendant (2 000 cas) sans divergence et score de mutation >= 80 %', async () => {
    const diff = runDifferential(2_000)
    expect(diff.divergences).toBe(0)

    const mut = await runMutationTests()
    expect(mut.meetsN4Threshold).toBe(true)
    expect(mut.killScorePct).toBeGreaterThanOrEqual(80)
  })
})
