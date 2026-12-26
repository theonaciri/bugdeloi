/** La chaîne : proposer et éprouver en parallèle, vérifier sans modèle, reprendre au plus deux fois, juger règle par règle. */
import { chmodSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInSandbox } from '@bugdeloi/runner'
import { type Appeler, extraire, type Profil } from './agents.ts'
import { programme } from './catala.ts'
import { EPROUVER, PROPOSER, questionArticle, questionReprise, REPRENDRE } from './consignes.ts'
import {
  citationsDe,
  type Diagnostic,
  faitsDe,
  lireProposition,
  type Proposition,
  type Regle,
  VERSION,
} from './contrat.ts'
import { controler, renvoisDe, segmentsDe } from './controle.ts'
import { confronter, type Essai, lireEssais, type Resultat } from './essais.ts'
import { type Jugement, juger, type Pieces } from './etats.ts'
import { type Analyse, analyser, type Donnees, situations } from './logique.ts'
import { empreinte, type Magasin, type Travail } from './magasin.ts'
import { constantesDuTexte, ouvertures, type Source, segmenter } from './source.ts'

export const REPRISES = 2

/** Catégorie mécanique d'un article : elle sert à comparer les modèles à travail égal, jamais à juger le droit. */
export function categoriser(s: Source): string {
  const l = segmenter(s)
  if (/(?:€|euros?|%|p\. 100|pour cent)/.test(l.map((x) => x.texte).join(' '))) return 'calcul'
  if (l.some((x) => constantesDuTexte(x).length)) return 'delai_ou_seuil'
  if (l.some((x) => ouvertures(x.texte).some((o) => o.exception))) return 'exception'
  if (l.some((x) => ouvertures(x.texte).length)) return 'condition'
  return s.renvois.length ? 'renvoi' : 'norme_simple'
}

/** Règles bien formées : les autres ne peuvent être ni calculées ni compilées. */
const FATALS = ['FAIT', 'CITATION', 'CONSTANTE', 'TYPE']
export const saines = (p: Proposition, d: Diagnostic[]): Proposition => ({
  ...p,
  regles: p.regles.filter((r) => !d.some((x) => x.regle === r.cle && FATALS.includes(x.code))),
})

export function engendrer(source: Source, p: Proposition, a: Analyse) {
  const cas = new Map<string, Donnees[]>()
  for (const r of p.regles) {
    const t = a.temoins.get(r.cle)
    cas.set(
      r.cle,
      situations(
        r,
        p.faits,
        [t?.oui, t?.non].filter((x) => x !== undefined),
      ),
    )
  }
  return {
    texte: programme(source, p.regles, p.faits, cas),
    situations: [...cas.values()].reduce((n, l) => n + l.length, 0),
  }
}

/** Exécute un programme dans Catala. Rend les règles dont tous les essais passent ; une panne n'est pas un verdict. */
export async function executer(texte: string, cles: string[]): Promise<Set<string>> {
  if (!cles.length) return new Set()
  const dossier = mkdtempSync(join(tmpdir(), 'bdl-compilateur-'))
  try {
    chmodSync(dossier, 0o755)
    await Bun.write(join(dossier, 'programme.catala_fr'), texte)
    const r = await runInSandbox({
      workdir: dossier,
      command: ['clerk', 'test', '--color=never', 'programme.catala_fr'],
      timeoutMs: 120_000,
      memoryMb: 2048,
      cpus: 1,
      network: false,
    })
    if (r.timedOut || r.exitCode >= 125) throw new Error(`Catala : panne (code ${r.exitCode})`)
    const sortie = r.stdout + r.stderr
    if (r.exitCode === 0) {
      if (!/ALL TESTS PASSED/.test(sortie)) throw new Error('Catala : aucun essai exécuté')
      return new Set(cles)
    }
    // Sans scope fautif nommé, la compilation a échoué : aucune règle n'est exécutable.
    const fautives = cles.filter((c) => new RegExp(`Essais_${c}(?![a-z0-9_])`).test(sortie))
    return new Set(fautives.length ? cles.filter((c) => !fautives.includes(c)) : [])
  } finally {
    rmSync(dossier, { recursive: true, force: true })
  }
}

