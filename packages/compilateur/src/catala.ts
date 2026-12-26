/** Catala engendré depuis la représentation. Même entrée, même fichier, octet pour octet. Personne n'écrit ce code. */
import { type Fait, type Formule, faitsDe, type Regle, sousTermes, type Terme, termes } from './contrat.ts'
import {
  appliquer,
  constante,
  type Donnee,
  type Donnees,
  garde,
  lireDonnee,
  monde,
  typer,
  unite,
  type Valeur,
} from './logique.ts'
import { isoDe, type Source, type Unite } from './source.ts'

const TYPES: Record<Unite, string> = {
  centime: 'argent',
  part: 'décimal',
  jour: 'décimal',
  mois: 'décimal',
  heure: 'décimal',
  nombre: 'décimal',
  date: 'date',
}
const signe = (x: bigint) => (x < 0n ? '-' : '')
const ecrire = (v: Valeur): string => {
  if (v.unite === 'date') return `|${isoDe(Number(v.n))}|`
  const n = v.n < 0n ? -v.n : v.n
  if (v.unite === 'centime') return `${signe(v.n)}${n / 100n},${String(n % 100n).padStart(2, '0')} €`
  return v.d === 1n ? `${signe(v.n)}${n},0` : `(${signe(v.n)}${n},0 / ${v.d},0)`
}
const typeDe = (f: Fait) => (f.nature === 'oui_non' ? 'booléen' : TYPES[unite(f).unite])

function terme(t: Terme, faits: Map<string, Fait>): string {
  if ('fait' in t) {
    const f = faits.get(t.fait) as Fait
    const { k } = unite(f)
    return f.nature === 'nombre' && k !== 1n ? `(v_${t.fait} * ${k},0)` : `v_${t.fait}`
  }
  if ('mesure' in t) return ecrire({ ...constante(t.mesure.t) })
  if ('decale' in t) {
    const c = constante(t.de.t)
    const n = `${t.sens < 0 ? '-' : ''}${c.n}`
    const a = terme(t.decale, faits)
    return c.unite === 'jour'
      ? `(${a} ${t.sens < 0 ? '-' : '+'} ${c.n} jour)`
      : `(Date.ajout_arrondi_inférieur de ${a}, ${t.sens < 0 ? `(${n} mois)` : `${n} mois`})`
  }
  const [op, [x, y]] = Object.entries(t)[0] as [string, [Terme, Terme]]
  const [a, b] = [terme(x, faits), terme(y, faits)]
  if (op === 'min' || op === 'max')
    return `(si ${a} ${op === 'min' ? '<=' : '>='} ${b} alors ${a} sinon ${b})`
  if (op === 'moins' && typer(x, faits) === 'date') return `(décimal de (entier de ((${a} - ${b}) / 1 jour)))`
  // Catala écrit le montant à gauche du produit.
  if (op === 'fois' && typer(y, faits) === 'centime') return `(${b} * ${a})`
  return `(${a} ${{ plus: '+', moins: '-', fois: '*' }[op]} ${b})`
}
/** Ouvre chaque donnée utilisée ; si l'une manque, `sinon`. */
const ouvrir = (l: string[], corps: string, sinon: string): string =>
  l.reduceRight(
    (c, id) => `(selon f_${id} sous forme -- Présent contenu v_${id} : ${c} -- Absent : ${sinon})`,
    corps,
  )
const dans = (l: Terme[]) => [...new Set(l.flatMap(sousTermes).flatMap((t) => ('fait' in t ? [t.fait] : [])))]

/** « Certainement vrai » ou « certainement faux » : ni l'un ni l'autre quand une donnée manque. */
function certain(f: Formule, sens: boolean, faits: Map<string, Fait>): string {
  if ('vrai' in f) return `(f_${f.vrai} = Présent contenu ${sens ? 'vrai' : 'faux'})`
  if ('non' in f) return certain(f.non, !sens, faits)
  if ('cmp' in f) {
    const c = `(${terme(f.a, faits)} ${f.cmp} ${terme(f.b, faits)})`
    return ouvrir(dans(termes(f)), sens ? c : `(non ${c})`, 'faux')
  }
  const l = 'et' in f ? f.et : f.ou
  if (!l.length) return 'et' in f === sens ? 'vrai' : 'faux'
  return `(${l.map((g) => certain(g, sens, faits)).join('et' in f === sens ? ' et ' : ' ou ')})`
}

