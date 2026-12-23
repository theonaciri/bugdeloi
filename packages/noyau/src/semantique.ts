/**
 * Sens de chaque primitive, en deux écritures indépendantes :
 *
 * - les **règles** (`Sortie.issues`) travaillent sur des données partielles et deviennent le programme Catala ;
 * - le **contrat** (`Sortie.contrat`) dit la réponse du texte dans un monde où tout est connu, sans parler de données
 *   manquantes.
 *
 * `preuves.ts` démontre que les règles donnent une réponse exactement quand tous les mondes compatibles avec les données
 * connues la donnent. Les règles se trompent rarement dans un monde complet ; elles se trompent sur l'inconnu.
 */

import {
  cmp,
  type Donnees,
  type Entree,
  et,
  type Formule,
  n,
  non,
  ou,
  plus,
  type Terme,
  type Valeur,
  v,
  val,
} from './formule.ts'
import type {
  Autorisation,
  Delai,
  Designation,
  Limite,
  Mesure,
  Peine,
  Primitive,
  Unite,
  ValeurFixee,
} from './ir.ts'

export interface Issue {
  nom: string
  sens: string
  quand: Formule
}

/** Réponse du texte quand tout est connu. */
export interface Contrat {
  /** Variables d'un monde complet, rattachées aux entrées partielles. */
  faits: string[]
  ternaires: string[]
  quantites: string[]
  observation: string | null
  /** Lectures admises du texte : la même donnée connue peut mener à deux réponses. */
  lectures: string[]
  /** Corps SMT : numéro de l'issue, selon `m <fait>` (accompli), `j <fait>`, `b <ternaire>`, `q <quantité>` et `lecture`. */
  reponse: string
}

export interface Sortie {
  nom: string
  type: string
  titre: string
  /** Issues que le texte peut donner, dans l'ordre des numéros du contrat. Les deux abstentions suivent. */
  issues: Issue[]
  /** Formules partagées, nommées pour que le programme se lise. */
  internes: { nom: string; formule: Formule }[]
  contrat: Contrat
  /** Bornes du texte : données et issue attendue, écrites depuis la mesure et non depuis les règles. */
  bornes: { titre: string; donnees: Donnees; issue: string }[]
  essais: Donnees[]
  primitive: Primitive
}

export interface Constante {
  nom: string
  titre: string
  mesure: Mesure
  primitive: ValeurFixee | Peine
}

export interface Programme {
  entrees: Entree[]
  sorties: Sortie[]
  constantes: Constante[]
  elections: { nom: string; primitive: Extract<Primitive, { genre: 'élection' }> }[]
  /** Contraintes qu'un appel doit respecter : un fait accompli ne peut pas être postérieur à l'observation. */
  admissible: Formule[]
}

export const DONNEE_MANQUANTE = 'DonnéeManquante'
export const A_QUALIFIER = 'ÀQualifier'
export const OBSERVATION = 'date_d_observation'

/** Nom de variable tiré du texte. Le préfixe évite les mots réservés de Catala. */
export function nommer(prefixe: string, d: Designation, pris: Set<string>): string {
  const mots = d.texte
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
  let base = prefixe
  for (const m of mots) {
    if (base.length + m.length > 60) break
    base += `_${m}`
  }
  let nom = base
  for (let i = 2; pris.has(nom); i++) nom = `${base}_${i}`
  pris.add(nom)
  return nom
}

const peutEtre = (e: string, vrai: boolean) => v(`${e}_peut_être_${vrai ? 'vrai' : 'faux'}`)
const possibleAccompli = (f: string) => non(v(`${f}_non_accompli`))
const possibleAbsent = (f: string) => ou(v(`${f}_ignoré`), v(`${f}_non_accompli`))
const date = (f: string) => val(`${f}_date`)
const le = (jour: number): Valeur => ({ nature: 'fait', etat: 'date', jour })
const etat = (e: 'inconnu' | 'non' | 'sans_date'): Valeur => ({ nature: 'fait', etat: e })
const tern = (vrai: boolean | null): Valeur => ({ nature: 'ternaire', vrai })
/** Jour de référence des essais : 1er mars 2030, loin des bornes de version. */
export const JOUR_ESSAI = Math.floor(Date.UTC(2030, 2, 1) / 86_400_000)

