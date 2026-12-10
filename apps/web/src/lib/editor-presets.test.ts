import { describe, expect, test } from 'bun:test'
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  applyQuickEdit,
  changedHunk,
  classifyCatalaMessage,
  compareRuns,
  EDITOR_PRESETS,
  type EditorRun,
  findPreset,
  parseAssertion,
  parseRunOutputs,
  type QuickEdit,
} from './editor-presets.ts'

const corpus = resolve(import.meta.dir, '../../../../corpus')

describe('préréglages', () => {
  test.each(EDITOR_PRESETS.map((preset) => [preset.id, preset] as const))(
    '%s : le fichier existe et chaque modification rapide s’applique entièrement',
    (_, preset) => {
      const path = join(corpus, preset.file)
      expect(existsSync(path)).toBe(true)
      const source = readFileSync(path, 'utf8')
      expect(source).toContain(`déclaration champ d'application ${preset.scenarioScope}:`)
      for (const edit of preset.edits) {
        const edited = applyQuickEdit(source, edit)
        expect(edited, edit.id).not.toBeNull()
        expect(edited).not.toBe(source)
        // Une seconde application échoue : l'extrait visé a disparu.
        if (edited && edit.replacements.every((r) => !r.replace.includes(r.find)))
          expect(applyQuickEdit(edited, edit)).toBeNull()
      }
    },
  )

  test('identifiants uniques', () => {
    const ids = EDITOR_PRESETS.flatMap((preset) => [
      preset.id,
      ...preset.edits.map((e) => `${preset.id}/${e.id}`),
    ])
    expect(new Set(ids).size).toBe(ids.length)
    expect(findPreset(EDITOR_PRESETS[0]?.file ?? '')).toBe(EDITOR_PRESETS[0])
    expect(findPreset('inconnu')).toBeUndefined()
  })
})

describe('applyQuickEdit', () => {
  const edit: QuickEdit = {
    id: 'x',
    label: 'x',
    description: 'x',
    watch: 'x',
    replacements: [
      { find: 'a = 1\n', replace: 'a = 2\n' },
      { find: 'b = 1\n', replace: 'b = $&\n' },
    ],
  }
  test('remplace chaque extrait, sans motif spécial dans le remplacement', () => {
    expect(applyQuickEdit('a = 1\nb = 1\n', edit)).toBe('a = 2\nb = $&\n')
  })
  test('refuse un extrait absent ou répété, sans appliquer à moitié', () => {
    expect(applyQuickEdit('a = 1\n', edit)).toBeNull()
    expect(applyQuickEdit('a = 1\na = 1\nb = 1\n', edit)).toBeNull()
  })
})

describe('changedHunk', () => {
  test('aucun écart', () => {
    expect(changedHunk('a\nb', 'a\nb')).toBeNull()
  })
  test('ligne modifiée, ajoutée ou retirée', () => {
    expect(changedHunk('a\nb\nc', 'a\nB\nc')).toEqual({ startLine: 2, removed: ['b'], added: ['B'] })
    expect(changedHunk('a\nc', 'a\nb\nc')).toEqual({ startLine: 2, removed: [], added: ['b'] })
    expect(changedHunk('a\nb\nc', 'a\nc')).toEqual({ startLine: 2, removed: ['b'], added: [] })
  })
})

describe('messages de Catala 1.3.2', () => {
  test('classement', () => {
    expect(
      classifyCatalaMessage(
        'During evaluation: conflict between multiple valid consequences for assigning the same variable.',
        false,
      ),
    ).toBe('conflit')
    expect(
      classifyCatalaMessage(
        'During evaluation: no applicable rule to define this variable in this situation.',
        false,
      ),
    ).toBe('vide')
    expect(classifyCatalaMessage('Assertion failed: 0,00 € ≠ 62,00 €', false)).toBe('assertion')
    expect(classifyCatalaMessage('Syntax error at "égal à": unexpected token.', true)).toBe('syntaxe')
    expect(
      classifyCatalaMessage("I don't know how to apply operator - on types money and integer", true),
    ).toBe('typage')
    expect(classifyCatalaMessage('Stack overflow', false)).toBe('autre')
  })
  test('assertion : valeur calculée puis valeur attendue', () => {
    expect(parseAssertion('Assertion failed: 0,00 € ≠ 62,00 €')).toEqual({
      obtained: '0,00 €',
      expected: '62,00 €',
    })
    expect(parseAssertion('Assertion failed: Éligible ≠ Inéligible')).toEqual({
      obtained: 'Éligible',
      expected: 'Inéligible',
    })
    expect(parseAssertion('Assertion failed')).toBeNull()
  })
  test('sortie de clerk run', () => {
    const text = [
      '┌─[RESULT]─ ScénarioÉditeur ─',
      '│ calcul =',
      '│   CalculImpôtRevenu {',
      '│     -- nombre_de_parts: 1,0',
      '│     -- détail:',
      '│       Détail {',
      '│         -- base: 12,00 €',
      '│       }',
      '│     -- impôt_net_avant_crédits: 66,00 €',
      '│   }',
      '└─',
    ].join('\n')
    expect(parseRunOutputs(text)).toEqual([
      { name: 'nombre_de_parts', value: '1,0' },
      { name: 'détail.base', value: '12,00 €' },
      { name: 'impôt_net_avant_crédits', value: '66,00 €' },
    ])
  })
})

