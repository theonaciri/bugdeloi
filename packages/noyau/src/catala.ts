/** Écrit le programme Catala. Aucune décision ici : tout vient de `semantique.ts`, dont les formules ont été prouvées. */
import {
  type Donnees,
  derivees,
  ECHELLE,
  type Entree,
  environnement,
  evaluer,
  type Formule,
  type Nature,
  type Terme,
  type Valeur,
} from './formule.ts'
import type { Mesure, Passage } from './ir.ts'
import { JOUR_ESSAI, type Programme, type Sortie } from './semantique.ts'

export interface ArticleSource {
  legiarti: string
  num: string
  /** Identifiant LEGITEXT du code. */
  code: string
  /** Période certifiée : version de l'article et de tous ses renvois. */
  date_debut: string
  date_fin: string | null
  /** Texte normalisé (`normalizeLegalText`), dont l'empreinte est celle de LEGI. */
  texte: string
  text_sha256: string
}

const jour = (j: number) => `|${new Date(j * 86_400_000).toISOString().slice(0, 10)}|`

/** Écrit un entier mis à l'échelle sans passer par un nombre à virgule. */
function decimal(x: number, echelle: number, minimum: number): string {
  const signe = x < 0 ? '-' : ''
  const a = Math.abs(x)
  const reste = a % echelle
  const chiffres = String(echelle).length - 1
  const fraction = String(reste).padStart(chiffres, '0').replace(/0+$/, '').padEnd(minimum, '0')
  return `${signe}${Math.floor(a / echelle)}${fraction && echelle > 1 ? `,${fraction}` : ''}`
}
/** Quantité de nature `nature`, donnée dans l'entier du solveur. */
export function litteral(nature: 'argent' | 'décimal' | 'entier', x: number): string {
  if (nature === 'argent') return `${decimal(x, ECHELLE.argent, x % 100 === 0 ? 0 : 2)} €`
  if (nature === 'décimal') return decimal(x, ECHELLE.décimal, 1)
  return String(x)
}
const NEUTRES = { argent: '0 €', décimal: '0,0', entier: '0' } as const

export function constante(m: Mesure): { type: string; valeur: string } {
  if (m.unite === 'centime') return { type: 'argent', valeur: litteral('argent', m.valeur) }
  if (m.unite === 'millionième') return { type: 'décimal', valeur: litteral('décimal', m.valeur) }
  return { type: 'entier', valeur: String(m.valeur) }
}

const TYPES: Record<Nature, string> = {
  date: 'date',
  fait: 'Fait',
  ternaire: 'optionnel de booléen',
  argent: 'optionnel de argent',
  décimal: 'optionnel de décimal',
  entier: 'optionnel de entier',
}

function ecrire(f: Formule, natures: Map<string, Nature>): string {
  const natureDe = (t: Terme): Nature | undefined =>
    t.t === 'var' ? natures.get(t.nom) : t.t === 'plus' ? natureDe(t.a) : undefined
  const terme = (t: Terme, nature: Nature | undefined): string => {
    if (t.t === 'var') return t.nom
    if (t.t === 'plus') return `${terme(t.a, nature)} ${t.n < 0 ? '-' : '+'} ${Math.abs(t.n)} jour`
    if (nature !== 'argent' && nature !== 'décimal' && nature !== 'entier')
      throw new Error('Constante sans nature')
    return litteral(nature, t.n)
  }
  const groupe = (x: Formule) =>
    x.f === 'et' || x.f === 'ou' || x.f === 'cmp' ? `(${ecrire(x, natures)})` : ecrire(x, natures)
  switch (f.f) {
    case 'var':
      return f.nom
    case 'non':
      return `non ${groupe(f.a)}`
    case 'et':
      return f.l.length ? f.l.map(groupe).join(' et ') : 'vrai'
    case 'ou':
      return f.l.length ? f.l.map(groupe).join(' ou ') : 'faux'
    case 'cmp': {
      const nature = natureDe(f.a) ?? natureDe(f.b)
      return `${terme(f.a, nature)} ${f.op} ${terme(f.b, nature)}`
    }
  }
}

/** Commentaire qui cite le passage, sur une ligne. */
const source = (a: ArticleSource, p: Passage) =>
  `# Source : ${a.legiarti}, « ${a.texte.slice(p.debut, p.fin)} »`

