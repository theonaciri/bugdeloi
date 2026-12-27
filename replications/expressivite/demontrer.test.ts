/** Capacités et cas structurants, éprouvés sur les exemples du noyau : ce que les contrôles admettent, puis chaque façon connue de les tromper. */
import { expect, test } from 'bun:test'
import { CONTEXTE, EXEMPLES } from '../../packages/noyau/norme/exemples.ts'
import type { Document, Expression, Noeud } from '../../packages/noyau/norme/format.ts'
import { interroger } from '../../packages/noyau/norme/interprete.ts'
import { ecrireQ } from '../../packages/noyau/norme/nombre.ts'
import { defautCapacite, defautExigence, type Encode, type Eprouve } from './demontrer.ts'
import type { Cas } from './mesurer.ts'
import type { Capacite, Exigence } from './rapprocher.ts'

type Faits = Record<string, unknown>
const VIDE = { applicabilite: null, conformite: null, valeur: null, echeance: null, prealable: null }
const DROIT = '2026-08-01'
/** Cas dont la réponse attendue est celle du document. Ces essais portent sur le contrôle, pas sur le droit. */
const poser = (d: Document, temoin: string, faits: Faits, plus: Partial<Cas['question']> = {}): Cas => {
  const question = { droit: DROIT, au: '2026-12-01', disposition: null, faits, ...plus }
  const r = interroger(d, question, CONTEXTE).get(temoin)
  if (!r) throw new Error(`${temoin} absent`)
  return {
    id: 'x',
    effet: temoin,
    question,
    attendu: { ...VIDE, ...r, valeur: r.valeur && ecrireQ(r.valeur) },
    sources: [],
  }
}

// ─── Capacités ──────────────────────────────────────────────────────────────────────────────────

const FOYER = {
  situation_de_famille: { valeur: 'celibataire' },
  residence_fiscale: { valeur: 'article_4_b' },
  domicile: { valeur: 'ailleurs' },
  mode_de_vie: { valeur: 'non_seul' },
  garde_partagee: { valeur: 'aucun_enfant' },
  demi_part_article_195: { valeur: 'aucune' },
  reductions_d_impot: { valeur: 'aucune' },
}
const foyer = (revenu: string, enfants = '0'): Faits => ({
  ...FOYER,
  revenu_imposable: { quantite: revenu },
  enfants_a_charge: { quantite: enfants },
})
const impot = () => structuredClone(EXEMPLES.impot.document)
const noeud = (d: Document, id: string) => {
  const n = d.noeuds.find((x) => x.id === id)
  if (n?.genre !== 'valeur') throw new Error(`${id} : valeur attendue`)
  return n
}
const juger = (k: Capacite, temoin: string, l: Faits[], d = impot(), noeuds = [temoin]) =>
  defautCapacite(
    k,
    { famille: 'essai', document: d, temoin, noeuds },
    l.map((f) => poser(d, temoin, f)),
    CONTEXTE,
  )

