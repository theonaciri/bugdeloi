/**
 * Lecture des XML LEGI de la DILA pour les seuls articles tirés : archives `.tar.gz` (stock puis incréments, dans
 * l'ordre) ou dossier de fichiers `LEGIARTI….xml`. Le lecteur tar et les métadonnées viennent du contrôle
 * indépendant `c0.2-dila-xml` ; le texte est normalisé par la fonction dont sortent les empreintes du dépôt.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { basename, join } from 'node:path'
import { normalizeLegalText } from '../../packages/core/src/legi.ts'
import { canonicalPath, verifyArchive } from '../c0.2-dila-xml/archive.ts'
import { parseArticle } from '../c0.2-dila-xml/legi-xml.ts'
import { TarStream } from '../c0.2-dila-xml/tar.ts'

export interface ArticleLegi {
  id: string
  num: string
  etat: string
  debut: string
  fin: string
  /** Texte normalisé comme dans le dépôt. */
  texte: string
  /** Note de LEGI, hors empreinte. */
  note: string
  /** Archive ou fichier d'où vient le document. */
  provenance: string
}

/** Documents par identifiant puis par chemin : un article présent sous deux chemins doit rester visible. */
export type DocumentsLegi = Map<string, Map<string, ArticleLegi>>

export interface SourceLegi {
  documents: DocumentsLegi
  /** Une ligne par archive ou dossier lu, avec son empreinte. */
  lectures: string[]
}

/** Archives d'un rejeu : nom et empreinte SHA-256, dans l'ordre de lecture. */
export interface Inventaire {
  arrete_au: string
  archives: { nom: string; sha256: string }[]
}

/** Les 53 archives du bilan publié. Ce fichier est écrit à la main : aucun programme de l'audit ne le modifie. */
export const inventaireFige = (): Inventaire =>
  JSON.parse(readFileSync(join(import.meta.dir, 'inventaire-legi.json'), 'utf8'))

const COMPARES = ['num', 'etat', 'debut', 'fin', 'texte', 'note'] as const

/**
 * Document LEGI d'un article, quel que soit l'ordre des chemins. Deux chemins qui diffèrent sur un champ publié sont
 * une divergence : aucun des deux n'est choisi.
 */
export function documentUnique(
  documents: DocumentsLegi,
  id: string,
): { article: ArticleLegi | null; divergences: string[] } {
  const versions = [...(documents.get(id)?.values() ?? [])]
  const article = versions[0]
  if (!article) return { article: null, divergences: [] }
  const divergences = COMPARES.filter((c) => versions.some((v) => v[c] !== article[c]))
  if (divergences.length) return { article: null, divergences }
  const provenance = [...new Set(versions.map((v) => v.provenance))].sort().join(' ; ')
  return { article: { ...article, provenance }, divergences: [] }
}

export function lireArticleXml(xml: string, provenance: string): ArticleLegi {
  const meta = parseArticle(xml, { withText: false })
  if (!meta) throw new Error('identifiant LEGIARTI absent')
  // CONTENU contient du XHTML : la dernière balise fermante du bloc est la bonne.
  const bloc = /<BLOC_TEXTUEL>([\s\S]*?)<\/BLOC_TEXTUEL>/.exec(xml)?.[1]
  const contenu = /<CONTENU(?:\s[^>]*)?>([\s\S]*)<\/CONTENU>/.exec(bloc ?? '')?.[1]
  if (contenu === undefined) throw new Error('BLOC_TEXTUEL/CONTENU absent ou document tronqué')
  const { id, num, etat, debut, fin } = meta
  const note = normalizeLegalText(
    /<NOTA>\s*<CONTENU(?:\s[^>]*)?>([\s\S]*?)<\/CONTENU>\s*<\/NOTA>/.exec(xml)?.[1] ?? '',
  )
  return { id, num, etat, debut, fin, texte: normalizeLegalText(contenu), note, provenance }
}

const ordre = (chemin: string) => {
  const m = /(Freemium_legi_global|LEGI)_(\d{8}-\d{6})\.tar\.gz$/.exec(chemin)
  if (!m) throw new Error(`nom d’archive LEGI inattendu : ${basename(chemin)}`)
  return { chemin, stock: m[1] !== 'LEGI', date: m[2] ?? '' }
}

/** Dernier stock puis incréments postérieurs, du plus ancien au plus récent. */
export function ordonner(archives: string[]): string[] {
  const lues = archives.map(ordre).sort((a, b) => a.date.localeCompare(b.date))
  const stock = lues.filter((a) => a.stock).at(-1)
  const suite = lues.filter((a) => !a.stock && (!stock || a.date > stock.date))
  return [...(stock ? [stock] : []), ...suite].map((a) => a.chemin)
}

