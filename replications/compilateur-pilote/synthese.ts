#!/usr/bin/env bun
/** Chiffres d'un passage, tous tirés du journal et des rapports. `synthese.ts <nom> [échantillon]` écrit `resultats-<nom>.json`. */
import {
  type Analyse,
  confronter,
  controler,
  type Essai,
  type Formule,
  juger,
  ouvrir,
  type Proposition,
  type Rapport,
  type Regle,
  rejeter,
  type Source,
  saines,
  segmenter,
  segmentsDe,
} from '@bugdeloi/compilateur'

const sources = (await Bun.file(new URL(`${process.argv[3] ?? 'sources'}.json`, import.meta.url)).json()) as {
  strate: string
  source: Source
}[]

const m = await ouvrir(process.env.PILOTE_DATABASE_URL ?? '')
const [appels] =
  await m.sql`select count(*)::int as n, sum((donnees->>'entree')::int)::int as entree, sum((donnees->>'sortie')::int)::int as sortie,
  sum((donnees->>'usd')::float) as usd, count(donnees->>'usd')::int as usd_connus, (sum((donnees->>'duree_ms')::int)/60000.0)::float as minutes_modele from journal where type = 'appel'`
const parEtape =
  await m.sql`select sujet as etape, donnees->>'profil' as profil, count(*)::int as n, sum((donnees->>'entree')::int)::int as entree, sum((donnees->>'sortie')::int)::int as sortie, sum((donnees->>'usd')::float) as usd, round(avg((donnees->>'duree_ms')::int))::int as ms from journal where type = 'appel' group by 1, 2 order by 1`
const [verif] =
  await m.sql`select count(*)::int as n, (sum((donnees->>'duree_ms')::int)/60000.0)::float as minutes, sum((donnees->>'situations')::int)::int as situations from journal where type = 'verification'`
const [passage] =
  await m.sql`select sum((donnees->>'duree_ms')::int)::float/60000 as minutes, count(*)::int as passages from journal where type = 'passage'`
const [pannes] =
  await m.sql`select count(*) filter (where type = 'echec')::int as echecs, count(*) filter (where type = 'report')::int as reports from journal`
const etats = Object.fromEntries(
  (await m.sql`select etat, count(*)::int as n from regle group by 1`).map((r) => [r.etat, r.n]),
)
const reprises =
  await m.sql`select (entree->>'tour')::int as tour, count(*)::int as n from travail where genre = 'reparer' group by 1 order by 1`

/** Altérations d'une règle admise : une borne, une condition ou une exception fausse. Les pièces d'origine doivent la rejeter. */
function* alterer(r: Regle): Generator<[string, Regle]> {
  const suite = (f: Formule): [string, Formule][] => {
    if ('cmp' in f) {
      const autre = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': '<=' } as const
      return [['borne', { ...f, cmp: autre[f.cmp] }]]
    }
    if ('vrai' in f) return [['négation', { non: f }]]
    if ('non' in f)
      return [['négation', f.non], ...suite(f.non).map(([k, x]): [string, Formule] => [k, { non: x }])]
    const l = 'et' in f ? f.et : f.ou
    const refaire = (x: Formule[]): Formule => ('et' in f ? { et: x } : { ou: x })
    return [
      ...(l.length > 1
        ? l.map((_, i): [string, Formule] => ['condition perdue', refaire(l.filter((_, j) => j !== i))])
        : []),
      ...(l.length > 1 ? [['et / ou', 'et' in f ? { ou: l } : { et: l }] as [string, Formule]] : []),
      ...l.flatMap((g, i) =>
        suite(g).map(([k, x]): [string, Formule] => [k, refaire(l.map((h, j) => (j === i ? x : h)))]),
      ),
    ]
  }
  if (r.si) {
    yield ['conditions perdues', { ...r, si: null }]
    for (const [k, si] of suite(r.si)) yield [k, { ...r, si }]
  }
  for (let i = 0; i < r.sauf.length; i++)
    yield ['exception perdue', { ...r, sauf: r.sauf.filter((_, j) => j !== i) }]
}

const strates = new Map(sources.map((x) => [x.source.legiarti, x.strate]))
const seg = {
  total: 0,
  lus: 0,
  avec_regle_admise: 0,
  entierement_admis: 0,
  en_attente_avec_motif: 0,
  sans_effet: 0,
  non_formalisable: 0,
  sans_lecture: 0,
}
const verdicts: Record<string, number> = {}
const alterations: Record<string, { total: number; detectees: number }> = {}
const anomalies: unknown[] = []
const strate: Record<
  string,
  { articles: number; regles: number; admises: number; articles_avec_admise: number }