const donnee = (f: Fait, x: Donnee): string => {
  const v = lireDonnee(f, x)
  if (v === null) return 'Absent'
  if (typeof v === 'boolean') return `Présent contenu ${v ? 'vrai' : 'faux'}`
  // L'entrée garde l'unité du fait : la conversion est dans la règle.
  const { k } = unite(f)
  return `Présent contenu ${ecrire(f.nature === 'nombre' && k !== 1n ? { ...v, ...reduire(v.n, v.d * k) } : v)}`
}
const reduire = (n: bigint, d: bigint) => {
  let [a, b] = [n < 0n ? -n : n, d]
  while (b) [a, b] = [b, a % b]
  return { n: n / (a || 1n), d: d / (a || 1n) }
}

const ISSUES = {
  applicable: 'Applicable',
  non_applicable: 'NonApplicable',
  indeterminee: 'DonnéeManquante',
} as const
const nom = (cle: string) => `Regle_${cle}`
const ligne = (t: string) => t.replace(/\s+/g, ' ')

export function champDe(r: Regle, liste: Fait[]): string {
  const faits = new Map(liste.map((f) => [f.id, f]))
  const utiles = faitsDe(r).map((id) => faits.get(id) as Fait)
  const type = r.calcul ? TYPES[typer(r.calcul, faits)] : null
  const g = garde(r)
  const entete = [
    `déclaration champ d'application ${nom(r.cle)}:`,
    ...utiles.flatMap((f) => [
      `  # ${f.cite.s} : ${ligne(f.cite.t)}${f.unite ? ` (${f.unite})` : ''}${f.appreciation ? ' [appréciation]' : ''}`,
      `  entrée f_${f.id} contenu optionnel de ${typeDe(f)}`,
    ]),
    ...(utiles.length
      ? []
      : ['  # Le texte ne pose aucune condition.', '  entrée sans_condition contenu booléen']),
    '  résultat issue contenu Issue',
    ...(type && r.borne && r.borne !== 'exacte' ? [`  # Limite posée par le texte : ${r.borne}.`] : []),
    ...(type ? [`  résultat valeur contenu optionnel de ${type}`] : []),
    '',
    `champ d'application ${nom(r.cle)}:`,
    `  # ${r.effet.s} : ${ligne(r.effet.t)}`,
    `  définition issue égal à`,
    `    si ${certain(g, true, faits)} alors Applicable`,
    `    sinon (si ${certain(g, false, faits)} alors NonApplicable sinon DonnéeManquante)`,
  ]
  if (r.calcul)
    entete.push(
      '  définition valeur égal à',
      `    si issue = Applicable alors ${ouvrir(dans([r.calcul]), `(Présent contenu ${terme(r.calcul, faits)})`, 'Absent')}`,
      '    sinon Absent',
    )
  return entete.join('\n')
}

export function essaisDe(r: Regle, liste: Fait[], cas: Donnees[]): string {
  const utiles = faitsDe(r).map((id) => liste.find((f) => f.id === id) as Fait)
  const avec = (d: Donnees) =>
    utiles.length
      ? utiles.map((f) => `-- f_${f.id}: ${donnee(f, d[f.id] ?? null)}`).join(' ')
      : '-- sans_condition: vrai'
  const attendus = cas.map((d) => appliquer(r, monde(liste, d)))
  return [
    '#[test]',
    `déclaration champ d'application Essais_${r.cle}:`,
    ...cas.map((_, i) => `  résultat r${i + 1} contenu ${nom(r.cle)}`),
    '',
    `champ d'application Essais_${r.cle}:`,
    ...cas.flatMap((d, i) => {
      const a = attendus[i] as ReturnType<typeof appliquer>
      return [
        `  définition r${i + 1} égal à résultat de ${nom(r.cle)} avec { ${avec(d)} }`,
        `  assertion r${i + 1}.issue = ${ISSUES[a.issue]}`,
        ...(r.calcul
          ? [`  assertion r${i + 1}.valeur = ${a.valeur ? `Présent contenu ${ecrire(a.valeur)}` : 'Absent'}`]
          : []),
      ]
    }),
  ].join('\n')
}

export function programme(
  source: Source,
  regles: Regle[],
  faits: Fait[],
  cas: Map<string, Donnees[]>,
): string {
  const bloc = (t: string) => `\`\`\`catala\n${t}\n\`\`\`\n`
  return [
    `#### Article ${source.num}|${source.legiarti}\n`,
    'Programme engendré par `@bugdeloi/compilateur`. Ne pas modifier : il est régénéré et comparé à chaque contrôle.',
    'Il dit ce que calcule la représentation, pas que la représentation est fidèle à la loi.\n',
    bloc('déclaration énumération Issue:\n  -- Applicable\n  -- NonApplicable\n  -- DonnéeManquante'),
    ...regles.flatMap((r) => [bloc(champDe(r, faits)), bloc(essaisDe(r, faits, cas.get(r.cle) ?? []))]),
  ].join('\n')
}
