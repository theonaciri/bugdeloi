/**
 * Altérations de sens. Pour chaque champ qui compte, une hypothèse voisine et fausse : elle doit être refusée par le lecteur, ou donner une réponse
 * différente dans une situation que l'on peut montrer. Sinon ce champ est décoratif, et rien ne distingue la bonne hypothèse de la mauvaise.
 */
import type { Document, Expression, Fait, Formule, Noeud } from './format.ts'
import { interroger, type Reponse } from './interprete.ts'
import { lire, type Source, usages } from './lire.ts'
import { ajouterMois, ecrireJour, ecrireQ, lireJour, lireQ, plus, q } from './nombre.ts'
import type { ContexteLu, Disposition, Observation, Question } from './question.ts'

export interface Alteration {
  noeud: string
  quoi: string
  /**
   * `temoin` : une réponse calculée change. `libelle` : seule la décision affichée change ; ce rôle est montré, il n'est pas éprouvé, et cela ne compte
   * pas comme un contrôle.
   */
  issue: 'refusee' | 'temoin' | 'libelle' | 'sans_temoin'
  detail: string
}

const copie = <T>(x: T): T => structuredClone(x)

/** Variantes d'un nœud. Chacune change une seule chose. */
function variantes(n: Noeud, d: Document): { quoi: string; noeud: Noeud }[] {
  const out: { quoi: string; noeud: Noeud }[] = []
  const ajouter = (quoi: string, changer: (m: Noeud) => void) => {
    const m = copie(n)
    changer(m)
    if (JSON.stringify(m) !== JSON.stringify(n)) out.push({ quoi, noeud: m })
  }
  const evenements = d.faits.filter((f) => f.genre === 'evenement').map((f) => f.id)
  const autre = (l: string[], id: string) => l.find((x) => x !== id)

  n.exceptions.forEach((_, i) => {
    ajouter(`exception ${i + 1} retirée`, (m) => void m.exceptions.splice(i, 1))
    ajouter(`exception ${i + 1} inversée`, (m) => {
      const e = m.exceptions[i]
      if (e) e.si = { op: 'non', de: e.si }
    })
  })
  n.champ.forEach((c, i) => {
    if (n.champ.length > 1) ajouter(`restriction de champ ${i + 1} retirée`, (m) => void m.champ.splice(i, 1))
    if (c.genre !== 'universel')
      ajouter('champ rendu universel', (m) => {
        m.champ = [{ genre: 'universel', motif: 'altération', passages: usages(c).passages.slice(0, 1) }]
      })
    if (c.genre === 'dispositions') {
      ajouter('liste dite exhaustive ou non', (m) => {
        const y = m.champ[i]
        if (y?.genre === 'dispositions') y.exhaustive = !y.exhaustive
      })
      c.liste.forEach((_, k) => {
        if (c.liste.length > 1)
          ajouter(`disposition ${k + 1} retirée`, (m) => {
            const y = m.champ[i]
            if (y?.genre === 'dispositions') y.liste.splice(k, 1)
          })
      })
    }
  })
  if ('acte' in n) {
    if (n.acte.objets.length > 1) {
      ajouter('« tous » et « un » échangés', (m) => {
        if ('acte' in m) m.acte.mode = m.acte.mode === 'tous' ? 'un' : 'tous'
      })
      n.acte.objets.forEach((o, i) => {
        ajouter(`objet ${o.concept} oublié`, (m) => void ('acte' in m && m.acte.objets.splice(i, 1)))
      })
    }
    for (const role of ['sujet', 'destinataire'] as const) {
      const ici = n.acte[role]
      const agit = role === 'sujet' ? ['personne', 'document'] : ['personne']
      const x = autre(
        d.concepts.filter((c) => agit.includes(c.nature)).map((c) => c.id),
        ici ?? '',
      )
      if (x)
        ajouter(`${role} ${ici ? 'changé' : 'inventé'}`, (m) => {
          if ('acte' in m) m.acte[role] = x
        })
      if (ici)
        ajouter(`${role} oublié`, (m) => {
          if ('acte' in m) m.acte[role] = null
        })
    }
  }
  const modal = (genre: 'obligation' | 'interdiction' | 'permission') => {
    if (!('acte' in n) || n.genre === genre) return
    const base = { id: n.id, effet: n.effet, champ: n.champ, exceptions: n.exceptions, acte: n.acte }
    const si = n.genre === 'obligation' ? n.declencheur : n.genre === 'permission' ? n.condition : null
    const m: Noeud =
      genre === 'obligation'
        ? { ...base, genre, declencheur: si, delai: null }
        : genre === 'permission'
          ? { ...base, genre, condition: si }
          : { ...base, genre }
    out.push({ quoi: `lue comme ${genre}`, noeud: copie(m) })
  }
  modal('obligation')
  modal('interdiction')
  modal('permission')
  if (n.genre === 'obligation') {
    if (n.declencheur) {
      ajouter('déclencheur retiré', (m) => {
        if (m.genre === 'obligation') m.declencheur = null
      })
      ajouter('déclencheur inversé', (m) => {
        if (m.genre === 'obligation' && m.declencheur) m.declencheur.si = { op: 'non', de: m.declencheur.si }
      })
    }
    if (n.delai) {
      ajouter('délai retiré', (m) => {
        if (m.genre === 'obligation') m.delai = null
      })
      if ('duree' in n.delai) {
        ajouter('durée plus longue', (m) => {
          if (m.genre === 'obligation' && m.delai && 'duree' in m.delai)
            m.delai.duree.valeur = ecrireQ(plus(lireQ(m.delai.duree.valeur) ?? q(0n), q(1n)))
        })
        ajouter('unité de durée changée', (m) => {
          if (m.genre === 'obligation' && m.delai && 'duree' in m.delai)
            m.delai.duree.unite = m.delai.duree.unite === 'mois' ? 'jour' : 'mois'
        })
        const depuis = autre(evenements, n.delai.depuis)
        if (depuis)
          ajouter('délai compté d’un autre événement', (m) => {
            if (m.genre === 'obligation' && m.delai && 'duree' in m.delai) m.delai.depuis = depuis
          })
      }
    }
  }
  if (n.genre === 'permission' && n.condition)
    ajouter('condition retirée', (m) => {
      if (m.genre === 'permission') m.condition = null
    })
  if (n.genre === 'prealable') {
    const [premier] = n.acte.objets
    if (premier)
      ajouter('ordre inversé', (m) => {
        if (m.genre !== 'prealable' || !m.acte.objets[0]) return
        m.acte.objets[0].accompli = n.prealable
        m.prealable = premier.accompli
      })
    ajouter('nullité inventée', (m) => {
      if (m.genre === 'prealable' && m.consequence.genre === 'conformite')
        m.consequence = { genre: 'validite', passages: m.effet }
    })
  }
  if (n.genre === 'assimilation')
    ajouter('source et cible échangées', (m) => {
      if (m.genre === 'assimilation') [m.source, m.cible] = [m.cible, m.source]
    })
  if (n.genre === 'valeur')
    ajouter('borne changée', (m) => {
      if (m.genre === 'valeur') m.borne = m.borne === 'maximum' ? 'minimum' : 'maximum'
    })

  // Opérateurs des formules et des expressions, un par un, où qu'ils soient.
  const noeudsOp: (string | number)[][] = []
  const visiter = (x: unknown, chemin: (string | number)[]): void => {
    if (!x || typeof x !== 'object') return
    if ('op' in x) noeudsOp.push(chemin)
    for (const [k, v] of Object.entries(x)) visiter(v, [...chemin, Array.isArray(x) ? Number(k) : k])
  }
  visiter(n, [])
  const a = (m: unknown, chemin: (string | number)[]) =>
    chemin.reduce<unknown>((x, k) => (x as Record<string, unknown>)[k as string], m) as Expression | Formule
  const ECHANGE: Record<string, string> = {
    et: 'ou',
    ou: 'et',
    min: 'max',
    max: 'min',
    plus: 'moins',
    moins: 'plus',
    fois: 'divise',
    divise: 'fois',
  }
  const CMP: Record<string, string> = { '<': '<=', '<=': '<', '>': '>=', '>=': '>', '=': '>=' }
  for (const ch of noeudsOp) {
    const o = a(n, ch)
    const ou = ch.join('.')
    const vers = ECHANGE[o.op]
    if (vers) ajouter(`${ou} : ${o.op} devient ${vers}`, (m) => void Object.assign(a(m, ch), { op: vers }))
    if (o.op === 'moins' || o.op === 'divise' || o.op === 'avant')
      ajouter(`${ou} : termes échangés`, (m) => {
        const x = a(m, ch) as { a: unknown; b: unknown }
        ;[x.a, x.b] = [x.b, x.a]
      })
    if (o.op === 'compare') ajouter(`${ou} : borne`, (m) => void Object.assign(a(m, ch), { cmp: CMP[o.cmp] }))
    if (o.op === 'arrondi')
      ajouter(
        `${ou} : milieu`,
        (m) => void Object.assign(a(m, ch), { demi: o.demi === 'haut' ? 'bas' : 'haut' }),
      )
    if (o.op === 'constante')
      ajouter(
        `${ou} : constante ${o.valeur}`,
        (m) => void Object.assign(a(m, ch), { valeur: ecrireQ(plus(lireQ(o.valeur) ?? q(0n), q(1n))) }),
      )
    if (o.op === 'est') {
      const f = d.faits.find((x) => x.id === o.fait)
      const v = f?.genre === 'etat' ? f.valeurs.find((x) => x.id !== o.valeur)?.id : undefined
      if (v) ajouter(`${ou} : état ${o.valeur}`, (m) => void Object.assign(a(m, ch), { valeur: v }))
    }
    if (o.op === 'bareme')
      o.tranches.forEach((_, i) => {
        ajouter(`${ou} : tranche ${i + 1} retirée`, (m) => {
          const x = a(m, ch)
          if (x.op === 'bareme') x.tranches.splice(i, 1)
        })
      })
    if (o.op === 'selon')
      o.cas.forEach((_, i) => {
        if (o.cas.length > 1)
          ajouter(`${ou} : cas ${i + 1} retiré`, (m) => {
            const x = a(m, ch)
            if (x.op === 'selon') x.cas.splice(i, 1)
          })
      })
  }
  return out
}