describe('compareRuns', () => {
  const run = (
    tests: [string, boolean, ('test' | 'oracle')?][],
    outputs: [string, string][] = [],
  ): EditorRun => ({
    compiled: true,
    compileErrors: [],
    tests: tests.map(([name, passed, origin]) => ({
      name,
      passed,
      origin: origin ?? 'test',
      diagnostics: [],
    })),
    scenario: { outputs: outputs.map(([name, value]) => ({ name, value })), diagnostics: [] },
    appendedSkipped: false,
    durationMs: 1,
    cached: false,
  })

  test('évolution de chaque test, cassés en tête', () => {
    const result = compareRuns(
      run([
        ['A', true],
        ['B', false],
        ['C', true],
        ['D', true],
        ['E', false],
      ]),
      run([
        ['A', true],
        ['B', true],
        ['C', false],
        ['N', true],
        ['E', false],
      ]),
    )
    expect(result.tests.map((t) => [t.name, t.change])).toEqual([
      ['C', 'cassé'],
      ['N', 'nouveau'],
      ['B', 'réparé'],
      ['D', 'retiré'],
      ['E', 'échec_inchangé'],
      ['A', 'inchangé'],
    ])
    expect(result.counts).toEqual({
      cassé: 1,
      nouveau: 1,
      réparé: 1,
      retiré: 1,
      échec_inchangé: 1,
      inchangé: 1,
    })
  })

  test('version qui ne compile pas : aucun test « retiré »', () => {
    const broken = { ...run([]), compiled: false, scenario: null }
    expect(compareRuns(run([['A', true]]), broken).tests).toEqual([])
  })

  test('oracles retirés faute de compiler : pas comptés comme retirés', () => {
    const skipped = { ...run([['A', true]]), appendedSkipped: true }
    const result = compareRuns(
      run([
        ['A', true],
        ['O', true, 'oracle'],
      ]),
      skipped,
    )
    expect(result.tests.map((t) => t.name)).toEqual(['A'])
  })

  test('sorties du scénario', () => {
    const result = compareRuns(
      run(
        [],
        [
          ['impôt', '66,00 €'],
          ['parts', '1,0'],
        ],
      ),
      run(
        [],
        [
          ['impôt', '0,00 €'],
          ['parts', '1,0'],
          ['nouvelle', 'vrai'],
        ],
      ),
    )
    expect(result.outputs).toEqual([
      { name: 'impôt', before: '66,00 €', after: '0,00 €', changed: true, status: 'modifiée' },
      { name: 'parts', before: '1,0', after: '1,0', changed: false, status: 'identique' },
      { name: 'nouvelle', before: null, after: 'vrai', changed: true, status: 'modifiée' },
    ])
  })

  test('version qui ne compile pas : sorties marquées « non_calculée » et non « modifiée »', () => {
    const broken = { ...run([]), compiled: false, scenario: null }
    const result = compareRuns(run([], [['impôt', '66,00 €']]), broken)
    expect(result.outputs).toEqual([
      { name: 'impôt', before: '66,00 €', after: null, changed: false, status: 'non_calculée' },
    ])
  })

  test('scénario en échec à l’exécution : sorties marquées « non_calculée » et non « modifiée »', () => {
    const runtimeErr: EditorRun = {
      ...run([]),
      scenario: {
        outputs: [],
        diagnostics: [
          {
            kind: 'conflit',
            message: 'Conflict between multiple valid consequences',
            line: null,
            excerpt: null,
          },
        ],
      },
    }
    const result = compareRuns(run([], [['impôt', '66,00 €']]), runtimeErr)
    expect(result.outputs).toEqual([
      { name: 'impôt', before: '66,00 €', after: null, changed: false, status: 'non_calculée' },
    ])
  })

  test('scénario officiel en échec : sorties marquées « non_calculée » et non « modifiée »', () => {
    const officialBroken: EditorRun = { ...run([]), scenario: null }
    const result = compareRuns(officialBroken, run([], [['impôt', '66,00 €']]))
    expect(result.outputs).toEqual([
      { name: 'impôt', before: null, after: '66,00 €', changed: false, status: 'non_calculée' },
    ])
  })
})
