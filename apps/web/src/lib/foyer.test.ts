import { describe, expect, test } from 'bun:test'
import { calculerSituation, comparerTransition } from '@bugdeloi/sociofiscal'
import { ENQUETES } from '@bugdeloi/sociofiscal/enquetes'
import { FOYERS_TYPES } from '@bugdeloi/sociofiscal/reforms'
import {
  effet,
  erreurSoutien,
  eurosTableSignes,
  lienSimulateur,
  lireLien,
  POSTES,
  regleDecisive,
  versReponses,
  versSituation,
} from './foyer.ts'

const foyers = [
  ...FOYERS_TYPES.map((f) => f.situation),
  ...ENQUETES.flatMap((e) => (e.foyerTemoin ? [e.foyerTemoin.situation] : [])),
]
const relire = (lien: string) => lireLien(new URL(lien, 'https://exemple.test').searchParams)

describe('foyer', () => {
  test('un lien de simulateur redonne exactement le même calcul', () => {
    for (const s of foyers) {
      const relu = relire(lienSimulateur(s))
      expect(relu).not.toBeNull()
      expect(relu && calculerSituation(relu)).toEqual(calculerSituation(s))
    }
  })

  test('le lien garde les enfants désignés pour le soutien familial', () => {
    const s = {
      revenuNetImposableEuros: 0,
      situationFamiliale: 'Célibataire' as const,
      enfantsAChargeExclusiveOuPrincipale: 3,
      appreciationVitSeul: true,
      domicileFiscal: 'Métropole' as const,
      activite: {},
      appreciationSoutienFamilial: { enfantsPrivesDUnParent: 2, enfantsPrivesDesDeuxParents: 1 },
    }
    const relu = relire(lienSimulateur(s))
    expect(relu?.appreciationSoutienFamilial).toEqual(s.appreciationSoutienFamilial)
    expect(relu && calculerSituation(relu)).toEqual(calculerSituation(s))
    expect(calculerSituation(s).soutienFamilial).toBeGreaterThan(0)

    // Zéro est une réponse : ni perdu, ni confondu avec le silence.
    const { appreciationSoutienFamilial, ...muet } = s
    const zero = {
      ...muet,
      appreciationSoutienFamilial: { enfantsPrivesDUnParent: 0, enfantsPrivesDesDeuxParents: 0 },
    }
    for (const foyer of [muet, zero, { ...zero, situationFamiliale: 'ImpositionCommune' as const }]) {
      const lu = relire(lienSimulateur(foyer))
      expect(lu && calculerSituation(lu)).toEqual(calculerSituation(foyer))
    }
    expect(relire(lienSimulateur(muet))?.appreciationSoutienFamilial).toBeUndefined()
  })

  test('une désignation impossible n’est ni corrigée ni calculée', () => {
    const base = versReponses({
      revenuNetImposableEuros: 0,
      situationFamiliale: 'Célibataire',
      enfantsAChargeExclusiveOuPrincipale: 3,
      appreciationVitSeul: true,
      domicileFiscal: 'Métropole',
    })
    const trop = { ...base, soutienUnParent: 2, soutienDeuxParents: 2 }
    expect(erreurSoutien(trop)).toBe('somme')
    expect(versSituation(trop).appreciationSoutienFamilial).toBeUndefined()
    const juste = { ...base, soutienUnParent: 2, soutienDeuxParents: 1 }
    expect(erreurSoutien(juste)).toBeNull()
    expect(versSituation(juste).appreciationSoutienFamilial).toEqual({
      enfantsPrivesDUnParent: 2,
      enfantsPrivesDesDeuxParents: 1,
    })
    expect(erreurSoutien({ ...juste, enfants: 2 })).toBe('somme')
    // Les valeurs que le moteur refuse ne sont ni arrondies ni bornées.
    for (const n of [-1, 1.9, 21, Number.NaN]) {
      const saisie = { ...base, soutienUnParent: n, soutienDeuxParents: 1 }
      expect(erreurSoutien(saisie)).toBe('valeur')
      expect(versSituation(saisie).appreciationSoutienFamilial).toBeUndefined()
      const lien = `/simuler?revenu=0&situation=Veuf&vitSeul=1&enfants=3&soutienUnParent=${n}&soutienDeuxParents=1`
      expect(relire(lien)).toBeNull()
    }
    expect(relire('/simuler?revenu=0&situation=Veuf&vitSeul=1&enfants=1&soutienUnParent=2')).toBeNull()
  })

  test('un lien abîmé est refusé', () => {
    for (const q of [
      '',
      '?revenu=abc&situation=Veuf',
      '?revenu=1&situation=Autre',
      '?revenu=-4&situation=Veuf',
    ])
      expect(relire(`/simuler${q}`)).toBeNull()
  })

  test('les réponses sans objet ne font jamais échouer le moteur', () => {
    const [premier] = foyers
    if (!premier) throw new Error('aucun foyer')
    const base = {
      ...versReponses(premier),
      alternes: 2,
      majores: 9,
      soutienUnParent: 9,
      soutienDeuxParents: 9,
      invalides: 2,
      locataire: true,
      travaille: true,
    }
    for (const r of [
      { ...base, situation: 'Veuf' as const },
      { ...base, domicile: 'GuyaneMayotte' as const },
      { ...base, enfants: Number.NaN, revenu: null as unknown as number },
      { ...base, revenu: 1e12, loyer: -3 },
    ])
      expect(() => calculerSituation(versSituation(r))).not.toThrow()
  })

  test('revenu et postes redonnent le revenu disponible', () => {
    for (const s of foyers) {
      const r = calculerSituation(s)
      const somme = POSTES.reduce((n, p) => n + effet(p, r), s.revenuNetImposableEuros)
      expect(somme).toBeCloseTo(r.revenuDisponible, 6)
    }
  })

  test('la règle montrée est celle que le témoin fait basculer', () => {
    const regle = (slug: string) => {
      const temoin = ENQUETES.find((e) => e.slug === slug)?.foyerTemoin
      if (!temoin) throw new Error(slug)
      return regleDecisive(comparerTransition(temoin.situation, 1))
    }
    expect(regle('falaise-rsa-apl')).toMatchObject({ bascule: true, etape: { article: 'Art. R. 822-17' } })
    expect(regle('seuil-recouvrement-61-euros')).toMatchObject({
      bascule: true,
      etape: { article: 'Art. 1657, 1 bis' },
    })
    expect(regle('pic-decote-43-pourcent')).toMatchObject({ bascule: false, etape: { id: 'ir-decote' } })
  })

  test('les signes sont typographiques et zéro n’en porte pas', () => {
    expect([1, 0, -1].map((n) => eurosTableSignes(n).slice(0, 2))).toEqual(['+1', '0,', '−1'])
  })
})
