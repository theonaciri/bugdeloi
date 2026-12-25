/**
 * Obligations de preuve, écrites en SMT-LIB. Chacune est une question fermée : `unsat` veut dire « aucun
 * contre-exemple », `sat` « ce cas existe ». Toute autre réponse, `unknown` comprise, est un échec.
 */
import { smt, smtEntree } from './formule.ts'
import { A_QUALIFIER, DONNEE_MANQUANTE, OBSERVATION, type Programme, type Sortie } from './semantique.ts'

export interface Obligation {
  id: string
  enonce: string
  attendu: 'sat' | 'unsat'
  smt: string
}

/** Une variable d'un monde complet, avec sa sorte et ce qui la relie à la donnée partielle. */
function monde(s: Sortie) {
  const { faits, ternaires, quantites, lectures, observation } = s.contrat
  const vars = [
    ...faits.flatMap((x) => [
      [`m ${x}`, 'Bool'],
      [`j ${x}`, 'Int'],
    ]),
    ...ternaires.map((x) => [`b ${x}`, 'Bool']),
    ...quantites.map((x) => [`q ${x}`, 'Int']),
  ] as [string, string][]
  const params = [...vars.map(([x, t]) => `(|${x}| ${t})`), '(lecture Int)'].join(' ')
  const liens = [
    ...faits.map(
      (x) => `(ite (= |${x} état| 0) (=> |m ${x}| (<= |j ${x}| |${observation}|))
    (ite (= |${x} état| 1) (not |m ${x}|)
    (ite (= |${x} état| 2) (and |m ${x}| (<= |j ${x}| |${observation}|))
      (and |m ${x}| (= |j ${x}| |${x} jour|)))))`,
    ),
    ...ternaires.map((x) => `(=> (= |${x} état| 1) (not |b ${x}|)) (=> (= |${x} état| 2) |b ${x}|)`),
    ...quantites.map((x) => `(=> |${x}_connu| (= |q ${x}| |${x}_valeur|))`),
    lectures[0]
      ? `(or (and (= lecture 0) (not (= |${lectures[0]} état| 2))) (and (= lecture 1) (not (= |${lectures[0]} état| 1))))`
      : '(= lecture 0)',
  ]
  const nommes = (k: number) => vars.map(([x, t]) => [`${x} @${k}`, t] as const)
  return {
    definitions: [
      `(define-fun texte (${params}) Int\n  ${s.contrat.reponse})`,
      `(define-fun compatible (${params}) Bool\n  (and ${liens.join('\n    ')}))`,
    ],
    /** Monde libre numéro `k` : variables à déclarer ou à lier, et appels. */
    libre: (k: number, lecture: string) => {
      const noms = nommes(k)
      const args = [...noms.map(([x]) => `|${x}|`), lecture].join(' ')
      return {
        constantes: noms.map(([x, t]) => `(declare-const |${x}| ${t})`),
        liees: noms.map(([x, t]) => `(|${x}| ${t})`).join(' '),
        texte: `(texte ${args})`,
        compatible: `(compatible ${args})`,
      }
    },
  }
}

const q = (nom: string) => `|issue ${nom}|`

/**
 * Deux versions d'une même sortie donnent-elles la même réponse à toute donnée admise ? Sert à reconnaître une altération
 * sans effet : elle ne compte pas comme un défaut que les preuves auraient manqué.
 */
export function equivalence(prog: Programme, a: Sortie, b: Sortie): Obligation {
  const dire = (s: Sortie, v: string) => {
    const locales = new Set(s.internes.map((i) => `|${i.nom}|`))
    const renommer = (f: string) =>
      f.replace(/\|[^|]+\|/g, (x) => (locales.has(x) ? `|${v} ${x.slice(1)}` : x))
    return [
      ...s.internes.map((i) => `(define-fun ${renommer(`|${i.nom}|`)} () Bool ${renommer(smt(i.formule))})`),
      ...s.issues.map((i) => `(define-fun |${v} issue ${i.nom}| () Bool ${renommer(smt(i.quand))})`),
    ]
  }
  return {
    id: `${a.nom}.équivalence`,
    enonce: 'Les deux versions répondent toujours la même chose.',
    attendu: 'unsat',
    smt: [
      ...prog.entrees.flatMap(smtEntree),
      ...prog.admissible.map((f) => `(assert ${smt(f)})`),
      ...dire(a, 'a'),
      ...dire(b, 'b'),
      `(assert (or ${a.issues.map((i) => `(not (= |a issue ${i.nom}| |b issue ${i.nom}|))`).join(' ')}))`,
    ].join('\n'),
  }
}

