import { expect, test } from 'bun:test'
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '../packages/core/src/legi.ts'

function git(cwd: string, ...args: string[]) {
  const result = Bun.spawnSync(['git', ...args], { cwd })
  if (result.exitCode !== 0) throw new Error(result.stderr.toString())
  return result.stdout.toString().trim()
}

function commit(dir: string) {
  git(dir, 'add', 'corpus')
  git(dir, '-c', 'user.name=Tests', '-c', 'user.email=tests@example.invalid', 'commit', '-qm', 'Fixture')
  return git(dir, 'rev-parse', 'HEAD')
}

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
    git(dir, 'init', '-q')
    const base = commit(dir)
    const result = Bun.spawnSync(
      [process.execPath, join(import.meta.dir, 'check-corpus-pr.ts'), '--base', base],
      { cwd: dir },
    )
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

test('le contrôle global accepte le contrat N1 en attente et refuse N2 avant approbation ou à signature divergente', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bdl-interface-migration-'))
  try {
    git(dir, 'init', '-q')
    const corpus = join(dir, 'corpus')
    mkdirSync(join(corpus, 'analyses'), { recursive: true })
    const id = 'LEGIARTI000000000001'
    const v1 = join(corpus, 'analyses', `${id}.md`)
    const v2 = join(corpus, 'analyses', `${id}.v2.md`)
    const catala = join(corpus, 'a.catala_fr')
    mkdirSync(join(corpus, 'oracles'))
    const oracle = join(corpus, 'oracles', 'a.yaml')
    const writeOracle = (version: number, assertion = true, input: boolean | null = null) =>
      writeFileSync(
        oracle,
        JSON.stringify([
          {
            id: 'meme-cas',
            interface: `Exemple@v${version}`,
            source: {
              kind: 'brochure_officielle',
              ref: 'Source fictive pour tester le raccordement du validateur',
              retrieved: '2026-01-01',
              legal_units: [`${id}@2026-01-01`],
            },
            author: { handle: 'test', family: 'openai', role: 'oracle' },
            blind_to: ['a.catala_fr'],
            inputs: version === 1 ? { x: 1 } : { x: 1, nouveau: input },
            expected: { valide: assertion },
          },
        ]),
      )
    const declaration = (type: string) =>
      `déclaration champ d'application Exemple:\n  entrée x contenu ${type}${type === 'décimal' ? '\n  entrée nouveau contenu optionnel de booléen' : ''}\n  résultat valide contenu booléen`
    const sheet = (version: number, type: string) =>
      `SHA-256 \`${sha256Hex('Exemple')}\`\n\n> Exemple\n\n## Interface proposée\n\n\`Exemple@v${version}\`\n\n\`\`\`catala\n${declaration(type)}\n\`\`\`\n`
    const translation = (version: number, type: string) =>
      [
        `#### Article exemple|${id}`,
        '',
        'Exemple',
        '',
        `Interface \`Exemple@v${version}\``,
        '',
        '```catala',
        declaration(type),
        "champ d'application Exemple:",
        '  définition valide égal à vrai',
        '#[test]',
        "déclaration champ d'application TestExemple:",
        '  interne resultat contenu Exemple',
        "champ d'application TestExemple:",
        '  assertion vrai',
        '```',
      ].join('\n')
    const check = (base: string) =>
      Bun.spawnSync([process.execPath, join(import.meta.dir, 'check-corpus-pr.ts'), '--base', base], {
        cwd: dir,
      })

    writeFileSync(v1, sheet(1, 'entier'))
    writeFileSync(catala, translation(1, 'entier'))
    writeOracle(1)
    const first = commit(dir)
    expect(check(first).exitCode).toBe(0)

    writeFileSync(v2, sheet(2, 'décimal'))
    writeFileSync(v2, sheet(1, 'décimal'))
    expect(check(first).stderr.toString()).toContain(
      'la version déclarée dans la fiche doit correspondre à son nom',
    )
    writeFileSync(v2, sheet(2, 'décimal'))
    const n1Only = check(first)
    expect(n1Only.exitCode).toBe(0)
    expect(n1Only.stdout.toString()).toContain('N1 EN ATTENTE DE N2')

    writeFileSync(v1, sheet(1, 'entier') + '\nModification de la fiche.')
    expect(check(first).stderr.toString()).toContain('fiche historique épinglée')
    writeFileSync(v1, sheet(1, 'entier'))

    writeFileSync(catala, translation(2, 'décimal'))
    expect(check(first).stderr.toString()).toContain('Déposer la fiche séparément')
    writeFileSync(catala, translation(1, 'entier'))

    // Une fiche v2 peut conclure que l'article ne calcule rien, sauf si une traduction en dépend déjà.
    const autre = 'LEGIARTI000000000002'
    const sansCalcul = (article: string) =>
      writeFileSync(
        join(corpus, 'analyses', `${article}.v2.md`),
        `SHA-256 \`${sha256Hex('Exemple')}\`\n\n> Exemple\n\n## Classement\n\n- hors périmètre : simple renvoi.\n`,
      )
    writeFileSync(
      join(corpus, 'analyses', `${autre}.md`),
      sheet(1, 'entier').replaceAll('Exemple@', 'Autre@'),
    )
    sansCalcul(autre)
    expect(check(first).exitCode).toBe(0)
    for (const suffixe of ['v0', 'v1', 'v02']) {
      const invalide = join(corpus, 'analyses', `${autre}.${suffixe}.md`)
      copyFileSync(join(corpus, 'analyses', `${autre}.v2.md`), invalide)
      expect(check(first).stderr.toString()).toContain('une nouvelle version de fiche se nomme')
      rmSync(invalide)
    }
    rmSync(join(corpus, 'analyses', `${autre}.md`))
    rmSync(join(corpus, 'analyses', `${autre}.v2.md`))
    sansCalcul(id)
    expect(check(first).stderr.toString()).toContain('doit déclarer son interface')
    // La v3 rétablit le calcul : la v2 hors périmètre, historique, n'a pas à recevoir de déclaration.
    const v3 = join(corpus, 'analyses', `${id}.v3.md`)
    writeFileSync(v3, sheet(3, 'décimal'))
    expect(check(first).stderr.toString()).not.toContain('doit déclarer son interface')
    rmSync(v3)
    writeFileSync(v2, sheet(2, 'décimal'))
    const second = commit(dir)

    writeFileSync(catala, translation(1, 'entier') + '\nChangement sur le vieux contrat.')
    expect(check(second).stderr.toString()).toContain('pas la dernière interface')
    writeFileSync(catala, translation(2, 'entier'))
    expect(check(second).stderr.toString()).toContain('diffère de la déclaration figée')
    writeFileSync(catala, translation(2, 'décimal'))
    expect(check(second).stderr.toString()).toContain('N3 ORACLE INTERFACE')
    writeOracle(2, false)
    expect(check(second).stderr.toString()).toContain('provenance, source et attendus')
    writeOracle(2, true, false)
    expect(check(second).stderr.toString()).toContain('faits non préservés (nouveau)')
    writeOracle(2)
    const migrated = check(second)
    expect(migrated.exitCode).toBe(0)
    expect(migrated.stdout.toString()).not.toContain('N1 EN ATTENTE DE N2')

    const third = commit(dir)
    writeFileSync(catala, translation(1, 'entier'))
    expect(check(third).stderr.toString()).toContain('pas la dernière interface')
    rmSync(v2)
    expect(check(third).stderr.toString()).toContain('retrait de la dernière fiche')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 30_000)

test('les blocs catala-metadata portent l’interface d’un module et n’échappent à aucun contrôle', () => {
  const dir = mkdtempSync(join(tmpdir(), 'bdl-metadata-'))
  try {
    const corpus = join(dir, 'corpus')
    mkdirSync(join(corpus, 'analyses'), { recursive: true })
    const id = 'LEGIARTI000000000001'
    const declaration = "déclaration champ d'application Exemple:\n  entrée x contenu entier"
    writeFileSync(
      join(corpus, 'analyses', `${id}.md`),
      [
        `SHA-256 \`${sha256Hex('Exemple')}\``,
        '> Exemple',
        '## Interface proposée',
        '`Exemple@v1`',
        '```catala',
        declaration,
        '```',
      ].join('\n'),
    )
    const ecrire = (metadata: string) =>
      writeFileSync(
        join(corpus, 'module.catala_fr'),
        [
          '> Module Module',
          'Interface `Exemple@v1`.',
          '```catala-metadata',
          metadata,
          '```',
          `#### Article exemple|${id}`,
          'Exemple',
          '```catala',
          "champ d'application Exemple:",
          '  assertion x >= x',
          '#[test]',
          "déclaration champ d'application TestExemple:",
          "  cas champ d'application Exemple",
          "champ d'application TestExemple:",
          '  définition cas.x égal à 1',
          '  assertion cas.x = 1',
          '```',
        ].join('\n'),
      )
    ecrire(declaration)
    git(dir, 'init', '-q')
    let base = commit(dir)
    const controler = () =>
      Bun.spawnSync([process.execPath, join(import.meta.dir, 'check-corpus-pr.ts'), '--base', base], {
        cwd: dir,
      })
    const bon = controler()
    expect([bon.exitCode, bon.stderr.toString()]).toEqual([0, ''])
    // Un type de même nom : permis entre deux modules, refusé avec un fichier ordinaire.
    const autreId = 'LEGIARTI000000000002'
    writeFileSync(
      join(corpus, 'analyses', `${autreId}.md`),
      [
        `SHA-256 \`${sha256Hex('Exemple')}\``,
        '> Exemple',
        '## Interface proposée',
        '`Exemple@v1`',
        '```catala',
        declaration,
        '```',
      ].join('\n'),
    )
    base = commit(dir)
    const voisin = (tete: string, publicBloc: boolean) =>
      writeFileSync(
        join(corpus, 'voisin.catala_fr'),
        [
          tete,
          'Interface `Exemple@v1`.',
          publicBloc ? '```catala-metadata' : '```catala',
          declaration,
          '```',
          `#### Article voisin|${autreId}`,
          'Exemple',
          '```catala',
          "champ d'application Exemple:",
          '  assertion x >= x',
          '#[test]',
          "déclaration champ d'application TestExemple:",
          "  cas champ d'application Exemple",
          "champ d'application TestExemple:",
          '  définition cas.x égal à 1',
          '  assertion cas.x = 1',
          '```',
        ].join('\n'),
      )
    voisin('> Module Voisin', true)
    const deuxModules = controler()
    expect([deuxModules.exitCode, deuxModules.stderr.toString()]).toEqual([0, ''])
    voisin('> Module Module', true)
    expect(controler().stderr.toString()).toContain('Module "Module" déjà défini')
    voisin('> Module Voisin', false)
    expect(controler().stderr.toString()).toContain('interface figée publique')
    voisin('```text\n> Module Voisin\n```', false)
    expect(controler().stderr.toString()).toContain('DOUBLON')
    voisin('', false)
    expect(controler().stderr.toString()).toContain('DOUBLON')
    rmSync(join(corpus, 'voisin.catala_fr'))
    ecrire(declaration.replace('entier', 'argent'))
    expect(controler().stderr.toString()).toContain('diffère de la déclaration figée')
    ecrire(`${declaration}\nchamp d'application Exemple:\n  assertion x >= 42`)
    expect(controler().stderr.toString()).toContain('constante sans citation')
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
