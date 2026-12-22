import { describe, expect, test } from 'bun:test'
import { aPublier, decider, type PrOuverte, pire } from './noyau-auto.ts'

const verte: PrOuverte = {
  number: 1,
  head: 'a',
  fichiers: ['certificats/bilan.json', 'certificats/LEGIARTI000032807208/certificat.json'],
  tronquee: false,
  fork: false,
  conflit: false,
  brouillon: false,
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

  test('une PR en brouillon arrête le passage et dit comment reprendre', () => {
    const arret = decider({ ...verte, brouillon: true }, ['a'])
    expect(arret.action).toBe('examiner')
    expect('raison' in arret && arret.raison).toContain('gh pr ready 1')
    // Même en conflit : un brouillon signale qu'on a voulu retenir la PR.
    expect(decider({ ...verte, brouillon: true, conflit: true }, ['a']).action).toBe('examiner')
    expect(decider({ ...verte, brouillon: false }, ['a']).action).toBe('fusionner')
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
    const bilan = (certifies: number, plus: object = {}) => ({
      examines_le: '2026-12-22',
      certifies,
      articles: 100,
      ...plus,
    })
    const un = ['certificats/LEGIARTI000032807208/certificat.json']
    const seul = ['certificats/bilan.json']
    expect(aPublier(seul, bilan(30), bilan(30, { examines_le: '2026-12-23' }))).toEqual({ publier: false })
    expect(aPublier([], bilan(30), bilan(30))).toEqual({ publier: false })
    // LEGI ajoute un article que le noyau ne reconnaît pas : le bilan doit suivre.
    expect(aPublier(seul, bilan(30), bilan(30, { articles: 101 }))).toEqual({ publier: true })
    expect(aPublier(un, bilan(30), bilan(29))).toEqual({ publier: true })
    expect(aPublier(un, null, bilan(30))).toEqual({ publier: true })
    expect(aPublier(un, bilan(30), bilan(3)).erreur).toContain('27 certificats perdus')
  })
})
