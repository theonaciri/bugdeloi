#!/usr/bin/env bun
/**
 * Choisit les 50 articles du pilote et épingle leur texte. Lit la base LEGI en lecture seule, n'écrit que `sources.json`.
 * `preparer.ts` relit les renvois et les notes des articles déjà tirés ; `--tirer` refait le tirage sur le vivier du jour.
 * Le tirage est l'ordre des empreintes : aucun article n'est choisi à la main, sauf les 17 cas déjà étiquetés de l'audit.
 */
import { sha256Hex } from '@bugdeloi/core/legi'
import { articlesNommes, type Cible, citationsLitterales, resoudre } from '@bugdeloi/core/renvois'
import { categoriser } from '../../packages/compilateur/src/chaine.ts'
import {
  memeCode,
  noteALire,
  type Renvoi,
  type Source,
  segmenter,
} from '../../packages/compilateur/src/source.ts'
import { createSql } from '../../packages/db/src/client.ts'
import audit from '../audit-corpus/cases.json'

const sql = createSql(undefined, { max: 4, connection: { default_transaction_read_only: true } })
const LONGUEUR = 4000
const enVigueur = sql`a.date_debut <= current_date and (a.date_fin is null or a.date_fin > current_date) and coalesce(a.etat, '') not in ('ANNULE', 'NON_VIGUEUR', 'MODIFIE_MORT_NE')`

type Ligne = {
  id: string
  num: string
  text_id: string
  debut: string
  fin: string | null
  html: string
  sha: string
  nota: string | null
}
export const charger = (ids: string[]) =>
  sql<
    Ligne[]
  >`select a.id, a.num, a.text_id, a.date_debut::text as debut, a.date_fin::text as fin, a.content_html as html, a.text_sha256 as sha, a.nota_html as nota from legal_article a where a.id in ${sql(ids)}`

/**
 * Le renvoi et ce qui le suit. `resoudre` refuse au moindre « loi » ou « code » : lu dans une longue phrase, ce mot peut
 * appartenir à un autre renvoi. Une clé citée plusieurs fois garde la phrase entière, donc la règle la plus prudente.
 */
function autour(texte: string, cle: string): string {
  const m = /^([LRDA]O?)?(.*)$/.exec(cle)
  const echapper = (x: string) => x.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')
  const motif = new RegExp(
    `${m?.[1] ? `${m[1]}[. *]*` : ''}${echapper((m?.[2] ?? cle).replace(/^\*/, ''))}(?![\\d-])`,
    'g',
  )
  const places = [...texte.matchAll(motif)]
  const i = places[0]?.index
  return places.length === 1 && i !== undefined ? texte.slice(Math.max(0, i - 12), i + 220) : texte
}

export async function epingler(l: Ligne): Promise<Source> {
  const base = {
    legiarti: l.id,
    num: l.num,
    code: l.text_id,
    date_debut: l.debut,
    date_fin: l.fin === '2999-01-01' ? null : l.fin,
    html: l.html,
    sha256: l.sha,
    note: noteALire(l.nota, l.debut),
  }
  const segments = segmenter(base)
  const cles = [...new Set(segments.flatMap((s) => citationsLitterales(s.texte).flatMap(articlesNommes)))]
  const nu = (x: string) => x.replace(/[\s.*]/g, '')
  const cibles = cles.length
    ? await sql<(Cible & { sha: string })[]>`
        select a.id as legiarti, a.num, a.text_id as "textId", t.title as code, a.date_debut::text as "dateDebut", a.text_sha256 as sha
        from legal_article a join legal_text t on t.id = a.text_id
        where ${enVigueur} and regexp_replace(a.num, '[\\s.*]', '', 'g') in ${sql(cles.map(nu))}
          and (a.text_id = ${l.text_id} or a.article_key in (select x.article_key from legal_link k join legal_article x on x.id = k.target_id where k.article_id = ${l.id} and k.sens = 'source'))`
    : []
  const renvois: Renvoi[] = segments.flatMap((s) =>
    [...new Set(citationsLitterales(s.texte).flatMap(articlesNommes))].map((cle) => {
      const c = resoudre(cle, autour(memeCode(s.texte), cle), l.text_id, cibles)
      const sha = cibles.find((x) => x.legiarti === c?.legiarti)?.sha
      return { segment: s.id, texte: cle, cibles: c && sha ? [{ legiarti: c.legiarti, sha256: sha }] : [] }
    }),
  )
  return { ...base, renvois }
}

