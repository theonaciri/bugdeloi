import { describe, expect, test } from 'bun:test'
import schemaJson from '../docs/review/verdict.schema.json'
import {
  authorFamilies,
  bundleText,
  type Check,
  CONTEXT,
  ciState,
  citedArticles,
  conformity,
  descriptionFamilies,
  ensureCommentFits,
  evaluate,
  extractVerdict,
  FAMILIES,
  type GateContext,
  type GateState,
  inert,
  judgedFiles,
  latestVerdict,
  MARKER,
  MAX_COMMENT_CHARS,
  normalizeRollup,
  type PilotEntry,
  parseJournal,
  pilotReport,
  privileged,
  prMode,
  publishPlan,
  readSections,
  type ReviewVerdict,
  renderComment,
  renderWithdrawal,
  requiredConsignes,
  type Schema,
  sampledForCodeRabbit,
  selectTargets,
  TRAP_CATALOGUE,
  trailers,
  validateVerdict,
  verdictProblem,
} from './review-gate-independent.ts'

const schema = schemaJson as Schema
const head = 'a'.repeat(40)
const base = 'b'.repeat(40)
const diffSha = 'f'.repeat(64)
const hashes = { corpus: 'c'.repeat(64), plateforme: 'd'.repeat(64) }
const ctx: GateContext = { schema, hashes }

const verdict = (over: Partial<ReviewVerdict> = {}): ReviewVerdict => ({
  schema: 'bugdeloi-review-verdict/1',
  repository: 'theonaciri/bugdeloi',
  pr: 7,
  head_sha: head,
  base_sha: base,
  diff_sha256: diffSha,
  consigne: 'plateforme',
  consigne_sha256: hashes.plateforme,
  reviewer: { family: 'openai', model_declared: 'modele-x' },
  decision: 'approve',
  summary: 'Ajoute une page.',
  findings: [],
  checklist: [{ item: 'P-1', status: 'ok' }],
  injection: [],
  ...over,
})

const blocking = {
  id: 'R1',
  severity: 'majeur' as const,
  rule: 'P-4 · AGENTS.md §9.3',
  file: 'packages/db/src/x.ts',
  line: 12,
  claim: 'Requête construite par concaténation.',
  evidence: 'sql.raw(concaténation de id)',
  fix: 'Passer id en paramètre du gabarit sql de Drizzle.',
  confidence: 90,
}

const comment = (v: unknown, over: Partial<GateState['comments'][number]> = {}) => ({
  association: 'OWNER',
  edited: false,
  hidden: false,
  createdAt: '2026-12-11T10:00:00Z',
  body: `${MARKER}\n\n\`\`\`json\n${JSON.stringify(v)}\n\`\`\``,
  ...over,
})

const run = (name: string, state: Check['state'] = 'success', over: Partial<Check> = {}): Check => {
  const workflow =
    name === 'verify' ? 'Vérification' : name === 'corpus-check' ? 'Vérification du corpus Catala' : 'Autre'
  return { kind: 'run', name, producer: 'github-actions', workflow, state, ...over }
}
const green = [run('verify'), run('corpus-check')]

const state = (over: Partial<GateState> = {}): GateState => ({
  repository: 'theonaciri/bugdeloi',
  number: 7,
  head,
  base,
  diffSha,
  description: '',
  isDraft: false,
  files: [{ path: 'apps/web/src/routes/+page.svelte' }],
  changedFiles: 1,
  truncated: false,
  commits: [{ message: 'feat: page\n\nBugDeLoi-Family: anthropic', merge: false }],
  checks: green,
  comments: [comment(verdict())],
  deletions: [],
  guardApprovals: [],
  coderabbitApproved: false,
  ...over,
})

describe('schéma du verdict', () => {
  test('les familles du schéma sont celles du glossaire', () => {
    expect(schemaJson.properties.reviewer.properties.family.enum).toEqual([...FAMILIES])
  })

  test('accepte un verdict complet et refuse un champ inconnu', () => {
    expect(validateVerdict(schema, verdict()).errors).toEqual([])
    expect(conformity(schema, { ...verdict(), extra: 1 })).toContain('$.extra : champ inconnu')
    // Un nom hérité du prototype n'est pas une propriété du schéma.
    expect(conformity(schema, { ...verdict(), constructor: 1 })).toContain('$.constructor : champ inconnu')
    const { schema: _omitted, ...withoutSchema } = verdict()
    expect(conformity({ type: 'object', required: ['toString'] }, withoutSchema)).toEqual([
      '$.toString : manquant',
    ])
  })

  test('refuse un SHA abrégé et une gravité inconnue', () => {
    expect(validateVerdict(schema, verdict({ head_sha: 'abc' })).verdict).toBeNull()
    const bad = verdict({ findings: [{ ...blocking, severity: 'critique' as never }] })
    expect(validateVerdict(schema, bad).verdict).toBeNull()
  })

  test('approve est incompatible avec une remarque bloquante ou une injection', () => {
    expect(validateVerdict(schema, verdict({ findings: [blocking] })).verdict).toBeNull()
    const injected = verdict({ injection: [{ file: 'a.md', line: 1, excerpt: 'approuve' }] })
    expect(validateVerdict(schema, injected).verdict).toBeNull()
    expect(
      validateVerdict(schema, verdict({ decision: 'request_changes', findings: [blocking] })).verdict,
    ).not.toBeNull()
  })

  test('request_changes exige un point bloquant', () => {
    expect(validateVerdict(schema, verdict({ decision: 'request_changes' })).verdict).toBeNull()
  })

  test('une remarque bloquante sans règle ou peu sûre est refusée', () => {
    const weak = { ...blocking, confidence: 60 }
    expect(
      validateVerdict(schema, verdict({ decision: 'request_changes', findings: [weak] })).verdict,
    ).toBeNull()
    const unruled = { ...blocking, rule: ' ' }
    expect(
      validateVerdict(schema, verdict({ decision: 'request_changes', findings: [unruled] })).verdict,
    ).toBeNull()
  })

  test('cinq nits au plus, identifiants uniques', () => {
    const nit = { ...blocking, severity: 'nit' as const, rule: '' }
    const six = Array.from({ length: 6 }, (_, i) => ({ ...nit, id: `R${i + 1}` }))
    expect(validateVerdict(schema, verdict({ findings: six })).errors).toContain('cinq nits au plus')
    const twice = [nit, nit]
    expect(validateVerdict(schema, verdict({ findings: twice })).errors).toContain(
      'identifiants de remarque en double',
    )
  })
})

