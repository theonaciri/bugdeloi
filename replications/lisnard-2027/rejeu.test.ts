import { describe, expect, test } from 'bun:test'
import { commandeNeuve, commandes, plancher, planchers, renvoiImpayes } from './rejeu.ts'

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
