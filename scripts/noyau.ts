#!/usr/bin/env bun
/**
 * Compilateur législatif : LEGI → primitives → preuves → Catala → certificat. Référence : docs/NOYAU.md.
 *
 *   bun scripts/noyau.ts generer [--date AAAA-MM-JJ]   examine tous les articles en vigueur (base LEGI) et écrit `certificats/`
 *   bun scripts/noyau.ts verifier                      recalcule tout depuis les textes épinglés, sans base ni réseau
 *   bun scripts/noyau.ts etat [--date AAAA-MM-JJ]      certificats que la base LEGI périme
 *   bun scripts/noyau.ts examiner <LEGIARTI>           explique un article : certificat ou motif d'abstention
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { CODES, LEGI_OPEN_END, normalizeLegalText, sha256Hex } from '../packages/core/src/legi.ts'
import {
  alineas,
  type Certificat,
  certifier,
  type Issue,
  perime,
  type TexteEpingle,
} from '../packages/noyau/src/certificat.ts'
import type { Renvoi } from '../packages/noyau/src/ir.ts'

const RACINE = resolve(import.meta.dir, '..')
const DOSSIER = join(RACINE, 'certificats')
const SOURCES = join(RACINE, 'packages/noyau/src')

/** Empreinte de tout ce qui décide d'un certificat. Changer une ligne du noyau périme tous les certificats. */
export function empreinteNoyau(): string {
  const fichiers = readdirSync(SOURCES)
    .filter((f) => /\.(?:ts|json)$/.test(f) && !f.endsWith('.test.ts'))
    .sort()
    .map((f) => [f, readFileSync(join(SOURCES, f), 'utf8')])
  fichiers.push(['legi.ts', readFileSync(join(RACINE, 'packages/core/src/legi.ts'), 'utf8')])
  return sha256Hex(JSON.stringify(fichiers))
}
const OUTILS = {
  noyau: empreinteNoyau(),
  catala: (
    JSON.parse(readFileSync(join(RACINE, 'infra/catala/image.lock.json'), 'utf8')) as { catala: string }
  ).catala,
}
const json = (x: unknown) => `${JSON.stringify(x, null, 2)}\n`

const lireTextes = (dossier: string): Map<string, TexteEpingle> =>
  new Map(
    (existsSync(join(dossier, 'textes')) ? readdirSync(join(dossier, 'textes')) : []).map((f) => {
      const t = JSON.parse(readFileSync(join(dossier, 'textes', f), 'utf8')) as TexteEpingle
      if (f !== `${t.legiarti}.json`) throw new Error(`textes/${f} contient ${t.legiarti}`)
      return [t.legiarti, t]
    }),
  )

/** Recalcule chaque certificat et compare octet par octet. Un fichier en trop est une erreur : personne ne l'a produit. */
export async function verifier(dossier = DOSSIER): Promise<{ erreurs: string[]; nombre: number }> {
  const erreurs: string[] = []
  const textes = lireTextes(dossier)
  const utiles = new Set<string>()
  const ids = readdirSync(dossier).filter((f) => f !== 'textes' && f !== 'bilan.json')
  await parLots(ids, async (id) => {
    const lire = (f: string) => readFileSync(join(dossier, id, f), 'utf8')
    try {
      const fichiers = readdirSync(join(dossier, id)).sort().join(' ')
      if (fichiers !== 'certificat.json programme.catala_fr')
        throw new Error(`fichiers inattendus : ${fichiers}`)
      const publie = JSON.parse(lire('certificat.json')) as Certificat
      const article = textes.get(id)
      if (!article || publie.article.legiarti !== id) throw new Error('texte épinglé absent')
      utiles.add(id)
      // Les cibles viennent du certificat, mais leur texte et le numéro cité sont recontrôlés.
      let rang = 0
      const cible = (r: Renvoi) => {
        const d = publie.dependances[rang++]
        const t = d && textes.get(d.legiarti)
        if (!t || t.num !== r.num || (r.code ? codeDe(r.code) : article.code) !== t.code) return null
        utiles.add(t.legiarti)
        return t
      }
      // Seule la grammaire est rejouée : un certificat ne peut pas introduire sa propre correspondance.
      const r = await certifier(article, cible, OUTILS)
      if (!r.ok) throw new Error(`${r.motif} : ${r.detail}`)
      if (json(r.certificat) !== lire('certificat.json'))
        throw new Error('certificat différent de celui que le noyau recalcule')
      if (r.programme !== lire('programme.catala_fr'))
        throw new Error('programme différent de celui que le noyau engendre')
    } catch (e) {
      erreurs.push(`${id} : ${e instanceof Error ? e.message : e}`)
    }
  })
  for (const id of textes.keys())
    if (!utiles.has(id)) erreurs.push(`textes/${id}.json : aucun certificat ne l'utilise`)
  return { erreurs, nombre: ids.length }
}

