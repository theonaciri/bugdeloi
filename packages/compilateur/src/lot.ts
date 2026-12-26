/**
 * Lot publié : les seules règles admises, avec de quoi les rejouer sans base ni modèle. Ce qui n'est pas admis y figure par
 * les mots de la loi et le motif, jamais par une interprétation.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { type Rapport, verifier } from './chaine.ts'
import { type Citation, citationsDe, type Proposition, type Regle, VERSION } from './contrat.ts'
import { CODES, controler } from './controle.ts'
import type { Essai } from './essais.ts'
import { ETATS } from './etats.ts'
import { canonique, empreinte, type Magasin } from './magasin.ts'
import { type Source, segmenter } from './source.ts'

export interface Dossier {
  version: string
  source: Source
  /** Règles admises, leurs faits, et la lecture de chaque segment. */
  proposition: Proposition
  /** Passages lus mais non admis : mots de la loi, état et motifs. */
  attente: { effet: Citation; citations: Citation[]; etat: string; motifs: string[] }[]
  essais: Essai[]
  /** Rangs des essais montrés à l'auteur pendant une reprise. */
  reveles: number[]
  familles: { auteur: string; essais: string }
  programme: string
}
/** Familles déclarables, écrites d'une seule façon : « OpenAI » et « openai » ne font pas deux familles. */
const FAMILLES = [
  'anthropic',
  'openai',
  'google',
  'mistral',
  'meta',
  'deepseek',
  'qwen',
  'local-autre',
  'humain',
]
interface Manifeste {
  version: string
  articles: Record<string, { dossier: string; programme: string; admises: string[] }>
}

/** Une règle en attente couvre ses mots sans rien affirmer : une incertitude déclarée, que `juger` n'admet jamais. */
const bouchon = (a: Dossier['attente'][number], i: number): Regle => ({
  cle: `attente_${i}`,
  genre: 'statut',
  effet: a.effet,
  destinataire: null,
  si: null,
  sauf: [],
  calcul: null,
  incertitudes: a.citations.map((cite) => ({ cite, lectures: ['non admise', a.etat] })),
})

/** États et motifs qu'une règle en attente peut déclarer. Ils sont annoncés, pas rejoués : leurs essais ne sont pas publiés. */
const EN_ATTENTE = ETATS.filter((e) => e !== 'admise')
const MOTIF = new RegExp(
  `^(?:${[...CODES, 'MORTE', 'SANS_FREIN', 'INDECISE', 'CATALA'].join('|')}|CONFLIT avec [a-z0-9_,]+|essai \\d+|Catala non exécuté|aucun essai indépendant (?:ne|n') ?.{5,}|un essai fait dépendre sa réponse de mots que la règle ignore|un essai fait dépendre sa réponse d'une lecture que la règle n'a pas|à relire)$`,
  'u',
)
const attenteLisible = (l: Dossier['attente']) =>
  l.every(
    (a) =>
      EN_ATTENTE.some((e) => e === a.etat) &&
      a.motifs.every((x) => typeof x === 'string' && MOTIF.test(x)) &&
      Object.keys(a).every((k) => ['effet', 'citations', 'etat', 'motifs'].includes(k)),
  )

async function rejouer(d: Omit<Dossier, 'programme'>) {
  const complete: Proposition = {
    ...d.proposition,
    regles: [...d.proposition.regles, ...d.attente.map(bouchon)],
  }
  // Les passages en attente servent à la couverture du texte ; ni le solveur ni Catala ne les voient.
  const diagnostics = controler(complete, d.source, segmenter(d.source))
  const v = await verifier(d.source, d.proposition, d.essais, d.reveles, diagnostics)
  return {
    programme: v.code.texte,
    admises: v.jugements.filter((j) => j.etat === 'admise').map((j) => j.cle),
  }
}

export async function preparer(m: Magasin, article: string, rapport: Rapport): Promise<Dossier | null> {
  const [source, depot, cahier] = await Promise.all([
    m.lire<Source>(rapport.source),
    m.lire<{ proposition: Proposition | null; famille: string }>(rapport.proposition),
    m.lire<{ essais: Essai[]; famille: string }>(rapport.essais),
  ])
  const p = depot.proposition
  if (!p) return null
  const etats = new Map(
    (await m.sql`select cle, etat, motifs from regle where article = ${article}`).map((r) => [
      r.cle as string,
      r as unknown as { etat: string; motifs: string[] },
    ]),
  )
  let cles = p.regles.filter((r) => etats.get(r.cle)?.etat === 'admise').map((r) => r.cle)
  // Une règle doit rester admise avec les seules pièces publiées ; sinon elle attend, et le lot est repris sans elle.
  for (;;) {
    const admises = p.regles.filter((r) => cles.includes(r.cle))
    const lies = rapport.resultats.filter(
      (r) => r.regles.length > 0 && r.regles.every((c) => cles.includes(c)),
    )
    // Un essai peut confirmer une règle et en contredire une autre : il n'est publié qu'une fois.
    const rangs = [...new Set(lies.map((r) => r.essai))]
    const d = {
      version: VERSION,
      source,
      proposition: {
        segments: p.segments,
        faits: p.faits.filter((f) => canonique(admises).includes(`"${f.id}"`)),
        regles: admises,
      },
      attente: p.regles
        .filter((r) => !cles.includes(r.cle))
        .map((r) => ({
          effet: r.effet,
          citations: citationsDe(r, p.faits),
          etat: etats.get(r.cle)?.etat === 'admise' ? 'a_eprouver' : (etats.get(r.cle)?.etat ?? 'refusee'),
          motifs: etats.get(r.cle)?.motifs.map((x) => x.split(' : ')[0] ?? x) ?? [],
        })),
      essais: rangs.map((n) => cahier.essais[n] as Essai),
      reveles: rangs.flatMap((n, i) => (rapport.reveles.includes(n) ? [i] : [])),
      familles: { auteur: depot.famille, essais: cahier.famille },
    }
    const r = await rejouer(d)
    if (r.admises.length === cles.length) return { ...d, programme: r.programme }
    cles = r.admises
  }
}

