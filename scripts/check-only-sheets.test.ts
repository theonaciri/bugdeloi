import { expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

const script = join(import.meta.dir, 'check-only-sheets.sh')
const fiche = 'corpus/analyses/LEGIARTI000000000001.md'

/** Dépôt où `avant` est la base, puis `apres` le commit contrôlé. `null` supprime le fichier. */
function essai(avant: Record<string, string>, apres: Record<string, string | null>): boolean {
  const depot = mkdtempSync(join(tmpdir(), 'bdl-fiches-'))
  const git = (...args: string[]) => {
    const r = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: depot })
    if (!r.success) throw new Error(r.stderr.toString())
  }
  const ecrire = (fichiers: Record<string, string | null>) => {
    for (const [nom, texte] of Object.entries(fichiers)) {
      const chemin = join(depot, nom)
      if (texte === null) rmSync(chemin)
      else {
        mkdirSync(dirname(chemin), { recursive: true })
        writeFileSync(chemin, texte)
      }
    }
    git('add', '-A')
    git('commit', '--quiet', '--allow-empty', '-m', 'essai')
  }
  try {
    git('init', '--quiet', '-b', 'main')
    ecrire({ lisezmoi: 'x', ...avant })
    ecrire(apres)
    return Bun.spawnSync(['bash', script, 'HEAD^1'], { cwd: depot }).success
  } finally {
    rmSync(depot, { recursive: true, force: true })
  }
}

test('seules des fiches nouvelles dispensent du contrôle complet', () => {
  expect(essai({}, { [fiche]: 'a', [fiche.replace('.md', '.v2.md')]: 'b' })).toBe(true)
  expect(essai({ [fiche]: 'a' }, { [fiche]: 'b' })).toBe(false)
  expect(essai({ [fiche]: 'a' }, { [fiche]: null })).toBe(false)
  // Renommer une fiche en supprime une.
  expect(essai({ [fiche]: 'a' }, { [fiche]: null, [fiche.replace('01.md', '02.md')]: 'a' })).toBe(false)
  expect(essai({}, { [fiche]: 'a', 'corpus/ct/article_l1.catala_fr': 'b' })).toBe(false)
  expect(essai({}, { [fiche]: 'a', 'scripts/check-sheets.ts': 'b' })).toBe(false)
  expect(essai({}, { [`x/${fiche}`]: 'a' })).toBe(false)
  expect(essai({}, { 'corpus/analyses/LEGIARTI000000000001.md.sh': 'a' })).toBe(false)
  expect(essai({}, {})).toBe(false)
})
