import { expect, test } from 'bun:test'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import contexte from './contexte.json'
import facts from './fact-check.json'
import programme from './programme.json'
import { publierFiche } from './publication.ts'
import fixtures from './scenarios/fixtures.json'
import quotient from './scenarios/quotient.json'
import results from './scenarios/results.json'

const isHttp = (url: string) => new URL(url).protocol === 'https:'
const validIds = (items: { id: string }[]) =>
  new Set(items.map((item) => item.id)).size === items.length &&
  items.every((item) => /^[a-z0-9-]+$/.test(item.id))

test('l’inventaire et les cas ont des identifiants stables et des sources', () => {
  expect(validIds(programme.items)).toBe(true)
  expect(validIds(facts.items)).toBe(true)
  expect(programme.snapshot).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  for (const item of [...programme.items, ...facts.items]) {
    expect(item.sources.length, item.id).toBeGreaterThan(0)
    expect(
      item.sources.every((source) => isHttp(source.url)),
      item.id,
    ).toBe(true)
  }
})

test('chaque montant présenté appartient à un cas et l’écart a le signe annoncé', () => {
  expect(validIds([...results.scenarios, quotient])).toBe(true)
  for (const scenario of [...results.scenarios, quotient]) {
    expect(validIds(scenario.cases), scenario.id).toBe(true)
    expect(scenario.cases.length, scenario.id).toBeGreaterThan(1)
    expect(
      scenario.sources.every((source) => isHttp(source.url)),
      scenario.id,
    ).toBe(true)
    for (const row of scenario.cases) {
      expect(Number.isFinite(row.reference) && row.reference >= 0, row.id).toBe(true)
      expect(Number.isFinite(row.proposal) && row.proposal >= 0, row.id).toBe(true)
      expect(Math.round((row.reference - row.proposal) * 100), row.id).toBe(Math.round(row.difference * 100))
    }
  }
})

test('les statistiques observées ne sont pas agrégées aux cas fictifs', () => {
  for (const item of contexte) {
    expect(results.scenarios.some((scenario) => item.scenarioId === scenario.id)).toBe(true)
    expect(item.year).toBeLessThan(results.referenceYear)
    expect(isHttp(item.url)).toBe(true)
  }
})

const empreinte = (url: URL) => createHash('sha256').update(readFileSync(url)).digest('hex')

function canonique(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonique).join(',')}]`
  if (value !== null && typeof value === 'object') {
    return `{${Object.entries(value)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonique(v)}`)
      .join(',')}}`
  }
  return JSON.stringify(value)
}

test('les résultats affichés correspondent aux modèles et profils épinglés', () => {
  expect(empreinte(new URL('./scenarios/modeles.catala_fr', import.meta.url))).toBe(
    results.provenance.modelSha256,
  )
  expect(empreinte(new URL('./scenarios/quotient.catala_fr', import.meta.url))).toBe(
    quotient.provenance.modelSha256,
  )
  expect(createHash('sha256').update(canonique(fixtures)).digest('hex')).toBe(
    results.provenance.fixturesSha256,
  )
})

test('une conclusion non relue ne sort pas du dossier de travail', () => {
  expect(facts.relecture.sourcePdfSha256).toBe(facts.sourcePdf.sha256)
  for (const item of facts.items) {
    expect(['lecture_limitee', 'a_completer']).toContain(item.relecture.statut)
    expect(item.relecture.note.length).toBeGreaterThan(10)
    const publique = publierFiche(item)
    if (item.relecture.statut === 'a_completer') {
      expect(publique.verdict).toBe('a_completer')
      expect(publique.reasoning).toEqual([])
      expect(publique.sources.every((source) => source.kind === 'claim')).toBe(true)
    } else {
      expect(publique.verdict).toBe(item.verdict)
    }
  }
})

test('les références identifiées pointent vers la même unité LEGI que leur lien', () => {
  for (const item of facts.items) {
    for (const source of item.sources) {
      if ('articleId' in source) expect(source.url).toContain(source.articleId as string)
    }
  }
})
