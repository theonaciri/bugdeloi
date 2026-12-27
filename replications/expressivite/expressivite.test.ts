import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { legalTextHash } from '../../packages/core/src/legi.ts'
import type { Document, Passage } from '../../packages/noyau/norme/format.ts'
import { segmenter } from '../../packages/noyau/norme/lire.ts'
import {
  type ArticleLot,
  type Citation,
  charger,
  ecrire,
  empreintesOutillage,
  ICI,
  type Lot,
  Rejet,
  situer,
  type Volet,
  valider,
} from './commun.ts'
import { extraire } from './extraire.ts'
import {
  type Cas,
  controlerEncodage,
  controlerGel,
  type Encodage,
  mesurer,
  type Rapport,
  rediger,
} from './mesurer.ts'
import {
  controler,
  type Engagements,
  type Inventaire,
  type Manifeste,
  type Politique,
  rapprocher,
} from './rapprocher.ts'

// ─── Lot synthétique : aucun de ces textes n'est du droit ───────────────────────────────────────

const [H, M] = ['a'.repeat(64), 'b'.repeat(64)]
const [L1, L2] = ['LEGIARTI000000000001', 'LEGIARTI000000000002']
const article = (legiarti: string, volet: Volet, num: string, html: string): ArticleLot => {
  const s = { legiarti, html, sha256: legalTextHash(html), date_debut: '2020-01-01', date_fin: null }
  const segments = segmenter(s) ?? []
  return {
    ...s,
    volet,
    origine: 'essai',
    code: volet === 'fiscal' ? 'CGI' : 'CSS',
    num,
    segments,
    renvois: [],
    reserves: [],
  }
}
const LOT: Lot = {
  version: 1,
  origines: [],
  comptes: {},
  doublons: [],
  reserves: [],
  articles: [
    article(
      L1,
      'connu',
      'R1',
      "<p>Le loueur doit remettre un reçu dans un délai de trois mois à compter de la demande.</p><p>Le loueur peut refuser un chien et exiger une caution prévue à l'article L. 12.</p><p>(Abrogé)</p>",
    ),
    article(
      L2,
      'fiscal',
      '1',
      "<p>L'impôt est égal à 10 % du revenu.</p><p>Il est arrondi à l'euro le plus proche.</p>",
    ),
  ],
}
const POLITIQUE: Politique = {
  version: 1,
  seuils: { ensemble: 80, categorie: 60, fiscal: 80 },
  categories: ['calcul', 'condition_exception', 'temporalite', 'portee_renvoi', 'modalite_acte'],
  capacites: ['bareme', 'arrondi'],
  structurants: [{ article: 'CSS-R1', segments: ['A1'] }],
  rapprochement: { paire_forte: 80, paire: 50, contenu: 80, presence: 20 },
}
const [SCHEMA, SCHEMA_ENCODAGE] = [charger('inventaire.schema.json'), charger('encodage.schema.json')]
const c = (legiarti: string, segment: string, texte?: string): Citation => ({
  legiarti,
  segment,
  texte:
    texte ??
    LOT.articles.find((a) => a.legiarti === legiarti)?.segments.find((s) => s.id === segment)?.texte ??
    '',
  rang: null,
})
const p = (x: Citation): Passage[] => {
  const r = situer(LOT, x)
  if (typeof r === 'string') throw new Error(r)
  return [r]
}
const inventaire = (famille: string): Inventaire => ({
  version: 1,
  lot_sha256: H,
  auteur: { famille, modele: 'essai', declaration: 'rien' },
  articles: [
    {
      legiarti: L1,
      effets: [
        {
          id: 'recu',
          categorie: 'temporalite',
          capacites: [],
          enonce: 'reçu sous trois mois',
          citations: [c(L1, 'A1')],
        },
        {
          id: 'refus',
          categorie: 'modalite_acte',
          capacites: [],
          enonce: 'peut refuser un chien',
          citations: [c(L1, 'A2', 'Le loueur peut refuser un chien')],
        },
        {
          id: 'caution',
          categorie: 'modalite_acte',
          capacites: [],
          enonce: 'peut exiger une caution',
          citations: [c(L1, 'A2', "exiger une caution prévue à l'article L. 12")],
        },
      ],
      faits: [
        fait('demande', c(L1, 'A1', 'la demande')),
        fait('remise', c(L1, 'A1', 'remettre un reçu')),
        fait('refus', c(L1, 'A2', 'refuser un chien')),
        fait('caution', c(L1, 'A2', 'exiger une caution')),
      ],
      sans_norme: [{ segment: 'A3', motif: 'abrogé' }],
    },
    {
      legiarti: L2,
      effets: [
        {
          id: 'impot',
          categorie: 'calcul',
          capacites: ['bareme'],
          enonce: 'dix pour cent du revenu',
          citations: [c(L2, 'A1')],
        },
        {
          id: 'arrondi',
          categorie: 'calcul',
          capacites: ['arrondi'],
          enonce: 'arrondi à un euro',
          citations: [c(L2, 'A2')],
        },
      ],
      faits: [{ ...fait('revenu', c(L2, 'A1', 'revenu')), genre: 'quantite', unite: 'euro' }],
      sans_norme: [],
    },
  ],
})
function fait(id: string, x: Citation): Inventaire['articles'][number]['faits'][number] {
  return { id, genre: 'evenement', unite: null, valeurs: [], sens: 'essai', citations: [x] }
}
const epingles = { lot: H, outillage: {} }
const reunir = (a = inventaire('anthropic'), b = inventaire('openai')): Manifeste =>
  rapprocher(
    [
      { inventaire: a, sha256: 'a' },
      { inventaire: b, sha256: 'b' },
    ],
    LOT,
    POLITIQUE,
    SCHEMA,
    epingles,
  )
