import { expect, test } from 'bun:test'
import { legiBatch } from './text-check-batch.ts'

const id = 'LEGIARTI000006302202'
const other = 'LEGIARTI000006302205'
const address = () => '192.0.2.1'
const url = (ids: string) => new URL(`https://site.example/api/legi?ids=${ids}`)

test('une requête par lot, avec les identifiants absents explicitement à null', async () => {
  const row = { id, textSha256: 'a'.repeat(64), dateDebut: '2000-01-01' }
  const calls: string[][] = []
  const response = await legiBatch(url(`${other},${id}`), address, async (ids) => {
    calls.push(ids)
    return [row]
  })
  expect(calls).toEqual([[other, id]])
  expect(await response.json()).toEqual({ [id]: row, [other]: null })
  expect(response.headers.get('cache-control')).toContain('no-store')
})

test('rejette les paramètres invalides avant toute lecture', async () => {
  for (const ids of ['', 'invalide', Array(101).fill(id).join(','), `${id}&ids=${other}`]) {
    const response = await legiBatch(url(ids), address, async () => {
      throw new Error('lecture inattendue')
    })
    expect(response.status).toBe(400)
  }
})