test('les cinq capacités se démontrent sur l’exemple fiscal du noyau', () => {
  expect(juger('bareme', 'impot_brut', [foyer('10000'), foyer('20000')])).toBeNull()
  expect(juger('parts', 'impot_brut', [foyer('40000'), foyer('40000', '2')])).toBeNull()
  expect(juger('parts', 'parts', [foyer('0'), foyer('0', '1')])).toBeNull()
  expect(juger('plafonnement', 'impot_plafonne', [foyer('25000', '1'), foyer('90000', '1')])).toBeNull()
  expect(juger('arrondi', 'revenu_arrondi', [foyer('10.4'), foyer('10.5')])).toBeNull()
  // Impôts avant décote de 99 €, 924 € et 2 569 €.
  expect(juger('decote', 'impot_apres_decote', [foyer('12500'), foyer('20000'), foyer('60000')])).toBeNull()
})
test('un barème ne se démontre ni par une étiquette, ni par un taux unique, ni sans franchir un seuil', () => {
  const taux = (d: Document, f: (e: Extract<Expression, { op: 'bareme' }>) => void) => {
    const e = noeud(d, 'impot_brut').expression
    if (e.op !== 'fois' || e.a.op !== 'bareme') throw new Error('barème attendu')
    f(e.a)
    return d
  }
  const deux = [foyer('10000'), foyer('20000')]
  const plat = impot()
  noeud(plat, 'impot_brut').expression = {
    op: 'fois',
    a: { op: 'quantite', fait: 'revenu_imposable' },
    b: { op: 'constante', valeur: '0.1', unite: 'taux', passages: [] },
  }
  expect(juger('bareme', 'impot_brut', deux, plat)).toContain('aucun barème')
  const uniforme = taux(impot(), (b) => {
    for (const t of b.tranches) t.taux = { op: 'constante', valeur: '0.11', unite: 'taux', passages: [] }
  })
  expect(juger('bareme', 'impot_brut', deux, uniforme)).toContain('taux différents')
  const seule = taux(impot(), (b) => void b.tranches.splice(0, 4))
  expect(juger('bareme', 'impot_brut', deux, seule)).toContain('deux tranches')
  expect(juger('bareme', 'impot_brut', [foyer('20000'), foyer('25000')])).toContain('aucun seuil')
  // Le barème est dans un nœud que l'effet ne déclare pas, ou dont le témoin ne dépend pas.
  expect(juger('bareme', 'impot_plafonne', deux)).toContain('aucun barème')
  expect(juger('bareme', 'parts', deux, impot(), ['parts', 'impot_brut'])).toContain('aucun barème')
})
test('un barème présent, mais dont la réponse ne dépend pas, ne compte pas', () => {
  const d = impot()
  const n = noeud(d, 'impot_brut')
  n.expression = {
    op: 'fois',
    a: { op: 'constante', valeur: '0', unite: 'nombre', passages: [] },
    b: n.expression,
  }
  expect(juger('bareme', 'impot_brut', [foyer('10000'), foyer('20000')], d)).toContain('aucun seuil')
})
test('un arrondi se montre dans les deux sens et au milieu exact', () => {
  const de = (...l: string[]) =>
    juger(
      'arrondi',
      'revenu_arrondi',
      l.map((x) => foyer(x)),
    )
  expect(de('10', '20')).toContain('vers le haut, ni vers le bas, ni au milieu')
  expect(de('10.6', '10.5')).toBe('aucun cas n’arrondit vers le bas')
  expect(de('10.4', '10.6')).toBe('aucun cas n’arrondit au milieu exact')
})
test('un plafond est un montant du texte, atteint par un cas et pas par un autre', () => {
  expect(juger('plafonnement', 'impot_plafonne', [foyer('80000', '1'), foyer('90000', '1')])).toContain(
    'd’un côté à l’autre',
  )
  const ecrire = (e: Expression) => {
    const d = impot()
    noeud(d, 'revenu_arrondi').expression = e
    return d
  }
  const revenu: Expression = { op: 'quantite', fait: 'revenu_imposable' }
  const k = (valeur: string, unite: 'euro' | 'taux'): Expression => ({
    op: 'constante',
    valeur,
    unite,
    passages: [],
  })
  const l = [foyer('10'), foyer('5000')]
  const essai = (e: Expression) => juger('plafonnement', 'revenu_arrondi', l, ecrire(e))
  expect(essai({ op: 'min', a: revenu, b: k('100', 'euro') })).toBeNull()
  // Un plancher à zéro, un abattement ou deux montants fixes ne sont pas un plafond.
  expect(essai({ op: 'max', a: k('0', 'euro'), b: revenu })).toContain('aucun minimum')
  expect(
    essai({ op: 'max', a: k('0', 'euro'), b: { op: 'moins', a: revenu, b: k('100', 'euro') } }),
  ).toContain('aucun minimum')
  expect(essai({ op: 'min', a: k('100', 'euro'), b: k('200', 'euro') })).toContain('aucun minimum')
})
test('une décote se montre partielle, limitée à l’impôt et éteinte', () => {
  const de = (...l: string[]) =>
    juger(
      'decote',
      'impot_apres_decote',
      l.map((x) => foyer(x)),
    )
  expect(de('20000', '60000')).toBe('aucun cas où la décote est limitée au montant de l’impôt')
  expect(de('12500', '60000')).toBe('aucun cas où la décote est partielle')
  expect(de('12500', '20000')).toBe('aucun cas où la décote est éteinte')
  expect(juger('decote', 'impot_brut', [foyer('20000')])).toContain('aucune différence')
  // Sans plancher, la décote s'ajoute à l'impôt au lieu de s'éteindre.
  const d = impot()
  const e = noeud(d, 'impot_apres_decote').expression
  if (e.op !== 'selon' || !e.cas[0]) throw new Error('selon attendu')
  noeud(d, 'impot_apres_decote').expression = e.cas[0].alors
  expect(juger('decote', 'impot_apres_decote', [foyer('12500'), foyer('20000'), foyer('60000')], d)).toBe(
    'aucun cas où la décote est éteinte',
  )
})
test('un nombre de parts reçu tel quel, ou toujours le même, ne démontre rien', () => {
  expect(juger('parts', 'impot_brut', [foyer('40000'), foyer('60000')])).toContain('même nombre de parts')
  const d = impot()
  noeud(d, 'parts').expression = { op: 'quantite', fait: 'enfants_a_charge' }
  expect(juger('parts', 'parts', [foyer('0', '1'), foyer('0', '2')], d)).toContain(
    'aucun nombre de parts calculé',
  )
})