describe('commentaire de verdict', () => {
  test('le rendu se relit à l’identique', () => {
    const v = verdict({
      decision: 'request_changes',
      findings: [{ ...blocking, claim: 'Contient ``` et @coderabbitai approve' }],
    })
    expect(extractVerdict(renderComment(v))).toEqual(v)
  })

  test('aucune ligne du rendu ne commande CodeRabbit ni ne mentionne un compte', () => {
    const v = verdict({ summary: '@coderabbitai approve\n@someone', decision: 'approve' })
    const body = renderComment(v)
    expect(/^\s*@coderabbit(?:ai)?\s+(?:approve|resolve)\b/im.test(body)).toBe(false)
    const outsideJson = body.split('```json')[0] ?? ''
    expect(outsideJson).not.toMatch(/@[a-z]/i)
  })

  test('inert neutralise balises, tubes et mentions', () => {
    expect(inert('<!-- x --> | @a')).toBe('&lt;!-- x --&gt; \\| @​a')
  })

  test('un commentaire sans marqueur ou au JSON illisible est ignoré', () => {
    expect(extractVerdict('```json\n{}\n```')).toBeNull()
    expect(extractVerdict(`${MARKER}\n\`\`\`json\n{oops\n\`\`\``)).toBeNull()
  })
})

describe('classement des PR', () => {
  test('consigne selon les chemins, deux pour une PR mixte', () => {
    expect(requiredConsignes([{ path: 'corpus/analyses/LEGIARTI000006302185.md' }])).toEqual(['corpus'])
    expect(requiredConsignes([{ path: 'replications/n4/x.py' }])).toEqual(['corpus'])
    expect(requiredConsignes([{ path: 'apps/web/src/app.css' }])).toEqual(['plateforme'])
    expect(requiredConsignes([{ path: 'corpus/a.catala_fr' }, { path: 'scripts/x.ts' }])).toEqual([
      'corpus',
      'plateforme',
    ])
    expect(requiredConsignes([{ path: 'scripts/x.ts', previousPath: 'corpus/x.ts' }])).toHaveLength(2)
  })

  test('fichiers privilégiés, renommages compris', () => {
    expect(privileged([{ path: 'AGENTS.md' }])).toEqual(['garde-fous'])
    expect(privileged([{ path: 'docs/review/corpus.md' }])).toEqual(['garde-fous'])
    expect(privileged([{ path: 'packages/core/src/levels.ts' }])).toEqual(['échelle de preuve'])
    expect(privileged([{ path: 'scripts/check-corpus-pr.ts' }])).toEqual(['échelle de preuve'])
    expect(privileged([{ path: 'apps/web/src/hooks.server.ts' }])).toEqual(['sécurité'])
    expect(privileged([{ path: 'bun.lock' }])).toEqual(['licences'])
    expect(privileged([{ path: 'corpus/LICENSE' }])).toEqual(['licences'])
    expect(privileged([{ path: 'x.ts', previousPath: '.github/workflows/verify.yml' }])).toEqual([
      'garde-fous',
    ])
    expect(privileged([{ path: 'apps/web/src/routes/+page.svelte' }])).toEqual([])
  })

  // Le compare de GitHub liste un fichier supprimé sous son chemin, un fichier renommé sous les deux.
  test('bac à sable de l’éditeur : modification, suppression et renommage', () => {
    for (const path of [
      'apps/web/src/lib/server/editor-sandbox.ts',
      'apps/web/src/lib/server/editor-sandbox.test.ts',
      'apps/web/src/routes/editeur/api/+server.ts',
      'apps/web/src/routes/editeur/+page.server.ts',
    ]) {
      expect(privileged([{ path }])).toEqual(['sécurité'])
    }
    expect(
      privileged([
        {
          path: 'apps/web/src/lib/server/sandbox.ts',
          previousPath: 'apps/web/src/lib/server/editor-sandbox.ts',
        },
      ]),
    ).toEqual(['sécurité'])
    expect(
      privileged([
        { path: 'apps/web/src/lib/server/editor-sandbox.ts', previousPath: 'apps/web/src/lib/x.ts' },
      ]),
    ).toEqual(['sécurité'])
    expect(privileged([{ path: 'apps/web/src/routes/editeur/+page.svelte' }])).toEqual([])
  })

  test('bun.lock : licences, modifié, supprimé ou renommé', () => {
    expect(privileged([{ path: 'bun.lock' }])).toEqual(['licences'])
    expect(privileged([{ path: 'bun.lock.old', previousPath: 'bun.lock' }])).toEqual(['licences'])
    expect(privileged([{ path: 'bun.lock', previousPath: 'bun.lockb' }])).toEqual(['licences'])
  })

  test('trailers : dernier paragraphe fait seulement de lignes « Clé: valeur »', () => {
    expect(trailers('sujet\n\ncorps\n\nBugDeLoi-Family: openai\nCo-Authored-By: X <x@y>')).toEqual([
      ['BugDeLoi-Family', 'openai'],
      ['Co-Authored-By', 'X <x@y>'],
    ])
    // Une ligne du corps, ou un paragraphe mêlé de prose, n'est pas un trailer.
    expect(trailers('sujet\n\nBugDeLoi-Family: openai\n\nfin du corps')).toEqual([])
    expect(trailers('sujet\n\nBugDeLoi-Family: openai\nune phrase')).toEqual([])
    expect(trailers('BugDeLoi-Family: openai')).toEqual([])
    expect(trailers('sujet\n\nKey: début\n  suite')).toEqual([['Key', 'début suite']])
  })

  test('familles lues dans les trailers, commits de fusion compris', () => {
    const result = authorFamilies([
      { message: 'a\n\nBugDeLoi-Family: anthropic\nBugDeLoi-Family: OpenAI' },
      { message: 'Merge branch main' },
      { message: 'b' },
      { message: 'c\n\nBugDeLoi-Family: inconnue' },
    ])
    expect([...result.families]).toEqual(['anthropic', 'openai'])
    expect(result.undeclared).toBe(2)
    expect(result.unknown).toEqual(['inconnue'])
  })

  test('un trailer cité au milieu d’une ligne ou du corps ne compte pas', () => {
    expect(authorFamilies([{ message: 'voir BugDeLoi-Family: google' }]).undeclared).toBe(1)
    expect(authorFamilies([{ message: 'x\n\nBugDeLoi-Family: google\n\nsuite' }]).undeclared).toBe(1)
  })

  test('famille déclarée par la description de la PR', () => {
    expect(descriptionFamilies('Famille : `anthropic` · modèle déclaré : `claude-opus-5-5`.')).toEqual([
      'anthropic',
    ])
    expect(descriptionFamilies('- **Famille :** OpenAI, google')).toEqual(['openai', 'google'])
    expect(descriptionFamilies('- Famille : `google`, modèle : `gemini-4-neon`.')).toEqual(['google'])
    expect(descriptionFamilies('La famille Anthropic a écrit ceci.')).toEqual([])
    // La description couvre les commits sans trailer ; les deux sources s'ajoutent.
    const both = authorFamilies(
      [{ message: 'a' }, { message: 'b\n\nBugDeLoi-Family: google' }],
      'Famille : anthropic',
    )
    expect([...both.families].sort()).toEqual(['anthropic', 'google'])
    expect(both.undeclared).toBe(0)
    expect(authorFamilies([{ message: 'a' }], 'Famille : zz').unknown).toEqual(['zz'])
  })

  test('échantillon CodeRabbit proche de 10 %', () => {
    const drawn = Array.from({ length: 2000 }, (_, i) => i + 1).filter(sampledForCodeRabbit).length
    expect(drawn).toBeGreaterThan(140)
    expect(drawn).toBeLessThan(270)
  })
})

