import { expect, test } from 'bun:test'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import { arbreAu, lireTirage as tirageDuPremierAudit } from '../audit-traductions/tirer.ts'
import { lectures } from './comparer.ts'
import { essaisAttestes, essaisReussis, lireRejeu, type RapportClerk } from './relever.ts'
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

test('chaque essai compté dans audit.csv figure dans le relevé, pour la même version du fichier', async () => {
  const { lu } = lireTirage()
  const sources = await arbreAu(lu, 'corpus/**/*.catala_fr')
  const rejeu = lireRejeu()
  expect(rejeu.tirage.length).toBe(new Set(tires.map((u) => u.fichier)).size)
  lignes.forEach((ligne, i) => {
    const u = tires[i]
    const source = sources.get(u?.fichier ?? '') ?? ''
    expect(sha256Hex(source)).toBe(u?.sha256 ?? '')
    const essais = essaisAttestes(rejeu, lu, u?.fichier ?? '', source)
    expect(/,(?:oui|non)(?:,[^,]*){4},[A-Z_]+,(\d+),/.exec(ligne)?.[1]).toBe(String(essais))
  })
})

test('chaque contre-cas a été exécuté dans sa version actuelle', () => {
  const releves = lireRejeu().contre_cas
  expect(releves.map((e) => e.contre_cas)).toEqual(readdirSync(join(import.meta.dir, 'contre-cas')).sort())
  for (const e of releves) {
    const cas = lire(`contre-cas/${e.contre_cas}`)
    expect(sha256Hex(cas)).toBe(e.sha256_contre_cas ?? '')
    expect(e.essais.split(' ')).toContain(/^champ d'application ([^\s:]+):/m.exec(cas)?.[1] ?? '')
  }
})

test('un essai déclaré ne vaut pas un essai exécuté', () => {
  const source = "#[test]\ndéclaration champ d'application Essai:\n"
  const rapport = (scopes: { scope_name: string; success: boolean }[]): RapportClerk => ({
    'test-results': [{ file: '/work/a_b/c-d.catala_fr', tests: { scopes } }],
  })
  const fichier = 'corpus/a-b/c-d.catala_fr'
  expect(essaisReussis(rapport([{ scope_name: 'Essai', success: true }]), fichier, source)).toEqual(['Essai'])
  expect(() => essaisReussis(rapport([]), fichier, source)).toThrow('1 essai(s) déclaré(s), 0 exécuté(s)')
  expect(() => essaisReussis(rapport([{ scope_name: 'Essai', success: false }]), fichier, source)).toThrow(
    'échec',
  )

  const { lu } = lireTirage()
  const rejeu = lireRejeu()
  const releve = { fichier, sha256: sha256Hex(source), essais: 'Essai' }
  expect(essaisAttestes({ ...rejeu, tirage: [releve] }, lu, fichier, source)).toBe(1)
  expect(() => essaisAttestes({ ...rejeu, tirage: [] }, lu, fichier, source)).toThrow('aucun rejeu')
  expect(() => essaisAttestes({ ...rejeu, tirage: [releve] }, lu, fichier, `${source} `)).toThrow(
    'autre version',
  )
  expect(() => essaisAttestes({ ...rejeu, sha256_tirage: '' }, lu, fichier, source)).toThrow('tirage')
})