const AU = '2030-06-15'
/** Valeurs à essayer pour un fait : l'inconnu, l'absence, et des dates ou des nombres placés de part et d'autre de chaque terme et de chaque seuil. */
export function domaine(f: Fait, d: Document): (Observation | null)[] {
  const u = usages(d.noeuds)
  if (f.genre === 'etat') return [null, ...f.valeurs.map((v) => ({ valeur: v.id }))]
  if (f.genre === 'appreciation') return [null, { juge: true }, { juge: false }]
  if (f.genre === 'quantite') {
    const c = u.constantes.flatMap((x) => (x.unite === 'taux' ? [] : [lireQ(x.valeur) ?? q(0n)]))
    const l = f.unite === 'euro' ? c : c.filter((x) => x.n < 20n * x.d)
    const pas = f.unite === 'euro' ? [q(0n), q(1n), q(-1n), q(1n, 2n), q(20000n)] : [q(0n), q(1n)]
    const vus = new Set(['0', '1', '3', ...l.flatMap((x) => pas.map((p) => ecrireQ(plus(x, p))))])
    return [null, ...[...vus].filter((x) => !x.startsWith('-')).map((x) => ({ quantite: x }))]
  }
  const au = lireJour(AU) ?? 0
  const jours = new Set([0, 1, 40])
  for (const x of u.durees) {
    const v = Number(lireQ(x.valeur)?.n ?? 0n)
    const ecart = x.unite === 'jour' ? v : au - ajouterMois(au, -(x.unite === 'an' ? 12 * v : v))
    for (const e of [-1, 0, 1]) jours.add(ecart + e)
  }
  return [
    null,
    { etat: 'non_survenu' },
    { etat: 'envisage' },
    { etat: 'survenu', date: null },
    ...[...jours].filter((j) => j >= 0).map((j) => ({ etat: 'survenu' as const, date: ecrireJour(au - j) })),
  ]
}
/** Tirage reproductible : même document, mêmes situations. */
export function* situations(d: Document, contexte: ContexteLu, max: number): Generator<Question> {
  // Les articles que LEGI situe, et un article qu'elle ne connaît pas.
  const refs: (Disposition | null)[] = [null, { code: 'CSS', article: 'L999-1' }]
  if (d.noeuds.some((n) => n.champ.some((c) => c.genre === 'dispositions')))
    for (const [code, l] of Object.entries(contexte.articles))
      for (const article of Object.keys(l)) refs.push({ code, article })
  const droit = contexte.controle_au
  const l = d.faits.map((f) => ({ id: f.id, v: domaine(f, d) }))
  const total = l.reduce((p, x) => p * x.v.length, refs.length)
  let g = 2463534242
  const alea = (k: number) => {
    g ^= g << 13
    g ^= g >>> 17
    g ^= g << 5
    return (g >>> 0) % k
  }
  // Un domaine étroit serait rarement atteint : la moitié des tirages part d'états qui le remplissent.
  const demandes = usages(d.domaine).faits
  const etats = l.filter(
    (x) => demandes.has(x.id) && d.faits.some((f) => f.id === x.id && f.genre === 'etat'),
  )
  let dedans: Question['faits'] = {}
  for (let i = 0; d.domaine.length && total > max && i < 20000; i++) {
    const faits: Question['faits'] = {}
    for (const x of etats) {
      const o = x.v[alea(x.v.length)]
      if (o) faits[x.id] = o
    }
    if (
      [...interroger(d, { droit, au: AU, disposition: null, faits }, contexte).values()].every(
        (r) => !r.limite,
      )
    ) {
      dedans = faits
      break
    }
  }
  for (let i = 0; i < Math.min(total, max); i++) {
    // Peu de cas : tous, dans l'ordre. Sinon un tirage.
    let r = i
    const choisir = (k: number) => {
      if (total > max) return alea(k)
      const c = r % k
      r = Math.floor(r / k)
      return c
    }
    const disposition = refs[choisir(refs.length)] ?? null
    const faits: Question['faits'] = {}
    for (const x of l) {
      const o = x.v[choisir(x.v.length)]
      if (o) faits[x.id] = o
    }
    if (i % 2) Object.assign(faits, dedans)
    yield { droit, au: AU, disposition, faits }
  }
}
const ecrire = (r: Reponse | undefined, avecLibelle: boolean) =>
  r &&
  JSON.stringify({ ...r, valeur: r.valeur && ecrireQ(r.valeur), decision: avecLibelle ? r.decision : null })

