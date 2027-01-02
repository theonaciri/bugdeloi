/**
 * Veille des textes cités : les versions d’articles que cite un paquet sont-elles toujours en vigueur ? Lit les
 * archives LEGI de la DILA, codes et arrêtés confondus, sans base de données.
 *
 * Chaque article LEGI porte la liste de ses versions. Une version citée est remplacée quand une version postérieure
 * de la même liste a commencé. La veille ne dit rien d’un article qu’elle n’a pas rencontré : « non vu » n’est pas
 * « à jour ».
 */
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseArgs } from 'node:util'
import { createGunzip } from 'node:zlib'
import { LEGI_OPEN_END, NEVER_IN_FORCE_ETATS, normalizeLegalText } from '@bugdeloi/core'
import { SaxesParser } from 'saxes'
import { extract } from 'tar-stream'
import { type Archive, archiveFromName, listArchives, openArchive } from './archive.ts'

export type Version = { id: string; debut: string; fin: string; etat: string }
export type DocumentArticle = Version & { num: string; versions: Version[]; texte: string }
/** Ce que la veille sait d’une version citée : ses versions sœurs, elle comprise. */
export type Suivi = { versions: Map<string, Version>; texte?: string; supprimee?: boolean }

export type Statut = 'en vigueur' | 'changement prévu' | 'remplacée' | 'abrogée' | 'supprimée' | 'non vue'
export type Constat = {
  id: string
  statut: Statut
  /** Version en vigueur à la date demandée, ou prochaine version prévue. */
  successeur?: Version
  /** Le texte lu dans l’archive diffère de celui que le dépôt cite. */
  texteDifferent: boolean
}

const ARTICLE = /\/article\/LEGI\/ARTI\/.*\/(LEGIARTI\d{12})\.xml$/
const IDENTIFIANT = /LEGIARTI\d{12}/g

export function lireDocument(xml: string): DocumentArticle {
  const parser = new SaxesParser()
  const pile: string[] = []
  const champs: Record<string, string> = {}
  const versions: Version[] = []
  const texte: string[] = []
  parser.on('error', (erreur) => {
    throw erreur
  })
  parser.on('opentag', (balise) => {
    pile.push(balise.name)
    if (balise.name !== 'LIEN_ART' || !pile.includes('VERSIONS')) return
    const { id, debut, fin, etat } = balise.attributes as Record<string, string>
    if (id && debut && fin) versions.push({ id, debut, fin, etat: etat ?? '' })
  })
  parser.on('closetag', () => {
    pile.pop()
  })
  const lire = (valeur: string) => {
    if (pile.includes('BLOC_TEXTUEL')) texte.push(valeur)
    else {
      const nom = pile.at(-1) ?? ''
      if (['ID', 'NUM', 'ETAT', 'DATE_DEBUT', 'DATE_FIN'].includes(nom))
        champs[nom] = (champs[nom] ?? '') + valeur
    }
  }
  parser.on('text', lire)
  parser.on('cdata', lire)
  parser.write(xml).close()
  const { ID: id, NUM: num = '', ETAT: etat = '', DATE_DEBUT: debut, DATE_FIN: fin } = champs
  if (!id || !debut || !fin) throw new Error(`Article LEGI incomplet : ${id ?? 'sans identifiant'}`)
  return { id, num, etat, debut, fin, versions, texte: texte.join(' ') }
}

/** Reporte un document sur chaque version citée qu’il concerne. Un simple renvoi vers elle ne compte pas. */
export function noter(suivis: Map<string, Suivi>, cites: Set<string>, doc: DocumentArticle) {
  for (const cite of new Set([doc.id, ...doc.versions.map((v) => v.id)])) {
    if (!cites.has(cite)) continue
    const suivi = suivis.get(cite) ?? { versions: new Map<string, Version>() }
    for (const version of doc.versions) suivi.versions.set(version.id, version)
    const { id, debut, fin, etat } = doc
    suivi.versions.set(id, { id, debut, fin, etat })
    if (id === cite) {
      suivi.texte = doc.texte
      suivi.supprimee = false
    }
    suivis.set(cite, suivi)
  }
}