const rejet = (f: () => unknown): string => {
  try {
    f()
  } catch (e) {
    if (e instanceof Rejet) return e.message
    throw e
  }
  return ''
}

// ─── Encodage synthétique ───────────────────────────────────────────────────────────────────────

const entete = (l: string) => {
  const { legiarti, sha256, date_debut, date_fin } = LOT.articles.find((a) => a.legiarti === l) as ArticleLot
  return { version: 1 as const, sources: [{ legiarti, sha256, date_debut, date_fin }], domaine: [] }
}
const evenement = (id: string, concept: string, x: Citation) => ({
  id,
  genre: 'evenement' as const,
  concept,
  passages: p(x),
})
const permettre = (id: string, texte: string): Document['noeuds'][number] => ({
  id,
  genre: 'permission',
  effet: p(c(L1, 'A2', texte)),
  champ: [{ genre: 'universel', motif: 'tout loueur', passages: p(c(L1, 'A2', 'Le loueur')) }],
  exceptions: [],
  condition: null,
  acte: {
    sujet: 'loueur',
    destinataire: null,
    action: p(c(L1, 'A2', texte)),
    mode: 'tous',
    objets: [{ concept: id, accompli: id }],
  },
})
const recu = (): Document => ({
  ...entete(L1),
  concepts: [
    { id: 'loueur', nom: 'loueur', passages: p(c(L1, 'A1', 'Le loueur')) },
    { id: 'recu', nom: 'reçu', passages: p(c(L1, 'A1', 'un reçu')) },
    { id: 'refus', nom: 'refus', passages: p(c(L1, 'A2', 'refuser un chien')) },
    { id: 'caution', nom: 'caution', passages: p(c(L1, 'A2', 'une caution')) },
  ],
  faits: [
    evenement('demande', 'recu', c(L1, 'A1', 'la demande')),
    evenement('remise', 'recu', c(L1, 'A1', 'remettre un reçu')),
    evenement('refus', 'refus', c(L1, 'A2', 'refuser un chien')),
    evenement('caution', 'caution', c(L1, 'A2', 'exiger une caution')),
  ],
  noeuds: [
    {
      id: 'remettre',
      genre: 'obligation',
      effet: p(c(L1, 'A1')),
      champ: [{ genre: 'universel', motif: 'tout loueur', passages: p(c(L1, 'A1', 'Le loueur')) }],
      exceptions: [],
      acte: {
        sujet: 'loueur',
        destinataire: null,
        action: p(c(L1, 'A1', 'remettre un reçu')),
        mode: 'tous',
        objets: [{ concept: 'recu', accompli: 'remise' }],
      },
      declencheur: { si: { op: 'survenu', fait: 'demande' }, passages: p(c(L1, 'A1', 'la demande')) },
      delai: {
        genre: 'dans',
        duree: { valeur: '3', unite: 'mois', passages: p(c(L1, 'A1', 'trois mois')) },
        depuis: 'demande',
      },
    },
    permettre('refus', 'Le loueur peut refuser un chien'),
    permettre('caution', "exiger une caution prévue à l'article L. 12"),
  ],
  couverture: [
    { legiarti: L1, segment: 'A1', statut: 'couvert', motif: 'délai' },
    { legiarti: L1, segment: 'A2', statut: 'couvert', motif: 'deux permissions' },
    { legiarti: L1, segment: 'A3', statut: 'sans_norme', motif: 'abrogé' },
  ],
})
const impot = (): Document => {
  const valeur = (id: string, seg: string, expression: unknown) =>
    ({
      id,
      genre: 'valeur',
      effet: p(c(L2, seg)),
      champ: [{ genre: 'universel', motif: 'tout impôt', passages: p(c(L2, seg)) }],
      exceptions: [],
      concept: 'impot',
      unite: 'euro',
      expression,
      borne: 'exacte',
    }) as Document['noeuds'][number]
  const k = (valeur: string, unite: string, seg: string, t: string) => ({
    op: 'constante',
    valeur,
    unite,
    passages: p(c(L2, seg, t)),
  })
  return {
    ...entete(L2),
    concepts: [
      { id: 'impot', nom: 'impôt', passages: p(c(L2, 'A1', "L'impôt")) },
      { id: 'revenu', nom: 'revenu', passages: p(c(L2, 'A1', 'revenu')) },
    ],
    faits: [
      {
        id: 'revenu',
        genre: 'quantite',
        unite: 'euro',
        concept: 'revenu',
        passages: p(c(L2, 'A1', 'revenu')),
      },
    ],
    noeuds: [
      valeur('brut', 'A1', {
        op: 'fois',
        a: { op: 'quantite', fait: 'revenu' },
        b: k('0.1', 'taux', 'A1', '10 %'),
      }),
      valeur('net', 'A2', {
        op: 'arrondi',
        de: { op: 'resultat', noeud: 'brut' },
        pas: k('1', 'euro', 'A2', 'euro'),
        demi: 'haut',
      }),
    ],
    couverture: ['A1', 'A2'].map((segment) => ({
      legiarti: L2,
      segment,
      statut: 'couvert' as const,
      motif: 'calcul',
    })),
  }
}
const VIDE = { applicabilite: null, conformite: null, valeur: null, echeance: null, prealable: null }
const survenu = (date: string) => ({ etat: 'survenu', date })
const NON = { etat: 'non_survenu' }
const cas = (
  id: string,
  effet: string,
  faits: Record<string, unknown>,
  attendu: Partial<Cas['attendu']>,
): Cas => ({
  id,
  effet,
  question: { droit: '2021-01-01', au: '2022-01-01', disposition: null, faits },
  attendu: { ...VIDE, ...attendu },
  sources: [effet.startsWith('CGI') ? c(L2, 'A1') : c(L1, 'A1')],
})
/** Trois effets connus et deux fiscaux, tous exprimés, avec deux cas chacun. */
const encodage = (famille: string): Encodage => {
  const ligne = (effet: string, temoin: string, renvois: string[] = []): Encodage['effets'][number] => ({
    effet,
    statut: 'exprime',
    obstacles: [],
    temoin,
    noeuds: [temoin],
    dependances: renvois.map((texte) => ({ texte, etat: 'sans_effet', motif: 'nature de la caution' })),
    reponse_unique: null,
  })
  return {
    version: 1,
    manifeste_sha256: M,
    auteur: { famille, modele: 'essai', declaration: 'rien' },
    documents: [
      { groupe: L1, document: recu() },
      { groupe: 'fiscal', document: impot() },
    ],
    effets: [
      ligne('CSS-R1.01', 'remettre'),
      ligne('CSS-R1.02', 'refus'),
      ligne('CSS-R1.03', 'caution', ['L12']),
      ligne('CGI-1.01', 'brut'),
      ligne('CGI-1.02', 'net'),
    ],
    cas: [
      cas(
        't1',
        'CSS-R1.01',
        { demande: survenu('2021-01-10'), remise: survenu('2021-04-10') },
        { conformite: 'conforme', echeance: '2021-04-10' },
      ),
      cas(
        't2',
        'CSS-R1.01',
        { demande: survenu('2021-01-10'), remise: survenu('2021-04-11') },
        { conformite: 'non_conforme' },
      ),
      cas('r1', 'CSS-R1.02', { refus: survenu('2021-01-10') }, { conformite: 'conforme' }),
      cas('r2', 'CSS-R1.02', { refus: NON }, { conformite: 'non_pertinent' }),
      cas('c1', 'CSS-R1.03', { caution: survenu('2021-01-10') }, { conformite: 'conforme' }),
      cas('c2', 'CSS-R1.03', { caution: NON }, { conformite: 'non_pertinent' }),
      cas('i1', 'CGI-1.01', { revenu: { quantite: '1005' } }, { valeur: '100.5' }),
      cas('i2', 'CGI-1.01', { revenu: { quantite: '20' } }, { valeur: '2' }),
      cas('a1', 'CGI-1.02', { revenu: { quantite: '1005' } }, { valeur: '101' }),
      cas('a2', 'CGI-1.02', { revenu: { quantite: '1004' } }, { valeur: '100' }),
    ],
  }
}
const documentDe = (e: Encodage) => e.documents.find((d) => d.groupe === L1)?.document as Document
const mesure = (a: Encodage | null, b: Encodage | null = encodage('openai'), m = reunir()): Rapport =>
  mesurer([a, b], m, LOT, POLITIQUE)
