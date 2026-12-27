#!/usr/bin/env bun
/**
 * Compilateur législatif : LEGI → primitives → preuves → Catala → certificat. Référence : docs/NOYAU.md.
 *
 *   bun scripts/noyau.ts generer [--date AAAA-MM-JJ]   examine tous les articles en vigueur (base LEGI) et écrit `certificats/`
 *   bun scripts/noyau.ts confronter [--base REF]       compare les textes épinglés à ceux que le site lit dans LEGI ; avec
 *                                                      `--base`, seulement ceux des certificats ajoutés ou modifiés
 *   bun scripts/noyau.ts verifier                      recalcule tout depuis les textes épinglés, sans base ni réseau
 *   bun scripts/noyau.ts etat [--date AAAA-MM-JJ]      certificats que la base LEGI périme
 *   bun scripts/noyau.ts examiner <LEGIARTI>           explique un article : certificat ou motif d'abstention
 */
import { existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import {
  CODES,
  isInForce,
  LEGI_OPEN_END,
  LEGIARTI_RE,
  NEVER_IN_FORCE_ETATS,
  normalizeLegalText,
  sha256Hex,
} from '../packages/core/src/legi.ts'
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
      if (!LEGIARTI_RE.test(t.legiarti) || f !== `${t.legiarti}.json`)
        throw new Error(`textes/${f} contient ${t.legiarti}`)
      return [t.legiarti, t]
    }),
  )

/** Bilan de l'examen. Il décrit ce qui a été certifié ou non ; il n'entre dans aucun certificat. */
interface Bilan {
  examines_le: string
  articles: number
  certifies: number
  abstentions: Record<string, number>
  presque: { legiarti: string; num: string; motif: string; detail: string }[]
}
const lireBilan = (dossier: string) => JSON.parse(readFileSync(join(dossier, 'bilan.json'), 'utf8')) as Bilan

/** Rien que des fichiers et des dossiers ordinaires, non exécutables : un lien ferait lire autre chose que ce qui est publié. */
function liens(dossier: string): string[] {
  return readdirSync(dossier, { recursive: true, withFileTypes: true }).flatMap((f) => {
    const chemin = join(f.parentPath, f.name)
    if (!f.isFile() && !f.isDirectory()) return [`${chemin} : lien ou fichier spécial refusé`]
    return f.isFile() && lstatSync(chemin).mode & 0o111 ? [`${chemin} : fichier exécutable refusé`] : []
  })
}

