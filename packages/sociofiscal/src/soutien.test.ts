/** Allocation de soutien familial : montants, refus, prise en compte dans le RSA et la prime, parité avec Catala. */
import { describe, expect, test } from 'bun:test'
import { calculerAvecCatala, imageDisponible } from './catala.ts'
import { calculerSituation, type SituationFoyer } from './engine.ts'

const parentSeul: SituationFoyer = {
  revenuNetImposableEuros: 0,
  situationFamiliale: 'Célibataire',
  enfantsAChargeExclusiveOuPrincipale: 1,
  appreciationVitSeul: true,
  domicileFiscal: 'Métropole',
  activite: {},
}
const avecSoutien = (s: SituationFoyer, un: number, deux = 0): SituationFoyer => ({
  ...s,
  appreciationSoutienFamilial: { enfantsPrivesDUnParent: un, enfantsPrivesDesDeuxParents: deux },
})
const centimes = (n: number) => Math.round(n * 100) / 100

describe('Allocation de soutien familial', () => {
  test('verse 42,2 % ou 56,25 % de la base par enfant, douze mois, sans condition de ressources', () => {
    // CSS R. 523-7 : 478,16 € × 42,2 % = 201,78 € ; × 56,25 % = 268,97 € ; deux enfants privés d'un parent : 403,57 €.
    expect(calculerSituation(avecSoutien(parentSeul, 1)).soutienFamilial).toBe(2421.36)
    expect(calculerSituation(avecSoutien(parentSeul, 0, 1)).soutienFamilial).toBe(3227.64)
    const riche = { ...parentSeul, revenuNetImposableEuros: 200_000, enfantsAChargeExclusiveOuPrincipale: 2 }
    expect(calculerSituation(avecSoutien(riche, 2)).soutienFamilial).toBe(4842.84)
  })

  test('n’est comptée dans le RSA qu’à hauteur de 22,5 % ou 30 % de la base', () => {
    // CASF R. 262-10-1, II : 107,59 € et 143,45 € par mois et par enfant.
    const sans = calculerSituation(parentSeul)
    const un = calculerSituation(avecSoutien(parentSeul, 1))
    const deux = calculerSituation(avecSoutien(parentSeul, 0, 1))
    expect(centimes((sans.rsa - un.rsa) / 12)).toBeCloseTo(107.59, 1)
    expect(centimes((sans.rsa - deux.rsa) / 12)).toBeCloseTo(143.45, 1)
    expect(centimes(un.revenuDisponible - sans.revenuDisponible)).toBe(
      centimes(un.soutienFamilial - (sans.rsa - un.rsa)),
    )
  })

  test('la trace cite le taux de chaque catégorie et la part comptée dans le RSA et la prime', () => {
    const foyer = { ...parentSeul, revenuNetImposableEuros: 6000, enfantsAChargeExclusiveOuPrincipale: 2 }
    const { trace } = calculerSituation(avecSoutien(foyer, 1, 1))
    const etape = (id: string) => {
      const trouvee = trace.find((e) => e.id === id)
      if (!trouvee) throw new Error(`Étape absente : ${id}`)
      return trouvee
    }
    expect(etape('asf-un-parent').extrait).toContain('42,2 %')
    expect(etape('asf-deux-parents').extrait).toContain('56,25 %')
    expect([etape('asf-montant').domaine, etape('asf-montant').montantEuros]).toEqual(['asf', 5649])
    // (22,5 % + 30 %) × 478,16 € = 251,03 € par mois.
    expect(etape('rsa-soutien-compte').legiarti).toBe('LEGIARTI000029006452')
    expect(etape('prime-soutien-compte').legiarti).toBe('LEGIARTI000038929265')
    for (const id of ['rsa-soutien-compte', 'prime-soutien-compte'])
      expect(etape(id).montantEuros).toBeCloseTo(251.03 * 12, 0)
    // Deux enfants d'un taux, un de l'autre : la somme des lignes dépasse le total, et la trace le dit.
    const mixte = calculerSituation(
      avecSoutien({ ...parentSeul, enfantsAChargeExclusiveOuPrincipale: 3 }, 2, 1),
    )
    const montant = (id: string) => mixte.trace.find((e) => e.id === id)?.montantEuros ?? 0
    expect(montant('asf-montant')).toBe(8070.36)
    expect(centimes(montant('asf-un-parent') + montant('asf-deux-parents'))).toBe(8070.48)
    expect(mixte.trace.find((e) => e.id === 'asf-montant')?.formule).toContain('arrondi une seule fois')
    const sans = calculerSituation(foyer).trace.map((e) => e.id)
    expect(sans.filter((id) => id.includes('asf') || id.includes('soutien'))).toEqual([])
  })

  test('ne change rien quand l’appelant ne désigne aucun enfant', () => {
    const { statutsPostes, ...montants } = calculerSituation(parentSeul)
    const { statutsPostes: statutsZero, ...aZero } = calculerSituation(avecSoutien(parentSeul, 0))
    expect(aZero).toEqual(montants)
    expect([statutsPostes.soutienFamilial, statutsZero.soutienFamilial]).toEqual(['non_demande', 'calcule'])
    expect(montants.soutienFamilial).toBe(0)
  })

  test('refuse les cas non modélisés plutôt que de les chiffrer', () => {
    const refus: SituationFoyer[] = [
      avecSoutien({ ...parentSeul, situationFamiliale: 'ImpositionCommune' }, 1),
      avecSoutien({ ...parentSeul, appreciationVitSeul: false }, 1),
      avecSoutien(parentSeul, 2),
      avecSoutien(
        { ...parentSeul, enfantsAChargeExclusiveOuPrincipale: 0, enfantsEnResidenceAlternee: 1 },
        1,
      ),
      avecSoutien({ ...parentSeul, domicileFiscal: 'GuyaneMayotte', activite: undefined }, 1),
    ]
    for (const s of refus) expect(() => calculerSituation(s)).toThrow(RangeError)
  })
})

