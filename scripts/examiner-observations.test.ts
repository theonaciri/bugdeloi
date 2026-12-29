import { expect, test } from 'bun:test'
import { chmodSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import net from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { sha256Hex } from '../packages/core/src/legi.ts'
import {
  RESERVES,
  REVIEW_OUTCOMES,
  REVIEW_REASONS,
  waitingSentence,
} from '../packages/core/src/observations.ts'
import { findingHashes, wholeSentence } from '../packages/core/src/passage.ts'
import { createSql } from '../packages/db/src/index.ts'
import { TEST_DATABASE_URL, testDatabaseReachable } from '../packages/db/src/testing.ts'
import {
  aReexaminer,
  consigne,
  type Dossier,
  examiner,
  lireAvis,
  passage,
  preparer,
} from './examiner-observations.ts'
import {
  clientAdmis,
  confiner,
  type Examinateur,
  lancer,
  lireAgy,
  lireClaude,
  Panne,
} from './lib/examinateurs.ts'
import { adressePublique, ENTREE, ouvrirRelais } from './lib/relais.ts'

const ARTICLE = 'LEGIARTI999999997201'
const TEXTE = `L'employeur verse la prime au salarié. Le délai est de trois mois.`
const PASSAGE = 'Le délai est de trois mois.'
const textes = new Map([[ARTICLE, TEXTE]])
/** Deux objections sans rapport, comme dans le contre-cas de la relecture. */
const objections = [
  { hypothese: 'La prime ne serait plus due.', resultat: 'Piste écartée.' },
  { hypothese: 'Le délai aurait changé.', resultat: 'Piste écartée.' },
]
const base: Dossier = {
  donnees: '',
  textes,
  coupes: new Map(),
  objections,
  exclus: [],
  constat: { id: 'F-2099-7201', claimSha256: '', proofSha256: '' },
  empreintes: { textes: [] },
}
const rendu = (change: object = {}) =>
  JSON.stringify({
    avis: 'rien_trouve',
    motif: 'texte_confirme',
    objection: null,
    passages: [{ article: ARTICLE, texte: PASSAGE }],
    ...change,
  })
/** Examinateur simulé qui rend toujours le même texte. */
const fixe = (famille: Examinateur['famille'], texte: string): Examinateur => ({
  famille,
  modele: 'simulé',
  version: async () => '1.0.0',
  lire: async () => ({ texte, usage: { entree: 0, sortie: 0, usd: null } }),
})
const comparer = async (a: object, b: object, dossier = base) =>
  (await examiner(dossier, [fixe('anthropic', rendu(a)), fixe('google', rendu(b))])).resultat

test('la réponse est fermée : avis, motif de la liste et passages retrouvés dans les textes envoyés', () => {
  const passages = [{ article: ARTICLE, passage: PASSAGE }]
  expect(lireAvis(rendu(), base)).toEqual({
    avis: 'rien_trouve',
    motif: 'texte_confirme',
    objection: null,
    passages,
  })
  expect(lireAvis(`\`\`\`json\n${rendu()}\n\`\`\``, base)).toMatchObject({ passages })
  expect(lireAvis(rendu({ motif: 'autre_sujet', passages: [] }), base)).toMatchObject({ passages: [] })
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
    rendu({ passages: [] }), // « les textes cités vont dans le sens du constat », sans texte cité
  ])
    expect(lireAvis(mauvais, base)).toBe('format')
  for (const p of [
    { article: ARTICLE, texte: 'Le délai est de six mois.' },
    { article: ARTICLE, texte: 'e délai est de trois mois.' },
    { article: 'LEGIARTI999999997299', texte: PASSAGE },
  ])
    expect(lireAvis(rendu({ passages: [p] }), base)).toBe('passage')
})

test('la consigne nomme chaque avis et chaque motif, sauf ceux que le dossier contredit', () => {
  for (const avis of REVIEW_OUTCOMES)
    for (const motif of Object.keys(REVIEW_REASONS[avis])) expect(consigne()).toContain(`${motif} (`)
  expect(consigne(['deja_essaye'])).not.toContain('deja_essaye (')
  const deja = rendu({ motif: 'deja_essaye', objection: 2 })
  expect(lireAvis(deja, { ...base, exclus: ['deja_essaye'] })).toBe('format')
})