function obligationsDe(s: Sortie, prog: Programme): Obligation[] {
  const m = monde(s)
  const utiles = new Set([
    ...s.contrat.faits,
    ...s.contrat.ternaires,
    ...s.contrat.quantites,
    ...s.contrat.lectures,
    OBSERVATION,
  ])
  const entrees = prog.entrees.filter((e) => utiles.has(e.nom))
  const noms = new Set(entrees.map((e) => e.nom))
  const admissible = prog.admissible
    .map(smt)
    .filter((f) =>
      [...f.matchAll(/\|([^|]+)\|/g)].every(
        ([, x]) => noms.has((x ?? '').replace(/_(?:daté|date)$/, '')) || noms.has(x ?? ''),
      ),
    )
  const prelude = [
    ...entrees.flatMap(smtEntree),
    ...admissible.map((f) => `(assert ${f})`),
    ...m.definitions,
    ...s.internes.map((i) => `(define-fun |${i.nom}| () Bool ${smt(i.formule)})`),
    ...s.issues.map((i) => `(define-fun ${q(i.nom)} () Bool ${smt(i.quand)})`),
  ].join('\n')
  const [w1, w2] = [m.libre(1, 'l1'), m.libre(2, 'l1')]
  const deuxMondes = ['(declare-const l1 Int)', ...w1.constantes, ...w2.constantes].join('\n')
  const out: Obligation[] = []
  const dire = (id: string, enonce: string, attendu: 'sat' | 'unsat', corps: string) =>
    out.push({ id: `${s.nom}.${id}`, enonce, attendu, smt: `${prelude}\n${corps}` })

  dire(
    'couverture',
    'Toute donnée admise reçoit une réponse.',
    'unsat',
    `(assert (not (or ${s.issues.map((i) => q(i.nom)).join(' ')})))`,
  )
  dire(
    'exclusivité',
    'Aucune donnée ne reçoit deux réponses.',
    'unsat',
    `(assert (or ${s.issues.flatMap((i, a) => s.issues.slice(a + 1).map((k) => `(and ${q(i.nom)} ${q(k.nom)})`)).join(' ')}))`,
  )
  // Sans cette preuve, les suivantes seraient vraies faute de monde à examiner.
  dire(
    'monde',
    'Toute donnée admise correspond à au moins un monde complet.',
    'unsat',
    `(assert (forall (${w1.liees} (l1 Int)) (not ${w1.compatible})))`,
  )
  s.issues.forEach((i, k) => {
    dire(
      `atteinte.${i.nom}`,
      `La réponse « ${i.nom} » se produit au moins une fois.`,
      'sat',
      `(assert ${q(i.nom)})`,
    )
    if (i.nom === DONNEE_MANQUANTE)
      dire(
        'abstention',
        '« Donnée manquante » n’est dite que si deux compléments des données donnent deux réponses.',
        'unsat',
        `(assert ${q(i.nom)})\n(assert (forall (${w1.liees} ${w2.liees} (l1 Int)) (=> (and ${w1.compatible} ${w2.compatible}) (= ${w1.texte} ${w2.texte}))))`,
      )
    else if (i.nom === A_QUALIFIER) {
      dire(
        'qualification.faits',
        '« À qualifier » n’est dit que si, dans chaque lecture, les données suffisent.',
        'unsat',
        `${deuxMondes}\n(assert ${q(i.nom)})\n(assert (and ${w1.compatible} ${w2.compatible} (not (= ${w1.texte} ${w2.texte}))))`,
      )
      const [z, u] = [m.libre(1, '0'), m.libre(1, '1')]
      dire(
        'qualification.lectures',
        '« À qualifier » n’est dit que si les deux lectures donnent des réponses différentes.',
        'unsat',
        `(assert ${q(i.nom)})\n(assert (forall (${z.liees}) (=> (and ${z.compatible} ${u.compatible}) (= ${z.texte} ${u.texte}))))`,
      )
    } else
      dire(
        `solidité.${i.nom}`,
        `« ${i.nom} » reste la réponse du texte quelles que soient les données inconnues et les lectures non choisies.`,
        'unsat',
        `(declare-const l1 Int)\n${w1.constantes.join('\n')}\n(assert (and ${q(i.nom)} ${w1.compatible} (not (= ${w1.texte} ${k}))))`,
      )
  })
  s.bornes.forEach((b, k) => {
    const fixe = Object.entries(b.donnees).map(([nom, x]) => {
      if (x.nature === 'date') return `(= |${nom}| ${x.jour})`
      if (x.nature === 'fait') {
        const e = { inconnu: 0, non: 1, sans_date: 2, date: 3 }[x.etat]
        return `(= |${nom} état| ${e})${x.etat === 'date' ? ` (= |${nom} jour| ${x.jour})` : ''}`
      }
      if (x.nature === 'ternaire') return `(= |${nom} état| ${x.vrai === null ? 0 : x.vrai ? 2 : 1})`
      return x.n === null
        ? `(not |${nom}_connu|)`
        : `|${nom}_connu| (= |${nom} brut| ${x.n < 0 ? `(- ${-x.n})` : x.n})`
    })
    // Une borne impossible serait « prouvée » sans rien dire.
    dire(
      `borne.${k + 1}.possible`,
      `${b.titre} : le cas est admis.`,
      'sat',
      `(assert (and ${fixe.join(' ')}))`,
    )
    dire(
      `borne.${k + 1}`,
      `${b.titre} : « ${b.issue} ».`,
      'unsat',
      `(assert (and ${fixe.join(' ')}))\n(assert (not ${q(b.issue)}))`,
    )
  })
  return out
}