/** Liste de suppression de la DILA : un chemin par ligne. */
export function supprimer(suivis: Map<string, Suivi>, liste: string) {
  for (const [id] of liste.matchAll(IDENTIFIANT)) {
    const propre = suivis.get(id)
    if (propre) propre.supprimee = true
    for (const [cite, suivi] of suivis) if (cite !== id) suivi.versions.delete(id)
  }
}

const serre = (texte: string) => normalizeLegalText(texte).replace(/\s+/g, '')

export function constater(
  suivis: Map<string, Suivi>,
  cites: Set<string>,
  date: string,
  textes: Record<string, string> = {},
): Constat[] {
  return [...cites].sort().map((id): Constat => {
    const suivi = suivis.get(id)
    const propre = suivi?.versions.get(id)
    if (!suivi || !propre) return { id, statut: 'non vue', texteDifferent: false }
    const cite = textes[id]
    const texteDifferent =
      cite !== undefined && suivi.texte !== undefined && serre(cite) !== serre(suivi.texte)
    if (suivi.supprimee) return { id, statut: 'supprimée', texteDifferent }
    // Les liens vers le Journal officiel et les versions mortes avant d’exister ne succèdent à rien.
    const suivantes = [...suivi.versions.values()]
      .filter(
        (v) =>
          v.id !== id &&
          v.id.startsWith('LEGIARTI') &&
          v.debut !== LEGI_OPEN_END &&
          v.debut > propre.debut &&
          !(NEVER_IN_FORCE_ETATS as readonly string[]).includes(v.etat),
      )
      .sort((a, b) => a.debut.localeCompare(b.debut))
    const enVigueur = suivantes.findLast((v) => v.debut <= date)
    if (enVigueur) return { id, statut: 'remplacée', successeur: enVigueur, texteDifferent }
    if (propre.fin <= date) return { id, statut: 'abrogée', texteDifferent }
    const prevue = suivantes[0]
    if (prevue || propre.fin < LEGI_OPEN_END) {
      return { id, statut: 'changement prévu', successeur: prevue, texteDifferent }
    }
    return { id, statut: 'en vigueur', texteDifferent }
  })
}

/** Lit une archive et met à jour les suivis. */
export async function releverArchive(chemin: string, cites: Set<string>, suivis: Map<string, Suivi>) {
  const tar = extract()
  const fini = pipeline(createReadStream(chemin), createGunzip(), tar)
  void fini.catch(() => {})
  const suppressions: string[] = []
  for await (const entree of tar) {
    const nom = entree.header.name
    const liste = /liste_suppression_legi[^/]*\.dat$/.test(nom)
    if (entree.header.type !== 'file' || !(liste || ARTICLE.test(nom))) {
      entree.resume()
      continue
    }
    const morceaux: Buffer[] = []
    for await (const morceau of entree) morceaux.push(Buffer.from(morceau as Uint8Array))
    const contenu = Buffer.concat(morceaux).toString('utf8')
    if (liste) suppressions.push(contenu)
    // Préfiltre : sans identifiant cité dans le fichier, inutile d’analyser le XML.
    else if (contenu.match(IDENTIFIANT)?.some((id) => cites.has(id)))
      noter(suivis, cites, lireDocument(contenu))
  }
  await fini
  for (const liste of suppressions) supprimer(suivis, liste)
}

/** Identifiants d’articles cités par les sources d’un dossier. */
export async function articlesCites(dossier: string): Promise<Set<string>> {
  const cites = new Set<string>()
  for await (const fichier of new Bun.Glob('**/*.{catala_fr,ts,json}').scan(dossier)) {
    if (fichier.includes('node_modules') || fichier.endsWith('.test.ts')) continue
    for (const [id] of (await Bun.file(join(dossier, fichier)).text()).matchAll(IDENTIFIANT)) cites.add(id)
  }
  return cites
}

