/**
 * Les deux examinateurs d'observations, par les clients installés. Aucun outil : ils lisent un texte et en rendent un.
 * Un client qui annonce ou tente un outil est traité comme une panne, et sa réponse est perdue.
 * Rien de ce qu'un client écrit ne va dans un journal ni dans un message d'erreur.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

export interface Usage {
  entree: number
  sortie: number
  /** Prix affiché par le client, en dollars. `null` : il ne le donne pas. */
  usd: number | null
}
export interface Examinateur {
  famille: 'anthropic' | 'google'
  modele: string
  /** Version du client, si elle est admise. Lève `Panne` sinon : aucun texte ne lui est confié. */
  version: () => Promise<string>
  lire: (consigne: string, donnees: string) => Promise<{ texte: string; usage: Usage }>
}
export class Panne extends Error {}

const DELAI_MS = 180_000
const SORTIE_MAX = 512 * 1024

/**
 * Versions dont le format de sortie et le refus des outils ont été essayés. Une autre version arrête l'examen : relancer
 * les essais de docs/notes/observations.md avant de l'ajouter ici.
 */
const VERSIONS = { claude: ['2.1.358'], agy: ['1.6.5'] }

async function versionAdmise(client: keyof typeof VERSIONS): Promise<string> {
  const processus = Bun.spawn([client, '--version'], {
    stdin: 'ignore',
    stdout: 'pipe',
    stderr: 'ignore',
    timeout: 20_000,
  })
  const version = /^\d+\.\d+\.\d+/.exec(await new Response(processus.stdout).text())?.[0] ?? ''
  if ((await processus.exited) !== 0 || !VERSIONS[client].includes(version)) throw new Panne()
  return version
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
  if (
    !vide(debut.tools) ||
    !vide(debut.mcp_servers) ||
    !VERSIONS.claude.includes(String(debut.claude_code_version))
  )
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

/**
 * Enveloppe commune : ni dépôt, ni base, ni dossier personnel, sauf `connexion` en lecture seule. Ce que le client écrit
 * disparaît avec lui. Le réseau est partagé, pour joindre le modèle : il donne aussi accès aux ports locaux de la
 * machine. Ce n'est pas une isolation réseau.
 */
export function confiner(
  client: string,
  dossier: string,
  connexion: { source: string; cible: string } | null,
) {
  return [
    'bwrap',
    ...['--unshare-all', '--share-net', '--die-with-parent', '--new-session', '--clearenv'],
    ...['--setenv', 'HOME', '/home/examen', '--setenv', 'PATH', '/usr/bin:/bin'],
    ...['--setenv', 'LANG', 'C.UTF-8'],
    ...lecture('/usr'),
    ...['--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib', '--symlink', 'usr/lib64', '/lib64'],
    ...['/etc/resolv.conf', '/etc/ssl', '/etc/hosts', '/etc/nsswitch.conf'].flatMap((f) => lecture(f)),
    ...['--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/home/examen'],
    ...(connexion ? lecture(connexion.source, `/home/examen/${connexion.cible}`) : []),
    ...lecture(client, '/opt/client'),
    ...lecture(dossier, '/travail'),
    ...['--chdir', '/travail', '/opt/client'],
  ]
}

function installe(client: string): string {
  const chemin = Bun.which(client)
  if (!chemin) throw new Panne()
  return chemin
}

/** Accès de courte durée seulement : le jeton de renouvellement et les autres connexions du compte ne sont pas transmis. */
async function connexionClaude(): Promise<string> {
  const lire = async () =>
    objet(objet(await Bun.file(join(homedir(), '.claude/.credentials.json')).json()).claudeAiOauth)
  const valable = (c: Ligne) => nombre(c.expiresAt) > Date.now() + DELAI_MS + 30_000
  let compte = await lire()
  if (!valable(compte)) {
    // Un appel vide, hors confinement et sans aucune donnée, laisse le client renouveler son accès lui-même.
    await lancer(
      [
        'claude',
        '-p',
        '--model=claude-haiku-5-5',
        '--output-format=json',
        '--tools=',
        '--strict-mcp-config',
        '--setting-sources=',
        '--no-session-persistence',
      ],
      tmpdir(),
      'Réponds OK.',
      60_000,
    )
    compte = await lire()
    if (!valable(compte)) throw new Panne()
  }
  const { refreshToken: _r, refreshTokenExpiresAt: _e, ...acces } = compte
  return JSON.stringify({ claudeAiOauth: acces })
}

const CLAUDE = 'claude-opus-5-6'
export const claude: Examinateur = {
  famille: 'anthropic',
  modele: `${CLAUDE} low`,
  version: () => versionAdmise('claude'),
  lire: (consigne, donnees) =>
    avecDossier(async (dossier) => {
      const travail = join(dossier, 'travail')
      const source = join(dossier, 'connexion.json')
      mkdirSync(travail)
      writeFileSync(source, await connexionClaude(), { mode: 0o600 })
      return lireClaude(
        await lancer(
          [
            ...confiner(installe('claude'), travail, { source, cible: '.claude/.credentials.json' }),
            ...['-p', `--model=${CLAUDE}`, '--effort=low', '--output-format=stream-json', '--verbose'],
            ...['--tools=', '--strict-mcp-config', '--setting-sources=', '--disable-slash-commands'],
            ...['--no-session-persistence', '--system-prompt', consigne],
          ],
          dossier,
          donnees,
        ),
      )
    }),
}

const AGENT = 'examinateur'
const HELIUM = 'gemini-helium-medium'
const REFUS = '{"decision":"deny","reason":"aucun outil"}'

/**
 * `agy` n'a pas d'option « aucun outil ». Son agent dédié ne reçoit que `manage_task`, que le client ajoute toujours ;
 * une règle refuse tout appel avant exécution.
 */
export const agy: Examinateur = {
  famille: 'google',
  modele: HELIUM,
  version: () => versionAdmise('agy'),
  lire: (consigne, donnees) =>
    avecDossier(async (dossier) => {
      mkdirSync(join(dossier, '.agents/agents'), { recursive: true })
      writeFileSync(
        join(dossier, `.agents/agents/${AGENT}.md`),
        `---\nname: ${AGENT}\ndescription: Examine une observation, sans outil.\ntools: []\nexcludeDefaultComponents: true\ninheritMcp: false\nsubagent: false\nmainAgent: true\n---\n# Consigne\n${consigne}\n`,
      )
      writeFileSync(join(dossier, 'refuser.sh'), `printf %s '${REFUS}'\n`)
      writeFileSync(
        join(dossier, '.agents/hooks.json'),
        JSON.stringify({
          'aucun-outil': {
            PreToolUse: [
              { matcher: '*', hooks: [{ type: 'command', command: '/bin/sh /travail/refuser.sh' }] },
            ],
          },
        }),
      )
      writeFileSync(
        join(dossier, 'reglages.json'),
        JSON.stringify({
          toolPermission: 'strict',
          permissions: {
            deny: [
              'read_file',
              'write_file',
              'command',
              'read_url',
              'execute_url',
              'download_url',
              'mcp',
            ].map((action) => `${action}(*)`),
          },
        }),
      )
      const cible = '.gemini/antigravity-cli/antigravity-oauth-token'
      return lireAgy(
        await lancer(
          [
            ...confiner(installe('agy'), dossier, { source: join(homedir(), cible), cible }),
            ...['--no-server', '--agent', AGENT, '--model', HELIUM, '--disable-slash-commands'],
            ...['--settings', '/travail/reglages.json'],
            ...['--input-format', 'stream-json', '--output-format', 'stream-json', '--print='],
          ],
          dossier,
          `${JSON.stringify({ event: 'user', message: { content: donnees } })}\n`,
        ),
      )
    }),
}
