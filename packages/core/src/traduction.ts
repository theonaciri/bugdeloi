/**
 * Traduction Catala par formulaire. L'agent écrit les règles et les tests ; ce module assemble le fichier : titre,
 * texte officiel, interface recopiée de la fiche, borne de version, citations et champs de test. Une citation ou
 * une déclaration inexacte devient impossible. Le sens des règles reste jugé par la compilation, par les tests
 * d'un second agent qui n'a pas vu le code, puis par la relecture.
 */
import {
  comparaisons,
  type Erreur,
  type Mesure,
  nombres,
  nomType,
  nomVariable,
  type Segment,
  valeurChiffree,
} from './fiche.ts'
import { extraireInvariants, invariantsManquants, messageInvariant } from './invariants.ts'
import { LEGI_OPEN_END, sha256Hex } from './legi.ts'

export interface Declaration {
  /** Bloc de déclaration figé par la fiche, sans son champ d'application. */
  types: string
  scope: string
  entrees: { nom: string; type: string }[]
  resultats: { nom: string; type: string }[]
  /** Lignes d'origine du champ d'application : elles sont recopiées telles quelles. */
  champ: string[]
}

export interface TestForm {
  nom: string
  sens: string
  mesures: string[]
  entrees: Record<string, string>
  resultats: Record<string, string>
}
export interface TraductionForm {
  assertions?: { condition: string; citation: string }[]
  internes: { nom: string; type: string }[]
  regles: { segments: string[]; sens: string; code: string }[]
  tests: TestForm[]
}