const lireManifeste = (dossier: string): Manifeste =>
  JSON.parse(readFileSync(join(dossier, 'manifeste.json'), 'utf8'))

/** Écrit le lot. Même base, mêmes octets : ni date ni identifiant de machine. */
export async function exporter(m: Magasin, dossier: string): Promise<Manifeste> {
  const manifeste: Manifeste = { version: VERSION, articles: {} }
  for (const {
    article,
    rapport,
  } of await m.sql`select distinct article, rapport from regle order by article`) {
    const d = await preparer(m, article, await m.lire<Rapport>(rapport))
    if (!d) continue
    const { programme, ...reste } = d
    const ou = join(dossier, article)
    mkdirSync(ou, { recursive: true })
    writeFileSync(join(ou, 'dossier.json'), `${JSON.stringify(JSON.parse(canonique(reste)), null, 1)}\n`)
    writeFileSync(join(ou, 'programme.catala_fr'), programme)
    manifeste.articles[article] = {
      dossier: empreinte(reste),
      programme: empreinte(programme),
      admises: d.proposition.regles.map((r) => r.cle),
    }
  }
  writeFileSync(join(dossier, 'manifeste.json'), `${JSON.stringify(manifeste, null, 1)}\n`)
  return manifeste
}

export interface Controle {
  rejoues: string[]
  inchanges: string[]
  ecarts: string[]
}
/**
 * Rejoue un lot sans base ni modèle. Avec `base`, le manifeste d'un lot déjà contrôlé par la même version, seuls les dossiers
 * modifiés sont recalculés ; les empreintes de tous les fichiers sont, elles, toujours relues.
 */
export async function verifierLot(dossier: string, base?: string): Promise<Controle> {
  if (base && resolve(base) === resolve(dossier)) throw new Error('Un lot ne se compare pas à lui-même.')
  const c: Controle = { rejoues: [], inchanges: [], ecarts: [] }
  const m = lireManifeste(dossier)
  const avant = base && existsSync(join(base, 'manifeste.json')) ? lireManifeste(base) : null
  if (m.version !== VERSION) c.ecarts.push(`lot de version ${m.version}, compilateur ${VERSION}`)
  const presents = readdirSync(dossier).filter((x) => x !== 'manifeste.json')
  for (const x of presents) if (!m.articles[x]) c.ecarts.push(`${x} : absent du manifeste`)
  const file = Object.entries(m.articles)
  const travailler = async () => {
    for (let x = file.shift(); x; x = file.shift()) {
      const [article, e] = x
      const ou = join(dossier, article)
      if (!existsSync(join(ou, 'dossier.json')) || !existsSync(join(ou, 'programme.catala_fr'))) {
        c.ecarts.push(`${article} : fichier absent`)
        continue
      }
      const d = JSON.parse(readFileSync(join(ou, 'dossier.json'), 'utf8')) as Omit<Dossier, 'programme'>
      const programme = readFileSync(join(ou, 'programme.catala_fr'), 'utf8')
      if (empreinte(d) !== e.dossier || empreinte(programme) !== e.programme) {
        c.ecarts.push(`${article} : empreinte différente du manifeste`)
        continue
      }
      if (avant?.version === VERSION && canonique(avant.articles[article]) === canonique(e)) {
        c.inchanges.push(article)
        continue
      }
      if (
        d.source.legiarti !== article ||
        !FAMILLES.includes(d.familles.auteur) ||
        !FAMILLES.includes(d.familles.essais) ||
        d.familles.auteur === d.familles.essais
      )
        c.ecarts.push(`${article} : dossier incohérent`)
      if (!attenteLisible(d.attente))
        c.ecarts.push(`${article} : règle en attente dont l'état ou le motif n'existe pas`)
      if (d.version !== m.version) c.ecarts.push(`${article} : dossier de version ${d.version}`)
      const r = await rejouer(d)
      if (r.programme !== programme) c.ecarts.push(`${article} : programme différent de celui qu'on régénère`)
      if (canonique(r.admises) !== canonique(e.admises) || r.admises.length !== d.proposition.regles.length)
        c.ecarts.push(`${article} : règles admises différentes au rejeu`)
      c.rejoues.push(article)
    }
  }
  await Promise.all([travailler(), travailler(), travailler()])
  return c
}