> = {}
const vide: Analyse = { mortes: [], sans_frein: [], indecises: [], anomalies: [], temoins: new Map() }
const [derniers, articles] = [new Map<string, string>(), [...strates.keys()]]
for (const r of await m.sql`select article, sortie from travail where genre = 'verifier' and sortie is not null order by fini`)
  derniers.set(r.article, r.sortie)
for (const a of articles) {
  const sha = derniers.get(a)
  const s = strates.get(a) as string
  strate[s] ??= { articles: 0, regles: 0, admises: 0, articles_avec_admise: 0 }
  const e = strate[s] as (typeof strate)[string]
  e.articles++
  if (!sha) continue
  const rapport = await m.lire<Rapport>(sha)
  const [source, depot, cahier] = await Promise.all([
    m.lire<Source>(rapport.source),
    m.lire<{ proposition: Proposition | null }>(rapport.proposition),
    m.lire<{ essais: Essai[] }>(rapport.essais),
  ])
  const segments = segmenter(source)
  const p = depot.proposition ?? { segments: [], faits: [], regles: [] }
  const admises = new Set(rapport.jugements.filter((j) => j.etat === 'admise').map((j) => j.cle))
  e.regles += p.regles.length
  e.admises += admises.size
  if (admises.size) e.articles_avec_admise++
  for (const x of rapport.resultats) verdicts[x.verdict] = (verdicts[x.verdict] ?? 0) + 1
  for (const x of rapport.anomalies) anomalies.push({ article: a, num: source.num, ...x })
  for (const x of segments) {
    seg.total++
    const l = p.segments.find((y) => y.s === x.id)
    if (l) seg.lus++
    else seg.sans_lecture++
    const r = p.regles.filter((y) => segmentsDe(y, p).includes(x.id))
    if (r.some((y) => admises.has(y.cle))) seg.avec_regle_admise++
    if (r.length && r.every((y) => admises.has(y.cle))) seg.entierement_admis++
    if (r.some((y) => !admises.has(y.cle))) seg.en_attente_avec_motif++
    if (l?.statut === 'sans_effet') seg.sans_effet++
    if (l?.statut === 'non_formalisable' || l?.statut === 'ambigu') seg.non_formalisable++
  }
  for (const r of p.regles.filter((x) => admises.has(x.cle)))
    for (const [genre, faux] of alterer(r)) {
      const q: Proposition = { ...p, regles: p.regles.map((x) => (x.cle === r.cle ? faux : x)) }
      const d = controler(q, source, segments)
      const j = juger(faux, {
        proposition: q,
        diagnostics: d,
        analyse: vide,
        resultats: confronter(saines(q, d), cahier.essais, segments),
        catala: new Set(q.regles.map((x) => x.cle)),
        reveles: rapport.reveles,
        rejete: rejeter(saines(q, d), cahier.essais, segments, rapport.reveles),
      })
      alterations[genre] ??= { total: 0, detectees: 0 }
      const n = alterations[genre] as { total: number; detectees: number }
      n.total++
      if (j.etat !== 'admise') n.detectees++
    }
}
const admises = etats.admise ?? 0
const total = Object.values(alterations).reduce(
  (n, x) => ({ total: n.total + x.total, detectees: n.detectees + x.detectees }),
  { total: 0, detectees: 0 },
)
const r = {
  articles: articles.length,
  etats,
  par_regle_admise: {
    usd_connu: appels?.usd ? appels.usd / admises : null,
    tokens_sortie: Math.round((appels?.sortie ?? 0) / admises),
    minutes_modele: (appels?.minutes_modele ?? 0) / admises,
    appels: (appels?.n ?? 0) / admises,
  },
  appels,
  par_etape: [...parEtape],
  verifications: verif,
  passage,
  pannes,
  reprises: [...reprises],
  segments: seg,
  verdicts_essais: verdicts,
  alterations: { total, par_genre: alterations },
  anomalies,
  strates: strate,
}
await Bun.write(
  new URL(`resultats-${process.argv[2] ?? 'pilote'}.json`, import.meta.url),
  `${JSON.stringify(r, null, 1)}\n`,
)
console.log(JSON.stringify({ ...r, anomalies: anomalies.length }, null, 1))
await m.fermer()