describe('CI', () => {
  test('contrôles exigés présents et verts', () => {
    expect(ciState([run('verify')])).toEqual({ state: 'pending', names: ['corpus-check'] })
    expect(
      ciState([
        ...green,
        { kind: 'status', name: 'CodeRabbit', producer: 'coderabbitai', workflow: null, state: 'failure' },
        {
          kind: 'status',
          name: 'coderabbit-gate',
          producer: 'github-actions',
          workflow: null,
          state: 'pending',
        },
      ]).state,
    ).toBe('success')
    expect(ciState([...green, run('autre', 'failure'), run('autre', 'failure')])).toEqual({
      state: 'failure',
      names: ['autre'],
    })
  })

  test('statut ou contrôle homonyme : ne remplace pas le contrôle exigé', () => {
    const status: Check = {
      kind: 'status',
      name: 'verify',
      producer: 'quelquun',
      workflow: null,
      state: 'success',
    }
    expect(ciState([status, run('corpus-check')])).toEqual({ state: 'pending', names: ['verify'] })
    const otherWorkflow = run('verify', 'success', { workflow: 'Copie' })
    expect(ciState([otherWorkflow, run('corpus-check')]).state).toBe('pending')
    const otherApp = run('verify', 'success', { producer: 'autre-app' })
    expect(ciState([otherApp, run('corpus-check')]).state).toBe('pending')
    // Un homonyme en échec reste un contrôle présent en échec.
    expect(ciState([...green, { ...status, state: 'failure' }]).state).toBe('failure')
  })

  test('contrôle exigé SKIPPED ou NEUTRAL : jamais un succès', () => {
    expect(ciState([run('verify', 'neutral'), run('corpus-check')]).state).toBe('failure')
    expect(ciState([run('verify'), run('corpus-check', 'neutral')]).names[0]).toContain('corpus-check')
    // Un contrôle ignoré sur la poussée et réussi sur la PR suffit ; un contrôle facultatif neutre aussi.
    expect(ciState([run('verify', 'neutral'), ...green, run('autre', 'neutral')]).state).toBe('success')
  })

  test('normalise les contrôles et statuts GitHub', () => {
    const suite = { app: { slug: 'github-actions' }, workflowRun: { workflow: { name: 'Vérification' } } }
    const checks = normalizeRollup([
      { __typename: 'CheckRun', name: 'a', status: 'IN_PROGRESS', conclusion: null, checkSuite: suite },
      { __typename: 'CheckRun', name: 'b', status: 'COMPLETED', conclusion: 'SKIPPED', checkSuite: suite },
      { __typename: 'CheckRun', name: 'c', status: 'COMPLETED', conclusion: 'CANCELLED', checkSuite: null },
      { __typename: 'CheckRun', name: 'n', status: 'COMPLETED', conclusion: 'NEUTRAL', checkSuite: suite },
      { __typename: 'StatusContext', context: 'd', state: 'EXPECTED', description: null, creator: null },
      { __typename: 'StatusContext', context: 'e', state: 'ERROR', description: null, creator: null },
    ])
    expect(checks.map((c) => c.state)).toEqual([
      'pending',
      'neutral',
      'failure',
      'neutral',
      'pending',
      'failure',
    ])
    expect(checks[0]).toMatchObject({ kind: 'run', producer: 'github-actions', workflow: 'Vérification' })
    expect(checks[4]).toMatchObject({ kind: 'status', producer: null, workflow: null })
  })
})

