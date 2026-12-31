import { describe, expect, test } from 'bun:test'
import { calculerAvecCatala, imageDisponible, lancerClerkTest, type ResultatCatala } from './catala.ts'
import { calculerSituation, DOMICILES, SITUATIONS, type SituationFoyer } from './engine.ts'
import { ENQUETES } from './enquetes.ts'
import { FOYERS_TYPES } from './reforms.ts'

/** Tirage reproductible (mulberry32). */
function tirage(graine: number) {
  let etat = graine
  return () => {
    etat = (etat + 0x6d2b79f5) | 0
    let t = Math.imul(etat ^ (etat >>> 15), 1 | etat)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function foyerAleatoire(alea: () => number): SituationFoyer {
  const entier = (max: number) => Math.floor(alea() * (max + 1))
  const choisir = <T>(liste: readonly T[]) => liste[entier(liste.length - 1)] as T
  const situationFamiliale = choisir(SITUATIONS)
  const domicileFiscal = alea() < 0.8 ? 'Métropole' : choisir(DOMICILES)
  const metropole = domicileFiscal === 'Métropole'
  const exclusifs = entier(alea() < 0.1 ? 8 : 3)
  const alternes = situationFamiliale !== 'Veuf' && alea() < 0.35 ? entier(3) : 0
  // Revenus surtout modestes, là où les aides jouent ; un sur trois porte des centimes.
  const plafond = alea() < 0.75 ? 30_000 : 220_000
  const revenu = alea() < 0.33 ? Math.round(alea() * plafond * 100) / 100 : entier(plafond)
  return {
    revenuNetImposableEuros: revenu,
    situationFamiliale,
    enfantsAChargeExclusiveOuPrincipale: exclusifs,
    enfantsEnResidenceAlternee: alternes,
    appreciationVitSeul: alea() < 0.6,
    domicileFiscal,
    adultesInvalides: alea() < 0.2 ? entier(situationFamiliale === 'ImpositionCommune' ? 2 : 1) : 0,
    ancienCombattantPlus74: alea() < 0.15,
    enfantsOuvrantMajoration: alternes === 0 ? entier(exclusifs) : 0,
    logement:
      metropole && alea() < 0.75
        ? { zone: choisir([1, 2, 3] as const), loyerMensuelEuros: Math.round(alea() * 180_000) / 100 }
        : undefined,
    activite:
      metropole && alea() < 0.8
        ? {
            deuxRevenus: alea() < 0.5,
            appreciationIsoleMajore: alea() < 0.3,
            appreciationCompterEnfantsAlternes: alea() < 0.5,
          }
        : undefined,
  }
}

/** Les deux côtés des seuils, puis un tirage à graine fixe. */
function situations(): SituationFoyer[] {
  const temoins = ENQUETES.flatMap(({ foyerTemoin }) =>
    foyerTemoin
      ? [0, foyerTemoin.deltaEuros].map((d) => ({
          ...foyerTemoin.situation,
          revenuNetImposableEuros: foyerTemoin.situation.revenuNetImposableEuros + d,
        }))
      : [],
  )
  const types = FOYERS_TYPES.map((f) => f.situation)
  const seuils = types.flatMap((situation) =>
    [0, 0.01, 17_595.49, 17_595.5, 79_980, 79_980.01, 106_604, 106_605].map((revenuNetImposableEuros) => ({
      ...situation,
      revenuNetImposableEuros,
    })),
  )
  // Loyer proche du plafond de suppression : l'aide passe sous le forfait logement quand le RSA s'arrête.
  const sansEtatCoherent: SituationFoyer = {
    revenuNetImposableEuros: 6860,
    situationFamiliale: 'Célibataire',
    enfantsAChargeExclusiveOuPrincipale: 0,
    appreciationVitSeul: true,
    domicileFiscal: 'Métropole',
    logement: { zone: 2, loyerMensuelEuros: 850 },
    activite: {},
  }
  const alea = tirage(20261229)
  return [
    ...temoins,
    ...types,
    ...seuils,
    sansEtatCoherent,
    ...Array.from({ length: 1200 }, () => foyerAleatoire(alea)),
  ]
}

const disponible = imageDisponible()
if (!disponible) console.warn('Image Catala absente : essais Catala et différentiel non exécutés.')

// La CI exige Catala : un essai sauté y passerait pour une réussite.
test.runIf(Boolean(process.env.BDL_EXIGE_CATALA))('la CI dispose de l’image Catala', () => {
  expect(disponible).toBe(true)
})

describe.skipIf(!disponible)('Programmes Catala 1.3.2', () => {
  test('tous les essais Catala réussissent', async () => {
    expect(await lancerClerkTest()).toEqual({ code: 0, echecs: 0, reussites: 30, total: 30 })
  }, 240_000)

  test('le moteur donne les mêmes montants que Catala, au centime', async () => {
    const cas = situations()
    const catala = await calculerAvecCatala(cas)
    expect(catala).toHaveLength(cas.length)
    const ecarts = cas.flatMap((situation, i) => {
      const attendu = catala[i] as ResultatCatala
      const obtenu = calculerSituation(situation)
      return (Object.keys(attendu) as (keyof ResultatCatala)[])
        .filter((cle) => obtenu[cle] !== attendu[cle])
        .map((cle) => ({ situation, cle, moteur: obtenu[cle], catala: attendu[cle] }))
    })
    expect(ecarts).toEqual([])
    // Le tirage doit traverser chaque règle, sinon l'égalité ne dit rien.
    const compter = (f: (r: ResultatCatala) => boolean) => catala.filter(f).length
    expect(compter((r) => r.rsa > 0)).toBeGreaterThan(50)
    expect(compter((r) => r.rsaAplIndetermine)).toBeGreaterThan(0)
    expect(compter((r) => r.primeActivite > 0)).toBeGreaterThan(200)
    expect(compter((r) => r.aideLogement > 0)).toBeGreaterThan(200)
    expect(compter((r) => r.impot === 0 && r.impotBrutAvant1657 > 0)).toBeGreaterThan(0)
    expect(new Set(catala.map((r) => r.trancheAF)).size).toBe(5)
  }, 240_000)

  test('Catala refuse un revenu ou un nombre d’enfants négatif', async () => {
    const base = (FOYERS_TYPES[3] as (typeof FOYERS_TYPES)[number]).situation
    for (const invalide of [
      { ...base, revenuNetImposableEuros: -1 },
      { ...base, enfantsAChargeExclusiveOuPrincipale: -1 },
      { ...base, enfantsEnResidenceAlternee: -1 },
    ]) {
      await expect(calculerAvecCatala([invalide])).rejects.toThrow(/[Aa]ssertion/)
      expect(() => calculerSituation(invalide)).toThrow(RangeError)
    }
  }, 240_000)
})