export function rapport(constats: Constat[], date: string, archives: Archive[]) {
  const compte = (statut: Statut) => constats.filter((c) => c.statut === statut).length
  const nonVues = constats.filter((c) => c.statut === 'non vue').map((c) => c.id)
  const aRevoir = constats.filter(
    (c) => c.statut !== 'non vue' && (c.statut !== 'en vigueur' || c.texteDifferent),
  )
  return [
    `# Veille des textes cités au ${date}`,
    '',
    `${constats.length} versions citées, ${archives.length} archive(s), de ${archives[0]?.name} à ${archives.at(-1)?.name}.`,
    `En vigueur : ${compte('en vigueur')}. Remplacées : ${compte('remplacée')}. Non vues : ${compte('non vue')}.`,
    '',
    ...(aRevoir.length
      ? [
          '| Version citée | Statut | Version suivante | Depuis le | Texte différent |',
          '| --- | --- | --- | --- | --- |',
          ...aRevoir.map(
            (c) =>
              `| ${c.id} | ${c.statut} | ${c.successeur?.id ?? ''} | ${c.successeur?.debut ?? ''} | ${c.texteDifferent ? 'oui' : ''} |`,
          ),
        ]
      : ['Aucune des versions vues n’est à revoir.']),
    '',
    ...(nonVues.length ? [`Non vues, donc non vérifiées : ${nonVues.join(', ')}.`, ''] : []),
  ].join('\n')
}

/** Faux dès qu’un texte cité n’est plus le bon à la date demandée. « Non vue » n’est pas un échec. */
export const aJour = (constats: Constat[]) =>
  constats.every(
    (c) => !c.texteDifferent && !['remplacée', 'abrogée', 'supprimée'].includes(c.statut as string),
  )

const usage =
  'bun packages/ingest/src/veille.ts [--dossier packages/sociofiscal] [--date AAAA-MM-JJ] [--depuis AAAAMMJJ-HHMMSS] [--archive <chemin>]…'

async function main() {
  const { values } = parseArgs({
    options: {
      dossier: { type: 'string', default: 'packages/sociofiscal' },
      date: { type: 'string', default: new Date().toISOString().slice(0, 10) },
      depuis: { type: 'string' },
      archive: { type: 'string', multiple: true },
    },
  })
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.date)) throw new Error(usage)
  let plan: Archive[]
  if (values.archive) {
    plan = values.archive.map((path) => ({ ...archiveFromName(path), path }))
  } else {
    const toutes = await listArchives()
    const globale = toutes.findLast((a) => a.kind === 'global')
    if (!globale) throw new Error('Aucune archive globale au catalogue DILA.')
    const { depuis } = values
    // Sans point de départ : tout le droit, puis ses mises à jour. Sinon, les seules mises à jour postérieures.
    plan = depuis
      ? toutes.filter((a) => a.kind === 'increment' && a.stamp > depuis)
      : toutes.filter((a) => a === globale || (a.kind === 'increment' && a.stamp > globale.stamp))
  }
  plan.sort((a, b) => a.stamp.localeCompare(b.stamp))

  const cites = await articlesCites(values.dossier)
  const suivis = new Map<string, Suivi>()
  for (const archive of plan) {
    console.error(`Lecture de ${archive.name}`)
    await releverArchive((await openArchive(archive)).path, cites, suivis)
  }
  const fichier = Bun.file(join(values.dossier, 'src/textes-legi.json'))
  const textes: Record<string, string> = {}
  if (await fichier.exists()) {
    for (const [id, { texte }] of Object.entries((await fichier.json()) as Record<string, { texte: string }>))
      textes[id] = texte
  }
  const constats = constater(suivis, cites, values.date, textes)
  console.log(rapport(constats, values.date, plan))
  if (!aJour(constats)) process.exitCode = 1
}

if (import.meta.main) await main()
