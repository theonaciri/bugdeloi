import { describe, expect, test } from 'bun:test'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { detector, selectTranslation } from '../detectors/catala-defauts.ts'
import { ctxOf } from '../fixtures.ts'
import { collectCandidates } from '../run.ts'
import { articleAt, articleHeaders, cliffSignal, excerpt, scanFuzzRun } from './candidates.ts'
import { type FileResult, parseHarnessOutput, probeFailed, readCache } from './fuzz.ts'

const SOURCE = [
  '#### Article 1|LEGIARTI000000000001', // 1
  'Texte.', // 2
  '```catala', // 3
  'champ d’application A:', // 4
  '  définition x sous condition c', // 5
  '    conséquence égal à 1', // 6
  '```', // 7
  '#### Article 2|LEGIARTI000000000002', // 8
  '```catala', // 9
  '  définition y égal à 2', // 10
  '```', // 11
].join('\n')

const meta = {
  method: 'catala-defauts@1.0.0',
  harnessSha256: 'h',
  imageDigest: 'sha256:d',
  samples: 10,
  seed: 's',
}
const ctx = ctxOf([
  { id: 'LEGIARTI000000000001', num: '1', etat: 'VIGUEUR', debut: '2020-01-01', html: '<p>Texte.</p>' },
  { id: 'LEGIARTI000000000002', num: '2', etat: 'VIGUEUR', debut: '2021-01-01', html: '<p>Texte.</p>' },
])
const pos = (line: number, end = line) => ({ line, column: 3, end_line: end, end_column: 10 })

function result(
  errors: FileResult['records'][number]['errors'],
  extra: Partial<FileResult> = {},
): FileResult {
  return {
    file: 'cgi/a.catala_fr',
    source: SOURCE,
    sha256: 'f',
    cached: false,
    records: [
      { file: 'cgi/a.catala_fr', scope: 'A', status: 'ok', stats: { appels: 10, sans_erreur: 10 }, errors },
    ],
    ...extra,
  }
}

describe('catala-defauts', () => {
  test('les titres LEGIARTI rattachent une ligne à son article', () => {
    const headers = articleHeaders(SOURCE)
    expect(headers.map((h) => [h.line, h.legiarti])).toEqual([
      [1, 'LEGIARTI000000000001'],
      [8, 'LEGIARTI000000000002'],
    ])
    expect(articleAt(headers, 5)?.legiarti).toBe('LEGIARTI000000000001')
    expect(articleAt(headers, 10)?.legiarti).toBe('LEGIARTI000000000002')
  })

  test("l'extrait ne dépend pas des espaces", () => {
    expect(excerpt(SOURCE, { positions: [pos(5, 6)] })).toEqual([
      'définition x sous condition c conséquence égal à 1',
    ])
  })

  test('NoValue donne un VIDE, Conflict un CONFLIT, rattachés à la version citée', () => {
    const { candidates } = scanFuzzRun(
      ctx,
      {
        results: [
          result([
            { kind: 'NoValue', positions: [pos(5, 6)], count: 3, input: { c: false } },
            { kind: 'Conflict', positions: [pos(10)], count: 1, input: { c: true } },
          ]),
        ],
      },
      meta,
    )
    expect(candidates.map((c) => [c.type, c.sourceId, c.legalUnits[0]])).toEqual([
      ['VIDE', 'LEGIARTI000000000001', 'LEGIARTI000000000001@2020-01-01'],
      ['CONFLIT', 'LEGIARTI000000000002', 'LEGIARTI000000000002@2021-01-01'],
    ])
    const vide = candidates[0]
    expect(vide?.claim).toContain('aucune règle applicable')
    expect(vide?.claim).toContain('ligne 5')
    expect((vide?.proof as { error?: { input: unknown } } | undefined)?.error?.input).toEqual({ c: false })
  })

  test("l'empreinte ne bouge pas si le fichier se décale", () => {
    const shifted = `\n\n${SOURCE}`
    const a = scanFuzzRun(
      ctx,
      { results: [result([{ kind: 'NoValue', positions: [pos(5, 6)], count: 1, input: {} }])] },
      meta,
    ).candidates[0]
    const b = scanFuzzRun(
      ctx,
      {
        results: [
          result([{ kind: 'NoValue', positions: [pos(7, 8)], count: 1, input: {} }], { source: shifted }),
        ],
      },
      meta,
    ).candidates[0]
    expect(a?.fingerprintParts).toEqual(b?.fingerprintParts as string[])
  })

  test('les autres erreurs Catala et les échecs vont dans les notes, pas en findings', () => {
    const r = scanFuzzRun(
      ctx,
      {
        results: [
          result([{ kind: 'DivisionByZero', positions: [pos(10)], count: 2, input: {} }]),
          {
            ...result([]),
            file: 'cgi/b.catala_fr',
            records: [{ file: 'cgi/b.catala_fr', status: 'echec', error: 'build' }],
          },
        ],
      },
      meta,
    )
    expect(r.candidates).toHaveLength(0)
    expect(r.notes?.erreurs_hors_conflit_vide).toHaveLength(1)
    expect(r.notes?.traductions_non_executees).toHaveLength(1)
    expect(r.stats.erreurs_par_type).toEqual({ DivisionByZero: 1 })
  })

  test('un article absent de la base ou hors des codes demandés ne produit pas de candidat', () => {
    const other = SOURCE.replace('LEGIARTI000000000001', 'LEGIARTI000000000099')
    const r = scanFuzzRun(
      ctx,
      {
        results: [result([{ kind: 'NoValue', positions: [pos(5)], count: 1, input: {} }], { source: other })],
      },
      meta,
    )
    expect(r.candidates).toHaveLength(0)
    expect(r.notes?.erreurs_sans_article).toHaveLength(1)
    const filtered = scanFuzzRun(
      ctx,
      { results: [result([{ kind: 'NoValue', positions: [pos(5)], count: 1, input: {} }])] },
      meta,
      { codes: new Set(['CCH']) },
    )
    expect(filtered.candidates).toHaveLength(0)
  })

  test('la sortie du harnais ne garde que les lignes @@FZ valides', () => {
    const out = 'bruit\n@@FZ {"file":"a","status":"aucun_champ"}\ndate_d_application = …\n'
    expect(parseHarnessOutput(out)).toEqual([{ file: 'a', status: 'aucun_champ' }])
    expect(parseHarnessOutput('@@FZ {"status":"ok"}\n@@FZ {"file":"b","sta')).toEqual([])
  })
})