test('« déjà essayée » désigne une objection fournie, la même pour les deux', async () => {
  const deja = { motif: 'deja_essaye', passages: [] }
  // Contre-cas de la relecture : le motif seul, alors que l'ancienne objection porte sur autre chose.
  expect(await comparer(deja, deja)).toBe('format')
  for (const objection of [null, 0, 3, 1.5, '1'])
    expect(lireAvis(rendu({ ...deja, objection }), base)).toBe('format')
  expect(await comparer({ ...deja, objection: 1 }, { ...deja, objection: 2 })).toBe('desaccord')
  expect(await comparer({ ...deja, objection: 2 }, { ...deja, objection: 2 })).toEqual({
    avis: 'rien_trouve',
    motif: 'deja_essaye',
    objection: { hypothese: 'Le délai aurait changé.', resultat: 'Piste écartée.' },
    passages: [],
  })
  expect(lireAvis(rendu({ objection: 1 }), base)).toBe('format')
})

test('l’accord porte sur l’avis, le motif et le passage, jamais sur une réunion', async () => {
  const B = 'LEGIARTI999999997202'
  const deux = { ...base, textes: new Map([...textes, [B, 'La prime est versée au salarié.']]) }
  const nouveau = (motif: string, article: string, texte: string) => ({
    avis: 'element_nouveau',
    motif,
    passages: [{ article, texte }],
  })
  const delai = 'Le délai est de trois mois'
  const prime = 'La prime est versée au salarié'
  // Contre-cas de la relecture : motifs et articles différents, puis chaque écart seul.
  for (const [a, b] of [
    [nouveau('exception', ARTICLE, delai), nouveau('calcul', B, prime)],
    [nouveau('exception', ARTICLE, delai), nouveau('calcul', ARTICLE, delai)],
    [nouveau('calcul', ARTICLE, delai), nouveau('calcul', B, prime)],
    [{}, nouveau('calcul', B, prime)],
  ] as const)
    expect(await comparer(a, b, deux)).toBe('desaccord')
  // La phrase entière qui porte le passage commun est publiée, pas le reste de chacun.
  const large = [
    { article: ARTICLE, texte: PASSAGE },
    { article: B, texte: prime },
  ]
  expect(
    await comparer(
      { ...nouveau('calcul', ARTICLE, PASSAGE), passages: large },
      nouveau('calcul', ARTICLE, 'délai est de trois mois'),
      deux,
    ),
  ).toMatchObject({ motif: 'calcul', passages: [{ article: ARTICLE, passage: PASSAGE }] })
  const ailleurs = { passages: [{ article: ARTICLE, texte: 'verse la prime au salarié' }] }
  expect(await comparer({}, ailleurs)).toBe('desaccord')
  const sujet = { motif: 'autre_sujet' }
  expect(await comparer(sujet, { ...sujet, ...ailleurs })).toMatchObject({
    motif: 'autre_sujet',
    passages: [],
  })
})

test('un passage commun se publie avec sa phrase entière', async () => {
  // Mutant de la relecture : la partie commune perd la négation.
  const phrase = 'Le salarié ne peut pas demander le remboursement.'
  const dossier = { ...base, textes: new Map([[ARTICLE, `Un délai existe. ${phrase} Autre phrase.`]]) }
  const cite = (texte: string) => ({ passages: [{ article: ARTICLE, texte }] })
  expect(await comparer(cite(phrase), cite('demander le remboursement.'), dossier)).toMatchObject({
    passages: [{ passage: phrase }],
  })

  const loi = `Au titre de l'art. L. 123, M. Le Gall paie 5 euros. Il ne paie rien d'autre. Fin du texte ; suite.`
  expect(wholeSentence(loi, 'paie 5 euros')).toBe(`Au titre de l'art. L. 123, M. Le Gall paie 5 euros.`)
  expect(wholeSentence(loi, "rien d'autre")).toBe("Il ne paie rien d'autre.")
  expect(wholeSentence(loi, 'suite')).toBe('Fin du texte ; suite.')
  expect(wholeSentence(loi, "5 euros. Il ne paie rien d'autre")).toContain('Au titre')
  // Non délimitable : plusieurs phrases possibles, bord d'une fenêtre, phrase trop longue.
  expect(wholeSentence('Il paie dix euros. Il ne doit pas dix euros.', 'dix euros')).toBeNull()
  expect(wholeSentence(loi, 'paie 5 euros', { start: true, end: false })).toBeNull()
  expect(wholeSentence(loi, 'suite', { start: false, end: true })).toBeNull()
  expect(wholeSentence(`${'mot '.repeat(500)}fin`, 'mot fin')).toBeNull()
  const bord = { ...dossier, coupes: new Map([[ARTICLE, { start: true, end: false }]]) }
  const debut = cite('Un délai existe.')
  expect(await comparer(debut, debut, bord)).toBe('desaccord')
})

