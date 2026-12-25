import { afterAll, beforeAll, expect, test } from 'bun:test'
import { GET, POST } from '../../routes/api/traductions/[legiarti]/+server.ts'
import { placeUnique } from './travail.ts'

const avant = process.env.DESK_ENABLED
beforeAll(() => {
  process.env.DESK_ENABLED = '1'
})
afterAll(() => {
  if (avant === undefined) delete process.env.DESK_ENABLED
  else process.env.DESK_ENABLED = avant
})

const legiarti = 'LEGIARTI000000000000'
const poster = async (corps: unknown, type = 'application/json', article = legiarti) => {
  const reponse = await POST({
    params: { legiarti: article },
    request: new Request('http://x/api/traductions', {
      method: 'POST',
      headers: { 'content-type': type },
      body: typeof corps === 'string' ? corps : JSON.stringify(corps),
    }),
  } as never)
  return [reponse.status, ((await reponse.json()) as { error: string }).error] as const
}

test('un dépôt mal formé est refusé avant toute réservation', async () => {
  const bon = { auteur: 'marie', version: { fiche: 'f', texte: 't' }, traduction: {} }
  expect(await poster(bon, 'application/json', 'x')).toEqual([404, 'article_inconnu'])
  expect(await poster(bon, 'text/plain')).toEqual([415, 'json_attendu'])
  expect(await poster('{')).toEqual([400, 'json_invalide'])
  expect(await poster({ ...bon, auteur: 'Marie Dupont' })).toEqual([400, 'auteur_invalide'])
  expect(await poster({ ...bon, version: undefined })).toEqual([400, 'version_absente'])
  for (const traduction of [[], null, { alerte_fiche: 'x'.repeat(60) }, { lire_partie: 2 }, { regles: 'x' }])
    expect(await poster({ ...bon, traduction })).toEqual([400, 'traduction_invalide'])
  // Aucune interface figée pour cet identifiant : rien n'est réservé.
  expect(await poster(bon)).toEqual([409, 'traduction_indisponible'])
})

test('un article sans interface n’a pas de consignes', async () => {
  const reponse = await GET({ params: { legiarti } } as never)
  expect(reponse.status).toBe(404)
})

test('un seul dépôt externe compile à la fois, et la place se libère même après une panne', async () => {
  const place = placeUnique()
  let finir = () => {}
  const premier = place(() => new Promise<string>((ok) => (finir = () => ok('fait'))))
  expect(await place(async () => 'second')).toBeNull()
  finir()
  expect(await premier).toBe('fait')
  await expect(place(() => Promise.reject(new Error('panne')))).rejects.toThrow('panne')
  expect(await place(async () => 'libre')).toBe('libre')
})