const plier = (texte: string, marge: string) => {
  const lignes: string[] = []
  let ligne = ''
  for (const mot of texte.split(' ')) {
    if (ligne.length + mot.length > 100) {
      lignes.push(ligne)
      ligne = ''
    }
    ligne += (ligne ? ' ' : '') + mot
  }
  return [...lignes, ligne].map((l) => marge + l).join('\n')
}

export const nomDuChamp = (a: ArticleSource) => `Noyau${a.legiarti.replace('LEGIARTI', '')}`

function valeurCatala(x: Valeur): string {
  if (x.nature === 'date') return jour(x.jour)
  if (x.nature === 'fait')
    return x.etat === 'date'
      ? `AccompliLe contenu ${jour(x.jour)}`
      : { inconnu: 'Inconnu', non: 'NonAccompli', sans_date: 'AccompliSansDate' }[x.etat]
  if (x.nature === 'ternaire')
    return x.vrai === null ? 'Absent' : `Présent contenu ${x.vrai ? 'vrai' : 'faux'}`
  return x.n === null ? 'Absent' : `Présent contenu ${litteral(x.nature, x.n)}`
}

/** Donnée neutre des entrées qu'un essai ne concerne pas. */
const neutre = (e: Entree): Valeur =>
  e.nature === 'date'
    ? { nature: 'date', jour: JOUR_ESSAI + 365 }
    : e.nature === 'fait'
      ? { nature: 'fait', etat: 'inconnu' }
      : e.nature === 'ternaire'
        ? { nature: 'ternaire', vrai: null }
        : { nature: e.nature, n: null }

/** Réponse de référence, calculée par les mêmes formules que celles du solveur. */
export function repondre(s: Sortie, donnees: Donnees): string {
  const env = environnement(donnees)
  for (const i of s.internes) env[i.nom] = evaluer(i.formule, env)
  const issues = s.issues.filter((i) => evaluer(i.quand, env))
  if (issues.length !== 1) throw new Error(`${s.nom} : ${issues.length} réponses pour un essai`)
  return (issues[0] as { nom: string }).nom
}

const ELECTION_TYPES = `déclaration structure Candidat:
  donnée rang contenu entier
  donnée voix contenu entier
  donnée naissance contenu optionnel de date

déclaration énumération RésultatDuTour:
  -- Élu contenu entier
  -- PasDÉlu
  -- NaissanceÀÉtablir
  -- MêmeNaissance
  -- DépouillementIncomplet
  -- TourNonPrévu`