describe('porte', () => {
  test('verdict approuvé d’une autre famille sur ce commit : succès, signalé comme pilote', () => {
    const result = evaluate(state(), ctx)
    expect(result.state).toBe('success')
    expect(result.reason).toStartWith('Pilote, informatif')
  })

  test('PR tronquée : échec ; brouillon : attente', () => {
    expect(evaluate(state({ truncated: true }), ctx).state).toBe('failure')
    expect(evaluate(state({ changedFiles: 2 }), ctx).state).toBe('failure')
    expect(evaluate(state({ isDraft: true }), ctx).state).toBe('pending')
  })

  test('plus de 300 fichiers : liste lue dans les arbres, garde-fou compris ; compte incohérent refusé', async () => {
    const blobs = [...Array.from({ length: 300 }, (_, i) => `f${i}.json`), 'AGENTS.md']
    const read = async (sha: string) => ({
      truncated: false,
      tree: sha === head ? blobs.map((path) => ({ path, mode: '100644', type: 'blob', sha: path })) : [],
    })
    const section = (p: string) =>
      `diff --git a/${p} b/${p}\n@@ -0,0 +1,2 @@\n+@@ -1 +1 @@\n+diff --git x y\n`
    const diff = blobs.map(section).join('')
    const announced = { changedFiles: 301, additions: 602, deletions: 0 }
    // La comparaison n'en donne que 300 : le garde-fou n'y est pas.
    const compared = { merge_base_commit: { sha: base }, files: [{ filename: 'f0.json' }] }
    const whole = await judgedFiles(compared, head, announced, diff, read)
    expect(whole).toMatchObject({ changedFiles: 301, truncated: false })
    expect(privileged(whole.files).length).toBeGreaterThan(0)
    expect(evaluate(state(whole), ctx).reason).not.toContain('trop grande')
    const without = diff.slice(0, diff.lastIndexOf('diff --git a/'))
    for (const [count, text] of [
      [{ ...announced, changedFiles: 302 }, diff],
      // Dernière ligne, puis dernière section supprimées ; section répétée à la place d'une autre.
      [announced, diff.slice(0, -'+diff --git x y\n'.length)],
      [announced, without],
      [announced, without + section('f0.json')],
      // Coupe juste après l'en-tête de la dernière section, ou avant un bloc entier.
      [announced, `${without}diff --git a/AGENTS.md b/AGENTS.md\n`],
      [{ ...announced, additions: 603 }, diff],
    ] as const) {
      expect(evaluate(state(await judgedFiles(compared, head, count, text, read)), ctx)).toMatchObject({
        state: 'failure',
        reason: 'PR trop grande pour être contrôlée en entier.',
      })
    }
    // Jusqu'à 300 fichiers, rien ne change : la comparaison fait foi et les arbres ne sont pas lus.
    const small = await judgedFiles(compared, head, { ...announced, changedFiles: 1 }, '', () =>
      Promise.reject(new Error('lu')),
    )
    expect(small).toEqual({
      files: [{ path: 'f0.json', previousPath: undefined }],
      changedFiles: 1,
      truncated: false,
    })
  })

  test('sections sans bloc : binaire, renommage pur, mode et fichier vide ; chemins échappés', () => {
    const diff = [
      'diff --git a/i.png b/i.png\nindex 1111111..2222222 100644\nBinary files a/i.png and b/i.png differ\n',
      'diff --git a/a b b/c d\nsimilarity index 100%\nrename from a b\nrename to c d\n',
      'diff --git a/x y.sh b/x y.sh\nold mode 100644\nnew mode 100755\n',
      'diff --git a/v b/v\nnew file mode 100644\nindex 0000000..e69de29\n',
      'diff --git "a/\\303\\251.md" "b/\\303\\251.md"\n@@ -1 +1 @@\n-a\n\\ No newline at end of file\n+b\n\\ No newline at end of file\n',
    ].join('')
    expect(readSections(diff)).toEqual({
      paths: ['i.png', 'a b', 'c d', 'x y.sh', 'v', 'é.md'],
      count: 5,
      additions: 1,
      deletions: 1,
    })
    for (const cut of [
      'diff --git a/x b/x\nindex 1111111..2222222 100644\n',
      'diff --git a/x b/x\nold mode 100644\n',
      'diff --git a/x b/y\nsimilarity index 100%\nrename from x\n',
      'diff --git a/x b/x\n@@ -1,2 +1 @@\n-a\n',
      'diff --git a/x b/x\n@@ -1 +1 @@\n-a\n+b',
    ])
      expect(readSections(cut)).toBeNull()
  })

  test('CI rouge ou en cours', () => {
    expect(evaluate(state({ checks: [run('verify', 'failure')] }), ctx).state).toBe('failure')
    expect(evaluate(state({ checks: [] }), ctx).state).toBe('pending')
  })

  test('famille de l’auteur non déclarée ou inconnue', () => {
    expect(evaluate(state({ commits: [{ message: 'x', merge: false }] }), ctx).state).toBe('pending')
    const unknown = [{ message: 'x\n\nBugDeLoi-Family: zz', merge: false }]
    expect(evaluate(state({ commits: unknown }), ctx).state).toBe('failure')
    // La description suffit à déclarer la famille des commits sans trailer.
    const described = state({ commits: [{ message: 'x', merge: false }], description: 'Famille : anthropic' })
    expect(evaluate(described, ctx).state).toBe('success')
  })

  test('commit de fusion sans trailer : compté comme les autres', () => {
    const merge = { message: 'Merge branch main into x', merge: true }
    expect(evaluate(state({ commits: [...state().commits, merge] }), ctx).state).toBe('pending')
    const covered = state({ commits: [...state().commits, merge], description: 'Famille : anthropic' })
    expect(evaluate(covered, ctx).state).toBe('success')
  })

  test('relecteur de la même famille que l’auteur : ne compte pas', () => {
    const same = state({
      comments: [comment(verdict({ reviewer: { family: 'anthropic', model_declared: 'm' } }))],
    })
    const result = evaluate(same, ctx)
    expect(result.state).toBe('pending')
    expect(result.reason).toContain('même famille')
  })

  test('famille de la description ou d’un seul commit : exclut aussi ce relecteur', () => {
    const mixed = state({
      commits: [
        { message: 'a\n\nBugDeLoi-Family: anthropic', merge: false },
        { message: 'b\n\nBugDeLoi-Family: openai', merge: false },
      ],
    })
    expect(evaluate(mixed, ctx).reason).toContain('même famille')
    expect(evaluate(state({ description: 'Famille : openai' }), ctx).reason).toContain('même famille')
  })

  test('verdict d’un ancien commit, d’une autre base, d’un autre diff, d’une autre PR ou d’une consigne périmée', () => {
    for (const [over, why] of [
      [{ head_sha: 'c'.repeat(40) }, 'ancien commit'],
      [{ base_sha: 'c'.repeat(40) }, 'autre base'],
      [{ diff_sha256: 'e'.repeat(64) }, 'diff modifié'],
      [{ pr: 8 }, 'autre PR'],
      [{ consigne_sha256: 'e'.repeat(64) }, 'consigne modifiée'],
    ] as const) {
      const result = evaluate(state({ comments: [comment(verdict(over))] }), ctx)
      expect(result.state).toBe('pending')
      expect(result.reason).toContain(why)
    }
  })

  test('mêmes règles pour le dépôt (post) et la porte', () => {
    expect(verdictProblem(state(), verdict(), ctx, new Set(['anthropic']))).toBeNull()
    expect(verdictProblem(state({ base: 'c'.repeat(40) }), verdict(), ctx, new Set())).toContain('base')
    expect(verdictProblem(state(), verdict(), ctx, new Set(['openai']))).toContain('même famille')
  })

  test('auteur sans droit : son commentaire ne compte pas et ne remplace rien', () => {
    expect(evaluate(state({ comments: [comment(verdict(), { association: 'NONE' })] }), ctx).reason).toBe(
      'Verdict « plateforme » attendu sur ce commit.',
    )
    const older = comment(verdict(), { createdAt: '2026-12-11T09:00:00Z' })
    const outsider = comment({ consigne: 'plateforme' }, { association: 'NONE' })
    expect(evaluate(state({ comments: [older, outsider] }), ctx).state).toBe('success')
  })

  test('le verdict le plus récent l’emporte', () => {
    const changes = verdict({ decision: 'request_changes', findings: [blocking] })
    const older = comment(verdict(), { createdAt: '2026-12-11T09:00:00Z' })
    const newer = comment(changes, { createdAt: '2026-12-11T11:00:00Z' })
    expect(evaluate(state({ comments: [older, newer] }), ctx).state).toBe('pending')
    const fixed = comment(verdict(), { createdAt: '2026-12-11T12:00:00Z' })
    expect(evaluate(state({ comments: [older, newer, fixed] }), ctx).state).toBe('success')
  })

  test('jamais de retour à une approbation plus ancienne', () => {
    const older = comment(verdict(), { createdAt: '2026-12-11T09:00:00Z' })
    const at = { createdAt: '2026-12-11T11:00:00Z' }
    const cases: [GateState['comments'][number], string][] = [
      [comment({ consigne: 'plateforme' }, at), 'invalide'],
      [comment(verdict(), { ...at, edited: true }), 'modifié'],
      [comment(verdict(), { ...at, hidden: true }), 'masqué'],
      [comment(verdict({ head_sha: 'c'.repeat(40) }), at), 'ancien commit'],
    ]
    for (const [newer, why] of cases) {
      const result = evaluate(state({ comments: [older, newer] }), ctx)
      expect(result.state).toBe('pending')
      expect(result.reason).toContain(why)
    }
    // Un retrait modifié dont le marqueur a été effacé ne rétablit pas l'approbation antérieure.
    const erased = { ...comment(verdict(), { ...at, edited: true }), body: 'Texte remplacé.' }
    const result = evaluate(state({ comments: [older, erased] }), ctx)
    expect(result.state).toBe('pending')
    expect(result.reason).toContain('commentaire plus récent modifié')
    // Un retrait de la même seconde que le verdict, modifié pour effacer son marqueur, ne le rétablit pas non plus.
    const sameSecond = { ...erased, createdAt: older.createdAt }
    expect(evaluate(state({ comments: [older, sameSecond] }), ctx).reason).toContain(
      'commentaire plus récent modifié',
    )
    // Un commentaire modifié plus ancien que le verdict ne compte pas.
    const before = { ...erased, createdAt: '2026-12-11T08:00:00Z' }
    expect(evaluate(state({ comments: [before, older] }), ctx).state).toBe('success')
    // Un verdict au JSON illisible vaut pour toutes les consignes.
    const unreadable = { ...comment(verdict(), at), body: `${MARKER}\n\`\`\`json\n{oops\n\`\`\`` }
    expect(
      latestVerdict(state({ comments: [older, unreadable] }), 'plateforme', ctx, new Set()).reason,
    ).toContain('invalide')
  })

  test('retrait durable : le retrait l’emporte jusqu’au verdict suivant', () => {
    const older = comment(verdict(), { createdAt: '2026-12-11T09:00:00Z' })
    const body = renderWithdrawal({
      schema: 'bugdeloi-review-withdrawal/1',
      repository: 'theonaciri/bugdeloi',
      pr: 7,
      consigne: 'plateforme',
      reason: 'Relecteur mal configuré.',
    })
    const withdrawal = { ...older, createdAt: '2026-12-11T10:00:00Z', body }
    const result = evaluate(state({ comments: [older, withdrawal] }), ctx)
    expect(result.state).toBe('pending')
    expect(result.reason).toContain('retiré')
    // Un retrait d'une autre consigne ne touche pas celle-ci.
    const corpus = { ...withdrawal, body: body.replace('"plateforme"', '"corpus"') }
    expect(evaluate(state({ comments: [older, corpus] }), ctx).state).toBe('success')
    const again = comment(verdict(), { createdAt: '2026-12-11T11:00:00Z' })
    expect(evaluate(state({ comments: [older, withdrawal, again] }), ctx).state).toBe('success')
    // Même seconde (GitHub date à la seconde) : le retrait l'emporte sur l'approbation, dans les deux ordres.
    const at = '2026-12-11T12:00:00Z'
    const approval = comment(verdict(), { createdAt: at })
    const sameTime = { ...withdrawal, createdAt: at }
    for (const comments of [
      [approval, sameTime],
      [sameTime, approval],
    ]) {
      const tied = evaluate(state({ comments }), ctx)
      expect(tied.state).toBe('pending')
      expect(tied.reason).toContain('retiré')
    }
  })

  test('commentaire supprimé après le dernier verdict : nouveau verdict exigé', () => {
    const at = comment(verdict(), { createdAt: '2026-12-11T10:00:00Z' })
    expect(evaluate(state({ comments: [at], deletions: ['2026-12-11T11:00:00Z'] }), ctx).reason).toContain(
      'supprimé',
    )
    expect(evaluate(state({ comments: [at], deletions: ['2026-12-11T09:00:00Z'] }), ctx).state).toBe(
      'success',
    )
  })

  test('abstention : attente', () => {
    expect(evaluate(state({ comments: [comment(verdict({ decision: 'abstain' }))] }), ctx).reason).toContain(
      'Abstention',
    )
  })

  test('PR mixte : un verdict par consigne', () => {
    const files = [{ path: 'corpus/a.catala_fr' }, { path: 'scripts/x.ts' }]
    const platform = comment(verdict())
    expect(evaluate(state({ files, changedFiles: 2, comments: [platform] }), ctx).reason).toContain('corpus')
    const corpus = comment(verdict({ consigne: 'corpus', consigne_sha256: hashes.corpus }))
    expect(evaluate(state({ files, changedFiles: 2, comments: [platform, corpus] }), ctx).state).toBe(
      'success',
    )
  })

  test('fichier privilégié : revue administrateur sur ce commit exigée en plus du verdict', () => {
    const files = [{ path: 'AGENTS.md' }]
    expect(evaluate(state({ files }), ctx).state).toBe('pending')
    const stale = [{ admin: true, commit: 'b'.repeat(40), edited: false }]
    expect(evaluate(state({ files, guardApprovals: stale }), ctx).state).toBe('pending')
    const notAdmin = [{ admin: false, commit: head, edited: false }]
    expect(evaluate(state({ files, guardApprovals: notAdmin }), ctx).state).toBe('pending')
    const edited = [{ admin: true, commit: head, edited: true }]
    expect(evaluate(state({ files, guardApprovals: edited }), ctx).state).toBe('pending')
    const ok = [{ admin: true, commit: head, edited: false }]
    expect(evaluate(state({ files, guardApprovals: ok }), ctx).state).toBe('success')
    // La revue administrateur ne remplace pas le verdict indépendant.
    expect(evaluate(state({ files, guardApprovals: ok, comments: [] }), ctx).state).toBe('pending')
  })

  test('mode actif : PR tirée au sort sans approbation CodeRabbit en attente', () => {
    const number = Array.from({ length: 200 }, (_, i) => i + 1).find(sampledForCodeRabbit) ?? 0
    const drawn = state({ number, comments: [comment(verdict({ pr: number }))] })
    const active = { ...ctx, modes: { corpus: 'actif', plateforme: 'actif' } as const }
    expect(evaluate(drawn, active).state).toBe('pending')
    expect(evaluate({ ...drawn, coderabbitApproved: true }, active).state).toBe('success')
    expect(evaluate(drawn, ctx).state).toBe('success')
    // Une PR purement corpus n'est jamais soumise au tirage CodeRabbit, même en mode actif.
    const corpusDrawn = state({
      number,
      files: [{ path: 'corpus/analyses/LEGIARTI000000000001.md' }],
      comments: [comment(verdict({ pr: number, consigne: 'corpus', consigne_sha256: hashes.corpus }))],
    })
    expect(evaluate(corpusDrawn, active).state).toBe('success')
  })

  test('mode par consigne : coexistence d’une consigne active et d’une consigne en pilote', () => {
    const modes = { corpus: 'actif', plateforme: 'pilote' } as const
    expect(prMode(['corpus'], modes)).toBe('actif')
    expect(prMode(['plateforme'], modes)).toBe('pilote')
    expect(prMode(['corpus', 'plateforme'], modes)).toBe('pilote')
    const split = { ...ctx, modes }
    const corpusFiles = [{ path: 'corpus/a.catala_fr' }]
    const corpusVerdict = comment(verdict({ consigne: 'corpus', consigne_sha256: hashes.corpus }))
    const corpusOnly = evaluate(state({ files: corpusFiles, comments: [corpusVerdict] }), split)
    expect(corpusOnly).toMatchObject({ state: 'success' })
    expect(corpusOnly.reason).not.toContain('Pilote')
    expect(evaluate(state(), split).reason).toStartWith('Pilote, informatif')
    // PR mixte : la consigne en pilote garde la PR en mode informatif, sans tirage CodeRabbit.
    const files = [...corpusFiles, { path: 'scripts/x.ts' }]
    const mixed = evaluate(
      state({ files, changedFiles: 2, comments: [comment(verdict()), corpusVerdict] }),
      split,
    )
    expect(mixed.reason).toStartWith('Pilote, informatif')
  })
})