async function parLots<T>(liste: T[], f: (x: T) => Promise<void>): Promise<void> {
  const file = [...liste]
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      for (let x = file.shift(); x !== undefined; x = file.shift()) await f(x)
    }),
  )
}

const titres = Object.values(CODES).map((c) => [normalizeLegalText(c.title).toLowerCase(), c.id] as const)
const codeDe = (nom: string) => titres.find(([t]) => t === nom.toLowerCase())?.[1] ?? null

// ─── Base LEGI ──────────────────────────────────────────────────────────────────────────────────

interface Ligne {
  id: string
  text_id: string
  num: string
  date_debut: string
  date_fin: string | null
  content_html: string
  text_sha256: string
  note: string | null
}

async function enVigueur(date: string): Promise<Ligne[]> {
  const { articleInForce, createDb, legalArticle } = await import('../packages/db/src/index.ts')
  const { db, sql } = createDb()
  try {
    const a = legalArticle
    const lignes = await db
      .select({
        id: a.id,
        text_id: a.textId,
        num: a.num,
        date_debut: a.dateDebut,
        date_fin: a.dateFin,
        content_html: a.contentHtml,
        text_sha256: a.textSha256,
        note: a.notaHtml,
      })
      .from(a)
      .where(articleInForce(date))
    return lignes.filter((l): l is Ligne => Boolean(l.num && l.date_debut))
  } finally {
    await sql.end()
  }
}
const epingler = (l: Ligne): TexteEpingle => ({
  legiarti: l.id,
  num: l.num,
  code: l.text_id,
  date_debut: l.date_debut,
  date_fin: l.date_fin === LEGI_OPEN_END ? null : l.date_fin,
  text_sha256: l.text_sha256,
  alineas: alineas(l.content_html),
})

async function examinerTout(date: string, seul?: string) {
  const lignes = await enVigueur(date)
  const parNum = new Map<string, Ligne[]>()
  for (const l of lignes) {
    const cle = `${l.text_id}|${l.num}`
    parNum.set(cle, [...(parNum.get(cle) ?? []), l])
  }
  const resultats: { ligne: Ligne; issue: Issue; textes: TexteEpingle[] }[] = []
  await parLots(seul ? lignes.filter((l) => l.id === seul) : lignes, async (ligne) => {
    const article = epingler(ligne)
    const textes = [article]
    // Une note de LEGI peut différer ou restreindre l'application : le noyau ne la lit pas, donc il s'abstient.
    let issue: Issue
    if (normalizeLegalText(ligne.note ?? ''))
      issue = { ok: false, motif: 'note_a_lire', detail: 'LEGI joint une note à cette version' }
    else if (/<(?:table|img)/i.test(ligne.content_html))
      issue = { ok: false, motif: 'phrase_non_reconnue', detail: 'tableau ou image' }
    else
      issue = await certifier(
        article,
        (r) => {
          const code = r.code ? codeDe(r.code) : ligne.text_id
          // Deux versions en vigueur le même jour pour un même numéro : aucune n'est choisie.
          const l = parNum.get(`${code}|${r.num}`)
          if (l?.length !== 1) return null
          const t = epingler(l[0] as Ligne)
          textes.push(t)
          return t
        },
        OUTILS,
      )
    resultats.push({ ligne, issue, textes })
  })
  return resultats.sort((a, b) => a.ligne.id.localeCompare(b.ligne.id))
}

