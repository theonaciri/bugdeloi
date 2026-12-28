import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { lireTirage as tirageDuPremierAudit } from '../audit-traductions/tirer.ts'
import { lectures } from './comparer.ts'
import { lireTirage } from './tirer.ts'

const lire = (nom: string) => readFileSync(join(import.meta.dir, nom), 'utf8')
const tires = lireTirage().tires
const lignes = lire('audit.csv').trimEnd().split('\n').slice(1)
const verdict = (ligne: string) => /\.catala_fr,([^,]+),/.exec(ligne)?.[1]

test('200 articles tirés une fois, aucun ne vient du premier audit', () => {
  const ids = new Set(tires.map((u) => u.legiarti))
  expect(ids.size).toBe(200)
  for (const u of tirageDuPremierAudit().tires) expect(ids.has(u.legiarti)).toBe(false)
})

test('une ligne par article, dans l’ordre du tirage, avec le verdict de la lecture', () => {
  const lecture = lectures()
  expect(lignes.length).toBe(200)
  lignes.forEach((ligne, i) => {
    const u = tires[i]
    expect(ligne.startsWith(`${u?.rang},${u?.legiarti},`)).toBe(true)
    expect(verdict(ligne)).toBe(lecture[u?.legiarti ?? '']?.verdict ?? 'conforme')
  })
})

test('chaque défaut a son contre-cas, et lui seul', () => {
  const defauts = Object.entries(lectures()).filter(([, l]) => l.verdict === 'défaut')
  const attendus = defauts.map(([id]) => tires.find((u) => u.legiarti === id)?.fichier ?? '')
  const cas = readdirSync(join(import.meta.dir, 'contre-cas')).map((nom) => lire(`contre-cas/${nom}`))
  expect(cas.map((c) => c.split('\n')[0]?.slice(2) ?? '').sort()).toEqual(attendus.sort())
  for (const c of cas) expect(c).toContain('#[test]')
})