function election(
  nom: string,
  toursAbsolus: number,
): { entrees: string; sorties: string; internes: string; regles: string } {
  return {
    entrees: `  # Tour de scrutin : 1, 2 ou 3.
  entrée ${nom}_tour contenu entier
  # Suffrages exprimés : les bulletins blancs ou nuls n'en font pas partie.
  entrée ${nom}_suffrages_exprimés contenu entier
  # Candidats éligibles, chacun avec un rang distinct.
  entrée ${nom}_candidats contenu liste de Candidat
  # Faux si des voix ou des candidats manquent encore.
  entrée ${nom}_dépouillement_complet contenu booléen`,
    sorties: `  résultat ${nom} contenu RésultatDuTour`,
    internes: `  interne ${nom}_majorité_absolue contenu liste de Candidat
  interne ${nom}_en_tête contenu liste de Candidat
  interne ${nom}_voix_réparties contenu entier
  interne ${nom}_naissance_manquante contenu booléen
  interne ${nom}_élus contenu liste de Candidat`,
    regles: `  # Cohérence des entrées.
  assertion (pour tout c parmi ${nom}_candidats on a c.voix >= 0)
  assertion (pour tout c parmi ${nom}_candidats on a
    (nombre de (liste de autre parmi ${nom}_candidats tel que autre.rang = c.rang)) = 1)
  assertion (somme entier de (transforme chaque c parmi ${nom}_candidats en c.voix)) <= ${nom}_suffrages_exprimés

  définition ${nom}_voix_réparties égal à
    somme entier de (transforme chaque c parmi ${nom}_candidats en c.voix)

  # Plus de la moitié des suffrages exprimés.
  définition ${nom}_majorité_absolue égal à
    liste de c parmi ${nom}_candidats tel que c.voix * 2 > ${nom}_suffrages_exprimés

  # Personne n'a plus de voix. Sans une seule voix, personne n'est en tête.
  définition ${nom}_en_tête égal à
    liste de c parmi ${nom}_candidats tel que
      c.voix > 0 et (nombre de (liste de autre parmi ${nom}_candidats tel que autre.voix > c.voix)) = 0

  définition ${nom}_naissance_manquante égal à
    existe c parmi ${nom}_en_tête tel que c.naissance = Absent

  # Le plus âgé de tous les ex æquo : aucun d'eux n'est né avant lui.
  définition ${nom}_élus égal à
    liste de c parmi ${nom}_en_tête tel que
      (nombre de (liste de autre parmi ${nom}_en_tête tel que
        (selon autre.naissance sous forme
         -- Présent contenu sienne :
           (selon c.naissance sous forme
            -- Présent contenu celle_ci : sienne < celle_ci
            -- Absent : faux)
         -- Absent : faux))) = 0

  définition ${nom} égal à
    # Des suffrages exprimés sans candidat pourraient changer le résultat.
    si non ${nom}_dépouillement_complet ou ${nom}_voix_réparties != ${nom}_suffrages_exprimés alors DépouillementIncomplet
    sinon si ${nom}_tour < 1 ou ${nom}_tour > ${toursAbsolus + 1} alors TourNonPrévu
    sinon si ${nom}_tour <= ${toursAbsolus} alors
      (si (nombre de ${nom}_majorité_absolue) = 1 alors
        Élu contenu (somme entier de (transforme chaque c parmi ${nom}_majorité_absolue en c.rang))
      sinon PasDÉlu)
    sinon si (nombre de ${nom}_en_tête) = 0 alors PasDÉlu
    sinon si (nombre de ${nom}_en_tête) = 1 alors
      Élu contenu (somme entier de (transforme chaque c parmi ${nom}_en_tête en c.rang))
    sinon si ${nom}_naissance_manquante alors NaissanceÀÉtablir
    sinon si (nombre de ${nom}_élus) = 1 alors
      Élu contenu (somme entier de (transforme chaque c parmi ${nom}_élus en c.rang))
    sinon MêmeNaissance`,
  }
}