/**
 * Altère chaque nœud et cherche, pour chaque altération que le lecteur accepte, une situation où la réponse change. `fournies` : situations proposées par
 * un auteur ou un essayeur, essayées d'abord. « sans_temoin » n'est pas une réussite : l'altération est peut-être équivalente, ou le tirage trop pauvre.
 */
export function alterer(
  d: Document,
  sources: Source[],
  contexte: ContexteLu,
  fournies: Question[] = [],
  max = 4000,
): Alteration[] {
  const questions = [...fournies, ...situations(d, contexte, max)]
  // Écrites une fois : la même référence sert à toutes les altérations.
  const reference = questions.map((x) => {
    const r = interroger(d, x, contexte)
    return new Map([...r].map(([id, y]) => [id, { sans: ecrire(y, false), avec: ecrire(y, true) }]))
  })
  const essayer = (autre: Document, noeud: string, quoi: string): Alteration => {
    const lu = lire(autre, sources)
    if (!lu.ok) return { noeud, quoi, issue: 'refusee', detail: lu.defauts[0] ?? '' }
    const vus = d.noeuds.filter((n) => noeud === 'domaine' || n.id === noeud)
    // Une réponse calculée d'abord. À défaut, la première différence de libellé.
    let libelle = -1
    for (const [k, x] of questions.entries()) {
      const r = interroger(autre, x, contexte)
      const change = (avecLibelle: boolean) =>
        vus.some((n) => {
          const y = reference[k]?.get(n.id)
          return ecrire(r.get(n.id), avecLibelle) !== (avecLibelle ? y?.avec : y?.sans)
        })
      if (change(false)) return { noeud, quoi, issue: 'temoin', detail: JSON.stringify(x) }
      if (libelle < 0 && change(true)) libelle = k
    }
    return libelle < 0
      ? { noeud, quoi, issue: 'sans_temoin', detail: '' }
      : { noeud, quoi, issue: 'libelle', detail: JSON.stringify(questions[libelle]) }
  }
  return [
    ...d.domaine.map((h, i) =>
      essayer(
        { ...d, domaine: d.domaine.filter((_, k) => k !== i) },
        'domaine',
        `hypothèse retirée : ${h.motif}`,
      ),
    ),
    ...d.noeuds.flatMap((n, i) =>
      variantes(n, d).map(({ quoi, noeud }) =>
        essayer({ ...d, noeuds: d.noeuds.map((m, k) => (k === i ? noeud : m)) }, n.id, quoi),
      ),
    ),
  ]
}
