/**
 * Interprète de référence. Il répond séparément à deux questions : la norme s'applique-t-elle, et l'acte observé la respecte-t-il ? Une donnée inconnue
 * reste inconnue jusqu'au résultat, sauf si elle ne peut rien y changer.
 */
import type { Acte, Delai, Document, Duree, Expression, Formule, Noeud, Visee } from './format.ts'
import {
  ajouterMois,
  compare,
  divise,
  ecrireJour,
  fois,
  lireJour,
  lireQ,
  moins,
  plus,
  type Q,
  q,
} from './nombre.ts'
import { type Contexte, type ContexteLu, type Disposition, estLu, lireQuestion, niveau } from './question.ts'

/** `non_represente` : le document ne traite pas ce cas. Ce n'est rien dire de la loi. */
export type Applicabilite = 'applicable' | 'non_applicable' | 'hors_champ' | 'indetermine' | 'non_represente'
export type Conformite =
  | 'conforme'
  /** Rien n'est manqué à la date d'observation, mais la durée exigée n'est pas écoulée. */
  | 'conforme_a_ce_jour'
  | 'non_conforme'
  | 'pas_encore_exigible'
  | 'indetermine'
  | 'non_pertinent'
export interface Reponse {
  applicabilite: Applicabilite
  /** Pourquoi le document se tait, ou ne sait pas s'il peut répondre. */
  limite: 'version' | 'projection' | 'domaine' | 'domaine_inconnu' | null
  conformite: Conformite
  /** Terme calculé, pour une obligation qui en a un. */
  echeance: string | null
  /** Valeur exacte, pour un nœud « valeur » applicable. */
  valeur: Q | null
  /** Pour un acte envisagé : le préalable est-il satisfait ? Ce n'est jamais un constat de violation. */
  prealable: 'satisfait' | 'non_satisfait' | 'indetermine' | null
  /** Ce que la norme décide, et pour qui. Sans cela, changer de personne ou de cible ne changerait aucune réponse. */
  decision: string
}

type Vrai = boolean | null
const et = (l: Vrai[]): Vrai => (l.includes(false) ? false : l.includes(null) ? null : true)
const ou = (l: Vrai[]): Vrai => (l.includes(true) ? true : l.includes(null) ? null : false)
const non = (x: Vrai): Vrai => (x === null ? null : !x)

const nombres = (article: string) => article.slice(1).split('-').map(Number)
const avant = (a: number[], b: number[]) => {
  const i = a.findIndex((x, k) => x !== b[k])
  return i < 0 ? a.length <= b.length : (b[i] ?? -1) > (a[i] ?? -1)
}
/** La disposition en jeu est-elle visée ? `null` : LEGI ne nous dit pas où elle se trouve ce jour-là. */
function viser(v: Visee, p: Disposition, droit: string, contexte: Contexte): Vrai {
  if (v.code !== p.code) return false
  const versions = Object.hasOwn(contexte.articles, p.code) ? contexte.articles[p.code] : undefined
  const ici = (versions && Object.hasOwn(versions, p.article) ? versions[p.article] : undefined)?.find(
    (x) => x.date_debut <= droit && (x.date_fin === null || droit < x.date_fin),
  )
  if (!ici) return null
  if (v.genre === 'article') return v.article === p.article
  if (v.genre === 'division') {
    // Niveau par niveau. Un autre numéro au même niveau : l'article est ailleurs. Un niveau absent d'un chemin incomplet : on ne sait pas.
    const place = et(
      v.chemin.map((e) => {
        const memeNiveau = ici.chemin.find((x) => niveau(x) === niveau(e))
        return memeNiveau === undefined ? (ici.complet ? false : null) : memeNiveau === e
      }),
    )
    if (place !== true) return place
    if (ici.partie === null && !ici.complet) return null
    // Un code sans parties n'a qu'une division de ce nom.
    return v.partie === null && ici.partie !== null ? null : v.partie === null || v.partie === ici.partie
  }
  // Une plage n'ordonne que des numéros de même série (« L », « R »…).
  if (!/^[LRDA]/.test(v.premier)) return null
  if (v.premier[0] !== p.article[0]) return false
  const [de, x, a] = [nombres(v.premier), nombres(p.article), nombres(v.dernier)]
  return avant(de, x) && avant(x, a)
}