const aujourdhui = () => new Date().toISOString().slice(0, 10)

async function generer(date: string) {
  const resultats = await examinerTout(date)
  // Le dossier est entièrement engendré : le vider d'abord retire un certificat qui ne tient plus.
  rmSync(DOSSIER, { recursive: true, force: true })
  mkdirSync(join(DOSSIER, 'textes'), { recursive: true })
  const motifs: Record<string, number> = {}
  // Phrases reconnues mais refusées : la file de travail de la grammaire, et parfois une anomalie du texte.
  const presque: { legiarti: string; num: string; motif: string; detail: string }[] = []
  let certifies = 0
  for (const { ligne, issue, textes } of resultats) {
    if (!issue.ok) {
      motifs[issue.motif] = (motifs[issue.motif] ?? 0) + 1
      if (issue.motif !== 'phrase_non_reconnue' && issue.motif !== 'note_a_lire')
        presque.push({ legiarti: ligne.id, num: ligne.num, motif: issue.motif, detail: issue.detail })
      continue
    }
    certifies++
    mkdirSync(join(DOSSIER, ligne.id))
    writeFileSync(join(DOSSIER, ligne.id, 'certificat.json'), json(issue.certificat))
    writeFileSync(join(DOSSIER, ligne.id, 'programme.catala_fr'), issue.programme)
    for (const t of textes) writeFileSync(join(DOSSIER, 'textes', `${t.legiarti}.json`), json(t))
  }
  const bilan = {
    examines_le: date,
    articles: resultats.length,
    certifies,
    abstentions: Object.fromEntries(Object.entries(motifs).sort()),
    presque,
  }
  writeFileSync(join(DOSSIER, 'bilan.json'), json(bilan))
  console.log(json({ ...bilan, presque: presque.length }))
}

if (import.meta.main) {
  const [commande, ...reste] = process.argv.slice(2)
  const i = reste.indexOf('--date')
  const date = i >= 0 ? (reste[i + 1] ?? '') : aujourdhui()
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error('Date attendue : AAAA-MM-JJ')
  if (commande === 'generer') await generer(date)
  else if (commande === 'verifier') {
    const { erreurs, nombre } = await verifier()
    for (const e of erreurs) console.error(e)
    console.log(`${nombre} certificats recalculés, ${erreurs.length} écart(s).`)
    if (erreurs.length) process.exit(1)
  } else if (commande === 'etat') {
    const actuels = new Map((await enVigueur(date)).map((l) => [l.id, l.text_sha256]))
    const ids = readdirSync(DOSSIER).filter((f) => f.startsWith('LEGIARTI'))
    const perimes = ids.flatMap((id) => {
      const c = JSON.parse(readFileSync(join(DOSSIER, id, 'certificat.json'), 'utf8')) as Certificat
      const raison = perime(c, actuels, date)
      return raison ? [`${id} (${c.article.num}) : ${raison}`] : []
    })
    for (const p of perimes) console.log(p)
    console.log(`${ids.length} certificats, ${perimes.length} périmé(s) au ${date}.`)
  } else if (commande === 'examiner' && reste[0]) {
    const [r] = await examinerTout(date, reste[0])
    if (!r) console.log("Cet article n'est pas en vigueur à cette date.")
    else
      console.log(r.issue.ok ? json(r.issue.certificat) : `Abstention, ${r.issue.motif} : ${r.issue.detail}`)
  } else {
    console.error('Usage : bun scripts/noyau.ts generer | verifier | etat | examiner <LEGIARTI>')
    process.exit(2)
  }
}
