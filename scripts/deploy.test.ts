import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'

test('seuls le corpus et la documentation attendent, et pas plus d’une demi-heure', () => {
  const d = mkdtempSync(join(tmpdir(), 'bdl-deploy-'))
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: d })
    if (!r.success) throw new Error(r.stderr.toString())
    return r.stdout.toString().trim()
  }
  const commit = (fichier: string) => {
    mkdirSync(dirname(join(d, fichier)), { recursive: true })
    writeFileSync(join(d, fichier), `${Math.random()}`)
    git('add', '-A')
    git('commit', '-qm', fichier)
    return git('rev-parse', 'HEAD')
  }
  const attend = (service: string, nouvelle: string, age: number) =>
    Bun.spawnSync(
      [
        'bash',
        '-c',
        'source "$1"; peut_attendre "$2" "$3" "$4" "$5"',
        '-',
        resolve(import.meta.dir, 'deploy.sh'),
        d,
        service,
        nouvelle,
        `${age}`,
      ],
      { env: { PATH: process.env.PATH ?? '', HOME: d } },
    ).success
  try {
    git('init', '-q')
    const base = commit('README.md')
    const corpus = commit('corpus/a.md')
    const docs = commit('docs/b.md')
    const code = commit('apps/web/x.ts')
    expect(attend(base, corpus, 60)).toBe(true)
    expect(attend(base, docs, 60)).toBe(true)
    expect(attend(base, docs, 1800)).toBe(false)
    expect(attend(base, code, 60)).toBe(false)
    // Rien de neuf, retour en arrière ou horloge décalée : le circuit normal décide.
    expect(attend(docs, docs, 60)).toBe(false)
    expect(attend(docs, base, 60)).toBe(false)
    expect(attend(base, docs, -5)).toBe(false)
  } finally {
    rmSync(d, { recursive: true, force: true })
  }
})