function ranger(documents: DocumentsLegi, chemin: string, article: ArticleLegi) {
  const parChemin = documents.get(article.id) ?? new Map<string, ArticleLegi>()
  parChemin.set(chemin, article)
  documents.set(article.id, parChemin)
}

async function lireArchive(archive: string, voulus: Set<string>, documents: DocumentsLegi) {
  const utf8 = new TextDecoder('utf-8', { fatal: true })
  const ecrits = new Set<string>()
  const retraits: string[] = []
  const tar = new TarStream(
    (chemin, type) =>
      type === '0' &&
      (/(?:^|\/)liste_suppression_legi(?:_dossier)?\.dat$/.test(chemin) ||
        (chemin.endsWith('.xml') && voulus.has(basename(chemin, '.xml')))),
    (entree, octets) => {
      const chemin = canonicalPath(entree.path).replace(/\.xml$/, '')
      const contenu = utf8.decode(octets)
      if (chemin.endsWith('.dat')) {
        retraits.push(...contenu.split(/\r?\n/).filter((l) => l.trim()))
        return
      }
      const article = lireArticleXml(contenu, basename(archive))
      if (article.id !== basename(chemin)) throw new Error(`${chemin} porte l’identifiant ${article.id}`)
      ranger(documents, chemin, article)
      ecrits.add(chemin)
    },
  )
  const gzip = Bun.spawn(['nice', 'gzip', '-dc', archive], { stdout: 'pipe', stderr: 'pipe' })
  for await (const morceau of gzip.stdout) tar.push(morceau)
  if ((await gzip.exited) !== 0)
    throw new Error(`gzip ${basename(archive)} : ${(await new Response(gzip.stderr).text()).trim()}`)
  for (const ligne of retraits) {
    const chemin = canonicalPath(ligne.trim().replace(/\s+D$/, '').replace(/\/$/, '')).replace(/\.xml$/, '')
    for (const parChemin of documents.values())
      for (const connu of [...parChemin.keys()])
        if (!ecrits.has(connu) && (connu === chemin || connu.startsWith(`${chemin}/`)))
          parChemin.delete(connu)
  }
}

const fichiersDe = (racine: string): string[] =>
  readdirSync(racine, { recursive: true, encoding: 'utf8' }).map((f) => join(racine, f))

/**
 * Lit un dossier d'archives, un dossier de XML, ou une seule archive.
 *
 * Avec un inventaire, les archives nommées sont lues, et elles seules : une archive absente ou d'empreinte différente
 * arrête la lecture avant tout calcul. Sans inventaire, la source peut être partielle ou plus récente (exploration).
 */
export async function lireSource(
  chemin: string,
  ids: Iterable<string>,
  inventaire?: Inventaire,
): Promise<SourceLegi> {
  const voulus = new Set(ids)
  const documents: DocumentsLegi = new Map()
  const fichiers = statSync(chemin).isDirectory() ? fichiersDe(chemin) : [chemin]
  const attendues = new Map(inventaire?.archives.map((a) => [a.nom, a.sha256]))
  const presentes = fichiers.filter((f) => f.endsWith('.tar.gz'))
  const archives = ordonner(inventaire ? presentes.filter((f) => attendues.has(basename(f))) : presentes)
  if (inventaire) {
    const noms = archives.map((f) => basename(f))
    const absentes = [...attendues.keys()].filter((nom) => !noms.includes(nom))
    if (absentes.length)
      throw new Error(`inventaire LEGI incomplet, ${absentes.length} absente(s) : ${absentes.join(', ')}`)
    if (noms.join() !== [...attendues.keys()].join())
      throw new Error('inventaire LEGI : archive en double ou ordre différent')
  }
  const lectures: string[] = []
  for (const archive of archives) {
    const { name, sha256, expected } = await verifyArchive(archive)
    if (expected && expected !== sha256) throw new Error(`empreinte différente du fichier .sha256 : ${name}`)
    if (inventaire && attendues.get(name) !== sha256)
      throw new Error(`empreinte différente de l’inventaire : ${name}`)
    lectures.push(`${name} sha256=${sha256}`)
  }
  // Toutes les empreintes sont contrôlées avant la première lecture.
  for (const archive of archives) await lireArchive(archive, voulus, documents)
  if (archives.length === 0) {
    const xml = fichiers.filter((f) => f.endsWith('.xml') && voulus.has(basename(f, '.xml')))
    for (const f of xml) {
      const article = lireArticleXml(readFileSync(f, 'utf8'), basename(f))
      if (article.id !== basename(f, '.xml')) throw new Error(`${f} porte l’identifiant ${article.id}`)
      ranger(documents, f, article)
    }
    lectures.push(`dossier XML, ${xml.length} fichiers retenus`)
  }
  return { documents, lectures }
}