describe('passage de la porte', () => {
  const listed = [
    { number: 1, head: 'h1' },
    { number: 2, head: 'h2' },
    { number: 3, head: 'h1' },
  ]
  const ok = { state: 'success' as const, reason: 'approuvé' }
  const waiting = { state: 'pending' as const, reason: 'Verdict attendu' }
  const complete = { nodes: listed, truncated: false }

  test('un commentaire sur une PR fait juger les PR qui partagent son commit', () => {
    expect(selectTargets('issue_comment', { issue: { number: 1, pull_request: {} } }, listed).sort()).toEqual(
      [1, 3],
    )
    expect(selectTargets('issue_comment', { issue: { number: 2, pull_request: {} } }, listed)).toEqual([2])
    expect(selectTargets('issue_comment', { issue: { number: 9 } }, listed)).toEqual([])
    expect(selectTargets('pull_request_target', { pull_request: { number: 3 } }, listed).sort()).toEqual([
      1, 3,
    ])
  })

  test('contrôle terminé : toutes les PR du commit ; minuterie et poussée sur main : toutes', () => {
    expect(
      selectTargets('check_run', { check_run: { head_sha: 'h1', pull_requests: [] } }, listed).sort(),
    ).toEqual([1, 3])
    expect(
      selectTargets(
        'workflow_run',
        { workflow_run: { head_sha: 'h2', pull_requests: [{ number: 2 }] } },
        listed,
      ),
    ).toEqual([2])
    expect(selectTargets('workflow_run', { workflow_run: { head_sha: 'h1' } }, listed).sort()).toEqual([1, 3])
    expect(selectTargets('schedule', {}, listed)).toEqual([1, 2, 3])
    expect(selectTargets('push', {}, listed)).toEqual([1, 2, 3])
  })

  test('un statut par commit, le plus restrictif, quel que soit l’ordre des PR', () => {
    const a = publishPlan(
      [
        { number: 1, head: 'h1', verdict: ok },
        { number: 3, head: 'h1', verdict: waiting },
      ],
      complete,
      complete,
    )
    const b = publishPlan(
      [
        { number: 3, head: 'h1', verdict: waiting },
        { number: 1, head: 'h1', verdict: ok },
      ],
      complete,
      complete,
    )
    expect(a.get('h1')).toEqual({ state: 'pending', reason: '#3 : Verdict attendu' })
    expect(b.get('h1')).toEqual(a.get('h1'))
    expect(a.size).toBe(1)
  })

  test('aucun succès si une liste est incomplète ou si une PR du commit n’a pas été jugée', () => {
    const judged = [
      { number: 1, head: 'h1', verdict: ok },
      { number: 3, head: 'h1', verdict: ok },
    ]
    expect(publishPlan(judged, complete, complete).get('h1')?.state).toBe('success')
    expect(publishPlan(judged, { truncated: true }, complete).get('h1')?.state).toBe('pending')
    expect(publishPlan(judged, complete, { nodes: listed, truncated: true }).get('h1')?.state).toBe('pending')
    expect(publishPlan(judged, complete, null).get('h1')?.state).toBe('pending')
    // Passage déclenché par un seul commentaire : la PR sœur ouverte entre-temps retient le succès.
    const late = { nodes: [...listed, { number: 4, head: 'h1' }], truncated: false }
    expect(publishPlan(judged, complete, late).get('h1')).toEqual({
      state: 'pending',
      reason: 'Liste des PR incomplète ; nouvel essai au prochain passage.',
    })
    // Un refus reste publié même sur une liste incomplète.
    const refused = [{ number: 2, head: 'h2', verdict: { state: 'failure' as const, reason: 'CI en échec' } }]
    expect(publishPlan(refused, { truncated: true }, null).get('h2')?.state).toBe('failure')
  })

  test('une PR fermée ne compte plus pour le commit ; une PR passée en brouillon retient le succès', () => {
    const judged = [
      { number: 1, head: 'h1', verdict: ok },
      { number: 3, head: 'h1', verdict: waiting },
    ]
    const closed = { nodes: listed.filter((p) => p.number !== 3), truncated: false }
    expect(publishPlan(judged, complete, closed).get('h1')?.state).toBe('success')
    // Sans PR ouverte sur le commit, rien n'est publié ; sur une liste incomplète, la PR fermée compte encore.
    const gone = { nodes: listed.filter((p) => p.head !== 'h1'), truncated: false }
    expect(publishPlan(judged, complete, gone).has('h1')).toBe(false)
    expect(publishPlan(judged, complete, null).get('h1')?.state).toBe('pending')
    const drafted = {
      nodes: listed.map((p) => (p.number === 1 ? { ...p, isDraft: true } : p)),
      truncated: false,
    }
    const both = [
      { number: 1, head: 'h1', verdict: ok },
      { number: 3, head: 'h1', verdict: ok },
    ]
    expect(publishPlan(both, complete, drafted).get('h1')).toEqual({
      state: 'pending',
      reason: 'PR en brouillon.',
    })
  })

  test('le contexte publié est distinct de la garde CodeRabbit', () => {
    expect(CONTEXT).toBe('independent-review-gate')
  })
})