/** Tout ce dont une règle dépend. Une empreinte identique n'est ni relue, ni recompilée, ni rééprouvée. */
export function empreinteRegle(r: Regle, p: Proposition, source: Source): string {
  const seg = new Map(segmenter(source).map((s) => [s.id, s.sha256]))
  return empreinte({
    version: VERSION,
    regle: r,
    faits: p.faits.filter((f) => faitsDe(r).includes(f.id)),
    segments: segmentsDe(r, p).map((s) => [s, seg.get(s) ?? null]),
    renvois: renvoisDe(r, p, source),
    debut: source.date_debut,
  })
}

export interface Rapport {
  version: string
  source: string
  proposition: string
  essais: string
  reveles: number[]
  diagnostics: Diagnostic[]
  resultats: Resultat[]
  anomalies: Analyse['anomalies']
  jugements: (Jugement & { empreinte: string })[]
  programme: string
  situations: number
  duree_ms: number
}

export async function verifier(source: Source, p: Proposition, essais: Essai[], reveles: number[]) {
  const segments = segmenter(source)
  const diagnostics = controler(p, source, segments)
  const s = saines(p, diagnostics)
  const analyse = await analyser(s)
  const code = engendrer(source, s, analyse)
  const catala = await executer(
    code.texte,
    s.regles.map((r) => r.cle),
  )
  const resultats = confronter(s, essais, segments)
  const pieces: Pieces = { proposition: p, diagnostics, analyse, resultats, catala, reveles }
  const jugements = p.regles.map((r) =>
    s.regles.includes(r)
      ? juger(r, pieces)
      : {
          cle: r.cle,
          etat: 'refusee' as const,
          motifs: diagnostics.filter((d) => d.regle === r.cle).map((d) => `${d.code} : ${d.message}`),
        },
  )
  return { segments, diagnostics, analyse, code, catala, resultats, jugements }
}

/** Remplace, ajoute ou retire des éléments : tout ce que la reprise ne nomme pas reste identique. */
export function reprendre(p: Proposition, x: unknown) {
  const o = (x ?? {}) as Record<string, unknown>
  const retirer = Array.isArray(o.retirer) ? o.retirer : []
  const fondre = <T>(avant: T[], apres: unknown, id: (e: T) => string): T[] => {
    const l = (Array.isArray(apres) ? apres : []) as T[]
    const neufs = new Map(l.map((e) => [id(e), e]))
    const suite = avant.filter((e) => !retirer.includes(id(e))).map((e) => neufs.get(id(e)) ?? e)
    return [...suite, ...l.filter((e) => !avant.some((a) => id(a) === id(e)))]
  }
  return lireProposition({
    segments: fondre(p.segments, o.segments, (e) => e?.s),
    faits: fondre(p.faits, o.faits, (e) => e?.id),
    regles: fondre(p.regles, o.regles, (e) => e?.cle),
  })
}

export interface Equipe {
  auteur: (categorie: string, reprise: number) => Profil
  essayeur: (categorie: string) => Profil
  appeler: Appeler
}

interface Entree extends Record<string, unknown> {
  source: string
  tour: number
  proposition?: string | null
  essais?: string
  reveles?: number[]
  defauts?: Diagnostic[]
  brut?: string | null
}
interface Depot {
  proposition: Proposition | null
  brut: string | null
  erreur: string | null
  famille: string
}
interface Cahier {
  essais: Essai[]
  famille: string
}

export async function soumettre(m: Magasin, source: Source): Promise<boolean> {
  segmenter(source)
  const sha = await m.deposer('source', source)
  const c = categoriser(source)
  const a = await m.demander('proposer', source.legiarti, c, { source: sha, tour: 0, version: VERSION })
  // Demandé en même temps : l'auteur des essais ne peut pas avoir vu une proposition qui n'existe pas.
  const b = await m.demander('eprouver', source.legiarti, c, { source: sha, version: VERSION })
  return a || b
}

