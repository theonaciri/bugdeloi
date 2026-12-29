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
  lire: (consigne: string, donnees: string) => Promise<{ texte: string; usage: Usage }>
}
export class Panne extends Error {}

const DELAI_MS = 180_000
const SORTIE_MAX = 512 * 1024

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
      .filter((ligne) => ligne.startsWith('{'))
      .map((ligne) => objet(JSON.parse(ligne)))
  } catch {
    throw new Panne()
  }
}

export function lireClaude(lignes: Ligne[]) {
  const debut = lignes.find((l) => l.type === 'system' && l.subtype === 'init')
  const vide = (value: unknown) => Array.isArray(value) && value.length === 0
  if (!debut || !vide(debut.tools) || !vide(debut.mcp_servers)) throw new Panne()
  for (const ligne of lignes) {
    const contenu = objet(ligne.message).content
    if (ligne.type === 'user') throw new Panne()
    if (Array.isArray(contenu) && contenu.some((c) => !['text', 'thinking'].includes(String(objet(c).type))))
      throw new Panne()
  }
  const fin = lignes.findLast((l) => l.type === 'result')
  if (!fin || fin.is_error !== false || typeof fin.result !== 'string') throw new Panne()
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

export function lireAgy(lignes: Ligne[]) {
  const debut = objet(lignes.find((l) => l.event === 'init')?.init)
  // `init.tools` est le catalogue du client, pas ce que l'agent reçoit : on contrôle l'agent et chaque étape.
  if (debut.agent !== AGENT) throw new Panne()
  for (const ligne of lignes)
    if (
      ligne.event === 'step_update' &&
      !['user_input', 'agent_response', 'checkpoint'].includes(String(objet(ligne.step_update).step_type))
    )
      throw new Panne()
  const fin = objet(lignes.findLast((l) => l.event === 'result')?.result)
  if (fin.status !== 'SUCCESS' || typeof fin.response !== 'string') throw new Panne()
  const u = objet(fin.usage)
  return {
    texte: fin.response,
    usage: { entree: nombre(u.input_tokens), sortie: nombre(u.output_tokens), usd: null },
  }
}

export const claude: Examinateur = {
  famille: 'anthropic',
  lire: (consigne, donnees) =>
    avecDossier(async (dossier) =>
      lireClaude(
        await lancer(
          [
            'claude',
            '-p',
            '--model=claude-opus-5-6',
            '--effort=low',
            '--output-format=stream-json',
            '--verbose',
            '--tools=',
            '--strict-mcp-config',
            '--setting-sources=',
            '--disable-slash-commands',
            '--no-session-persistence',
            '--system-prompt',
            consigne,
          ],
          dossier,
          donnees,
        ),
      ),
    ),
}

const AGENT = 'examinateur'
const REFUS = '{"decision":"deny","reason":"aucun outil"}'

/**
 * `agy` n'a pas d'option « aucun outil ». Son agent dédié ne reçoit que `manage_task`, que le client ajoute toujours ;
 * une règle refuse tout appel avant exécution. Le client tourne dans un espace isolé, sans dépôt, sans base et sans
 * dossier personnel : l'historique qu'il écrit disparaît avec lui. Le réseau lui reste, pour joindre son modèle.
 */
export const agy: Examinateur = {
  famille: 'google',
  lire: (consigne, donnees) =>
    avecDossier(async (dossier) => {
      const client = Bun.which('agy')
      if (!client) throw new Panne()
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
      const jeton = '.gemini/antigravity-cli/antigravity-oauth-token'
      const lecture = (chemin: string, cible = chemin) => ['--ro-bind', chemin, cible]
      return lireAgy(
        await lancer(
          [
            'bwrap',
            ...['--unshare-all', '--share-net', '--die-with-parent', '--new-session', '--clearenv'],
            ...['--setenv', 'HOME', '/home/examen', '--setenv', 'PATH', '/usr/bin:/bin'],
            ...['--setenv', 'LANG', 'C.UTF-8'],
            ...lecture('/usr'),
            ...['--symlink', 'usr/bin', '/bin', '--symlink', 'usr/lib', '/lib'],
            ...['--symlink', 'usr/lib64', '/lib64'],
            ...['/etc/resolv.conf', '/etc/ssl', '/etc/hosts', '/etc/nsswitch.conf'].flatMap((f) =>
              lecture(f),
            ),
            ...['--proc', '/proc', '--dev', '/dev', '--tmpfs', '/tmp', '--tmpfs', '/home/examen'],
            ...lecture(join(homedir(), jeton), `/home/examen/${jeton}`),
            ...lecture(client, '/opt/agy'),
            ...lecture(dossier, '/travail'),
            ...['--chdir', '/travail', '/opt/agy', '--no-server', '--agent', AGENT],
            ...['--model', 'gemini-helium-medium', '--disable-slash-commands'],
            ...['--settings', '/travail/reglages.json'],
            ...['--input-format', 'stream-json', '--output-format', 'stream-json', '--print='],
          ],
          dossier,
          `${JSON.stringify({ event: 'user', message: { content: donnees } })}\n`,
        ),
      )
    }),
}
