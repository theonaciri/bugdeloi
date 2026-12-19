import { describe, expect, test } from 'bun:test'
import {
  commandeNeuve,
  commandes,
  impayes2027,
  plancher,
  planchers,
  rejouerImpayes2027,
  renvoiImpayes,
} from './rejeu.ts'

describe('contre-exemples du dossier', () => {
  test('un sol peut satisfaire les deux groupes de critères en même temps', () =>
    expect(plancher(planchers[0].input)).toEqual(['satisfait', 'satisfait']))
  test('nettoyable ne prouve ni ne contredit l’adhérence', () => {
    expect(plancher(planchers[1].input)).toEqual(['non satisfait', 'satisfait'])
    expect(plancher(planchers[2].input)).toEqual(['indéterminé', 'satisfait'])
  })
  test('une prise simple et une commande à la même hauteur ne sont pas le même objet', () => {
    expect(commandeNeuve(commandes[0].input)).toBe('hors champ')
    expect(commandeNeuve(commandes[1].input)).toBe('non satisfait')
  })
  test('les bornes de cette clause sont inclusives', () => {
    expect(commandeNeuve(commandes[2].input)).toBe('satisfait')
    expect(commandeNeuve({ ...commandes[2].input, hautCm: 90 })).toBe('satisfait')
    expect(commandeNeuve({ ...commandes[2].input, hautCm: 89 })).toBe('non satisfait')
  })
  test('la cible du renvoi et l’emplacement de la définition divergent en 2027', () => {
    expect(renvoiImpayes('2026', 'litterale')).toBe(renvoiImpayes('2026', 'article-impaye'))
    expect(renvoiImpayes('2027', 'litterale')).not.toBe(renvoiImpayes('2027', 'article-impaye'))
  })
})

describe('impayé de dépense de logement, nouveau régime', () => {
  test('le seuil de 450 € est strict et le délai constitue un critère alternatif', () => {
    const resultats = impayes2027.map((cas) =>
      rejouerImpayes2027({ ...cas, organismeInforme: true }, 'non renseignée'),
    )
    expect(resultats.map((r) => [r.impaye, r.parMontant, r.parDuree])).toEqual([
      [false, false, false],
      [true, true, false],
      [true, true, false],
      [true, false, true],
    ])
    expect(resultats.every((r) => r.renvoiLitteral === 'non qualifiable par ce renvoi')).toBe(true)
  })

  test('trois mois jour pour jour, seulement si la dépense reste impayée', () => {
    const evaluer = (date: string, soldeCentimes: number) =>
      rejouerImpayes2027({ date, soldeCentimes, organismeInforme: true }, 'non renseignée')
    expect(evaluer('2027-04-09', 10_000).impaye).toBe(false)
    expect(evaluer('2027-04-10', 10_000).impaye).toBe(true)
    expect(evaluer('2027-04-11', 0).impaye).toBe(false)
  })

  test('la connaissance du défaut et l’état de procédure ne se déduisent pas du seuil', () => {
    const cas = impayes2027[0]
    const connu = rejouerImpayes2027({ ...cas, organismeInforme: true }, 'en cours')
    const inconnu = rejouerImpayes2027({ ...cas, organismeInforme: false }, 'achevée')
    expect([connu.impaye, connu.saisine, connu.maintienR843_8]).toEqual([false, true, 'applicable'])
    expect([inconnu.impaye, inconnu.saisine, inconnu.maintienR843_8]).toEqual([false, false, 'sans objet'])
  })
})
