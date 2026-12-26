/** Prévalidation sans bail, sans dépôt et sans accès aux lectures privées du train. */
import {
  type ArticleSource,
  controler,
  controlerClassement,
  decouper,
  type Erreur,
  lireAlerteContrat,
  lireFormulaire,
  relever,
  sansInterface,
} from '@bugdeloi/core/fiche'
import { LEGIARTI_RE, sha256Hex } from '@bugdeloi/core/legi'
import {
  accorder,
  controlerTraduction,
  formulaireTestPublie,
  lireTraduction,
  type TraductionForm,
  testsPerdus,
  testsPublies,
} from '@bugdeloi/core/traduction'
import type { Db } from '@bugdeloi/db'
import { compiledCorpusArticles, frozenInterfaces } from './interfaces.ts'
import { lireArticle } from './travail.ts'
import {
  type Contrat,
  compilerPrevalidation,
  contratDe,
  erreurDe,
  fichier,
  traductionPubliee,
} from './travail-traduction.ts'

type Role = 'classer' | 'analyser' | 'traduire' | 'tester'
const ROLES: Role[] = ['classer', 'analyser', 'traduire', 'tester']
const MAX_FORMULAIRE = 300 * 1024
const MAX_DIAGNOSTICS = 25
const MAX_TESTS = 50
const DEFAULT_TESTS = 20

/** Le brouillon ne prononce jamais de droit : uniquement une variante de donnée manquante, si déclarée.
 * Les résultats historiques sans cette variante ne sont pas inventés. Ce squelette n'est pas un dépôt.
 */
