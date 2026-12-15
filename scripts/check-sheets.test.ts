import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { normalizeLegalText, sha256Hex } from '../packages/core/src/legi.ts'
import { changedSheets, explicitSheetStatus, fetchRecord, fetchRecords, sheetErrors } from './check-sheets.ts'
import { boundsVersion, sheetHints } from './corpus-sheet.ts'
import { signatures, template, trialErrors } from './sheet-try.ts'

const text = 'Texte fictif du test : 12, 13.'
const hash = sha256Hex(normalizeLegalText(text))
const record = { textSha256: hash, dateDebut: '2020-01-01' }
const path = 'corpus/analyses/LEGIARTI000000000001.md'
const sheet = (quote = `> ${text}`, block = '```catala\n  entrée montant contenu argent\n```') =>
  `# Article\n\nSource, version du 2020-01-01.\n\nEmpreinte normalisée SHA-256 \`${hash}\`.\n\n${quote}\n\n## Interface proposée\n\n${block}\n`

describe('contrôle des fiches', () => {
  test('accepte une fiche fidèle à LEGI', () => {
    expect(sheetErrors(path, sheet(), record, true)).toEqual([])
  })

  test('refuse un texte que son empreinte ne couvre pas, ou entouré d’un bloc de code', () => {
    expect(sheetErrors(path, sheet('> Autre texte.'), record, false)).toHaveLength(1)
    expect(sheetErrors(path, sheet(`> \`\`\`text\n> ${text}\n> \`\`\``), record, false)).toHaveLength(1)
  })

  test('refuse un texte cohérent avec lui-même mais différent de LEGI', () => {
    const other = { ...record, textSha256: '0'.repeat(64) }
    expect(sheetErrors(path, sheet(), other, false)[0]).toContain('diffère de LEGI')
    expect(sheetErrors(path, sheet(), null, false)[0]).toContain('inconnu')
  })

  test('refuse une autre date de version', () => {
    const later = { ...record, dateDebut: '2021-01-01' }
    expect(sheetErrors(path, sheet(), later, false)[0]).toContain('2021-01-01')
  })

  test('exige le bloc d’interface d’une fiche nouvelle, pas d’une ancienne', () => {
    const prose = sheet(undefined, '- montant')
    expect(sheetErrors(path, prose, record, true)).toHaveLength(1)
    expect(sheetErrors(path, prose, record, false)).toEqual([])
  })

  test('refuse un mot réservé dans l’interface', () => {
    const block = '```catala\n  entrée jour contenu date\n```'
    expect(sheetErrors(path, sheet(undefined, block), record, true)[0]).toContain('réservé')
  })

  test('accepte « version applicable du » dans l’en-tête', () => {
    const applicable = sheet().replace(
      'version du 2020-01-01.',
      'version applicable du 2020-01-01 inclus au 2027-01-01 exclu.',
    )
    expect(sheetErrors(path, applicable, record, true)).toEqual([])
  })

  test('n’exige pas de bloc catala pour une fiche hors périmètre ou à préciser', () => {
    const horsPerimetre = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Alinéa unique, hors périmètre : renvoi à un arrêté, non  **calculable** et laissé à l’appréciation de l’organe.\n`
    expect(sheetErrors(path, horsPerimetre, record, true)).toEqual([])
    const aPreciser = `${sheet(undefined, 'Découpage à préciser.')}\n## Classement des alinéas\n\n- Alinéa unique, à préciser.\n`
    expect(sheetErrors(path, aPreciser, record, true)).toEqual([])
    // Une négation dans un paragraphe ne masque pas « Calculable » dans le paragraphe suivant.
    const mixteAcrossPara = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\nHors périmètre : réponse non\n\nCalculable : montant déterminé.\n`
    expect(sheetErrors(path, mixteAcrossPara, record, true)).toHaveLength(1)
    // Une négation en fin d'élément de liste ne masque pas « Calculable » sur l'élément suivant.
    const mixteAcrossList = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Hors périmètre : réponse oui/non\n- Calculable : montant déterminé.\n`
    expect(sheetErrors(path, mixteAcrossList, record, true)).toHaveLength(1)
    // `non-calculable` dans un même élément reste reconnu comme négation.
    const horsTirete = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Hors périmètre : disposition non-calculable.\n`
    expect(sheetErrors(path, horsTirete, record, true)).toEqual([])
    // Une entrée d'appréciation avec mise en forme Markdown exige aussi un bloc Catala.
    const boldAppreciation = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Hors périmètre : renvoi.\n- **Entrée** d’appréciation : résidence principale.\n`
    expect(sheetErrors(path, boldAppreciation, record, true)).toHaveLength(1)
    // Une entrée d'appréciation niée dit qu'il n'y en a pas : la fiche hors périmètre reste sans bloc.
    for (const negation of [
      'aucune entrée d’appréciation',
      "sans entrée d'appréciation",
      'pas d’entrée d’appréciation',
      'ni calcul ni entrée d’appréciation',
      'pas de **entrée** d’appréciation',
    ]) {
      const negated = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Alinéa unique, hors périmètre : ${negation}.\n`
      expect(sheetErrors(path, negated, record, true)).toEqual([])
    }
    // Une négation ailleurs dans la phrase ne masque pas une entrée d'appréciation annoncée.
    const annoncée = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Hors périmètre : aucun calcul, mais une entrée d’appréciation reçue.\n`
    expect(sheetErrors(path, annoncée, record, true)).toHaveLength(1)
    // Une entrée `appréciation_…` nommée exige toujours un bloc, même après une négation.
    const nommée = `${sheet(undefined, 'Aucune interface.')}\n## Classement des alinéas\n\n- Hors périmètre, sans entrée \`appréciation_résidence\`.\n`
    expect(sheetErrors(path, nommée, record, true)).toHaveLength(1)
  })

  test('signale une variante HorsChamp non décrite, une appréciation omise, une note LEGI non reproduite ou une v2 sans diff', () => {
    const enumBlock = [
      '```catala',
      'déclaration énumération TestÉtat:',
      '  -- Applicable',
      '  -- HorsChamp',
      "déclaration champ d'application Test:",
      '  entrée date_d_application contenu date',
      '  entrée appréciation_condition contenu booléen',
      '  résultat état_calculé contenu TestÉtat',
      '```',
    ].join('\n')
    const incomplete = `${sheet(undefined, enumBlock)}\n## Classement des dispositions\n\n- Alinéa unique, calculable selon la note LEGI.\n`
    const errs = sheetErrors('corpus/analyses/LEGIARTI000000000001.v2.md', incomplete, record, true)
    expect(errs.some((e) => e.includes('HorsChamp'))).toBe(true)
    expect(errs.some((e) => e.includes('appréciation_condition'))).toBe(true)
    expect(errs.some((e) => e.includes('Note LEGI'))).toBe(true)
    expect(errs.some((e) => e.includes('version précédente'))).toBe(true)

    const complete = `${sheet(undefined, enumBlock).replace('## Interface', '### Note LEGI\n\nTexte de la note.\n\n## Interface')}\n## Classement des dispositions\n\n- Alinéa unique, calculable avec qualification reçue en entrée ; hors champ sinon. Remplace la v1.\n`
    expect(sheetErrors('corpus/analyses/LEGIARTI000000000001.v2.md', complete, record, true)).toEqual([])
  })

  test('« aucune note LEGI » ne réclame pas de section, un renvoi à la note si', () => {
    const classified = (line: string) => `${sheet()}\n## Classement des alinéas\n\n- Calculable. ${line}\n`
    for (const line of ['Aucune note LEGI.', 'Article sans note LEGI.', 'Pas de note LEGI ici.'])
      expect(sheetErrors(path, classified(line), record, true)).toEqual([])
    expect(sheetErrors(path, classified('Voir la note LEGI.'), record, true)[0]).toContain('retire ces mots')
  })

  test('valide hors ligne sans appel réseau', () => {
    expect(sheetErrors(path, sheet(), undefined, true)).toEqual([])
    const badDate = sheet().replace('version du 2020-01-01.', 'sans date.')
    expect(sheetErrors(path, badDate, undefined, true)[0]).toContain('version du AAAA-MM-JJ')
  })

  test('arrête la lecture de « Classement » au prochain titre de niveau 2', () => {
    const horsThenNotes = [
      '# Article',
      '',
      'Source, version du 2020-01-01.',
      '',
      `Empreinte normalisée SHA-256 \`${hash}\`.`,
      '',
      `> ${text}`,
      '',
      '## Classement des alinéas',
      '',
      '- Alinéa unique, hors périmètre : disposition purement déclarative.',
      '',
      '## Remarques',
      '',
      'Non calculable en pratique.',
    ].join('\n')
    expect(sheetErrors(path, horsThenNotes, record, true)).toEqual([])

    const classementBeforeInterface = [
      '# Article',
      '',
      'Source, version du 2020-01-01.',
      '',
      `Empreinte normalisée SHA-256 \`${hash}\`.`,
      '',
      `> ${text}`,
      '',
      '## Classement des alinéas',
      '',
      '- Alinéa unique, calculable.',
      '',
      '## Interface proposée',
      '',
      '```catala',
      "déclaration champ d'application Test:",
      '  entrée date_d_application contenu date',
      '  entrée appréciation_condition contenu booléen',
      '  résultat ok contenu booléen',
      '```',
    ].join('\n')
    const errs = sheetErrors(path, classementBeforeInterface, record, true)
    expect(errs.some((e) => e.includes('appréciation_condition'))).toBe(true)
  })

  test('refuse une fiche v2 qui mentionne seulement v2 sans expliquer le changement, mais accepte @v1', () => {
    const v2WithoutDiff = `${sheet(undefined, '`Test@v2`\n\n```catala\n  entrée montant contenu argent\n```')}\n## Classement des alinéas\n\n- Alinéa unique, calculable.\n`
    const errs = sheetErrors('corpus/analyses/LEGIARTI000000000001.v2.md', v2WithoutDiff, record, true)
    expect(errs.some((e) => e.includes('version précédente'))).toBe(true)

    const v2WithAtV1 = `${sheet(undefined, '`Test@v2` (suite de `Test@v1` : seuil ajusté).\n\n```catala\n  entrée montant contenu argent\n```')}\n## Classement des alinéas\n\n- Alinéa unique, calculable.\n`
    expect(sheetErrors('corpus/analyses/LEGIARTI000000000001.v2.md', v2WithAtV1, record, true)).toEqual([])
  })

  test('distingue fiche existante et fiche nouvelle pour --files et refuse une --base introuvable', () => {
    const cwd = mkdtempSync(join(tmpdir(), 'bdl-fiches-'))
    const git = (...args: string[]) => {
      const result = Bun.spawnSync(['git', ...args], { cwd })
      if (result.exitCode !== 0) throw new Error(result.stderr.toString())
    }
    try {
      git('init', '--quiet')
      mkdirSync(join(cwd, 'corpus/analyses'), { recursive: true })
      writeFileSync(join(cwd, path), sheet())
      git('add', path)
      git(
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.invalid',
        'commit',
        '--no-gpg-sign',
        '-qm',
        'fiche',
      )
      expect(explicitSheetStatus(path, undefined, cwd)).toBe('M')
      expect(explicitSheetStatus('corpus/analyses/LEGIARTI999999999999.md', undefined, cwd)).toBe('A')
      expect(() => explicitSheetStatus(path, 'branche-inexistante', cwd)).toThrow('introuvable')
    } finally {
      rmSync(cwd, { recursive: true, force: true })
    }
  })
})

describe('lecture de LEGI sur le site', () => {
  const answer = (value: unknown) =>
    Response.json({ result: { content: [{ type: 'text', text: JSON.stringify(value) }] } })
  const noWait = async () => {}

  test('attend après une limite de débit', async () => {
    const replies = [new Response('', { status: 429, headers: { 'retry-after': '1' } }), answer(record)]
    const request = (async () => replies.shift() as Response) as unknown as typeof fetch
    expect(await fetchRecord('https://site.example', 'LEGIARTI000000000001', request, noWait)).toEqual(record)
  })

  test('refuse un article inconnu sans le traiter comme une panne', async () => {
    const request = (async () => answer({ article: null })) as unknown as typeof fetch
    expect(await fetchRecord('https://site.example', 'LEGIARTI000000000001', request, noWait)).toBeNull()
  })

  test('signale une panne au lieu d’accepter', async () => {
    const request = (async () => new Response('', { status: 503 })) as unknown as typeof fetch
    await expect(
      fetchRecord('https://site.example', 'LEGIARTI000000000001', request, noWait),
    ).rejects.toThrow('HTTP 503')
  })
})

describe('borne de version et fiches touchées', () => {
  const bound = 'assertion date_d_application >= |2020-01-01|'

  test('exige une assertion exécutable sur l’entrée', () => {
    expect(boundsVersion(`  ${bound}`, '2020-01-01')).toBe(true)
    expect(boundsVersion('  assertion\n    date_d_application >= |2020-01-01|', '2020-01-01')).toBe(true)
    expect(boundsVersion(`  # ${bound}`, '2020-01-01')).toBe(false)
    expect(boundsVersion('  assertion cas.date_d_application >= |2020-01-01|', '2020-01-01')).toBe(false)
    expect(boundsVersion('  si date_d_application >= |2020-01-01| alors 1 sinon 0', '2020-01-01')).toBe(false)
    expect(boundsVersion(`  ${bound}`, '2021-01-01')).toBe(false)
  })

  test('lit les chemins de git sans les échapper, changements de type compris', () => {
    const output = 'A\0corpus/analyses/a b.md\0T\0corpus/analyses/c.md\0M\0corpus/analyses/notes.txt\0'
    expect(changedSheets(output)).toEqual([
      { status: 'A', path: 'corpus/analyses/a b.md' },
      { status: 'T', path: 'corpus/analyses/c.md' },
    ])
  })
})

describe('points à relire dans une fiche', () => {
  const cited = (quote: string, block: string) => sheet(`> ${quote}`, block)
  const enums = (first: string, second: string) =>
    `\`\`\`catala\ndéclaration énumération A:\n  -- ${first}\n  -- ADeux\n\ndéclaration énumération B:\n  -- ${second}\n\`\`\``

  test('sans interface, cite les phrases qui posent une règle et elles seules', () => {
    const hints = sheetHints(
      cited(
        "Le fichier prévu à l'article L. 341-7 est tenu par la Banque de France. Lorsque le dossier est complet, il en est délivré récépissé.",
        'Aucune interface.',
      ),
    )
    expect(hints).toHaveLength(1)
    expect(hints[0]).toContain('« Lorsque le dossier est complet, il en est délivré récépissé. »')
    expect(sheetHints(cited('Les conditions mentionnées au I sont fixées par arrêté.', 'Aucune.'))).toEqual(
      [],
    )
    for (const rule of [
      'Toute publicité mentionne le document.',
      "Lorsqu'il est complet, un récépissé est délivré.",
    ])
      expect(sheetHints(cited(rule, 'Aucune.'))).toHaveLength(1)
  })

  test('nomme la variante partagée par deux énumérations', () => {
    expect(sheetHints(cited('Texte.', enums('ÀQualifier', 'ÀQualifier')))[0]).toContain(
      '« ÀQualifier » est dans A et B',
    )
    expect(sheetHints(cited('Texte.', enums('AUn', 'BUn')))).toEqual([])
  })

  test('interroge une date optionnelle, une ambiguïté sans choix et deux seuils différents', () => {
    const block = (input: string) =>
      `\`\`\`catala\ndéclaration champ d'application T:\n  entrée ${input}\n\`\`\``
    expect(sheetHints(cited('Texte.', block('date_de_remise contenu optionnel de date')))[0]).toContain(
      'date_de_remise',
    )
    const ambiguous = `${cited('Texte.', block('montant contenu argent'))}\n### Candidat AMBIGUITE\n\nDeux lectures.\n`
    expect(sheetHints(ambiguous)).toHaveLength(2)
    const thresholds = 'Celui qui possède plus du dixième ; celui dont les titres atteignent le dixième.'
    expect(sheetHints(cited(thresholds, block('montant contenu argent')))[0]).toContain('égalité')
  })
})

describe('essai d’une interface', () => {
  const block = [
    'déclaration énumération TIssue:',
    '  -- TOui',
    '  -- TNon',
    '',
    "déclaration champ d'application T:",
    '  entrée date_d_application contenu date',
    '  entrée montants contenu liste de argent # un par ligne',
    '  résultat issue contenu TIssue',
    '',
  ].join('\n')

  const declared = signatures(block)
  const code = (body: string) => `\`\`\`catala\n${body}\n\`\`\`\n`

  test('lit chaque champ déclaré et propose un cas complet', () => {
    expect(declared).toEqual([
      {
        scope: 'T',
        inputs: [
          { name: 'date_d_application', type: 'date' },
          { name: 'montants', type: 'liste de argent' },
        ],
        outputs: [{ name: 'issue', type: 'TIssue' }],
      },
    ])
    const model = template(declared)
    expect(model).toContain('définition cas1.date_d_application égal à ?? # date : |2026-01-31|')
    expect(trialErrors(model, declared)).toEqual(['il reste 4 valeur(s) « ?? » à écrire.'])
    expect(signatures('déclaration énumération Seule:\n  -- Un\n')).toEqual([])

    const two = signatures(`${block}\ndéclaration champ d'application U:\n  résultat autre contenu entier\n`)
    expect(two.map((d) => d.scope)).toEqual(['T', 'U'])
    expect(
      trialErrors(template(two).replaceAll('??', '1').replace('cas1.autre = 1', 'vrai'), two)[0],
    ).toContain('autre')
  })

  test('refuse un essai qui réussirait sans rien contrôler', () => {
    expect(trialErrors("champ d'application T:", declared)[0]).toContain('aucun bloc')
    expect(trialErrors(code("champ d'application T:"), declared)).toHaveLength(2)
    for (const empty of [
      '# assertion cas1.issue = TOui',
      'assertion vrai = vrai',
      'assertion cas1.issue = cas1.issue',
      'assertion (cas1.issue = (cas1.issue))',
      'assertion cas1.issue = # même sortie\n    cas1.issue',
      'assertion date_d_application = date_d_application',
    ])
      expect(trialErrors(code(`#[test]\n  ${empty}`), declared)).toEqual([
        'aucun cas ne contrôle issue : écris « assertion cas1.issue = … ».',
      ])
  })

  test('accepte ce que Catala accepte : retrait, fin de ligne Windows, assertion sur plusieurs lignes', () => {
    const valid = '  #[test]\n  assertion\n    cas1.issue = TOui # ?? résolu'
    expect(trialErrors(code(valid), declared)).toEqual([])
    expect(trialErrors(code('#[test]\n  assertion cas1.issue = cas2.issue'), declared)).toEqual([])
    expect(trialErrors(code(valid).replaceAll('\n', '\r\n'), declared)).toEqual([])
  })
})

describe('contrôles mécaniques ajoutés (UTF-8, contenu, doublons de variantes)', () => {
  const validSheet = (catala: string) =>
    [
      '# Article 1',
      '',
      'Source LEGI, version du 2026-01-01.',
      `Empreinte normalisée SHA-256 \`${hash}\`.`,
      '',
      `> ${text}`,
      '',
      '## Interface proposée',
      '',
      '`Test@v1`',
      '',
      '```catala',
      catala,
      '```',
      '',
      '## Classement des alinéas',
      '',
      '- Alinéa 1 : calculable.',
    ].join('\n')

  test('signale les syntaxes rencontrées ensemble dans les cinq interfaces de la PR 486', () => {
    const errors = (lines: string[]) =>
      sheetErrors('LEGIARTI000000000001.md', validSheet(lines.join('\n')), undefined, true)
    const bad = errors([
      'déclaration énumération Choix',
      '  | Aucun',
      'déclaration structure Valeur:',
      '  champ montant contenu argent optionnel',
      "déclaration champ d'application Test@v1:",
      "déclaration champ d'application:",
      '  entrée choix contenu Choix optionnel',
    ])
    for (const hint of [
      'termine la déclaration',
      'barre verticale',
      'donnée nom',
      'optionnel de argent',
      '@vN',
      'nom proposé',
      'optionnel de Choix',
    ])
      expect(bad.some((e) => e.includes(hint))).toBe(true)
    expect(
      errors([
        'déclaration énumération Choix :',
        '  -- Aucun',
        'déclaration structure Valeur:',
        '  donnée montant contenu optionnel de argent',
        "déclaration champ d'application Test:",
        '  entrée choix contenu optionnel de Choix',
      ]),
    ).toEqual([])
  })

  test('accepte le deux-points d’une déclaration placé sur une ligne suivante', () => {
    const errors = (lines: string[]) =>
      sheetErrors('LEGIARTI000000000001.md', validSheet(lines.join('\n')), undefined, true)
    expect(
      errors([
        'déclaration structure Valeur',
        ':',
        '  donnée montant contenu argent',
        'déclaration énumération Choix',
        '  # commentaire avant le deux-points',
        '',
        '  :',
        '  -- Aucun',
        'déclaration énumération Autre:',
        '  -- Aucun',
        "déclaration champ d'application Test",
        ':',
        '  entrée choix contenu Choix',
      ]),
    ).toEqual([expect.stringContaining('« Aucun » dupliquée entre « Choix » et « Autre »')])
    expect(errors(["déclaration champ d'application Test", '  entrée choix contenu booléen'])).toEqual([
      expect.stringContaining('termine la déclaration'),
    ])
  })

  test('refuse une entrée sans mot-clé contenu', () => {
    const s = validSheet("déclaration champ d'application Test:\n  entrée actif booléen")
    expect(sheetErrors('LEGIARTI000000000001.md', s, undefined, true)).toEqual([
      expect.stringContaining('doit utiliser « contenu »'),
    ])
  })

  test('refuse deux énumérations qui partagent une variante', () => {
    const s = validSheet(
      [
        'déclaration énumération A:',
        '  -- ÀQualifier',
        'déclaration énumération B:',
        '  -- ÀQualifier',
        "déclaration champ d'application Test:",
        '  entrée a contenu A',
      ].join('\n'),
    )
    expect(sheetErrors('LEGIARTI000000000001.md', s, undefined, true)).toEqual([
      expect.stringContaining('dupliquée entre « A » et « B »'),
    ])
  })

  test('refuse une variante répétée dans la même énumération', () => {
    const s = validSheet(
      [
        'déclaration énumération A:',
        '  -- Oui',
        '  -- Non',
        '  -- Oui',
        "déclaration champ d'application Test:",
        '  entrée a contenu A',
      ].join('\n'),
    )
    expect(sheetErrors('LEGIARTI000000000001.md', s, undefined, true)).toEqual([
      expect.stringContaining("« Oui » déclarée deux fois dans l'énumération « A »"),
    ])
    const indented = validSheet(
      [
        '  déclaration énumération A:',
        '    -- Oui',
        '    -- Oui',
        "  déclaration champ d'application Test:",
        '    entrée a contenu A',
      ].join('\n'),
    )
    expect(sheetErrors('LEGIARTI000000000001.md', indented, undefined, true)).toEqual([
      expect.stringContaining("« Oui » déclarée deux fois dans l'énumération « A »"),
    ])
  })

  test('refuse une énumération ou une structure nommée comme le champ d’application', () => {
    const errors = (lines: string[]) =>
      sheetErrors('LEGIARTI000000000001.md', validSheet(lines.join('\n')), undefined, true)
    expect(
      errors([
        'déclaration énumération Test:',
        '  -- Oui',
        "déclaration champ d'application Test:",
        '  entrée a contenu booléen',
      ]),
    ).toEqual([expect.stringContaining("« Test » nomme à la fois l'énumération et le champ d'application")])
    expect(
      errors([
        'déclaration structure Valeur',
        ':',
        '  donnée montant contenu argent',
        'déclaration structure Valeur:',
        '  donnée taux contenu décimal',
        "déclaration champ d'application Test:",
        '  entrée v contenu Valeur',
      ]),
    ).toEqual([expect.stringContaining('« Valeur » nomme à la fois la structure et la structure')])
    expect(
      errors([
        'déclaration énumération TestÉtat:',
        '  -- Oui',
        "déclaration champ d'application Test:",
        '  résultat issue contenu TestÉtat',
      ]),
    ).toEqual([])
    expect(
      errors([
        "déclaration structure Valeur':",
        '  donnée montant contenu argent',
        'déclaration structure Valeur:',
        '  donnée taux contenu décimal',
        "déclaration champ d'application Test:",
        '  entrée v contenu Valeur',
      ]),
    ).toEqual([])
    expect(
      errors([
        "déclaration structure Valeur':",
        '  donnée montant contenu argent',
        "déclaration structure Valeur':",
        '  donnée taux contenu décimal',
        "déclaration champ d'application Test:",
        "  entrée v contenu Valeur'",
      ]),
    ).toEqual([expect.stringContaining("« Valeur' » nomme à la fois la structure et la structure")])
  })

  test('refuse les blocs Catala invalides (variante, optionnel sans de, énumération avec accolade)', () => {
    const s = validSheet(
      [
        'déclaration énumération A {',
        '  variante Foo',
        "déclaration champ d'application Test:",
        '  entrée a contenu optionnel date',
        '  entrée b contenu liste entier',
      ].join('\n'),
    )
    const errs = sheetErrors('LEGIARTI000000000001.md', s, undefined, true)
    expect(errs.some((e) => e.includes('jamais de « {'))).toBe(true)
    expect(errs.some((e) => e.includes('« variante » n’existe pas'))).toBe(true)
    expect(errs.some((e) => e.includes('« optionnel de date »'))).toBe(true)
    expect(errs.some((e) => e.includes('« liste de entier »'))).toBe(true)
  })

  test('refuse les caractères UTF-8 corrompus', () => {
    const s = validSheet("déclaration champ d'application Test:\n  entrée appr??ciation_test contenu booléen")
    expect(sheetErrors('LEGIARTI000000000001.md', s, undefined, true)).toEqual([
      expect.stringContaining('UTF-8 corrompus'),
    ])
  })

  test('refuse les erreurs récurrentes de syntaxe et de typage Catala hors ligne', () => {
    const s = validSheet(
      [
        'énumération SansMotCle:',
        '  -- Ok',
        'déclaration énumération RecType:',
        '  -- Fin',
        '  -- Suite contenu RecType',
        '  -- Variante1°',
        "déclaration champ d'application Test:",
        '  entrée doublon contenu booléen',
        '  résultat doublon: contenu TypeInconnu',
        '  entrée limite_au_19° contenu entier',
        '  assertion date_d_application >= |2026-01-01|',
      ].join('\n'),
    )
    const errs = sheetErrors('LEGIARTI000000000001.md', s, undefined, true)
    expect(errs.some((e) => e.includes('écris « déclaration énumération … »'))).toBe(true)
    expect(errs.some((e) => e.includes('type récursif « RecType »'))).toBe(true)
    expect(errs.some((e) => e.includes('variante Catala invalide « Variante1° »'))).toBe(true)
    expect(errs.some((e) => e.includes('retire « : » après « doublon »'))).toBe(true)
    expect(errs.some((e) => e.includes('variable « doublon » déclarée deux fois'))).toBe(true)
    expect(errs.some((e) => e.includes('identifiant Catala invalide « limite_au_19° »'))).toBe(true)
    expect(errs.some((e) => e.includes('« assertion » n’est pas admise'))).toBe(true)
    expect(errs.some((e) => e.includes('type « TypeInconnu » non déclaré'))).toBe(true)
  })

  test('ne lève pas d’exception sur un nom de type contenant des métacaractères regex', () => {
    const s = validSheet(
      [
        'déclaration énumération Type(Invalide[1]:',
        '  -- Cas contenu entier',
        "déclaration champ d'application Test:",
        '  entrée x contenu entier',
      ].join('\n'),
    )
    const errs = sheetErrors('LEGIARTI000000000001.md', s, undefined, true)
    expect(errs.some((e) => e.includes('identifiant Catala invalide « Type(Invalide[1] »'))).toBe(true)
  })

  test('refuse les mots-clés non français, Some true/false et les noms de scope incohérents', () => {
    const base = validSheet(
      [
        'déclaration structure S:',
        '  data montant contenu argent',
        "déclaration champ d'application AutreNom:",
        '  entrada x contenu booléen',
        '  résultat y contenu optionnel de booléen',
      ].join('\n'),
    )
    const s = base.replace(
      '## Interface proposée',
      '## Interface proposée\n\nInterface `NomAttendu@v1` : si `x` est vrai, renvoie `Some true`.',
    )
    const errs = sheetErrors('LEGIARTI000000000001.md', s, undefined, true)
    expect(errs.some((e) => e.includes('mot-clé « data » non français'))).toBe(true)
    expect(errs.some((e) => e.includes('mot-clé « entrada » non français'))).toBe(true)
    expect(errs.some((e) => e.includes('syntaxe anglaise « Some true »'))).toBe(true)
    expect(
      errs.some((e) =>
        e.includes("« NomAttendu@v… » ne correspond pas au champ d'application déclaré « AutreNom »"),
      ),
    ).toBe(true)
  })

  test('signale en [À RELIRE] les entrées inutilisées, les préfixes de code/lettre erronés et « peut se borner à »', () => {
    const s = [
      '# Article R1271-24 (Code de la sécurité sociale)',
      'Source [LEGI LEGIARTI000000000001](https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000000000001) — version du 2026-01-01.',
      `Empreinte normalisée SHA-256 \`${record.textSha256}\`.`,
      '',
      '> Le bordereau peut se borner à indiquer le montant global.',
      '',
      '## Interface proposée',
      '',
      '```catala',
      'déclaration énumération CasfL1271_24Issue:',
      '  -- CasfOk',
      "déclaration champ d'application CasfL1271_24:",
      '  entrée date_d_application contenu date',
      '  entrée montant_global contenu argent',
      '  entrée entree_fantome contenu booléen',
      '  résultat issue contenu CasfL1271_24Issue',
      '```',
      '',
      'Règle : `issue` utilise `montant_global`.',
      '',
      '## Classement des alinéas',
      '',
      'Calculable.',
    ].join('\n')
    const hints = sheetHints(s)
    expect(hints.some((h) => h.includes('entree_fantome'))).toBe(true)
    expect(hints.some((h) => h.includes('préfixe « Casf… »'))).toBe(true)
    expect(hints.some((h) => h.includes("ne correspond pas à la lettre de l'article « R1271-24 »"))).toBe(
      true,
    )
    expect(hints.some((h) => h.includes('peut se borner à'))).toBe(true)
  })
})

describe('projection LEGI par lot', () => {
  const id = 'LEGIARTI000000000001'
  test('déduplique, découpe à 100 et respecte Retry-After', async () => {
    const ids = Array.from({ length: 101 }, (_, i) => `LEGIARTI${String(i + 1).padStart(12, '0')}`)
    const sizes: number[] = []
    const pauses: number[] = []
    const request = (async (url: string) => {
      const batch = new URL(url).searchParams.get('ids')?.split(',') ?? []
      sizes.push(batch.length)
      if (sizes.length === 1) return new Response(null, { status: 429, headers: { 'retry-after': '38' } })
      return Response.json(
        Object.fromEntries(batch.map((key) => [key, key === id ? { ...record, id } : null])),
      )
    }) as unknown as typeof fetch
    const result = await fetchRecords('https://site.example', [id, ...ids], request, async (ms) =>
      pauses.push(ms),
    )
    expect(sizes).toEqual([100, 100, 1])
    expect(pauses).toEqual([38000])
    expect(result.size).toBe(101)
    expect(result.get(id)).toEqual({ ...record, id })
    expect(result.get(ids[100] as string)).toBeNull()
  })
  test('une réponse tronquée reste une panne', async () => {
    const request = (async () => Response.json({})) as unknown as typeof fetch
    await expect(fetchRecords('https://site.example', [id], request, async () => {})).rejects.toThrow(
      'incomplète',
    )
  })
  test('instance sans route de lot', async () => {
    const replies = [
      new Response(null, { status: 404 }),
      Response.json({ result: { content: [{ text: JSON.stringify(record) }] } }),
    ]
    const request = (async () => replies.shift()) as unknown as typeof fetch
    expect((await fetchRecords('https://site.example', [id], request)).get(id)).toEqual(record)
  })
})

test('--files refuse les chemins illisibles avant de consulter LEGI pour les autres fiches', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'bdl-files-'))
  const id = 'LEGIARTI000000000001'
  const readable = join(dir, `${id}.md`)
  const missing = join(dir, 'LEGIARTI000000000002.md')
  const folder = join(dir, 'LEGIARTI000000000003.md')
  const requests: string[] = []
  const server = Bun.serve({
    hostname: '127.0.0.1',
    port: 0,
    fetch(request) {
      const ids = new URL(request.url).searchParams.get('ids') ?? ''
      requests.push(ids)
      return Response.json(Object.fromEntries(ids.split(',').map((key) => [key, null])))
    },
  })
  try {
    mkdirSync(folder)
    writeFileSync(readable, sheet())
    for (const files of [
      [missing, folder],
      [missing, readable, folder],
    ]) {
      const proc = Bun.spawn(
        [process.execPath, join(import.meta.dir, 'check-sheets.ts'), '--files', ...files],
        {
          cwd: dir,
          env: { ...process.env, BDL_ORIGIN: server.url.origin },
          stderr: 'pipe',
        },
      )
      const stderr = await new Response(proc.stderr).text()
      expect(await proc.exited).toBe(1)
      expect(stderr).toContain(`${missing} : fiche illisible`)
      expect(stderr).toContain(`${folder} : fiche illisible (pas un fichier ordinaire)`)
      if (files.includes(readable)) expect(stderr).toContain(`${readable} : article inconnu`)
      expect(requests).toEqual(files.includes(readable) ? [id] : [])
    }
  } finally {
    server.stop(true)
    rmSync(dir, { recursive: true, force: true })
  }
})