/** Parents seuls tirés à graine fixe (mulberry32), avec des enfants désignés. */
function parentsSeuls(nombre: number): SituationFoyer[] {
  let etat = 20260701
  const alea = () => {
    etat = (etat + 0x6d2b79f5) | 0
    let t = Math.imul(etat ^ (etat >>> 15), 1 | etat)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  const entier = (max: number) => Math.floor(alea() * (max + 1))
  return Array.from({ length: nombre }, () => {
    const exclusifs = 1 + entier(3)
    const un = entier(exclusifs)
    const deux = entier(exclusifs - un)
    const revenu = alea() < 0.75 ? entier(30_000) : Math.round(alea() * 120_000 * 100) / 100
    return avecSoutien(
      {
        revenuNetImposableEuros: revenu,
        situationFamiliale: alea() < 0.6 ? 'Célibataire' : alea() < 0.5 ? 'Divorcé' : 'Veuf',
        enfantsAChargeExclusiveOuPrincipale: exclusifs,
        appreciationVitSeul: true,
        domicileFiscal: 'Métropole',
        enfantsOuvrantMajoration: entier(exclusifs),
        logement:
          alea() < 0.8
            ? { zone: (1 + entier(2)) as 1 | 2 | 3, loyerMensuelEuros: Math.round(alea() * 150_000) / 100 }
            : undefined,
        activite: alea() < 0.85 ? { appreciationIsoleMajore: alea() < 0.3 } : undefined,
      },
      un,
      deux,
    )
  })
}

test.if(imageDisponible())(
  'le miroir TypeScript et Catala donnent les mêmes montants avec le soutien familial',
  async () => {
    const situations = parentsSeuls(300)
    const catala = await calculerAvecCatala(situations)
    const ecarts = situations.flatMap((s, i) => {
      const ts = calculerSituation(s)
      const attendu = catala[i]
      if (!attendu) return [{ s, cle: 'absent' }]
      const cles = [
        'impot',
        'allocationsFamiliales',
        'aideLogement',
        'primeActivite',
        'rsa',
        'soutienFamilial',
        'revenuDisponible',
      ] as const
      return cles.flatMap((cle) =>
        ts[cle] === attendu[cle] ? [] : [{ s, cle, ts: ts[cle], catala: attendu[cle] }],
      )
    })
    expect(ecarts.slice(0, 5)).toEqual([])
    expect(situations.filter((s) => calculerSituation(s).rsa > 0).length).toBeGreaterThan(20)
  },
  240_000,
)
