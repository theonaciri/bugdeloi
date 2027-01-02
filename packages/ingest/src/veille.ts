/**
 * Veille des textes cités : les versions d’articles que cite un paquet sont-elles toujours en vigueur ? Lit les
 * archives LEGI de la DILA, codes et arrêtés confondus, sans base de données.
 *
 * Chaque article LEGI porte la liste de ses versions. Une version est en vigueur selon la règle du dépôt
 * (`isInForce`) ; elle est remplacée quand une version postérieure de la même liste l’est à sa place. La veille ne dit
 * rien d’un article qu’elle n’a pas rencontré : « non vu » n’est pas « à jour », et un relevé partiel le dit.
 */
import { createReadStream } from 'node:fs'
import { join } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { parseArgs } from 'node:util'
import { createGunzip } from 'node:zlib'
import { isInForce, LEGI_OPEN_END, NEVER_IN_FORCE_ETATS, normalizeLegalText } from '@bugdeloi/core'
import { SaxesParser } from 'saxes'
import { extract } from 'tar-stream'
import { type Archive, archiveFromName, listArchives, openArchive } from './archive.ts'
import { parseDate } from './xml.ts'

export type Version = { id: string; debut: string; fin: string; etat: string }
export type DocumentArticle = Version & { num: string; versions: Version[]; texte: string }
/** Ce que la veille sait d’une version citée : ses versions sœurs, elle comprise. */
export type Suivi = { versions: Map<string, Version>; texte?: string; supprimee?: boolean }

export type Statut =
  | 'en vigueur'
  | 'changement prévu'
  | 'remplacée'
  | 'abrogée'
  | 'sans application'
  | 'pas encore en vigueur'
  | 'supprimée'
  | 'non vue'
/** « non lu » : la version n’est connue que par la liste d’une sœur, son texte n’a donc pas été comparé. */
export type Texte = 'concordant' | 'différent' | 'non lu' | 'sans citation'
export type Constat = {
  id: string
  statut: Statut
  /** Version en vigueur à la date demandée, ou prochaine version prévue. */
  successeur?: Version
  texte: Texte
}

const ARTICLE = /\/article\/LEGI\/ARTI\/.*\/(LEGIARTI\d{12})\.xml$/
const IDENTIFIANT = /LEGIARTI\d{12}/g

/** Fermetures qui séparent deux textes ; les balises de mise en forme (`sup`, `i`) n’en séparent aucun. */
const FIN_DE_BLOC = /<\/(?:td|th|tr|caption|table|li|div|h[1-6])\s*>/gi