/** Transforme « ce qui reste possible » en réponses : une réponse n'est donnée que si elle est la seule possible. */
function conclure(
  lectures: { nom: string; choix: Formule }[],
  possibles: { nom: string; sens: string; quand: Formule[] }[],
  prefixe: string,
): { issues: Issue[]; internes: Sortie['internes'] } {
  const internes: Sortie['internes'] = []
  const p = (i: number, l: number) =>
    `${prefixe}_peut_être_${i + 1}${lectures.length > 1 ? `_lecture_${l + 1}` : ''}`
  possibles.forEach((x, i) => {
    lectures.forEach((_, l) => {
      internes.push({ nom: p(i, l), formule: x.quand[l] as Formule })
    })
  })
  const seule = (i: number, l: number) =>
    et(v(p(i, l)), ...possibles.flatMap((_, k) => (k === i ? [] : [non(v(p(k, l)))])))
  const admise = (l: number) => (lectures[l] as { choix: Formule }).choix
  const seulePartout = (i: number) =>
    et(...lectures.map((_, l) => (lectures.length > 1 ? ou(non(admise(l)), seule(i, l)) : seule(i, l))))
  const tranchee = (l: number) => ou(...possibles.map((_, i) => seule(i, l)))
  const manque = ou(
    ...lectures.map((_, l) => (lectures.length > 1 ? et(admise(l), non(tranchee(l))) : non(tranchee(l)))),
  )
  const issues: Issue[] = possibles.map((x, i) => ({ nom: x.nom, sens: x.sens, quand: seulePartout(i) }))
  issues.push({ nom: DONNEE_MANQUANTE, sens: 'Une donnée inconnue peut changer la réponse.', quand: manque })
  if (lectures.length > 1)
    issues.push({
      nom: A_QUALIFIER,
      sens: 'Tout est connu, mais les deux lectures du texte donnent des réponses différentes.',
      quand: et(non(manque), ...possibles.map((_, i) => non(seulePartout(i)))),
    })
  return { issues, internes }
}

const UNITE_NOM: Record<Unite, string> = {
  centime: '€',
  millionième: '%',
  jour: 'jours',
  mois: 'mois',
  an: 'ans',
  heure: 'heures',
  point: 'points',
  unité: '',
  classe: 'classe',
}
export function ecrireMesure(m: Mesure): string {
  const x = m.unite === 'centime' ? m.valeur / 100 : m.unite === 'millionième' ? m.valeur / 10_000 : m.valeur
  return `${new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 4 }).format(x).replace(/\s/g, ' ')} ${UNITE_NOM[m.unite]}`.trim()
}

