import { describe, expect, test } from 'bun:test'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  assistantError,
  assistantText,
  buildSkeletonHeader,
  buildTranslateHeader,
  chooseTransport,
  classifyCatalaCheck,
  effectiveConcurrency,
  extractFencedOrRaw,
  extractSections,
  frozenInterfaceErrors,
  groupByFamilyModel,
  inferFamily,
  isCoolingDown,
  isQuotaError,
  opencodeAuthHeaders,
  parseModelSpec,
  parseServerInfo,
  parseT3ThreadJson,
  pickWriter,
  TRANSLATE_TEST_EXAMPLE,
  uncitedConstants,
  validateOracleYaml,
  validateTranslateContent,
} from './factory.ts'

describe('scripts/factory.ts', () => {
  test('n’accepte que le code de sortie 0 de Catala', () => {
    expect(classifyCatalaCheck(0, 'avertissement')).toEqual({ kind: 'passed' })
    expect(classifyCatalaCheck(1, '').kind).toBe('invalid')
    expect(classifyCatalaCheck(125, '').kind).toBe('unavailable')
    expect(classifyCatalaCheck(null, '').kind).toBe('unavailable')
  })

  test('infère correctement la famille de chaque modèle', () => {
    expect(inferFamily('deepseek-v4.1-flash-free')).toBe('deepseek')
    expect(inferFamily('subq-savant-1.4-free')).toBe('local-autre')
    expect(inferFamily('muse-ember-1.1-free')).toBe('meta')
    expect(inferFamily('claude-haiku-5-5')).toBe('anthropic')
    expect(inferFamily('gpt-6.3-astra')).toBe('openai')
    expect(inferFamily('gemini-4-neon')).toBe('google')
  })

  test('parse les références fournisseur/modèle et refuse les formats invalides', () => {
    expect(parseModelSpec('opencode-go/muse-ember-1.1-free')).toEqual({
      raw: 'opencode-go/muse-ember-1.1-free',
      providerID: 'opencode-go',
      model: 'muse-ember-1.1-free',
      family: 'meta',
    })
    // Ancien format CLI accepté pour compatibilité : le préfixe est ignoré.
    expect(parseModelSpec('opencode:opencode/subq-savant-1.4-free')).toEqual({
      raw: 'opencode:opencode/subq-savant-1.4-free',
      providerID: 'opencode',
      model: 'subq-savant-1.4-free',
      family: 'local-autre',
    })
    expect(() => parseModelSpec('invalide')).toThrow()
    expect(() => parseModelSpec('inconnu:modele')).toThrow()
    expect(() => parseModelSpec('/modele')).toThrow()
    expect(() => parseModelSpec('fournisseur/')).toThrow()
  })

  test('détecte les erreurs de plafond / quota pour la bascule automatique', () => {
    expect(isQuotaError('Free usage limit reached. Connect a provider')).toBe(true)
    expect(isQuotaError("You've hit your weekly limit · resets 5pm")).toBe(true)
    expect(isQuotaError('Claude API rate limit reached.')).toBe(true)
    expect(isQuotaError('Error: Upstream request failed: Model is unavailable.')).toBe(true)
    expect(isQuotaError('Réservation refusée (HTTP 429).')).toBe(true)
    expect(isQuotaError('Insufficient balance.')).toBe(true)
    expect(isQuotaError('Article L. 429-1 : montant de 429 €.')).toBe(false)
    expect(isQuotaError('syntax error in catala block')).toBe(false)
  })

  test('extrait l’URL du serveur de la réponse /api/info', () => {
    expect(parseServerInfo('{"version":"2.5.1","urls":["http://127.0.0.1:28894"]}')).toBe(
      'http://127.0.0.1:28894',
    )
    expect(parseServerInfo('{"urls":["http://127.0.0.1:28894/"]}')).toBe('http://127.0.0.1:28894')
    expect(parseServerInfo('{"urls":[]}')).toBeNull()
    expect(parseServerInfo('pas du json')).toBeNull()
  })

  test('choisit le transport natif et lit la sortie JSON de t3 thread', () => {
    expect(chooseTransport('auto', 'C:/t3/t3.cmd')).toBe('http')
    expect(chooseTransport('auto', null)).toBe('http')
    expect(chooseTransport('http', 'C:/t3/t3.cmd')).toBe('http')
    expect(chooseTransport('t3', null)).toBe('t3')
    const raw = [
      'some noise',
      '{"threadId":"mcp:abc","runId":"run:abc","status":"completed","reply":"OK","error":null}',
    ].join('\n')
    expect(parseT3ThreadJson(raw)).toEqual({
      threadId: 'mcp:abc',
      runId: 'run:abc',
      status: 'completed',
      reply: 'OK',
      error: null,
    })
    expect(parseT3ThreadJson('pas de json')).toBeNull()
  })

  test('lit l’authentification Basic du service OpenCode', () => {
    expect(opencodeAuthHeaders('C:\\home-inexistant')).toEqual({})
    const home = mkdtempSync(join(tmpdir(), 'bdl-auth-'))
    mkdirSync(join(home, '.config', 'opencode'), { recursive: true })
    writeFileSync(
      join(home, '.config', 'opencode', 'service.json'),
      JSON.stringify({ password: 'secret-de-test' }),
      'utf8',
    )
    expect(opencodeAuthHeaders(home)).toEqual({
      authorization: `Basic ${Buffer.from('opencode:secret-de-test').toString('base64')}`,
    })
  })

  test('extrait le texte et l’erreur des messages assistant d’une session', () => {
    const messages = [
      { type: 'user', text: 'question' },
      {
        type: 'assistant',
        content: [
          { type: 'reasoning', text: 'réflexion' },
          { type: 'text', text: '## Interface proposée\n\nHors périmètre.' },
        ],
        finish: 'stop',
      },
      { type: 'assistant', content: [{ type: 'text', text: 'Suite.' }] },
      { type: 'idle' },
    ]
    expect(assistantText(messages)).toBe('## Interface proposée\n\nHors périmètre.\nSuite.')
    expect(assistantError(messages)).toBeNull()
    expect(
      assistantError([
        { type: 'assistant', finish: 'error', error: { message: 'Free usage limit reached', status: 429 } },
      ]),
    ).toBe('Free usage limit reached')
    expect(assistantError([{ type: 'assistant', finish: 'error' }])).toBe('erreur du modèle sans message')
  })

  test('nettoie les codes ANSI et le pied de page opencode dans extractSections', () => {
    const raw =
      '\x1b[32mIntro\x1b[0m\n## Interface proposée\n\nHors périmètre.\n\n## Classement des alinéas\n\n- Alinéa 1 : hors périmètre.\n> build · muse-ember-1.1-free\n'
    expect(extractSections(raw)).toBe(
      '## Interface proposée\n\nHors périmètre.\n\n## Classement des alinéas\n\n- Alinéa 1 : hors périmètre.',
    )
  })

  test('regroupe les fiches par (famille, modèle) pour garantir 1 seul BugDeLoi-Family par commit', () => {
    const m1 = parseModelSpec('opencode-go/muse-ember-1.1-free')
    const m2 = parseModelSpec('opencode-go/subq-savant-1.4-free')
    const grouped = groupByFamilyModel([
      { id: 1, writer: m1 },
      { id: 2, writer: m2 },
      { id: 3, writer: m1 },
    ])
    expect(grouped.size).toBe(2)
    expect(grouped.get('meta\0muse-ember-1.1-free')?.map((x) => x.id)).toEqual([1, 3])
    expect(grouped.get('local-autre\0subq-savant-1.4-free')?.map((x) => x.id)).toEqual([2])
  })

  test('plafonne la concurrence quand la RAM libre est faible', () => {
    const GiB = 1024 ** 3
    expect(effectiveConcurrency(6, 1.5 * GiB)).toBe(1)
    expect(effectiveConcurrency(6, 4.5 * GiB)).toBe(2)
    expect(effectiveConcurrency(6, 12 * GiB)).toBe(6)
  })

  test('construit un en-tête Catala exact et contrôle les blocs translate', () => {
    const h = buildTranslateHeader({
      id: 'translate-LEGIARTI000000000001',
      role: 'translate',
      allowed_paths: ['cgi/art.catala_fr'],
      legal_units: [{ legiarti: 'LEGIARTI000000000001', text: 'Texte exact.\r\n' }],
      context_pack: { article_number: '278' },
    })
    expect(h).toBe('#### Article 278|LEGIARTI000000000001\n\nTexte exact.')
    expect(validateTranslateContent('pas de bloc catala').length).toBeGreaterThan(0)
    const valid = [
      h,
      '```catala',
      "déclaration champ d'application Test:",
      '  entrée date_d_application contenu date',
      "champ d'application Test:",
      '  assertion date_d_application >= |2026-01-01|',
      '```',
      '```catala',
      '#[test]',
      "champ d'application TestCas:",
      '  assertion vrai',
      '```',
    ].join('\n')
    expect(validateTranslateContent(valid)).toEqual([])
    const invalidSyntax = [
      '```catala',
      "champ d'application Test:",
      '  variante Foo',
      '  entrée a contenu optionnel date',
      '  entrée b contenu liste entier',
      '```',
    ].join('\n')
    const syntaxErrs = validateTranslateContent(invalidSyntax)
    expect(syntaxErrs.some((e) => e.includes('variante'))).toBe(true)
    expect(syntaxErrs.some((e) => e.includes('optionnel de date'))).toBe(true)
    expect(syntaxErrs.some((e) => e.includes('liste de entier'))).toBe(true)
    expect(validateTranslateContent('```catala\nchamp').some((e) => e.includes('non fermé'))).toBe(true)
  })

  test('refuse une constante non citée et un test sans assertion', () => {
    const uncited = [
      '```catala',
      "champ d'application Calcul:",
      '  définition montant égal à 750',
      '```',
    ].join('\n')
    expect(uncitedConstants(uncited).length).toBe(1)
    const cited = [
      '```catala',
      "champ d'application Calcul:",
      '  # CGI, article 199 septies, alinéa 1 : plafond de 750 €.',
      '  définition montant égal à 750',
      '```',
    ].join('\n')
    expect(uncitedConstants(cited)).toEqual([])
    const badTest = ['```catala', '#[test]', "déclaration champ d'application TestCas:", '```'].join('\n')
    expect(validateTranslateContent(badTest).some((e) => e.includes('sans « assertion »'))).toBe(true)
  })

  test('extrait et valide un oracle YAML avec source non-LLM obligatoire', () => {
    const raw = '```yaml\n- id: test-001\n  interface: Test@v1\n```\n> build · muse-ember-1.1-free'
    expect(extractFencedOrRaw(raw, 'yaml')).toBe('- id: test-001\n  interface: Test@v1')
    expect(validateOracleYaml('not: [valid: yaml', 'test.yaml').length).toBeGreaterThan(0)
    const onlyLlm = [
      '- id: test-llm-only',
      '  interface: Test@v1',
      '  source:',
      '    kind: llm_blind',
      '    ref: "test"',
      '    retrieved: "2026-12-13"',
      '    legal_units: ["LEGIARTI000000000001@2026-01-01"]',
      '  author: { handle: "theonaciri", role: oracle, family: meta, model_declared: "opencode/muse-ember-1.1-free" }',
      '  blind_to: ["corpus/test.catala_fr"]',
      '  inputs: { x: 1 }',
      '  expected: { y: 2 }',
    ].join('\n')
    expect(validateOracleYaml(onlyLlm, 'test.yaml').some((e) => e.includes('non-LLM'))).toBe(true)
  })

  test('génère un en-tête LEGI LF propre conforme au format des fiches', () => {
    const header = buildSkeletonHeader({
      id: 'analyst-LEGIARTI000000000001',
      role: 'analyst',
      allowed_paths: ['analyses/LEGIARTI000000000001.md'],
      legal_units: [
        {
          legiarti: 'LEGIARTI000000000001',
          text: 'Ligne 1.\r\n\r\nLigne 2.\n',
          text_sha256: 'a'.repeat(64),
          date_debut: '2026-01-01',
          date_fin: '2999-01-01',
        },
      ],
      context_pack: {
        article_number: 'L123-4',
        code_title: 'Code de test',
        section_path: ['Livre I', 'Titre I'],
      },
    })
    expect(header).not.toContain('\r')
    expect(header).toContain('# Article L123-4 (Code de test)')
    expect(header).toContain('version applicable du 2026-01-01 (sans date de fin connue).')
    expect(header).toContain('Hiérarchie LEGI : Livre I > Titre I.')
    expect(header).toContain('> Ligne 1.\n>\n> Ligne 2.')
  })

  test("l'interface figée de la fiche N1 est recopiée et citée à l'identique", () => {
    const sheet = [
      '## Interface proposée',
      '',
      '`CasTest@v1`',
      '',
      '```catala',
      "déclaration champ d'application CasTest:",
      '  entrée date_d_application contenu date',
      '  entrée revenu contenu argent',
      '  résultat montant contenu argent',
      '```',
    ].join('\n')
    const good = [
      'Interface `CasTest@v1`.',
      '',
      '```catala',
      "déclaration champ d'application CasTest:",
      '  entrée date_d_application contenu date',
      '  entrée revenu contenu argent',
      '  interne seuil contenu argent',
      '  résultat montant contenu argent',
      '```',
    ].join('\n')
    expect(frozenInterfaceErrors(good, sheet)).toEqual([])
    expect(
      frozenInterfaceErrors(
        good.replace('entrée revenu contenu argent', 'entrée revenu contenu entier'),
        sheet,
      ),
    ).toHaveLength(1)
    expect(frozenInterfaceErrors(good.replace('`CasTest@v1`', 'CasTest@v1'), sheet)).toHaveLength(1)
  })

  test('un rédacteur plafonné ne prive pas les autres de tout le cycle', () => {
    const writers = [
      parseModelSpec('opencode-go/claude-haiku-5-5'),
      parseModelSpec('opencode-go/subq-savant-1.4-free'),
    ]
    const limitedUntil = new Map<string, number>()
    expect(pickWriter(writers, limitedUntil)?.model).toBe('claude-haiku-5-5')
    limitedUntil.set('opencode-go/claude-haiku-5-5', Date.now() + 60_000)
    expect(pickWriter(writers, limitedUntil)?.model).toBe('subq-savant-1.4-free')
    limitedUntil.set('opencode-go/subq-savant-1.4-free', Date.now() + 60_000)
    expect(pickWriter(writers, limitedUntil)).toBeNull()
    // Le plafond expire : le rédacteur redevient disponible sans redémarrer la boucle.
    expect(pickWriter(writers, limitedUntil, Date.now() + 120_000)?.model).toBe('claude-haiku-5-5')
    // Deux travailleurs partent de rédacteurs différents pour ne pas saturer le même modèle gratuit.
    expect(pickWriter(writers, new Map(), Date.now(), 1)?.model).toBe('subq-savant-1.4-free')
    expect(pickWriter(writers, new Map(), Date.now(), 2)?.model).toBe('claude-haiku-5-5')
  })

  test('une tâche échouée deux fois est laissée de côté pendant 12 h', () => {
    const now = 1_700_000_000_000
    expect(isCoolingDown({}, 'translate-X-v1', now)).toBe(false)
    expect(isCoolingDown({ 'translate-X-v1': { count: 1, at: now } }, 'translate-X-v1', now)).toBe(false)
    const log = { 'translate-X-v1': { count: 2, at: now } }
    expect(isCoolingDown(log, 'translate-X-v1', now + 60_000)).toBe(true)
    expect(isCoolingDown(log, 'translate-X-v1', now + 13 * 60 * 60 * 1000)).toBe(false)
  })

  test("l'exemple de test du prompt n'utilise que l'apostrophe droite acceptée par Catala", () => {
    expect(TRANSLATE_TEST_EXAMPLE).toContain("champ d'application TestX:")
    expect(TRANSLATE_TEST_EXAMPLE).not.toContain('d’application')
  })
})