const statut = (r: Rapport, effet: string) => {
  const x = r.mesures.find((y) => y.effet === effet)
  return [x?.statut, ...new Set(x?.causes.map((y) => y.code))]
}

// ─── Lot réel ───────────────────────────────────────────────────────────────────────────────────

test('le lot versionné est exactement son extraction : 14, 40 et 4 articles, sans doublon', () => {
  const lot = extraire()
  expect(readFileSync(join(ICI, 'lot.json'), 'utf8')).toBe(`${ecrire(lot)}\n`)
  expect([lot.comptes.reglage, lot.comptes.epreuve_27_12, lot.comptes.fiscal]).toEqual([14, 40, 4])
  expect([lot.comptes.articles_connu, lot.comptes.segments_connu, lot.comptes.segments_fiscal]).toEqual([
    54, 117, 76,
  ])
  expect(lot.doublons).toEqual([])
  for (const a of lot.articles) expect(legalTextHash(a.html)).toBe(a.sha256)
})
test('la politique garde les seuils d’ARCHITECTURE-IR et vise des segments du lot', () => {
  const vraie = JSON.parse(readFileSync(join(ICI, 'politique.json'), 'utf8')) as Politique
  expect(vraie.seuils).toEqual({ ensemble: 80, categorie: 60, fiscal: 80 })
  expect(vraie.structurants.map((s) => s.article.split('-').slice(1).join('-')).sort()).toEqual(
    ['D634-2-4', 'L512-5', 'R131-44', 'R182-2', 'R246-1'].sort(),
  )
  expect(vraie.capacites).toEqual(['parts', 'bareme', 'decote', 'plafonnement', 'arrondi'])
  const lot = extraire()
  for (const s of vraie.structurants) {
    const a = lot.articles.find((x) => `${x.code}-${x.num}` === s.article)
    for (const g of s.segments) expect(a?.segments.map((x) => x.id)).toContain(g)
  }
})
test('la consigne remise à l’autre famille porte les mêmes règles que le protocole', () => {
  const texte = (f: string) => readFileSync(join(ICI, f), 'utf8')
  const regles = texte('PROTOCOLE.md')
    .split('## Faire un inventaire\n')[1]
    ?.split('\n## Rapprocher')[0]
    ?.trim()
  expect(regles?.length).toBeGreaterThan(1000)
  expect(texte('CONSIGNE-AUTRE-FAMILLE.md')).toContain(regles as string)
})
test('un inventaire scellé donne son empreinte, jamais son contenu', () => {
  const g = JSON.parse(readFileSync(join(ICI, 'engagements.json'), 'utf8')) as Engagements
  for (const e of [...g.inventaires, ...g.encodages]) {
    expect(Object.keys(e).sort()).toEqual(['effets', 'famille', 'modele', 'octets', 'sha256'])
    expect(e.sha256).toMatch(/^[0-9a-f]{64}$/)
  }
  expect(new Set(g.inventaires.map((e) => e.famille)).size).toBe(g.inventaires.length)
})