/** La vérification part dès que la proposition et les essais du même texte existent, dans n'importe quel ordre. */
async function reunir(m: Magasin, t: Travail, e: Entree, proposition: string | null) {
  const [cahier] =
    await m.sql`select sortie from travail where article = ${t.article} and genre = 'eprouver' and entree->>'source' = ${e.source} and sortie is not null`
  const [depot] = proposition
    ? [{ sortie: proposition, entree: e }]
    : await m.sql`select sortie, entree from travail where article = ${t.article} and genre in ('proposer', 'reparer') and entree->>'source' = ${e.source} and sortie is not null order by fini desc limit 1`
  if (!cahier || !depot) return
  const d = depot.entree as Entree
  await m.demander('verifier', t.article, t.categorie, {
    source: e.source,
    proposition: depot.sortie,
    essais: cahier.sortie,
    tour: d.tour ?? 0,
    reveles: d.reveles ?? [],
    version: VERSION,
  })
}

async function rediger(m: Magasin, q: Equipe, t: Travail) {
  const e = t.entree as unknown as Entree
  const source = await m.lire<Source>(e.source)
  const segments = segmenter(source)
  const profil = q.auteur(t.categorie, e.tour)
  const avant = e.proposition ? await m.lire<Depot>(e.proposition) : null
  const { texte, mesure } =
    t.genre === 'proposer'
      ? await q.appeler(profil, PROPOSER, questionArticle(source.num, segments))
      : await q.appeler(
          profil,
          REPRENDRE,
          questionReprise(
            source.num,
            segments,
            avant?.proposition ?? null,
            e.defauts ?? [],
            avant?.brut ?? null,
          ),
        )
  const x = extraire(texte)
  const lu = avant?.proposition ? reprendre(avant.proposition, x) : lireProposition(x)
  const depot: Depot = {
    proposition: lu.ok ? lu.valeur : (avant?.proposition ?? null),
    brut: lu.ok ? null : texte,
    erreur: lu.ok ? null : lu.message,
    famille: profil.famille,
  }
  const sha = await m.deposer('proposition', depot)
  await m.noter('appel', t.article, t.genre, { ...mesure, categorie: t.categorie, tour: e.tour })
  if (!(await m.finir(t, sha))) return
  await reunir(m, t, e, sha)
}

async function eprouver(m: Magasin, q: Equipe, t: Travail) {
  const e = t.entree as unknown as Entree
  const source = await m.lire<Source>(e.source)
  const profil = q.essayeur(t.categorie)
  const { texte, mesure } = await q.appeler(profil, EPROUVER, questionArticle(source.num, segmenter(source)))
  await m.noter('appel', t.article, t.genre, { ...mesure, categorie: t.categorie, tour: 0 })
  const x = extraire(texte)
  if (!Array.isArray((x as { essais?: unknown })?.essais)) throw new Error('essais illisibles')
  const lu = lireEssais(x)
  const cahier: Cahier = { essais: lu.ok ? lu.valeur : [], famille: profil.famille }
  if (await m.finir(t, await m.deposer('essais', cahier))) await reunir(m, t, e, null)
}