export function interroger(d: Document, posee: unknown, contexte: ContexteLu): Map<string, Reponse> {
  if (!estLu(contexte)) throw new RangeError('contexte non relu : passer par lireContexte')
  const question = lireQuestion(posee, d)
  const [au, droit] = [lireJour(question.au) ?? 0, question.droit]
  const noeuds = new Map(d.noeuds.map((n) => [n.id, n]))
  const horsVersion = d.sources.some(
    (x) => droit < x.date_debut || (x.date_fin !== null && droit >= x.date_fin),
  )

  /** `jour` nul : l'événement a eu lieu, à une date inconnue. */
  const evenement = (id: string): { eu: Vrai; jour: number | null; envisage: boolean } => {
    const o = question.faits[id]
    if (!o || !('etat' in o)) return { eu: null, jour: null, envisage: false }
    if (o.etat === 'survenu')
      return { eu: true, jour: o.date === null ? null : lireJour(o.date), envisage: false }
    return { eu: false, jour: null, envisage: o.etat === 'envisage' }
  }
  const precede = (a: string, b: string): Vrai => {
    const [x, y] = [evenement(a), evenement(b)]
    if (x.eu === false || y.eu === false) return false
    if (!x.eu || !y.eu || x.jour === null || y.jour === null || x.jour === y.jour) return null
    return x.jour < y.jour
  }

  const reponses = new Map<string, Reponse>()
  const calculer = (e: Expression): Q | null => {
    if (e.op === 'constante') return lireQ(e.valeur)
    if (e.op === 'quantite') {
      const o = question.faits[e.fait]
      return o && 'quantite' in o ? lireQ(o.quantite) : null
    }
    if (e.op === 'resultat') return repondre(e.noeud).valeur
    if (e.op === 'selon') {
      for (const c of e.cas) {
        const v = verite(c.si)
        if (v === null) return null
        if (v) return calculer(c.alors)
      }
      return e.sinon && calculer(e.sinon)
    }
    if (e.op === 'bareme') {
      const base = calculer(e.base)
      if (!base) return null
      let [total, bas] = [q(0n), q(0n)]
      for (const t of e.tranches) {
        const haut = t.jusqua && lireQ(t.jusqua.valeur)
        const taux = t.taux ? lireQ(t.taux.valeur) : q(0n)
        if (!taux || (t.jusqua && !haut)) return null
        const fin = haut && compare(haut, base) < 0 ? haut : base
        if (compare(fin, bas) > 0) total = plus(total, fois(moins(fin, bas), taux))
        if (haut) bas = haut
      }
      return total
    }
    if (e.op === 'arrondi') {
      const [x, pas] = [calculer(e.de), lireQ(e.pas.valeur)]
      const r = x && pas && divise(x, pas)
      if (!r || !pas) return null
      // Plancher de r + 1/2, ou plafond de r - 1/2 : seul le milieu exact distingue les deux.
      const plancher = (y: Q) => y.n / y.d - (y.n < 0n && y.n % y.d ? 1n : 0n)
      const k = e.demi === 'haut' ? plancher(plus(r, q(1n, 2n))) : -plancher(moins(q(1n, 2n), r))
      return fois(q(k), pas)
    }
    const [a, b] = [calculer(e.a), calculer(e.b)]
    if (!a || !b) return null
    if (e.op === 'plus') return plus(a, b)
    if (e.op === 'moins') return moins(a, b)
    if (e.op === 'fois') return fois(a, b)
    if (e.op === 'divise') return divise(a, b)
    return compare(a, b) < 0 === (e.op === 'min') ? a : b
  }
  const verite = (f: Formule): Vrai => {
    if (f.op === 'survenu') return evenement(f.fait).eu
    if (f.op === 'est') {
      const o = question.faits[f.fait]
      return o && 'valeur' in o ? o.valeur === f.valeur : null
    }
    if (f.op === 'apprecie') {
      const o = question.faits[f.fait]
      return o && 'juge' in o ? o.juge : null
    }
    if (f.op === 'avant') return precede(f.a, f.b)
    if (f.op === 'compare') {
      const [a, b] = [calculer(f.a), calculer(f.b)]
      if (!a || !b) return null
      const c = compare(a, b)
      return { '<': c < 0, '<=': c <= 0, '=': c === 0, '>=': c >= 0, '>': c > 0 }[f.cmp]
    }
    if (f.op === 'decide') {
      const r = repondre(f.noeud)
      // Hors du champ d'une norme, elle ne dit rien : ce n'est pas un « non ».
      if (f.resultat === 'applicable')
        return r.applicabilite === 'applicable' ? true : r.applicabilite === 'non_applicable' ? false : null
      return r.conformite === 'conforme' ? true : r.conformite === 'non_conforme' ? false : null
    }
    if (f.op === 'non') return non(verite(f.de))
    return (f.op === 'et' ? et : ou)(f.liste.map(verite))
  }

  /** Une hypothèse fausse : le document se tait. Une hypothèse inconnue : il ne sait pas s'il peut répondre. */
  const domaine = et(d.domaine.map((h) => verite(h.si)))
  const limite =
    droit > contexte.controle_au
      ? 'projection'
      : horsVersion
        ? 'version'
        : domaine === false
          ? 'domaine'
          : domaine === null
            ? 'domaine_inconnu'
            : null
  const appliquer = (n: Noeud): Applicabilite => {
    if (limite) return limite === 'domaine_inconnu' ? 'indetermine' : 'non_represente'
    const champ = et(
      n.champ.map((c) => {
        if (c.genre === 'universel') return true
        if (c.genre === 'condition') return verite(c.si)
        const p = question.disposition
        if (!p) return null
        const r = ou(c.liste.map((x) => viser(x, p, droit, contexte)))
        return r === false && !c.exhaustive ? null : r
      }),
    )
    const conditions = [
      ...n.exceptions.map((e) => non(verite(e.si))),
      ...(n.genre === 'obligation' && n.declencheur ? [verite(n.declencheur.si)] : []),
      ...(n.genre === 'permission' && n.condition ? [verite(n.condition.si)] : []),
      ...(n.genre === 'definition' ? [verite(n.si)] : []),
    ]
    if (champ === false) return 'hors_champ'
    // Une exception certaine ne conclut que si l'on est certain d'être dans le champ.
    if (champ === null) return 'indetermine'
    const c = et(conditions)
    return c === null ? 'indetermine' : c ? 'applicable' : 'non_applicable'
  }

  const terme = (depuis: string, d: Duree): number | null => {
    const j = evenement(depuis).jour
    const v = lireQ(d.valeur)
    if (j === null || !v) return null
    const k = Number(v.n)
    return d.unite === 'jour' ? j + k : ajouterMois(j, d.unite === 'an' ? 12 * k : k)
  }
  /** Un objet de l'acte, face au délai. */
  const tenir = (accompli: string, delai: Delai | null): Conformite => {
    const x = evenement(accompli)
    if (!delai) return x.eu ? 'conforme' : 'indetermine'
    if (delai.genre === 'pendant') {
      const [debut, fin, c] = [
        evenement(delai.depuis),
        terme(delai.depuis, delai.duree),
        evenement(delai.cesse),
      ]
      if (x.eu === false) return 'non_conforme'
      // Une cessation certaine avant le terme est un manquement, même si l'on ignore quand et si l'acte a commencé.
      if (fin !== null && c.eu && (c.jour === null ? au < fin : c.jour < fin)) return 'non_conforme'
      if (!x.eu || fin === null || c.eu === null) return 'indetermine'

      if (c.eu && c.jour === null) return 'indetermine'
      // Commencé après le point de départ, ou à une date inconnue : rien ne dit que toute la durée est couverte.
      if (x.jour === null || debut.jour === null || x.jour > debut.jour) return 'indetermine'
      return au < fin ? 'conforme_a_ce_jour' : 'conforme'
    }
    if (delai.genre === 'aussitot') {
      const e = evenement(delai.evenement)
      if (x.eu === null || e.eu === null) return 'indetermine'
      if (!e.eu) return x.eu ? 'indetermine' : 'pas_encore_exigible'
      // Le jour même, ou à une date inconnue, le texte ne permet pas de dire qu'il est trop tard.
      if (!x.eu) return e.jour !== null && au > e.jour ? 'non_conforme' : 'indetermine'
      return x.jour !== null && e.jour !== null && x.jour <= e.jour ? 'conforme' : 'indetermine'
    }
    if (delai.genre === 'avant') {
      const e = evenement(delai.evenement)
      if (x.eu === null || e.eu === null) return 'indetermine'
      if (!e.eu) return x.eu ? 'conforme' : 'pas_encore_exigible'
      if (!x.eu) return 'non_conforme'
      const p = precede(accompli, delai.evenement)
      return p === null ? 'indetermine' : p ? 'conforme' : 'non_conforme'
    }
    const [fin, debut] = [terme(delai.depuis, delai.duree), evenement(delai.depuis)]
    if (x.eu === null || fin === null || debut.jour === null) return 'indetermine'
    if (!x.eu) return au > fin ? 'non_conforme' : 'pas_encore_exigible'
    // Accompli avant même le point de départ : le texte ne dit pas si cela compte. Une date inconnue peut être celle-là.
    if (x.jour === null || x.jour < debut.jour) return 'indetermine'
    return x.jour <= fin ? 'conforme' : 'non_conforme'
  }
  const reunir = (mode: Acte['mode'], l: Conformite[]): Conformite => {
    const ordre: Conformite[] =
      mode === 'tous'
        ? ['non_conforme', 'indetermine', 'pas_encore_exigible', 'conforme_a_ce_jour', 'conforme']
        : ['conforme', 'conforme_a_ce_jour', 'indetermine', 'pas_encore_exigible', 'non_conforme']
    return ordre.find((c) => l.includes(c)) ?? 'indetermine'
  }

  const decider = (n: Noeud): string => {
    if (n.genre === 'assimilation') return `${n.source} assimilé à ${n.cible}`
    if (n.genre === 'definition') return `définit ${n.concept}`
    if (n.genre === 'valeur') return `${n.concept}, valeur ${n.borne} en ${n.unite}`
    const objets = n.acte.objets.map((o) => o.concept).join(n.acte.mode === 'tous' ? ' et ' : ' ou ')
    const suite = n.genre === 'prealable' ? ` après ${n.prealable}, ${n.consequence.genre}` : ''
    const [qui, pour] = [n.acte.sujet ?? 'personne non dite', n.acte.destinataire]
    return `${n.genre} de ${qui} sur ${objets}${pour ? ` pour ${pour}` : ''}${suite}`
  }
  const repondre = (id: string): Reponse => {
    const deja = reponses.get(id)
    if (deja) return deja
    const n = noeuds.get(id)
    if (!n) throw new RangeError(`nœud « ${id} » inconnu`)
    const applicabilite = appliquer(n)
    const r: Reponse = {
      applicabilite,
      limite,
      conformite: 'non_pertinent',
      echeance: null,
      valeur: null,
      prealable: null,
      decision: decider(n),
    }
    if (applicabilite === 'indetermine' && 'acte' in n) {
      // Une permission ou un préalable ne se juge que si l'acte a lieu : sans acte, la réponse ne dépend plus du champ.
      const sansActe =
        (n.genre === 'permission' || n.genre === 'prealable') &&
        (n.genre === 'permission' && n.acte.mode === 'tous' ? et : ou)(
          n.acte.objets.map((o) => evenement(o.accompli).eu),
        ) === false
      r.conformite = sansActe ? 'non_pertinent' : 'indetermine'
    }

    if (applicabilite === 'applicable') {
      if (n.genre === 'valeur') r.valeur = calculer(n.expression)
      if (n.genre === 'obligation') {
        r.conformite = reunir(
          n.acte.mode,
          n.acte.objets.map((o) => tenir(o.accompli, n.delai)),
        )
        const fin = n.delai && 'duree' in n.delai ? terme(n.delai.depuis, n.delai.duree) : null
        r.echeance = fin === null ? null : ecrireJour(fin)
      }
      if (n.genre === 'interdiction' || n.genre === 'permission' || n.genre === 'prealable') {
        const l = n.acte.objets.map((o) => evenement(o.accompli))
        // Une permission porte sur l'acte entier. Une interdiction ou un préalable est manqué dès le premier objet.
        const eu = (n.acte.mode === 'tous' && n.genre === 'permission' ? et : ou)(l.map((x) => x.eu))
        if (n.genre === 'interdiction')
          r.conformite = eu === null ? 'indetermine' : eu ? 'non_conforme' : 'conforme'
        if (n.genre === 'permission')
          r.conformite = eu === null ? 'indetermine' : eu ? 'conforme' : 'non_pertinent'
        if (n.genre === 'prealable') {
          const a = evenement(n.prealable)
          if (eu === null) r.conformite = 'indetermine'
          if (eu) {
            // Un objet dont on ne sait rien a peut-être été fait sans préalable. Un manquement certain l'emporte.
            const p = et(
              n.acte.objets.map((o) => {
                const x = evenement(o.accompli).eu
                return x === false ? true : x && precede(n.prealable, o.accompli)
              }),
            )
            r.conformite = p === null ? 'indetermine' : p ? 'conforme' : 'non_conforme'
          }
          if (l.some((x) => x.envisage))
            r.prealable = a.eu === null ? 'indetermine' : a.eu ? 'satisfait' : 'non_satisfait'
        }
      }
    }
    reponses.set(id, r)
    return r
  }
  for (const n of d.noeuds) repondre(n.id)
  return reponses
}