function delai(d: Delai, prog: Programme, pris: Set<string>, partages: Map<string, string>): Sortie {
  const partager = (prefixe: string, x: Designation, nature: Entree['nature'], sens: string) => {
    const cle = `${prefixe}:${x.passage.debut}:${x.texte}`
    const deja = partages.get(cle)
    if (deja) return deja
    const nom = nommer(prefixe, x, pris)
    partages.set(cle, nom)
    prog.entrees.push({ nom, nature, sens })
    if (nature === 'fait')
      prog.admissible.push(ou(non(v(`${nom}_daté`)), cmp(date(nom), '<=', val(OBSERVATION))))
    return nom
  }
  const a = partager('départ', d.depart, 'fait', `Fait qui ouvre le délai : ${d.depart.texte}.`)
  const t = partager('acte', d.acte, 'fait', `Acte à accomplir : ${d.acte.texte}.`)
  const u = d.exception
    ? partager('circonstance', d.exception.circonstance, 'ternaire', d.exception.circonstance.texte)
    : null
  const x = d.exclusion
    ? partager(
        'exclusion',
        d.exclusion,
        'ternaire',
        `On est ${d.exclusion.texte.replace(/^le cas/, 'dans le cas')}.`,
      )
    : null
  const lecture = d.depart_discute ? nommer('lecture_départ', { ...d.depart, texte: 'compté' }, pris) : null
  if (lecture)
    prog.entrees.push({
      nom: lecture,
      nature: 'ternaire',
      sens: '« À compter de » : vrai si le jour du départ est le premier jour du délai, faux s’il ne compte pas. Absent : lecture non choisie.',
    })
  const o = val(OBSERVATION)
  const long = d.mesure.valeur
  const court = d.exception?.mesure.valeur ?? long
  /** Dernier jour utile, selon la lecture. */
  const lectures = lecture
    ? [
        { nom: 'jour du départ non compté', choix: peutEtre(lecture, false), retrait: 0 },
        { nom: 'jour du départ compté', choix: peutEtre(lecture, true), retrait: 1 },
      ]
    : [{ nom: 'unique', choix: et(), retrait: 0 }]
  const aConnu = v(`${a}_daté`)
  const tConnu = v(`${t}_daté`)
  const champ = et(...(x ? [peutEtre(x, false)] : []), possibleAccompli(a))
  /** Vrai si `f(durée)` tient pour une durée que la circonstance laisse possible. */
  const selonDuree = (f: (jours: number) => Formule): Formule =>
    u ? ou(et(peutEtre(u, false), f(long)), et(peutEtre(u, true), f(court))) : f(long)
  const parLecture = (f: (retrait: number) => Formule) => lectures.map((l) => f(l.retrait))
  const { issues, internes } = conclure(
    lectures,
    [
      {
        nom: 'DansLeDélai',
        sens: "L'acte est accompli au plus tard le dernier jour du délai.",
        quand: parLecture((r) =>
          et(
            champ,
            possibleAccompli(t),
            ou(
              non(aConnu),
              et(aConnu, non(tConnu), cmp(date(a), '<', o)),
              et(
                aConnu,
                tConnu,
                cmp(date(a), '<', date(t)),
                selonDuree((j) => cmp(date(t), '<=', plus(date(a), j - r))),
              ),
            ),
          ),
        ),
      },
      {
        nom: 'EnCours',
        sens: "L'acte n'est pas accompli et le délai court encore.",
        quand: parLecture((r) =>
          et(
            champ,
            possibleAbsent(t),
            ou(
              non(aConnu),
              selonDuree((j) => cmp(o, '<=', plus(date(a), j - r))),
            ),
          ),
        ),
      },
      {
        nom: 'Dépassé',
        sens: "Le délai a expiré sans l'acte, ou l'acte est venu après.",
        quand: parLecture((r) => {
          const apres = (q: Terme) => selonDuree((j) => cmp(q, '>', plus(date(a), j - r)))
          return et(
            champ,
            ou(
              non(aConnu),
              et(possibleAbsent(t), apres(o)),
              et(possibleAccompli(t), non(tConnu), apres(o)),
              et(tConnu, apres(date(t))),
            ),
          )
        }),
      },
      {
        nom: 'ActeAntérieur',
        sens: "L'acte précède le fait qui ouvre le délai : le texte ne dit pas ce qu'il vaut.",
        quand: parLecture(() =>
          et(
            champ,
            possibleAccompli(t),
            ou(non(tConnu), et(aConnu, cmp(date(t), '<', date(a))), et(non(aConnu), cmp(date(t), '<', o))),
          ),
        ),
      },
      {
        nom: 'OrdreDuJourÀÉtablir',
        sens: "L'acte a la même date que le fait qui ouvre le délai : la date seule ne dit pas lequel est venu en premier.",
        quand: parLecture(() =>
          et(
            champ,
            possibleAccompli(t),
            ou(non(et(aConnu, tConnu)), et(aConnu, tConnu, cmp(date(a), '=', date(t)))),
          ),
        ),
      },
      {
        nom: 'HorsChamp',
        sens: "Le délai n'a pas commencé, ou le texte exclut ce cas.",
        quand: parLecture(() => ou(...(x ? [peutEtre(x, true)] : []), possibleAbsent(a))),
      },
    ],
    nommer('délai', { ...d.acte, texte: '' }, pris),
  )
  const nom = nommer('situation', d.acte, pris)
  const duree = u ? `(ite |b ${u}| ${court} ${long})` : `${long}`
  const fin = `(+ |j ${a}| (- ${duree} ${lecture ? '(ite (= lecture 1) 1 0)' : '0'}))`
  const J = JOUR_ESSAI
  /** Assez loin pour que tout acte essayé soit déjà passé. */
  const tard = J + long + 60
  const base = (
    acte: Valeur,
    observation: number,
    urgence: boolean | null = false,
    depart: Valeur = le(J),
    choix: boolean | null = false,
  ): Donnees => ({
    [OBSERVATION]: { nature: 'date', jour: observation },
    [a]: depart,
    [t]: acte,
    ...(u ? { [u]: tern(urgence) } : {}),
    ...(x ? { [x]: tern(false) } : {}),
    ...(lecture ? { [lecture]: tern(choix) } : {}),
  })
  const bornes: Sortie['bornes'] = [
    { titre: 'acte le jour du départ', donnees: base(le(J), tard), issue: 'OrdreDuJourÀÉtablir' },
    { titre: 'acte le lendemain du départ', donnees: base(le(J + 1), tard), issue: 'DansLeDélai' },
  ]
  for (const [urgence, m] of [
    [false, d.mesure],
    ...(d.exception ? [[true, d.exception.mesure] as const] : []),
  ] as [boolean, Mesure][]) {
    const j = m.valeur
    const quoi = urgence ? `${j} jours, délai réduit` : `${j} jours`
    bornes.push(
      {
        titre: `${quoi} : acte le dernier jour`,
        donnees: base(le(J + j), tard, urgence),
        issue: 'DansLeDélai',
      },
      {
        titre: `${quoi} : acte le lendemain`,
        donnees: base(le(J + j + 1), tard, urgence),
        issue: 'Dépassé',
      },
      {
        titre: `${quoi} : rien au dernier jour`,
        donnees: base(etat('non'), J + j, urgence),
        issue: 'EnCours',
      },
      {
        titre: `${quoi} : rien le lendemain`,
        donnees: base(etat('non'), J + j + 1, urgence),
        issue: 'Dépassé',
      },
    )
    if (lecture)
      bornes.push({
        titre: `${quoi} : dernier jour, lecture non choisie`,
        donnees: base(le(J + j), tard, urgence, le(J), null),
        issue: A_QUALIFIER,
      })
  }
  return {
    nom,
    type: 'SituationDuDélai',
    titre: `${d.acte.texte} : ${ecrireMesure(d.mesure)}${d.exception ? `, ${ecrireMesure(d.exception.mesure)} en cas d’${d.exception.circonstance.texte}` : ''}, départ : ${d.depart.texte}`,
    issues,
    internes,
    primitive: d,
    contrat: {
      faits: [a, t],
      ternaires: [u, x].filter((e): e is string => e !== null),
      quantites: [],
      observation: OBSERVATION,
      lectures: lecture ? [lecture] : [],
      reponse: `(ite (or ${x ? `|b ${x}|` : 'false'} (not |m ${a}|)) 5
  (ite (not |m ${t}|) (ite (<= |${OBSERVATION}| ${fin}) 1 2)
    (ite (< |j ${t}| |j ${a}|) 3 (ite (= |j ${t}| |j ${a}|) 4 (ite (<= |j ${t}| ${fin}) 0 2)))))`,
    },
    bornes,
    essais: [
      base(etat('inconnu'), J + 5),
      base(etat('sans_date'), tard),
      base(le(J - 1), J + 5),
      base(etat('non'), J, false, etat('non')),
      base(etat('non'), J + 5, null),
      base(le(J + court + 1), tard, null),
      base(le(J + 1), tard, null, le(J), null),
      base(etat('non'), J + 400, null, le(J), null),
      ...(x
        ? [
            { ...base(le(J + 1), tard), [x]: tern(true) },
            { ...base(le(J + 1), tard), [x]: tern(null) },
          ]
        : []),
    ],
  }
}

