/**
 * Adaptateur des anciennes fiches (`corpus/analyses/`). Il en garde ce qui se contrôle sans modèle : le texte lu, l'interface
 * et la classe de chaque segment. Leur prose n'est pas traduite : aucune ancienne règle n'est admise par ce chemin.
 */
import { type Source, segmenter } from './source.ts'

export interface Heritage {
  legiarti: string
  /** La fiche porte sur le texte que LEGI donne aujourd'hui pour cette version. */
  texte_identique: boolean
  interface: string | null
  segments: { s: string; classe: string | null }[]
  /** Ce que la nouvelle chaîne doit regarder d'abord. */
  priorite:
    | 'exclusion_a_relire'
    | 'calcul_a_reprendre'
    | 'texte_change'
    | 'classement_absent'
    | 'effet_a_reprendre'
}

export function heriter(fiche: string, source: Source): Heritage {
  // Une même étiquette peut revenir plus bas dans la fiche : la première, celle du classement, fait foi.
  const classes = new Map(
    [...fiche.matchAll(/^- \*\*(A[\d.]+), ([^.*]+)\.\*\*/gm)].map((m) => [
      m[1] as string,
      (m[2] as string).trim(),
    ]),
  )
  const segments = segmenter(source).map((s) => ({ s: s.id, classe: classes.get(s.id) ?? null }))
  const texte_identique = fiche.includes(source.sha256)
  const vues = segments.map((s) => s.classe ?? '')
  return {
    legiarti: source.legiarti,
    texte_identique,
    interface: /^`([A-Z][\w]*@v\d+)`/m.exec(fiche)?.[1] ?? null,
    segments,
    priorite: !texte_identique
      ? 'texte_change'
      : vues.some((c) => !c)
        ? 'classement_absent'
        : vues.every((c) => c.startsWith('hors périmètre'))
          ? 'exclusion_a_relire'
          : vues.some((c) => c.startsWith('calculable'))
            ? 'calcul_a_reprendre'
            : 'effet_a_reprendre',
  }
}