export function squelette(source: ArticleSource, contrat: Contrat) {
  const segments = decouper(source.html)
  const regles = contrat.declaration.resultats.flatMap((r) => {
    const bloc = contrat.declaration.types
      .split(/\n(?=déclaration )/)
      .find((b) => b.trimStart().startsWith(`déclaration énumération ${r.type}:\n`))
    const variantes = [...(bloc ?? '').matchAll(/^\s*-- ([\p{L}\p{N}_']*DonnéeManquante)\s*$/gmu)]
    const v = variantes.length === 1 ? variantes[0]?.[1] : undefined
    return v
      ? [
          {
            segments: segments[0] ? [segments[0].id] : [],
            sens: 'Brouillon technique, aucune réponse du droit.',
            code: `définition ${r.nom} égal à ${r.type}.${v}`,
          },
        ]
      : []
  })
  if (!regles.length || regles.length !== contrat.declaration.resultats.length) return null
  const form: TraductionForm = { internes: [], regles, tests: [] }
  return {
    programme: fichier(source, contrat, form),
    formulaire: form,
    avertissement:
      'Brouillon technique sans interprétation, sans tests et non déposable tel quel. Remplace chaque règle et établis les résultats attendus depuis le texte.',
  }
}

/** Clerk ne typechecke pas un fichier sans tests. Ce témoin force la compilation de tout le module,
 * mais n'évalue aucun droit ni aucune sortie du squelette. Il n'est jamais retourné comme cas juridique.
 */
const TEMOIN_TECHNIQUE = `
\`\`\`catala
#[test]
déclaration champ d'application TestSqueletteTechnique:
  résultat test_technique contenu booléen

champ d'application TestSqueletteTechnique:
  définition test_technique égal à vrai
  assertion test_technique
\`\`\`
`

type Vue = { etat: string; erreurs: Erreur[]; [k: string]: unknown }
const erreur = (code: string, message: string, etat = 'a_corriger'): Vue => ({
  etat,
  erreurs: [{ code, message }],
})
const objet = (v: unknown): v is Record<string, unknown> =>
  Boolean(v && typeof v === 'object' && !Array.isArray(v))

/** Borne globale et sans file : ne concurrence pas les dépôts. Aucune clé IP ni identité falsifiable.
 * La compilation a en plus sa propre place/cadence et passe par le sandbox commun.
 */
let validations = 0
let fenetre = 0
let simultanees = 0
export async function prevaliderTravail(database: Db, args: Record<string, unknown>): Promise<Vue> {
  const id = args.legiarti
  const role = args.role as Role
  if (typeof id !== 'string' || !LEGIARTI_RE.test(id) || !ROLES.includes(role))
    return erreur(
      'PREVALIDATION_PARAMETRES',
      'Indique le LEGIARTI exact et role : classer, analyser, traduire ou tester.',
    )
  if (args.compiler !== undefined && typeof args.compiler !== 'boolean')
    return erreur('PREVALIDATION_PARAMETRES', 'compiler est un booléen facultatif.')
  if (args.compiler === true && role !== 'traduire')
    return erreur(
      'PREVALIDATION_COMPILATION_INTERDITE',
      'Le testeur aveugle et le rédacteur N1 ne compilent pas ici ; aucun programme privé ne peut être sondé.',
    )
  const debut = args.debut_tests ?? 0
  const limite = args.limite_tests ?? DEFAULT_TESTS
  if (
    typeof debut !== 'number' ||
    !Number.isSafeInteger(debut) ||
    debut < 0 ||
    typeof limite !== 'number' ||
    !Number.isInteger(limite) ||
    limite < 1 ||
    limite > MAX_TESTS
  )
    return erreur(
      'PREVALIDATION_PARAMETRES',
      'debut_tests est un entier positif ou zéro ; limite_tests est compris entre 1 et 50.',
    )
  const form = args.formulaire
  if (form !== undefined && !objet(form))
    return erreur('PREVALIDATION_FORMULAIRE', 'Le formulaire doit être un objet JSON complet.')
  if (form !== undefined && Buffer.byteLength(JSON.stringify(form)) > MAX_FORMULAIRE)
    return erreur('PREVALIDATION_TAILLE', 'Le formulaire dépasse 300 Kio.')
  // On ne reçoit ni morceau privé à compléter, ni instruction de mutation.
  if (
    form &&
    objet(form) &&
    (['modifications', 'codes_lus', 'critiques', 'lire_partie'].some((k) => k in form) ||
      ('alerte_fiche' in form && role !== 'traduire' && role !== 'tester'))
  )
    return erreur(
      'PREVALIDATION_FORMULAIRE',
      'La prévalidation lit un formulaire complet seulement. Les critiques, modifications et lectures par parties se traitent avec le bail normal. Une alerte seule est prévalidable pour les rôles de traduction et de tests.',
    )
  const now = Date.now()
  if (now >= fenetre) {
    fenetre = now + 1_000
    validations = 0
  }
  if (simultanees >= 2 || validations >= 8)
    return erreur(
      'PREVALIDATION_OCCUPEE',
      'Prévalidation occupée. Réessaie plus tard ou dépose normalement.',
      'occupe',
    )
  validations++
  simultanees++
  try {
    return await verifier(database, id, role, form, args, debut, limite)
  } finally {
    simultanees--
  }
}

async function verifier(
  database: Db,
  id: string,
  role: Role,
  form: unknown,
  args: Record<string, unknown>,
  debut: number,
  limite: number,
): Promise<Vue> {
  let source: ArticleSource
  try {
    source = await database.transaction((tx) => lireArticle(tx, id), { accessMode: 'read only' })
  } catch (e) {
    if (e instanceof Error && e.message === `Article ${id} absent ou sans date`)
      return erreur('ARTICLE_ABSENT', 'Article non chargé ou sans date de version.', 'indisponible')
    throw e
  }
  if (sha256Hex(source.text) !== source.sha256)
    return erreur('TEXTE_INCOHERENT', 'Le texte chargé ne correspond pas à son empreinte.', 'indisponible')
  const segments = decouper(source.html)
  const mesures = relever(segments)
  const trad = role === 'traduire' || role === 'tester'
  const contrat = trad ? contratDe(id) : null
  if (trad && (!contrat || frozenInterfaces().get(id)?.hash !== source.sha256))
    return erreur(
      'FICHE_INDISPONIBLE',
      'Aucune interface figée concordant avec le texte chargé.',
      'indisponible',
    )
  const version = { texte: source.sha256, ...(contrat ? { fiche: contrat.empreinte } : {}) }
  const base = {
    legiarti: id,
    version,
    dateDebut: source.dateDebut,
    dateFin: source.dateFin,
    sans_bail: true,
  }
  if (
    args.version !== undefined &&
    (!objet(args.version) ||
      args.version.texte !== version.texte ||
      (contrat && args.version.fiche !== version.fiche))
  )
    return {
      ...base,
      ...erreur(
        'CONTRAT_CHANGE',
        'Le texte ou la fiche ne correspond pas à la version envoyée.',
        'contrat_change',
      ),
    }
  const publie = role === 'traduire' ? compiledCorpusArticles().get(id)?.file : undefined
  const tests = publie ? testsPublies(traductionPubliee(publie)) : []
  if (form === undefined) {
    const modele = role === 'traduire' && contrat && debut === 0 ? squelette(source, contrat) : null
    const pages: {
      nom: string
      sens: string
      code: string | null
      formulaire: ReturnType<typeof formulaireTestPublie>
    }[] = []
    const budget = 64 * 1024
    let taille = 0
    for (const t of tests.slice(debut, debut + limite)) {
      const form = formulaireTestPublie(t)
      // Pas de double copie : JSON quand la syntaxe est reconnue, code brut sinon.
      const vue = { nom: t.nom, sens: t.sens, code: form ? null : t.code, formulaire: form }
      const bytes = Buffer.byteLength(JSON.stringify(vue))
      if (pages.length && taille + bytes > budget) break
      taille += bytes
      // Un unique très grand cas reste consultable dans le fichier public, sans tronquer son expression.
      pages.push(bytes <= 240 * 1024 ? vue : { nom: t.nom, sens: t.sens, code: null, formulaire: null })
    }
    const prochain = debut + pages.length < tests.length ? debut + pages.length : null
    const compile =
      args.compiler === true && modele
        ? await compilerPrevalidation(modele.programme + TEMOIN_TECHNIQUE)
        : undefined
    return {
      ...base,
      etat: 'materiel',
      erreurs: compile && !compile.ok ? [erreurDe(compile)] : [],
      ...(contrat ? { interface: contrat.declaration, squelette: modele } : {}),
      tests_existants: pages,
      total_tests_existants: tests.length,
      prochain_debut_tests: prochain,
      ...(publie ? { fichier_public: `corpus/${publie}` } : {}),
      note: 'Les tests repris en JSON ne portent pas leurs mesures : rattache chaque borne au texte. Un code seul (formulaire null) doit être transcrit manuellement ; si les deux sont null, lis le fichier public. Reprends prochain_debut_tests s’il est donné. Aucun programme ni test en cours n’est exposé.',
      compilation:
        compile === null
          ? 'occupee'
          : compile?.ok
            ? 'squelette_compile_témoin_technique_seul'
            : compile
              ? 'echec_squelette'
              : args.compiler === true
                ? 'squelette_indisponible'
                : 'non_demandee',
    }
  }
  let erreurs: Erreur[]
  let traduction: TraductionForm | undefined
  if (contrat) {
    const alerte = lireAlerteContrat(form, segments, source, contrat.empreinte, contrat.declaration)
    if (alerte.etat === 'invalide')
      return { ...base, etat: 'a_corriger', erreurs: [alerte.erreur], compilation: 'non_executee' }
    if (alerte.etat === 'valide')
      return {
        ...base,
        etat: 'alerte_recevable',
        erreurs: [],
        compilation: 'non_executee',
        note: 'Structure et citation contrôlées ; aucune conclusion juridique validée et aucun signalement enregistré.',
      }
    traduction = accorder(lireTraduction(form), contrat.declaration)
    erreurs = [
      ...controlerTraduction(traduction, contrat.declaration, segments, mesures, role === 'tester', source),
      ...(role === 'traduire' ? testsPerdus(traduction, tests) : []),
    ]
  } else {
    const analyse = lireFormulaire(form)
    if (role === 'classer') {
      const tri = lireFormulaire({
        segments: analyse.segments,
        mesures: analyse.mesures,
        confirmations: analyse.confirmations,
        effets: analyse.effets,
        exemples: analyse.exemples,
      })
      const doubles = [tri.segments, tri.mesures].flatMap((l) =>
        l.map((e) => e.id).filter((id, i, tous) => tous.indexOf(id) !== i),
      )
      erreurs = doubles.length
        ? [
            {
              code: 'ELEMENT_DOUBLE',
              message: `Garde une seule ligne pour ${[...new Set(doubles)].join(', ')}.`,
            },
          ]
        : (sansInterface(tri) ? controler : controlerClassement)(tri, segments, mesures)
    } else erreurs = controler(analyse, segments, mesures)
  }
  if (erreurs.length)
    return {
      ...base,
      etat: 'a_corriger',
      erreurs: erreurs.slice(0, MAX_DIAGNOSTICS),
      total_erreurs: erreurs.length,
      compilation: 'non_executee',
    }
  if (args.compiler === true && traduction && contrat) {
    const compile = await compilerPrevalidation(fichier(source, contrat, traduction))
    if (!compile)
      return {
        ...base,
        ...erreur(
          'PREVALIDATION_OCCUPEE',
          'Contrôles statiques passés ; compilation à sec occupée, réessaie plus tard.',
          'occupe',
        ),
        compilation: 'non_executee',
      }
    if (!compile.ok)
      return { ...base, etat: 'a_corriger', erreurs: [erreurDe(compile)], compilation: 'echec' }
    return {
      ...base,
      etat: 'valide_compile',
      erreurs: [],
      compilation: 'reussie',
      note: 'Contrôles du formulaire et sandbox passés. Aucun dépôt ni validation indépendante.',
    }
  }
  return {
    ...base,
    etat: 'valide_statique',
    erreurs: [],
    compilation: 'non_executee',
    note: 'Contrôles du formulaire passés, hors contrôles propres à ton bail (critique, arbitrage, tests privés conservés). Dépose normalement ensuite.',
  }
}