export interface EssaiElection {
  titre: string
  tour: number
  exprimes: number
  candidats: { rang: number; voix: number; naissance: string | null }[]
  complet: boolean
  attendu: string
}
/** Cas du scrutin. Les trois premiers sont ceux de la relecture de #1204, où deux candidats étaient élus au même poste. */
export const ESSAIS_ELECTION: EssaiElection[] = [
  {
    titre: '#1204 : mêmes voix et 60 ans révolus chacun, nés le 2 janvier et le 2 décembre 1966',
    tour: 3,
    exprimes: 20,
    complet: true,
    candidats: [
      { rang: 1, voix: 10, naissance: '1966-01-02' },
      { rang: 2, voix: 10, naissance: '1966-12-02' },
    ],
    attendu: 'Élu contenu 1',
  },
  {
    titre: '#1204 : trois ex æquo, le plus âgé est le dernier de la liste',
    tour: 3,
    exprimes: 30,
    complet: true,
    candidats: [
      { rang: 1, voix: 10, naissance: '1966-01-02' },
      { rang: 2, voix: 10, naissance: '1970-12-02' },
      { rang: 3, voix: 10, naissance: '1960-05-05' },
    ],
    attendu: 'Élu contenu 3',
  },
  {
    titre: '#1204 : troisième tour sans suffrage exprimé',
    tour: 3,
    exprimes: 0,
    complet: true,
    candidats: [
      { rang: 1, voix: 0, naissance: '1966-01-02' },
      { rang: 2, voix: 0, naissance: '1970-12-02' },
    ],
    attendu: 'PasDÉlu',
  },
  {
    titre: 'cinq candidats, trois ex æquo en tête, le plus âgé au milieu',
    tour: 3,
    exprimes: 34,
    complet: true,
    candidats: [
      { rang: 7, voix: 3, naissance: '1930-01-01' },
      { rang: 4, voix: 10, naissance: '1966-01-02' },
      { rang: 9, voix: 10, naissance: '1950-12-02' },
      { rang: 2, voix: 10, naissance: '1960-05-05' },
      { rang: 5, voix: 1, naissance: '1940-01-01' },
    ],
    attendu: 'Élu contenu 9',
  },
  {
    titre: 'mêmes voix, nés le même jour : le texte ne départage pas',
    tour: 3,
    exprimes: 20,
    complet: true,
    candidats: [
      { rang: 1, voix: 10, naissance: '1966-01-02' },
      { rang: 2, voix: 10, naissance: '1966-01-02' },
    ],
    attendu: 'MêmeNaissance',
  },
  {
    titre: 'trois ex æquo, les deux plus âgés nés le même jour',
    tour: 3,
    exprimes: 30,
    complet: true,
    candidats: [
      { rang: 1, voix: 10, naissance: '1960-01-02' },
      { rang: 2, voix: 10, naissance: '1966-01-02' },
      { rang: 3, voix: 10, naissance: '1960-01-02' },
    ],
    attendu: 'MêmeNaissance',
  },
  {
    titre: 'ex æquo dont une naissance est inconnue',
    tour: 3,
    exprimes: 20,
    complet: true,
    candidats: [
      { rang: 1, voix: 10, naissance: '1966-01-02' },
      { rang: 2, voix: 10, naissance: null },
    ],
    attendu: 'NaissanceÀÉtablir',
  },
  {
    titre: 'la moitié exacte des suffrages n’est pas la majorité absolue',
    tour: 1,
    exprimes: 20,
    complet: true,
    candidats: [
      { rang: 1, voix: 10, naissance: '1950-01-01' },
      { rang: 2, voix: 9, naissance: '1970-12-02' },
      { rang: 3, voix: 1, naissance: '1970-12-02' },
    ],
    attendu: 'PasDÉlu',
  },
  {
    titre: 'une voix de plus que la moitié, contre un candidat plus âgé',
    tour: 2,
    exprimes: 20,
    complet: true,
    candidats: [
      { rang: 1, voix: 11, naissance: '1980-01-01' },
      { rang: 2, voix: 9, naissance: '1950-12-02' },
    ],
    attendu: 'Élu contenu 1',
  },
  {
    titre: 'l’âge ne compte pas quand les voix départagent',
    tour: 3,
    exprimes: 17,
    complet: true,
    candidats: [
      { rang: 1, voix: 8, naissance: '1950-01-01' },
      { rang: 2, voix: 9, naissance: null },
    ],
    attendu: 'Élu contenu 2',
  },
  {
    titre: 'vingt suffrages exprimés, dix-neuf sans candidat (revue de #1214)',
    tour: 3,
    exprimes: 20,
    complet: true,
    candidats: [{ rang: 1, voix: 1, naissance: '1950-01-01' }],
    attendu: 'DépouillementIncomplet',
  },
  {
    titre: 'six voix sur onze font la majorité absolue',
    tour: 1,
    exprimes: 11,
    complet: true,
    candidats: [
      { rang: 1, voix: 6, naissance: '1980-01-01' },
      { rang: 2, voix: 5, naissance: '1950-12-02' },
    ],
    attendu: 'Élu contenu 1',
  },
  {
    titre: 'cinq voix sur onze, en tête, ne suffisent pas',
    tour: 1,
    exprimes: 11,
    complet: true,
    candidats: [
      { rang: 1, voix: 5, naissance: '1950-01-01' },
      { rang: 2, voix: 3, naissance: '1980-12-02' },
      { rang: 3, voix: 3, naissance: '1980-12-02' },
    ],
    attendu: 'PasDÉlu',
  },
  {
    titre: 'dépouillement incomplet',
    tour: 1,
    exprimes: 20,
    complet: false,
    candidats: [{ rang: 1, voix: 20, naissance: '1950-01-01' }],
    attendu: 'DépouillementIncomplet',
  },
  {
    titre: 'quatrième tour',
    tour: 4,
    exprimes: 15,
    complet: true,
    candidats: [{ rang: 1, voix: 15, naissance: '1950-01-01' }],
    attendu: 'TourNonPrévu',
  },
]