describe('catala-defauts : comptage', () => {
  test("un champ dont la génération échoue avant tout appel n'est pas compté comme exécuté", () => {
    const r = scanFuzzRun(
      ctx,
      {
        results: [
          {
            ...result([]),
            records: [
              {
                file: 'cgi/a.catala_fr',
                scope: 'A',
                status: 'ok',
                stats: { appels: 0, generation: 'type' },
                errors: [],
              },
              { file: 'cgi/a.catala_fr', status: 'fin' },
            ],
          },
        ],
      },
      meta,
    )
    expect(r.stats.champs_executes).toBe(0)
    expect(r.notes?.traductions_non_executees).toHaveLength(1)
  })
})

test('une traduction sans marqueur de fin est signalée comme incomplète', () => {
  const done = {
    ...result([]),
    records: [...result([]).records, { file: 'cgi/a.catala_fr', status: 'fin' as const }],
  }
  expect(scanFuzzRun(ctx, { results: [done] }, meta).incomplete).toEqual([])
  expect(scanFuzzRun(ctx, { results: [result([])] }, meta).incomplete).toEqual([
    'LEGIARTI000000000001',
    'LEGIARTI000000000002',
  ])
})

test('une traduction sans champ hors #[test] est incomplète : rien n’a été exécuté', () => {
  const vide = {
    ...result([]),
    records: [
      { file: 'cgi/a.catala_fr', status: 'aucun_champ' as const },
      { file: 'cgi/a.catala_fr', status: 'fin' as const },
    ],
  }
  expect(scanFuzzRun(ctx, { results: [vide] }, meta).incomplete).toEqual([
    'LEGIARTI000000000001',
    'LEGIARTI000000000002',
  ])
  expect(scanFuzzRun(ctx, { results: [vide] }, meta).covered).toEqual([])
})

test('les sources couvertes sont celles des traductions exécutées en entier', () => {
  const done = {
    ...result([]),
    records: [...result([]).records, { file: 'cgi/a.catala_fr', status: 'fin' as const }],
  }
  // Chaque article, et chaque champ exécuté de cet article.
  expect(scanFuzzRun(ctx, { results: [done] }, meta).covered).toEqual([
    'LEGIARTI000000000001',
    'LEGIARTI000000000001#A',
    'LEGIARTI000000000002',
    'LEGIARTI000000000002#A',
  ])
  // Plus aucune traduction : aucune source couverte, donc rien n'est retiré.
  expect(scanFuzzRun(ctx, { results: [] }, meta).covered).toEqual([])
})

