import { expect, test } from 'bun:test'
import { REVIEW_OUTCOMES, REVIEW_REASONS } from '../packages/core/src/observations.ts'
import { createSql } from '../packages/db/src/index.ts'
import { TEST_DATABASE_URL, testDatabaseReachable } from '../packages/db/src/testing.ts'
import { aReexaminer, consigne, examiner, lireAvis, passage } from './examiner-observations.ts'
import { type Examinateur, lancer, lireAgy, lireClaude, Panne } from './lib/examinateurs.ts'

const ARTICLE = 'LEGIARTI999999997201'
const TEXTE = `L'employeur verse la prime au salarié. Le délai est de trois mois.`
const textes = new Map([[ARTICLE, TEXTE]])
const PASSAGE = 'Le délai est de trois mois.'
const rendu = (change: object = {}) =>
  JSON.stringify({
    avis: 'rien_trouve',
    motif: 'texte_confirme',
    passages: [{ article: ARTICLE, texte: PASSAGE }],
    ...change,
  })

test('la réponse est fermée : avis, motif de la liste et passages retrouvés dans les textes fournis', () => {
  const passages = [{ article: ARTICLE, passage: PASSAGE }]
  expect(lireAvis(rendu(), textes)).toEqual({ avis: 'rien_trouve', motif: 'texte_confirme', passages })
  expect(lireAvis(`\`\`\`json\n${rendu()}\n\`\`\``, textes)).toMatchObject({ passages })
  expect(lireAvis(rendu({ passages: [] }), textes)).toMatchObject({ passages: [] })
  for (const mauvais of [
    'Je refuse.',
    `Voici : ${rendu()}`,
    '[]',
    'null',
    rendu({ commentaire: 'texte libre' }),
    rendu({ avis: 'rejetee' }),
    rendu({ motif: 'calcul' }), // motif d'un autre avis
    rendu({ motif: 'toString' }),
    rendu({ passages: 'aucun' }),
    rendu({ passages: Array(4).fill({ article: ARTICLE, texte: PASSAGE }) }),
    rendu({ passages: [{ article: ARTICLE, texte: PASSAGE, note: 'x' }] }),
    rendu({ avis: 'element_nouveau', motif: 'calcul', passages: [] }),
  ])
    expect(lireAvis(mauvais, textes)).toBe('format')
  for (const p of [
    { article: ARTICLE, texte: 'Le délai est de six mois.' },
    { article: ARTICLE, texte: 'e délai est de trois mois.' },
    { article: 'LEGIARTI999999997299', texte: PASSAGE },
  ])
    expect(lireAvis(rendu({ passages: [p] }), textes)).toBe('passage')
})

test('la consigne nomme chaque avis et chaque motif', () => {
  for (const avis of REVIEW_OUTCOMES)
    for (const motif of Object.keys(REVIEW_REASONS[avis])) expect(consigne()).toContain(motif)
  // « Déjà essayée » serait faux pour un constat sans objection enregistrée : le motif est retiré, puis refusé.
  expect(consigne(['deja_essaye'])).not.toContain('deja_essaye')
  expect(lireAvis(rendu({ motif: 'deja_essaye' }), textes)).toMatchObject({ motif: 'deja_essaye' })
  expect(lireAvis(rendu({ motif: 'deja_essaye' }), textes, ['deja_essaye'])).toBe('format')
})

test('un passage contenu dans un autre n’est publié qu’une fois', async () => {
  const lit = (famille: Examinateur['famille'], ...cites: string[]): Examinateur => ({
    famille,
    lire: async () => ({
      texte: rendu({ passages: cites.map((texte) => ({ article: ARTICLE, texte })) }),
      usage: { entree: 0, sortie: 0, usd: null },
    }),
  })
  const resultat = await examiner({ donnees: '', textes, exclus: [] }, [
    lit('anthropic', 'délai est de trois mois', PASSAGE),
    lit('google', PASSAGE, 'verse la prime au salarié'),
  ])
  expect(resultat).toMatchObject({
    passages: [{ passage: PASSAGE }, { passage: 'verse la prime au salarié' }],
  })
})