function autorisation(d: Autorisation, prog: Programme, pris: Set<string>): Sortie {
  const fait = (prefixe: string, x: Designation, sens: string) => {
    const nom = nommer(prefixe, x, pris)
    prog.entrees.push({ nom, nature: 'fait', sens })
    prog.admissible.push(ou(non(v(`${nom}_daté`)), cmp(date(nom), '<=', val(OBSERVATION))))
    return nom
  }
  const a = fait('acte', d.acte, `Acte dont on cherche si ce texte l'autorisait : ${d.acte.texte}.`)
  const ps = d.prealables.map((p) => fait('préalable', p, `Doit précéder l'acte : ${p.texte}.`))
  const c = d.circonstance ? nommer('circonstance', d.circonstance, pris) : null
  if (c)
    prog.entrees.push({ nom: c, nature: 'ternaire', sens: `${d.circonstance?.texte}, à la date de l'acte.` })
  const o = val(OBSERVATION)
  const aConnu = v(`${a}_daté`)
  const connu = (p: string) => v(`${p}_daté`)
  const { issues, internes } = conclure(
    [{ nom: 'unique', choix: et() }],
    [
      {
        nom: 'Autorisé',
        sens: 'La circonstance est établie et chaque préalable précède l’acte.',
        quand: [
          et(
            possibleAccompli(a),
            ...(c ? [peutEtre(c, true)] : []),
            ...ps.map((p) =>
              et(
                possibleAccompli(p),
                ou(
                  non(connu(p)),
                  et(aConnu, cmp(date(p), '<', date(a))),
                  et(non(aConnu), cmp(date(p), '<', o)),
                ),
              ),
            ),
          ),
        ],
      },
      {
        nom: 'NonAutoriséParCeTexte',
        sens: 'La circonstance manque, ou un préalable manque ou vient après l’acte. Un autre texte peut autoriser l’acte.',
        quand: [
          et(
            possibleAccompli(a),
            ou(
              ...(c ? [peutEtre(c, false)] : []),
              ...ps.map((p) =>
                ou(
                  possibleAbsent(p),
                  non(aConnu),
                  et(connu(p), cmp(date(p), '>', date(a))),
                  et(non(connu(p)), cmp(date(a), '<', o)),
                ),
              ),
            ),
          ),
        ],
      },
      {
        nom: 'OrdreDuJourÀÉtablir',
        sens: 'Un préalable a la même date que l’acte : la date seule ne dit pas lequel est venu en premier.',
        quand: [
          et(
            possibleAccompli(a),
            ...(c ? [peutEtre(c, true)] : []),
            ...ps.map((p) =>
              et(possibleAccompli(p), ou(non(et(connu(p), aConnu)), cmp(date(p), '<=', date(a)))),
            ),
            ou(non(aConnu), ...ps.map((p) => ou(non(connu(p)), cmp(date(p), '=', date(a))))),
          ),
        ],
      },
      {
        nom: 'ActeNonAccompli',
        sens: "L'acte n'a pas eu lieu à la date d'observation.",
        quand: [possibleAbsent(a)],
      },
    ],
    nommer('autorisation', { ...d.acte, texte: '' }, pris),
  )
  const J = JOUR_ESSAI
  const monde = (acte: Valeur, preal: Valeur[], circ: boolean | null = true): Donnees => ({
    [OBSERVATION]: { nature: 'date', jour: J + 60 },
    [a]: acte,
    ...Object.fromEntries(ps.map((p, i) => [p, preal[i] ?? le(J)])),
    ...(c ? { [c]: tern(circ) } : {}),
  })
  const avant = ps.map(() => le(J + 9))
  return {
    nom: nommer('situation', d.acte, pris),
    type: 'SituationDeLActe',
    titre: `${d.acte.texte} : ${d.circonstance ? `en cas d’${d.circonstance.texte}, ` : ''}après ${d.prealables.map((p) => p.texte).join(' et après ')}`,
    issues,
    internes,
    primitive: d,
    contrat: {
      faits: [a, ...ps],
      ternaires: c ? [c] : [],
      quantites: [],
      observation: OBSERVATION,
      lectures: [],
      reponse: `(ite (not |m ${a}|) 3
  (ite (or ${c ? `(not |b ${c}|)` : 'false'} ${ps.map((p) => `(not |m ${p}|) (> |j ${p}| |j ${a}|)`).join(' ')}) 1
    (ite (or ${ps.map((p) => `(= |j ${p}| |j ${a}|)`).join(' ')}) 2 0)))`,
    },
    bornes: [
      { titre: 'préalables la veille', donnees: monde(le(J + 10), avant), issue: 'Autorisé' },
      ...ps.flatMap((_, i) => [
        {
          titre: `préalable ${i + 1} le même jour`,
          donnees: monde(
            le(J + 10),
            avant.map((x, k) => (k === i ? le(J + 10) : x)),
          ),
          issue: 'OrdreDuJourÀÉtablir',
        },
        {
          titre: `préalable ${i + 1} le lendemain`,
          donnees: monde(
            le(J + 10),
            avant.map((x, k) => (k === i ? le(J + 11) : x)),
          ),
          issue: 'NonAutoriséParCeTexte',
        },
        {
          titre: `préalable ${i + 1} jamais accompli`,
          donnees: monde(
            le(J + 10),
            avant.map((x, k) => (k === i ? etat('non') : x)),
          ),
          issue: 'NonAutoriséParCeTexte',
        },
        {
          titre: `préalable ${i + 1} ignoré`,
          donnees: monde(
            le(J + 10),
            avant.map((x, k) => (k === i ? etat('inconnu') : x)),
          ),
          issue: DONNEE_MANQUANTE,
        },
      ]),
    ],
    essais: [
      monde(etat('non'), avant),
      ...(c ? [monde(le(J + 10), avant, false), monde(le(J + 10), avant, null)] : []),
      monde(etat('sans_date'), avant),
    ],
  }
}

