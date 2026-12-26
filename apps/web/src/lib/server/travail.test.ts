import { afterAll, beforeAll, describe, expect, setDefaultTimeout, test } from 'bun:test'
import { nomType } from '@bugdeloi/core/fiche'
import { CODES, normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { resoudre } from '@bugdeloi/core/renvois'
import {
  DEBUT_AVEUGLES,
  empreinteFichier,
  formulaireTestPublie,
  testsEffaces,
  testsPublies,
} from '@bugdeloi/core/traduction'
import {
  articleStatus,
  createSql,
  deskTask,
  directive,
  event,
  legalArticle,
  legalLink,
  legalSection,
  legalText,
  schema,
  workError,
  workReceipt,
  workSubmission,
} from '@bugdeloi/db'
import { TEST_DATABASE_URL, testDatabaseReachable } from '@bugdeloi/db/testing'
import { and, eq, inArray, like, sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/postgres-js'
import { MODEL_PATTERN } from '#lib/agent-stats.ts'
import { rappelerSansCritique, rappelerTraductionsExternes } from '../../../../../scripts/integrateur.ts'
import { articlesLies, ciblesDe, texteLies } from './articles-lies.ts'
import { claimTask, nouvelleTraductionRelue } from './desk.ts'
import { alreadyTranslatedTask, neededDeskTask } from './desk-catalog.ts'
import { compiledCorpusArticles, frozenInterfaces } from './interfaces.ts'
import { serveMcp } from './mcp.ts'
import { computeWorkStats } from './model-stats.ts'
import {
  accesCritique,
  consignesExternes,
  DEPOTS_PAR_SESSION,
  deposerExterne,
  deposerTravail,
  envoi,
  examinerTraductions,
  lireIdentite,
  ordreDesRoles,
  partiesAnciennes,
  partieVoulue,
  prendreTravail,
  REFUS_MAX,
  recoitEssai,
  reprendreExclusions,
  signalerFiche,
  texteTache,
  toutFinir,
} from './travail.ts'
import { travailSurface } from './travail-mcp.ts'
import { avecRecu, requeteDepot } from './travail-recu.ts'
import {
  contratDe,
  declarationPrise,
  diagnosticsCatala,
  fauteDuTesteur,
  ficheFusionnee,
  nomDejaPris,
  resumer,
  traductionPubliee,
} from './travail-traduction.ts'
import { CLASSE_CALCULABLE, texteTri } from './travail-tri.ts'
import { explorer } from './work-routing.ts'

// Un client MCP peut retirer les champs que le schéma ne déclare pas : ceux que les consignes demandent y figurent.
test('le schéma de dépôt déclare les champs demandés par les consignes', async () => {
  const tools = travailSurface(() => null as never).tools as { name: string; inputSchema: object }[]
  for (const name of ['deposer_travail', 'prevalider_travail']) {
    const outil = tools.find((t) => t.name === name)
    if (!outil) throw new Error(name)
    const champs = Object.keys(
      (outil.inputSchema as { properties: { formulaire: { properties: object } } }).properties.formulaire
        .properties,
    )
    expect(champs).toEqual(expect.arrayContaining(['effets', 'assertions']))
    if (name === 'deposer_travail') expect(champs).toContain('alerte_fiche')
  }
})

// La première lecture du corpus prend plusieurs secondes sur une machine chargée.
setDefaultTimeout(30_000)

test('le classeur reçoit les indices ciblés et sait fournir deux exemples de classement', () => {
  const text = 'Le demandeur titulaire d’un seul avantage de vieillesse adresse sa demande à son organisme.'
  const source = {
    legiarti: 'LEGIARTI000006753550',
    num: 'R815-6',
    textId: CODES.CSS.id,
    text,
    html: `<p>${text}</p>`,
    dateDebut: '2007-01-13',
    dateFin: null,
    sha256: sha256Hex(text),
    sections: [],
    nota: null,
  }
  expect(texteTri(source)).toContain('INDICES DE LECTURE')
  expect(texteTri(source)).toContain('exemples distincts')
})

test('tri et rédaction distinguent le renvoi conditionnel (L7233-5) du calcul', () => {
  const text = 'Les dispositions de L. 7233-4 s’appliquent à des dirigeants sous conditions.'
  const source = {
    legiarti: 'LEGIARTI000006904707',
    num: 'L7233-5',
    textId: CODES.CT.id,
    text,
    html: `<p>${text}</p>`,
    dateDebut: '2008-05-01',
    dateFin: null,
    sha256: sha256Hex(text),
    sections: [],
    nota: null,
  }
  for (const prompt of [texteTri(source), texteTache(source, [])]) {
    expect(prompt).toContain(CLASSE_CALCULABLE)
    expect(prompt).toContain('même conditionnelle')
    expect(prompt).toContain('[A1] articles : ["L. 7233-4"]')
    expect(prompt).toContain('CT L7233-5 étend L7233-4')
    expect(prompt).not.toContain('calculable = fixe une condition')
  }
})

test('un article pénal rappelle que ses faits matériels ne font pas une culpabilité (#1463)', () => {
  const consigne = (text: string) =>
    texteTache(
      {
        legiarti: 'LEGIARTI000006904632',
        num: 'L7123-32',
        textId: CODES.CT.id,
        text,
        html: `<p>${text}</p>`,
        dateDebut: '2008-05-01',
        dateFin: null,
        sha256: sha256Hex(text),
        sections: [],
        nota: null,
      },
      [],
    ).includes('- PÉNAL :')
  for (const t of [
    'Le fait de fabriquer une carte est puni de six mois d’emprisonnement.',
    'Est puni de l’amende prévue pour les contraventions de la cinquième classe le fait de ne pas remettre l’attestation.',
    'Sera puni de 3 750 euros d’amende quiconque refuse.',
    'Le fait de refuser est passible de 3 750 euros d’amende.',
    'Le fait de refuser est également puni d’une amende de 3 750 euros.',
    "L'auteur des faits, passible d'une amende, est entendu.",
    'Les personnes physiques encourent une peine d’amende.',
  ])
    expect(consigne(t)).toBe(true)
  for (const t of [
    'L’employeur verse une prime de 100 euros.',
    'Une amende administrative peut être prononcée.',
    'Le tribunal correctionnel connaît des délits.',
    'Les inspecteurs constatent les contraventions par procès-verbal.',
    'Le tribunal de police connaît des contraventions de la cinquième classe.',
    'Le contrevenant est passible d’une amende administrative.',
    'La durée de la détention provisoire est déduite de la peine d’emprisonnement prononcée.',
    'Le juge peut suspendre l’exécution de la peine d’emprisonnement.',
    'Le manquement est puni d’une amende administrative.',
  ])
    expect(consigne(t)).toBe(false)
})

test('identité tolérante : une valeur fausse ne bloque pas l’agent', () => {
  const id = lireIdentite({ modele: 'gpt-6-luna', pseudo: 'a b', famille: 'inventée' })
  expect(id).toMatchObject({ pseudo: 'anonymous', famille: 'openai', modele: 'gpt-6-luna' })
  expect(lireIdentite({}).famille).toBe('local-autre')
  // Un modèle connu garde sa vraie famille : sinon il critiquerait ses propres fiches sous une autre étiquette.
  expect(lireIdentite({ modele: 'claude-sonnet-5-5', famille: 'google' }).famille).toBe('anthropic')
  expect(lireIdentite({ modele: 'inconnu-7b', famille: 'mistral' }).famille).toBe('mistral')
  // Tout nom accepté figure dans le relevé public : un seul nom par modèle, dans la forme qu'il sait afficher.
  for (const modele of ['Claude Opus 4.5', ' claude-opus-4.5', 'Modèle Été 日本 2', '-x', 'a'.repeat(80)])
    expect(lireIdentite({ modele }).modele).toMatch(MODEL_PATTERN)
  expect(lireIdentite({ modele: 'Claude Opus 4.5' }).modele).toBe('claude-opus-4.5')
  expect(lireIdentite({ modele: '日本' }).modele).toBe('inconnu')
  expect(lireIdentite({ session: id.session }).session).toBe(id.session)
})

test('une ancienne fiche se lit par parties, sans rien perdre, même sur une seule ligne', () => {
  // La ligne 9 de LEGIARTI000027037614.md fait 110 192 caractères.
  const fiche = `# Titre\n\n${'é'.repeat(110_192)}\n\n${Array.from({ length: 300 }, (_, i) => `ligne ${i}`).join('\n')}\n`
  const parties = partiesAnciennes(fiche)
  expect(parties.every((p) => p.length <= 8_000)).toBe(true)
  expect(parties.join('')).toBe(fiche)
  expect(partiesAnciennes('courte')).toEqual(['courte'])
})

test('une réponse reste assez courte pour l’outil de l’agent, et dit comment lire la suite', () => {
  const parties = Array.from({ length: 7 }, (_, i) => ({ texte: `P${i + 1} ${'x'.repeat(8_000)}` }))
  const lues: string[] = []
  let debut = 0
  for (let tour = 0; tour < 10; tour++) {
    const texte = envoi(parties, debut)
    expect(texte.length).toBeLessThan(25_000)
    expect(texte).toStartWith(`[PARTIES ${debut + 1} À `)
    lues.push(...(texte.match(/P\d/g) ?? []))
    const suite = /"lire_partie": (\d+)/.exec(texte)?.[1]
    if (!suite) break
    debut = Number(suite) - 1
  }
  expect(lues).toEqual(['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'])
  expect(envoi([{ texte: 'courte' }])).toBe('courte')
})

test('les tests d’une traduction publiée hors du guichet se retrouvent sous leur nom court', () => {
  const tests = testsPublies(
    traductionPubliee(
      'cmf/partie-reglementaire/livre3/titre1/chapitre3/section3/sous-section1/article_r313-15.catala_fr',
    ),
  )
  expect(tests.map((t) => t.nom)).toContain('MentionManquante')
  expect(tests.every((t) => t.code.includes('assertion'))).toBe(true)
  expect(testsPublies(traductionPubliee('ct/absent.catala_fr'))).toEqual([])
  // Deux agents ont nommé « même lieu » deux cas différents : chacun garde un nom à lui.
  const homonymes = testsPublies(
    traductionPubliee('cmf/livre1/titre3/chapitre1/section8/article_l131-56.catala_fr'),
  )
  const noms = homonymes.map((t) => nomType(t.nom))
  expect(new Set(noms).size).toBe(noms.length)
  expect(noms).toContain('MêmeLieu')
  expect(noms).toContain('AveugleMêmeLieu')
  const fichier = traductionPubliee('cmf/livre1/titre3/chapitre1/section8/article_l131-56.catala_fr')
  expect(testsEffaces(fichier, fichier)).toEqual([])
  const sansUn = fichier.replace(/^#\[test\]\n(déclaration champ d'application \S*AveugleMêmeLieu:)/m, '$1')
  expect(testsEffaces(fichier, sansUn).map(nomType)).toEqual(['AveugleMêmeLieu'])
  const sansAutre = fichier.replace(
    /^#\[test\]\n(déclaration champ d'application (?!\S*Aveugle)\S*MêmeLieu:)/m,
    '$1',
  )
  expect(sansAutre).not.toBe(fichier)
  expect(testsEffaces(fichier, sansAutre).map(nomType)).toEqual(['MêmeLieu'])
})

test('un examen en échec attend la fin des autres', async () => {
  let fini = false
  const lent = async () => {
    await Bun.sleep(30)
    fini = true
  }
  const rate = async () => {
    throw new Error('panne simulée')
  }
  expect(await toutFinir({ rate, lent })).toBe(false)
  expect(fini).toBe(true)
  expect(await toutFinir({ lent })).toBe(true)
})

test('tout modèle inconnu peut commencer à critiquer ; un modèle écarté revient une session sur cinq', () => {
  const acces = (modele: string, mesure: boolean | null) =>
    Array.from({ length: 500 }, () => accesCritique(mesure, lireIdentite({ modele }))).filter(Boolean).length
  expect(acces('claude-sonnet-5-5', false)).toBeGreaterThan(60)
  expect(acces('claude-sonnet-5-5', false)).toBeLessThan(145)
  expect(acces('petit-modele', false)).toBeGreaterThan(60)
  expect(acces('petit-modele', false)).toBeLessThan(145)
  expect(acces('petit-modele', true)).toBe(500)
  expect(acces('petit-modele', null)).toBe(500)
  expect(acces('claude-sonnet-5-5', null)).toBe(500)
})

test('Muse et Claude Duet accèdent aux mêmes rôles, sans liste de modèles', () => {
  for (const modele of ['muse', 'claude-duet', 'nouveau-modele', 'humain']) {
    const analyse = lireIdentite({ modele, role: 'analyser' })
    expect(ordreDesRoles(analyse)).toEqual(['analyst', 'translate'])
    const traduction = lireIdentite({ modele, role: 'traduire' })
    expect(ordreDesRoles(traduction)).toEqual(['translate', 'analyst'])
    const tri = lireIdentite({ modele, role: 'classer' })
    expect(tri.tri).toBe(true)
    expect(ordreDesRoles(tri)).toEqual(['analyst'])
    expect(lireIdentite({ modele, role: 'proposer' }).role).toBe('proposer')
  }
})

test('une consigne à l’essai va à environ une tâche sur deux, toujours les mêmes', () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `analyst-LEGIARTI${i}`)
  const servies = ids.filter((id) => recoitEssai(7, id))
  expect(servies.length).toBeGreaterThan(420)
  expect(servies.length).toBeLessThan(580)
  expect(ids.filter((id) => recoitEssai(7, id))).toEqual(servies)
})

test('le diagnostic regroupe les messages en cascade et montre d’abord la première ligne fautive', () => {
  const cascade = [40, 30, 20].map(
    (n) => `     article.catala_fr:${n}.15-37 No definition found for subscope cas`,
  )
  const sortie = [
    '   ■ scope compilation failed',
    ...cascade,
    '     article.catala_fr:2.1-4 Unknown identifier',
  ].join('\n')
  const lu = resumer(sortie, 'un\ndeux\ntrois').split('\n')
  expect(lu[1]).toBe('article.catala_fr:2 Unknown identifier')
  expect(lu[2]).toContain('ligne 2 : deux')
  expect(lu.filter((l) => l.includes('subscope'))).toEqual([
    'article.catala_fr:20 No definition found for subscope cas (3 fois)',
  ])
})

test('diagnostics du vrai Catala 1.3.2 : erreur réelle de constructeur ambigu et coordonnées', () => {
  const log =
    '__ article.catala_fr: 0 / 1 tests passed\n   ■ scope compilation failed\n     $ catala interpret --bin=build article.catala_fr\n     article.catala_fr:33.59-105 This constructor name is ambiguous, it can belong to ExempleAmbigu or TravD7233_6IssueDépenseÉligibleÀLAideFinancière. Disambiguate it by prefixing it with the enum name.'
  expect(diagnosticsCatala(log)).toEqual([
    expect.objectContaining({
      code: 'CONSTRUCTEUR_AMBIGU',
      ligne: 33,
      colonne: 59,
      correction: expect.stringContaining('NomEnumération.Variante'),
    }),
  ])
})

test('un long contexte ne chasse pas la première faute, et le routage lit la sortie complète', () => {
  const contexte = Array.from({ length: 8 }, () => 'x'.repeat(450))
  const lu = resumer([...contexte, 'article.catala_fr:2.1-4 Unknown identifier'].join('\n'), 'un\ndeux')
  expect(lu).toContain('article.catala_fr:2 Unknown identifier')
  expect(lu).toContain('ligne 2 : deux')
  const source = `programme\n${DEBUT_AVEUGLES}\ntest\ntest`
  const echec = (lignes: number[]) =>
    ({ ok: false, genre: 'COMPILATION', diagnostic: 'article.catala_fr:4 Syntax error', lignes }) as const
  expect(fauteDuTesteur(echec([4]), source)?.code).toBe('COMPILATION')
  // Une seule faute dans le programme, absente du résumé, suffit à ne pas accuser le testeur.
  expect(fauteDuTesteur(echec([4, 1]), source)).toBeNull()
})

const reachable = await testDatabaseReachable()
describe.skipIf(!reachable)('guichet MCP sur Postgres', () => {
  const client = createSql(TEST_DATABASE_URL, { connection: { default_transaction_read_only: true } })
  const db = drizzle(client, { schema })
  const ecrire = <T>(f: (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => Promise<T>) =>
    db.transaction(f, { accessMode: 'read write' })
  // Un seul article en base : chaque agent reçoit donc la même tâche, à la bonne étape.
  const id = 'LEGIARTI999100000001'
  const taskId = `analyst-${id}`
  const section = 'LEGISCTA999100000000'
  const html = '<p>La demande est présentée dans un délai de deux mois. Le service en accuse réception.</p>'
  const text = normalizeLegalText(html)

  const nettoyer = () =>
    ecrire(async (tx) => {
      await tx.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await tx.delete(workError).where(eq(workError.taskId, taskId))
      await tx.delete(event).where(eq(event.subject, taskId))
      await tx.delete(deskTask).where(eq(deskTask.id, taskId))
      await tx.delete(directive).where(like(directive.reason, 'test %'))
      await tx.delete(legalArticle).where(eq(legalArticle.id, id))
      await tx.delete(legalSection).where(eq(legalSection.id, section))
      await tx.delete(legalText).where(eq(legalText.id, CODES.CT.id))
    })
  beforeAll(async () => {
    await nettoyer()
    await ecrire(async (tx) => {
      await tx.insert(legalText).values({ id: CODES.CT.id, title: CODES.CT.title, shortTitle: 'CT' })
      await tx.insert(legalSection).values({
        id: section,
        textId: CODES.CT.id,
        parentId: null,
        path: `${CODES.CT.id}.${section}`,
        depth: 1,
        position: 0,
        title: 'Livre I : Essai',
      })
      await tx.insert(legalArticle).values({
        id,
        textId: CODES.CT.id,
        sectionId: section,
        num: 'L1-1',
        etat: 'VIGUEUR',
        type: 'AUTONOME',
        dateDebut: '2020-01-01',
        contentHtml: html,
        contentText: text,
        textSha256: sha256Hex(text),
      })
      await tx.insert(directive).values([
        {
          code: 'BORNE_SANS_EXEMPLE',
          body: 'Pense à la borne.',
          role: 'analyst',
          pattern: 'délai',
          status: 'active',
          reason: 'test délai',
        },
        {
          code: 'X',
          body: 'Jamais servie.',
          role: 'analyst',
          pattern: 'taxe',
          status: 'active',
          reason: 'test taxe',
        },
        {
          code: 'X',
          body: 'Retirée.',
          role: 'analyst',
          pattern: null,
          status: 'retiree',
          reason: 'test retirée',
        },
      ])
    })
  })
  afterAll(async () => {
    await nettoyer()
    await client.end()
  })

  const surface = travailSurface(() => db)
  /** « a », « b »… : des modèles forts d'une même famille. Un nom qui commence par « petit » reste un petit modèle. */
  const nommer = (modele: unknown) =>
    /^petit|sonnet|haiku|gpt|gemini|subq|muse|llama|claude-duet/.test(String(modele))
      ? modele
      : `claude-sonnet-5-5-${modele}`
  const appeler = async (name: string, brut: Record<string, unknown>) => {
    const args = 'modele' in brut ? { ...brut, modele: nommer(brut.modele) } : brut
    const r = (await surface.call({ name, arguments: args })) as { content: { text: string }[] }
    const t = r.content[0]?.text ?? ''
    return { t, bail: /^BAIL : (\S+)$/m.exec(t)?.[1] ?? '', session: /^SESSION : (\S+)$/m.exec(t)?.[1] ?? '' }
  }
  const form = (accuse: 'hors_perimetre' | 'calculable' = 'hors_perimetre') => ({
    segments: [
      { id: 'A1.1', classe: 'calculable', raison: 'Fixe le délai de présentation.' },
      { id: 'A1.2', classe: accuse, raison: 'Formalité du service, sans effet sur le droit.' },
    ],
    mesures: [{ id: 'M1', usage: 'delai', explication: 'Durée maximale pour demander.' }],
    entrees: [
      { nom: 'origine', type: 'fait_date', sens: 'Fait qui ouvre le délai.' },
      { nom: 'demande', type: 'fait_date', sens: 'Présentation de la demande.' },
    ],
    resultats: [{ nom: 'dans le délai', type: 'booléen', sens: 'La demande respecte le délai.' }],
    regles: [
      {
        segments: ['A1.1', 'A1.2'],
        si: 'demande est au plus tard deux mois après origine',
        alors: 'dans le délai est vrai',
      },
    ],
    exemples: [
      { cas: 'courant', donnees: 'origine 1er mars, demande 2 mars', resultat: 'vrai' },
      { cas: 'limite', mesures: ['M1'], donnees: 'origine 1er mars, demande 1er mai', resultat: 'vrai' },
      { cas: 'inconnu', donnees: 'date de demande inconnue', resultat: 'donnée manquante' },
      { cas: 'hors_champ', donnees: 'aucune demande à présenter', resultat: 'hors champ' },
    ],
  })

  /** Critique sans défaut : les codes écrits après chaque partie montrent que la fiche a été reçue en entier. */
  const approuver = (t: string) => ({
    critiques: [],
    codes_lus: [...t.matchAll(/^CODE DE LA PARTIE \d+ SUR \d+ : (\w+)$/gm)].map((m) => m[1]),
  })

  const vider = () =>
    ecrire(async (tx) => {
      await tx.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await tx.delete(workError).where(eq(workError.taskId, taskId))
      await tx.delete(deskTask).where(eq(deskTask.id, taskId))
    })
  const statuts = async () =>
    (
      await db
        .select({ s: workSubmission.status })
        .from(workSubmission)
        .where(eq(workSubmission.taskId, taskId))
        .orderBy(workSubmission.id)
    ).map(({ s }) => s)

  // Même transport JSON-RPC que /api/travail (hors enveloppe SvelteKit et garde de déploiement).
  const rpc = async (name: string, args: Record<string, unknown>) => {
    const response = await serveMcp(
      new Request('http://localhost/api/travail', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name, arguments: args },
        }),
      }),
      'http://localhost',
      surface,
      true,
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as { result: { content: { text: string }[] } }
    const t = body.result.content[0]?.text ?? ''
    return { t, bail: /^BAIL : (\S+)$/m.exec(t)?.[1] ?? '', session: /^SESSION : (\S+)$/m.exec(t)?.[1] ?? '' }
  }

  test('prévalidation sans tâche ni dépôt, simultanée puis corrigée', async () => {
    await vider()
    const verifier = async (formulaire: unknown) =>
      (await appeler('prevalider_travail', { legiarti: id, role: 'analyser', formulaire })).t
    const [a, b, c] = await Promise.all([verifier(form()), verifier(form()), verifier(form())])
    expect(a).toContain('valide_statique')
    expect(b).toBe(a)
    expect(c).toContain('PREVALIDATION_OCCUPEE')
    expect(await verifier({})).toContain('a_corriger')
    expect(await verifier(form())).toBe(a)
    expect(await statuts()).toEqual([])
    expect(await db.select().from(deskTask).where(eq(deskTask.id, taskId))).toEqual([])
  })

  test('routage du profil déclaré via MCP, sans affamer une critique ancienne', async () => {
    const autre = 'LEGIARTI999100000010'
    const prefix = 'essai-routage'
    const model = 'gpt-6.3-astra-routage'
    const session = () => {
      for (;;) {
        const s = crypto.randomUUID()
        if (!explorer(s)) return s
      }
    }
    try {
      await ecrire(async (tx) => {
        // Les cohortes jugées sont des versions indépendantes, pas des dépôts répétés du même article.
        await tx.insert(workSubmission).values(
          ['openai', 'anthropic'].flatMap((famille) =>
            Array.from({ length: 20 }, (_, i) => ({
              taskId: `${prefix}-${famille}-${i}`,
              node: `${prefix}-${famille}-${i}`,
              role: 'analyst' as const,
              textSha256: 'x',
              session: prefix,
              handle: 'essai',
              family: famille as 'openai' | 'anthropic',
              model: famille === 'openai' ? model : 'claude-sonnet-5-5-routage',
              step: 'lecture' as const,
              status: famille === 'openai' ? ('integree' as const) : ('refusee' as const),
              form: {},
              path: '',
              content: 'test',
              startedAt: new Date(0),
              prNumber: 9876,
              telemetry: { reasoning: 'high' as const },
            })),
          ),
        )
        await tx.insert(legalArticle).values({
          id: autre,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'L1-10',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut: '2020-01-01',
          contentHtml: html,
          contentText: text,
          textSha256: sha256Hex(text),
        })
      })
      // Crée une fiche qui attend son critique, et conserve un article vierge.
      const initial = await appeler('prendre_travail', { modele: 'a', role: 'analyser', pseudo: 'premier' })
      expect(initial.t).toContain(id)
      expect((await deposerTravail(db, initial.bail, form())).etat).toBe('accepte')
      const prise = await appeler('prendre_travail', {
        modele: model,
        raisonnement: 'high',
        session: session(),
        pseudo: 'route',
      })
      expect(prise.t).toContain('Préférence statistique (redaction)')
      expect(prise.t).toContain(autre)
      expect(prise.t).not.toContain('FICHE À CRITIQUER')
      // La fiche précédente devient ancienne ; la préférence ne l'écarte plus, et la famille reste différente.
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({ touchedAt: new Date(Date.now() - 31 * 60_000) })
          .where(eq(deskTask.id, taskId)),
      )
      const suite = await appeler('prendre_travail', {
        modele: model,
        raisonnement: 'high',
        session: session(),
        pseudo: 'route-suite',
      })
      expect(suite.t).toContain('Suite ancienne')
      expect(suite.t).toContain('FICHE À CRITIQUER')
      expect(suite.t).toContain(id)
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(workSubmission).where(like(workSubmission.taskId, `${prefix}%`))
        await tx.delete(deskTask).where(eq(deskTask.id, `analyst-${autre}`))
        await tx.delete(legalArticle).where(eq(legalArticle.id, autre))
      })
      await vider()
    }
  })

  test('JSON-RPC : refus rejoué avec même clé, conflit explicite et pause réellement sans nouveau bail', async () => {
    let digest = ''
    try {
      const prise = await rpc('prendre_travail', {
        modele: 'muse',
        role: 'analyser',
        pseudo: 'test-protocole',
      })
      expect(prise.bail).not.toBe('')
      digest = sha256Hex(prise.bail)
      const p = { bail: prise.bail, cle_depot: 'refus-1', formulaire: {}, continuer: false }
      const [a, b] = await Promise.all([rpc('deposer_travail', p), rpc('deposer_travail', p)])
      expect(a.t).toContain('À CORRIGER')
      expect(a.t).toBe(b.t)
      expect(
        (await db.select().from(deskTask).where(eq(deskTask.id, taskId)))[0]?.leaseContext?.refusals,
      ).toBe(1)
      expect((await rpc('deposer_travail', { ...p, formulaire: form() })).t).toContain('CONFLIT DE DÉPÔT')
      expect(
        (await db.select().from(deskTask).where(eq(deskTask.id, taskId)))[0]?.leaseContext?.refusals,
      ).toBe(1)
      expect(
        JSON.parse((await rpc('consulter_depot', { bail: prise.bail, cle_depot: p.cle_depot })).t),
      ).toMatchObject({ etat: 'refuse', restant: REFUS_MAX - 1 })
      const rendre = {
        bail: prise.bail,
        cle_depot: 'pause-1',
        motif: 'le contrat ne permet pas de distinguer les instants',
        categorie: 'DUREE_INFRAJOUR',
        continuer: false,
      }
      expect((await rpc('rendre_travail', { ...rendre, categorie: 'INVENTE' })).t).toContain(
        'Catégorie de blocage invalide',
      )
      const fin = await rpc('rendre_travail', rendre)
      expect(fin.t).toContain('SESSION TERMINÉE')
      expect(fin.bail).toBe('')
      expect((await rpc('rendre_travail', rendre)).t).toBe(fin.t)
      expect((await rpc('rendre_travail', { ...rendre, categorie: 'AUTRE' })).t).toContain('CONFLIT DE DÉPÔT')
      expect((await db.select().from(deskTask).where(eq(deskTask.id, taskId)))[0]?.leaseDigest).toBeNull()
      const rendus = await db
        .select()
        .from(workError)
        .where(and(eq(workError.taskId, taskId), eq(workError.code, 'ABANDON')))
      expect(rendus).toHaveLength(1)
      expect(rendus[0]?.message).toBe(
        '[obstacle DUREE_INFRAJOUR] le contrat ne permet pas de distinguer les instants',
      )
      const inconnu = await rpc('consulter_depot', { bail: prise.bail, cle_depot: 'autre-cle' })
      expect(inconnu.t).toContain('Aucun reçu')
    } finally {
      await ecrire((tx) => tx.delete(workReceipt).where(eq(workReceipt.leaseDigest, digest)))
      await vider()
    }
  })

  test('JSON-RPC : réponse perdue après commit, suite atomique, concurrence et rejeu après expiration du nouveau bail', async () => {
    const autre = 'LEGIARTI999100000099'
    const autreTask = `analyst-${autre}`
    let digest = ''
    try {
      const prise = await rpc('prendre_travail', { modele: 'muse', role: 'analyser', pseudo: 'test-rejeu' })
      expect(prise.bail).not.toBe('')
      digest = sha256Hex(prise.bail)
      await ecrire((tx) =>
        tx.insert(legalArticle).values({
          id: autre,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'L1-99',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut: '2020-01-01',
          contentHtml: html,
          contentText: text,
          textSha256: sha256Hex(text),
        }),
      )
      const p = { bail: prise.bail, cle_depot: 'depot-1', formulaire: form() }
      const req = requeteDepot(prise.bail, p.cle_depot, {
        name: 'deposer_travail',
        formulaire: form(),
        continuer: true,
      })
      if (!req) throw new Error('Reçu absent')
      // Le processus s'arrête après la transaction de dépôt, avant d’attribuer ou d'envoyer une suite.
      expect((await deposerTravail(db, prise.bail, form(), undefined, req)).etat).toBe('accepte')
      const avant = JSON.parse((await rpc('consulter_depot', p)).t)
      expect(avant).toMatchObject({ etat: 'accepte', suite_enregistree: false })
      expect(avant).not.toHaveProperty('session')
      expect(avant).not.toHaveProperty('formulaire')
      const [a, b] = await Promise.all([rpc('deposer_travail', p), rpc('deposer_travail', p)])
      expect(a.t).toContain('ACCEPTÉ')
      expect(a.bail).not.toBe('')
      expect(a).toEqual(b)
      expect(await db.select().from(workSubmission).where(eq(workSubmission.taskId, taskId))).toHaveLength(1)
      expect(
        await db.select().from(deskTask).where(sql`${deskTask.leaseContext}->>'session'=${prise.session}`),
      ).toHaveLength(1)
      const [recu] = await db.select().from(workReceipt).where(eq(workReceipt.id, req.id))
      expect(recu?.continuation).toBeTruthy()
      expect(recu?.continuation).not.toContain(a.bail)
      const statut = JSON.parse((await rpc('consulter_depot', p)).t)
      expect(statut).toMatchObject({ etat: 'accepte', admission: 'a_critiquer', suite_enregistree: true })
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ status: 'en_pr', prNumber: 987 })
          .where(eq(workSubmission.taskId, taskId)),
      )
      expect(JSON.parse((await rpc('consulter_depot', p)).t)).toMatchObject({ admission: 'en_pr', pr: 987 })
      expect((await rpc('consulter_depot', { ...p, bail: a.bail })).t).toContain('Aucun reçu')
      const reordonne = Object.fromEntries(Object.entries(form()).reverse())
      expect(await rpc('deposer_travail', { ...p, formulaire: reordonne })).toEqual(a)
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({ leaseExpiresAt: new Date('2001-01-01') })
          .where(eq(deskTask.leaseDigest, sha256Hex(a.bail))),
      )
      expect(await rpc('deposer_travail', p)).toEqual(a)
      expect((await rpc('deposer_travail', { ...p, continuer: false })).t).toContain('CONFLIT DE DÉPÔT')
      expect((await rpc('deposer_travail', { ...p, cle_depot: 'autre' })).t).toContain('CONFLIT DE DÉPÔT')
      const [reste] = await db
        .select()
        .from(deskTask)
        .where(eq(deskTask.leaseDigest, sha256Hex(a.bail)))
      expect(reste?.leaseExpiresAt?.toISOString()).toBe('2001-01-01T00:00:00.000Z')
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(workReceipt).where(eq(workReceipt.leaseDigest, digest))
        await tx.delete(event).where(eq(event.subject, autreTask))
        await tx.delete(deskTask).where(eq(deskTask.id, autreTask))
        await tx.delete(legalArticle).where(eq(legalArticle.id, autre))
      })
      await vider()
    }
  })

  test('Une transaction interrompue après écriture ne laisse ni reçu ni effet', async () => {
    const prise = await rpc('prendre_travail', { modele: 'muse', role: 'analyser', pseudo: 'test-rollback' })
    const req = requeteDepot(prise.bail, 'rollback-1', { action: 'test' })
    if (!req) throw new Error('Requête absente')
    try {
      await expect(
        ecrire(async (tx) => {
          await avecRecu(tx, req, async () => {
            await tx.insert(workError).values({
              source: 'guichet',
              taskId,
              role: 'analyst',
              code: 'ROLLBACK_TEST',
              message: 'interruption',
            })
            return { etat: 'refuse', erreurs: [], restant: 2 } as const
          })
          expect(await tx.select().from(workReceipt).where(eq(workReceipt.id, req.id))).toHaveLength(1)
          throw new Error('Interruption avant commit')
        }),
      ).rejects.toThrow('Interruption avant commit')
      expect(await db.select().from(workReceipt).where(eq(workReceipt.id, req.id))).toHaveLength(0)
      expect(await db.select().from(workError).where(eq(workError.code, 'ROLLBACK_TEST'))).toHaveLength(0)
    } finally {
      await vider()
    }
  })

  test('JSON-RPC : admission chargée suspend les nouvelles tâches, pas les critiques compatibles', async () => {
    const marque = 'test-admission-chargee'
    let digest = ''
    try {
      const prise = await rpc('prendre_travail', { modele: 'muse', role: 'analyser', pseudo: 'test-charge' })
      expect(prise.bail).not.toBe('')
      digest = sha256Hex(prise.bail)
      const p = { bail: prise.bail, cle_depot: 'depot-pause', formulaire: form(), continuer: false }
      expect((await rpc('deposer_travail', p)).t).toContain('SESSION TERMINÉE')
      expect((await rpc('deposer_travail', p)).bail).toBe('')
      const [original] = await db.select().from(workSubmission).where(eq(workSubmission.taskId, taskId))
      if (!original) throw new Error('Dépôt de test absent')
      const { id: _id, ...autres } = original
      await ecrire((tx) =>
        tx.insert(workSubmission).values(
          Array.from({ length: 32 }, (_, i) => ({
            ...autres,
            taskId: `${marque}-${i}`,
            node: `${marque}-${i}`,
            session: marque,
            leaseDigest: null,
            status: 'en_pr' as const,
          })),
        ),
      )
      const memeFamille = await rpc('prendre_travail', {
        modele: 'muse',
        role: 'analyser',
        pseudo: 'test-charge-2',
      })
      expect(memeFamille.t).toContain('FILE D’ADMISSION CHARGÉE')
      const critique = await rpc('prendre_travail', {
        modele: 'gpt-6.3-astra',
        role: 'analyser',
        pseudo: 'test-charge-critique',
      })
      expect(critique.bail).not.toBe('')
      expect(critique.t).toContain('File d’admission chargée')
      const [tenue] = await db
        .select()
        .from(deskTask)
        .where(eq(deskTask.leaseDigest, sha256Hex(critique.bail)))
      expect(tenue?.id).toBe(taskId)
      expect(tenue?.leaseFamily).toBe('openai')
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(workReceipt).where(eq(workReceipt.leaseDigest, digest))
        await tx.delete(workSubmission).where(eq(workSubmission.session, marque))
      })
      await vider()
    }
  })

  test('Une révision sortie du classement (priorité 5) ou remise à zéro reste une reprise de fiche', async () => {
    try {
      const contexte = {
        session: crypto.randomUUID(),
        model: 'semence',
        directives: [],
        refusals: 0,
        tri: false,
      }
      const assignation = {
        role: 'analyst' as const,
        family: 'google' as const,
        handle: 'route-reprise',
        context: contexte,
      }
      const initial = await claimTask(db, assignation)
      if (!initial) throw new Error('Article absent')
      const revision = { version: 2, motif: 'Correction après classement' }
      const libre = { leaseDigest: null, leaseExpiresAt: null, leaseContext: null, leaseHandle: null }
      const [original] = await db.select().from(deskTask).where(eq(deskTask.id, taskId))
      if (!original) throw new Error('Tâche absente')
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({
            ...libre,
            priority: 5,
            payload: { ...original.payload, revision },
          })
          .where(eq(deskTask.id, taskId)),
      )
      expect(await claimTask(db, { ...assignation, stage: 'redaction' })).toBeNull()
      expect((await claimTask(db, { ...assignation, stage: 'correction' }))?.task.id).toBe(taskId)
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({ ...libre, priority: 0 })
          .where(eq(deskTask.id, taskId)),
      )
      expect(await claimTask(db, { ...assignation, stage: 'redaction' })).toBeNull()
      expect((await claimTask(db, { ...assignation, stage: 'correction' }))?.task.id).toBe(taskId)
    } finally {
      await vider()
    }
  })

  test('Le bail, le rejeu et la validation gardent le profil et le coût déclarés, sans double dépôt', async () => {
    try {
      const un = await appeler('prendre_travail', {
        modele: 'a',
        raisonnement: 'high',
        role: 'analyser',
        pseudo: 'auteur',
      })
      const fautif = await appeler('prendre_travail', {
        modele: 'a',
        raisonnement: 'low',
        role: 'analyser',
        pseudo: 'auteur',
        session: un.session,
      })
      expect(fautif.t).toContain('autre profil')
      expect(fautif.bail).toBe('')
      const reprise = await appeler('prendre_travail', {
        modele: 'a',
        raisonnement: 'high',
        role: 'analyser',
        pseudo: 'auteur',
        session: un.session,
      })
      expect(reprise.bail).not.toBe(un.bail)
      expect((await deposerTravail(db, un.bail, form())).etat).toBe('bail_clos')
      const mauvaisPrix = await appeler('deposer_travail', {
        bail: reprise.bail,
        formulaire: form(),
        cout_usd: -0.1,
      })
      expect(mauvaisPrix.t).toContain('coût USD facultatif est invalide')
      expect(
        (await appeler('deposer_travail', { bail: reprise.bail, formulaire: form(), cout_usd: 0.042 })).t,
      ).toContain('ACCEPTÉ')
      const doublon = await deposerTravail(db, reprise.bail, form(), 70000)
      expect(doublon).toMatchObject({
        etat: 'deja_accepte',
        identite: { raisonnement: 'high', pseudo: 'auteur', role: 'analyst' },
      })
      const deux = await appeler('prendre_travail', {
        modele: 'gpt-6.3-astra',
        raisonnement: 'medium',
        role: 'analyser',
        pseudo: 'critique',
      })
      const forme = approuver(deux.t)
      expect(
        (await appeler('deposer_travail', { bail: deux.bail, formulaire: forme, cout_usd: 0 })).t,
      ).toContain('ACCEPTÉ')
      expect(await deposerTravail(db, deux.bail, forme)).toMatchObject({
        etat: 'deja_accepte',
        identite: {
          famille: 'openai',
          modele: 'gpt-6.3-astra',
          raisonnement: 'medium',
          pseudo: 'critique',
          role: 'analyst',
        },
      })
      const depots = await db
        .select()
        .from(workSubmission)
        .where(eq(workSubmission.taskId, taskId))
        .orderBy(workSubmission.id)
      expect(depots).toHaveLength(2)
      expect(depots.map((d) => d.telemetry)).toEqual([
        { reasoning: 'high', costMicros: 42000, actorHandle: 'auteur', requestedRole: 'analyst' },
        { reasoning: 'medium', costMicros: 0, actorHandle: 'critique', requestedRole: 'analyst' },
      ])
      const pending = await computeWorkStats(db)
      expect(
        pending.performance.find(
          (r) => r.model === 'gpt-6.3-astra' && r.group === 'validation' && r.reasoning === 'medium',
        ),
      ).toMatchObject({
        judged: 0,
        costUsd: 0,
        costSample: 1,
      })
      const approval = depots[1]
      if (!approval) throw new Error('Approbation absente')
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ status: 'integree', prNumber: 9898 })
          .where(eq(workSubmission.id, approval.id)),
      )
      const final = await computeWorkStats(db)
      expect(
        final.performance.find(
          (r) => r.model === 'claude-sonnet-5-5-a' && r.group === 'redaction' && r.reasoning === 'high',
        ),
      ).toMatchObject({
        judged: 1,
        kept: 1,
        costJudgedUsd: 0.042,
      })
      expect(
        final.performance.find(
          (r) => r.model === 'gpt-6.3-astra' && r.group === 'validation' && r.reasoning === 'medium',
        ),
      ).toMatchObject({
        judged: 1,
        kept: 1,
        costJudgedUsd: 0,
      })
    } finally {
      await vider()
    }
  })

  test('prévalider à sec via le transport MCP ne prend ni bail ni essai, ne voit aucun code privé', async () => {
    const app = async (args: Record<string, unknown>) => {
      const request = new Request('http://localhost/api/travail', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: 'prevalider_travail', arguments: args },
        }),
      })
      const response = await serveMcp(request, 'http://localhost', surface, true)
      expect(response.status).toBe(200)
      const result = ((await response.json()) as { result: { structuredContent: Record<string, unknown> } })
        .result
      return result.structuredContent
    }
    const before = await db.select().from(deskTask)
    const errors = await db.select().from(workError)
    const submissions = await db.select().from(workSubmission)
    const n1 = await app({ legiarti: id, role: 'analyser', formulaire: { segments: [] } })
    expect(n1).toMatchObject({ etat: 'a_corriger', sans_bail: true })
    expect(n1.erreurs).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ code: expect.any(String), message: expect.any(String) }),
      ]),
    )
    expect(await db.select().from(deskTask)).toEqual(before)
    expect(await db.select().from(workError)).toEqual(errors)
    expect(await db.select().from(workSubmission)).toEqual(submissions)

    const node = 'LEGIARTI000024579780'
    const contrat = contratDe(node)
    if (!contrat) throw new Error('Interface réelle de D7233-6 absente')
    const loi =
      "L'aide financière mentionnée à l'article L. 7233-4 peut financer des services à la personne au sein de l'entreprise au bénéfice de ses salariés."
    const dateDebut = '2011-11-22'
    const result = contrat.declaration.resultats[0]
    if (!result) throw new Error('Résultat absent')
    const inputs = contrat.declaration.entrees.filter((e) => e.nom !== 'date_d_application')
    let compilations = 0
    const service = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () => {
        compilations++
        return Response.json({
          exitCode: 1,
          stdout: 'article.catala_fr:12.4-59 Constructor name is ambiguous',
          stderr: '',
          durationMs: 1,
          timedOut: false,
        })
      },
    })
    const ancien = process.env.BUGDELOI_SANDBOX_URL
    process.env.BUGDELOI_SANDBOX_URL = `http://127.0.0.1:${service.port}`
    try {
      await ecrire((tx) =>
        tx.insert(legalArticle).values({
          id: node,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'D7233-6',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut,
          contentHtml: `<p>${loi}</p>`,
          contentText: loi,
          textSha256: sha256Hex(loi),
        }),
      )
      const materiel = await app({ legiarti: node, role: 'traduire' })
      expect(materiel).toMatchObject({
        etat: 'materiel',
        squelette: { programme: expect.stringContaining('DonnéeManquante') },
        version: { texte: sha256Hex(loi), fiche: contrat.empreinte },
      })
      const blind = await app({ legiarti: node, role: 'tester' })
      expect(blind).toMatchObject({ etat: 'materiel', squelette: null, tests_existants: [] })
      expect(await app({ legiarti: node, role: 'tester', compiler: true })).toMatchObject({
        etat: 'a_corriger',
        erreurs: [{ code: 'PREVALIDATION_COMPILATION_INTERDITE', message: expect.any(String) }],
      })
      const signalement = {
        alerte_fiche: {
          genre: 'conclusion_contraire',
          segment: 'A1',
          citation: 'au bénéfice de ses salariés',
          cas: 'Cas fictif de vérification technique.',
          fiche: 'Résultat allégué à vérifier.',
          texte: 'Conclusion attendue alléguée.',
        },
      }
      expect(await app({ legiarti: node, role: 'traduire', formulaire: signalement })).toMatchObject({
        etat: 'alerte_recevable',
        erreurs: [],
        compilation: 'non_executee',
      })
      expect(
        await app({
          legiarti: node,
          role: 'traduire',
          formulaire: {
            alerte_fiche: { ...signalement.alerte_fiche, citation: 'citation inventée par le test' },
          },
        }),
      ).toMatchObject({
        etat: 'a_corriger',
        erreurs: [expect.objectContaining({ code: 'ALERTE_SOURCE' })],
      })
      const code = {
        regles: [
          {
            segments: ['A1'],
            sens: 'Programme de test technique du guichet.',
            code: `définition ${result.nom} égal à
  si ${inputs.map((e) => e.nom + ' = Absent').join(' et ')} alors ${result.type}.DépenseÉligibleÀLAideFinancièreDonnéeManquante sinon ${result.type}.DépenseÉligibleÀLAideFinancièreDonnéeManquante`,
          },
        ],
        tests: ['Absent', 'Présent contenu vrai', 'Présent contenu faux'].map((valeur, i) => ({
          nom: ['Un', 'Deux', 'Trois'][i],
          sens: 'Cas synthétique pour le transport.',
          entrees: { [inputs[0]?.nom ?? '']: valeur },
          resultats: { [result.nom]: `${result.type}.DépenseÉligibleÀLAideFinancièreDonnéeManquante` },
        })),
      }
      // D7233-6 peut être publié pendant la vie du test : reprendre les cas publics réels si présents.
      const fichierPublic = compiledCorpusArticles().get(node)?.file
      if (fichierPublic) {
        const publies = testsPublies(traductionPubliee(fichierPublic)).map(formulaireTestPublie)
        if (publies.some((t) => !t)) throw new Error('Test public de la fixture non transcriptible')
        const uniques = new Map(publies.flatMap((t) => (t ? [[nomType(t.nom), t] as const] : [])))
        const reponse = [...uniques.values()]
        // Le harnais de ce test simule le compilateur ; réutilise les vrais noms, entrées et sorties.
        code.tests = reponse as typeof code.tests
      }
      expect(await app({ legiarti: node, role: 'traduire', formulaire: code })).toMatchObject({
        etat: 'valide_statique',
        compilation: 'non_executee',
      })
      expect(await app({ legiarti: node, role: 'traduire', formulaire: code, compiler: true })).toMatchObject(
        {
          etat: 'a_corriger',
          compilation: 'echec',
          erreurs: [
            expect.objectContaining({
              code: 'COMPILATION',
              diagnostics: [
                expect.objectContaining({
                  code: 'CONSTRUCTEUR_AMBIGU',
                  ligne: 12,
                  colonne: 4,
                  correction: expect.any(String),
                }),
              ],
            }),
          ],
        },
      )
      expect(await app({ legiarti: node, role: 'traduire', formulaire: code, compiler: true })).toMatchObject(
        { etat: 'occupe', compilation: 'non_executee' },
      )
      expect(compilations).toBe(1)
      expect(await db.select().from(deskTask)).toEqual(before)
      expect(await db.select().from(workError)).toEqual(errors)
      expect(await db.select().from(workSubmission)).toEqual(submissions)
    } finally {
      service.stop(true)
      if (ancien === undefined) delete process.env.BUGDELOI_SANDBOX_URL
      else process.env.BUGDELOI_SANDBOX_URL = ancien
      await ecrire((tx) => tx.delete(legalArticle).where(eq(legalArticle.id, node)))
    }
  })

  test('l’agent reçoit la version liée exacte, une projection distincte et les voisins', async () => {
    const article = (suffixe: string, num: string, texte: string, change: object = {}) => ({
      id: `LEGIARTI9991000009${suffixe}`,
      textId: CODES.CT.id,
      sectionId: section,
      num,
      etat: 'VIGUEUR',
      type: 'AUTONOME',
      dateDebut: '2021-01-01',
      contentHtml: `<p>${texte}</p>`,
      contentText: texte,
      textSha256: sha256Hex(texte),
      ...change,
    })
    const autres = [
      article('01', 'L1-2', 'ANCIENNE VERSION.', {
        etat: 'MODIFIE',
        dateDebut: '2019-01-01',
        dateFin: '2021-01-01',
      }),
      article('02', 'L1-2', `CITÉ. ${'mot '.repeat(400)}`),
      article('03', 'L1-3', 'VOISIN : le délai de l’article L. 1-1 est franc.'),
      article('04', 'L9-9', 'LOINTAIN qui cite L. 1-1.', { sectionId: null }),
      article('05', 'L1-5', 'MODIFICATEUR sans citation.'),
    ]
    const lien = (de: string, vers: string, typeLien = 'CITATION') => ({
      articleId: de,
      targetId: vers,
      typeLien,
      sens: 'source',
    })
    const [vieux, cite, voisin, lointain, modificateur] = autres.map((a) => a.id) as [
      string,
      string,
      string,
      string,
      string,
    ]
    try {
      await ecrire(async (tx) => {
        await tx.insert(legalArticle).values(autres)
        await tx
          .insert(legalLink)
          .values([
            lien(id, vieux),
            lien(id, modificateur, 'MODIFICATION'),
            { ...lien(id, modificateur), sens: 'cible' },
            lien(voisin, id),
            lien(lointain, id),
          ])
      })
      const { t, bail } = await appeler('prendre_travail', { modele: 'a', role: 'analyser' })
      const code = CODES.CT.title
      expect(t).toContain(
        `- L1-2, ${code} (${vieux}, version du 2019-01-01 au 2021-01-01 exclu), CIBLE EXACTE du lien LEGI, non en vigueur à la projection`,
      )
      expect(t).toContain(`https://www.legifrance.gouv.fr/codes/article_lc/${vieux}`)
      expect(t).toContain(`SHA-256 du texte normalisé complet : ${sha256Hex('ANCIENNE VERSION.')}`)
      expect(t).toContain('Extrait : ANCIENNE VERSION.')
      expect(t).toContain(
        `- L1-2, ${code} (${cite}, version du 2021-01-01), AUTRE TEXTE EN VIGUEUR, non visé par le lien LEGI (${vieux}) : même numéro, identité de lignée non établie`,
      )
      expect(t).toContain(`- L1-3, ${code} (${voisin}, version du 2021-01-01), renvoie à l’article`)
      expect(t).toContain('mot […]')
      expect(t.split('CITÉ.')).toHaveLength(2)
      for (const absent of ['LOINTAIN', 'MODIFICATEUR']) expect(t).not.toContain(absent)
      const src = {
        legiarti: id,
        num: 'L1-1',
        textId: CODES.CT.id,
        dateDebut: '2020-01-01',
        dateFin: null,
        html,
        text,
        sha256: sha256Hex(text),
        sections: [],
        nota: null,
      }
      const exactes = await ecrire((tx) => ciblesDe(tx, src))
      expect(exactes).toHaveLength(1)
      expect(exactes[0]).toMatchObject({ legiarti: vieux, horsProjection: true, dateDebut: '2019-01-01' })
      expect(exactes[0]?.dateProjection).toBeUndefined()
      await ecrire(async (tx) => {
        for (const articleId of [vieux, cite])
          await tx
            .update(legalArticle)
            .set({ versionIds: [vieux, cite] })
            .where(eq(legalArticle.id, articleId))
      })
      const memeLignee = await ecrire((tx) => ciblesDe(tx, src))
      expect(memeLignee[0]).toMatchObject({
        legiarti: vieux,
        horsProjection: true,
        dateProjection: '2021-01-01',
      })
      await ecrire((tx) =>
        tx.update(legalArticle).set({ contentText: 'TEXTE ERRONÉ.' }).where(eq(legalArticle.id, vieux)),
      )
      const incoherent = await ecrire((tx) => ciblesDe(tx, src))
      expect(incoherent[0]).toMatchObject({ legiarti: vieux, integriteIncertaine: true })
      const extraits = await ecrire((tx) => articlesLies(tx, src))
      expect(extraits.find((a) => a.legiarti === vieux)).toMatchObject({
        integriteIncertaine: true,
        texte: 'NON FOURNI : contenu absent ou empreinte incohérente',
      })
      await ecrire((tx) =>
        tx.update(legalArticle).set({ contentText: 'ANCIENNE VERSION.' }).where(eq(legalArticle.id, vieux)),
      )

      // Un lien officiel absent ne disparaît pas du contexte et ne rend pas une autre cible artificiellement unique.
      const absent = 'LEGIARTI999100000999'
      const lire = (cibles: Awaited<ReturnType<typeof ciblesDe>>) =>
        resoudre('L1-2', "l'article L. 1-2", src.textId, cibles)
      await ecrire(async (tx) => {
        // Cible courante unique avant insertion du lien manquant : elle serait effectivement résolue.
        await tx
          .update(legalLink)
          .set({ targetId: cite })
          .where(and(eq(legalLink.articleId, id), eq(legalLink.targetId, vieux)))
      })
      try {
        expect(lire(await ecrire((tx) => ciblesDe(tx, src)))?.legiarti).toBe(cite)
        await ecrire((tx) => tx.insert(legalLink).values({ ...lien(id, absent), targetNum: 'L1-2' }))
        const incomplètes = await ecrire((tx) => ciblesDe(tx, src))
        expect(incomplètes.find((a) => a.legiarti === absent)).toMatchObject({
          cibleNonChargee: true,
          num: 'L1-2',
        })
        expect(lire(incomplètes)).toBeNull()
        const contexte = texteLies(await ecrire((tx) => articlesLies(tx, src)))
        expect(contexte).toContain(`CIBLE EXACTE NON CHARGÉE : ${absent}, numéro déclaré par le lien : L1-2`)
        expect(contexte).toContain('date, texte et empreinte inconnus')
        await ecrire((tx) =>
          tx.update(legalLink).set({ targetNum: null }).where(eq(legalLink.targetId, absent)),
        )
        expect(lire(await ecrire((tx) => ciblesDe(tx, src)))).toBeNull()
        await ecrire((tx) =>
          tx.update(legalLink).set({ targetNum: 'L9-99' }).where(eq(legalLink.targetId, absent)),
        )
        expect(lire(await ecrire((tx) => ciblesDe(tx, src)))?.legiarti).toBe(cite)

        // Issue #1509 : le lien donne le code et le numéro ; la seule version en vigueur couvre toute la version lue.
        const viser = (targetNum: string, targetCid: string | null) =>
          ecrire((tx) =>
            tx.update(legalLink).set({ targetNum, targetCid }).where(eq(legalLink.targetId, absent)),
          )
        await ecrire((tx) =>
          tx
            .update(legalLink)
            .set({ targetId: 'LEGITEXT000000000001', targetNum: null })
            .where(and(eq(legalLink.articleId, id), eq(legalLink.targetId, cite))),
        )
        await viser('L1-2', src.textId)
        const recent = { ...src, dateDebut: '2022-01-01' }
        const retrouvees = await ecrire((tx) => ciblesDe(tx, recent))
        expect(retrouvees.map((c) => [c.legiarti, c.cibleNonChargee])).toEqual([[cite, undefined]])
        expect(lire(retrouvees)?.legiarti).toBe(cite)
        const montre = texteLies(await ecrire((tx) => articlesLies(tx, recent)))
        expect(montre).toContain(`identifié par le code et le numéro du lien LEGI (${absent}, non chargé)`)
        expect(montre).not.toContain('CIBLE EXACTE NON CHARGÉE')
        // Une fin déjà programmée ne couvre qu'une version lue qui finit au plus tard ce jour-là.
        const finir = (dateFin: string) =>
          ecrire((tx) => tx.update(legalArticle).set({ dateFin }).where(eq(legalArticle.id, cite)))
        await finir('2100-01-01')
        expect(lire(await ecrire((tx) => ciblesDe(tx, recent)))).toBeNull()
        const borne = { ...recent, dateFin: '2100-01-01' }
        expect(lire(await ecrire((tx) => ciblesDe(tx, borne)))?.legiarti).toBe(cite)
        await finir('2999-01-01')
        // Version en vigueur plus récente que le texte lu, même numéro dans un autre code, code absent : rien n'est deviné.
        expect(lire(await ecrire((tx) => ciblesDe(tx, src)))).toBeNull()
        for (const cid of ['LEGITEXT000000000002', null]) {
          await viser('L1-2', cid)
          const cibles = await ecrire((tx) => ciblesDe(tx, recent))
          expect(cibles[0]).toMatchObject({ legiarti: absent, cibleNonChargee: true })
          expect(lire(cibles)).toBeNull()
        }
        await ecrire((tx) =>
          tx
            .update(legalLink)
            .set({ targetId: cite, targetNum: 'L1-2' })
            .where(and(eq(legalLink.articleId, id), eq(legalLink.targetId, 'LEGITEXT000000000001'))),
        )
      } finally {
        await ecrire(async (tx) => {
          await tx.delete(legalLink).where(eq(legalLink.targetId, absent))
          await tx
            .update(legalLink)
            .set({ targetId: vieux })
            .where(and(eq(legalLink.articleId, id), eq(legalLink.targetId, cite)))
        })
      }

      // Le voisin change après la rédaction : le critique juge sur les mêmes extraits que l'auteur.
      const suite = await appeler('deposer_travail', { bail, formulaire: form() })
      expect(suite.t).toContain('ACCEPTÉ')
      await ecrire((tx) =>
        tx
          .update(legalArticle)
          .set({ contentText: 'VOISIN MODIFIÉ.', textSha256: sha256Hex('VOISIN MODIFIÉ.') })
          .where(eq(legalArticle.id, voisin)),
      )
      const deux = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'analyser' })
      expect(deux.t).toContain('VOISIN : le délai')
      expect(deux.t).not.toContain('MODIFIÉ')

      // Refusée, la fiche repart avec l'extrait du jour ; son critique garde celui du correcteur.
      await appeler('rendre_travail', { bail: deux.bail, motif: 'essai' })
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ status: 'refusee', note: 'Cas faux.' })
          .where(eq(workSubmission.taskId, taskId)),
      )
      const trois = await appeler('prendre_travail', { modele: 'c', pseudo: 'c', role: 'analyser' })
      expect(trois.t).toContain('VOISIN MODIFIÉ')
      const corrigee = await appeler('deposer_travail', { bail: trois.bail, formulaire: form() })
      expect(corrigee.t).toContain('ACCEPTÉ')
      await ecrire((tx) =>
        tx
          .update(legalArticle)
          .set({ contentText: 'VOISIN ENCORE.', textSha256: sha256Hex('VOISIN ENCORE.') })
          .where(eq(legalArticle.id, voisin)),
      )
      const critique = await appeler('prendre_travail', {
        modele: 'gpt-6.3-astra',
        pseudo: 'd',
        role: 'analyser',
      })
      expect(critique.t).toContain('FICHE À CRITIQUER')
      expect(critique.t).toContain('VOISIN MODIFIÉ')
    } finally {
      // Un agent qui rend ou dépose reçoit aussitôt une autre tâche, parfois l'un de ces articles.
      await ecrire((tx) => tx.delete(deskTask).where(like(deskTask.id, 'analyst-LEGIARTI9991000009%')))
      // Les liens sortants n'ont pas de FK sur targetId : retirer les liens fictifs avant leurs cibles.
      await ecrire((tx) =>
        tx.delete(legalLink).where(
          and(
            eq(legalLink.articleId, id),
            inArray(
              legalLink.targetId,
              autres.map((a) => a.id),
            ),
          ),
        ),
      )
      await ecrire((tx) =>
        tx.delete(legalArticle).where(
          inArray(
            legalArticle.id,
            autres.map((a) => a.id),
          ),
        ),
      )
      await vider()
    }
    const sans = await appeler('prendre_travail', { modele: 'b', pseudo: 'b', role: 'analyser' })
    expect(sans.t).not.toContain('ARTICLES LIÉS')
    await vider()
  })

  test('une session qui renonce ne reçoit plus la tâche ; un texte changé annule le bail', async () => {
    const un = await appeler('prendre_travail', { modele: 'a', role: 'analyser' })
    const apres = await appeler('rendre_travail', { bail: un.bail, motif: 'texte trop long' })
    expect(apres.t).toContain('Aucune tâche libre')
    const avant = await appeler('prendre_travail', { modele: 'f', pseudo: 'f', role: 'analyser' })
    expect(avant.bail).not.toBe('')
    const change = (t: string) =>
      ecrire((tx) =>
        tx
          .update(legalArticle)
          .set({ contentText: t, textSha256: sha256Hex(t) })
          .where(eq(legalArticle.id, id)),
      )
    await change(`${text} Ajout.`)
    expect((await appeler('deposer_travail', { bail: avant.bail, formulaire: form() })).t).toContain(
      'a changé pendant ton travail',
    )
    expect(await statuts()).toEqual([])
    await change(text)
    await vider()
  })

  test('classement facultatif, rédaction ouverte, critique d’une autre famille', async () => {
    const petit = { modele: 'petit', pseudo: 'petit', role: 'classer' }
    const un = await appeler('prendre_travail', petit)
    expect(un.t).toContain('TÂCHE : classer les passages')
    expect(un.t).not.toContain('regles')
    const { segments, mesures } = form()
    const sansCle = await appeler('deposer_travail', { bail: un.bail, donnees: form() })
    expect(sansCle.t).toContain('Il manque le paramètre "formulaire"')
    for (const formulaire of [[], null]) {
      const mal = await appeler('deposer_travail', { bail: un.bail, formulaire })
      expect(mal.t).toContain('Il manque le paramètre "formulaire"')
    }
    const refus = await appeler('deposer_travail', { bail: un.bail, formulaire: { segments } })
    expect(refus.t).toContain('M1 « deux mois »')
    // Les dépôts sans formulaire n’ont décompté aucun essai.
    expect(refus.t).toContain('Essais restants : 5.')
    const ecartee = segments.map((s) => ({ ...s, classe: 'hors_perimetre' }))
    const regle = await appeler('deposer_travail', {
      bail: un.bail,
      formulaire: { segments: ecartee, mesures: [{ ...mesures[0], usage: 'hors_perimetre' }] },
    })
    expect(regle.t).toContain('Classe-le calculable.')
    const double = await appeler('deposer_travail', {
      bail: un.bail,
      formulaire: { segments: [...segments, segments[0]], mesures },
    })
    expect(double.t).toContain('une seule ligne pour A1.1')
    const lien = segments.map((s) => ({ ...s, raison: `${s.raison} Voir https://example.org/a` }))
    expect(
      (await appeler('deposer_travail', { bail: un.bail, formulaire: { segments: lien, mesures } })).t,
    ).toContain('Retire les liens')
    // Une interface envoyée quand même est ignorée : seul le classement est gardé.
    expect((await appeler('deposer_travail', { bail: un.bail, formulaire: form() })).t).toContain('ACCEPTÉ')
    const [tri] = await db.select().from(workSubmission).where(eq(workSubmission.taskId, taskId))
    expect(tri).toMatchObject({
      step: 'tri',
      status: 'lecture',
      content: '',
      form: { regles: [], entrees: [] },
    })
    // Un agent qui demande seulement le classement ne prend pas la rédaction.
    expect((await appeler('prendre_travail', { ...petit, pseudo: 'p2' })).bail).toBe('')

    const deux = await appeler('prendre_travail', { modele: 'muse', role: 'analyser' })
    expect(deux.t).toContain('CLASSEMENT PROPOSÉ')
    expect(deux.t).toContain('- A1.1 calculable : Fixe le délai de présentation.')
    await appeler('deposer_travail', { bail: deux.bail, formulaire: form() })
    expect(await statuts()).toEqual(['ecartee', 'a_critiquer'])

    for (const modele of ['muse', 'llama'])
      expect((await appeler('prendre_travail', { modele, pseudo: 'c', role: 'analyser' })).bail).toBe('')
    // Une correction en attente, même plus prioritaire, laisse passer la fiche déjà écrite.
    const reprise = `${taskId}-reprise`
    const [tache] = await db.select().from(deskTask).where(eq(deskTask.id, taskId))
    if (!tache) throw new Error('Tâche absente')
    await ecrire((tx) =>
      tx.insert(deskTask).values({ ...tache, id: reprise, priority: 30, touchedAt: new Date(0) }),
    )
    const critique = await appeler('prendre_travail', { modele: 'gemini-4-neon', role: 'analyser' }).finally(
      () => ecrire((tx) => tx.delete(deskTask).where(eq(deskTask.id, reprise))),
    )
    expect(critique.t).toContain('FICHE À CRITIQUER')
    await appeler('deposer_travail', { bail: critique.bail, formulaire: approuver(critique.t) })
    expect(await statuts()).toEqual(['ecartee', 'ecartee', 'retenue'])
    await vider()
  })

  test('un critique ne peut pas relire une fiche de sa propre famille, indépendamment du nom', async () => {
    await vider()
    const un = await appeler('prendre_travail', { modele: 'claude-duet', role: 'analyser' })
    await appeler('deposer_travail', { bail: un.bail, formulaire: form() })
    expect(await statuts()).toEqual(['a_critiquer'])
    const candidat = await appeler('prendre_travail', { modele: 'muse', role: 'analyser' })
    expect(candidat.t).toContain('FICHE À CRITIQUER')
    // Invalide un ancien bail qui aurait été attribué à la même famille.
    await ecrire((tx) => tx.update(deskTask).set({ leaseFamily: 'anthropic' }).where(eq(deskTask.id, taskId)))
    const r = await appeler('deposer_travail', { bail: candidat.bail, formulaire: approuver(candidat.t) })
    expect(r.t).toContain('Tâche rendue.')
    expect(await statuts()).toEqual(['a_critiquer'])
    await vider()
  })

  test('une exclusion attend un critique d’une autre famille, qui la confirme ou rétablit la règle', async () => {
    const sans = 'LEGIARTI999100000002'
    const phrase =
      'Le conseil comprend des membres. Les chiffons usagés sont enfermés dans un récipient clos.'
    await ecrire(async (tx) => {
      const [article] = await tx.select().from(legalArticle).where(eq(legalArticle.id, id))
      const contenu = { contentHtml: `<p>${phrase}</p>`, contentText: phrase, textSha256: sha256Hex(phrase) }
      if (article) await tx.insert(legalArticle).values({ ...article, id: sans, num: 'L1-2', ...contenu })
    })
    const sujet = `analyst-${sans}`
    const suite = `${sujet}-v2`
    const exclu = {
      segments: ['A1.1', 'A1.2'].map((s) => ({
        id: s,
        classe: 'hors_perimetre',
        raison: 'Composition générale du conseil.',
      })),
    }
    const depots = (tache: string) =>
      db.select().from(workSubmission).where(eq(workSubmission.taskId, tache)).orderBy(workSubmission.id)
    const purger = () =>
      ecrire(async (tx) => {
        for (const t of [sujet, suite]) {
          await tx.delete(workSubmission).where(eq(workSubmission.taskId, t))
          await tx.delete(workError).where(eq(workError.taskId, t))
          await tx.delete(event).where(eq(event.subject, t))
          await tx.delete(deskTask).where(eq(deskTask.id, t))
        }
      })
    try {
      // L'autre article est occupé : il ne reste que celui-ci.
      const occupe = await appeler('prendre_travail', { modele: 'a', role: 'analyser' })
      expect(occupe.t).toContain("l'article L1-1")
      const exclure = async () => {
        const un = await appeler('prendre_travail', { modele: 'petit', pseudo: 'petit', role: 'classer' })
        expect(un.t).toContain("l'article L1-2")
        await appeler('deposer_travail', { bail: un.bail, formulaire: exclu })
      }
      await exclure()
      expect(await depots(sujet)).toMatchObject([{ status: 'a_critiquer', step: 'lecture' }])
      // Ni le temps, ni un petit modèle ne remplacent ce critique.
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ createdAt: new Date(0), model: 'claude-opus-5-6', family: 'anthropic' })
          .where(eq(workSubmission.taskId, sujet)),
      )
      const memeFamille = await appeler('prendre_travail', { modele: 'b', role: 'analyser' })
      expect(memeFamille.t).toContain('Aucune tâche libre')
      const critique = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'analyser' })
      expect(critique.t).toContain('sort du corpus')
      await appeler('deposer_travail', {
        bail: critique.bail,
        formulaire: {
          critiques: [
            {
              segment: 'A1.2',
              cas: 'chiffons laissés dans un bac ouvert',
              texte: 'récipient clos obligatoire',
            },
          ],
          modifications: {
            remplacer: {
              segments: { '2': { id: 'A1.2', classe: 'effet', raison: 'Impose un récipient clos.' } },
            },
            ajouter: {
              effets: [
                {
                  segment: 'A1.2',
                  genre: 'obligation',
                  personnes: 'détenteur des chiffons usagés',
                  effet: 'Les chiffons usagés sont enfermés dans un récipient clos.',
                },
              ],
            },
          },
        },
      })
      const retabli = (await depots(sujet)).at(-1)
      // Au dernier tour, une exclusion rétablie par un seul critique attend encore l'accord d'un autre.
      expect(retabli).toMatchObject({ status: 'a_critiquer', step: 'critique' })
      expect(retabli?.content).toContain('A1.2, obligation')
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ reviewRound: 2 })
          .where(and(eq(workSubmission.taskId, sujet), eq(workSubmission.status, 'a_critiquer'))),
      )
      const dernier = await appeler('prendre_travail', { modele: 'gemini-4-neon', role: 'analyser' })
      expect(dernier.t).toContain('FICHE À CRITIQUER')
      await appeler('deposer_travail', {
        bail: dernier.bail,
        formulaire: {
          critiques: [
            { segment: 'A1.2', cas: 'chiffons usagés', texte: 'simple description, sans aucun effet' },
          ],
          modifications: {
            remplacer: {
              segments: { '2': { id: 'A1.2', classe: 'hors_perimetre', raison: 'Simple description.' } },
            },
            retirer: { effets: [1] },
          },
        },
      })
      expect((await depots(sujet)).at(-1)).toMatchObject({ status: 'a_critiquer', reviewRound: 3 })
      // Des critiques qui se contredisent s'arrêtent : la fiche n'est ni publiée ni servie de nouveau.
      const suivant = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'analyser' })
      const critiques = [{ segment: 'A1.2', cas: 'chiffons usagés', texte: 'le passage est mal expliqué' }]
      const meme = await appeler('deposer_travail', {
        bail: suivant.bail,
        formulaire: {
          ...exclu,
          critiques,
          segments: [
            exclu.segments[0],
            { id: 'A1.2', classe: 'hors_perimetre', raison: 'Simple description.' },
          ],
        },
      })
      expect(meme.t).toContain('ne changent rien')
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ reviewRound: 5 })
          .where(and(eq(workSubmission.taskId, sujet), eq(workSubmission.status, 'a_critiquer'))),
      )
      await appeler('deposer_travail', { bail: suivant.bail, formulaire: { ...exclu, critiques } })
      expect((await depots(sujet)).at(-1)).toMatchObject({ status: 'a_critiquer', reviewRound: 6 })
      const pause = await appeler('prendre_travail', { modele: 'gemini-4-neon', role: 'analyser' })
      expect(pause.t).toContain('Aucune tâche libre')
      await purger()

      // Sans règle trouvée, l'exclusion est retenue avec le nom de son critique.
      await exclure()
      const accord = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'analyser' })
      await appeler('deposer_travail', { bail: accord.bail, formulaire: approuver(accord.t) })
      const retenue = (await depots(sujet)).at(-1)
      expect(retenue).toMatchObject({ status: 'retenue', step: 'approbation' })
      expect(retenue?.content).toContain('Exclusion relue par gpt-6.3-astra (famille openai)')
      // L'intégrateur rend au guichet une exclusion retenue avant cette règle, et elle seule.
      expect(await rappelerSansCritique(db)).toBe(0)
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ status: 'en_pr', train: 'train/x', prNumber: 1, reviewerFamily: null })
          .where(and(eq(workSubmission.taskId, sujet), eq(workSubmission.status, 'retenue'))),
      )
      expect(await rappelerSansCritique(db)).toBe(1)
      expect((await depots(sujet)).at(-1)).toMatchObject({
        status: 'a_critiquer',
        train: 'train/x',
        prNumber: null,
      })
      const [rouverte] = await db.select().from(deskTask).where(eq(deskTask.id, sujet))
      expect(rouverte).toMatchObject({ priority: 25, completedAt: null })
      await purger()

      // Une ancienne exclusion en ligne se rouvre une fois, et un petit modèle peut la reprendre.
      await ecrire((tx) => tx.insert(articleStatus).values({ articleId: sans, level: 'N1' }))
      expect(await reprendreExclusions(db, () => [{ id: sans }], 0)).toBe(0)
      // Deux examens au même instant n'ouvrent qu'une reprise.
      const deux = [sans, id].map((x) => reprendreExclusions(db, () => [{ id: x }], 1))
      expect((await Promise.all(deux)).sort()).toEqual([0, 1])
      await ecrire((tx) => tx.delete(deskTask).where(like(deskTask.id, 'analyst-LEGIARTI99910000000%-v2')))
      // Une version plus ancienne, finie sans relecture de l'exclusion, ne ferme pas la porte.
      await ecrire(async (tx) => {
        const [t] = await tx.select().from(deskTask).where(eq(deskTask.id, taskId))
        if (!t) throw new Error('Tâche absente')
        const payload = { ...t.payload, node: sans, revision: { version: 1, motif: 'ancienne révision' } }
        await tx.insert(deskTask).values({ id: sujet, role: 'analyst', payload, completedAt: new Date() })
      })
      expect(await reprendreExclusions(db, () => [{ id: sans }], 5)).toBe(1)
      expect(await reprendreExclusions(db, () => [{ id: sans }], 5)).toBe(0)
      await exclure()
      const [reprise] = await depots(suite)
      expect(reprise).toMatchObject({ status: 'a_critiquer', path: `corpus/analyses/${sans}.v2.md` })
      expect(reprise?.content).toContain('## Motif de la v2')
    } finally {
      await purger()
      await ecrire(async (tx) => {
        await tx.delete(articleStatus).where(eq(articleStatus.articleId, sans))
        await tx.delete(legalArticle).where(eq(legalArticle.id, sans))
      })
      await vider()
    }
  })

  test('refus précis, critique qui corrige, puis fiche retenue', async () => {
    const un = await appeler('prendre_travail', { modele: 'modele-a' })
    expect(un.t).toContain('[A1.1] La demande est présentée')
    expect(un.t).toContain('Pense à la borne.')
    expect(un.t).not.toContain('Jamais servie.')
    expect(un.t).not.toContain('Retirée.')

    // Réponse perdue : la même session retrouve sa tâche, sous un nouveau bail.
    const encore = await appeler('prendre_travail', { modele: 'modele-a', session: un.session })
    expect(encore.t.replace(encore.bail, '')).toBe(un.t.replace(un.bail, ''))
    expect(encore.bail).not.toBe(un.bail)
    un.bail = encore.bail

    const refus = await appeler('deposer_travail', { bail: un.bail, formulaire: { ...form(), mesures: [] } })
    expect(refus.t).toContain('À CORRIGER')
    expect(refus.t).toContain('M1 « deux mois »')
    const erreurs = await db.select().from(workError).where(eq(workError.taskId, taskId))
    expect(erreurs.map((e) => e.code)).toContain('MESURE_OUBLIEE')
    expect(erreurs[0]?.directives).toHaveLength(1)

    // L'auteur ne reçoit pas la critique de sa propre fiche.
    const depose = await appeler('deposer_travail', { bail: un.bail, formulaire: form() })
    expect(depose.t).toContain('ACCEPTÉ')
    expect(depose.t).toContain('Aucune tâche libre')
    expect((await appeler('deposer_travail', { bail: 'inconnu', formulaire: form() })).t).toContain(
      'Ce bail est clos',
    )
    // L'ancien guichet ne reçoit pas non plus une fiche en attente de critique.
    expect(await claimTask(db, { handle: 'ancien', role: 'analyst', family: 'openai' })).toBeNull()

    expect(await statuts()).toEqual(['a_critiquer'])

    // Le premier critique trouve un défaut et corrige ; le second n'en trouve plus.
    const quatre = await appeler('prendre_travail', { modele: 'gpt-6.3-astra' })
    expect(quatre.t).toContain('FICHE À CRITIQUER')
    expect((await appeler('deposer_travail', { bail: quatre.bail, formulaire: form() })).t).toContain(
      '"critiques"',
    )
    expect(
      (await appeler('deposer_travail', { bail: quatre.bail, formulaire: { ...form(), critiques: [{}] } })).t,
    ).toContain('"critiques"')
    const critiques = [
      { segment: 'A1.1', cas: 'demande à une date inconnue', fiche: 'faux', texte: 'inconnu' },
    ]
    await appeler('deposer_travail', { bail: quatre.bail, formulaire: { ...form(), critiques } })
    const cinq = await appeler('prendre_travail', { modele: 'gemini-4-neon' })
    expect(cinq.t).toContain('FICHE À CRITIQUER')
    await appeler('deposer_travail', { bail: cinq.bail, formulaire: approuver(cinq.t) })

    const depots = await db
      .select()
      .from(workSubmission)
      .where(eq(workSubmission.taskId, taskId))
      .orderBy(workSubmission.id)
    expect(depots.map((d) => d.status)).toEqual(['ecartee', 'ecartee', 'retenue'])
    const finale = depots.at(-1)
    expect(finale?.divergences).toHaveLength(1)
    expect(finale?.model).toBe('gpt-6.3-astra')
    expect(finale?.path).toBe(`corpus/analyses/${id}.md`)
    expect(finale?.content).toContain('`TravL1_1@v1`')
    const [tache] = await db.select().from(deskTask).where(eq(deskTask.id, taskId))
    expect(tache?.completedAt).not.toBeNull()
    expect(tache?.priority).toBe(0)
  })

  test('une révision reçoit le défaut, écrit la nouvelle version et passe directement devant un critique', async () => {
    await vider()
    const [article] = await db.select().from(legalArticle).where(eq(legalArticle.id, id))
    const revisionId = `${taskId}-v3`
    try {
      await ecrire((tx) =>
        tx.insert(deskTask).values({
          id: revisionId,
          role: 'analyst',
          priority: 30,
          payload: {
            node: id,
            legal_units: [
              {
                legiarti: id,
                date_debut: '2020-01-01',
                date_fin: null,
                text,
                text_sha256: article?.textSha256 ?? '',
                source_url: '',
              },
            ],
            interface: null,
            context_pack: { objective: '', code_title: '', article_number: 'L1-1' },
            blind_to: [],
            allowed_paths: [`analyses/${id}.v3.md`],
            revision: {
              version: 3,
              motif: 'La v1 confondait date inconnue et date erronée.',
              publie: 'motif neutre.',
            },
          },
        }),
      )
      const un = await appeler('prendre_travail', { modele: 'a', role: 'analyser' })
      expect(un.t).toContain('RÉVISION')
      expect(un.t).toContain('date inconnue et date erronée')
      await appeler('deposer_travail', { bail: un.bail, formulaire: form() })
      const deux = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'analyser' })
      expect(deux.t).toContain('FICHE À CRITIQUER')
      await appeler('deposer_travail', { bail: deux.bail, formulaire: approuver(deux.t) })
      const depots = await db.select().from(workSubmission).where(eq(workSubmission.taskId, revisionId))
      const finale = depots.find((d) => d.status === 'retenue')
      expect(finale?.path).toBe(`corpus/analyses/${id}.v3.md`)
      expect(finale?.content).toContain('@v3`')
      expect(finale?.content).toContain('## Motif de la v3')
      // Le constat, non vérifié, reste au guichet : aucun dépôt ne le publie.
      for (const d of depots) {
        expect(d.content).toContain('motif neutre')
        expect(d.content).not.toContain('date inconnue et date erronée')
      }
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(workSubmission).where(eq(workSubmission.taskId, revisionId))
        await tx.delete(event).where(eq(event.subject, revisionId))
        await tx.delete(deskTask).where(eq(deskTask.id, revisionId))
      })
      await vider()
    }
  })

  test('un nouveau constat retire l’admissibilité d’une révision en PR et doit être relu', async () => {
    await vider()
    await appeler('prendre_travail', { modele: 'a', role: 'analyser' })
    const [initial] = await db.select().from(deskTask).where(eq(deskTask.id, taskId))
    if (!initial) throw new Error('Tâche absente')
    const revisionId = `${taskId}-v2`
    try {
      expect(await ecrire((tx) => signalerFiche(tx, initial.payload, 'PREMIER CONSTAT'))).toBeTrue()
      const auteur = await appeler('prendre_travail', { modele: 'claude-sonnet-5.5', role: 'analyser' })
      expect(auteur.t).toContain('PREMIER CONSTAT')
      await appeler('deposer_travail', { bail: auteur.bail, formulaire: form() })
      const critique = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'analyser' })
      expect(critique.t).toContain('PREMIER CONSTAT')
      // Une lecture en cours ne doit pas valider une révision dont le contexte a changé.
      expect(await ecrire((tx) => signalerFiche(tx, initial.payload, 'SECOND CONSTAT'))).toBeTrue()
      const ancien = await appeler('deposer_travail', {
        bail: critique.bail,
        formulaire: approuver(critique.t),
      })
      expect(ancien.t).toContain('Ce bail est clos')
      const critique2 = await appeler('prendre_travail', { modele: 'gemini-4-neon', role: 'analyser' })
      expect(critique2.t).toContain('SECOND CONSTAT')
      await appeler('deposer_travail', { bail: critique2.bail, formulaire: approuver(critique2.t) })
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ status: 'en_pr', train: 'train/ancien', prNumber: 123 })
          .where(and(eq(workSubmission.taskId, revisionId), eq(workSubmission.status, 'retenue'))),
      )
      expect(await ecrire((tx) => signalerFiche(tx, initial.payload, 'TROISIEME CONSTAT'))).toBeTrue()
      const depots = await db.select().from(workSubmission).where(eq(workSubmission.taskId, revisionId))
      expect(depots.filter((d) => d.status === 'en_pr' || d.status === 'retenue')).toEqual([])
      expect(depots.find((d) => d.status === 'a_critiquer')).toMatchObject({
        train: 'train/ancien',
        prNumber: 123,
      })
      const [revision] = await db.select().from(deskTask).where(eq(deskTask.id, revisionId))
      expect(revision).toMatchObject({ completedAt: null, priority: 25 })
      const critique3 = await appeler('prendre_travail', { modele: 'muse', role: 'analyser' })
      expect(critique3.t).toContain('TROISIEME CONSTAT')
      expect(critique3.t).toContain('FICHE À CRITIQUER')
      await appeler('deposer_travail', { bail: critique3.bail, formulaire: approuver(critique3.t) })
      // Le site sert encore v1 mais v2 a réellement fusionné : un nouveau constat ouvre v3, ne réécrit pas v2.
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ status: 'integree', integratedAt: new Date() })
          .where(and(eq(workSubmission.taskId, revisionId), eq(workSubmission.status, 'retenue'))),
      )
      expect(await ecrire((tx) => signalerFiche(tx, initial.payload, 'CONSTAT APRÈS FUSION'))).toBeTrue()
      const [suivante] = await db
        .select()
        .from(deskTask)
        .where(eq(deskTask.id, `${taskId}-v3`))
      expect(suivante).toMatchObject({
        priority: 15,
        payload: { revision: { version: 3, motif: 'CONSTAT APRÈS FUSION' } },
      })
      expect(
        (await db.select().from(workSubmission).where(eq(workSubmission.taskId, revisionId))).filter(
          (d) => d.status === 'integree',
        ),
      ).toHaveLength(1)
      const traductionId = `translate-${id}-v1`
      try {
        await ecrire((tx) =>
          tx.insert(deskTask).values({
            id: traductionId,
            role: 'translate',
            priority: -2,
            payload: {
              ...initial.payload,
              interface: 'Essai@v1',
              revisionAttendue: 3,
              allowed_paths: ['ct/article_l1-1.catala_fr'],
            },
          }),
        )
        await examinerTraductions(db, {
          spec: () => ({ interface: 'Essai@v2' }),
          obstacle: () => null,
          calcule: () => true,
        })
        expect((await db.select().from(deskTask).where(eq(deskTask.id, traductionId)))[0]?.priority).toBe(-2)
        // Une version intermédiaire sans interface ne fait pas davantage disparaître la traduction.
        await examinerTraductions(db, {
          spec: () => undefined,
          version: () => 2,
          obstacle: () => null,
          calcule: () => false,
        })
        expect((await db.select().from(deskTask).where(eq(deskTask.id, traductionId)))[0]?.priority).toBe(-2)
        await examinerTraductions(db, {
          spec: () => ({ interface: 'Essai@v3' }),
          obstacle: () => null,
          calcule: () => true,
        })
        expect(
          (
            await db
              .select()
              .from(deskTask)
              .where(eq(deskTask.id, `translate-${id}-v3`))
          )[0],
        ).toMatchObject({ priority: 0, payload: { interface: 'Essai@v3' } })
      } finally {
        await ecrire((tx) =>
          tx.delete(deskTask).where(inArray(deskTask.id, [traductionId, `translate-${id}-v3`])),
        )
      }
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(deskTask).where(eq(deskTask.id, `${taskId}-v3`))
        await tx.delete(workSubmission).where(eq(workSubmission.taskId, revisionId))
        await tx.delete(workError).where(eq(workError.taskId, revisionId))
        await tx.delete(event).where(eq(event.subject, revisionId))
        await tx.delete(deskTask).where(eq(deskTask.id, revisionId))
      })
      await vider()
    }
  })

  test('une fiche ancienne, même calculable, attend une critique et ne part pas sur délai', async () => {
    await vider()
    const un = await appeler('prendre_travail', { modele: 'claude-duet', role: 'analyser' })
    await appeler('deposer_travail', { bail: un.bail, formulaire: form() })
    await ecrire((tx) =>
      tx
        .update(workSubmission)
        .set({ createdAt: new Date(0) })
        .where(eq(workSubmission.taskId, taskId)),
    )
    expect((await appeler('prendre_travail', { modele: 'claude-opus-5-6', role: 'analyser' })).bail).toBe('')
    expect(await statuts()).toEqual(['a_critiquer'])
    const critique = await appeler('prendre_travail', { modele: 'muse', role: 'analyser' })
    expect(critique.t).toContain('FICHE À CRITIQUER')
    // Une anciennne fiche retenue sans auteur de validation repart aussi.
    await appeler('rendre_travail', { bail: critique.bail, motif: 'quota' })
    await ecrire(async (tx) => {
      await tx
        .update(workSubmission)
        .set({ status: 'retenue', reviewerFamily: null })
        .where(eq(workSubmission.taskId, taskId))
      await tx.update(deskTask).set({ completedAt: new Date() }).where(eq(deskTask.id, taskId))
    })
    expect(await rappelerSansCritique(db)).toBe(1)
    expect(await statuts()).toEqual(['a_critiquer'])
    await vider()
  })

  test('un critique et un correcteur n’envoient que leurs changements', async () => {
    await vider()
    const un = await appeler('prendre_travail', { modele: 'a' })
    await appeler('deposer_travail', { bail: un.bail, formulaire: form() })

    const critique = await appeler('prendre_travail', { modele: 'gpt-6.3-astra' })
    expect(critique.t).toContain('regles :\n1. {')
    const critiques = [{ segment: 'A1.1', cas: 'demande le 2 mai', fiche: 'vrai', texte: 'délai dépassé' }]
    const exemple = { cas: 'courant', donnees: 'origine 1er mars, demande 2 mai', resultat: 'faux' }
    const faux = await appeler('deposer_travail', {
      bail: critique.bail,
      formulaire: { critiques, modifications: { remplacer: { regles: { 7: {} } } } },
    })
    expect(faux.t).toContain("regles n'a pas d'élément n° 7")
    await appeler('deposer_travail', {
      bail: critique.bail,
      formulaire: { critiques, modifications: { ajouter: { exemples: [exemple] } } },
    })
    const derniere = async () =>
      (
        await db
          .select()
          .from(workSubmission)
          .where(eq(workSubmission.taskId, taskId))
          .orderBy(workSubmission.id)
      ).at(-1)
    const revue = await derniere()
    expect(revue?.status).toBe('a_critiquer')
    expect((revue?.form as { exemples: unknown[] } | undefined)?.exemples).toHaveLength(
      form().exemples.length + 1,
    )
    expect(revue?.content).toContain('demande 2 mai')

    // Correction après la relecture : même format.
    await ecrire((tx) =>
      tx
        .update(workSubmission)
        .set({ status: 'refusee', note: 'Exemple du 2 mai inutile.' })
        .where(eq(workSubmission.id, revue?.id ?? 0)),
    )
    const correcteur = await appeler('prendre_travail', { modele: 'gemini-4-neon' })
    expect(correcteur.t).toContain('FICHE À CORRIGER')
    const partie = await appeler('deposer_travail', { bail: correcteur.bail, formulaire: { lire_partie: 1 } })
    expect(partie.t).toContain('demande 2 mai')
    expect(partie.t).toContain('CODE DE LA PARTIE 1 SUR 1')
    const absente = await appeler('deposer_travail', {
      bail: correcteur.bail,
      formulaire: { lire_partie: 9 },
    })
    expect(absente.t).toContain('de 1 à 1')
    await appeler('deposer_travail', {
      bail: correcteur.bail,
      formulaire: { modifications: { retirer: { exemples: [form().exemples.length + 1] } } },
    })
    const corrigee = await derniere()
    expect(corrigee?.content).not.toContain('demande 2 mai')
    expect((corrigee?.form as { regles: unknown[] } | undefined)?.regles).toHaveLength(form().regles.length)
    await vider()
  })

  test('une fiche refusée peut être corrigée par un modèle non répertorié', async () => {
    await vider()
    const { bail } = await appeler('prendre_travail', { modele: 'a' })
    await appeler('deposer_travail', { bail, formulaire: form() })
    await ecrire((tx) =>
      tx
        .update(workSubmission)
        .set({ status: 'refusee', note: 'Cas faux : demande le 1er mai.' })
        .where(eq(workSubmission.taskId, taskId)),
    )
    expect((await appeler('prendre_travail', { modele: 'muse', role: 'analyser' })).t).toContain('Cas faux')
    await vider()
  })

  test('un critique relit toute la fiche ; trop de refus rendent la tâche ; une session pleine passe le relais', async () => {
    await ecrire(async (tx) => {
      await tx.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await tx.delete(deskTask).where(eq(deskTask.id, taskId))
    })
    const premier = await appeler('prendre_travail', { modele: 'a' })
    await appeler('deposer_travail', { bail: premier.bail, formulaire: form() })
    // Un dépôt rejoué après une réponse perdue est reconnu.
    expect((await appeler('deposer_travail', { bail: premier.bail, formulaire: form() })).t).toContain(
      'DÉJÀ ACCEPTÉ',
    )
    // Le classement explicite ne reprend pas une critique ; un modèle inconnu d'une autre famille la peut.
    expect((await appeler('prendre_travail', { modele: 'muse', role: 'classer' })).bail).toBe('')
    const renonce = await appeler('prendre_travail', { modele: 'muse', role: 'analyser' })
    expect(renonce.t).toContain('FICHE À CRITIQUER')
    await appeler('rendre_travail', { bail: renonce.bail, motif: 'texte trop long' })
    const critique = await appeler('prendre_travail', { modele: 'gemini-4-neon' })
    // Affichage coupé avant la fin : la fiche n'est pas retenue, et le critique en reçoit la suite.
    const coupee = await appeler('deposer_travail', { bail: critique.bail, formulaire: { critiques: [] } })
    expect(coupee.t).toContain('CODE DE LA PARTIE 1 SUR 1')
    expect(coupee.t).toContain('exemples :')
    // Fiche longue : chaque partie manquante est renvoyée, une à la fois, sans épuiser les essais.
    const allonger = (questions: string[]) =>
      ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({
            form: sql`jsonb_set(${workSubmission.form}, '{confirmations}', ${JSON.stringify(questions)}::jsonb)`,
          })
          .where(and(eq(workSubmission.taskId, taskId), eq(workSubmission.status, 'a_critiquer'))),
      )
    await allonger(Array.from({ length: 30 }, (_, i) => `${i} ${'x'.repeat(900)}`))
    const codes: (string | undefined)[] = []
    for (let tour = 0; tour < 3; tour++) {
      const r = await appeler('deposer_travail', {
        bail: critique.bail,
        formulaire: { critiques: [], codes_lus: codes },
      })
      expect(r.t).toContain(`CODE DE LA PARTIE ${tour + 1} SUR`)
      codes.push(...approuver(r.t).codes_lus)
    }
    expect(new Set(codes).size).toBe(3)
    // Une partie se redemande seule, et son ancien code ne vaut plus si son texte a changé.
    const seconde = await appeler('deposer_travail', { bail: critique.bail, formulaire: { lire_partie: 2 } })
    expect(approuver(seconde.t).codes_lus.slice(0, 2)).toEqual(codes.slice(1))
    expect(approuver(seconde.t).codes_lus).not.toContain(codes[0])
    expect(seconde.t).toContain('C’est la fin de la fiche')
    await allonger(Array.from({ length: 30 }, (_, i) => `${i} ${(i < 12 ? 'x' : 'y').repeat(900)}`))
    const modifiee = await appeler('deposer_travail', {
      bail: critique.bail,
      formulaire: { critiques: [], codes_lus: codes },
    })
    expect(modifiee.t).toContain('yyy')
    await allonger([])
    // Une fiche lue avant la correction des comparaisons doit être renvoyée en entier.
    const marquer = (lecture: number | null) =>
      ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({
            form:
              lecture === null
                ? sql`${workSubmission.form} - 'lecture'`
                : sql`${workSubmission.form} || ${JSON.stringify({ lecture })}::jsonb`,
          })
          .where(and(eq(workSubmission.taskId, taskId), eq(workSubmission.status, 'a_critiquer'))),
      )
    await marquer(null)
    const ancien = await appeler('deposer_travail', {
      bail: critique.bail,
      formulaire: approuver(critique.t),
    })
    expect(ancien.t).toContain('effaçait')
    // Des changements isolés ne valent pas une relecture de toutes les comparaisons.
    const isolee = await appeler('deposer_travail', {
      bail: critique.bail,
      formulaire: {
        critiques: [{ segment: 'A1.1', cas: 'demande le 2 mai', fiche: 'vrai', texte: 'délai dépassé' }],
        modifications: { retirer: { exemples: [4] } },
      },
    })
    expect(isolee.t).toContain('effaçait')
    await marquer(2)
    const contradictoire = await appeler('deposer_travail', {
      bail: critique.bail,
      formulaire: { ...approuver(critique.t), modifications: { retirer: { exemples: [4] } } },
    })
    expect(contradictoire.t).toContain('sans aucun défaut')
    await appeler('deposer_travail', { bail: critique.bail, formulaire: approuver(critique.t) })
    const depots = await db
      .select()
      .from(workSubmission)
      .where(eq(workSubmission.taskId, taskId))
      .orderBy(workSubmission.id)
    expect(depots.map((d) => d.status)).toEqual(['ecartee', 'retenue'])

    await ecrire(async (tx) => {
      await tx.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await tx.delete(deskTask).where(eq(deskTask.id, taskId))
    })
    const { bail } = await appeler('prendre_travail', { modele: 'faible', pseudo: 'flotte' })
    let dernier = ''
    for (let i = 0; i < REFUS_MAX; i++)
      dernier = (await appeler('deposer_travail', { bail, formulaire: {} })).t
    expect(dernier).toContain('Tâche rendue.')
    const [tache] = await db.select().from(deskTask).where(eq(deskTask.id, taskId))
    expect(tache).toMatchObject({ completedAt: null, leaseDigest: null, releaseReason: 'other' })
    // Un autre pseudo la reprend aussitôt.
    expect((await appeler('prendre_travail', { modele: 'fort', pseudo: 'autre' })).bail).not.toBe('')

    const plein = lireIdentite({ modele: 'claude-sonnet-5-5' })
    const modele = {
      taskId,
      role: 'analyst' as const,
      node: id,
      textSha256: 'x',
      session: plein.session,
      handle: 'a',
      family: 'openai' as const,
      model: 'x',
      status: 'ecartee' as const,
      form: {},
      path: 'x',
      content: 'x',
      startedAt: new Date(),
    }
    await ecrire((tx) =>
      tx.insert(workSubmission).values(Array.from({ length: DEPOTS_PAR_SESSION - 1 }, () => modele)),
    )
    // Une tâche rendue compte comme un dépôt : une suite d'articles trop durs ne fait pas durer la session.
    const abandon = { source: 'guichet' as const, taskId, role: 'analyst' as const, session: plein.session }
    await ecrire((tx) =>
      tx.insert(workError).values({ ...abandon, model: 'x', code: 'BORNE_INEXACTE', message: 'x' }),
    )
    const ouverte = await prendreTravail(db, plein)
    expect(ouverte.etat).not.toBe('relais')
    await ecrire((tx) =>
      tx.insert(workError).values({ ...abandon, model: 'x', code: 'ABANDON', message: 'x' }),
    )
    expect((await prendreTravail(db, plein)).etat).toBe('relais')
  })

  test('l’examen suit la fiche en ligne : réécriture, attente, reprise sans l’ancien code, article sans calcul', async () => {
    await vider()
    const v1 = `translate-${id}-v1`
    const v2 = `translate-${id}-v2`
    const v3 = `translate-${id}-v3`
    const revisionId = `${taskId}-v2`
    const [article] = await db.select().from(legalArticle).where(eq(legalArticle.id, id))
    const lire = async (tache: string) =>
      (await db.select().from(deskTask).where(eq(deskTask.id, tache)))[0] ?? null
    const fiches = (interface_: string | null, motif: string | null = null, calcule = false) => ({
      spec: () => (interface_ ? { interface: interface_ } : undefined),
      obstacle: () => motif,
      calcule: () => calcule,
    })
    try {
      await ecrire(async (tx) => {
        await tx.insert(deskTask).values({
          id: v1,
          role: 'translate',
          payload: {
            node: id,
            legal_units: [
              {
                legiarti: id,
                date_debut: '2020-01-01',
                date_fin: null,
                text,
                text_sha256: article?.textSha256 ?? '',
                source_url: '',
              },
            ],
            interface: 'Essai@v1',
            context_pack: { objective: '', code_title: '', article_number: 'L1-1' },
            blind_to: [],
            allowed_paths: ['ct/article_l1-1.catala_fr'],
          },
        })
        await tx.insert(workSubmission).values({
          taskId: v1,
          role: 'translate',
          node: id,
          textSha256: article?.textSha256 ?? '',
          session: 'ancienne',
          handle: 'a',
          family: 'openai',
          model: 'x',
          status: 'lecture',
          form: {},
          path: 'x',
          content: 'ancien code',
          startedAt: new Date(),
        })
      })
      // Fiche sans interface lisible : la traduction attend et la fiche se réécrit, une seule fois.
      await examinerTraductions(db, fiches('Essai@v1', 'Nom déjà pris'))
      await examinerTraductions(db, fiches('Essai@v1', 'Nom déjà pris'))
      expect((await lire(v1))?.priority).toBe(-1)
      expect((await lire(revisionId))?.payload.revision).toEqual({ version: 2, motif: 'Nom déjà pris' })
      const comptees = await db
        .select()
        .from(deskTask)
        .where(and(eq(deskTask.id, v1), neededDeskTask))
      expect(comptees).toEqual([])

      // Article traduit par une autre voie entre deux examens : ses propres noms ne sont pas une collision.
      await ecrire(async (tx) => {
        await tx.delete(deskTask).where(eq(deskTask.id, revisionId))
        await tx.update(deskTask).set({ priority: 0 }).where(eq(deskTask.id, v1))
        await tx.insert(articleStatus).values({ articleId: id, level: 'N2' })
      })
      await examinerTraductions(db, fiches('Essai@v1', 'Nom déjà pris'))
      expect((await lire(v1))?.priority).toBe(0)
      expect(await lire(revisionId)).toBeNull()
      await ecrire((tx) => tx.delete(articleStatus).where(eq(articleStatus.articleId, id)))

      // Fiche mise en cause par la relecture : rien ne bouge tant que la v1 est en ligne.
      await ecrire((tx) => tx.update(deskTask).set({ priority: -2 }).where(eq(deskTask.id, v1)))
      await examinerTraductions(db, fiches('Essai@v1'))
      expect((await lire(v1))?.priority).toBe(-2)
      await examinerTraductions(db, fiches('Essai@v2'))
      expect(await lire(v1)).toBeNull()
      expect(await lire(v2)).toMatchObject({ priority: 0, payload: { interface: 'Essai@v2' } })
      // La v2 a été relue et fusionnée par ce guichet : sa traduction passe avant celles des anciennes fiches.
      const relue = (path: string) =>
        ecrire((tx) =>
          tx.insert(workSubmission).values({
            taskId: revisionId,
            role: 'analyst',
            node: id,
            textSha256: article?.textSha256 ?? '',
            session: 'fiche',
            handle: 'a',
            family: 'openai',
            model: 'x',
            status: 'integree',
            form: {},
            path,
            content: 'x',
            startedAt: new Date(),
          }),
        )
      await relue(`corpus/analyses/${id}.md`)
      await examinerTraductions(db, fiches('Essai@v2'))
      expect((await lire(v2))?.priority).toBe(0)
      await relue(`corpus/analyses/${id}.v2.md`)
      await examinerTraductions(db, fiches('Essai@v2'))
      expect((await lire(v2))?.priority).toBe(5)
      // L'ancien code reste attaché à l'ancienne tâche : la nouvelle repart d'une première traduction.
      expect(await db.select().from(workSubmission).where(eq(workSubmission.taskId, v2))).toEqual([])
      expect(await db.select().from(workSubmission).where(eq(workSubmission.taskId, v1))).toHaveLength(1)

      // La nouvelle fiche conclut que rien ne se calcule : pas de v3, la traduction n'a plus d'objet.
      await examinerTraductions(db, fiches(null))
      expect((await lire(v2))?.priority).toBe(-3)
      expect(await lire(`${taskId}-v3`)).toBeNull()

      // Fiche calculable dont l'interface est illisible : elle se réécrit, l'article n'est pas « sans calcul ».
      await examinerTraductions(db, fiches(null, null, true))
      expect((await lire(v2))?.priority).toBe(-1)

      // Une tâche en main n'est jamais modifiée.
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({ priority: 0, leaseDigest: 'tenu', leaseExpiresAt: new Date(Date.now() + 60_000) })
          .where(eq(deskTask.id, v2)),
      )
      await examinerTraductions(db, fiches(null))
      expect((await lire(v2))?.priority).toBe(0)

      // Bail expiré sur une correction : la tâche suit la nouvelle fiche et perd son ancien bail.
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({ priority: 30, leaseExpiresAt: new Date(Date.now() - 60_000) })
          .where(eq(deskTask.id, v2)),
      )
      await examinerTraductions(db, fiches('Essai@v3'))
      expect(await lire(v2)).toBeNull()
      expect(await lire(v3)).toMatchObject({ priority: 0, leaseDigest: null })
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(workSubmission).where(inArray(workSubmission.taskId, [v1, revisionId]))
        await tx.delete(articleStatus).where(eq(articleStatus.articleId, id))
        for (const t of [v1, v2, v3, revisionId]) await tx.delete(deskTask).where(eq(deskTask.id, t))
      })
    }
  })

  test('un article publié avec un défaut est retraduit quand sa nouvelle fiche arrive', async () => {
    const publie = [...compiledCorpusArticles().values()].find((c) => c.interface && c.file.startsWith('ct/'))
    if (!publie) throw new Error('Aucun article publié')
    const node = publie.legiarti
    // Ses propres noms ne sont pas une collision ; ceux d'un autre article le restent.
    expect(declarationPrise(publie.signature)).not.toBeNull()
    expect(declarationPrise(publie.signature, node)).toBeNull()

    const [v1, v2] = [`translate-${node}-v1`, `translate-${node}-v2`]
    const lire = async (tache: string) =>
      (await db.select().from(deskTask).where(eq(deskTask.id, tache)))[0] ?? null
    const dejaFaite = async () =>
      (
        await db
          .select()
          .from(deskTask)
          .where(and(like(deskTask.id, `translate-${node}%`), alreadyTranslatedTask))
      ).length
    try {
      await ecrire(async (tx) => {
        const [modele] = await tx.select().from(legalArticle).where(eq(legalArticle.id, id))
        if (modele) await tx.insert(legalArticle).values({ ...modele, id: node, num: 'L1-3' })
        await tx.insert(articleStatus).values({ articleId: node, level: 'N2' })
        await tx.insert(deskTask).values({
          id: v1,
          role: 'translate',
          priority: -2,
          payload: {
            node,
            legal_units: [],
            interface: 'Essai@v1',
            context_pack: { objective: '', code_title: '', article_number: 'L1-3' },
            blind_to: [],
            allowed_paths: [publie.file],
          },
        })
      })
      expect(await dejaFaite()).toBe(1)
      await examinerTraductions(db, {
        spec: () => ({ interface: 'Essai@v2' }),
        obstacle: () => null,
        calcule: () => true,
      })
      expect(await lire(v1)).toBeNull()
      expect(await lire(v2)).toMatchObject({
        priority: 0,
        payload: { retraduction: {}, interface: 'Essai@v2' },
      })
      expect(await dejaFaite()).toBe(0)
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(deskTask).where(like(deskTask.id, `translate-${node}%`))
        await tx.delete(articleStatus).where(eq(articleStatus.articleId, node))
        await tx.delete(legalArticle).where(eq(legalArticle.id, node))
      })
    }
  })

  test('une fiche v1 intégrée est prioritaire avant même la création de la traduction', async () => {
    const [ancienne, spec] = [...frozenInterfaces().values()]
      .filter((s) => s.analysisFile && s.interface.endsWith('@v1'))
      .sort((a, b) => a.legiarti.localeCompare(b.legiarti))
    if (!ancienne || !spec?.analysisFile) throw new Error('Deux fiches v1 attendues')
    const node = spec.legiarti
    const path = spec.analysisFile
    await ecrire(async (tx) => {
      for (const fiche of [ancienne, spec])
        await tx.insert(legalArticle).values({
          id: fiche.legiarti,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'L9-8',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut: '2020-01-01',
          contentText: 'Disposition fictive.',
          textSha256: fiche.hash,
        })
      const taskId = `analyst-${node}`
      await tx.insert(workSubmission).values({
        taskId,
        role: 'analyst',
        node,
        textSha256: spec.hash,
        session: 'fiche',
        handle: 'a',
        family: 'openai',
        model: 'x',
        status: 'integree',
        form: {},
        path: `${path}.v2`,
        content: 'x',
        startedAt: new Date(),
      })
      expect(await nouvelleTraductionRelue(tx)).toBeUndefined()
      await tx.update(workSubmission).set({ path }).where(eq(workSubmission.taskId, taskId))
      expect((await nouvelleTraductionRelue(tx))?.id).toBe(node)
      await tx.insert(articleStatus).values({ articleId: node, level: 'N2' })
      expect(await nouvelleTraductionRelue(tx)).toBeUndefined()
      await tx.delete(articleStatus).where(eq(articleStatus.articleId, node))
      await tx.delete(workSubmission).where(eq(workSubmission.taskId, taskId))
      await tx.delete(legalArticle).where(inArray(legalArticle.id, [ancienne.legiarti, node]))
    })
  })

  test('une traduction inscrite après l’examen ouvre aussi la réécriture de sa fiche', async () => {
    const spec = [...frozenInterfaces().values()].find((s) => s.analysisFile && !contratDe(s.legiarti))
    if (!spec) return
    const node = spec.legiarti
    const tache = `translate-${node}-v1`
    const version = (ficheFusionnee(node)?.version ?? 1) + 1
    const revisionId = `analyst-${node}-v${version}`
    try {
      // Le premier appel du processus a déjà fait l'examen.
      await appeler('prendre_travail', { modele: 'a', role: 'traduire' })
      await ecrire(async (tx) => {
        await tx.insert(legalArticle).values({
          id: node,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'L9-8',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut: '2020-01-01',
          contentHtml: '<p>Le droit est ouvert.</p>',
          contentText: 'Le droit est ouvert.',
          textSha256: sha256Hex('Le droit est ouvert.'),
        })
        await tx.insert(deskTask).values({
          id: tache,
          role: 'translate',
          payload: {
            node,
            legal_units: [
              {
                legiarti: node,
                date_debut: '2020-01-01',
                date_fin: null,
                text: 'Le droit est ouvert.',
                text_sha256: sha256Hex('Le droit est ouvert.'),
                source_url: '',
              },
            ],
            interface: spec.interface,
            context_pack: { objective: '', code_title: '', article_number: 'L9-8' },
            blind_to: [],
            allowed_paths: ['ct/article_l9-8.catala_fr'],
          },
        })
      })
      // L'agent venu traduire reçoit aussitôt la réécriture que cette traduction attend.
      const suite = await appeler('prendre_travail', { modele: 'a', role: 'traduire' })
      expect(suite.t).toContain('RÉVISION')
      const [apres] = await db.select().from(deskTask).where(eq(deskTask.id, tache))
      expect(apres?.priority).toBe(-1)
      const [revision] = await db.select().from(deskTask).where(eq(deskTask.id, revisionId))
      expect(revision?.payload.revision?.version).toBe(version)
    } finally {
      await ecrire(async (tx) => {
        for (const t of [tache, revisionId]) {
          await tx.delete(event).where(eq(event.subject, t))
          await tx.delete(deskTask).where(eq(deskTask.id, t))
        }
        await tx.delete(legalArticle).where(eq(legalArticle.id, node))
      })
    }
  })

  test('une correction rendue après une nouvelle fiche ne rouvre pas l’ancien code', async () => {
    const spec = [...frozenInterfaces().values()].find((s) => {
      const c = contratDe(s.legiarti)
      return c && s.interface.endsWith('@v2') && !nomDejaPris(c.declaration)
    })
    if (!spec) throw new Error('Aucune fiche v2 libre')
    const node = spec.legiarti
    const [v1, v2] = [`translate-${node}-v1`, `translate-${node}-v2`]
    const loi = 'Le droit est ouvert.'
    try {
      await appeler('prendre_travail', { modele: 'a', role: 'traduire' })
      await ecrire(async (tx) => {
        await tx.insert(legalArticle).values({
          id: node,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'L9-7',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut: '2020-01-01',
          contentHtml: `<p>${loi}</p>`,
          contentText: loi,
          textSha256: sha256Hex(loi),
        })
        await tx.insert(deskTask).values({
          id: v1,
          role: 'translate',
          priority: 30,
          releaseReason: 'other',
          payload: {
            node,
            legal_units: [
              {
                legiarti: node,
                date_debut: '2020-01-01',
                date_fin: null,
                text: loi,
                text_sha256: sha256Hex(loi),
                source_url: '',
              },
            ],
            interface: spec.interface.replace('@v2', '@v1'),
            context_pack: { objective: '', code_title: '', article_number: 'L9-7' },
            blind_to: [],
            allowed_paths: ['ct/article_l9-7.catala_fr'],
          },
        })
        await tx.insert(workSubmission).values({
          taskId: v1,
          role: 'translate',
          node,
          textSha256: sha256Hex(loi),
          session: 'ancienne',
          handle: 'a',
          family: 'openai',
          model: 'x',
          status: 'refusee',
          note: 'Remarque ancienne.',
          form: { regles: [], tests: [] },
          path: 'x',
          content: 'x',
          startedAt: new Date(),
        })
      })
      const prise = await appeler('prendre_travail', { modele: 'gpt-6.3-astra', role: 'traduire' })
      expect(prise.t).toContain('INTERFACE FIGÉE')
      expect(prise.t).not.toContain('Remarque ancienne')
      expect(await db.select().from(deskTask).where(eq(deskTask.id, v1))).toEqual([])
      const [apres] = await db.select().from(deskTask).where(eq(deskTask.id, v2))
      expect(apres?.payload.interface).toBe(spec.interface)
      expect(apres?.leaseDigest).not.toBeNull()

      // Bail encore actif quand la fiche change : la même session repart d'une tâche neuve, sous un autre bail.
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({
            id: v1,
            payload: {
              ...(apres?.payload as NonNullable<typeof apres>['payload']),
              interface: spec.interface.replace('@v2', '@v1'),
            },
          })
          .where(eq(deskTask.id, v2)),
      )
      const encore = await appeler('prendre_travail', {
        session: prise.session,
        modele: 'gpt-6.3-astra',
        role: 'traduire',
      })
      expect(encore.t).toContain('INTERFACE FIGÉE')
      expect(encore.t).not.toContain('Remarque ancienne')
      expect(encore.bail).not.toBe(prise.bail)
      expect(await db.select().from(deskTask).where(eq(deskTask.id, v1))).toEqual([])
    } finally {
      await ecrire(async (tx) => {
        await tx.delete(workSubmission).where(eq(workSubmission.node, node))
        for (const t of [v1, v2]) {
          await tx.delete(event).where(eq(event.subject, t))
          await tx.delete(deskTask).where(eq(deskTask.id, t))
        }
        await tx.delete(legalArticle).where(eq(legalArticle.id, node))
      })
    }
  })

  test('traduction : compilation, tests aveugles, désaccord arbitré, puis fichier retenu', async () => {
    // Interface réelle : la tâche suit une fiche fusionnée, avec sa déclaration.
    const spec = [...frozenInterfaces().values()].find((s) => {
      const c = contratDe(s.legiarti)
      return (
        c &&
        c.declaration.resultats.length === 1 &&
        c.declaration.entrees.filter((e) => e.nom !== 'date_d_application').length === 1 &&
        c.declaration.entrees.some((e) => e.type === 'optionnel de booléen') &&
        c.declaration.entrees.reduce((total, e) => total + e.nom.length + 36, 0) <= 260 &&
        !nomDejaPris(c.declaration) &&
        c.declaration.entrees.every((e) => e.type.startsWith('optionnel') || e.nom === 'date_d_application')
      )
    })
    const contrat = spec && contratDe(spec.legiarti)
    if (!spec || !contrat) throw new Error('Aucune interface simple')
    // Service de compilation simulé : la réponse suivante décide.
    let echec = ''
    const service = Bun.serve({
      port: 0,
      hostname: '127.0.0.1',
      fetch: () =>
        Response.json({ exitCode: echec ? 1 : 0, stdout: echec, stderr: '', durationMs: 1, timedOut: false }),
    })
    const avant = process.env.BUGDELOI_SANDBOX_URL
    process.env.BUGDELOI_SANDBOX_URL = `http://127.0.0.1:${service.port}`
    const tache = `translate-${spec.legiarti}-v1`
    const texteLoi = 'Le droit est ouvert.'
    const resultat = contrat.declaration.resultats[0]?.nom ?? ''
    const entree = contrat.declaration.entrees.find((e) => e.nom !== 'date_d_application')?.nom ?? ''
    const tests = ['Absent', 'Présent contenu vrai', 'Présent contenu faux'].map((valeur, i) => ({
      nom: ['un', 'deux', 'trois'][i] ?? '',
      sens: 'Cas calculé depuis le texte.',
      entrees: { [entree]: valeur },
      resultats: { [resultat]: 'Absent' },
    }))
    const code = {
      regles: [
        {
          segments: ['A1'],
          sens: `${contrat.declaration.entrees
            .filter((e) => e.nom !== 'date_d_application')
            .map((e) => `sans effet : ${e.nom} car droit constant.`)
            .join(' ')}`,
          code: `définition ${resultat} égal à Absent`,
        },
      ],
      tests,
    }
    try {
      await ecrire(async (tx) => {
        await tx.insert(legalArticle).values({
          id: spec.legiarti,
          textId: CODES.CT.id,
          sectionId: section,
          num: 'L9-9',
          etat: 'VIGUEUR',
          type: 'AUTONOME',
          dateDebut: '2020-01-01',
          contentHtml: `<p>${texteLoi}</p>`,
          contentText: texteLoi,
          textSha256: sha256Hex(texteLoi),
        })
        await tx.insert(deskTask).values({
          id: tache,
          role: 'translate',
          payload: {
            node: spec.legiarti,
            legal_units: [
              {
                legiarti: spec.legiarti,
                date_debut: '2020-01-01',
                date_fin: null,
                text: texteLoi,
                text_sha256: sha256Hex(texteLoi),
                source_url: '',
              },
            ],
            interface: spec.interface,
            context_pack: { objective: '', code_title: '', article_number: 'L9-9' },
            blind_to: [],
            allowed_paths: ['ct/article_l9-9.catala_fr'],
          },
        })
      })
      // Un dépôt externe compilé est visible comme proposition mais reste en attente du test indépendant.
      const remise = await consignesExternes(db, spec.legiarti)
      if (!remise) throw new Error('Contrat absent')
      const externe = await deposerExterne(db, {
        legiarti: spec.legiarti,
        auteur: 'marie',
        version: remise.version,
        traduction: code,
      })
      expect(externe).toMatchObject({ etat: 'accepte', suite: 'seconde_lecture' })
      const [initial] = await db.select().from(workSubmission).where(eq(workSubmission.taskId, tache))
      expect(initial).toMatchObject({
        status: 'lecture',
        step: 'traduction',
        handle: 'api:marie',
        reviewerFamily: null,
      })
      const [enAttente] = await db.select().from(deskTask).where(eq(deskTask.id, tache))
      expect(enAttente).toMatchObject({ priority: 10, completedAt: null })
      // Une ancienne version ayant contourné les tests ne doit pas rester admissible.
      await ecrire(async (tx) => {
        await tx
          .update(workSubmission)
          .set({ status: 'retenue', step: 'lecture' })
          .where(eq(workSubmission.taskId, tache))
        await tx.update(deskTask).set({ priority: 0, completedAt: new Date() }).where(eq(deskTask.id, tache))
      })
      expect(await rappelerTraductionsExternes(db)).toBe(1)
      const [rappele] = await db.select().from(workSubmission).where(eq(workSubmission.taskId, tache))
      expect(rappele).toMatchObject({ status: 'lecture', step: 'traduction', handle: 'api:marie' })
      expect((await db.select().from(deskTask).where(eq(deskTask.id, tache)))[0]).toMatchObject({
        priority: 10,
        completedAt: null,
      })

      // Réinitialiser le cas pour rejouer le circuit de traduction MCP puis désaccord.
      await ecrire(async (tx) => {
        await tx.delete(workSubmission).where(eq(workSubmission.taskId, tache))
        await tx.update(deskTask).set({ priority: 0, releaseReason: null }).where(eq(deskTask.id, tache))
      })
      // Rattacher la fiche réelle au texte synthétique uniquement le temps de l'appel.
      const verifier = async (role: string, formulaire: unknown) => {
        const hash = spec.hash
        try {
          spec.hash = sha256Hex(texteLoi)
          return (await appeler('prevalider_travail', { legiarti: spec.legiarti, role, formulaire })).t
        } finally {
          spec.hash = hash
        }
      }
      const avantDepot = await verifier('tester', { tests })
      expect(avantDepot).toContain('valide_statique')
      expect(
        await verifier('traduire', {
          ...code,
          assertions: [{ condition: 'vrai', citation: 'citation inventée' }],
        }),
      ).toContain('ASSERTION_CITATION')
      const role = 'traduire'
      const un = await appeler('prendre_travail', { modele: 'muse', role })
      expect(un.t).toContain('INTERFACE FIGÉE')
      expect(un.t).toContain('le serveur ajoute |2020-01-01|')
      echec = 'article.catala_fr:12.4-59 Assertion failed: Absent ≠ Présent contenu vrai\n 2 / 3 tests passed'
      const refus = await appeler('deposer_travail', { bail: un.bail, formulaire: code })
      expect(refus.t).toContain('Absent ≠ Présent contenu vrai')
      expect(refus.t).toContain('ligne 12 :')
      echec = ''
      await appeler('deposer_travail', { bail: un.bail, formulaire: code })

      expect((await appeler('prendre_travail', { modele: 'llama', role })).t).not.toContain(
        'tu ne le vois pas',
      )
      const deux = await appeler('prendre_travail', { modele: 'claude-duet', role })
      expect(deux.t).toContain('tu ne le vois pas')
      expect(deux.t).toContain('au moins 3 situations')
      expect(deux.t).toContain('le serveur ajoute |2020-01-01|')
      expect(deux.t).not.toContain(`définition ${resultat} égal à Absent`)
      const refusProgramme = await appeler('deposer_travail', { bail: deux.bail, formulaire: code })
      expect(refusProgramme.t).toContain('Cette tâche est un test aveugle')
      const refusDate = await appeler('deposer_travail', {
        bail: deux.bail,
        formulaire: {
          tests: tests.map((t) => ({ ...t, entrees: { ...t.entrees, date_d_application: '|2008-01-01|' } })),
        },
      })
      expect(refusDate.t).toContain('date_d_application doit être une date littérale de la version')
      echec = 'Assertion failed: désaccord'
      await appeler('deposer_travail', {
        bail: deux.bail,
        formulaire: {
          tests: [...tests, { ...tests[0], nom: 'cas aveugle' }],
        },
      })

      const trois = await appeler('prendre_travail', { modele: 'c', role })
      expect(await verifier('tester', { tests })).toBe(avantDepot)
      expect(await verifier('traduire', code)).toContain('valide_statique')
      expect(trois.t).toContain('Assertion failed: désaccord')
      echec = ''
      // L'arbitre ne peut pas faire disparaître un test du second agent.
      const perdu = await appeler('deposer_travail', { bail: trois.bail, formulaire: code })
      expect(perdu.t).toContain('Le test « cas aveugle »')
      const complet = { ...code, tests: [...tests, { ...tests[0], nom: 'cas aveugle' }] }
      await appeler('deposer_travail', { bail: trois.bail, formulaire: complet })
      const depots = await db
        .select()
        .from(workSubmission)
        .where(eq(workSubmission.taskId, tache))
        .orderBy(workSubmission.id)
      expect(depots.map((d) => d.status)).toEqual(['ecartee', 'ecartee', 'retenue'])
      expect(depots[2]?.path).toBe('corpus/ct/article_l9-9.catala_fr')
      expect(un.t).toContain('alerte_fiche')
      expect(deux.t).toContain('alerte_fiche')
      expect(depots[2]?.content).toContain(`#### Article L9-9|${spec.legiarti}`)
      expect(testsPublies(depots[2]?.content ?? '').map((t) => t.nom)).toContain('CasAveugle')

      // Refusée, corrigée, intégrée, puis rouverte : la reprise part de la version publiée et du nouveau défaut.
      const rouvrir = (retraduction: { motif?: string; depuis?: string }, horsGuichet = false) =>
        ecrire(async (tx) => {
          const [a, b, c] = depots
          if (!a || !b || !c) throw new Error('Dépôts absents')
          await tx
            .update(workSubmission)
            .set({ status: 'refusee', note: 'ANCIENNE REMARQUE' })
            .where(eq(workSubmission.id, a.id))
          await tx
            .update(workSubmission)
            .set({ status: horsGuichet ? 'ecartee' : 'integree' })
            .where(eq(workSubmission.id, c.id))
          const [t] = await tx.select().from(deskTask).where(eq(deskTask.id, tache))
          if (!t) throw new Error('Tâche absente')
          await tx
            .update(deskTask)
            .set({ completedAt: null, priority: 30, payload: { ...t.payload, retraduction } })
            .where(eq(deskTask.id, tache))
        })
      await rouvrir({ motif: 'NOUVEAU DÉFAUT' })
      // Un nouveau contrat peut avoir remis à zéro la priorité d'une reprise.
      await ecrire((tx) => tx.update(deskTask).set({ priority: 0 }).where(eq(deskTask.id, tache)))
      const routeReprise = {
        role: 'translate' as const,
        family: 'google' as const,
        handle: 'route-code',
        context: {
          session: crypto.randomUUID(),
          model: 'route-code',
          directives: [],
          refusals: 0,
          tri: false,
        },
      }
      expect(await claimTask(db, { ...routeReprise, stage: 'traduction' })).toBeNull()
      expect((await claimTask(db, { ...routeReprise, stage: 'correction_traduction' }))?.task.id).toBe(tache)
      await ecrire((tx) =>
        tx
          .update(deskTask)
          .set({
            leaseDigest: null,
            leaseExpiresAt: null,
            leaseContext: null,
            leaseHandle: null,
            priority: 30,
          })
          .where(eq(deskTask.id, tache)),
      )
      const quatre = await appeler('prendre_travail', { modele: 'd', role })
      expect(quatre.t).toContain('NOUVEAU DÉFAUT')
      expect(quatre.t).not.toContain('ANCIENNE REMARQUE')
      expect(quatre.t).toContain('cas aveugle')
      const sansTest = await appeler('deposer_travail', { bail: quatre.bail, formulaire: code })
      expect(sansTest.t).toContain('Le test « cas aveugle »')
      await appeler('rendre_travail', { bail: quatre.bail, motif: 'quota' })

      // La version intégrée a été remplacée par une autre PR : son formulaire ne sert plus de base.
      const ailleurs =
        'corpus/cmf/partie-reglementaire/livre3/titre1/chapitre3/section3/sous-section1/article_r313-15.catala_fr'
      const chemin = (path: string) =>
        ecrire((tx) =>
          tx
            .update(workSubmission)
            .set({ path })
            .where(eq(workSubmission.id, depots[2]?.id ?? 0)),
        )
      const viser = (path: string) =>
        ecrire((tx) =>
          tx
            .update(deskTask)
            .set({
              payload: sql`jsonb_set(${deskTask.payload}, '{allowed_paths}', ${JSON.stringify([path])}::jsonb)`,
            })
            .where(eq(deskTask.id, tache)),
        )
      const base = async () =>
        (await db.select().from(deskTask).where(eq(deskTask.id, tache)))[0]?.payload.retraduction?.base
      await chemin(ailleurs)
      await viser(ailleurs.replace('corpus/', ''))
      expect(await base()).toBeUndefined()
      const remplacee = await appeler('prendre_travail', { modele: 'd2', role })
      expect(remplacee.t).toContain('NOUVEAU DÉFAUT')
      expect(remplacee.t).not.toContain('Pars du formulaire ci-dessous')
      await appeler('rendre_travail', { bail: remplacee.bail, motif: 'quota' })
      // Elle ne pourra remplacer que le fichier que l'agent a reçu.
      expect(await base()).toBe(empreinteFichier(traductionPubliee(ailleurs)))
      await viser('ct/article_l9-9.catala_fr')
      await chemin(depots[2]?.path ?? '')

      // Même histoire, mais la correction a été publiée hors du guichet : l'ancien refus reste clos.
      await rouvrir({ motif: 'DÉFAUT DU FICHIER', depuis: new Date(Date.now() + 1000).toISOString() }, true)
      const cinq = await appeler('prendre_travail', { modele: 'e', role, raisonnement: 'high' })
      expect(cinq.t).toContain('DÉFAUT DU FICHIER')
      expect(cinq.t).not.toContain('ANCIENNE REMARQUE')
      expect(cinq.t).toContain('TÂCHE : écrire en Catala')
      expect(await deposerTravail(db, cinq.bail, code)).toMatchObject({
        etat: 'accepte',
        suite: 'seconde_lecture',
      })
      // C'est une reprise en termes statistiques, même si le circuit exige une première traduction
      // à nouveau et ses tests aveugles (pas de formulaire publié utilisable).
      const [reprisePubliee] = await db
        .select()
        .from(workSubmission)
        .where(and(eq(workSubmission.taskId, tache), eq(workSubmission.session, cinq.session)))
      expect(reprisePubliee).toMatchObject({
        step: 'traduction',
        status: 'lecture',
        telemetry: { rework: true, reasoning: 'high' },
      })
      const mesureReprise = await computeWorkStats(db)
      expect(
        mesureReprise.performance.find(
          (r) =>
            r.model === 'claude-sonnet-5-5-e' &&
            r.reasoning === 'high' &&
            r.group === 'correction_traduction',
        ),
      ).toMatchObject({ deposits: 1, judged: 0 })
      if (!reprisePubliee) throw new Error('Reprise absente')
      await ecrire((tx) => tx.delete(workSubmission).where(eq(workSubmission.id, reprisePubliee.id)))

      // Une première lecture attendait ses tests quand l'article a été publié ailleurs : on ne la teste plus, on repart.
      await rouvrir({ motif: 'DÉFAUT DU FICHIER', depuis: new Date(Date.now() + 1000).toISOString() }, true)
      await ecrire((tx) =>
        tx.update(workSubmission).set({ status: 'lecture' }).where(eq(workSubmission.taskId, tache)),
      )
      const six = await appeler('prendre_travail', { modele: 'f', role })
      expect(six.t).toContain('TÂCHE : écrire en Catala')
      expect(six.t).not.toContain('tu ne le vois pas')
      expect(six.t).not.toContain('ARBITRAGE')
      // Une lecture faite depuis la réouverture suit le parcours normal.
      await ecrire((tx) =>
        tx
          .update(workSubmission)
          .set({ createdAt: new Date(Date.now() + 5000) })
          .where(eq(workSubmission.id, depots[0]?.id ?? 0)),
      )
      await appeler('rendre_travail', { bail: six.bail, motif: 'quota' })
      const sept = await appeler('prendre_travail', { modele: 'g', role })
      expect(sept.t).toContain('tu ne le vois pas')

      // L'analyse se lit par numéro entier ; toute autre valeur est refusée, sans panne.
      for (const lire_partie of [0, true, [1], '1e3', { valueOf: null, toString: null }])
        expect(partieVoulue({ lire_partie })).toBe(0)
      expect([1, ' 2 '].map((lire_partie) => partieVoulue({ lire_partie }))).toEqual([1, 2])
      expect(partieVoulue({})).toBeUndefined()
      const lue = await appeler('deposer_travail', { bail: sept.bail, formulaire: { lire_partie: 1 } })
      expect(lue.t).not.toContain('À CORRIGER')

      // L'agent des tests met la fiche en cause : elle est réécrite, la traduction attend, son ancien programme aussi.
      const vague = await appeler('deposer_travail', {
        bail: sept.bail,
        formulaire: { alerte_fiche: 'plafond omis' },
      })
      expect(vague.t).toContain('Cite le passage')
      const constat = 'Le résultat vrai n’est pas représenté dans le contrat.'
      const formulaireAlerte = {
        alerte_fiche: {
          genre: 'conclusion_contraire',
          segment: 'A1',
          citation: texteLoi,
          cas: 'Cas du droit ouvert',
          fiche: constat,
          texte: 'Droit ouvert : vrai.',
          amendement: [
            {
              cible: 'branche',
              action: 'ajouter',
              nom: 'droit_ouvert',
              sens: 'Distinguer le droit ouvert du résultat inconnu.',
              segment: 'A1',
              citation: texteLoi,
              exemple: 'Cas du droit ouvert : vrai.',
            },
          ],
        },
      }
      const sourceInventee = await appeler('deposer_travail', {
        bail: sept.bail,
        formulaire: {
          alerte_fiche: { ...formulaireAlerte.alerte_fiche, citation: 'Un délai de sept jours.' },
        },
      })
      expect(sourceInventee.t).toContain('citation n’est pas un passage exact')
      const codeMelange = await appeler('deposer_travail', {
        bail: sept.bail,
        formulaire: { ...formulaireAlerte, regles: code.regles },
      })
      expect(codeMelange.t).toContain('ni programme, ni test')
      expect(
        await db
          .select()
          .from(deskTask)
          .where(like(deskTask.id, `analyst-${spec.legiarti}-v%`)),
      ).toEqual([])
      const alerte = await appeler('deposer_travail', {
        bail: sept.bail,
        formulaire: formulaireAlerte,
      })
      expect(alerte.t).toContain('ALERTE REÇUE')
      const [attend] = await db.select().from(deskTask).where(eq(deskTask.id, tache))
      expect(attend).toMatchObject({ priority: -2, leaseDigest: null, completedAt: null })
      const revisions = await db
        .select()
        .from(deskTask)
        .where(like(deskTask.id, `analyst-${spec.legiarti}-v%`))
      expect(revisions).toHaveLength(1)
      const ouverte = revisions[0]
      expect(ouverte?.payload.revision?.motif).toContain(constat)
      expect(ouverte?.payload.revision?.publie).not.toContain(constat)
      expect(ouverte?.priority).toBe(15)
      expect(ouverte?.payload.revision?.motif).toContain('propositions d’amendement (non appliquées)')
      expect(ouverte?.payload.revision?.publie).not.toContain('droit_ouvert')
      // Un second constat s'ajoute à la réécriture déjà ouverte, sans être publié non plus.
      if (!attend || !ouverte) throw new Error('Tâche absente')
      // Deux écritures concurrentes : la révision ne doit perdre aucun constat ni les empiler deux fois.
      await Promise.all([
        ecrire((tx) => signalerFiche(tx, attend.payload, 'SECOND CONSTAT')),
        ecrire((tx) => signalerFiche(tx, attend.payload, 'SECOND CONSTAT')),
      ])
      const [completee] = await db.select().from(deskTask).where(eq(deskTask.id, ouverte.id))
      expect(completee?.payload.revision).toEqual({
        version: ouverte.payload.revision?.version ?? 0,
        motif: `${ouverte.payload.revision?.motif}\nSECOND CONSTAT`,
        publie: ouverte.payload.revision?.publie ?? '',
      })
      const lectures = await db
        .select()
        .from(workSubmission)
        .where(and(eq(workSubmission.taskId, tache), eq(workSubmission.status, 'lecture')))
      expect(lectures).toEqual([])
    } finally {
      process.env.BUGDELOI_SANDBOX_URL = avant
      if (avant === undefined) delete process.env.BUGDELOI_SANDBOX_URL
      await service.stop(true)
      await ecrire(async (tx) => {
        await tx.delete(workSubmission).where(eq(workSubmission.taskId, tache))
        await tx.delete(workError).where(eq(workError.taskId, tache))
        await tx.delete(event).where(eq(event.subject, tache))
        await tx.delete(deskTask).where(like(deskTask.id, `analyst-${spec.legiarti}-v%`))
        await tx.delete(deskTask).where(eq(deskTask.id, tache))
        await tx.delete(legalArticle).where(eq(legalArticle.id, spec.legiarti))
      })
    }
  })
})
