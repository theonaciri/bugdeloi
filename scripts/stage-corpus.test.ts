import { expect, test } from 'bun:test'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { runOracleChecks } from './check-oracles.ts'
import { echecEssais, lotsParDossiers, withStagedCorpus } from './stage-corpus.ts'

test('copie restreinte : dossiers demandés, modules et inclusions, tirets renommés', async () => {
  const source = mkdtempSync(join(tmpdir(), 'corpus-source-'))
  const fichiers = {
    'clerk.toml': 'include_dirs = ["a-b"]\n',
    'interfaces/m.catala_fr': '> Module M\n',
    'a-b/c/y.catala_fr': '> Inclusion: ../../d/e-f/x.catala_fr\n',
    'a-b/c/voisin.catala_fr': 'voisin\n',
    'a-b/c/plus-bas/z.catala_fr': 'non demandé\n',
    'd/e-f/x.catala_fr': 'inclus\n',
    'ailleurs/w.catala_fr': 'non demandé\n',
  }
  try {
    for (const [nom, contenu] of Object.entries(fichiers)) {
      mkdirSync(dirname(join(source, nom)), { recursive: true })
      writeFileSync(join(source, nom), contenu)
    }
    await withStagedCorpus(
      source,
      async (copie) => {
        const present = (nom: string) => existsSync(join(copie, nom))
        expect(present('a_b/c/y.catala_fr')).toBe(true)
        expect(present('a_b/c/voisin.catala_fr')).toBe(true)
        expect(present('d/e_f/x.catala_fr')).toBe(true)
        expect(present('interfaces/m.catala_fr')).toBe(true)
        expect(present('a_b/c/plus_bas')).toBe(false)
        expect(present('ailleurs')).toBe(false)
        const projet = Bun.TOML.parse(readFileSync(join(copie, 'clerk.toml'), 'utf8')) as {
          project: { include_dirs: string[] }
        }
        expect(projet.project.include_dirs.toSorted()).toEqual(['a_b/c', 'd/e_f', 'interfaces'])
      },
      ['a-b/c/y.catala_fr'],
    )
    const absent = withStagedCorpus(source, async () => {}, ['a-b/c/absent.catala_fr'])
    await expect(absent).rejects.toThrow('Fichier absent du corpus')
  } finally {
    rmSync(source, { recursive: true, force: true })
  }
})

test('lots : aucun fichier perdu, jamais plus de dossiers que le maximum', () => {
  const files = ['c/1', 'a/1', 'b/1', 'a/2', 'c/2', 'd/1']
  const lots = lotsParDossiers(files, 2)
  expect(lots).toEqual([
    ['a/1', 'a/2', 'b/1'],
    ['c/1', 'c/2', 'd/1'],
  ])
  expect(lots.flat().toSorted()).toEqual(files.toSorted())
  expect(lotsParDossiers([], 2)).toEqual([])
})

test('un lot sans essai n’est pas une réussite, sauf s’il ne contient que des interfaces', () => {
  const run = (exitCode: number, stdout: string, stderr = '') => ({ exitCode, stdout, stderr })
  const [passe, rien] = ['ALL TESTS PASSED', 'NO TESTS WERE RUN']
  expect(echecEssais(['ct/a.catala_fr'], run(0, passe))).toBeNull()
  expect(echecEssais(['ct/a.catala_fr'], run(0, '', passe))).toBeNull()
  expect(echecEssais(['ct/a.catala_fr'], run(0, rien))).toContain('aucun essai')
  expect(echecEssais(['interfaces/m.catala_fr'], run(0, rien))).toBeNull()
  expect(echecEssais(['interfaces/m.catala_fr', 'ct/a.catala_fr'], run(0, rien))).toContain('aucun essai')
  expect(echecEssais([], run(0, rien))).toContain('aucun essai')
  // Un échec reste un échec, même si un autre essai a réussi ou si le lot ne contient que des interfaces.
  expect(echecEssais(['ct/a.catala_fr'], run(1, passe))).toContain('code 1')
  expect(echecEssais(['interfaces/m.catala_fr'], run(1, rien))).toContain('code 1')
})

// Le contrôle des oracles a échoué sans bruit en production du 26 au 29/12/2026 : il montait tout le corpus.
test('oracles : la copie reste sous la limite de dossiers de clerk', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bugdeloi-oracles-limite-'))
  try {
    const { ok, generatedFiles = [] } = await runOracleChecks(join(import.meta.dir, '../corpus'), dir)
    expect(ok).toBe(true)
    const dossiers = (racine: string) =>
      readdirSync(racine, { recursive: true, withFileTypes: true }).filter((e) => e.isDirectory()).length
    await withStagedCorpus(dir, async (copie) => expect(dossiers(copie)).toBeLessThan(500), generatedFiles)
    expect(dossiers(dir)).toBeGreaterThan(500)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 60_000)
