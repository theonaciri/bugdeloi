/** Une seule machine d'états, par règle. Toute règle a exactement un état, et l'état dit pourquoi. */
import type { Diagnostic, Proposition, Regle } from './contrat.ts'
import { bloquants, segmentsDe } from './controle.ts'
import { essaisDeRegle, quiAgit, type Resultat } from './essais.ts'
import type { Analyse } from './logique.ts'
import { mutants } from './mutants.ts'

export const ETATS = [
  /** Un contrôle sans modèle la refuse. */
  'refusee',
  /** Le texte admet deux lectures qui changent la réponse. */
  'ambigue',
  /**
   * Tous les critères sont réunis, sauf qu'une note ou un article visé n'a pas été lu, ou qu'un moment, un lieu ou une portée est cité sans que la
   * réponse en tienne compte. La règle dit ce que dit le passage, mais elle ne répond pas sur ce point. Jamais comptée comme admise.
   */
  'reservee',
  /** Un essai indépendant la contredit. */
  'contestee',
  /** Rien ne la contredit, mais aucun essai ne la confirme dans les deux sens. */
  'a_eprouver',
  /** Tous les critères d'admission sont réunis. Ce n'est pas une preuve de fidélité à la loi. */
  'admise',
  /** Admise autrefois, mais sa source, une dépendance ou un contrôle a changé. */
  'perimee',
] as const
export type Etat = (typeof ETATS)[number]

export interface Jugement {
  cle: string
  etat: Etat
  motifs: string[]
}

export interface Pieces {
  proposition: Proposition
  diagnostics: Diagnostic[]
  analyse: Analyse
  resultats: Resultat[]
  /** Règles dont les essais engendrés passent dans Catala ; `null` : pas encore exécutés. */
  catala: Set<string> | null
  /** Essais d'une règle voisine : dit si l'un d'eux la rejette. Permet de vérifier que chaque élément est mis en jeu. */
  rejete: (voisine: Regle) => boolean
  /** Essais montrés à l'auteur pour une reprise : ils peuvent encore contredire, ils ne comptent plus comme accord. */
  reveles?: number[]
}

export function juger(r: Regle, x: Pieces): Jugement {
  const rendre = (etat: Etat, motifs: string[]): Jugement => ({ cle: r.cle, etat, motifs })
  const defauts = bloquants(r, x.proposition, x.diagnostics)
  const lire = (codes: string[], dedans: boolean) =>
    defauts.filter((d) => codes.includes(d.code) === dedans).map((d) => `${d.code} : ${d.message}`)
  const refus = lire(['AMBIGU', 'RENVOI', 'FORME_DOUTEUSE', 'NON_CALCULE', 'PREALABLE'], false)
  if (x.analyse.mortes.includes(r.cle)) refus.push('MORTE : aucune situation ne la déclenche')
  if (x.analyse.sans_frein.includes(r.cle)) refus.push('SANS_FREIN : sa condition est toujours vraie')
  if (x.analyse.indecises.includes(r.cle)) refus.push('INDECISE : le solveur n’a pas conclu')
  if (x.catala && !x.catala.has(r.cle))
    refus.push('CATALA : le programme engendré ne donne pas les mêmes réponses')
  if (refus.length) return rendre('refusee', refus)
  const ambigu = lire(['AMBIGU'], true)
  if (ambigu.length) return rendre('ambigue', ambigu)
  const conflits = x.analyse.anomalies.filter((a) => a.type === 'CONFLIT' && a.regles.includes(r.cle))
  if (conflits.length)
    return rendre(
      'contestee',
      conflits.map((a) => `CONFLIT avec ${a.regles.filter((c) => c !== r.cle)}`),
    )
  const essais = essaisDeRegle(r, x.resultats)
  const contre = essais.filter((e) => e.verdict === 'contraire' || e.verdict === 'condition_absente')
  // Un effet que l'essai trouve dans un segment de la règle, et que personne ne reprend, met tout le segment en doute.
  const segments = segmentsDe(r, x.proposition)
  const oublis = x.resultats.filter(
    (e) => e.verdict === 'regle_absente' && segments.some((s) => e.detail.includes(`(${s})`)),
  )
  if (contre.length)
    return rendre(
      'contestee',
      contre.map((e) => `essai ${e.essai} : ${e.verdict}, ${e.detail}`),
    )
  if (!x.catala) return rendre('a_eprouver', ['Catala non exécuté'])
  const accords = essais.filter((e) => e.verdict === 'accord' && !x.reveles?.includes(e.essai))
  const sens = new Set(accords.map((e) => e.sens))
  const confirme = new Set(accords.flatMap((e) => e.confirme))
  const manque = [
    ...(sens.has('applicable') ? [] : ['aucun essai indépendant ne la voit s’appliquer']),
    ...((r.si || r.sauf.length) && !sens.has('non_applicable')
      ? ['aucun essai indépendant ne la voit écartée']
      : []),
    ...(r.calcul && !confirme.has('valeur') ? ['aucun essai indépendant ne donne sa valeur'] : []),
    ...(r.calcul && !confirme.has('borne')
      ? ['aucun essai indépendant ne dit si sa valeur est une limite']
      : []),
    ...(confirme.has('genre') ? [] : ['aucun essai indépendant ne confirme le genre de l’effet']),
    // La forme de la phrase ne dit pas qui reçoit et ce qui est donné. Sans une seconde lecture, l'acte n'est qu'une étiquette.
    ...(r.genre !== 'valeur' && !confirme.has('acte')
      ? [
          'aucun essai indépendant ne confirme l’acte, son objet et son bénéficiaire',
          ...lire(['FORME_DOUTEUSE'], true),
        ]
      : []),
    // Un statut (« ces articles s'appliquent ») ne vise personne : son acteur est déjà relu avec l'acte.
    ...((r.destinataire || (r.genre !== 'statut' && quiAgit(r))) && !confirme.has('personne')
      ? ['aucun essai indépendant ne confirme la personne visée']
      : []),
  ]
  const doutes = x.resultats.filter((e) => e.doute.includes(r.cle))
  if (doutes.length)
    manque.push(
      `un essai fait dépendre sa réponse d'une lecture que la règle n'a pas : ${doutes.map((e) => e.essai).join(', ')}`,
    )
  const ignores = [...new Set(essais.flatMap((e) => (e.verdict === 'accord' ? e.ignores : [])))]
  if (ignores.length)
    manque.push(`un essai fait dépendre sa réponse de mots que la règle ignore : ${ignores.join(' ; ')}`)
  if (!manque.length)
    for (const v of mutants(r, x.proposition.faits))
      if (!x.rejete(v.regle)) manque.push(`aucun essai indépendant ne met en jeu ${v.quoi}`)
  if (manque.length) return rendre('a_eprouver', manque)
  const nonLus = lire(['RENVOI', 'NON_CALCULE', 'PREALABLE'], true)
  return nonLus.length
    ? rendre('reservee', nonLus)
    : rendre(
        'admise',
        oublis.map((e) => `à relire : ${e.detail}`),
      )
}