test('une observation sans réponse finit par le dire', () => {
  const o = {
    aiConsent: true,
    slot: 'programme' as const,
    attempts: 0,
    closed: null,
    date: '2099-01-01T00:00:00Z',
    erased: false,
  }
  const jour = (n: number) => Date.parse(o.date) + n * 86_400_000
  expect(waitingSentence(o, jour(1))).toBe('Pas encore de réponse.')
  expect(waitingSentence(o, jour(31))).toBe('Sans réponse : délai dépassé.')
  expect(waitingSentence({ ...o, erased: true }, jour(1))).toBe('Sans réponse : délai dépassé.')
  expect(waitingSentence({ ...o, attempts: 3 }, jour(4))).toContain('Aucun autre n’est prévu')
  expect(waitingSentence({ ...o, closed: 'texte_change' }, jour(1))).toContain('depuis votre envoi')
  expect(waitingSentence({ ...o, closed: 'constat_change' }, jour(1))).toContain('Le constat a changé')
  expect(waitingSentence({ ...o, aiConsent: false, slot: null }, jour(400))).toContain('n’a pas été demandé')
  // Une personne qui a coché ne lit jamais « pas demandé ».
  for (const slot of ['file_pleine', 'examen_ferme'] as const) {
    expect(waitingSentence({ ...o, slot }, jour(1))).toContain('Aucun examen prévu')
    expect(waitingSentence({ ...o, slot }, jour(1))).not.toContain('demandé')
  }
})

test('claude : seuls les événements décrits sont admis', () => {
  const init = {
    type: 'system',
    subtype: 'init',
    tools: [],
    mcp_servers: [],
    claude_code_version: '2.1.358',
  }
  const fin = {
    type: 'result',
    is_error: false,
    result: 'ok',
    usage: { input_tokens: 2 },
    total_cost_usd: 0.1,
    permission_denials: [],
  }
  const dit = (type: string) => ({ type: 'assistant', message: { content: [{ type }] } })
  const lu = { texte: 'ok', usage: { entree: 2, sortie: 0, usd: 0.1 } }
  expect(lireClaude([init, dit('thinking'), dit('text'), { type: 'rate_limit_event' }, fin])).toEqual(lu)
  // Vu au passage réel : ce compteur accompagne toute réflexion.
  const compteur = { type: 'system', subtype: 'thinking_tokens' }
  expect(lireClaude([init, compteur, dit('text'), fin])).toEqual(lu)
  for (const lignes of [
    [init, { ...compteur, tool_name: 'Bash' }, fin],
    [fin],
    [init],
    [{ ...init, tools: ['Bash'] }, fin],
    [{ ...init, mcp_servers: [{ name: 'x' }] }, fin],
    [{ ...init, claude_code_version: '9.9.9' }, fin],
    [init, dit('tool_use'), fin],
    // Mutant de la relecture, puis d'autres événements inconnus.
    [init, { type: 'tool_progress', tool_name: 'Bash' }, fin],
    [init, { type: 'user', message: { content: [] } }, fin],
    [init, { type: 'system', subtype: 'autre' }, fin],
    [init, fin, dit('text')],
    [init, init, fin],
    [init, { ...fin, is_error: true }],
    [init, { ...fin, permission_denials: [{ tool_name: 'Bash' }] }],
  ])
    expect(() => lireClaude(lignes)).toThrow(Panne)
})