test('diviser par un nombre de parts reçu ne calcule pas les parts', () => {
  const recevoir = (unite: 'part' | 'nombre', expression: Expression) => {
    const d = impot()
    d.faits.push({ id: 'parts_recu', genre: 'quantite', unite, concept: 'nombre_de_parts', passages: [] })
    noeud(d, 'parts').expression = expression
    return d
  }
  const l = (['1', '2'] as const).map((n) => ({ ...foyer('40000'), parts_recu: { quantite: n } }))
  const recu: Expression = { op: 'quantite', fait: 'parts_recu' }
  expect(juger('parts', 'impot_brut', l, recevoir('part', recu))).toContain('aucun nombre de parts calculé')
  // La même chose sous une autre unité, recopiée par une multiplication par un.
  const recopie: Expression = {
    op: 'fois',
    a: recu,
    b: { op: 'constante', valeur: '1', unite: 'part', passages: [] },
  }
  const d = recevoir('nombre', recopie)
  expect(juger('parts', 'parts', l, d)).toContain('aucun nombre de parts calculé')
  expect(juger('parts', 'impot_brut', l, d)).toContain('aucun nombre de parts calculé')
})

// ─── Cas structurants ───────────────────────────────────────────────────────────────────────────

const survenu = (date: string) => ({ etat: 'survenu', date })
const NON = { etat: 'non_survenu' }
const effet = (d: Document, temoin: string, l: (Faits | [Faits, Partial<Cas['question']>])[]): Eprouve => {
  const x: Encode = { famille: 'essai', document: d, temoin, noeuds: [temoin] }
  return {
    effet: temoin,
    encodages: [x, { ...x, famille: 'autre' }],
    cas: l.map((f) => (Array.isArray(f) ? poser(d, temoin, f[0], f[1]) : poser(d, temoin, f))),
  }
}
const exiger = (k: Exigence, segment: string, ...l: Eprouve[]) =>
  defautExigence(k, l, l[0]?.encodages[0]?.document.sources[0]?.legiarti ?? '', segment, CONTEXTE)
const doc = (k: keyof typeof EXEMPLES) => structuredClone(EXEMPLES[k].document)