test("un champ non exécuté rend la traduction incomplète, et une empreinte en double n'est gardée qu'une fois", () => {
  const generation = {
    ...result([]),
    records: [
      {
        file: 'cgi/a.catala_fr',
        scope: 'A',
        status: 'ok' as const,
        stats: { appels: 0, generation: 'type' },
        errors: [],
      },
      { file: 'cgi/a.catala_fr', status: 'fin' as const },
    ],
  }
  expect(scanFuzzRun(ctx, { results: [generation] }, meta).incomplete).toContain('LEGIARTI000000000001')
  const twice = {
    ...result([
      { kind: 'NoValue', positions: [pos(5, 6)], count: 1, input: { c: 1 } },
      { kind: 'NoValue', positions: [{ ...pos(5, 6), column: 4 }], count: 1, input: { c: 2 } },
    ]),
  }
  const { candidates } = scanFuzzRun(ctx, { results: [twice] }, meta)
  expect(candidates).toHaveLength(1)
  expect((candidates[0]?.proof as { error?: { input: unknown } } | undefined)?.error?.input).toEqual({ c: 1 })
})

test('--codes et le rejeu restreignent les traductions exécutées', () => {
  expect(selectTranslation(ctx, {}, SOURCE)).toBe(true)
  expect(selectTranslation(ctx, { codes: new Set(['CCH']) }, SOURCE)).toBe(false)
  const unknown = SOURCE.replace('LEGIARTI000000000001', 'LEGIARTI000000000099')
  expect(selectTranslation(ctx, { codes: new Set(['CCH']) }, unknown)).toBe(true)
  expect(selectTranslation(ctx, { only: new Set(['LEGIARTI000000000002']) }, SOURCE)).toBe(true)
  expect(selectTranslation(ctx, { only: new Set(['LEGIARTI000000000099']) }, SOURCE)).toBe(false)
})

test('collectCandidates refuse un détecteur qui exige une étape préalable', () => {
  expect(() => collectCandidates(ctx, [detector])).toThrow()
})

describe('catala-defauts : falaises locales', () => {
  const cliff = {
    input_field: 'revenu',
    output_field: 'y',
    count: 4,
    delta: -25_000,
    input_before: 1_454_800,
    output_before: 30_000,
    output_after: 5_000,
    output_after2: 5_000,
    input: { revenu: '14548.00' },
  }
  test('un saut de plus de 1 € entre deux euros successifs donne un FALAISE avec la force de l’indice', () => {
    const r = scanFuzzRun(
      ctx,
      {
        results: [
          {
            ...result([]),
            records: [
              {
                file: 'cgi/a.catala_fr',
                scope: 'A',
                status: 'ok',
                stats: { appels: 1 },
                errors: [],
                cliffs: [cliff],
              },
              { file: 'cgi/a.catala_fr', status: 'fin' },
            ],
          },
        ],
      },
      meta,
    )
    expect(r.candidates).toHaveLength(1)
    const c = r.candidates[0]
    expect([c?.type, c?.subtype, c?.signal, c?.sourceId]).toEqual([
      'FALAISE',
      'discontinuite_locale',
      'fort',
      'LEGIARTI000000000002',
    ])
    expect(c?.claim).toContain('passe de 14')
    expect(c?.claim).toContain("l'euro suivant la fait varier de 0,00")
  })
  test('la falaise est rattachée à l’article qui définit la sortie, jamais au premier par défaut', () => {
    const run = (
      output_field: string,
      source = ['```catala', 'déclaration champ d’application A:', '```', SOURCE].join('\n'),
    ) =>
      scanFuzzRun(
        ctx,
        {
          results: [
            {
              ...result([], { source }),
              records: [
                {
                  file: 'cgi/a.catala_fr',
                  scope: 'A',
                  status: 'ok',
                  stats: { appels: 1 },
                  errors: [],
                  cliffs: [{ ...cliff, output_field }],
                },
                { file: 'cgi/a.catala_fr', status: 'fin' },
              ],
            },
          ],
        },
        meta,
      )
    const x = run('x').candidates
    expect(x.map((c) => [c.sourceId, c.legalUnits[0]?.split('@')[0]])).toEqual([
      ['LEGIARTI000000000001', 'LEGIARTI000000000001'],
    ])
    expect((x[0]?.proof as { cliff?: { output_field?: string } } | undefined)?.cliff?.output_field).toBe('x')
    expect(run('y').candidates.map((c) => c.sourceId)).toEqual(['LEGIARTI000000000002'])
    expect(run('inconnue').candidates).toEqual([])
    // Définitions homonymes sous deux articles : la falaise reste non rattachée.
    const homonymes = run('x', `${SOURCE}\n\`\`\`catala\n  définition x égal à 3\n\`\`\``)
    expect(homonymes.candidates).toEqual([])
    // Non rattachée n'est pas disparue : la réconciliation laisse les deux articles de côté.
    expect(homonymes.incomplete).toEqual(['LEGIARTI000000000001', 'LEGIARTI000000000002'])
    expect(run('x').incomplete).toEqual([])
  })
  test('force de l’indice selon l’écart', () => {
    expect([cliffSignal(150), cliffSignal(-1_500), cliffSignal(10_000)]).toEqual(['faible', 'moyen', 'fort'])
  })
  test('une source absente de la base rend la traduction incomplète', () => {
    const other = SOURCE.replace('LEGIARTI000000000001', 'LEGIARTI000000000099')
    const done = {
      ...result([], { source: other }),
      records: [{ file: 'cgi/a.catala_fr', status: 'fin' as const }],
    }
    expect(scanFuzzRun(ctx, { results: [done] }, meta).incomplete).toEqual(['LEGIARTI000000000099'])
  })
})

