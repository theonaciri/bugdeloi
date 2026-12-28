import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { corpusSnapshot } from './check-corpus-cache.ts'

const corpusKey = (dir: string) => corpusSnapshot(dir)?.key ?? null

test('la clé suit les contenus, les chemins et les contrôles, sans suivre les liens', () => {
  const dir = mkdtempSync(join(tmpdir(), 'corpus-key-'))
  try {
    for (const folder of ['scripts', 'packages/core/src', 'corpus/analyses'])
      mkdirSync(join(dir, folder), { recursive: true })
    for (const path of [
      'scripts/check-corpus-pr.ts',
      'scripts/check-corpus-cache.ts',
      'scripts/corpus-interface-migration.ts',
      'scripts/corpus-oracle-rebinding.ts',
      'scripts/corpus-sheet.ts',
      'scripts/catala-test-assertions.ts',
      'scripts/check-inputs.ts',
      'packages/core/src/legi.ts',
      'packages/core/src/oracles.ts',
      'corpus/analyses/a.md',
    ])
      writeFileSync(join(dir, path), 'a')
    const initial = corpusKey(dir)
    expect(initial).toBeTruthy()
    const sheet = join(dir, 'corpus/analyses/LEGIARTI000006302202.md')
    writeFileSync(sheet, 'a')
    expect(corpusKey(dir)).toBe(initial)
    const translation = join(dir, 'corpus/a.catala_fr')
    writeFileSync(translation, '# Article |LEGIARTI000006302202')
    const snapshot = corpusSnapshot(dir)
    const referenced = snapshot?.key
    const transient = join(dir, 'corpus/transient.ts')
    writeFileSync(transient, '')
    writeFileSync(sheet, 'modification temporaire')
    expect(snapshot?.read('corpus/analyses/LEGIARTI000006302202.md')).toBe('a')
    expect(snapshot?.scan('**/*.ts')).toEqual([])
    expect(() => snapshot?.read('corpus/transient.ts')).toThrow('absent')
    rmSync(transient)
    writeFileSync(sheet, 'a')
    expect(corpusKey(dir)).toBe(referenced)
    writeFileSync(sheet, 'b')
    expect(corpusKey(dir)).not.toBe(referenced)
    rmSync(translation)
    rmSync(sheet)
    writeFileSync(join(dir, 'corpus/analyses/a.md'), 'b')
    expect(corpusKey(dir)).not.toBe(initial)
    writeFileSync(join(dir, 'corpus/analyses/a.md'), 'a')
    expect(corpusKey(dir)).toBe(initial)
    const checked = join(dir, 'corpus/analyses/a.md')
    chmodSync(checked, 0o755)
    expect(corpusKey(dir)).not.toBe(initial)
    chmodSync(checked, 0o644)
    expect(corpusKey(dir)).toBe(initial)
    writeFileSync(join(dir, 'corpus/x.ts'), '')
    expect(corpusKey(dir)).not.toBe(initial)
    rmSync(join(dir, 'corpus/x.ts'))
    writeFileSync(join(dir, 'scripts/corpus-sheet.ts'), 'b')
    expect(corpusKey(dir)).not.toBe(initial)
    symlinkSync('analyses/a.md', join(dir, 'corpus/link'))
    expect(corpusKey(dir)).toBeNull()
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
