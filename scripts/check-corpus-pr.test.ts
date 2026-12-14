import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '../packages/core/src/legi.ts'

test('un passage refuse tous les fichiers fautifs et rapporte aussi les erreurs après la première constante', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bdl-diagnostics-'))
  try {
    const corpus = join(dir, 'corpus')
    mkdirSync(join(corpus, 'analyses'), { recursive: true })
    const id = 'LEGIARTI000000000001'
    const declaration = "déclaration champ d'application Exemple:\n  entrée x contenu entier"
    const sheet = (v: number) =>
      [
        'SHA-256 `' + sha256Hex('Exemple') + '`',
        '> Exemple',
        '## Interface proposée',
        '`Exemple@v' + v + '`',
        '```catala',
        declaration,
        '```',
      ].join('\n')
    for (const v of [1, 2, 10])
      writeFileSync(join(corpus, 'analyses', id + (v === 1 ? '' : '.v' + v) + '.md'), sheet(v))
    writeFileSync(
      join(corpus, 'a.catala_fr'),
      [
        '#### Article exemple|' + id,
        'Exemple',
        '```catala',
        '# Interface `Exemple@v10`',
        declaration,
        "champ d'application Exemple:",
        '  assertion x >= 42',
        '```',
      ].join('\n'),
    )
    writeFileSync(join(corpus, 'b.catala_fr'), 'Fichier sans titre')
    const result = Bun.spawnSync([process.execPath, join(import.meta.dir, 'check-corpus-pr.ts')], {
      cwd: dir,
    })
    const errors = result.stderr.toString()
    expect(result.exitCode).toBe(1)
    expect(errors).toContain('a.catala_fr : constante sans citation')
    expect(errors).toContain("l'interface figée est Exemple@v10")
    expect(errors).toContain('En-tête LEGIARTI introuvable dans b.catala_fr')
    expect(errors).toContain('2 fichiers Catala examinés')
    expect(result.stdout.toString()).not.toContain('[OK]')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