// ─── Schémas et inventaires ─────────────────────────────────────────────────────────────────────

test('un schéma fermé refuse un champ inconnu, et un mot-clé non contrôlé échoue', () => {
  expect(controler(inventaire('openai'), LOT, H, SCHEMA)).toEqual([])
  expect(controler({ ...inventaire('openai'), note: 'x' }, LOT, H, SCHEMA)[0]).toContain(
    'champ inconnu « note »',
  )
  expect(() => valider(1, { maximum: 3 } as never)).toThrow('non contrôlé')
})
test('un segment omis fait refuser l’inventaire', () => {
  const i = inventaire('openai')
  i.articles[0]?.sans_norme.pop()
  expect(rejet(() => reunir(undefined, i))).toContain(`${L1}/A3 : segment omis`)
  const j = inventaire('openai')
  j.articles.pop()
  expect(rejet(() => reunir(undefined, j))).toContain(`${L2} : article omis`)
})
test('un identifiant en double fait refuser l’inventaire', () => {
  const i = inventaire('openai')
  for (const e of i.articles[0]?.effets ?? []) e.id = 'meme'
  expect(rejet(() => reunir(undefined, i))).toContain('effet « meme » : identifiant en double')
  const j = inventaire('openai')
  for (const f of j.articles[0]?.faits ?? []) f.id = 'meme'
  expect(rejet(() => reunir(undefined, j))).toContain('identifiant en double')
})
test('une citation inexacte, ambiguë ou contredite est refusée', () => {
  const avec = (f: (i: Inventaire) => void) => {
    const i = inventaire('openai')
    f(i)
    return controler(i, LOT, H, SCHEMA).join('\n')
  }
  const effet = (i: Inventaire) =>
    i.articles[0]?.effets[0] as Inventaire['articles'][number]['effets'][number]
  expect(avec((i) => (effet(i).citations = [c(L1, 'A1', 'quatre mois')]))).toContain('absent de')
  expect(avec((i) => (effet(i).citations = [c(L1, 'A1', 'de')]))).toContain('rang attendu')
  expect(avec((i) => (effet(i).citations = [c(L1, 'A1', 'emettre un')]))).toContain('coupe un mot')
  expect(avec((i) => i.articles[0]?.sans_norme.push({ segment: 'A1', motif: 'erreur' }))).toContain(
    'cité par un effet et dit sans norme',
  )
  expect(avec((i) => (i.lot_sha256 = M))).toContain('un autre lot')
})

