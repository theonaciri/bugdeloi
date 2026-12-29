/**
 * Les deux examinateurs d'observations, par les clients installés. Aucun outil : ils lisent un texte et en rendent un.
 * Un client qui annonce ou tente un outil est traité comme une panne, et sa réponse est perdue.
 * Rien de ce qu'un client écrit ne va dans un journal ni dans un message d'erreur.
 */
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { ENTREE, ouvrirRelais } from './relais.ts'

export interface Usage {
  entree: number
  sortie: number
  /** Prix affiché par le client, en dollars. `null` : il ne le donne pas. */
  usd: number | null
}
export interface Examinateur {
  famille: 'anthropic' | 'google'
  modele: string
  /** Contrôle le client et sa connexion, et rend sa version. Lève `Panne` sinon : aucun texte ne lui est confié. */
  version: () => Promise<string>
  lire: (consigne: string, donnees: string) => Promise<{ texte: string; usage: Usage }>
}
export class Panne extends Error {}

const DELAI_MS = 180_000
const SORTIE_MAX = 512 * 1024

/**
 * Clients essayés : ligne de version complète et empreinte du binaire. Refaire les essais de docs/notes/observations.md
 * avant d'en ajouter un.
 */
export interface Epingle {
  version: string
  sha256: string
}
const CLAUDE_VERSION = '2.1.358'
const EPINGLES = {
  claude: {
    version: `${CLAUDE_VERSION} (Claude Code)`,
    sha256: '8e28298e689f84b8fbe66f09ecf9acade601a50383a2bf4631bb33dd1c21c401',
  },
  agy: { version: '1.6.5', sha256: '1358e4e48e59cb27444b34ae3e3dd8748486100ec76d643b187adccd0d0147ab' },
} satisfies Record<string, Epingle>

const COPIES = join(homedir(), '.cache/bugdeloi/clients')
async function empreinte(fichier: string): Promise<string> {
  const calcul = new Bun.CryptoHasher('sha256')
  for await (const morceau of Bun.file(fichier).stream()) calcul.update(morceau)
  return calcul.digest('hex')
}

/**
 * Copie du client épinglé, gardée hors de portée de ses mises à jour. Empreinte et version sont relues à chaque appel ;
 * la version l'est dans le confinement, sans réseau.
 */
export async function clientAdmis(nom: string, attendu: Epingle, dossier = COPIES): Promise<string> {
  const copie = join(dossier, attendu.sha256)
  if (!existsSync(copie)) {
    const installe = Bun.which(nom, { PATH: process.env.PATH ?? '' })
    if (!installe) throw new Panne()
    mkdirSync(dossier, { recursive: true, mode: 0o700 })
    const provisoire = `${copie}.${process.pid}`
    try {
      copyFileSync(installe, provisoire)
      if ((await empreinte(provisoire)) !== attendu.sha256) throw new Panne()
      chmodSync(provisoire, 0o500)
      renameSync(provisoire, copie)
    } finally {
      rmSync(provisoire, { force: true })
    }
  }
  if ((await empreinte(copie)) !== attendu.sha256) throw new Panne()
  const version = await avecDossier(async (travail) => {
    const processus = Bun.spawn([...confiner(copie, travail, null), '/opt/client', '--version'], {
      stdin: 'ignore',
      stdout: 'pipe',
      stderr: 'ignore',
      timeout: 20_000,
    })
    const sortie = await new Response(processus.stdout).text()
    return (await processus.exited) === 0 ? sortie : ''
  })
  if (version.trimEnd() !== attendu.version) throw new Panne()
  return copie
}