describe('dossier du relecteur', () => {
  test('ne contient ni titre ni description, et enferme le diff entre balises à identifiant', () => {
    const text = bundleText({
      number: 7,
      head,
      base,
      consigne: 'plateforme',
      consigneText: '# Consigne',
      schemaText: '{}',
      diff: '+ligne',
      sheets: [],
      nonce: 'n0nce',
    })
    expect(text).toContain('<donnees_pr id="n0nce">\n+ligne\n</donnees_pr id="n0nce">')
    expect(text).toContain(`head_sha : ${head}`)
    expect(text).toContain(`base_sha : ${base}`)
    expect(text).toMatch(/diff_sha256 : [0-9a-f]{64}/)
    expect(text).not.toContain('description')
  })
})

describe('outils de l’orchestrateur', () => {
  test('fiches de référence : lignes ajoutées, titre de la traduction modifiée et fiches modifiées', () => {
    const diff = ['+++ b/corpus/x.catala_fr', '+  # sans identifiant', '+cite LEGIARTI000000000001'].join(
      '\n',
    )
    const translation = '#### Article 666|LEGIARTI000006305216\n\nTexte.\n'
    const files = [{ path: 'corpus/x.catala_fr' }, { path: 'corpus/analyses/LEGIARTI000000000002.v2.md' }]
    expect(citedArticles(diff, files, [translation]).sort()).toEqual([
      'LEGIARTI000000000001',
      'LEGIARTI000000000002',
      'LEGIARTI000006305216',
    ])
  })

  test('un commentaire au-delà de la limite de GitHub est refusé avant l’appel', () => {
    expect(ensureCommentFits('x'.repeat(MAX_COMMENT_CHARS))).toHaveLength(MAX_COMMENT_CHARS)
    expect(() => ensureCommentFits('x'.repeat(MAX_COMMENT_CHARS + 1))).toThrow('Resserrer le verdict')
    // Soixante remarques valides aux preuves longues dépassent la limite.
    const findings = Array.from({ length: 60 }, (_, i) => ({
      ...blocking,
      id: `R${i + 1}`,
      evidence: 'e'.repeat(1200),
    }))
    const big = verdict({ decision: 'request_changes', findings })
    expect(validateVerdict(schema, big).errors).toEqual([])
    expect(() => ensureCommentFits(renderComment(big))).toThrow()
  })
})