test('R131-44 : l’ordre se montre par les dates, la conservation par son terme', () => {
  const d = doc('chequier')
  const nouveau = { titulaire_du_compte: { valeur: 'nouveau' } }
  const remis = (interrogation: unknown) =>
    ({ ...nouveau, delivrance: survenu('2026-09-10'), interrogation_faite: interrogation }) as Faits
  const [avant, apres] = [remis(survenu('2026-09-01')), remis(survenu('2026-09-20'))]
  expect(exiger('ordre', 'A1', effet(d, 'interroger_avant', [avant, apres]))).toBeNull()
  // Faite ou pas faite : la présence de l'acte, pas son ordre.
  expect(exiger('ordre', 'A1', effet(d, 'interroger_avant', [avant, remis(NON)]))).toContain('préalable')
  const garde = (jour: string): [Faits, Partial<Cas['question']>] => [
    { reponse_recue: survenu('2020-01-01'), conservation: survenu('2020-01-01'), destruction: survenu(jour) },
    {},
  ]
  const terme = effet(d, 'conserver', [garde('2021-12-31'), garde('2022-01-01')])
  expect(exiger('terme', 'A2', terme)).toBeNull()
  // Le même effet ne vaut pas pour l'autre segment.
  expect(exiger('terme', 'A1', terme)).toContain('aucun effet complet')
})
test('D634-2-4 : sans durée, ou sans réponse qui change après le terme, rien n’est montré', () => {
  const d = doc('rachat')
  const verse = (jour: string) => ({
    notification: survenu('2026-01-10'),
    versement_effectue: survenu(jour),
  })
  const [bon, tard] = [verse('2026-04-10'), verse('2026-04-11')]
  expect(exiger('terme', 'A1', effet(d, 'verser', [bon, tard]))).toBeNull()
  expect(exiger('terme', 'A1', effet(d, 'verser', [bon, verse('2026-02-01')]))).toContain('à durée')
  const sans = doc('rachat')
  const n = sans.noeuds[0]
  if (n?.genre !== 'obligation') throw new Error('obligation attendue')
  n.delai = null
  const e = effet(d, 'verser', [bon, tard])
  // Il suffit qu'un des deux encodages l'ait perdue.
  if (e.encodages[1]) e.encodages[1].document = sans
  expect(exiger('terme', 'A1', e)).toContain('à durée')
})
test('R246-1 : l’assimilation vaut dans son champ, et pas hors de lui', () => {
  const d = doc('retraite')
  const dans = (article: string): [Faits, Partial<Cas['question']>] => [
    {},
    { disposition: { code: 'CSS', article } },
  ]
  const hors = Object.keys(CONTEXTE.articles.CSS ?? {}).find(
    (a) => poser(d, 'debiteur_employeur', ...dans(a)).attendu.applicabilite === 'hors_champ',
  )
  const cas = [dans('L243-4'), dans(hors ?? '')]
  expect(exiger('champ', 'A2', effet(d, 'debiteur_employeur', cas))).toBeNull()
  expect(exiger('champ', 'A2', effet(d, 'debiteur_employeur', cas.slice(0, 1)))).toContain('assimilation')
})
test('L512-5 : l’agrément est un préalable, pas un devoir de modifier', () => {
  const d = doc('statuts')
  const donne = { agrement_donne: survenu('2026-09-01') }
  const sans = { agrement_donne: NON, statuts_modifies: survenu('2026-09-10') }
  const e = effet(d, 'agrement_prealable', [{ ...donne, statuts_modifies: NON }, sans])
  expect(exiger('prealable_seul', 'A4.2', e)).toBeNull()
  const suivi = { ...donne, statuts_modifies: survenu('2026-09-10') }
  expect(exiger('prealable_seul', 'A4.2', effet(d, 'agrement_prealable', [suivi, sans]))).toContain(
    'n’oblige pas',
  )
  // Écrit comme un devoir de modifier une fois l'agrément donné : la confusion que ce cas doit exclure.
  const devoir = doc('statuts')
  const n = devoir.noeuds.find((x) => x.id === 'agrement_prealable')
  if (n?.genre !== 'prealable') throw new Error('préalable attendu')
  const { prealable, consequence: _, ...reste } = n
  devoir.noeuds[devoir.noeuds.indexOf(n)] = {
    ...reste,
    genre: 'obligation',
    declencheur: { si: { op: 'survenu', fait: prealable }, passages: n.effet },
    delai: null,
  } satisfies Noeud
  for (const x of e.encodages) x.document = devoir
  expect(exiger('prealable_seul', 'A4.2', e)).toContain('n’oblige pas')
})
test('R182-2 : siéger et remplacer sont deux actes, chacun avec sa condition', () => {
  const d = doc('suppleants')
  const [absent, vacant] = [{ titulaire: { valeur: 'absent' } }, { titulaire: { valeur: 'siege_vacant' } }]
  const [a, b] = [effet(d, 'sieger', [absent]), effet(d, 'remplacer', [vacant])]
  expect(exiger('actes_distincts', 'A2', a, b)).toBeNull()
  expect(exiger('actes_distincts', 'A2', a)).toContain('deux actes')
  expect(exiger('actes_distincts', 'A2', a, { ...a, effet: 'copie' })).toContain('deux actes')
  // Rien ne montre le remplacement seul.
  expect(exiger('actes_distincts', 'A2', a, effet(d, 'remplacer', [absent]))).toContain('deux actes')
})