/** Recalcule chaque certificat et compare octet par octet. Un fichier en trop est une erreur : personne ne l'a produit. */
export async function verifier(dossier = DOSSIER): Promise<{ erreurs: string[]; nombre: number }> {
  if (lstatSync(dossier).isSymbolicLink()) return { erreurs: [`${dossier} est un lien`], nombre: 0 }
  const erreurs = liens(dossier)
  if (erreurs.length) return { erreurs, nombre: 0 }
  const textes = lireTextes(dossier)
  const utiles = new Set<string>()
  const validites = new Map<string, Certificat['validite']>()
  const ids = readdirSync(dossier).filter((f) => f !== 'textes' && f !== 'bilan.json')
  await parLots(ids, async (id) => {
    const lire = (f: string) => readFileSync(join(dossier, id, f), 'utf8')
    try {
      const fichiers = readdirSync(join(dossier, id)).sort().join(' ')
      if (!LEGIARTI_RE.test(id)) throw new Error('nom de dossier inattendu')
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
      validites.set(id, r.certificat.validite)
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
  const bilan = lireBilan(dossier)
  const jour = bilan.examines_le
  if (!dateReelle(jour) || jour > aujourdhui()) erreurs.push('bilan.json : date d’examen impossible')
  for (const [id, v] of validites)
    if (jour < v.debut || (v.fin && jour >= v.fin))
      erreurs.push(`${id} : ne vaut pas à la date d’examen ${jour}`)
  const parMotif = Map.groupBy(bilan.presque, (p) => p.motif)
  if (
    new Set(bilan.presque.map((p) => p.legiarti)).size !== bilan.presque.length ||
    [...parMotif].some(([m, l]) => bilan.abstentions[m] !== l.length)
  )
    erreurs.push('bilan.json : les articles presque reconnus ne correspondent pas aux totaux')
  const total = Object.values(bilan.abstentions).reduce((a, b) => a + b, bilan.certifies)
  if (
    bilan.certifies !== ids.length ||
    total !== bilan.articles ||
    bilan.presque.some((p) => ids.includes(p.legiarti))
  )
    erreurs.push('bilan.json ne correspond pas aux certificats publiés')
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
  note: normalizeLegalText(l.note ?? '') !== '',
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
    if (/<(?:table|img)/i.test(ligne.content_html))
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

interface Fiche {
  id: string
  num: string | null
  etat: string | null
  dateDebut: string | null
  dateFin: string | null
  textSha256: string
  contentHtml: string
  notaHtml: string | null
  text: { id: string }
  versions: { id: string; etat: string | null; dateDebut: string | null; dateFin: string | null }[]
}

/** Ce qui distingue un texte épinglé de celui que LEGI donne. La comparaison ne lit rien de ce que la PR affirme. */
export function ecarts(t: TexteEpingle, l: Fiche | null, date: string): string[] {
  if (!l) return ['inconnu de LEGI']
  const fin = l.dateFin === LEGI_OPEN_END ? null : l.dateFin
  const lus: [string, unknown, unknown][] = [
    ['numéro', t.num, l.num],
    ['code', t.code, l.text.id],
    ['début', t.date_debut, l.dateDebut],
    ['fin', t.date_fin, fin],
    ['empreinte', t.text_sha256, l.textSha256],
    ['alinéas', JSON.stringify(t.alineas), JSON.stringify(alineas(l.contentHtml))],
    ['note', t.note, normalizeLegalText(l.notaHtml ?? '') !== ''],
  ]
  const out = lus.flatMap(([nom, a, b]) =>
    a === b ? [] : [`${nom} : « ${String(a).slice(0, 80)} », LEGI dit « ${String(b).slice(0, 80)} »`],
  )
  if (!isInForce(l, date)) out.push(`pas en vigueur au ${date}`)
  // La recherche d'homonymes se fait à la date du stock du site : les versions du même article se comparent à la date d'examen.
  if (!Array.isArray(l.versions)) return [...out, 'le site ne donne pas les versions de l’article']
  // Une chaîne vide, sans l'article reçu ou aux dates inconnues ne montre pas l'absence de chevauchement.
  const propre = l.versions.find((v) => v.id === l.id)
  if (!propre || propre.etat !== l.etat || propre.dateDebut !== l.dateDebut || propre.dateFin !== l.dateFin)
    out.push('la liste des versions ne contient pas cette version à l’identique')
  const floues = l.versions.filter(
    (v) =>
      v.id !== l.id &&
      !v.dateDebut &&
      !(NEVER_IN_FORCE_ETATS as readonly string[]).includes(v.etat ?? '') &&
      !(v.dateFin && v.dateFin <= date),
  )
  if (floues.length) out.push(`versions sans date connue : ${floues.map((v) => v.id).join(', ')}`)
  const autres = l.versions.filter((v) => v.id !== l.id && isInForce(v, date)).map((v) => v.id)
  if (autres.length) out.push(`d'autres versions sont en vigueur au ${date} : ${autres.join(', ')}`)
  return out
}

/** Le site n'a pas répondu : une panne, qui ne dit rien des certificats. */
class SiteInjoignable extends Error {}

export async function appelerSite<T>(
  origine: string,
  outil: string,
  parametres: object,
  demander: (url: string, options: RequestInit) => Promise<Response> = fetch,
  attendre: (ms: number) => Promise<unknown> = Bun.sleep,
): Promise<T> {
  let echec = ''
  for (let essai = 0; essai < 10; essai++) {
    let pause = 2 * (essai + 1)
    let r: Response | null = null
    let recu = ''
    try {
      r = await demander(`${origine}/api/mcp`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: { name: outil, arguments: parametres },
        }),
        signal: AbortSignal.timeout(20_000),
      })
      recu = await r.text()
    } catch (e) {
      echec = e instanceof Error ? e.message : String(e)
      r = null
    }
    if (r?.ok) {
      let texte: string | undefined
      try {
        const corps = JSON.parse(recu) as { result?: { isError?: boolean; content?: { text?: string }[] } }
        if (!corps.result?.isError) texte = corps.result?.content?.[0]?.text
        if (texte) return JSON.parse(texte) as T
      } catch {
        // Page d'erreur d'un intermédiaire, servie avec un code 200.
      }
      echec = 'réponse illisible'
      r = null
    }
    if (r) {
      echec = `HTTP ${r.status}`
      pause = Number(r.headers.get('retry-after')) || pause
    }
    await attendre(Math.min(pause, 60) * 1000)
  }
  throw new SiteInjoignable(`${outil} ${JSON.stringify(parametres)} : ${echec}`)
}

async function lireLegi(origine: string, id: string): Promise<Fiche | null> {
  const fiche = await appelerSite<Fiche & { article?: null }>(origine, 'get_article', { legiarti: id })
  return fiche.article === null ? null : fiche
}

/** Une seule version en vigueur doit porter ce numéro dans ce code. `trouves` : résultat de la recherche du site. */
export function homonymes(t: TexteEpingle, trouves: { id: string; num: string | null }[]): string[] {
  const memes = trouves.filter((a) => a.num === t.num).map((a) => a.id)
  if (!memes.includes(t.legiarti)) return [`introuvable par son numéro ${t.num}`]
  return new Set(memes).size > 1 ? [`${t.num} a plusieurs versions en vigueur : ${memes.join(', ')}`] : []
}
async function chercherHomonymes(origine: string, t: TexteEpingle): Promise<string[]> {
  const code = Object.entries(CODES).find(([, c]) => c.id === t.code)?.[0]
  if (!code) return [`code ${t.code} inconnu`]
  const r = await appelerSite<{ articles?: { id: string; num: string | null }[] }>(
    origine,
    'search_articles',
    { query: t.num, code, limit: 25 },
  )
  return homonymes(t, r.articles ?? [])
}

/** Site interrogé. Dans la CI, il est écrit ici : ni l'environnement ni un fichier de la PR ne peuvent en désigner un autre. */
const SITE = 'https://bugdeloi.theonaciri.fr'
const origineLegi = () => (process.env.CI ? SITE : (process.env.BDL_ORIGIN ?? SITE).replace(/\/$/, ''))

/** Identifiants des textes à confronter : tous, ou ceux des certificats que la PR touche. */
function aConfronter(base: string | undefined): string[] {
  const tous = [...lireTextes(DOSSIER).keys()]
  if (!base) return tous
  const p = Bun.spawnSync(['git', 'diff', '--name-only', '-z', base, 'HEAD', '--', 'certificats'], {
    cwd: RACINE,
  })
  if (p.exitCode !== 0) throw new Error(`Comparaison à ${base} impossible`)
  const chemins = p.stdout.toString().split('\0').filter(Boolean)
  const touches = new Set<string>()
  for (const c of chemins) {
    // Le bilan porte la date de comparaison : s'il change, tout est relu.
    if (c === 'certificats/bilan.json') return tous
    const m =
      /^certificats\/(?:textes\/(LEGIARTI\d{12})\.json|(LEGIARTI\d{12})\/(?:certificat\.json|programme\.catala_fr))$/.exec(
        c,
      )
    const id = m?.[1] ?? m?.[2]
    if (!id) throw new Error(`Chemin inattendu dans certificats/ : ${c}`)
    touches.add(id)
    const f = join(DOSSIER, id, 'certificat.json')
    if (existsSync(f))
      for (const d of (JSON.parse(readFileSync(f, 'utf8')) as Certificat).dependances) touches.add(d.legiarti)
  }
  return tous.filter((id) => touches.has(id))
}

/** AAAA-MM-JJ qui existe au calendrier : le 31 novembre n'en est pas une. */
const dateReelle = (d: string) => {
  const t = new Date(`${d}T00:00:00Z`)
  return /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d
}
const aujourdhui = () => new Date().toISOString().slice(0, 10)

async function generer(date: string) {
  const resultats = await examinerTout(date)
  // Le dossier est entièrement engendré : le vider d'abord retire un certificat qui ne tient plus.
  rmSync(DOSSIER, { recursive: true, force: true })
  mkdirSync(join(DOSSIER, 'textes'), { recursive: true })
  const motifs: Record<string, number> = {}
  // Phrases reconnues mais refusées : la file de travail de la grammaire, et parfois une anomalie du texte.
  const presque: Bilan['presque'] = []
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
  const bilan: Bilan = {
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
  if (!dateReelle(date)) throw new Error('Date attendue : AAAA-MM-JJ')
  if (commande === 'generer') await generer(date)
  else if (commande === 'verifier') {
    const { erreurs, nombre } = await verifier()
    for (const e of erreurs) console.error(e)
    console.log(`${nombre} certificats recalculés, ${erreurs.length} écart(s).`)
    if (erreurs.length) process.exit(1)
  } else if (commande === 'confronter') {
    const b = reste.indexOf('--base')
    const origine = origineLegi()
    const textes = lireTextes(DOSSIER)
    const ids = aConfronter(b >= 0 ? reste[b + 1] : undefined)
    const { examines_le } = lireBilan(DOSSIER)
    let mauvais = 0
    try {
      await parLots(ids, async (id) => {
        const t = textes.get(id) as TexteEpingle
        const e = [
          ...ecarts(t, await lireLegi(origine, id), examines_le),
          ...(await chercherHomonymes(origine, t)),
        ]
        if (e.length) mauvais++
        for (const x of e) console.error(`${id} : ${x}`)
      })
    } catch (e) {
      if (!(e instanceof SiteInjoignable)) throw e
      console.error(e.message)
      process.exit(2)
    }
    console.log(`${ids.length} textes comparés à LEGI, ${mauvais} écart(s).`)
    if (mauvais) process.exit(1)
  } else if (commande === 'etat') {
    const actuels = (await enVigueur(date)).map((l) => ({
      legiarti: l.id,
      code: l.text_id,
      num: l.num,
      text_sha256: l.text_sha256,
      note: normalizeLegalText(l.note ?? '') !== '',
    }))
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
    console.error('Usage : bun scripts/noyau.ts generer | verifier | confronter | etat | examiner <LEGIARTI>')
    process.exit(2)
  }
}