function limite(d: Limite, prog: Programme, pris: Set<string>): Sortie {
  const nature =
    d.mesure.unite === 'centime'
      ? 'argent'
      : d.mesure.unite === 'unité' || d.mesure.unite === 'point'
        ? 'entier'
        : 'décimal'
  const suffixe = !['centime', 'millionième', 'unité'].includes(d.mesure.unite)
    ? ` en ${UNITE_NOM[d.mesure.unite]}`
    : ''
  const q = nommer(`valeur${suffixe.replaceAll(' ', '_')}`, d.objet, pris)
  prog.entrees.push({ nom: q, nature, sens: `${d.objet.texte}${suffixe}.` })
  const max = d.sens === 'maximum'
  const borne =
    nature === 'décimal' && d.mesure.unite !== 'millionième' ? d.mesure.valeur * 1_000_000 : d.mesure.valeur
  const connu = v(`${q}_connu`)
  const x = val(`${q}_valeur`)
  const { issues, internes } = conclure(
    [{ nom: 'unique', choix: et() }],
    [
      {
        nom: 'Respectée',
        sens: 'La valeur est permise. La limite elle-même est permise.',
        quand: [ou(non(connu), cmp(x, max ? '<=' : '>=', n(borne)))],
      },
      {
        nom: 'NonRespectée',
        sens: 'La valeur est au-delà de la limite.',
        quand: [ou(non(connu), cmp(x, max ? '>' : '<', n(borne)))],
      },
    ],
    nommer('limite', { ...d.objet, texte: '' }, pris),
  )
  const donner = (k: number | null): Donnees => ({ [q]: { nature, n: k } })
  const dehors = max ? 1 : -1
  return {
    nom: nommer('respect', d.objet, pris),
    type: 'RespectDeLaLimite',
    titre: `${d.objet.texte} : ${max ? 'au plus' : 'au moins'} ${ecrireMesure(d.mesure)}`,
    issues,
    internes,
    primitive: d,
    contrat: {
      faits: [],
      ternaires: [],
      quantites: [q],
      observation: null,
      lectures: [],
      reponse: `(ite (${max ? '>' : '<'} |q ${q}| ${borne}) 1 0)`,
    },
    bornes: [
      { titre: 'exactement la limite', donnees: donner(borne), issue: 'Respectée' },
      { titre: 'le plus petit écart au-delà', donnees: donner(borne + dehors), issue: 'NonRespectée' },
      { titre: 'le plus petit écart en deçà', donnees: donner(borne - dehors), issue: 'Respectée' },
      { titre: 'valeur inconnue', donnees: donner(null), issue: DONNEE_MANQUANTE },
    ],
    essais: [],
  }
}

