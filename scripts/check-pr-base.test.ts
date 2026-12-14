import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { changedSheets } from './check-sheets.ts'

test('N1 isole les fiches de la PR dans une fusion peu profonde après avance de main', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'bdl-n1-'))
  const git = (...args: string[]) => {
    const run = Bun.spawnSync(
      [
        'git',
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.org',
        '-c',
        'commit.gpgsign=false',
        ...args,
      ],
      { cwd },
    )
    if (run.exitCode !== 0) throw new Error(run.stderr.toString())
    return run.stdout.toString().trim()
  }
  const baseFor = (head: string) =>
    Bun.spawnSync(['bash', join(import.meta.dir, 'check-pr-base.sh'), head], { cwd })
  try {
    git('init', '-b', 'main')
    const path = 'corpus/analyses/LEGIARTI000000000001.md'
    const add = 'corpus/analyses/LEGIARTI000000000002.md'
    const unrelated = 'corpus/analyses/LEGIARTI000000000003.md'
    mkdirSync(join(cwd, 'corpus/analyses'), { recursive: true })
    writeFileSync(join(cwd, path), 'avant')
    git('add', '.')
    git('commit', '-m', 'base initiale')
    git('switch', '-c', 'pr')
    writeFileSync(join(cwd, path), 'après')
    writeFileSync(join(cwd, add), 'ajout')
    git('add', '.')
    git('commit', '-m', 'deux fiches')
    const head = git('rev-parse', 'HEAD')
    git('switch', 'main')
    writeFileSync(join(cwd, unrelated), 'autre PR')
    git('add', '.')
    git('commit', '-m', 'avance de main')
    const base = git('rev-parse', 'HEAD')
    expect(baseFor(head).exitCode).toBe(2)
    git('merge', '--no-ff', '-m', 'fusion', 'pr')
    writeFileSync(join(cwd, '.git/shallow'), [base, head, ''].join('\n'))
    expect(baseFor(base).exitCode).toBe(2)
    const result = baseFor(head)
    expect(result.exitCode).toBe(0)
    const ref = result.stdout.toString().trim()
    expect(ref).toBe(base)
    expect(
      changedSheets(git('diff', '--name-status', '-z', '--no-renames', ref, 'HEAD', '--', 'corpus/analyses')),
    ).toEqual([
      { status: 'M', path },
      { status: 'A', path: add },
    ])
  } finally {
    rmSync(cwd, { recursive: true, force: true })
  }
})