async function controlerDepot(m: Magasin, t: Travail) {
  const debut = performance.now()
  const e = t.entree as unknown as Entree & { proposition: string; essais: string; reveles: number[] }
  const [source, depot, cahier] = await Promise.all([
    m.lire<Source>(e.source),
    m.lire<Depot>(e.proposition),
    m.lire<Cahier>(e.essais),
  ])
  if (depot.famille === cahier.famille) throw new Error('auteur et essayeur de la même famille')
  const p = depot.proposition ?? { segments: [], faits: [], regles: [] }
  const v = await verifier(source, p, cahier.essais, e.reveles)
  const rapport: Rapport = {
    version: VERSION,
    source: e.source,
    proposition: e.proposition,
    essais: e.essais,
    reveles: e.reveles,
    diagnostics: v.diagnostics,
    resultats: v.resultats,
    anomalies: v.analyse.anomalies,
    jugements: v.jugements.map((j) => ({
      ...j,
      empreinte: empreinteRegle(p.regles.find((r) => r.cle === j.cle) as Regle, p, source),
    })),
    programme: empreinte(v.code.texte),
    situations: v.code.situations,
    duree_ms: Math.round(performance.now() - debut),
  }
  const sha = await m.deposer('rapport', rapport)
  await m.etablir(t.article, sha, rapport.jugements)
  await m.noter('verification', t.article, null, {
    tour: e.tour,
    duree_ms: rapport.duree_ms,
    situations: rapport.situations,
  })
  if (!(await m.finir(t, sha)) || e.tour >= REPRISES) return
  // Seuls les essais qui contredisent sont montrés ; les autres gardent leur valeur.
  const contraires = v.resultats.filter((r) => r.verdict === 'contraire' || r.verdict === 'condition_absente')
  // Pour un effet oublié, on ne montre que ses mots : la situation et la réponse attendue restent cachées.
  const oublies = [...new Set(v.resultats.filter((r) => r.verdict === 'regle_absente').map((r) => r.detail))]
  const defauts: Diagnostic[] = [
    ...(depot.erreur ? [{ code: 'FORME', message: depot.erreur }] : []),
    ...v.diagnostics.filter((d) => d.code !== 'RENVOI' && d.code !== 'AMBIGU'),
    ...v.jugements.flatMap((j) =>
      j.motifs
        .filter((x) => /^(?:MORTE|SANS_FREIN|CATALA|CONFLIT)/.test(x))
        .map((x) => ({ code: 'REGLE', message: x, regle: j.cle })),
    ),
    ...oublies.map((message) => ({ code: 'EFFET_OUBLIE', message })),
    ...contraires.map((r) => {
      const x = cahier.essais[r.essai] as Essai
      const s = x.situation.map((d) => `« ${d.cite.t} » = ${d.valeur}`).join(', ')
      return {
        code: 'ESSAI',
        regle: r.regles[0],
        message: `${r.verdict}. Pour l'effet « ${x.effet.t} » (${x.effet.s}), avec ${s || 'aucune condition'}, une lecture indépendante attend « ${x.attendu} »${x.resultat ? ` et ${x.resultat}` : ''} : ${x.pourquoi}`,
      }
    }),
  ]
  if (defauts.length)
    await m.demander('reparer', t.article, t.categorie, {
      source: e.source,
      proposition: e.proposition,
      tour: e.tour + 1,
      defauts,
      reveles: [...new Set([...e.reveles, ...contraires.map((r) => r.essai)])],
      version: VERSION,
    })
}

/** Vide la file. `agents` et `machines` bornent séparément les appels aux modèles et les vérifications. */
export async function tourner(
  m: Magasin,
  q: Equipe,
  o: { agents: number; machines: number; plafond: number },
) {
  const boucle = async (genres: Travail['genre'][]) => {
    for (;;) {
      const t = await m.prendre(genres, o.plafond)
      if (!t) {
        const [r] = await m.sql`select count(*)::int as n from travail where fini is null`
        if (!r?.n) return
        await Bun.sleep(300)
        continue
      }
      try {
        if (t.genre === 'verifier') await controlerDepot(m, t)
        else if (t.genre === 'eprouver') await eprouver(m, q, t)
        else await rediger(m, q, t)
      } catch (x) {
        await m.echouer(t, x instanceof Error ? x.message : String(x))
      }
    }
  }
  await Promise.all([
    ...Array.from({ length: o.agents }, () => boucle(['proposer', 'eprouver', 'reparer'])),
    ...Array.from({ length: o.machines }, () => boucle(['verifier'])),
  ])
}

/**
 * Nouveau texte d'un article, ou d'un article qu'il vise. Une règle survit si chaque segment qu'elle cite, et chaque renvoi
 * de ces segments, est inchangé. Rend les clés touchées ; les autres gardent leur preuve.
 */
export function touchees(p: Proposition, avant: Source, apres: Source): string[] {
  return p.regles
    .filter(
      (r) =>
        empreinteRegle(r, p, avant) !== empreinteRegle(r, p, apres) || citationsDe(r, p.faits).length === 0,
    )
    .map((r) => r.cle)
}