/** Programme de l'article : les règles de chaque primitive, sur des entrées partagées. */
export function programmer(primitives: Primitive[]): Programme {
  const prog: Programme = { entrees: [], sorties: [], constantes: [], elections: [], admissible: [] }
  const pris = new Set<string>([OBSERVATION])
  const partages = new Map<string, string>()
  if (primitives.some((p) => p.genre === 'délai' || p.genre === 'autorisation'))
    prog.entrees.push({
      nom: OBSERVATION,
      nature: 'date',
      sens: "Jour où l'on regarde la situation. Rien n'est supposé de la suite.",
    })
  for (const p of primitives) {
    if (p.genre === 'délai') prog.sorties.push(delai(p, prog, pris, partages))
    else if (p.genre === 'autorisation') prog.sorties.push(autorisation(p, prog, pris))
    else if (p.genre === 'limite') prog.sorties.push(limite(p, prog, pris))
    else if (p.genre === 'valeur_fixée')
      prog.constantes.push({
        nom: nommer(
          `fixé${!['centime', 'millionième', 'unité'].includes(p.mesure.unite) ? `_en_${UNITE_NOM[p.mesure.unite]}` : ''}`,
          p.objet,
          pris,
        ),
        titre: p.objet.texte,
        mesure: p.mesure,
        primitive: p,
      })
    else if (p.genre === 'peine') {
      const peines: [string, string, Mesure | null][] = [
        [
          `emprisonnement_en_${p.emprisonnement?.unite === 'an' ? 'ans' : 'mois'}`,
          'Emprisonnement',
          p.emprisonnement,
        ],
        ['amende', 'Amende', p.amende],
        ['classe_de_contravention', "Classe de contravention dont l'amende s'applique", p.classe],
      ]
      for (const [nom, titre, mesure] of peines)
        if (mesure)
          prog.constantes.push({
            nom: nommer(nom, { ...p.faits, texte: '' }, pris).replace(/_$/, ''),
            titre: `${titre} prévu${titre === 'Emprisonnement' ? '' : 'e'} pour : ${p.faits.texte}`,
            mesure,
            primitive: p,
          })
    } else if (p.genre === 'élection')
      prog.elections.push({ nom: nommer('élection', p.fonction, pris), primitive: p })
  }
  return prog
}