/** Dossier de travail neuf, effacé après l'appel. */
async function avecDossier<T>(action: (dossier: string) => Promise<T>): Promise<T> {
  const dossier = mkdtempSync(join(tmpdir(), 'bugdeloi-examen-'))
  try {
    return await action(dossier)
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

type Ligne = Record<string, unknown>
const objet = (value: unknown): Ligne =>
  value && typeof value === 'object' && !Array.isArray(value) ? (value as Ligne) : {}
const nombre = (value: unknown) => (typeof value === 'number' ? value : 0)

/** Lance un client. Le texte passe par l'entrée standard : la liste des processus ne le montre pas. */
export async function lancer(
  commande: string[],
  cwd: string,
  entree: string,
  delai = DELAI_MS,
): Promise<Ligne[]> {
  const processus = Bun.spawn(commande, {
    cwd,
    // Environnement refait : aucune variable du service, dont l'adresse de la base.
    env: { HOME: homedir(), PATH: process.env.PATH ?? '', LANG: 'C.UTF-8' },
    stdin: new Blob([entree]),
    stdout: 'pipe',
    stderr: 'ignore',
    timeout: delai,
    killSignal: 'SIGKILL',
    maxBuffer: SORTIE_MAX,
  })
  const [sortie, code] = await Promise.all([new Response(processus.stdout).text(), processus.exited])
  if (code !== 0) throw new Panne()
  try {
    return sortie
      .split('\n')
      .filter(Boolean)
      .map((ligne) => {
        const evenement: unknown = JSON.parse(ligne)
        if (!evenement || typeof evenement !== 'object' || Array.isArray(evenement)) throw new Panne()
        return evenement as Ligne
      })
  } catch {
    throw new Panne()
  }
}

const vide = (value: unknown) => Array.isArray(value) && value.length === 0
/** Un seul début, en premier ; une seule fin, en dernier. */
const encadre = (lignes: Ligne[], debut: (l: Ligne) => boolean, fin: (l: Ligne) => boolean) =>
  lignes.filter(debut).length === 1 &&
  lignes.filter(fin).length === 1 &&
  debut(lignes[0] ?? {}) &&
  fin(lignes.at(-1) ?? {})

/** Compteur émis pendant la réflexion : des nombres et des identifiants, aucun texte. */
const COMPTEUR = ['type', 'subtype', 'estimated_tokens', 'estimated_tokens_delta', 'session_id', 'uuid']

/** Événements admis, et eux seuls. Tout ce qui n'est pas décrit ici est une panne. */
export function lireClaude(lignes: Ligne[]) {
  const estDebut = (l: Ligne) => l.type === 'system' && l.subtype === 'init'
  if (!encadre(lignes, estDebut, (l) => l.type === 'result')) throw new Panne()
  const [debut = {}] = lignes
  if (!vide(debut.tools) || !vide(debut.mcp_servers) || debut.claude_code_version !== CLAUDE_VERSION)
    throw new Panne()
  for (const ligne of lignes.slice(1, -1)) {
    if (ligne.type === 'rate_limit_event') continue
    if (ligne.type === 'system' && ligne.subtype === 'thinking_tokens') {
      if (Object.keys(ligne).some((cle) => !COMPTEUR.includes(cle))) throw new Panne()
      continue
    }
    const { content } = objet(ligne.message)
    if (ligne.type !== 'assistant' || !Array.isArray(content)) throw new Panne()
    if (content.some((c) => !['text', 'thinking', 'redacted_thinking'].includes(String(objet(c).type))))
      throw new Panne()
  }
  const fin = lignes.findLast((l) => l.type === 'result')
  if (!fin || fin.is_error !== false || !vide(fin.permission_denials) || typeof fin.result !== 'string')
    throw new Panne()
  const u = objet(fin.usage)
  return {
    texte: fin.result,
    usage: {
      entree:
        nombre(u.input_tokens) + nombre(u.cache_read_input_tokens) + nombre(u.cache_creation_input_tokens),
      sortie: nombre(u.output_tokens),
      usd: typeof fin.total_cost_usd === 'number' ? fin.total_cost_usd : null,
    },
  }
}

const ETAPE = [
  'conversation_id',
  'step_index',
  'state',
  'step_type',
  'text_delta',
  'duration_seconds',
  'usage',
]

export function lireAgy(lignes: Ligne[]) {
  if (
    !encadre(
      lignes,
      (l) => l.event === 'init',
      (l) => l.event === 'result',
    )
  )
    throw new Panne()
  // `init.tools` est le catalogue du client, pas ce que l'agent reçoit : on contrôle l'agent et chaque étape.
  if (objet(lignes[0]?.init).agent !== AGENT) throw new Panne()
  for (const ligne of lignes.slice(1, -1)) {
    const etape = objet(ligne.step_update)
    if (
      ligne.event !== 'step_update' ||
      !['user_input', 'agent_response', 'checkpoint'].includes(String(etape.step_type)) ||
      Object.keys(etape).some((cle) => !ETAPE.includes(cle))
    )
      throw new Panne()
  }
  const fin = objet(lignes.findLast((l) => l.event === 'result')?.result)
  if (fin.status !== 'SUCCESS' || typeof fin.response !== 'string') throw new Panne()
  const u = objet(fin.usage)
  return {
    texte: fin.response,
    usage: { entree: nombre(u.input_tokens), sortie: nombre(u.output_tokens), usd: null },
  }
}

const lecture = (chemin: string, cible = chemin) => ['--ro-bind', chemin, cible]
const CONNEXION = 'connexion.json'

/**
 * Enveloppe commune : ni dépôt, ni base, ni dossier personnel, ni réseau. Ce que le client écrit disparaît avec lui.
 * `acces` ajoute sa connexion en lecture seule et le relais, qui n'ouvre que les hôtes de son fournisseur.
 */
export function confiner(
  client: string,
  travail: string,
  acces: { connexion: string; cible: string; relais: string; entree: string } | null,
) {
  return [
    'bwrap',
    ...['--unshare-all', '--die-with-parent', '--new-session', '--clearenv'],
    ...['--setenv', 'HOME', '/home/examen', '--setenv', 'PATH', '/usr/bin:/bin'],
    ...['--setenv', 'LANG', 'C.UTF-8'],
    ...lecture('/usr'),
    ...['--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64'],
    ...['/etc/ssl', '/etc/hosts', '/etc/nsswitch.conf'].flatMap((f) => lecture(f)),
    ...['--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/home/examen'],
    ...lecture(client, '/opt/client'),
    ...lecture(travail, '/travail'),
    ...['--chdir', '/travail'],
    ...(acces
      ? [
          ...lecture(acces.connexion, `/home/examen/${acces.cible}`),
          ...lecture(acces.relais, '/relais.sock'),
          ...lecture(process.execPath, '/opt/bun'),
          ...lecture(acces.entree, '/opt/entree.js'),
          ...['/opt/bun', '/opt/entree.js'],
        ]
      : []),
  ]
}

interface Client {
  nom: keyof typeof EPINGLES
  /** Hôtes sans lesquels le client ne répond pas. Télémétrie et mises à jour sont refusées. */
  hotes: readonly string[]
  /** Où le client cherche sa connexion, dans son dossier personnel. */
  cible: string
  /** Champs transmis, et eux seuls, avec leur fin de validité. Jamais de jeton de renouvellement. */
  acces: () => Promise<{ connexion: unknown; fin: number }>
  /** Commande sans aucune donnée, hors confinement, par laquelle le client renouvelle lui-même son accès. */
  renouveler: string[]
}

const lireJson = async (chemin: string) => objet(await Bun.file(join(homedir(), chemin)).json())

const CLIENTS: Record<keyof typeof EPINGLES, Client> = {
  claude: {
    nom: 'claude',
    hotes: ['api.anthropic.com'],
    cible: '.claude/.credentials.json',
    acces: async () => {
      const { accessToken, expiresAt } = objet((await lireJson('.claude/.credentials.json')).claudeAiOauth)
      return {
        connexion: { claudeAiOauth: { accessToken, expiresAt, scopes: ['user:inference'] } },
        fin: nombre(expiresAt),
      }
    },
    renouveler: [
      ...['claude', '-p', 'Réponds OK.', '--model=claude-haiku-5-5', '--tools=', '--strict-mcp-config'],
      ...['--setting-sources=', '--no-session-persistence'],
    ],
  },
  agy: {
    nom: 'agy',
    hotes: ['daily-cloudcode-pa.googleapis.com', 'www.googleapis.com'],
    cible: '.gemini/antigravity-cli/antigravity-oauth-token',
    acces: async () => {
      const { token, auth_method } = await lireJson('.gemini/antigravity-cli/antigravity-oauth-token')
      const { access_token, token_type, expiry } = objet(token)
      return {
        connexion: { token: { access_token, token_type, expiry }, auth_method },
        fin: Date.parse(String(expiry)) || 0,
      }
    },
    renouveler: ['agy', 'models'],
  },
}

const ESSAIS_ACCES = 10
/** Accès valable assez longtemps pour un appel. Les clients renouvellent le leur à l'approche de sa fin. */
async function connexion(client: Client): Promise<string> {
  for (let essai = 0; essai < ESSAIS_ACCES; essai++) {
    const { connexion, fin } = await client.acces()
    if (fin > Date.now() + DELAI_MS + 30_000) return JSON.stringify(connexion)
    if (essai) await Bun.sleep(30_000)
    const p = Bun.spawn(client.renouveler, {
      cwd: tmpdir(),
      env: { HOME: homedir(), PATH: process.env.PATH ?? '' },
      stdin: 'ignore',
      stdout: 'ignore',
      stderr: 'ignore',
      timeout: 60_000,
    })
    await p.exited
  }
  throw new Panne()
}

async function pret(client: Client): Promise<string> {
  await clientAdmis(client.nom, EPINGLES[client.nom])
  await connexion(client)
  return EPINGLES[client.nom].version
}

/** Lance le client épinglé, confiné, avec son relais. `preparer` remplit le dossier de travail. */
const interroger = (
  client: Client,
  options: string[],
  entree: string,
  preparer: (travail: string) => void = () => {},
) =>
  avecDossier(async (dossier) => {
    const travail = join(dossier, 'travail')
    const acces = {
      connexion: join(dossier, CONNEXION),
      cible: client.cible,
      relais: join(dossier, 'r.sock'),
      entree: join(dossier, 'entree.js'),
    }
    mkdirSync(travail)
    preparer(travail)
    writeFileSync(acces.entree, ENTREE)
    writeFileSync(acces.connexion, await connexion(client), { mode: 0o600 })
    const copie = await clientAdmis(client.nom, EPINGLES[client.nom])
    const relais = await ouvrirRelais(acces.relais, client.hotes)
    try {
      return await lancer([...confiner(copie, travail, acces), '/opt/client', ...options], dossier, entree)
    } finally {
      relais.fermer()
    }
  })

const CLAUDE = 'claude-opus-5-6'
export const claude: Examinateur = {
  famille: 'anthropic',
  modele: `${CLAUDE} low`,
  version: () => pret(CLIENTS.claude),
  lire: async (consigne, donnees) =>
    lireClaude(
      await interroger(
        CLIENTS.claude,
        [
          ...['-p', `--model=${CLAUDE}`, '--effort=low', '--output-format=stream-json', '--verbose'],
          ...['--tools=', '--strict-mcp-config', '--setting-sources=', '--disable-slash-commands'],
          ...['--no-session-persistence', '--system-prompt', consigne],
        ],
        donnees,
      ),
    ),
}

const AGENT = 'examinateur'
const HELIUM = 'gemini-helium-medium'
const REFUS = '{"decision":"deny","reason":"aucun outil"}'

/**
 * `agy` n'a pas d'option « aucun outil ». Son agent dédié ne reçoit que `manage_task`, que le client ajoute toujours ;
 * une règle refuse tout appel avant exécution.
 */
const regler = (consigne: string) => (travail: string) => {
  mkdirSync(join(travail, '.agents/agents'), { recursive: true })
  writeFileSync(
    join(travail, `.agents/agents/${AGENT}.md`),
    `---\nname: ${AGENT}\ndescription: Examine une observation, sans outil.\ntools: []\nexcludeDefaultComponents: true\ninheritMcp: false\nsubagent: false\nmainAgent: true\n---\n# Consigne\n${consigne}\n`,
  )
  writeFileSync(join(travail, 'refuser.sh'), `printf %s '${REFUS}'\n`)
  const hooks = [{ type: 'command', command: '/bin/sh /travail/refuser.sh' }]
  writeFileSync(
    join(travail, '.agents/hooks.json'),
    JSON.stringify({ 'aucun-outil': { PreToolUse: [{ matcher: '*', hooks }] } }),
  )
  const actions = ['read_file', 'write_file', 'command', 'read_url', 'execute_url', 'download_url', 'mcp']
  writeFileSync(
    join(travail, 'reglages.json'),
    JSON.stringify({
      toolPermission: 'strict',
      permissions: { deny: actions.map((action) => `${action}(*)`) },
    }),
  )
}

export const agy: Examinateur = {
  famille: 'google',
  modele: HELIUM,
  version: () => pret(CLIENTS.agy),
  lire: async (consigne, donnees) =>
    lireAgy(
      await interroger(
        CLIENTS.agy,
        [
          ...['--no-server', '--agent', AGENT, '--model', HELIUM, '--disable-slash-commands'],
          ...['--settings', '/travail/reglages.json'],
          ...['--input-format', 'stream-json', '--output-format', 'stream-json', '--print='],
        ],
        `${JSON.stringify({ event: 'user', message: { content: donnees } })}\n`,
        regler(consigne),
      ),
    ),
}
