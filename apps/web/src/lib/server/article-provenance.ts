/** Attribution d'une contribution au corpus effectivement publié, jamais au dernier porteur d'un bail. */
import { existsSync, readdirSync, readFileSync, realpathSync } from 'node:fs'
import { join, sep } from 'node:path'
import { LEGIARTI_RE, normalizeLegalText, sha256Hex } from '@bugdeloi/core/legi'
import { articleStatus, type Db, legalArticle, workSubmission } from '@bugdeloi/db'
import { and, asc, eq, inArray } from 'drizzle-orm'
import { MODEL_PATTERN } from '#lib/agent-stats.ts'
import { latestAnalysisFilenames } from './analyses.ts'
import { db } from './db.ts'
import { resolveCorpusRoot } from './interfaces.ts'

export interface ArticleContributor {
  taskId: string
  role: 'analyst' | 'translate'
  handle: string
  /** La famille et le modèle sont déclarés, pas attestés par un fournisseur. */
  family: string | null
  model: string | null
  /** Horodatages du dépôt de l'auteur du programme/fiche, pas ceux de la seconde lecture. */
  submittedAt: string
  startedAt: string
  integratedAt: string | null
  completed: true
  /** Un pseudo externe est déclaré publiquement, mais ne désigne pas nécessairement un compte GitHub. */
  source: 'guichet' | 'externe'
  linked: boolean
}

interface Version {
  id: string
  textSha256: string
  dateDebut: string | null
  dateFin: string | null
}

type Role = ArticleContributor['role']

interface Publication {
  role: Role
  path: string
  content: string
  taskIds: string[]
}

/** Un historique local peut être incomplet : aucune attribution ne doit se fonder sur un rapprochement approximatif. */
type Depot = Pick<
  typeof workSubmission.$inferSelect,
  | 'id'
  | 'taskId'
  | 'node'
  | 'role'
  | 'textSha256'
  | 'handle'
  | 'family'
  | 'model'
  | 'step'
  | 'status'
  | 'form'
  | 'path'
  | 'content'
  | 'startedAt'
  | 'createdAt'
  | 'reviewerFamily'
  | 'reviewerModel'
  | 'integratedAt'
>

// Même règle de comparaison que l'intégrateur ; un CR seul ne devient pas un blanc insignifiant.
const normaliser = (t: string) => t.replace(/\r\n/g, '\n').trim()
const identite = (a: Depot, b: Depot) => a.handle === b.handle && a.family === b.family && a.model === b.model
const finConnue = (v: Version) => (v.dateFin && !v.dateFin.startsWith('2999') ? v.dateFin : null)