// ─── Rapprochement ──────────────────────────────────────────────────────────────────────────────

test('deux inventaires accordés se réunissent, dans n’importe quel ordre de fichiers', () => {
  const m = reunir()
  expect(m.effets.map((e) => [e.id, e.accord])).toEqual([
    ['CSS-R1.01', 'paire'],
    ['CSS-R1.02', 'paire'],
    ['CSS-R1.03', 'paire'],
    ['CGI-1.01', 'paire'],
    ['CGI-1.02', 'paire'],
  ])
  expect(m.effets[2]?.renvois).toEqual(['L12'])
  expect(m.sans_norme.map((s) => s.lectures.length)).toEqual([2])
  expect(m.non_cites.map((x) => x.texte)).toEqual(['et'])
  const inverse = rapprocher(
    [
      { inventaire: inventaire('openai'), sha256: 'b' },
      { inventaire: inventaire('anthropic'), sha256: 'a' },
    ],
    LOT,
    POLITIQUE,
    SCHEMA,
    epingles,
  )
  expect(ecrire(inverse)).toBe(ecrire(m))
  expect(rejet(() => reunir(inventaire('openai')))).toContain('même famille')
})
test('un effet vu par une seule lecture reste au dénominateur et n’est jamais complet', () => {
  const i = inventaire('openai')
  i.articles[0]?.effets.pop()
  const m = reunir(undefined, i)
  expect(m.effets).toHaveLength(5)
  expect(m.effets[2]?.divergence).toEqual({ cause: 'absent', sans: 'openai' })
  const r = mesure(encodage('anthropic'), undefined, m)
  expect(statut(r, 'CSS-R1.03')).toEqual(['non_concluant', 'inventaire_divergent'])
  expect(r.criteres[0]).toMatchObject({ complets: 2, total: 3, atteint: false })
})
test('un effet découpé par une seule lecture garde les unités fines', () => {
  const i = inventaire('openai')
  i.articles[0]?.effets.splice(1, 2, {
    id: 'droits',
    categorie: 'portee_renvoi',
    capacites: [],
    enonce: 'peut refuser et exiger',
    citations: [c(L1, 'A2')],
  })
  const m = reunir(undefined, i)
  expect(m.effets.map((e) => e.accord)).toEqual(['paire', 'decoupage', 'decoupage', 'paire', 'paire'])
  // Les deux catégories comptent.
  expect(m.effets[1]?.categories).toEqual(['modalite_acte', 'portee_renvoi'])
  const r = mesure(encodage('anthropic'), undefined, m)
  expect(r.criteres.filter((x) => x.nom.startsWith('catégorie')).map((x) => [x.nom, x.total])).toEqual([
    ['catégorie temporalite', 1],
    ['catégorie portee_renvoi', 2],
    ['catégorie modalite_acte', 2],
  ])
})

