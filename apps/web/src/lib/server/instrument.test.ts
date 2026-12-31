import { expect, test } from 'bun:test'
import { comparerTransition } from '@bugdeloi/sociofiscal'
import { trouverEnquete } from '@bugdeloi/sociofiscal/enquetes'
import { lireLien } from '../foyer.ts'
import { EXEMPLE_ACCUEIL } from './instrument.ts'

test('le lien, la courbe et le texte de l’accueil rejouent le même foyer que l’enquête', () => {
  const exemple = EXEMPLE_ACCUEIL
  const enquete = trouverEnquete(exemple.slug)
  const temoin = enquete?.foyerTemoin
  const lien = new URL(exemple.lien, 'https://exemple.test')
  const situation = lireLien(lien.searchParams)
  if (!situation || !temoin) throw new Error('Cas de l’accueil incomplet')
  expect(lien.pathname).toBe('/simuler')
  expect(exemple.foyer).toBe(temoin.libelle)
  expect(exemple.statut).toBe(enquete?.statut)
  const attendu = comparerTransition(temoin.situation, temoin.deltaEuros)
  expect(comparerTransition(situation, temoin.deltaEuros)).toEqual(attendu)
  expect(exemple.variation).toBe(attendu.ecarts.revenuDisponible)
  expect(exemple.variationApl).toBe(attendu.ecarts.aideLogement)
  expect(exemple.disponible).toBe(attendu.avant.revenuDisponible)
  expect(exemple.courbe).toContainEqual({ revenu: exemple.revenu, revenuDisponible: exemple.disponible })
  expect(exemple.courbe).toContainEqual({
    revenu: exemple.revenu + temoin.deltaEuros,
    revenuDisponible: attendu.apres.revenuDisponible,
  })
  expect(exemple.falaises.find((f) => f.revenuAvant === exemple.revenu)?.delta).toBe(exemple.variation)
})