/** Programme complet : interface, règles et essais tirés des bornes et des cas inconnus. */
export function ecrireCatala(a: ArticleSource, prog: Programme): string {
  const natures = new Map<string, Nature>()
  for (const e of prog.entrees)
    for (const d of derivees(e))
      natures.set(d.nom, e.nature === 'fait' && d.type === 'nombre' ? 'date' : e.nature)
  const elections = prog.elections.map((e) => election(e.nom, e.primitive.tours_absolus))
  const types: string[] = []
  if (prog.entrees.some((e) => e.nature === 'fait'))
    types.push(
      '# « Inconnu » : on ignore si le fait a eu lieu. « NonAccompli » : on sait qu’il n’a pas eu lieu.\ndéclaration énumération Fait:\n  -- Inconnu\n  -- NonAccompli\n  -- AccompliSansDate\n  -- AccompliLe contenu date',
    )
  const parType = new Map<string, Map<string, string>>()
  for (const s of prog.sorties) {
    const t = parType.get(s.type) ?? new Map<string, string>()
    for (const i of s.issues) t.set(i.nom, i.sens)
    parType.set(s.type, t)
  }
  for (const [t, issues] of parType)
    types.push(
      `déclaration énumération ${t}:\n${[...issues].map(([i, sens]) => `  # ${sens}\n  -- ${i}`).join('\n')}`,
    )
  if (elections.length) types.push(ELECTION_TYPES)

  const champ = nomDuChamp(a)
  const declaration = [
    `déclaration champ d'application ${champ}:`,
    '  entrée date_d_application contenu date',
    ...prog.entrees.map((e) => `  # ${e.sens}\n  entrée ${e.nom} contenu ${TYPES[e.nature]}`),
    ...elections.map((e) => e.entrees),
    ...prog.entrees
      .filter((e) => e.nature !== 'date')
      .flatMap((e) =>
        derivees(e).map(
          (d) =>
            `  interne ${d.nom} contenu ${d.type === 'booléen' ? 'booléen' : e.nature === 'fait' ? 'date' : e.nature}`,
        ),
      ),
    ...prog.sorties.flatMap((s) => s.internes.map((i) => `  interne ${i.nom} contenu booléen`)),
    ...elections.map((e) => e.internes),
    ...prog.sorties.map((s) => `  # ${s.titre}.\n  résultat ${s.nom} contenu ${s.type}`),
    ...prog.constantes.map((c) => `  # ${c.titre}.\n  résultat ${c.nom} contenu ${constante(c.mesure).type}`),
    ...elections.map((e) => e.sorties),
  ].join('\n')

  const etats = prog.entrees.map((e): string => {
    if (e.nature === 'fait')
      return `  définition ${e.nom}_ignoré égal à ${e.nom} = Inconnu
  définition ${e.nom}_non_accompli égal à ${e.nom} = NonAccompli
  définition ${e.nom}_daté égal à
    selon ${e.nom} sous forme -- AccompliLe contenu le : vrai -- n'importe quel : faux
  définition ${e.nom}_date égal à
    selon ${e.nom} sous forme -- AccompliLe contenu le : le -- n'importe quel : ${jour(0)}`
    if (e.nature === 'ternaire')
      return `  définition ${e.nom}_peut_être_vrai égal à non (${e.nom} = Présent contenu faux)
  définition ${e.nom}_peut_être_faux égal à non (${e.nom} = Présent contenu vrai)`
    if (e.nature === 'date') return ''
    return `  définition ${e.nom}_connu égal à non (${e.nom} = Absent)
  définition ${e.nom}_valeur égal à
    selon ${e.nom} sous forme -- Présent contenu connue : connue -- Absent : ${NEUTRES[e.nature]}`
  })
  const regles = [
    `champ d'application ${champ}:`,
    `  # Période certifiée : ${a.legiarti} et les versions des articles qu'il vise sont en vigueur ensemble.`,
    `  assertion date_d_application >= |${a.date_debut}|`,
    ...(a.date_fin ? [`  assertion date_d_application < |${a.date_fin}|`] : []),
    ...prog.admissible.map(
      (f) =>
        `  # Un fait accompli ne peut pas suivre la date d'observation.\n  assertion ${ecrire(f, natures)}`,
    ),
    '',
    ...etats.filter(Boolean),
    ...prog.sorties.flatMap((s) => [
      '',
      `  ${source(a, s.primitive.passage)}`,
      ...s.internes.map(
        (i) =>
          `  ${source(a, 'mesure' in s.primitive ? s.primitive.mesure.passage : s.primitive.passage)}\n  définition ${i.nom} égal à\n${plier(ecrire(i.formule, natures), '    ')}`,
      ),
      ...s.issues.map(
        (i) =>
          `  définition ${s.nom} sous condition\n${plier(ecrire(i.quand, natures), '    ')}\n  conséquence égal à ${s.type}.${i.nom}`,
      ),
    ]),
    ...prog.constantes.flatMap((c) => [
      '',
      `  ${source(a, c.primitive.passage)}`,
      `  définition ${c.nom} égal à ${constante(c.mesure).valeur}`,
    ]),
    ...prog.elections.flatMap((e, k) => [
      '',
      `  ${source(a, e.primitive.passage)}`,
      (elections[k] as { regles: string }).regles,
    ]),
  ].join('\n')

  let numero = 0
  const essais: string[] = []
  const essai = (titre: string, donnees: Donnees, champs: string[], attendu: string[]) => {
    const nom = `EssaiNoyau${++numero}`
    essais.push(
      [
        `#[test]\ndéclaration champ d'application ${nom}:\n  appel champ d'application ${champ}\n`,
        `champ d'application ${nom}:`,
        `  # Cas d'essai synthétique : ${titre}.`,
        `  définition appel.date_d_application égal à |${a.date_debut}|`,
        ...prog.entrees.map(
          (e) => `  définition appel.${e.nom} égal à ${valeurCatala(donnees[e.nom] ?? neutre(e))}`,
        ),
        ...champs.map((l) => `  définition appel.${l}`),
        ...attendu.map((l) => `  assertion appel.${l}`),
      ].join('\n'),
    )
  }
  const sansElection = prog.elections.flatMap((e) => [
    `${e.nom}_tour égal à 1`,
    `${e.nom}_suffrages_exprimés égal à 0`,
    `${e.nom}_candidats égal à []`,
    `${e.nom}_dépouillement_complet égal à faux`,
  ])
  for (const s of prog.sorties) {
    for (const b of s.bornes) {
      if (repondre(s, b.donnees) !== b.issue) throw new Error(`${s.nom}, ${b.titre} : attendu ${b.issue}`)
      essai(`${s.titre} ; ${b.titre}`, b.donnees, sansElection, [`${s.nom} = ${s.type}.${b.issue}`])
    }
    for (const d of s.essais) {
      const r = repondre(s, d)
      essai(`${s.titre} ; réponse prouvée : ${r}`, d, sansElection, [`${s.nom} = ${s.type}.${r}`])
    }
  }
  if (prog.constantes.length)
    essai(
      'les valeurs ne dépendent d’aucune donnée',
      {},
      sansElection,
      prog.constantes.map((c) => `${c.nom} = ${constante(c.mesure).valeur}`),
    )
  for (const e of prog.elections)
    for (const x of ESSAIS_ELECTION)
      essai(
        x.titre,
        {},
        [
          `${e.nom}_tour égal à ${x.tour}`,
          `${e.nom}_suffrages_exprimés égal à ${x.exprimes}`,
          `${e.nom}_dépouillement_complet égal à ${x.complet ? 'vrai' : 'faux'}`,
          `${e.nom}_candidats égal à [${x.candidats.map((c) => `Candidat { -- rang: ${c.rang} -- voix: ${c.voix} -- naissance: ${c.naissance ? `Présent contenu |${c.naissance}|` : 'Absent'} }`).join('; ')}]`,
        ],
        [`${e.nom} = ${x.attendu}`],
      )

  return `#### Article ${a.num}|${a.legiarti}

${a.texte}

Programme engendré par le noyau (\`@bugdeloi/noyau\`). Ne pas modifier : il est régénéré et comparé à chaque contrôle. Périmètre et
preuves : \`certificat.json\`, dans le même dossier.

\`\`\`catala
${types.length ? `${types.join('\n\n')}\n\n` : ''}${declaration}

${regles}
\`\`\`

Essais tirés des bornes du texte et des données manquantes.

\`\`\`catala
${essais.join('\n\n')}
\`\`\`
`
}
