import { afterAll, expect, test } from 'bun:test'
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { assertSameProvenance, replaceTogether } from './run-n4.ts'

const dir = mkdtempSync(join(tmpdir(), 'bugdeloi-run-n4-'))
afterAll(() => rmSync(dir, { recursive: true, force: true }))

function pair() {
  const paths = [join(dir, 'a.json'), join(dir, 'b.json')] as const
  for (const path of paths) {
    rmSync(path, { force: true })
    writeFileSync(path, 'avant')
  }
  const files: [string, string][] = paths.map((path) => [path, 'après'])
  return { paths, files, read: () => paths.map((path) => readFileSync(path, 'utf8')) }
}

test('les deux rapports sont remplacés ensemble', () => {
  const { files, read } = pair()
  replaceTogether(files, () => {})
  expect(read()).toEqual(['après', 'après'])
})

test('un dossier refusé remet les deux rapports', () => {
  const { files, read } = pair()
  const refuse = () => {
    throw new Error('refusé')
  }
  expect(() => replaceTogether(files, refuse)).toThrow('refusé')
  expect(read()).toEqual(['avant', 'avant'])
})

// root écrit malgré les droits : le cas ne peut pas être reproduit.
test.skipIf(process.getuid?.() === 0)('une écriture impossible remet le premier rapport', () => {
  const { paths, files, read } = pair()
  chmodSync(paths[1], 0o444)
  expect(() => replaceTogether(files, () => {})).toThrow()
  expect(read()).toEqual(['avant', 'avant'])
})

test('un rejeu garde les familles du dossier', () => {
  const families = 'translation_family: anthropic\nreference_family: openai\n'
  expect(() => assertSameProvenance(`id: x\n${families}`, families)).not.toThrow()
  expect(() => assertSameProvenance('id: x\n', '')).not.toThrow()
  expect(() => assertSameProvenance(`id: x\n${families}`, families.replace('openai', 'anthropic'))).toThrow(
    'diffèrent',
  )
  expect(() => assertSameProvenance('id: x\n', families)).toThrow('diffèrent')
  expect(() => assertSameProvenance(`id: x\n${families}`, '')).toThrow('diffèrent')
})