export function lireDocument(xml: string): DocumentArticle {
  const parser = new SaxesParser()
  const pile: string[] = []
  const champs: Record<string, string> = {}
  const versions: Version[] = []
  let etatVersion = ''
  let debutContenu: number | undefined
  let contenu = ''
  parser.on('error', (erreur) => {
    throw erreur
  })
  parser.on('opentag', (balise) => {
    pile.push(balise.name)
    const attributs = balise.attributes as Record<string, string>
    if (balise.name === 'CONTENU' && pile.at(-2) === 'BLOC_TEXTUEL') debutContenu = parser.position
    if (balise.name === 'VERSION') etatVersion = attributs.etat ?? ''
    if (balise.name !== 'LIEN_ART' || !pile.includes('VERSIONS')) return
    const { id, debut, fin, etat } = attributs
    // L’état est porté par VERSION ; LIEN_ART le répète dans les archives récentes.
    if (id && debut && fin) versions.push({ id, debut, fin, etat: etat || etatVersion })
  })
  parser.on('closetag', (balise) => {
    if (balise.name === 'CONTENU' && pile.at(-2) === 'BLOC_TEXTUEL' && debutContenu !== undefined) {
      contenu = balise.isSelfClosing
        ? ''
        : xml.slice(debutContenu, xml.lastIndexOf('</', parser.position - 1))
      debutContenu = undefined
    }
    pile.pop()
  })
  const lire = (valeur: string) => {
    const nom = pile.at(-1) ?? ''
    if (['ID', 'NUM', 'ETAT', 'DATE_DEBUT', 'DATE_FIN'].includes(nom))
      champs[nom] = (champs[nom] ?? '') + valeur
  }
  parser.on('text', lire)
  parser.on('cdata', lire)
  parser.write(xml).close()
  const { ID: id, NUM: num = '', ETAT: etat = '', DATE_DEBUT: debut, DATE_FIN: fin } = champs
  if (!id || !debut || !fin) throw new Error(`Article LEGI incomplet : ${id ?? 'sans identifiant'}`)
  // Le canonique de l’ingestion colle les cellules d’un tableau compact ; il reste tel quel pour ses empreintes.
  const texte = normalizeLegalText(contenu.replace(FIN_DE_BLOC, '$& '))
  return { id, num, etat, debut, fin, versions, texte }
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

/** Liste de suppression de la DILA : un chemin par ligne. Une version citée y reste marquée, même jamais lue. */
export function supprimer(suivis: Map<string, Suivi>, cites: Set<string>, liste: string) {
  for (const [id] of liste.matchAll(IDENTIFIANT)) {
    if (cites.has(id)) {
      const suivi = suivis.get(id) ?? { versions: new Map<string, Version>() }
      suivi.supprimee = true
      suivis.set(id, suivi)
    }
    for (const [cite, suivi] of suivis) if (cite !== id) suivi.versions.delete(id)
  }
}

export function constater(
  suivis: Map<string, Suivi>,
  cites: Set<string>,
  date: string,
  textes: Record<string, string> = {},
): Constat[] {
  const appliquee = (v: Version) => isInForce({ etat: v.etat, dateDebut: v.debut, dateFin: v.fin }, date)
  const morte = (v: Version) => (NEVER_IN_FORCE_ETATS as readonly string[]).includes(v.etat)
  return [...cites].sort().map((id): Constat => {
    const suivi = suivis.get(id)
    const cite = textes[id]
    const texte: Texte =
      cite === undefined
        ? 'sans citation'
        : suivi?.texte === undefined
          ? 'non lu'
          : normalizeLegalText(cite) === normalizeLegalText(suivi.texte)
            ? 'concordant'
            : 'différent'
    if (suivi?.supprimee) return { id, statut: 'supprimée', texte }
    const propre = suivi?.versions.get(id)
    if (!suivi || !propre) return { id, statut: 'non vue', texte }
    // Les liens vers le Journal officiel et les versions mortes avant d’exister ne succèdent à rien.
    const suivantes = [...suivi.versions.values()]
      .filter(
        (v) =>
          v.id !== id &&
          v.id.startsWith('LEGIARTI') &&
          v.debut !== LEGI_OPEN_END &&
          v.debut > propre.debut &&
          !morte(v),
      )
      .sort((a, b) => a.debut.localeCompare(b.debut))
    if (morte(propre)) return { id, statut: 'sans application', texte }
    if (date < propre.debut) return { id, statut: 'pas encore en vigueur', texte }
    const remplacante = suivantes.findLast(appliquee)
    if (remplacante) return { id, statut: 'remplacée', successeur: remplacante, texte }
    if (!appliquee(propre)) {
      return { id, statut: propre.fin <= date ? 'abrogée' : 'sans application', texte }
    }
    const prevue = suivantes.find((v) => v.debut > date)
    if (prevue || propre.fin < LEGI_OPEN_END) {
      return { id, statut: 'changement prévu', successeur: prevue, texte }
    }
    return { id, statut: 'en vigueur', texte }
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
  for (const liste of suppressions) supprimer(suivis, cites, liste)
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

const FAUTIFS: Statut[] = ['remplacée', 'abrogée', 'sans application', 'pas encore en vigueur', 'supprimée']
const fautif = (c: Constat) => FAUTIFS.includes(c.statut) || c.texte === 'différent'
const incomplet = (c: Constat) => c.statut === 'non vue' || c.texte === 'non lu'

/** 1 : un texte cité n’est pas le bon à cette date. 2 : rien de tel, mais le relevé est partiel. 0 : tout est vu. */
export function codeDeSortie(constats: Constat[]): 0 | 1 | 2 {
  if (constats.some(fautif)) return 1
  return constats.length === 0 || constats.some(incomplet) ? 2 : 0
}

export function rapport(constats: Constat[], date: string, archives: Archive[]) {
  const compte = (statut: Statut) => constats.filter((c) => c.statut === statut).length
  const nonVues = constats.filter((c) => c.statut === 'non vue').map((c) => c.id)
  const nonLus = constats.filter((c) => c.statut !== 'non vue' && c.texte === 'non lu').map((c) => c.id)
  const compares = constats.filter((c) => c.texte === 'concordant' || c.texte === 'différent').length
  const aRevoir = constats.filter((c) => fautif(c) || c.statut === 'changement prévu')
  return [
    `# Veille des textes cités au ${date}`,
    '',
    `${constats.length} versions citées, ${archives.length} archive(s), de ${archives[0]?.name} à ${archives.at(-1)?.name}.`,
    `En vigueur : ${compte('en vigueur')}. Remplacées : ${compte('remplacée')}. Non vues : ${nonVues.length}. Textes comparés : ${compares}.`,
    ...(constats.length === 0 || constats.some(incomplet) ? ['**Relevé partiel.**'] : []),
    '',
    ...(aRevoir.length
      ? [
          '| Version citée | Statut | Version suivante | Depuis le | Texte |',
          '| --- | --- | --- | --- | --- |',
          ...aRevoir.map(
            (c) =>
              `| ${c.id} | ${c.statut} | ${c.successeur?.id ?? ''} | ${c.successeur?.debut ?? ''} | ${c.texte} |`,
          ),
        ]
      : ['Aucune des versions vues n’est à revoir.']),
    '',
    ...(nonVues.length ? [`Non vues, donc non vérifiées : ${nonVues.join(', ')}.`, ''] : []),
    ...(nonLus.length ? [`Texte non lu, donc non comparé : ${nonLus.join(', ')}.`, ''] : []),
  ].join('\n')
}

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
  // Refuse aussi les jours qui n’existent pas, comme le 31 février.
  if (!parseDate(values.date)) throw new Error(usage)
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
  process.exitCode = codeDeSortie(constats)
}

if (import.meta.main) await main()