// ─── Mesure ─────────────────────────────────────────────────────────────────────────────────────

test('tout est complet : chaque document répond aux cas des deux familles', () => {
  const r = mesure(encodage('anthropic'))
  expect(r.mesures.flatMap((x) => x.causes)).toEqual([])
  expect(r.decision).toBe('poursuivre')
  expect(r.rejeux).toHaveLength(40)
  expect(ecrire(mesurer([encodage('openai'), encodage('anthropic')], reunir(), LOT, POLITIQUE))).toBe(
    ecrire(r),
  )
  expect(rediger(r)).toContain('**Décision : Poursuivre.**')
})
test('un cas manquant, ou des cas qui ne distinguent rien, laissent l’effet non complet', () => {
  const sans = encodage('anthropic')
  sans.cas = sans.cas.filter((x) => x.effet !== 'CSS-R1.01')
  expect(statut(mesure(sans), 'CSS-R1.01')).toEqual(['non_concluant', 'cas_manquant'])
  const [a, b] = [encodage('anthropic'), encodage('openai')]
  for (const e of [a, b]) e.cas = e.cas.filter((x) => x.id !== 'r2')
  expect(statut(mesure(a, b), 'CSS-R1.02')).toEqual(['non_concluant', 'cas_non_discriminant'])
})
test('un désaccord entre encodages se voit, même si chacun tient ses propres cas', () => {
  const a = encodage('anthropic')
  const d = a.documents[0]?.document as Document
  const n = d.noeuds[0]
  if (n?.genre !== 'obligation') throw new Error('obligation attendue')
  // Même texte, autre lecture : un simple devoir sans terme.
  n.delai = null
  a.cas = a.cas.filter((x) => x.effet !== 'CSS-R1.01')
  a.cas.push(
    cas(
      's1',
      'CSS-R1.01',
      { demande: survenu('2021-01-10'), remise: survenu('2021-02-10') },
      { conformite: 'conforme' },
    ),
    cas('s2', 'CSS-R1.01', { demande: NON, remise: NON }, { applicabilite: 'non_applicable' }),
  )
  const r = mesure(a)
  expect(
    r.rejeux.filter((x) => x.auteur === 'anthropic' && x.encodage === 'anthropic').every((x) => x.accord),
  ).toBe(true)
  const [s, ...causes] = statut(r, 'CSS-R1.01')
  expect(s).toBe('non_concluant')
  expect(causes).toContain('reponse_differente')
  expect(r.decision).toBe('arreter')
})
test('une réponse inconnue, un renvoi tu ou un fait inventé ne passent pas', () => {
  const a = encodage('anthropic')
  a.cas.push(cas('x1', 'CSS-R1.01', { remise: survenu('2021-02-10') }, { conformite: 'conforme' }))
  expect(statut(mesure(a), 'CSS-R1.01')).toEqual(['non_concluant', 'reponse_inconnue'])
  const b = encodage('anthropic')
  for (const e of b.effets) e.dependances = []
  expect(statut(mesure(b), 'CSS-R1.03')).toEqual(['non_concluant', 'dependance_non_resolue'])
  const f = encodage('anthropic')
  const texte = JSON.stringify(f.documents[0]?.document).replaceAll('"refus"', '"rejet"')
  f.documents[0] = { groupe: L1, document: JSON.parse(texte) }
  const r = mesure(f)
  expect(statut(r, 'CSS-R1.01')).toEqual(['non_concluant', 'document_refuse'])
  expect(r.encodages[0]?.documents_refuses).toEqual([L1])
  const g = encodage('anthropic')
  g.cas.push(cas('x2', 'CSS-R1.02', { rejet: NON }, { conformite: 'non_pertinent' }))
  expect(statut(mesure(g), 'CSS-R1.02')).toEqual(['non_concluant', 'cas_invalide'])
})
test('partiel et impossible se comptent seulement si les deux familles le disent', () => {
  const dire = (famille: string, s: 'partiel' | 'impossible' | 'exprime') => {
    const e = encodage(famille)
    Object.assign(e.effets[1] ?? {}, {
      statut: s,
      obstacles: s === 'exprime' ? [] : [{ code: 'autre', detail: 'obstacle de l’essai' }],
    })
    return e
  }
  const de = (a: 'partiel' | 'impossible' | 'exprime', b: typeof a) =>
    statut(mesure(dire('anthropic', a), dire('openai', b)), 'CSS-R1.02')[0]
  expect([de('impossible', 'impossible'), de('partiel', 'partiel')]).toEqual(['impossible', 'partiel'])
  expect([de('impossible', 'exprime'), de('partiel', 'impossible')]).toEqual([
    'non_concluant',
    'non_concluant',
  ])
})
test('des mots de l’effet que rien ne porte : l’effet est partiel', () => {
  const a = encodage('anthropic')
  const n = documentDe(a).noeuds[2]
  if (n?.genre !== 'permission') throw new Error('permission attendue')
  n.effet = p(c(L1, 'A2', 'exiger une caution'))
  n.acte.action = n.effet
  // Un fait ne peut pas reprendre tous les mots de l'effet.
  const f = documentDe(a).faits.find((x) => x.id === 'caution')
  if (f) f.passages = p(c(L1, 'A2', 'une caution'))
  expect(statut(mesure(a), 'CSS-R1.03')).toEqual(['partiel', 'couverture_incomplete'])
})
test('aucun volet ne compense l’autre', () => {
  const casser = (effets: string[]) => {
    const e = encodage('anthropic')
    e.cas = e.cas.filter((x) => !effets.includes(x.effet))
    return mesure(e)
  }
  const fiscal = casser(['CGI-1.01', 'CGI-1.02'])
  expect(fiscal.criteres.find((x) => x.nom === 'ensemble')).toMatchObject({
    complets: 3,
    total: 3,
    atteint: true,
  })
  expect(fiscal.criteres.find((x) => x.nom === 'volet fiscal')?.atteint).toBe(false)
  expect(fiscal.capacites.map((x) => x.demontree)).toEqual([false, false])
  expect(fiscal.decision).toBe('arreter')
  const connu = casser(['CSS-R1.01', 'CSS-R1.02', 'CSS-R1.03'])
  expect(connu.criteres.find((x) => x.nom === 'volet fiscal')).toMatchObject({
    complets: 2,
    total: 2,
    atteint: true,
  })
  expect(connu.criteres.find((x) => x.nom === 'ensemble')?.atteint).toBe(false)
  expect(connu.decision).toBe('arreter')
})
test('une famille absente ou un encodage mal formé : non concluant, jamais réussi', () => {
  const r = mesure(encodage('anthropic'), null)
  expect(r.decision).toBe('non_concluant')
  expect(r.comptes.connu.complet).toBe(0)
  expect(rejet(() => mesure(encodage('openai')))).toContain('même famille')
  const [m, e] = [reunir(), encodage('anthropic')]
  expect(controlerEncodage(e, m, SCHEMA_ENCODAGE)).toEqual([])
  e.effets.push({ ...(e.effets[0] as Encodage['effets'][number]) })
  e.cas.push(cas('t1', 'CSS-R1.09', {}, {}))
  const d = controlerEncodage(e, m, SCHEMA_ENCODAGE).join('\n')
  for (const x of ['traité deux fois', 'cas « t1 » : identifiant en double', 'hors du manifeste'])
    expect(d).toContain(x)
})