/** Lit le bloc ```catala d'une fiche. `null` si la fiche n'en déclare pas exactement un champ d'application. */
export function lireDeclaration(bloc: string): Declaration | null {
  const lignes = bloc.replace(/\r/g, '').split('\n')
  const debut = lignes.findIndex((l) => /^déclaration\s+champ d'application\s+/.test(l))
  if (debut < 0) return null
  const scope = /^déclaration\s+champ d'application\s+([\p{L}\p{N}_']+)\s*:/u.exec(lignes[debut] ?? '')?.[1]
  if (!scope) return null
  let fin = debut + 1
  while (fin < lignes.length && !/^\S/.test(lignes[fin] ?? '')) fin++
  if (lignes.slice(fin).some((l) => /^déclaration\s+champ d'application/.test(l))) return null
  const champ = lignes.slice(debut, fin)
  while (champ.at(-1)?.trim() === '') champ.pop()
  const lire = (mot: string) =>
    champ.flatMap((l) => {
      const m = new RegExp(`^\\s+${mot}\\s+(\\S+)\\s+contenu\\s+([^#]+)`, 'u').exec(l)
      return m?.[1] && m[2] ? [{ nom: m[1], type: m[2].trim() }] : []
    })
  return {
    types: [...lignes.slice(0, debut), ...lignes.slice(fin)].join('\n').trim(),
    scope,
    entrees: lire('entrée'),
    resultats: lire('résultat'),
    champ,
  }
}

// ─── Lecture du formulaire ──────────────────────────────────────────────────────────────────────

const objet = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {}
const liste = (v: unknown): unknown[] =>
  Array.isArray(v) ? v.slice(0, 200) : v === undefined || v === null ? [] : [v]
const mot = (v: unknown): string =>
  typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean'
    ? comparaisons(String(v)).replace(/[`\\]/g, '').replace(/\s+/g, ' ').trim().slice(0, 600)
    : ''
/** Le code garde ses retours à la ligne et ses comparaisons. */
const code = (v: unknown): string =>
  (Array.isArray(v) ? v.map(String).join('\n') : typeof v === 'string' ? v : '')
    .replace(/\r/g, '')
    .replace(/^\s*```\w*\s*$/gm, '')
    .replace(/\t/g, '  ')
    .replace(/^\n+|\s+$/g, '')
    .slice(0, 20_000)
/** Valeur Catala : `true`, un nombre ou une chaîne deviennent leur écriture française. */
function valeur(v: unknown): string {
  if (v === true) return 'vrai'
  if (v === false) return 'faux'
  if (v === null || v === undefined) return 'Absent'
  if (typeof v === 'number') return String(v).replace('.', ',')
  return typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, 4000) : ''
}
const table = (v: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(objet(v)).map(([k, x]) => [k.trim(), valeur(x)]))

const sansAccent = (t: string) =>
  t
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Rend aux tests les noms exacts de l'interface : un accent oublié n'est pas une erreur de droit. */
export function accorder(form: TraductionForm, d: Declaration): TraductionForm {
  const exact = (noms: { nom: string }[]) => {
    const connus = new Set(noms.map((n) => n.nom))
    const parForme = Map.groupBy(connus, sansAccent)
    return (valeurs: Record<string, string>) =>
      Object.fromEntries(
        Object.entries(valeurs).map(([k, v]) => {
          const candidats = parForme.get(sansAccent(k)) ?? []
          const [seul] = candidats
          // Un nom exact reste tel quel. Un alias n'est rétabli que s'il est univoque et ne remplace aucune valeur :
          // sinon il garde son nom, et le contrôle le refuse.
          const sur = seul && !connus.has(k) && candidats.length === 1 && !(seul in valeurs)
          const doublon = Object.keys(valeurs).filter((x) => sansAccent(x) === sansAccent(k)).length > 1
          return [sur && !doublon ? seul : k, v]
        }),
      )
  }
  const [entrees, resultats] = [exact(d.entrees), exact(d.resultats)]
  return {
    ...form,
    tests: form.tests.map((t) => ({ ...t, entrees: entrees(t.entrees), resultats: resultats(t.resultats) })),
  }
}

export function lireTraduction(input: unknown): TraductionForm {
  let raw = input
  if (typeof raw === 'string') {
    try {
      raw = JSON.parse(raw)
    } catch {
      raw = {}
    }
  }
  const o = objet(raw)
  // Conserver un élément excédentaire pour refuser, sans tronquer silencieusement le dépôt.
  const assertions = Array.isArray(o.assertions) ? o.assertions.slice(0, 13) : [null]
  return {
    ...(o.assertions === undefined
      ? {}
      : {
          assertions: assertions.map((v) => {
            const { condition, citation } = objet(v)
            return {
              condition: typeof condition === 'string' ? condition : '',
              citation: typeof citation === 'string' ? citation : '',
            }
          }),
        }),
    internes: liste(o.internes).map((v) => ({ nom: mot(objet(v).nom), type: mot(objet(v).type) })),
    regles: liste(o.regles).map((v) => {
      const r = objet(v)
      return {
        segments: liste(r.segments ?? r.segment)
          .map(mot)
          .filter(Boolean),
        sens: mot(r.sens),
        code: code(r.code),
      }
    }),
    tests: liste(o.tests).map((v) => {
      const t = objet(v)
      return {
        nom: mot(t.nom),
        sens: mot(t.sens),
        mesures: liste(t.mesures).map(mot).filter(Boolean),
        entrees: table(t.entrees),
        resultats: table(t.resultats),
      }
    }),
  }
}

// ─── Contrôle ───────────────────────────────────────────────────────────────────────────────────

const INTERDIT: [RegExp, string][] = [
  [/^\s*#\[/m, 'un attribut « #[…] »'],
  [/^\s*>/m, 'une directive « > »'],
  [
    /^\s*déclaration\b/m,
    'une « déclaration » (l’interface est déjà déclarée ; mets une variable de calcul dans internes)',
  ],
  [/^\s*champ d'application\b/m, 'une ligne « champ d’application » (le serveur l’ajoute)'],
  [/\bexterne\b/i, 'le mot « externe »'],
  [/```/, 'une balise de bloc'],
  [/https?:\/\/|www\./i, 'un lien'],
  [
    /^\s*assertion\b/m,
    'une « assertion » : le texte n’en pose pas, et la borne de version est ajoutée par le serveur',
  ],
]
const DEBUT = /^\s*(?:#.*\n\s*)*(?:étiquette\s+\S+\s+)?(?:exception\s+(?:\S+\s+)?)?(?:définition|règle)\s/
const VALEUR_INTERDITE = /```|#|https?:|^\s*$/

/** Nombre de situations possible pour les types finis que l’on sait lire sans interpréter du code.
 * Les autres types gardent le seuil normal ; les dates d’application ne sont pas des faits d’observation.
 */
function domaineFini(type: string, d: Declaration): string[] | null {
  if (type === 'booléen') return ['vrai', 'faux']
  if (type.startsWith('optionnel de ')) {
    const valeurs = domaineFini(type.slice('optionnel de '.length), d)
    return valeurs ? ['Absent', ...valeurs.map((v) => `Présent contenu ${v}`)] : null
  }
  for (const bloc of d.types.split(/\n(?=déclaration )/)) {
    const lignes = bloc.trim().split('\n')
    if (lignes[0] !== `déclaration énumération ${type}:`) continue
    const variantes = lignes.slice(1).map((l) => /^\s*--\s+([\p{L}\p{N}_']+)\s*$/u.exec(l)?.[1])
    if (variantes.length && variantes.every((v) => v !== undefined)) return variantes as string[]
  }
  return null
}

/** Le minimum ne baisse que si les types prouvent un domaine plus petit (produit cartésien des entrées). */
export function minimumTests(d: Declaration, aveugle: boolean): number {
  const plafond = aveugle ? 4 : 3
  let cardinal = 1
  for (const e of d.entrees.filter((e) => e.nom !== 'date_d_application')) {
    const valeurs = domaineFini(e.type, d)
    if (!valeurs) return plafond
    cardinal *= valeurs.length
    if (cardinal >= plafond) return plafond
  }
  return cardinal
}

type VersionTest = Pick<Assemblage, 'dateDebut' | 'dateFin'>

/** Catala accepte des expressions, mais un cas d’essai fini doit donner une valeur littérale. */
function valeurFinie(v: string, type: string, d: Declaration): string | null {
  const domaine = domaineFini(type, d)
  if (!domaine) return v.replace(/\s+/g, ' ').trim()
  if (type.startsWith('optionnel de ')) {
    if (v === 'Absent' || v === 'optionnel.Absent') return 'Absent'
    const m = /^(?:optionnel\.)?Présent contenu (.+)$/u.exec(v)
    const interne = m?.[1] ? valeurFinie(m[1], type.slice('optionnel de '.length), d) : null
    return interne !== null ? `Présent contenu ${interne}` : null
  }
  const prefixe = `${type}.`
  const nom = v.startsWith(prefixe) ? v.slice(prefixe.length) : v
  return domaine.includes(nom) ? nom : null
}

function dateDansVersion(valeur: string, version: VersionTest): boolean {
  const date = /^\|(\d{4}-\d{2}-\d{2})\|$/.exec(valeur)?.[1]
  if (!date) return false
  const time = Date.parse(date)
  if (!Number.isFinite(time) || new Date(time).toISOString().slice(0, 10) !== date) return false
  return (
    date >= version.dateDebut &&
    (!version.dateFin || version.dateFin === LEGI_OPEN_END || date < version.dateFin)
  )
}

const LITTERAL_INFRAJOUR =
  /(?<![\p{L}\p{N}_])\d+(?:[,.]\d+)?\s+(?:heures?|minutes?|secondes?)(?![\p{L}\p{N}_])/iu

/** Même situation indépendamment du nom, des résultats attendus ou de l'ordre des champs. */
function signatureSituation(t: TestForm, d: Declaration): string | null {
  const champs = d.entrees.filter((e) => e.nom !== 'date_d_application')
  const toutFini = champs.every((e) => domaineFini(e.type, d))
  const valeurs = champs.map((e) => {
    const v = t.entrees[e.nom] ?? (e.type.startsWith('optionnel') ? 'Absent' : '')
    if (!v) return null
    const canon = valeurFinie(v, e.type, d)
    return canon ?? (toutFini ? null : v.replace(/\s+/g, ' ').trim())
  })
  return valeurs.every((v) => v !== null) ? JSON.stringify(valeurs) : null
}

function controlerTests(
  tests: TestForm[],
  d: Declaration,
  minimum: number,
  version: VersionTest | undefined,
  refuse: (code: string, message: string) => void,
) {
  const entrees = new Map(d.entrees.map((e) => [e.nom, e]))
  const resultats = new Set(d.resultats.map((r) => r.nom))
  const noms = new Set<string>()
  const situations = new Set<string>()
  const toutFini = d.entrees
    .filter((e) => e.nom !== 'date_d_application')
    .every((e) => domaineFini(e.type, d))
  for (const [i, t] of tests.entries()) {
    const ou = `Test ${i + 1} « ${t.nom || 'sans nom'} »`
    const nom = nomType(t.nom)
    if (!nom) refuse('TEST_SANS_NOM', `${ou} : donne un nom court qui dit la situation.`)
    if (noms.has(nom)) refuse('TEST_DOUBLE', `${ou} : ce nom est déjà pris.`)
    noms.add(nom)
    if (t.sens.length < 10)
      refuse('TEST_SANS_SENS', `${ou} : explique le cas et pourquoi ce résultat est attendu.`)
    for (const [k, v] of Object.entries(t.entrees)) {
      if (!entrees.has(k))
        refuse(
          'ENTREE_INCONNUE',
          `${ou} : « ${k} » n'est pas une entrée. Entrées : ${[...entrees.keys()].join(', ')}.`,
        )
      else if (VALEUR_INTERDITE.test(v))
        refuse('VALEUR_INVALIDE', `${ou} : valeur de « ${k} » vide ou interdite.`)
    }
    for (const e of d.entrees)
      if (e.nom !== 'date_d_application' && !(e.nom in t.entrees) && !e.type.startsWith('optionnel'))
        refuse('ENTREE_MANQUANTE', `${ou} : donne une valeur à « ${e.nom} » (${e.type}).`)
    const date = t.entrees.date_d_application
    if (version && date !== undefined && !dateDansVersion(date, version))
      refuse(
        'DATE_TEST_HORS_VERSION',
        `${ou} : date_d_application doit être une date littérale de la version, du ${version.dateDebut}${version.dateFin && version.dateFin !== LEGI_OPEN_END ? ` au ${version.dateFin} exclu` : ' sans fin connue'}. Si elle est omise, le serveur met |${version.dateDebut}|. Une date d’observation est une autre entrée.`,
      )
    const situation = signatureSituation(t, d)
    if (situation !== null) situations.add(situation)
    else if (toutFini)
      refuse(
        'VALEUR_INVALIDE',
        `${ou} : écris les valeurs finies littéralement (vrai, faux, Absent, Présent contenu … ou variante), sans expression.`,
      )
    if (Object.keys(t.resultats).length === 0)
      refuse('TEST_SANS_RESULTAT', `${ou} : donne au moins un résultat attendu.`)
    for (const [k, v] of Object.entries(t.resultats)) {
      if (!resultats.has(k))
        refuse(
          'RESULTAT_INCONNU',
          `${ou} : « ${k} » n'est pas un résultat. Résultats : ${[...resultats].join(', ')}.`,
        )
      else if (VALEUR_INTERDITE.test(v))
        refuse('VALEUR_INVALIDE', `${ou} : valeur attendue de « ${k} » vide ou interdite.`)
    }
  }
  if (situations.size < minimum)
    refuse(
      'TESTS_INSUFFISANTS',
      `Donne au moins ${minimum} situations d’entrée différentes (hors date_d_application). ${situations.size} reconnue(s). Renommer un test ou omettre une entrée optionnelle au lieu d’écrire Absent ne crée pas une situation.`,
    )
  for (const r of resultats)
    if (!tests.some((t) => r in t.resultats)) refuse('RESULTAT_NON_TESTE', `Aucun test ne contrôle « ${r} ».`)
}

/** Contrôles avant compilation. `aveugle` : le second agent ne rend que des tests. */
export function controlerTraduction(
  form: TraductionForm,
  d: Declaration,
  segments: Segment[],
  mesures: Mesure[],
  aveugle = false,
  version?: VersionTest,
  analyse = '',
  texte = '',
): Erreur[] {
  const erreurs: Erreur[] = []
  const refuse = (c: string, message: string) => erreurs.push({ code: c, message })
  controlerTests(form.tests, d, minimumTests(d, aveugle), version, refuse)
  const expressions = [
    ...(form.assertions ?? []).map((a) => a.condition),
    ...form.regles.map((r) => r.code.replace(/#.*/g, '')),
    ...form.tests.flatMap((t) => [...Object.values(t.entrees), ...Object.values(t.resultats)]),
  ]
  if (expressions.some((v) => LITTERAL_INFRAJOUR.test(v)))
    refuse(
      'DUREE_INFRAJOUR',
      'Catala ne représente pas les heures, minutes ni secondes avec le type durée. Pour une quantité infrajournalière, utilise une valeur entière (ou décimale exacte si nécessaire), dans une unité fixée par la fiche. Ne remplace pas 24 heures par un jour civil. Si l’interface date/durée ne permet pas de distinguer deux instants légaux, dépose alerte_fiche avec le contre-exemple.',
    )
  if (aveugle) {
    if (form.regles.length || form.internes.length || form.assertions?.length)
      refuse(
        'TEST_PROGRAMME_INTERDIT',
        'Cette tâche est un test aveugle. Le serveur conserve le programme du traducteur ; ne dépose ni règles, ni assertions, ni variables internes. Si la fiche est insuffisante, dépose seulement alerte_fiche.',
      )
    return erreurs
  }

  const assertions = form.assertions ?? []
  if (assertions.length > 12) refuse('ASSERTIONS_LIMITE', 'Dépose au plus 12 assertions.')
  const invariants = extraireInvariants(analyse, d)
  if (
    !invariants.length &&
    !assertions.some(
      (a) => !/^\s*\(*\s*date_d_application\s*(?:>=|<)\s*\|[\d-]+\|\s*\)*\s*$/.test(a.condition),
    )
  ) {
    const point = assertionEntreeManquante(analyse)
    if (point) erreurs.push(point)
  }
  for (const [i, { condition, citation }] of assertions.entries()) {
    const ou = `Assertion ${i + 1}`
    if (
      citation.trim().length < 8 ||
      citation.length > 1200 ||
      /[\r\n#\u2028\u2029]|```/.test(citation) ||
      !(
        analyse.includes(citation) ||
        texte.includes(citation) ||
        segments.some((s) => s.texte.includes(citation))
      )
    )
      refuse(
        'ASSERTION_CITATION',
        `${ou} : recopie une phrase exacte de la fiche ou du texte (8 à 1 200 caractères, une ligne).`,
      )
    if (
      !condition.trim() ||
      condition.length > 1000 ||
      /[\r\n#`\u2028\u2029]/.test(condition) ||
      INTERDIT.some(([re]) => re.test(condition)) ||
      /(?:^|[^\p{L}\p{N}_'])(?:assertion|définition|déclaration|règle|champ|exception|étiquette)(?![\p{L}\p{N}_'])/iu.test(
        condition,
      )
    )
      refuse(
        'CODE_INTERDIT',
        `${ou} : donne seulement une expression booléenne Catala sur une ligne (1 000 caractères maximum), sans mot-clé assertion, déclaration ni règle.`,
      )
    else if (!conditionSurEntrees(condition, d, form))
      refuse(
        'ASSERTION_ENTREE',
        `${ou} : utilise seulement les entrées déclarées (${d.entrees.map((e) => e.nom).join(', ')}), sans résultat ni variable interne.`,
      )
  }
  for (const i of invariantsManquants(
    invariants,
    assertions.map((a) => a.condition),
  ))
    refuse('ASSERTION_ENTREE_MANQUANTE', messageInvariant(i))
  const connus = new Set(segments.map((s) => s.id))
  const internes = new Set<string>()
  for (const v of form.internes) {
    const nom = nomVariable(v.nom)
    if (!nom || nom !== v.nom)
      refuse('NOM_INVALIDE', `Variable interne « ${v.nom} » : écris « ${nom || 'un_nom'} ».`)
    if (internes.has(nom) || d.entrees.some((e) => e.nom === nom) || d.resultats.some((r) => r.nom === nom))
      refuse('NOM_DOUBLE', `Variable interne « ${nom} » : ce nom existe déjà.`)
    if (!v.type || /[\n:#]/.test(v.type))
      refuse('TYPE_INVALIDE', `Variable interne « ${nom} » : type vide ou invalide.`)
    internes.add(nom)
  }
  const toutCode = form.regles.map((r) => r.code).join('\n')
  for (const [i, r] of form.regles.entries()) {
    const ou = `Règle ${i + 1}`
    if (r.segments.length === 0 || r.segments.some((s) => !connus.has(s)))
      refuse(
        'SEGMENT_INCONNU',
        `${ou} : cite les segments du texte qu'elle applique (${[...connus].join(', ')}).`,
      )
    if (r.sens.length < 15) refuse('SENS_VIDE', `${ou} : dis en une phrase ce que le texte impose ici.`)
    for (const [re, quoi] of INTERDIT) if (re.test(r.code)) refuse('CODE_INTERDIT', `${ou} : retire ${quoi}.`)
    if (!DEBUT.test(r.code))
      refuse('CODE_INVALIDE', `${ou} : le code commence par « définition … égal à … » ou « règle … ».`)
  }
  const echappe = (nom: string) => nom.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const definit = (nom: string) =>
    new RegExp(`(?:définition|règle)\\s+${echappe(nom)}(?![\\p{L}\\p{N}_'])`, 'u').test(toutCode)
  // Distinguer une lecture dans le code d’une simple mention dans la prose.
  const lues = new Set(toutCode.replace(/#.*/g, '').match(/[\p{L}\p{N}_']+/gu))
  const justifiees = new Set(
    form.regles.flatMap((r) =>
      Array.from(
        abreger(commentaire(r.sens)).matchAll(/\bsans effet : ([\p{L}\p{N}_']+) car (.{10,}?)(?=[.!?]|$)/giu),
        (m) => m[1],
      ),
    ),
  )
  for (const e of d.entrees)
    if (e.nom !== 'date_d_application' && !lues.has(e.nom) && !justifiees.has(e.nom))
      refuse(
        'ENTREE_IGNOREE',
        `L'entrée « ${e.nom} » n'est lue par aucune règle. Relis le texte : quelle condition, quelle date ou quelle incohérence dépend d'elle ? Écris-la et teste-la. Si elle ne change vraiment aucun résultat, écris « sans effet : ${e.nom} car … » avec le motif au début du « sens » d'une règle. Si l'analyse l'oublie alors que le texte en a besoin, dépose « alerte_fiche ».`,
      )
  for (const r of d.resultats)
    if (!definit(r.nom)) refuse('RESULTAT_SANS_REGLE', `Aucune règle ne définit le résultat « ${r.nom} ».`)
  for (const nom of internes)
    if (nom && !definit(nom))
      refuse('INTERNE_SANS_REGLE', `La variable interne « ${nom} » n'est jamais définie.`)
  const cites = new Set(form.regles.flatMap((r) => r.segments))
  for (const m of mesures) {
    if (!m.borne || !cites.has(m.segment)) continue
    const essais = form.tests.filter((t) => t.mesures.includes(m.id))
    const casBorne = essais.flatMap((t) => {
      const faits = signatureSituation(t, d)
      if (faits === null) return []
      // Une borne légale peut varier selon une date explicite au sein d'une même version.
      const date = d.entrees.some((e) => e.nom === 'date_d_application')
        ? (t.entrees.date_d_application ?? (version ? `|${version.dateDebut}|` : 'date par défaut'))
        : ''
      return [JSON.stringify([faits, date])]
    })
    if (new Set(casBorne).size < 2) {
      refuse(
        'BORNE_SANS_TEST',
        `${m.id} « ${m.texte} » : il faut au moins deux tests avec mesures ["${m.id}"], l'un exactement à cette borne, l'autre juste à côté.`,
      )
      continue
    }
    // Un taux s'écrit 25 % ou 0,25 en Catala : les deux valent.
    const brute = nombres(valeurChiffree(m.texte) ?? '')[0]
    if (!brute) continue
    const attendues = new Set([brute, String(Number(brute.replace(',', '.')) / 100).replace('.', ',')])
    const lues = essais.flatMap((t) => Object.values(t.entrees).flatMap(nombres))
    if (/€|euro/i.test(m.texte) && !lues.some((n) => attendues.has(n)))
      refuse(
        'BORNE_INEXACTE',
        `${m.id} « ${m.texte} » : un des tests doit donner exactement cette valeur en entrée. Si elle ne se compare à aucune entrée directe, choisis une entrée qui conduit à cette borne et écris le calcul dans « sens ».`,
      )
  }
  return erreurs
}

// ─── Assemblage ─────────────────────────────────────────────────────────────────────────────────

/** Coupe entre deux mots : un commentaire ne finit pas au milieu d'une phrase sans le dire. */
const abreger = (t: string) => (t.length <= 260 ? t : `${t.slice(0, 256).replace(/\s+\S*$/, '')} …`)
const commentaire = (t: string) => t.replace(/#/g, '').replace(/\s+/g, ' ').trim()

/** Cite l'article au-dessus de chaque ligne chiffrée : aucune constante ne reste sans source (AGENTS.md §1.2). */
function citer(lignes: string[], citation: string): string[] {
  const out: string[] = []
  let depuis = 99
  for (const ligne of lignes) {
    const nu = ligne.replace(/#.*/, '')
    if (/\d/.test(nu) && depuis > 2) {
      out.push(`${/^\s*/.exec(ligne)?.[0] ?? ''}# ${citation}`)
      depuis = 0
    }
    out.push(ligne)
    depuis = /^\s*# Article /.test(ligne) ? 0 : depuis + 1
  }
  return out
}

function blocTest(t: TestForm, d: Declaration, dateDebut: string, article: string, marque: string): string[] {
  const nom = `Test${d.scope}${marque}${nomType(t.nom)}`
  const entrees = d.entrees.map((e) => {
    const v = t.entrees[e.nom] ?? (e.nom === 'date_d_application' ? `|${dateDebut}|` : 'Absent')
    return `  définition cas.${e.nom} égal à ${v}`
  })
  return [
    '#[test]',
    `déclaration champ d'application ${nom}:`,
    `  cas champ d'application ${d.scope}`,
    '',
    `champ d'application ${nom}:`,
    `  # Cas d'essai synthétique (${article}) : ${commentaire(t.sens)}`,
    ...entrees,
    ...Object.entries(t.resultats).map(([k, v]) => `  assertion (cas.${k} = (${v}))`),
    '',
  ]
}

/** Phrase qui ouvre les tests du second agent dans le fichier. */
export const DEBUT_AVEUGLES =
  "Les tests suivants viennent d'un second agent, qui n'avait que le texte et l'interface."

/** Ce qu'un test essaie, sans son nom ni son explication, dans un ordre fixe. */
export const contenuDuTest = (t: Pick<TestForm, 'entrees' | 'resultats'>): string =>
  JSON.stringify(
    [t.entrees, t.resultats].map((o) => Object.entries(o).sort(([a], [b]) => a.localeCompare(b))),
  )

/**
 * Tests du second agent, renommés quand le premier a pris le même nom pour un autre cas : « même lieu » devient « aveugle
 * même lieu ». Sinon un seul test répondrait pour deux, et rendre les deux serait refusé comme doublon. Un cas identique
 * garde son nom : une fois suffit.
 */
export function sansHomonymes<T extends { nom: string }>(
  tests: T[],
  aveugles: T[],
  contenu: (t: T) => string,
): T[] {
  const pris = new Map(tests.map((t) => [nomType(t.nom), contenu(t)]))
  return aveugles.map((t) => {
    const libre = (nom: string) => (pris.get(nomType(nom)) ?? contenu(t)) === contenu(t)
    let nom = t.nom
    for (let i = 1; !libre(nom); i++) nom = `aveugle ${t.nom}${i > 1 ? ` ${i}` : ''}`
    pris.set(nomType(nom), contenu(t))
    return nom === t.nom ? t : { ...t, nom }
  })
}

export interface TestPublie {
  nom: string
  /** Nom écrit dans le fichier, sans le nom du champ d'application. */
  brut: string
  sens: string
  code: string
}

/** Tests d'un fichier publié, sous le nom court que porte un formulaire : « TestXMentionManquante » donne « MentionManquante ». */
export function testsPublies(fichier: string): TestPublie[] {
  const lus = fichier
    .split(/^#\[test\]\s*$/m)
    .slice(1)
    .flatMap((bloc) => {
      const code = (bloc.split(/^```/m)[0] ?? '').trim()
      const complet = /^déclaration champ d'application (\S+?):/m.exec(code)?.[1]
      const teste = /^ {2}\S+ champ d'application (\S+)/m.exec(code)?.[1]
      if (!complet || !teste) return []
      const [debut = '', aveugle] = new RegExp(`^Test(?:${teste})?(Aveugle)?`).exec(complet) ?? []
      const nom = complet.slice(debut.length) || complet
      const sens = /# Cas d'essai synthétique[^:]*: (.+)/.exec(code)?.[1] ?? 'test déjà publié'
      const brut = `${aveugle ?? ''}${nom}`
      return [{ aveugle: Boolean(aveugle), test: { nom, brut, sens, code } }]
    })
  // Même cas : même code, une fois retirés le nom et l'explication.
  const cas = (t: TestPublie) => t.code.replace(/^.*champ d'application Test.*$|^ *#.*$/gm, '')
  const [premiers, seconds] = [false, true].map((v) => lus.filter((l) => l.aveugle === v).map((l) => l.test))
  return [...(premiers ?? []), ...sansHomonymes(premiers ?? [], seconds ?? [], cas)]
}

/** Convertit uniquement les tests dans la forme exacte que le guichet assemble.
 * Une syntaxe historique ou manuelle non reconnue reste en texte, jamais réécrite partiellement.
 * Les mesures ne sont pas encodées dans le fichier : l'agent doit les rattacher aux bornes.
 */
export function formulaireTestPublie(t: TestPublie): TestForm | null {
  const entrees: Record<string, string> = {}
  const resultats: Record<string, string> = {}
  let nomTest: string | undefined
  let cible: string | undefined
  let corps = false
  let assertions = false
  for (const ligne of t.code.split('\n')) {
    if (/^\s*#\[/.test(ligne)) return null
    if (/^\s*$|^\s*#/.test(ligne)) continue
    if (!nomTest) {
      nomTest = /^déclaration champ d'application (Test[^\s:]+):$/.exec(ligne)?.[1]
      if (!nomTest) return null
      continue
    }
    if (!cible) {
      cible = /^ {2}cas champ d'application ([^\s:]+)$/.exec(ligne)?.[1]
      if (!cible || !nomTest.startsWith(`Test${cible}`)) return null
      continue
    }
    if (!corps) {
      if (ligne !== `champ d'application ${nomTest}:`) return null
      corps = true
      continue
    }
    const e = /^ {2}définition cas\.([^\s]+) égal à (.+)$/.exec(ligne)
    if (!assertions && e?.[1] && e[2] && !Object.hasOwn(entrees, e[1])) {
      Object.defineProperty(entrees, e[1], { value: e[2], enumerable: true })
      continue
    }
    const r = /^ {2}assertion \(cas\.([^\s]+) = \((.+)\)\)$/.exec(ligne)
    if (r?.[1] && r[2] && !Object.hasOwn(resultats, r[1])) {
      assertions = true
      Object.defineProperty(resultats, r[1], { value: r[2], enumerable: true })
      continue
    }
    return null
  }
  return corps && Object.keys(resultats).length
    ? { nom: t.nom, sens: t.sens, mesures: [], entrees, resultats }
    : null
}

/** Empreinte d'un fichier publié, sans tenir compte des fins de ligne que Git réécrit. */
export const empreinteFichier = (texte: string): string => sha256Hex(texte.replace(/\r/g, '').trim())

/**
 * Tests en ligne que la nouvelle version n'a plus. Chacun doit retrouver un test à lui, d'abord sous le nom écrit dans le
 * fichier, puis sous son nom court : un test du second agent peut avoir rejoint ceux du premier.
 */
export function testsEffaces(publie: string, nouveau: string): string[] {
  // Deux cas différents ont toujours deux noms courts ; le même nom veut dire le même cas, à garder une fois.
  const attendus = [...new Map(testsPublies(publie).map((t) => [nomType(t.nom), t])).values()]
  const libres = testsPublies(nouveau)
  const prendre = (convient: (t: TestPublie) => boolean) => {
    const i = libres.findIndex(convient)
    return i >= 0 && libres.splice(i, 1).length > 0
  }
  return attendus
    .filter((a) => !prendre((t) => nomType(t.brut) === nomType(a.brut)))
    .filter((a) => !prendre((t) => nomType(t.nom) === nomType(a.nom)))
    .map((t) => t.nom)
}

/** « alerte_fiche » d'un formulaire, sur une ligne, comparaisons (« < », « > ») comprises. `null` : pas d'alerte. */
export function lireAlerte(formulaire: unknown): string | null {
  const brut = (formulaire as { alerte_fiche?: unknown } | null)?.alerte_fiche
  if (brut === undefined || brut === null) return null
  const texte = (typeof brut === 'string' ? brut : JSON.stringify(brut))
    // Caractères de contrôle, de direction et invisibles : ils pourraient masquer une partie du texte.
    .replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return /[\p{L}\p{N}]/u.test(texte) ? texte.slice(0, 2_000) : null
}

/** Un arbitre ou un correcteur garde chaque test déjà écrit, au besoin corrigé : aucun ne disparaît en silence. */
export function testsPerdus(form: TraductionForm, attendus: Pick<TestForm, 'nom' | 'sens'>[]): Erreur[] {
  const presents = new Set(form.tests.map((t) => nomType(t.nom)))
  return attendus
    .filter((t) => !presents.has(nomType(t.nom)))
    .map((t) => ({
      code: 'TEST_PERDU',
      message: `Le test « ${t.nom} » (${t.sens}) a disparu. Remets-le sous le même nom ; si son résultat attendu est faux, corrige-le et explique pourquoi dans « sens ».`,
    }))
}

export interface Assemblage {
  num: string
  legiarti: string
  text: string
  dateDebut: string
  dateFin: string | null
  /** `Nom@vN` de la fiche. */
  interface: string
}

/** `aveugles` : tests du second agent, ajoutés à part pour que leur origine reste lisible. */
export function assembler(
  a: Assemblage,
  d: Declaration,
  form: Pick<TraductionForm, 'internes' | 'regles' | 'tests' | 'assertions'>,
  aveugles: TestForm[] = [],
): string {
  const article = `Article ${a.num}`
  const datee = d.entrees.some((e) => e.nom === 'date_d_application')
  const fin = a.dateFin && a.dateFin !== LEGI_OPEN_END ? a.dateFin : null
  const champ = [
    ...d.champ,
    ...form.internes.map(
      (v) => `  interne ${nomVariable(v.nom)} contenu ${v.type.replace(/^contenu\s+/, '')}`,
    ),
  ]
  const regles = form.regles.flatMap((r) => {
    const citation = `${article}, ${r.segments.join(', ')} : ${abreger(commentaire(r.sens))}`
    const lignes = r.code.split('\n')
    const marge = Math.min(...lignes.filter((l) => l.trim()).map((l) => /^\s*/.exec(l)?.[0].length ?? 0))
    const bloc = lignes.map((l) => (l.trim() ? `  ${l.slice(marge)}` : ''))
    return ['', `  # ${citation}`, ...citer(['  # Article ', ...bloc], citation).slice(1)]
  })
  return [
    `#### ${article}|${a.legiarti}`,
    '',
    a.text.replace(/\s+/g, ' ').trim(),
    '',
    `Interface \`${a.interface}\`. Version applicable à compter du ${a.dateDebut}${fin ? `, jusqu'au ${fin}` : ', sans date de fin connue'}.`,
    '',
    '```catala',
    ...(d.types ? [d.types, ''] : []),
    ...champ,
    '',
    `champ d'application ${d.scope}:`,
    // Quelques interfaces anciennes n'ont pas cette entrée : la borne n'y est pas exprimable.
    ...(datee
      ? [
          `  # ${article}, ${a.legiarti} : début de validité de la version.`,
          `  assertion date_d_application >= |${a.dateDebut}|`,
        ]
      : []),
    ...(fin && datee
      ? [
          `  # ${article}, ${a.legiarti} : fin de validité de la version.`,
          `  assertion date_d_application < |${fin}|`,
        ]
      : []),
    ...(form.assertions ?? []).flatMap(({ condition, citation }) => [
      `  # ${article}, ${a.legiarti} : ${citation}`,
      `  assertion (${condition})`,
    ]),
    ...regles,
    '```',
    '',
    '```catala',
    ...form.tests.flatMap((t) => blocTest(t, d, a.dateDebut, article, '')),
    '```',
    ...(aveugles.length
      ? [
          '',
          DEBUT_AVEUGLES,
          '',
          '```catala',
          ...aveugles.flatMap((t) => blocTest(t, d, a.dateDebut, article, 'Aveugle')),
          '```',
        ]
      : []),
    '',
  ].join('\n')
}

/** Le compilateur tranche la syntaxe et les types. Les seules variables locales admises
 * sont celles liées par un motif, sans homonyme parmi les internes et résultats. */
function conditionSurEntrees(condition: string, d: Declaration, form: TraductionForm): boolean {
  const entrees = new Set(d.entrees.map((e) => e.nom))
  const interdits = new Set([...d.resultats, ...form.internes].map((e) => e.nom))
  const permis = new Set(
    'selon sous forme contenu Présent Absent si alors sinon vrai faux et ou non de jour jours mois an ans'.split(
      ' ',
    ),
  )
  for (const m of d.types.matchAll(/--\s+([\p{L}\p{N}_']+)/gu)) if (m[1]) permis.add(m[1])
  for (const m of condition.matchAll(/--\s+[\p{L}\p{N}_']+\s+contenu\s+([\p{L}\p{N}_']+)\s*:/gu))
    if (m[1]) permis.add(m[1])
  const noms = condition.match(/[\p{L}_][\p{L}\p{N}_']*/gu) ?? []
  return (
    noms.some((n) => entrees.has(n)) &&
    noms.every((n) => !interdits.has(n) && (entrees.has(n) || permis.has(n)))
  )
}

/** Les bornes de version et tests sont ajoutés séparément par le serveur. */
export function assertionEntreeManquante(analyse: string): Erreur | null {
  const demande =
    /assertions? (?:à écrire dans la traduction|de concordance|de cohérence|de la traduction)|rejetées? par assertion de traduction|entrée invalide \(assertion\)/i
  const phrase = analyse
    .split(/\n|(?<=[.!?])\s+/)
    .find(
      (p) =>
        p.length <= 1200 &&
        !p.includes('#') &&
        !p.includes('```') &&
        demande.test(p) &&
        !/aucune|seule assertion|pas d['’]assertion|facultativ|optionnell/i.test(p) &&
        /[<>≤≥]|antérieur|postérieur|négati|positi|entrée invalide/i.test(
          p.replace(/date_d_application\s*(?:>=|<)\s*\|[\d-]+\|/g, ''),
        ),
    )
  if (!phrase) return null

  return {
    code: 'ASSERTION_ENTREE_MANQUANTE',
    message: `La fiche demande « ${phrase.trim()} » Ajoute au formulaire "assertions": [{"condition":"<expression booléenne sur les entrées>", "citation":${JSON.stringify(phrase.trim())}}]. Si la fiche contredit le texte, utilise alerte_fiche.`,
  }
}
