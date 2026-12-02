import { describe, expect, test } from 'bun:test'
import { normalizeLegalText, sha256Hex } from '../packages/core/src/legi.ts'
import { changedSheets, explicitSheetStatus, fetchRecord, sheetErrors } from './check-sheets.ts'
import { boundsVersion } from './corpus-sheet.ts'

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
    expect(explicitSheetStatus('corpus/analyses/LEGIARTI000006303505.md')).toBe('M')
    expect(explicitSheetStatus('corpus/analyses/LEGIARTI999999999999.md')).toBe('A')
    expect(() =>
      explicitSheetStatus('corpus/analyses/LEGIARTI000006303505.md', 'branche-inexistante'),
    ).toThrow('introuvable')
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