// ─── Gel ────────────────────────────────────────────────────────────────────────────────────────

test('une pièce figée puis modifiée est refusée', () => {
  const outillage = empreintesOutillage()
  expect(Object.values(outillage)).not.toContain('absent')
  const m = { ...reunir(), outillage }
  const sceau = (famille: string, sha256: string) => ({
    famille,
    modele: 'essai',
    sha256,
    octets: 1,
    effets: 5,
  })
  const gel: Engagements = {
    version: 1,
    inventaires: [sceau('anthropic', 'a'), sceau('openai', 'b')],
    manifeste: 'm',
    encodages: [sceau('anthropic', 'x'), sceau('openai', 'y')],
  }
  const encodages = [
    { famille: 'anthropic', sha256: 'x' },
    { famille: 'openai', sha256: 'y' },
  ]
  const lu = { manifeste: 'm', encodages, outillage }
  expect(() => controlerGel(gel, m, lu)).not.toThrow()
  expect(rejet(() => controlerGel(gel, m, { ...lu, manifeste: 'n' }))).toContain('manifeste.json : modifié')
  const change = { ...outillage, 'packages/noyau/norme/interprete.ts': 'z' }
  expect(rejet(() => controlerGel(gel, m, { ...lu, outillage: change }))).toContain('interprete.ts : modifié')
  const autre = [{ famille: 'anthropic', sha256: 'z' }]
  expect(rejet(() => controlerGel(gel, m, { ...lu, encodages: autre }))).toContain('encodage anthropic')
  expect(rejet(() => controlerGel({ ...gel, inventaires: [] }, m, lu))).toContain('absent des engagements')
})