test('agy : seuls les événements décrits sont admis', () => {
  const debut = { event: 'init', init: { agent: 'examinateur', tools: ['run_command'] } }
  const etape = (step_type: string, plus = {}) => ({
    event: 'step_update',
    step_update: { step_type, ...plus },
  })
  const bout = { event: 'result', result: { status: 'SUCCESS', response: 'ok', usage: {} } }
  expect(lireAgy([debut, etape('user_input'), etape('agent_response'), bout]).texte).toBe('ok')
  for (const lignes of [
    [bout],
    [{ event: 'init', init: {} }, bout],
    [debut, etape('tool'), bout],
    // Mutant de la relecture, puis une trace d'outil sous un type admis.
    [debut, { event: 'tool_call', tool: 'manage_task' }, bout],
    [debut, etape('agent_response', { tool_info: {} }), bout],
    [debut, bout, etape('agent_response')],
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
    () => essai('echo "avertissement PRIVÉ"; echo "{}"'),
    () => essai('echo "[]"'),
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

/** Dossier jetable, effacé après l'essai. */
async function jetable(action: (dossier: string) => Promise<void>) {
  const dossier = mkdtempSync(join(tmpdir(), 'bugdeloi-essai-'))
  try {
    await action(dossier)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

/** Capacités vraiment utilisées : confinement, boucle locale dans un réseau vide, socket Unix du relais. */
async function sonder(): Promise<boolean> {
  let vu = false
  await jetable(async (dossier) => {
    const travail = join(dossier, 'travail')
    const chemin = (nom: string) => join(dossier, nom)
    const acces = { connexion: chemin('c'), cible: 'c', relais: chemin('r.sock'), entree: chemin('e.js') }
    mkdirSync(travail)
    writeFileSync(acces.connexion, '{}')
    writeFileSync(acces.entree, ENTREE)
    writeFileSync(
      join(travail, 'sonde.js'),
      `const s = require('node:net').connect(3128, '127.0.0.1', () => s.write('CONNECT refus.test:443 HTTP/1.1\\r\\n\\r\\n'))
s.on('data', (d) => { console.log(JSON.stringify({ relais: String(d).includes(' 403 ') })); process.exit(0) })`,
    )
    const relais = await ouvrirRelais(acces.relais, [])
    try {
      const commande = [...confiner(process.execPath, travail, acces), '/opt/client', '/travail/sonde.js']
      const [ligne] = await lancer(commande, dossier, '', 10_000)
      vu = ligne?.relais === true
    } finally {
      relais.fermer()
    }
  }).catch(() => {})
  return vu
}
const confinement = await sonder()
if (!confinement) {
  const constat = 'Confinement indisponible sur cette machine : ses essais sont ignorés.'
  // Posée sur le serveur qui examine : un confinement non essayé n'y passe jamais pour une réussite.
  if (process.env.BUGDELOI_CONFINEMENT_EXIGE === '1') throw new Error(constat)
  console.warn(constat)
}

test('le relais ne joint qu’une adresse publique, celle qu’il a contrôlée', async () => {
  for (const adresse of [
    ...['127.0.0.1', '10.1.2.3', '172.31.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0'],
    ...['224.0.0.1', '::1', '::', 'fe80::1', 'fd00::1', 'ff02::1', '::ffff:127.0.0.1', '::ffff:8.8.8.8'],
    ...['64:ff9b::7f00:1', '2002:7f00:1::', '2001:db8::1', '2001::1', 'pas une adresse', ''],
  ])
    expect([adresse, adressePublique(adresse)]).toEqual([adresse, false])
  for (const adresse of ['8.8.8.8', '172.32.0.1', '2607:6bc0::10', '2a00:1450:4007::1'])
    expect([adresse, adressePublique(adresse)]).toEqual([adresse, true])

  const joints: string[] = []
  let resolutions = 0
  let reponse: string[] = []
  await jetable(async (dossier) => {
    const socket = join(dossier, 'r.sock')
    const echo = net.createServer((s) => s.pipe(s))
    // Machine sans socket Unix : la sonde l'a déjà dit, la logique des adresses reste contrôlée ci-dessus.
    const possible = await new Promise<boolean>((fin) => {
      echo.once('error', () => fin(false))
      echo.listen(join(dossier, 'e.sock'), () => fin(true))
    })
    if (!possible) return
    const relais = await ouvrirRelais(socket, ['permis.test'], {
      resoudre: async () => {
        resolutions++
        return reponse
      },
      connecter: (adresse) => {
        joints.push(adresse)
        return net.connect(join(dossier, 'e.sock'))
      },
    })
    const demander = (entete: string) =>
      new Promise<string>((fin) => {
        let recu = ''
        const s = net.connect(socket, () => s.write(entete))
        s.on('data', (d) => {
          recu += d
          if (recu.endsWith('SUITE')) s.end()
        })
        s.on('error', () => {})
        s.on('close', () => fin(recu.split('\r\n\r\n').join('|')))
      })
    const connect = 'CONNECT permis.test:443 HTTP/1.1\r\n'
    try {
      // Hôte permis, mais résolu vers la machine ou un réseau privé, seul ou mêlé à une adresse publique.
      for (const adresses of [
        ...[['127.0.0.1'], ['::1'], ['10.0.0.8'], ['::ffff:127.0.0.1'], ['8.8.8.8', '127.0.0.1'], []],
      ]) {
        reponse = adresses
        expect(await demander(`${connect}\r\n`)).toStartWith('HTTP/1.1 403')
      }
      expect(joints).toEqual([])
      resolutions = 0
      reponse = ['8.8.8.8']
      expect(await demander(`${connect}\r\nSUITE`)).toBe('HTTP/1.1 200 OK|SUITE')
      expect([joints, resolutions]).toEqual([['8.8.8.8'], 1])
      // En-tête trop long, séparateur compris dans le même envoi.
      expect(await demander(`${connect}X: ${'a'.repeat(5000)}\r\n\r\n`)).toBe('')
      expect(joints).toHaveLength(1)
    } finally {
      relais.fermer()
      echo.close()
    }
  })
})

test.skipIf(!confinement)('le confinement cache le compte, le dépôt et l’environnement', async () => {
  const code = `cd /; printf '{"maison":"%s","dossiers":"%s","base":"%s"}\n' "$(ls -A /home/examen)" "$(echo /home/* /var* /root* /run*)" "$DATABASE_URL"`
  const commande = [...confiner('/bin/sh', '/usr/share', null), '/opt/client', '-c', code]
  const [vu] = await lancer(commande, '/tmp', '')
  expect(vu).toEqual({ maison: '', dossiers: '/home/examen /var* /root* /run*', base: '' })
})

test.skipIf(!confinement)('un client confiné n’atteint aucun port de la machine', async () => {
  let touches = 0
  const local = net.createServer((s) => {
    touches++
    s.end()
  })
  await new Promise<void>((pret) => local.listen(0, '127.0.0.1', pret))
  const { port } = local.address() as net.AddressInfo
  try {
    await jetable(async (dossier) => {
      const travail = join(dossier, 'travail')
      const chemin = (nom: string) => join(dossier, nom)
      const acces = { connexion: chemin('c'), cible: 'c', relais: chemin('r.sock'), entree: chemin('e.js') }
      mkdirSync(travail)
      writeFileSync(acces.connexion, '{}')
      writeFileSync(acces.entree, ENTREE)
      writeFileSync(
        join(travail, 'essai.js'),
        `const net = require('node:net')
const direct = () => new Promise((r) => { const s = net.connect(${port}, '127.0.0.1', () => r('ouvert')); s.on('error', (e) => r(e.code)) })
const tunnel = (cible) => new Promise((r) => { const s = net.connect(3128, '127.0.0.1', () => s.write('CONNECT ' + cible + ' HTTP/1.1\\r\\n\\r\\n')); s.on('data', (d) => r(String(d).split(' ')[1])); s.on('close', () => r('ferme')); s.on('error', () => r('erreur')) })
;(async () => { console.log(JSON.stringify({ direct: await direct(), local: await tunnel('127.0.0.1:${port}'), autrePort: await tunnel('permis.test:${port}'), nom: await tunnel('localhost:443'), autre: await tunnel('exemple.test:443'), sousDomaine: await tunnel('x.permis.test:443') })); process.exit(0) })()`,
      )
      const relais = await ouvrirRelais(acces.relais, ['permis.test'])
      try {
        const commande = [...confiner(process.execPath, travail, acces), '/opt/client', '/travail/essai.js']
        const [vu] = await lancer(commande, dossier, '')
        const refus = { local: '403', autrePort: '403', nom: '403', autre: '403', sousDomaine: '403' }
        expect(vu).toEqual({ direct: 'ECONNREFUSED', ...refus })
      } finally {
        relais.fermer()
      }
    })
    expect(touches).toBe(0)
  } finally {
    local.close()
  }
})

test.skipIf(!confinement)('un client n’est admis que par sa version complète et son empreinte', async () => {
  await jetable(async (dossier) => {
    const binaires = join(dossier, 'bin')
    const copies = join(dossier, 'copies')
    mkdirSync(binaires)
    const installer = (version: string) => {
      const texte = `#!/bin/sh\necho '${version}'\n`
      writeFileSync(join(binaires, 'faux'), texte)
      chmodSync(join(binaires, 'faux'), 0o755)
      return sha256Hex(texte)
    }
    const chemin = process.env.PATH
    process.env.PATH = `${binaires}:${chemin}`
    try {
      // Mutant de la relecture : « 1.6.5-dev » n'est pas « 1.6.5 », même avec la bonne empreinte.
      const dev = installer('1.6.5-dev')
      await expect(clientAdmis('faux', { version: '1.6.5', sha256: dev }, copies)).rejects.toThrow(Panne)
      const sha256 = installer('1.6.5')
      const copie = await clientAdmis('faux', { version: '1.6.5', sha256 }, copies)
      // Le client se met à jour : la copie épinglée sert toujours, la nouvelle version n'est pas admise.
      const nouveau = installer('1.6.6')
      expect(await clientAdmis('faux', { version: '1.6.5', sha256 }, copies)).toBe(copie)
      await expect(clientAdmis('faux', { version: '1.6.5', sha256: 'a'.repeat(64) }, copies)).rejects.toThrow(
        Panne,
      )
      expect(readdirSync(copies)).not.toContain(nouveau)
      // La copie change : refusée au prochain envoi.
      chmodSync(copie, 0o700)
      writeFileSync(copie, `#!/bin/sh\necho '1.6.5' # autre\n`)
      await expect(clientAdmis('faux', { version: '1.6.5', sha256 }, copies)).rejects.toThrow(Panne)
    } finally {
      process.env.PATH = chemin
    }
  })
})

const reachable = await testDatabaseReachable()
test('une réserve écrite interdit tout passage hors base d’essai', async () => {
  let requetes = 0
  const faux = (nom: string) =>
    (() => {
      requetes++
      return Promise.resolve([{ nom }])
    }) as never
  const journal: string[] = []
  const jamais = { ...fixe('google', ''), version: () => Promise.reject(new Error('appelé')) }
  for (const nom of ['bugdeloi', 'bugdeloi_webdev', 'bugdeloi_test2', 'x_bugdeloi_test'])
    expect(await passage(faux(nom), [jamais, jamais], (l) => journal.push(l), ['connexion : essai'])).toBe(0)
  expect(requetes).toBe(4)
  expect(journal).toEqual(Array(4).fill('examen refusé hors base d’essai · connexion : essai'))
})

test.skipIf(!reachable)('un passage complet, avec des examinateurs simulés', async () => {
  const LONG = 'LEGIARTI999999997203'
  const DEBUT = 'Le délai était de deux ans.'
  const TEXTE_LONG = `${DEBUT} ${'mot '.repeat(6000)}${PASSAGE}`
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
      values (${ARTICLE}, 'LEGITEXT1', '1', ${TEXTE}, 'x'), (${LONG}, 'LEGITEXT1', '2', ${TEXTE_LONG}, 'x')`
    const certificat = {
      proof: { source: { id: ARTICLE, text_sha256: sha256Hex(TEXTE) } },
      independent_reproduction: { objections: [{ hypothese: 'OBJECTION-CONNUE', resultat: 'Écartée.' }] },
    }
    await sql`insert into finding (id, type, status, claim, legal_units, certificate, detector)
      values ('F-2099-7201', 'AMBIGUITE', 'reproduced', 'Constat fictif', ${[`${ARTICLE}@2020-01-01`]},
        ${sql.json(certificat)}, 'test')`
    const constat = await sql`select * from finding`
    // Une réserve reste écrite : ce passage n'est permis que parce que la base est une base d'essai.
    expect(RESERVES).not.toHaveLength(0)
    const lus = findingHashes('Constat fictif', certificat)
    const deposer = (id: number, explication: string, accord = true) => sql`
      insert into observation
        (id, finding_id, kind, article_id, passage, text_sha256, checked_from, explanation, ai_consent, review_slot,
         claim_sha256, proof_sha256)
      values (${id}, 'F-2099-7201', 'contre-exemple', ${ARTICLE}, ${PASSAGE}, ${sha256Hex(TEXTE)}, 'inconnue',
        ${explication}, ${accord}, ${accord ? 'programme' : null}, ${lus.claimSha256}, ${lus.proofSha256})`
    const journal: string[] = []
    const recus: string[] = []
    /** Chaque examinateur répond selon le mot écrit dans l'explication. */
    const simule = (famille: Examinateur['famille']): Examinateur => ({
      famille,
      modele: `simulé ${famille}`,
      version: async () => '1.2.3',
      lire: async (texteConsigne, donnees) => {
        expect(texteConsigne).toContain('deja_essaye (')
        expect(texteConsigne).not.toContain('hors_date (')
        recus.push(donnees)
        const usage = { entree: 10, sortie: 5, usd: famille === 'anthropic' ? 0.01 : null }
        if (donnees.includes('PANNE')) throw new Error('SECRET-PANNE')
        if (donnees.includes('RECOPIE')) return { texte: 'SECRET-RECOPIE', usage }
        if (donnees.includes('INVENTE'))
          return {
            texte: rendu({ passages: [{ article: ARTICLE, texte: 'La prime est de mille euros.' }] }),
            usage,
          }
        if (donnees.includes('NOUVEAU'))
          return { texte: rendu({ avis: 'element_nouveau', motif: 'calcul' }), usage }
        if (donnees.includes('DESACCORD') && famille === 'google')
          return { texte: rendu({ avis: 'indetermine', motif: 'texte_manquant' }), usage }
        return { texte: rendu(), usage }
      },
    })
    const deux: [Examinateur, Examinateur] = [simule('anthropic'), simule('google')]
    const passer = () => passage(sql, deux, (ligne) => journal.push(ligne))
    const etat = async (id: number) =>
      (
        await sql`select o.state, r.attempts, r.outcome, r.reason, r.runs, r.closed, r.last_failure, r.passages,
            r.families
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

    // Un client dont la version n'est pas admise : rien n'est envoyé, aucun essai compté.
    const nonAdmis = { ...deux[1], version: () => Promise.reject(new Panne()) }
    expect(await passage(sql, [deux[0], nonAdmis], (ligne) => journal.push(ligne))).toBe(0)
    expect(recus).toHaveLength(0)
    expect((await etat(1))?.attempts).toBeNull()

    expect(await passer()).toBe(6)
    expect(recus).toHaveLength(12)
    expect(recus.join()).not.toContain('SECRET-7')
    expect(recus[0]).toContain('OBJECTION-CONNUE')
    expect(recus[0]).toContain(TEXTE)
    expect(await etat(1)).toMatchObject({
      state: 'examinee',
      outcome: 'element_nouveau',
      reason: 'calcul',
      passages: [{ article: ARTICLE, passage: PASSAGE }],
      families: ['anthropic', 'google'],
    })
    expect(await etat(2)).toMatchObject({
      state: 'examinee',
      outcome: 'rien_trouve',
      reason: 'texte_confirme',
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
        reason: null,
        passages: [],
      })
    expect(await etat(7)).toMatchObject({ state: 'recue', attempts: null })
    expect([...(await aReexaminer(sql))]).toEqual([{ id: 1, finding: 'F-2099-7201', reason: 'calcul' }])

    // L'essai garde l'avis de chaque famille, les modèles, la consigne et les empreintes.
    expect((await etat(3))?.runs).toMatchObject([
      {
        consigne: { version: 'examen@3', sha256: expect.stringMatching(/^[0-9a-f]{64}$/) },
        textes: [{ article: ARTICLE, sha256: sha256Hex(TEXTE), debut: 0, fin: TEXTE.length }],
        familles: [
          {
            famille: 'anthropic',
            modele: 'simulé anthropic',
            client: '1.2.3',
            reponse: { avis: 'rien_trouve' },
          },
          { famille: 'google', reponse: { avis: 'indetermine', motif: 'texte_manquant' } },
        ],
        resultat: 'desaccord',
      },
    ])

    // Contre-cas de la relecture : citation présente dans l'article, mais hors de la fenêtre envoyée.
    await deposer(8, 'banal')
    await sql`update observation set article_id = ${LONG}, passage = ${DEBUT}, text_sha256 = ${sha256Hex(TEXTE_LONG)}
      where id = 8`
    const long = await preparer(sql, 8)
    if (!long || typeof long === 'string') throw new Error('dossier attendu')
    expect(long.donnees).toContain(DEBUT)
    expect(long.textes.get(LONG)?.endsWith(' mot')).toBe(true)
    const hors = {
      avis: 'element_nouveau',
      motif: 'calcul',
      passages: [{ article: LONG, texte: PASSAGE }],
    }
    expect(await comparer(hors, hors, long)).toBe('passage')

    // Texte modifié sous le même identifiant, puis preuve du constat modifiée : aucun envoi.
    const avant = recus.length
    await sql`update legal_article set content_text = content_text || ' Ajout.' where id = ${LONG}`
    expect(await passer()).toBe(0)
    expect(await etat(8)).toMatchObject({ closed: 'texte_change', attempts: 0, outcome: null })
    await deposer(9, 'banal')
    await sql`update observation set article_id = null, passage = null, text_sha256 = null where id = 9`
    await sql`update legal_article set content_text = 'Autre texte.' where id = ${ARTICLE}`
    expect(await passer()).toBe(0)
    expect(await etat(9)).toMatchObject({ closed: 'preuve_changee', attempts: 0 })
    await sql`update legal_article set content_text = ${TEXTE} where id = ${ARTICLE}`

    // Constat ou texte corrigé pendant l'examen : l'essai est gardé, aucune réponse n'est publiée.
    for (const [id, modifier, cause] of [
      [60, () => autre`update finding set claim = 'Constat corrigé'`, 'constat_change'],
      [
        61,
        () => autre`update legal_article set content_text = 'Autre texte.' where id = ${ARTICLE}`,
        'texte_change',
      ],
    ] as const) {
      await deposer(id, 'NOUVEAU')
      const pendant: Examinateur = {
        ...deux[0],
        lire: async (c, d) => {
          const lu = await deux[0].lire(c, d)
          await modifier()
          return lu
        },
      }
      expect(await passage(sql, [pendant, deux[1]], (ligne) => journal.push(ligne))).toBe(1)
      const apres = await etat(id)
      expect(apres).toMatchObject({ state: 'recue', outcome: null, closed: cause, passages: [], attempts: 1 })
      expect(apres?.runs).toHaveLength(1)
      await sql`update finding set claim = 'Constat fictif'`
      await sql`update legal_article set content_text = ${TEXTE} where id = ${ARTICLE}`
    }

    // Constat corrigé après le dépôt, puis preuve qui se contredit : aucun envoi.
    await deposer(52, 'banal')
    await sql`update finding set claim = 'Constat corrigé'`
    expect(await passer()).toBe(0)
    expect(await etat(52)).toMatchObject({ closed: 'constat_change', attempts: 0 })
    await sql`update finding set claim = 'Constat fictif'`
    const double = {
      proof: { ...certificat.proof, autre: { id: ARTICLE, text_sha256: '0'.repeat(64) } },
    }
    await deposer(53, 'banal')
    await sql`update finding set certificate = ${sql.json(double)}`
    expect(await passer()).toBe(0)
    expect(await etat(53)).toMatchObject({ closed: 'constat_change' })
    await deposer(54, 'banal')
    await sql`update observation set proof_sha256 = ${findingHashes('', double).proofSha256} where id = 54`
    expect(await passer()).toBe(0)
    expect(await etat(54)).toMatchObject({ closed: 'preuve_incoherente', attempts: 0 })

    // « Rien trouvé » est interdit dès qu'une source du constat n'est pas garantie, et les examinateurs le savent.
    await deposer(55, 'banal')
    const preparerAvec = async (
      certificate: { proof: object },
      unites: string[],
      article: string,
      texte: string,
    ) => {
      const { proofSha256 } = findingHashes('', certificate)
      await sql`update finding set certificate = ${sql.json(certificate as never)}, legal_units = ${unites}`
      await sql`update observation set proof_sha256 = ${proofSha256}, article_id = ${article},
        passage = null, text_sha256 = ${sha256Hex(texte)} where id = 55`
      const dossier = await preparer(sql, 55)
      if (!dossier || typeof dossier === 'string') throw new Error('dossier attendu')
      return dossier
    }
    const unite = [`${ARTICLE}@2020-01-01`]
    const epingle = (id: string, texte: string) => ({
      proof: { source: { id, text_sha256: sha256Hex(texte) } },
    })
    const garanti = await preparerAvec(epingle(ARTICLE, TEXTE), unite, ARTICLE, TEXTE)
    expect(garanti.donnees).toContain('"sources_non_garanties":null')
    expect(lireAvis(rendu(), garanti)).toMatchObject({ avis: 'rien_trouve' })
    const long2 = `${TEXTE_LONG} Ajout.`
    const manquants = Array.from(
      { length: 11 },
      (_, i) => `LEGIARTI9999999973${String(i).padStart(2, '0')}@2020-01-01`,
    )
    for (const [dossier, attendu] of [
      // Mutant de la relecture : preuve vide, l'article du dépôt est celui du constat.
      [await preparerAvec({ proof: {} }, unite, ARTICLE, TEXTE), `"sans_empreinte":["${ARTICLE}"]`],
      [await preparerAvec({ proof: {} }, [], ARTICLE, TEXTE), '"preuve_sans_source":true'],
      // Mutant de la relecture : article garanti, mais coupé avant sa fin.
      [await preparerAvec(epingle(LONG, long2), [], LONG, long2), `"coupees":["${LONG}"]`],
      [
        await preparerAvec(epingle(ARTICLE, TEXTE), manquants, ARTICLE, TEXTE),
        '"non_envoyees":["LEGIARTI999999997300"',
      ],
    ] as const) {
      expect(dossier.donnees).toContain(attendu)
      expect(lireAvis(rendu({ passages: [] }), dossier)).toBe('format')
      expect(lireAvis(rendu(), dossier)).toBe('format')
      expect(consigne(dossier.exclus)).not.toContain('texte_confirme (')
    }
    await sql`update observation set ai_consent = false where id = 55`
    await sql`update finding set certificate = ${sql.json(certificat)}, legal_units = ${[`${ARTICLE}@2020-01-01`]}`

    // Effacée ou trop ancienne avant son premier essai : jamais envoyée.
    await deposer(50, 'banal')
    await deposer(51, 'banal')
    await sql`update observation set explanation = null where id = 50`
    await sql`update observation set created_at = now() - interval '31 days' where id = 51`
    expect(await passer()).toBe(0)
    expect(recus).toHaveLength(avant + 4) // les deux examens pendant lesquels tout change

    // Pas de second essai le même jour, puis trois au plus.
    for (const attendu of [4, 4, 0]) {
      await sql`update observation_review set last_attempt_at = last_attempt_at - interval '1 day'`
      expect(await passer()).toBe(attendu)
    }
    expect((await etat(3))?.attempts).toBe(3)
    expect((await etat(3))?.runs).toHaveLength(3)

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