/**
 * Élection : la preuve porte sur deux ou trois candidats quelconques, donc sur une liste de toute longueur. Deux élus
 * différents formeraient une paire où chacun bat l'autre.
 */
export function obligationsElection(
  nom: string,
  bat = '(or (> va vb) (and (= va vb) (< na nb)))',
): Obligation[] {
  const prelude = [
    ...['i', 'j', 'k'].flatMap((c) => [
      `(declare-const v${c} Int)`,
      `(declare-const n${c} Int)`,
      `(assert (>= v${c} 0))`,
    ]),
    '(declare-const |exprimés| Int)',
    '(assert (<= (+ vi vj vk) |exprimés|))',
    '(define-fun absolue ((v Int)) Bool (> (* 2 v) |exprimés|))',
    `(define-fun bat ((va Int) (na Int) (vb Int) (nb Int)) Bool ${bat})`,
  ].join('\n')
  const o = (id: string, enonce: string, attendu: 'sat' | 'unsat', corps: string): Obligation => ({
    id: `${nom}.${id}`,
    enonce,
    attendu,
    smt: `${prelude}\n${corps}`,
  })
  return [
    o(
      'unicité.absolue',
      'Deux candidats ne peuvent pas avoir chacun la majorité absolue.',
      'unsat',
      '(assert (and (absolue vi) (absolue vj)))',
    ),
    o(
      'unicité.relative',
      'Au dernier tour, deux candidats ne peuvent pas être élus tous les deux.',
      'unsat',
      '(assert (and (bat vi ni vj nj) (bat vj nj vi ni)))',
    ),
    o(
      'ordre',
      'Battre se transmet : un premier existe dès que personne n’est à égalité parfaite.',
      'unsat',
      '(assert (and (bat vi ni vj nj) (bat vj nj vk nk) (not (bat vi ni vk nk))))',
    ),
    o(
      'départage',
      'Seuls deux candidats de mêmes voix et de même naissance restent sans départage.',
      'unsat',
      '(assert (and (not (bat vi ni vj nj)) (not (bat vj nj vi ni)) (not (and (= vi vj) (= ni nj)))))',
    ),
    o(
      'âge',
      'À égalité de voix, le candidat né le premier l’emporte.',
      'unsat',
      '(assert (and (= vi vj) (< ni nj) (not (bat vi ni vj nj))))',
    ),
    o(
      'majorité',
      'Au dernier tour, plus de voix suffit pour battre.',
      'unsat',
      '(assert (and (> vi vj) (not (bat vi ni vj nj))))',
    ),
    o(
      'voix',
      'L’âge ne fait jamais passer un candidat devant un autre qui a plus de voix.',
      'unsat',
      '(assert (and (bat vi ni vj nj) (< vi vj)))',
    ),
    o(
      'sans_suffrage',
      'Personne n’a la majorité absolue sans suffrage exprimé.',
      'unsat',
      '(assert (and (= |exprimés| 0) (absolue vi)))',
    ),
    o('atteinte.absolue', 'La majorité absolue est possible.', 'sat', '(assert (absolue vi))'),
    o(
      'atteinte.âge',
      'Le départage par l’âge se produit.',
      'sat',
      '(assert (and (= vi vj) (> vi 0) (bat vi ni vj nj)))',
    ),
  ]
}

export function obligations(prog: Programme): Obligation[] {
  return [
    ...prog.sorties.flatMap((s) => obligationsDe(s, prog)),
    ...prog.elections.flatMap((e) => obligationsElection(e.nom)),
  ]
}
