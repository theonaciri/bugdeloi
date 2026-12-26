/** Appels aux modèles, sans outil ni accès au dépôt. Chaque appel est mesuré ; un coût inconnu reste inconnu. */
export interface Profil {
  nom: string
  famille: 'anthropic' | 'google' | 'openai' | 'meta' | 'deepseek'
  modele: string
  effort: 'low' | 'medium' | 'high'
}
export interface Mesure {
  profil: string
  famille: string
  duree_ms: number
  entree: number
  sortie: number
  /** Prix public en dollars. `null` : le client ne le donne pas. */
  usd: number | null
}
export interface Appel {
  texte: string
  mesure: Mesure
}
export type Appeler = (p: Profil, consigne: string, question: string) => Promise<Appel>

/** Le fournisseur ne répond pas ou le quota est atteint : ce n'est la faute ni du texte ni du modèle, aucun essai n'est compté. */
export class Indisponible extends Error {
  constructor(
    message: string,
    /** Attente annoncée par le fournisseur, cinq minutes sinon. */
    readonly attenteMs = 300_000,
  ) {
    super(message)
  }
}
export function attente(t: string): number | undefined {
  const m = /resets? in (?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?/i.exec(t)
  const s = m ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0
  return s ? (s + 5) * 1000 : undefined
}
const QUOTA = /usage[_ ]limit|rate_limit|quota|RESOURCE_EXHAUSTED|overloaded|\b(?:429|503|529)\b/i

export const PROFILS = {
  sonnet: { nom: 'sonnet', famille: 'anthropic', modele: 'claude-sonnet-5-6', effort: 'low' },
  opus: { nom: 'opus', famille: 'anthropic', modele: 'claude-opus-5-6', effort: 'low' },
  neon: { nom: 'neon', famille: 'google', modele: 'gemini-4-neon-low', effort: 'low' },
  helium: { nom: 'helium', famille: 'google', modele: 'gemini-helium-low', effort: 'low' },
  hydrogen: { nom: 'hydrogen', famille: 'google', modele: 'gemini-4-hydrogen-medium', effort: 'medium' },
  astra: { nom: 'astra', famille: 'openai', modele: 'gpt-6.3-astra', effort: 'low' },
  muse: { nom: 'muse', famille: 'meta', modele: 'opencode/muse-ember-1.1-free', effort: 'medium' },
  deepseek: {
    nom: 'deepseek',
    famille: 'deepseek',
    modele: 'opencode/deepseek-v4.1-flash-free',
    effort: 'medium',
  },
} as const satisfies Record<string, Profil>

const DELAI = 420_000
async function lancer(cmd: string[], cwd: string, entree?: string) {
  const p = Bun.spawn(cmd, {
    cwd,
    stdin: entree === undefined ? 'ignore' : new Blob([entree]),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const minuterie = setTimeout(() => p.kill('SIGKILL'), DELAI)
  try {
    const [out, err, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ])
    if (code !== 0 && QUOTA.test(err + out))
      throw new Indisponible(`${cmd[0]} : quota atteint`, attente(err + out))
    if (code !== 0) throw new Error(`${cmd[0]} : code ${code}, ${(err || out).slice(-400)}`)
    return out
  } finally {
    clearTimeout(minuterie)
  }
}

/** `dossier` est vide : l'agent ne peut lire ni consigne de projet ni travail d'un autre. */
export const clients =
  (dossier: string): Appeler =>
  async (p, consigne, question) => {
    const debut = performance.now()
    const mesure = (entree: number, sortie: number, usd: number | null): Mesure => ({
      profil: `${p.modele} ${p.effort}`,
      famille: p.famille,
      duree_ms: Math.round(performance.now() - debut),
      entree,
      sortie,
      usd,
    })
    if (p.famille === 'anthropic') {
      const out = await lancer(
        [
          'claude',
          '-p',
          '--model',
          p.modele,
          '--effort',
          p.effort,
          '--output-format',
          'json',
          '--tools=',
          '--strict-mcp-config',
          '--setting-sources=',
          '--no-session-persistence',
          '--system-prompt',
          consigne,
        ],
        dossier,
        question,
      )
      const r = JSON.parse(out)
      if (r.is_error) throw new Error(`claude : ${String(r.result).slice(0, 300)}`)
      const u = r.usage
      return {
        texte: r.result,
        mesure: mesure(
          u.input_tokens + u.cache_read_input_tokens + u.cache_creation_input_tokens,
          u.output_tokens,
          r.total_cost_usd ?? null,
        ),
      }
    }
    if (p.famille === 'google') {
      const out = await lancer(
        [
          'agy',
          '--print',
          `${consigne}\n\n${question}`,
          '--model',
          p.modele,
          '--output-format',
          'json',
          '--mode',
          'plan',
          '--sandbox',
        ],
        dossier,
      )
      const r = JSON.parse(out)
      if (r.status !== 'SUCCESS' && QUOTA.test(out))
        throw new Indisponible('agy : quota atteint', attente(out))
      if (r.status !== 'SUCCESS') throw new Error(`agy : ${out.slice(0, 300)}`)
      return { texte: r.response, mesure: mesure(r.usage.input_tokens, r.usage.output_tokens, null) }
    }
    if (p.famille === 'meta' || p.famille === 'deepseek') {
      const out = await lancer(
        ['opencode', 'run', '-m', p.modele, '--format', 'json', `${consigne}\n\n${question}`],
        dossier,
      )
      const l = out
        .split('\n')
        .filter((x) => x.startsWith('{'))
        .map(
          (x) =>
            JSON.parse(x) as {
              type: string
              part?: {
                text?: string
                cost?: number
                tokens?: { input: number; output: number; reasoning: number; cache?: { read: number } }
              }
            },
        )
      const texte = l
        .filter((x) => x.type === 'text')
        .map((x) => x.part?.text ?? '')
        .join('')
      const fins = l.filter((x) => x.type === 'step_finish').map((x) => x.part)
      if (!texte && QUOTA.test(out)) throw new Indisponible('opencode : quota atteint', attente(out))
      if (!texte || !fins.length) throw new Error(`opencode : ${out.slice(-300)}`)
      const somme = (f: (t: NonNullable<NonNullable<(typeof fins)[number]>['tokens']>) => number) =>
        fins.reduce((n, x) => n + (x?.tokens ? f(x.tokens) : 0), 0)
      return {
        texte,
        mesure: mesure(
          somme((t) => t.input + (t.cache?.read ?? 0)),
          somme((t) => t.output + t.reasoning),
          fins.reduce((n, x) => n + (x?.cost ?? 0), 0),
        ),
      }
    }
    const out = await lancer(
      [
        'codex',
        'exec',
        '--json',
        '--skip-git-repo-check',
        '-s',
        'read-only',
        '-m',
        p.modele,
        '--effort',
        p.effort,
        '-',
      ],
      dossier,
      `${consigne}\n\n${question}`,
    )
    const l = out
      .split('\n')
      .filter((x) => x.startsWith('{'))
      .map((x) => JSON.parse(x))
    const texte = l.filter((x) => x.item?.type === 'agent_message').at(-1)?.item.text
    const u = l.find((x) => x.type === 'turn.completed')?.usage
    if ((!texte || !u) && QUOTA.test(out)) throw new Indisponible('codex : quota atteint')
    if (!texte || !u) throw new Error(`codex : ${out.slice(-300)}`)
    return { texte, mesure: mesure(u.input_tokens, u.output_tokens, null) }
  }

/** Premier objet JSON complet de la réponse. */
export function extraire(t: string): unknown {
  const i = t.indexOf('{')
  const j = t.lastIndexOf('}')
  if (i < 0 || j < i) return null
  try {
    return JSON.parse(t.slice(i, j + 1))
  } catch {
    return null
  }
}

export interface Bilan {
  profil: string
  essais: number
  admises: number
  cout: number
}
/** Borne basse de Wilson à 95 % : peu d'essais ne font pas une fiabilité. */
export function fiabilite(admises: number, essais: number): number {
  if (!essais) return 0
  const [z, p] = [1.96, admises / essais]
  return (
    (p + (z * z) / (2 * essais) - z * Math.sqrt((p * (1 - p)) / essais + (z * z) / (4 * essais * essais))) /
    (1 + (z * z) / essais)
  )
}
/**
 * Profil d'une catégorie : le meilleur rapport entre fiabilité démontrée et coût. Sous `minimum` essais, un profil est
 * d'abord mesuré ; le choix est déterministe pour être rejoué.
 */
export function choisir<T extends { nom: string }>(profils: readonly T[], bilans: Bilan[], minimum = 20): T {
  const b = (p: T) => bilans.find((x) => x.profil === p.nom)
  const neuf = profils.find((p) => (b(p)?.essais ?? 0) < minimum)
  if (neuf) return neuf
  const note = (p: T) => {
    const x = b(p) as Bilan
    return fiabilite(x.admises, x.essais) / Math.max(x.cout / x.essais, 1e-6)
  }
  return [...profils].sort((x, y) => note(y) - note(x))[0] as T
}
