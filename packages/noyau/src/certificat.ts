/**
 * Certificat : ce qui a été démontré, sur quel texte, avec quels outils et dans quelles limites. Il se recalcule en entier
 * depuis les textes épinglés, sans base ni réseau. Un octet de différence, et il ne vaut plus rien.
 */
import { legalTextHash, normalizeLegalText, sha256Hex } from '../../core/src/legi.ts'
import { type ArticleSource, ecrireCatala } from './catala.ts'
import { reconnaitre, renvois } from './grammaire.ts'
import type { Abstention, Mesure, Primitive, Renvoi, Representation } from './ir.ts'
import { ecrireMots } from './nombres.ts'
import { obligations } from './preuves.ts'
import { programmer } from './semantique.ts'
import { EFFORT, prouver, SOLVEUR } from './solveur.ts'

export const FORMAT = 1

/** Article tel qu'épinglé : un alinéa par ligne. L'empreinte est celle de LEGI, calculée sur le texte normalisé. */
export interface TexteEpingle {
  legiarti: string
  num: string
  code: string
  date_debut: string
  date_fin: string | null
  text_sha256: string
  alineas: string[]
}

export interface Dependance {
  /** Mots exacts du renvoi. */
  renvoi: string
  num: string
  legiarti: string
  text_sha256: string
  date_debut: string
  date_fin: string | null
}

export interface Certificat {
  format: number
  /** Une proposition d'agent, même entièrement prouvée, reste une hypothèse : son lien avec le texte n'est pas établi. */
  statut: 'certifié' | 'hypothèse'
  article: Omit<TexteEpingle, 'alineas'>
  dependances: Dependance[]
  /** Période où l'article et tous ses renvois gardent la version épinglée. */
  validite: { debut: string; fin: string | null }
  representation: Representation
  perimetre: string[]
  preuves: { obligation: string; enonce: string; reponse: string }[]
  empreintes: { representation: string; obligations: string; programme: string }
  outils: { noyau: string; solveur: string; effort: number; catala: string }
}

export type Issue =
  | { ok: true; certificat: Certificat; programme: string }
  | { ok: false; motif: Abstention | 'preuve_refusee'; detail: string }

/** Une ligne par alinéa. La normalisation, donc l'empreinte, ne change pas. */
export function alineas(html: string): string[] {
  return html
    .replace(/<br\s*\/?>|<\/?p[^>]*>|<\/?div[^>]*>|<\/li>/gi, '\n')
    .split('\n')
    .map(normalizeLegalText)
    .filter(Boolean)
}

const ORDINAUX = [
  'premier',
  'deuxième',
  'troisième',
  'quatrième',
  'cinquième',
  'sixième',
  'septième',
  'huitième',
  'neuvième',
  'dixième',
]