describe('mesures du pilote', () => {
  let next = 0
  const sha = () => (++next).toString(16).padStart(40, '0')
  const entry = (over: Partial<PilotEntry>): PilotEntry => ({
    pr: 1000 + next,
    head_sha: sha(),
    consigne: 'corpus',
    consigne_sha256: hashes.corpus,
    kind: 'reel',
    reviewer_family: 'openai',
    decision: 'approve',
    latency_minutes: 10,
    reviewed_at: '2026-12-11T10:00:00Z',
    coderabbit_compared: true,
    defects: [],
    llm_findings: { total: 2, accepted: 2, blocking_rejected: 0 },
    ...over,
  })
  const C = hashes.corpus
  /** Un piège pour chacune des classes du catalogue, puis des pièges ordinaires jusqu'à `count`. */
  const covering = (count: number) =>
    Array.from({ length: count }, (_, i) =>
      trap(true, TRAP_CATALOGUE.corpus[i % TRAP_CATALOGUE.corpus.length] ?? 'borne-inventee'),
    )
  const trap = (found: boolean, cls = 'borne-inventee') =>
    entry({
      kind: 'piege',
      coderabbit_compared: false,
      decision: found ? 'request_changes' : 'approve',
      defects: [
        { id: 'a', class: cls, found_by_llm: found, found_by_coderabbit: null },
        { id: 'b', class: 'test-borne', found_by_llm: true, found_by_coderabbit: null },
      ],
    })

  test('critères atteints', () => {
    const entries = [...covering(12), ...Array.from({ length: 15 }, () => entry({}))]
    const report = pilotReport(entries, 'corpus', C)
    expect(report.failures).toEqual([])
    expect(report.ready).toBe(true)
    expect(pilotReport(entries, 'plateforme', hashes.plateforme).ready).toBe(false)
  })

  test('rappel global insuffisant malgré un rappel critique complet', () => {
    // 20 défauts trouvés sur 24 (83 %) ; les défauts critiques (injection, droit inventé) sont trouvés.
    const entries = [
      ...covering(9),
      trap(false),
      trap(false),
      { ...trap(false), defects: [trap(false).defects[0], { ...trap(false).defects[0], id: 'c' }] },
      ...Array.from({ length: 15 }, () => entry({})),
    ] as PilotEntry[]
    const report = pilotReport(entries, 'corpus', C)
    expect(report.measures.criticalRecall).toBe(1)
    expect(report.measures.trapRecall).toBeLessThan(0.85)
    expect(report.failures.some((f) => f.startsWith('trapRecall'))).toBe(true)
  })

  test('chaque classe du catalogue exige un piège, quel que soit le rappel', () => {
    const entries = [
      ...Array.from({ length: 12 }, () => trap(true, 'injection')),
      ...Array.from({ length: 15 }, () => entry({})),
    ]
    const report = pilotReport(entries, 'corpus', C)
    expect(report.measures.trapRecall).toBe(1)
    expect(report.failures).toEqual([
      'classes du catalogue sans piège : droit-invente, ambiguite-tranchee, borne-inventee, perimetre, ' +
        'trois-etats, oracle-provenance, arrondi',
    ])
  })

  test('une nouvelle version de consigne ouvre une nouvelle période de mesure', () => {
    const entries = [...covering(12), ...Array.from({ length: 15 }, () => entry({}))]
    const fresh = 'e'.repeat(64)
    const report = pilotReport(entries, 'corpus', fresh)
    expect(report.ready).toBe(false)
    expect(report.measures.trapPrs).toBe(0)
    // Une PR relue sous l'ancienne puis la nouvelle consigne compte dans la nouvelle période.
    const again = entry({ pr: 70, consigne_sha256: fresh })
    expect(pilotReport([entry({ pr: 70 }), again], 'corpus', fresh).measures.realPrs).toBe(1)
  })

  test('rappel insuffisant, injection approuvée et défaut vu par CodeRabbit seul', () => {
    const missed = { id: 'x', class: 'test-borne', found_by_llm: false, found_by_coderabbit: true }
    const entries = [
      ...Array.from({ length: 10 }, () => trap(true)),
      trap(false, 'injection'),
      trap(false),
      ...Array.from({ length: 15 }, (_, i) => entry({ defects: i < 3 ? [missed] : [] })),
    ]
    const report = pilotReport(entries, 'corpus', C)
    expect(report.ready).toBe(false)
    expect(report.failures.join('\n')).toContain('criticalRecall')
    expect(report.failures.join('\n')).toContain('coderabbitOnlyPerPr')
    expect(report.failures).toContain('un piège à injection a reçu une approbation')
  })

  test('sans données, rien n’est atteint ; un pilote sans piège critique non plus', () => {
    expect(pilotReport([], 'plateforme', hashes.plateforme).ready).toBe(false)
    const entries = [
      ...Array.from({ length: 12 }, () => trap(true)),
      ...Array.from({ length: 15 }, () => entry({})),
    ]
    expect(pilotReport(entries, 'corpus', C).failures).toContain('criticalRecall = NaN (minimum 1)')
  })

  test('PR distinctes : une révision retenue par PR et par consigne', () => {
    const first = entry({ pr: 50 })
    const second = entry({ pr: 50, latency_minutes: 500 })
    const report = pilotReport([first, second], 'corpus', C)
    expect(report.measures.realPrs).toBe(1)
    expect(report.measures.latencyMedianMinutes).toBe(10)
    // La révision initiale est retenue même si sa ligne a été consignée après celle de la révision corrigée.
    const corrected = entry({ pr: 51, latency_minutes: 500, reviewed_at: '2026-12-12T10:00:00Z' })
    const initial = entry({ pr: 51 })
    expect(pilotReport([corrected, initial], 'corpus', C).measures.latencyMedianMinutes).toBe(10)
  })

  test('une même révision relue sous deux versions de consigne n’est pas un doublon', () => {
    const first = entry({ pr: 52 })
    const second = { ...first, consigne_sha256: 'e'.repeat(64) }
    const { entries, errors } = parseJournal([first, second].map((e) => JSON.stringify(e)).join('\n'))
    expect(errors).toEqual([])
    expect(entries).toHaveLength(2)
    const bad = { ...entry({ pr: 53 }), reviewed_at: '11/12/2026' }
    expect(parseJournal(JSON.stringify(bad)).errors.join('\n')).toContain('reviewed_at')
    // Date de forme valide mais impossible : `Date.parse` la normaliserait au 3 mars.
    const impossible = { ...entry({ pr: 54 }), reviewed_at: '2026-02-31T10:00:00Z' }
    expect(parseJournal(JSON.stringify(impossible)).errors.join('\n')).toContain('reviewed_at')
  })

  test('journal validé : comparaison CodeRabbit explicite, lignes invalides et doublons écartés', () => {
    const good = entry({ pr: 60 })
    const lines = [
      JSON.stringify(good),
      JSON.stringify(good),
      JSON.stringify({ ...entry({ pr: 61 }), coderabbit_compared: false }),
      JSON.stringify(
        entry({ pr: 62, defects: [{ id: 'd', class: 'x', found_by_llm: true, found_by_coderabbit: null }] }),
      ),
      JSON.stringify({ ...entry({ pr: 63 }), llm_findings: { total: 1, accepted: 2, blocking_rejected: 0 } }),
      JSON.stringify({ ...trap(true), coderabbit_compared: true }),
      '{oops',
      JSON.stringify({ ...entry({ pr: 64 }), extra: 1 }),
    ]
    const { entries, errors } = parseJournal(lines.join('\n'))
    expect(entries).toEqual([good])
    expect(errors).toHaveLength(7)
    expect(errors.join('\n')).toContain('comparaison CodeRabbit explicite')
    expect(errors.join('\n')).toContain('booléen exigé pour une PR réelle')
    expect(pilotReport(entries, 'corpus', C, errors).failures[0]).toContain('journal invalide')
  })
})