test('un échec inattendu de la sonde de falaise rend la traduction incomplète', () => {
  const sonde = {
    ...result([]),
    records: [
      {
        file: 'cgi/a.catala_fr',
        scope: 'A',
        status: 'ok' as const,
        stats: { appels: 10, sonde_echecs: 2, sonde_exemple: "KeyError('x')" },
        errors: [],
      },
      { file: 'cgi/a.catala_fr', status: 'fin' as const },
    ],
  }
  const scan = scanFuzzRun(ctx, { results: [sonde] }, meta)
  expect(scan.incomplete).toEqual(['LEGIARTI000000000001', 'LEGIARTI000000000002'])
  expect(scan.covered).toEqual([])
  // Compté dans le bilan et listé dans les notes.
  expect(scan.stats.echecs_de_sonde).toBe(2)
  expect(scan.notes?.traductions_non_executees).toContainEqual(
    // Le compteur du champ accompagne l'exemple d'exception.
    expect.objectContaining({
      file: 'cgi/a.catala_fr',
      scope: 'A',
      status: 'sonde',
      occurrences: 2,
      error: "KeyError('x')",
    }),
  )
  expect(probeFailed(sonde.records)).toBe(true)
  expect(probeFailed(result([]).records)).toBe(false)
})

test("un champ dont aucun calcul n'a abouti n'est pas couvert", () => {
  const ecarte = {
    ...result([]),
    records: [
      {
        file: 'cgi/a.catala_fr',
        scope: 'A',
        status: 'ok' as const,
        stats: { appels: 0, sans_erreur: 0, ecartees_garde: 10 },
        errors: [],
      },
      { file: 'cgi/a.catala_fr', status: 'fin' as const },
    ],
  }
  const covered = scanFuzzRun(ctx, { results: [ecarte] }, meta).covered ?? []
  // L'article est parcouru, mais son champ n'a rien observé : un finding de ce champ n'est pas réconcilié.
  expect(covered.some((k) => k.includes('#'))).toBe(false)
})

test("une ancienne entrée de cache contenant un échec de sonde n'est pas relue", async () => {
  const dir = await mkdtemp(join(tmpdir(), 'bdl-cache-'))
  try {
    const ok = [
      { file: 'a', scope: 'A', status: 'ok', stats: { appels: 1, sans_erreur: 1 } },
      { file: 'a', status: 'fin' },
    ]
    const sonde = [
      { file: 'a', scope: 'A', status: 'ok', stats: { appels: 1, sonde_echecs: 1 } },
      { file: 'a', status: 'fin' },
    ]
    await writeFile(join(dir, 'ok.json'), JSON.stringify(ok))
    await writeFile(join(dir, 'sonde.json'), JSON.stringify(sonde))
    expect(await readCache(dir, 'ok')).toEqual(ok as never)
    expect(await readCache(dir, 'sonde')).toBeNull()
    expect(await readCache(dir, 'absente')).toBeNull()
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})