/** La subdivision citée existe-t-elle dans la version visée ? Un renvoi à un « 11° » disparu n'est pas résolu. */
export function subdivisionAbsente(renvoi: string, cible: string[]): string | null {
  const texte = cible.join('\n')
  const avant = renvoi.replace(/l'article .*$/, '')
  for (const [, x] of avant.matchAll(/(?<![\p{L}\d])(\d+°)/gu))
    if (!new RegExp(`(?<!\\d)${x}`).test(texte)) return x as string
  for (const [, x] of avant.matchAll(/(?<![\p{L}])([IVX]+)(?![\p{L}])/gu))
    if (!new RegExp(`(?:^|\\n)${x}(?: ?\\.| ?-)`).test(texte)) return x as string
  for (const [, x] of avant.matchAll(/(?<![\p{L}'])([a-z])\)/gu)) if (!texte.includes(`${x})`)) return `${x})`
  const n =
    /(premier|deuxième|second|troisième|quatrième|cinquième|sixième|septième|huitième|neuvième|dixième) alinéa/.exec(
      avant,
    )?.[1]
  if (n) {
    const rang = n === 'second' ? 2 : ORDINAUX.indexOf(n) + 1
    if (cible.length < rang) return `${n} alinéa`
  }
  return null
}

const LIMITES: Record<Primitive['genre'], string[]> = {
  valeur_fixée: [
    "La valeur est celle que le texte attribue à la grandeur qu'il désigne. Le certificat ne dit pas à qui elle s'applique.",
  ],
  limite: [
    'La limite vaut pour la grandeur que le texte désigne. Sa mesure dans un cas réel est une donnée fournie.',
  ],
  délai: [
    'Le délai est compté en jours de calendrier. La prorogation au premier jour ouvrable, que ce texte ne prévoit pas, n’est pas modélisée.',
    'La réponse décrit la situation à la date d’observation. Elle ne dit pas la conséquence d’un dépassement.',
  ],
  autorisation: [
    '« Non autorisé par ce texte » ne veut pas dire interdit : un autre texte peut autoriser l’acte.',
    'Les faits sont datés au jour. Si l’acte et un préalable ont la même date, leur ordre reste à établir.',
  ],
  élection: [
    'L’éligibilité des candidats, le secret du vote et la validité des bulletins sont des données fournies.',
    'L’âge est comparé par la date de naissance, au jour près.',
  ],
  sans_calcul: [],
}

/** Toutes les constantes d'une représentation. */
function mesures(primitives: Primitive[]): Mesure[] {
  return primitives.flatMap((p) =>
    p.genre === 'délai'
      ? [p.mesure, ...(p.exception ? [p.exception.mesure] : [])]
      : 'mesure' in p
        ? [p.mesure]
        : [],
  )
}

/**
 * Relit une constante par le chemin inverse : le nombre retenu, réécrit en lettres ou en chiffres, doit redonner les mots
 * du texte. L'écriture ne partage aucun code avec la lecture.
 */
export function relue(m: Mesure, texte: string): boolean {
  const mots = texte.slice(m.passage.debut, m.passage.fin)
  const uni = (x: string) => x.toLowerCase().replace(/[ -]+/g, ' ')
  return ecrireMots(m).some((x) => uni(x) === uni(mots))
}

/** Premier nom de la grandeur (« taux », « montant »), sans son article. */
const nomDeGrandeur = (objet: string) =>
  /^(?:le |la |les |l'|un |une )?(?:limite d')?(\p{L}+)/iu
    .exec(objet)?.[1]
    ?.toLowerCase()
    .replace(/s$/, '') ?? ''

const precede = (a: string, b: string) => (a < b ? b : a)

/** Vérifie qu'un texte épinglé porte bien l'empreinte de LEGI. */
export function integre(t: TexteEpingle): boolean {
  return legalTextHash(t.alineas.join('\n')) === t.text_sha256
}

/**
 * Chaîne complète pour un article. `cible` rend la version visée par un renvoi, ou `null`. `proposition` remplace la
 * grammaire par la correspondance d'un agent : les preuves sont les mêmes, le statut non.
 */
export async function certifier(
  article: TexteEpingle,
  cible: (r: Renvoi) => TexteEpingle | null,
  outils: { noyau: string; catala: string },
  proposition?: Representation,
): Promise<Issue> {
  if (!integre(article)) throw new Error(`${article.legiarti} : texte différent de son empreinte LEGI`)
  const texte = normalizeLegalText(article.alineas.join('\n'))
  const lu = proposition ? { ok: true as const, representation: proposition } : reconnaitre(texte)
  if (!lu.ok) return lu
  const { representation } = lu
  const dependances: Dependance[] = []
  const cibles = new Map<number, TexteEpingle>()
  let [debut, fin] = [article.date_debut, article.date_fin]
  for (const r of renvois(representation.primitives)) {
    const mots = texte.slice(r.passage.debut, r.passage.fin)
    const t = cible(r)
    if (!t)
      return {
        ok: false,
        motif: 'renvoi_non_resolu',
        detail: `« ${mots} » ne mène à aucune version applicable`,
      }
    if (!integre(t)) throw new Error(`${t.legiarti} : texte différent de son empreinte LEGI`)
    const absente = subdivisionAbsente(mots, t.alineas)
    if (absente)
      return {
        ok: false,
        motif: 'renvoi_non_resolu',
        detail: `« ${mots} » : ${absente} introuvable dans ${t.legiarti}`,
      }
    cibles.set(r.passage.debut, t)
    debut = precede(debut, t.date_debut)
    if (t.date_fin && (!fin || t.date_fin < fin)) fin = t.date_fin
    dependances.push({
      renvoi: mots,
      num: t.num,
      legiarti: t.legiarti,
      text_sha256: t.text_sha256,
      date_debut: t.date_debut,
      date_fin: t.date_fin,
    })
  }
  if (fin && fin <= debut)
    return {
      ok: false,
      motif: 'renvoi_non_resolu',
      detail: 'Les versions visées ne sont jamais en vigueur ensemble',
    }

  const controles: Certificat['preuves'] = []
  for (const m of mesures(representation.primitives)) {
    const mots = texte.slice(m.passage.debut, m.passage.fin)
    if (!relue(m, texte))
      return {
        ok: false,
        motif: 'preuve_refusee',
        detail: `« ${mots} » relu autrement : ${ecrireMots(m)[0]}`,
      }
    controles.push({
      obligation: `relecture.${m.passage.debut}`,
      enonce: `La constante ${m.valeur} (${m.unite}) se réécrit « ${mots} ».`,
      reponse: 'identique',
    })
  }
  for (const p of representation.primitives) {
    if (p.genre !== 'valeur_fixée' && p.genre !== 'limite') continue
    const nom = nomDeGrandeur(p.objet.texte)
    for (const r of p.objet.renvois) {
      // « le montant … des établissements mentionnés à l'article X » : le renvoi définit les établissements, pas le montant.
      if (
        p.objet.texte
          .slice(0, r.passage.debut - p.objet.passage.debut)
          .trim()
          .split(' ').length > 2
      )
        continue
      const t = cibles.get(r.passage.debut)
      if (!t || !new RegExp(`(?<!\\p{L})${nom}s?(?!\\p{L})`, 'iu').test(t.alineas.join(' ')))
        return {
          ok: false,
          motif: 'grandeur_absente_du_renvoi',
          detail: `« ${nom} » ne figure pas dans ${t?.num} (${t?.legiarti}), que le texte désigne pourtant`,
        }
      controles.push({
        obligation: `concordance.${r.passage.debut}`,
        enonce: `L'article ${t.num} emploie bien le mot « ${nom} ».`,
        reponse: 'présent',
      })
    }
  }

  const source: ArticleSource = { ...article, texte, date_debut: debut, date_fin: fin }
  const prog = programmer(representation.primitives)
  const liste = obligations(prog)
  const reponses = await prouver(liste)
  const refusee = reponses.find((x) => !x.tenue)
  if (refusee) return { ok: false, motif: 'preuve_refusee', detail: `${refusee.id} : ${refusee.reponse}` }
  const programme = ecrireCatala(source, prog)
  const { alineas: _texte, ...identite } = article
  return {
    ok: true,
    programme,
    certificat: {
      format: FORMAT,
      statut: representation.origine.type === 'grammaire' ? 'certifié' : 'hypothèse',
      article: identite,
      dependances,
      validite: { debut, fin },
      representation,
      perimetre: [...new Set(representation.primitives.flatMap((p) => LIMITES[p.genre]))],
      preuves: controles.concat(
        liste.map((o, i) => ({
          obligation: o.id,
          enonce: o.enonce,
          reponse: (reponses[i] as { reponse: string }).reponse,
        })),
      ),
      empreintes: {
        representation: sha256Hex(JSON.stringify(representation)),
        obligations: sha256Hex(JSON.stringify(liste)),
        programme: sha256Hex(programme),
      },
      outils: {
        noyau: outils.noyau,
        solveur: `${SOLVEUR.nom} ${SOLVEUR.version}`,
        effort: EFFORT,
        catala: outils.catala,
      },
    },
  }
}

/**
 * Un certificat vaut-il encore, au vu des versions en vigueur ? `actuels` donne l'empreinte de chaque LEGIARTI à la date
 * demandée, ou rien si la version n'est plus en vigueur.
 */
export function perime(c: Certificat, actuels: ReadonlyMap<string, string>, date: string): string | null {
  if (date < c.validite.debut || (c.validite.fin && date >= c.validite.fin))
    return `Hors de la période certifiée (${c.validite.debut} à ${c.validite.fin ?? 'sans fin connue'})`
  for (const x of [c.article, ...c.dependances]) {
    const h = actuels.get(x.legiarti)
    if (h === undefined) return `${x.num} (${x.legiarti}) n'est plus la version en vigueur`
    if (h !== x.text_sha256) return `Le texte de ${x.num} (${x.legiarti}) a changé`
  }
  return null
}