test('un client qui annonce ou tente un outil est une panne', () => {
  const init = { type: 'system', subtype: 'init', tools: [], mcp_servers: [] }
  const fin = {
    type: 'result',
    is_error: false,
    result: 'ok',
    usage: { input_tokens: 2 },
    total_cost_usd: 0.1,
  }
  expect(lireClaude([init, fin])).toEqual({ texte: 'ok', usage: { entree: 2, sortie: 0, usd: 0.1 } })
  const appel = { type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Bash' }] } }
  for (const lignes of [
    [fin],
    [{ ...init, tools: ['Bash'] }, fin],
    [{ ...init, mcp_servers: [{ name: 'x' }] }, fin],
    [init, appel, fin],
    [init, { ...fin, is_error: true }],
    [init],
  ])
    expect(() => lireClaude(lignes)).toThrow(Panne)

  const debut = { event: 'init', init: { agent: 'examinateur', tools: ['run_command'] } }
  const etape = (step_type: string) => ({ event: 'step_update', step_update: { step_type } })
  const bout = { event: 'result', result: { status: 'SUCCESS', response: 'ok', usage: {} } }
  expect(lireAgy([debut, etape('user_input'), etape('agent_response'), bout]).texte).toBe('ok')
  for (const lignes of [
    [bout],
    [{ event: 'init', init: {} }, bout],
    [debut, etape('tool'), bout],
    [debut, { event: 'result', result: { status: 'ERROR', response: 'ok' } }],
  ])
    expect(() => lireAgy(lignes)).toThrow(Panne)
})

test('un client bloqué, bavard ou en échec est coupé, sans rien répéter de sa sortie', async () => {
  const essai = (code: string, delai?: number) => lancer(['sh', '-c', code], '/tmp', 'PRIVÉ', delai)
  const debut = performance.now()
  for (const appel of [
    () => essai('exec sleep 20', 200),
    () => essai('cat; cat >&2; exit 3'),
    () => essai('echo "{illisible PRIVÉ"'),
    () => essai('exec yes'),
  ]) {
    const erreur = await appel().then(
      () => null,
      (e: Error) => e,
    )
    expect(erreur).toBeInstanceOf(Panne)
    expect(String(erreur)).not.toContain('PRIVÉ')
  }
  expect(performance.now() - debut).toBeLessThan(8_000)
  const [env] = await essai('printf \'{"base":"%s"}\' "$DATABASE_URL$TEST_DATABASE_URL"')
  expect(env).toEqual({ base: '' })
})

const reachable = await testDatabaseReachable()
test.skipIf(!reachable)('un passage complet, avec des examinateurs simulés', async () => {
  const schema = `examen_${crypto.randomUUID().replaceAll('-', '')}`
  const options = { max: 1, idle_timeout: 0, connection: { search_path: `${schema},public` } }
  const admin = createSql(TEST_DATABASE_URL, { max: 1, onnotice: () => {} })
  const sql = createSql(TEST_DATABASE_URL, options)
  const autre = createSql(TEST_DATABASE_URL, options)
  try {
    await admin.unsafe(`create schema ${schema}`)
    for (const table of ['legal_article', 'finding', 'observation', 'observation_review'])
      await admin.unsafe(`create table ${schema}.${table} (like public.${table} including all)`)
    await sql`insert into legal_article (id, text_id, num, content_text, text_sha256)
      values (${ARTICLE}, 'LEGITEXT1', '1', ${TEXTE}, 'x')`
    const certificat = {
      proof: { method: 'fictif' },
      independent_reproduction: { objections: [{ hypothese: 'OBJECTION-CONNUE' }] },
    }
    await sql`insert into finding (id, type, status, claim, legal_units, certificate, detector)
      values ('F-2099-7201', 'AMBIGUITE', 'reproduced', 'Constat fictif', ${[`${ARTICLE}@2020-01-01`]},
        ${sql.json(certificat)}, 'test')`
    const constat = await sql`select * from finding`
    const deposer = (id: number, explication: string, accord = true) => sql`
      insert into observation (id, finding_id, kind, article_id, passage, checked_from, explanation, ai_consent)
      values (${id}, 'F-2099-7201', 'contre-exemple', ${ARTICLE}, ${PASSAGE}, 'inconnue', ${explication}, ${accord})`
    const journal: string[] = []
    const recus: string[] = []
    /** Chaque examinateur répond selon le mot écrit dans l'explication. */
    const simule = (famille: Examinateur['famille']): Examinateur => ({
      famille,
      lire: async (texteConsigne, donnees) => {
        expect(texteConsigne).toContain('deja_essaye')
        expect(texteConsigne).not.toContain('hors_date')
        recus.push(donnees)
        const usage = { entree: 10, sortie: 5, usd: famille === 'anthropic' ? 0.01 : null }
        const texte = donnees.includes('NOUVEAU')
          ? rendu({ avis: 'element_nouveau', motif: famille === 'google' ? 'calcul' : 'exception' })
          : donnees.includes('DESACCORD') && famille === 'google'
            ? rendu({ avis: 'indetermine', motif: 'texte_manquant' })
            : donnees.includes('INVENTE')
              ? rendu({ passages: [{ article: ARTICLE, texte: 'La prime est de mille euros.' }] })
              : donnees.includes('RECOPIE')
                ? 'SECRET-RECOPIE'
                : donnees.includes('PANNE')
                  ? null
                  : rendu()
        if (texte === null) throw new Error('SECRET-PANNE')
        return { texte, usage }
      },
    })
    const deux = [simule('anthropic'), simule('google')]
    const passer = () => passage(sql, deux, (ligne) => journal.push(ligne))
    const etat = async (id: number) =>
      (
        await sql`select o.state, r.attempts, r.outcome, r.reasons, r.last_failure, r.passages, r.families
          from observation o left join observation_review r on r.observation_id = o.id where o.id = ${id}`
      )[0]

    expect(await passer()).toBe(0)
    await deposer(1, 'SECRET-1 NOUVEAU')
    await deposer(2, 'SECRET-2 banal')
    await deposer(3, 'SECRET-3 DESACCORD')
    await deposer(4, 'SECRET-4 INVENTE')
    await deposer(5, 'SECRET-5 RECOPIE')
    await deposer(6, 'SECRET-6 PANNE')
    await deposer(7, 'SECRET-7 sans accord', false)

    // Deux passages ne se croisent pas.
    await autre`select pg_advisory_lock(hashtext('bugdeloi.observations.examen'))`
    expect(await passer()).toBe(0)
    expect(recus).toHaveLength(0)
    await autre`select pg_advisory_unlock(hashtext('bugdeloi.observations.examen'))`

    expect(await passer()).toBe(6)
    expect(recus).toHaveLength(12)
    expect(recus.join()).not.toContain('SECRET-7')
    expect(recus[0]).toContain('OBJECTION-CONNUE')
    expect(recus[0]).toContain(TEXTE)
    expect(await etat(1)).toMatchObject({
      state: 'examinee',
      outcome: 'element_nouveau',
      reasons: ['exception', 'calcul'],
      passages: [{ article: ARTICLE, passage: PASSAGE }],
      families: ['anthropic', 'google'],
    })
    expect(await etat(2)).toMatchObject({
      state: 'examinee',
      outcome: 'rien_trouve',
      reasons: ['texte_confirme'],
    })
    for (const [id, cause] of [
      [3, 'desaccord'],
      [4, 'passage'],
      [5, 'format'],
      [6, 'panne'],
    ] as const)
      expect(await etat(id)).toMatchObject({
        state: 'recue',
        outcome: null,
        attempts: 1,
        last_failure: cause,
        reasons: [],
        passages: [],
      })
    expect(await etat(7)).toMatchObject({ state: 'recue', attempts: null })
    expect([...(await aReexaminer(sql))]).toEqual([
      { id: 1, finding: 'F-2099-7201', reasons: ['exception', 'calcul'] },
    ])

    // Pas de second essai le même jour, puis trois au plus.
    expect(await passer()).toBe(0)
    for (const attendu of [4, 4, 0]) {
      await sql`update observation_review set last_attempt_at = last_attempt_at - interval '1 day'`
      expect(await passer()).toBe(attendu)
    }
    expect((await etat(3))?.attempts).toBe(3)

    // Vingt au plus, la plus ancienne d'abord ; trois pannes d'affilée arrêtent le passage.
    for (let id = 30; id >= 10; id--) await deposer(id, 'banal')
    expect(await passer()).toBe(20)
    expect((await etat(29))?.state).toBe('examinee')
    expect((await etat(30))?.attempts).toBeNull()
    for (let id = 40; id < 45; id++) await deposer(id, 'PANNE')
    expect(await passer()).toBe(4)
    expect((await etat(43))?.attempts).toBeNull()

    // Rien de privé ni d'écrit par un modèle ne reste hors de l'explication, et le constat est intact.
    const traces = JSON.stringify([journal, await sql`select * from observation_review`])
    expect(traces).not.toContain('SECRET')
    expect(await sql`select * from finding`).toEqual(constat)
  } finally {
    await Promise.all([sql.end(), autre.end()])
    await admin.unsafe(`drop schema if exists ${schema} cascade`)
    await admin.end()
  }
})