/** Seul le format produit par blocTest est reconnu comme essais sans modification du programme. */
function blocEssais(bloc: string): boolean {
  const lignes = bloc
    .split('\n')
    .filter((l) => l.trim() && !/^\s*#(?!\[)/.test(l))
    .map((l) => l.trimEnd())
  let i = 0
  while (i < lignes.length) {
    if (lignes[i++] !== '#[test]') return false
    const nom = /^déclaration champ d'application (Test[^\s:]+):$/.exec(lignes[i++] ?? '')?.[1]
    if (!nom || !/^ {2}cas champ d'application [^\s:]+$/.test(lignes[i++] ?? '')) return false
    if (lignes[i++] !== `champ d'application ${nom}:`) return false
    const debut = i
    while (i < lignes.length && lignes[i] !== '#[test]') {
      // Le générateur produit exclusivement ces définitions d'entrées et assertions de résultats.
      // Toute déclaration ou définition supplémentaire (même après un test) est ambiguë.
      if (
        !/^ {2}(définition cas\.[^\s]+ égal à .+|assertion \(cas\.[^\s]+ = \(.+\)\))$/.test(lignes[i++] ?? '')
      )
        return false
    }
    if (i === debut) return false
  }
  return lignes.length > 0
}

/** Le guichet assemble le programme et ses tests dans des blocs séparés ; un autre bloc de code impose l'abstention. */
export function programmePublie(texte: string): string | null {
  const normalise = normaliser(texte)
  const blocs = [...normalise.matchAll(/^\x60\x60\x60catala[ \t]*\n([\s\S]*?)^\x60\x60\x60[ \t]*$/gm)]
  const bloc = blocs[0]?.[1]
  // Ancien format où le premier bloc mélange programme et tests, ou fences inconnus/incomplets : pas d'inférence.
  if (
    !bloc ||
    /^\s*#\[test\]/m.test(bloc) ||
    (normalise.match(/^[ \t]*\x60\x60\x60/gm)?.length ?? 0) !== blocs.length * 2 ||
    !blocs.slice(1).every((b) => blocEssais(b[1] ?? ''))
  )
    return null
  return bloc
    .split('\n')
    .filter((l) => l.trim() && !/^\s*#(?!\[)/.test(l))
    .map((l) => l.trimEnd())
    .join('\n')
}

const memeProgramme = (a: Depot, b: Depot) => {
  const p = programmePublie(a.content)
  return p !== null && p === programmePublie(b.content)
}

/** La version publiée doit porter la citation précise et les dates exactes, selon le format du guichet. */
export function traductionVersion(
  content: string,
  v: Version,
): { interfaceName: string; taskIds: string[] } | null {
  if (!v.dateDebut) return null
  const texte = normaliser(content)
  const entete =
    /^#### Article [^|\n]+\|(LEGIARTI\d{12})\s*\n\n([^\n]+)\n\nInterface `([^\x60\n]+@v\d+)`\. Version applicable à compter du (\d{4}-\d{2}-\d{2})(, jusqu'au (\d{4}-\d{2}-\d{2})|, sans date de fin connue)\./.exec(
      texte,
    )
  if (!entete || entete[1] !== v.id || entete[4] !== v.dateDebut || (entete[6] ?? null) !== finConnue(v))
    return null
  if (sha256Hex(normalizeLegalText(entete[2] ?? '')) !== v.textSha256) return null
  const interfaceName = entete[3] ?? ''
  const version = /@v(\d+)$/.exec(interfaceName)?.[1]
  if (!version) return null
  return { interfaceName, taskIds: [`translate-${v.id}-v${version}`] }
}

function analyseVersion(content: string, path: string, v: Version): string[] {
  if (!v.dateDebut) return []
  const texte = normaliser(content)
  const entete =
    /^Source \[LEGI (LEGIARTI\d{12})\]\([^\n]+\), version applicable du (\d{4}-\d{2}-\d{2}) \((jusqu'au (\d{4}-\d{2}-\d{2})|sans date de fin connue)\)\.$/m.exec(
      texte,
    )
  const hash = /^Empreinte normalisée SHA-256 `([a-f0-9]{64})`\.$/m.exec(texte)?.[1]
  if (
    !entete ||
    entete[1] !== v.id ||
    entete[2] !== v.dateDebut ||
    (entete[4] ?? null) !== finConnue(v) ||
    hash !== v.textSha256
  )
    return []
  const quote = /^> ([^\n]+)$/m.exec(texte)?.[1]
  if (!quote || sha256Hex(normalizeLegalText(quote)) !== v.textSha256) return []
  const version = /\.v(\d+)\.md$/.exec(path)?.[1] ?? '1'
  return version === '1' ? [`analyst-${v.id}`, `analyst-${v.id}-v1`] : [`analyst-${v.id}-v${version}`]
}

/** Path persistant du corpus, contrôlé par la promotion ou dérivé du nom de la dernière fiche publiée. */
function fichierPublie(path: string): string | null {
  if (
    !path.startsWith('corpus/') ||
    !/^[a-zA-Z0-9/._-]+$/.test(path) ||
    path.split('/').some((p) => p === '.' || p === '..' || !p)
  )
    return null
  const racine = resolveCorpusRoot()
  const file = racine ? join(racine, path.slice('corpus/'.length)) : ''
  if (!racine || !file || !existsSync(file)) return null
  const reel = realpathSync(file)
  return reel.startsWith(realpathSync(racine) + sep) ? readFileSync(reel, 'utf8') : null
}

let fiches: Map<string, string> | null = null
function cheminFiche(id: string): string | undefined {
  if (!fiches) {
    const racine = resolveCorpusRoot()
    const dir = racine ? join(racine, 'analyses') : ''
    fiches = new Map(
      dir && existsSync(dir)
        ? latestAnalysisFilenames(readdirSync(dir)).map((f) => [f.id, `corpus/analyses/${f.filename}`])
        : [],
    )
  }
  return fiches.get(id)
}

function publication(v: Version, evidence: unknown, translated: boolean): Publication[] {
  const result: Publication[] = []
  const fiche = cheminFiche(v.id)
  if (fiche) {
    const content = fichierPublie(fiche)
    const taskIds = content ? analyseVersion(content, fiche, v) : []
    if (content && taskIds.length) result.push({ role: 'analyst', path: fiche, content, taskIds })
  }
  const path =
    evidence && typeof evidence === 'object'
      ? (evidence as { corpus?: { file?: unknown } }).corpus?.file
      : null
  if (translated && typeof path === 'string' && path.endsWith('.catala_fr')) {
    const content = fichierPublie(path)
    const parsed = content ? traductionVersion(content, v) : null
    if (content && parsed) result.push({ role: 'translate', path, content, taskIds: parsed.taskIds })
  }
  return result
}

/**
 * Retrouve le dépôt où cette personne a réellement écrit le programme. Les copies d'approbation
 * conservent famille/modèle/auteur dans la ligne, mais la session et les dates sont celles du testeur.
 * Si la chaîne est incomplète, elle ne permet pas d'attribuer le dernier programme à quelqu'un.
 */
function auteurProgramme(rows: Depot[], final: Depot, v: Version): Depot | null {
  // Les corrections successives peuvent rester dans la même version. Parcours strictement décroissant,
  // sans récurrence non bornée ni saut d'un dépôt intermédiaire d'une autre reprise.
  let index = rows.indexOf(final)
  while (index >= 0) {
    const courant = rows[index]
    if (!courant || !traductionVersion(courant.content, v)?.taskIds.includes(courant.taskId)) return null
    const precedent = rows[index - 1]
    if (courant.step === 'traduction') return programmePublie(courant.content) ? courant : null
    if (courant.step === 'approbation') {
      if (
        !courant.reviewerFamily ||
        !courant.reviewerModel ||
        precedent?.step !== 'traduction' ||
        !identite(courant, precedent) ||
        !memeProgramme(courant, precedent)
      )
        return null
      index--
      continue
    }
    if (courant.step === 'arbitrage') {
      const initial = rows[index - 2]
      if (
        precedent?.step !== 'tests' ||
        initial?.step !== 'traduction' ||
        !memeProgramme(precedent, initial) ||
        !programmePublie(courant.content) ||
        !traductionVersion(precedent.content, v)?.taskIds.includes(precedent.taskId) ||
        !traductionVersion(initial.content, v)?.taskIds.includes(initial.taskId)
      )
        return null
      if (!memeProgramme(courant, initial)) return courant
      index -= 2
      continue
    }
    if (courant.step === 'correction') {
      // Une reprise peut partir du dernier refus ou d'un programme intégré. Sans trace de ce point de départ,
      // impossible de savoir s'il s'agit d'une modification des règles ou seulement de leurs tests.
      if (
        !precedent ||
        !['refusee', 'integree'].includes(precedent.status) ||
        !programmePublie(precedent.content) ||
        !programmePublie(courant.content) ||
        !traductionVersion(precedent.content, v)?.taskIds.includes(precedent.taskId)
      )
        return null
      if (!memeProgramme(courant, precedent)) return courant
      index--
      continue
    }
    return null
  }
  return null
}

function auteurFiche(rows: Depot[], final: Depot, v: Version): Depot | null {
  if (!analyseVersion(final.content, final.path, v).includes(final.taskId)) return null
  if (final.step === 'approbation') {
    const precedent = rows[rows.indexOf(final) - 1]
    if (
      !precedent ||
      !final.reviewerFamily ||
      !final.reviewerModel ||
      precedent.step === 'approbation' ||
      !identite(final, precedent) ||
      JSON.stringify(precedent.form) !== JSON.stringify(final.form)
    )
      return null
    return auteurFiche(rows, precedent, v)
  }
  return final.step &&
    ['lecture', 'seconde_lecture', 'revision', 'critique', 'correction', 'arbitrage'].includes(final.step)
    ? final
    : null
}

function contribution(auteur: Depot, final: Depot, role: Role): ArticleContributor | null {
  const externe = auteur.handle.startsWith('api:')
  const handle = externe ? auteur.handle.slice('api:'.length) : auteur.handle
  if (!/^(?=.{1,39}$)[a-z0-9]+(?:-[a-z0-9]+)*$/i.test(handle)) return null
  return {
    taskId: final.taskId,
    role,
    handle,
    family: externe ? null : auteur.family,
    model: externe || !MODEL_PATTERN.test(auteur.model) || auteur.model === 'inconnu' ? null : auteur.model,
    submittedAt: auteur.createdAt.toISOString(),
    startedAt: auteur.startedAt.toISOString(),
    integratedAt: final.integratedAt?.toISOString() ?? null,
    source: externe ? 'externe' : 'guichet',
    linked: !externe && handle.toLowerCase() !== 'anonymous',
    completed: true,
  }
}

/** L'égalité de fichier intégré est obligatoire ; un texte retenu/en PR ou une traduction voisine ne suffit pas. */
export function attributionPubliee(
  v: Version,
  publie: Publication,
  depots: Depot[],
): ArticleContributor | null {
  if (
    publie.role === 'translate'
      ? !traductionVersion(publie.content, v)
      : !analyseVersion(publie.content, publie.path, v).length
  )
    return null
  const tous = depots.filter(
    (d) =>
      d.role === publie.role &&
      d.node === v.id &&
      d.textSha256 === v.textSha256 &&
      d.path === publie.path &&
      publie.taskIds.includes(d.taskId),
  )
  const finals = tous.filter(
    (d) => d.status === 'integree' && normaliser(d.content) === normaliser(publie.content),
  )
  const attributions: ArticleContributor[] = []
  for (const final of finals) {
    const rows = tous.filter((d) => d.taskId === final.taskId).sort((a, b) => a.id - b.id)
    const auteur = publie.role === 'translate' ? auteurProgramme(rows, final, v) : auteurFiche(rows, final, v)
    const credit = auteur ? contribution(auteur, final, publie.role) : null
    if (!credit) return null
    attributions.push(credit)
  }
  // Deux intégrations identiques mais attribuées à des auteurs différents ne démontrent pas qui a écrit le programme.
  const premier = attributions[0]
  if (
    !premier ||
    attributions.some(
      (c) =>
        c.handle !== premier.handle ||
        c.source !== premier.source ||
        c.family !== premier.family ||
        c.model !== premier.model,
    )
  )
    return null
  return attributions.sort((a, b) => a.submittedAt.localeCompare(b.submittedAt))[0] ?? null
}

/**
 * Les seuls crédits du parcours N1/N2 public : dépôt intégré, version LEGI et fichier correspondant à la release.
 * Les tâches actives, déposées sans publication, les anciennes contributions CLI sans trace compatible restent
 * des données d'activité du guichet, jamais une origine publiée.
 */
export async function articleContributors(
  articleId: string,
  database: Db = db(),
  expected?: Version,
  expectedTranslation?: Pick<Publication, 'path' | 'content'>,
): Promise<ArticleContributor[]> {
  if (!LEGIARTI_RE.test(articleId)) return []
  return database.transaction(
    async (tx) => {
      const [v] = await tx
        .select({
          id: legalArticle.id,
          textSha256: legalArticle.textSha256,
          dateDebut: legalArticle.dateDebut,
          dateFin: legalArticle.dateFin,
          evidence: articleStatus.evidence,
          level: articleStatus.level,
        })
        .from(legalArticle)
        .leftJoin(articleStatus, eq(articleStatus.articleId, legalArticle.id))
        .where(eq(legalArticle.id, articleId))
      if (
        !v?.level ||
        v.level === 'N0' ||
        (expected &&
          (expected.id !== v.id ||
            expected.textSha256 !== v.textSha256 ||
            expected.dateDebut !== v.dateDebut ||
            expected.dateFin !== v.dateFin))
      )
        return []
      const fichiers = publication(v, v.evidence, v.level !== 'N1').filter(
        (f) =>
          f.role !== 'translate' ||
          !expectedTranslation ||
          (f.path === expectedTranslation.path &&
            normaliser(f.content) === normaliser(expectedTranslation.content)),
      )
      if (!fichiers.length) return []
      const depots = await tx
        .select({
          id: workSubmission.id,
          taskId: workSubmission.taskId,
          node: workSubmission.node,
          role: workSubmission.role,
          textSha256: workSubmission.textSha256,
          handle: workSubmission.handle,
          family: workSubmission.family,
          model: workSubmission.model,
          step: workSubmission.step,
          status: workSubmission.status,
          form: workSubmission.form,
          path: workSubmission.path,
          content: workSubmission.content,
          startedAt: workSubmission.startedAt,
          createdAt: workSubmission.createdAt,
          reviewerFamily: workSubmission.reviewerFamily,
          reviewerModel: workSubmission.reviewerModel,
          integratedAt: workSubmission.integratedAt,
        })
        .from(workSubmission)
        .where(
          and(
            eq(workSubmission.node, articleId),
            eq(workSubmission.textSha256, v.textSha256),
            inArray(
              workSubmission.taskId,
              fichiers.flatMap((f) => f.taskIds),
            ),
            inArray(
              workSubmission.path,
              fichiers.map((f) => f.path),
            ),
          ),
        )
        .orderBy(asc(workSubmission.id))
      return fichiers.flatMap((f) => {
        const c = attributionPubliee(v, f, depots)
        return c ? [c] : []
      })
    },
    { isolationLevel: 'repeatable read', accessMode: 'read only' },
  )
}

/** Un seul rôle de traduction : ni le dernier bail, ni le testeur aveugle. */
export const primaryTranslator = (credits: ArticleContributor[]) =>
  credits.find((c) => c.role === 'translate') ?? null