if (import.meta.main && process.argv[2] !== '--tirer') {
  // Le vivier change avec chaque fusion : la liste tirée le 26/12/2026 est figée, seuls ses renvois et ses notes sont relus.
  for (const f of ['sources', 'calibrage', 'calibrage-long']) {
    const u = new URL(`${f}.json`, import.meta.url)
    const avant = (await Bun.file(u).json()) as { strate: string; source: Source }[]
    const lignes = new Map((await charger(avant.map((x) => x.source.legiarti))).map((l) => [l.id, l]))
    const apres = await Promise.all(
      avant.map(async (x) => ({
        strate: x.strate,
        source: await epingler(lignes.get(x.source.legiarti) as Ligne),
      })),
    )
    if (apres.some((x, i) => x.source.sha256 !== avant[i]?.source.sha256))
      throw new Error(`${f} : un texte de LEGI a changé`)
    await Bun.write(u, `${JSON.stringify(apres, null, 2)}\n`)
    const r = apres.flatMap((x) => x.source.renvois)
    console.log(
      f,
      apres.length,
      'articles ; renvois',
      r.length,
      'non résolus',
      r.filter((y) => !y.cibles.length).length,
      '; notes à lire',
      apres.filter((x) => x.source.note).length,
    )
  }
  await sql.end()
  process.exit()
}

if (import.meta.main) {
  const ordre = (id: string) => sha256Hex(`pilote-1 ${id}`)
  const choisis = new Map<string, { strate: string; source: Source }>()
  const connus = await charger(audit.cases.map((c) => c.legi))
  for (const l of connus) choisis.set(l.id, { strate: 'erreur_echappee', source: await epingler(l) })

  // Vivier : articles que l'ancien guichet a menés jusqu'à une PR, avec leur histoire complète.
  const vivier = await sql<{ id: string; exclu: boolean; anomalie: string | null }[]>`
  with v as (select node, bool_and(content !~ '^- \\*\\*A[0-9.]+, (calculable|entrée|règle)') as exclu from work_submission where role = 'analyst' and status in ('integree', 'refusee') and pr_number is not null group by node)
  select a.id, v.exclu, (select min(f.type) from finding f where f.legal_units::text like '%' || a.id || '%' and f.status not in ('rejected', 'withdrawn')) as anomalie
  from v join legal_article a on a.id = v.node where ${enVigueur} and length(a.content_text) between 60 and ${LONGUEUR}`
  const quotas: Record<string, number> = {
    anomalie: 4,
    sans_regle: 4,
    calcul: 8,
    delai_ou_seuil: 6,
    exception: 5,
    condition: 3,
    renvoi: 3,
  }
  const reste = 50 - choisis.size - Object.values(quotas).reduce((a, b) => a + b, 0)
  if (reste) quotas.delai_ou_seuil = (quotas.delai_ou_seuil ?? 0) + reste
  const lignes = new Map((await charger(vivier.map((v) => v.id))).map((l) => [l.id, l]))
  for (const v of [...vivier].sort((a, b) => (ordre(a.id) < ordre(b.id) ? -1 : 1))) {
    const l = lignes.get(v.id)
    if (!l || choisis.has(v.id)) continue
    const source = await epingler(l)
    const strate = [v.anomalie ? 'anomalie' : '', v.exclu ? 'sans_regle' : '', categoriser(source)].find(
      (s) => (quotas[s] ?? 0) > 0,
    )
    if (!strate) continue
    quotas[strate] = (quotas[strate] ?? 0) - 1
    choisis.set(v.id, { strate, source })
  }
  const liste = [...choisis.values()]
  // Lot de réglage, tiré après les 50 et sans aucun article commun : le code est réglé sur lui, jamais sur le pilote.
  const calibrage: typeof liste = []
  for (const v of [...vivier].sort((a, b) => (ordre(a.id) < ordre(b.id) ? -1 : 1))) {
    const l = lignes.get(v.id)
    if (!l || choisis.has(v.id) || calibrage.length >= 14) continue
    const source = await epingler(l)
    if (calibrage.filter((c) => c.strate === categoriser(source)).length < 3)
      calibrage.push({ strate: categoriser(source), source })
  }
  // Second lot de réglage : les plus longs articles restants, plus proches des cas difficiles.
  const longs: typeof liste = []
  const dehors = [...lignes.values()].filter(
    (l) => !choisis.has(l.id) && !calibrage.some((c) => c.source.legiarti === l.id),
  )
  for (const l of dehors
    .sort((a, b) => b.html.length - a.html.length || (a.id < b.id ? -1 : 1))
    .slice(0, 14)) {
    const source = await epingler(l)
    longs.push({ strate: categoriser(source), source })
  }
  await Bun.write(new URL('calibrage-long.json', import.meta.url), `${JSON.stringify(longs, null, 1)}\n`)
  await sql.end()
  await Bun.write(new URL('calibrage.json', import.meta.url), `${JSON.stringify(calibrage, null, 1)}\n`)
  await Bun.write(new URL('sources.json', import.meta.url), `${JSON.stringify(liste, null, 1)}\n`)
  console.log('vivier', vivier.length, 'choisis', liste.length, 'quotas restants', quotas)
  console.log(
    Object.entries(Object.groupBy(liste, (x) => x.strate))
      .map(([k, v]) => `${k} ${v?.length}`)
      .join(', '),
  )
  console.log(
    'segments',
    liste.reduce((n, x) => n + segmenter(x.source).length, 0),
    'renvois',
    liste.flatMap((x) => x.source.renvois).length,
    'non résolus',
    liste.flatMap((x) => x.source.renvois).filter((r) => !r.cibles.length).length,
    'notes',
    liste.filter((x) => x.source.note).length,
  )
}
