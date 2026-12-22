import { describe, expect, test } from 'bun:test'
import { aPublier, decider, type PrOuverte, pire } from './noyau-auto.ts'

const verte: PrOuverte = {
  number: 1,
  head: 'a',
  fichiers: ['certificats/bilan.json', 'certificats/LEGIARTI000032807208/certificat.json'],
  tronquee: false,
  fork: false,
  conflit: false,
  filsOuverts: 0,
  refusee: false,
  base: 'main',
  controles: { verify: 'success', 'corpus-check': 'success', 'coderabbit-gate': 'success' },
}

describe('suivi automatique des certificats', () => {
  test('ne fusionne que son propre commit, vert, limité à certificats/', () => {
    expect(decider(verte, ['a']).action).toBe('fusionner')
    expect(decider(null, []).action).toBe('generer')
    const refus: [Partial<PrOuverte>, string][] = [
      [{ head: 'b' }, 'examiner'],
      [{ fork: true }, 'examiner'],
      [{ tronquee: true }, 'examiner'],
      [{ fichiers: [...verte.fichiers, 'packages/noyau/src/grammaire.ts'] }, 'examiner'],
      [{ fichiers: ['certificats-bis/x'] }, 'examiner'],
      [{ fichiers: [] }, 'examiner'],
      [{ filsOuverts: 1 }, 'examiner'],
      [{ refusee: true }, 'examiner'],
      [{ base: 'autre' }, 'examiner'],
      [{ conflit: true }, 'refaire'],
      [{ controles: { ...verte.controles, 'corpus-check': 'failure' } }, 'examiner'],
      [{ controles: { ...verte.controles, 'corpus-check': 'pending' } }, 'attendre'],
      [{ controles: { verify: 'success' } }, 'attendre'],
    ]
    for (const [change, action] of refus)
      expect([change, decider({ ...verte, ...change }, ['a']).action]).toEqual([change, action])
    expect(decider(verte, []).action).toBe('examiner')
    // Envoi interrompu après l'écriture du nouveau SHA : la PR porte encore l'ancien.
    expect(decider(verte, ['nouveau', 'a']).action).toBe('fusionner')
  })

  test('un échec n’est jamais caché par un second passage réussi', () => {
    expect(pire(['success', 'failure'])).toBe('failure')
    expect(pire(['success', 'pending'])).toBe('pending')
    // Annulé ou sauté : l'attendre serait sans fin.
    for (const e of ['cancelled', 'skipped', 'neutral', 'stale', 'timed_out', 'inconnu'])
      expect(pire(['success', e])).toBe('failure')
    expect(pire([])).toBe('pending')
    expect(pire(['success', 'success'])).toBe('success')
  })

  test('la date du bilan seule ne publie rien, une perte massive non plus', () => {
    expect(aPublier(['certificats/bilan.json'], 30, 30)).toEqual({ publier: false })
    expect(aPublier([], 30, 30)).toEqual({ publier: false })
    expect(aPublier(['certificats/LEGIARTI000032807208/certificat.json'], 30, 29)).toEqual({ publier: true })
    expect(aPublier(['certificats/LEGIARTI000032807208/certificat.json'], 30, 3).erreur).toContain(
      '27 certificats perdus',
    )
  })
})
