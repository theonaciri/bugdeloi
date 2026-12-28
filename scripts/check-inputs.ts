/**
 * Deux erreurs que la relecture trouve encore et encore, refusées dans les nouvelles traductions :
 * une quantité négative acceptée, et un fait daté après la date d'évaluation tenu pour accompli.
 *
 * Le contrôle lit le programme sans l'exécuter. Il exige que la question ait été posée, pas que la réponse soit juste.
 */

const QUANTITE = /^(?:optionnel de )?(?:argent|durée|entier|décimal)$/
const DATE = /^(?:optionnel de )?date$/
/** Entrées qui sont elles-mêmes la date à laquelle on répond. */
const EVALUATION = /^date_(?:d_application|d_évaluation|évaluation|d_appréciation|appréciation)\b/
const DEBUT_DE_BLOC =
  /\n(?=[ \t]*(?:assertion|définition|règle|champ d'application|déclaration|exception|étiquette)(?![\p{L}\p{N}_]))/u

const echappe = (texte: string) => texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const mot = (nom: string) => new RegExp(`(?<![\\p{L}\\p{N}_])${echappe(nom)}(?![\\p{L}\\p{N}_])`, 'u')

/** Messages de refus pour les entrées d'une traduction. `code` : ses blocs Catala, essais compris. */
export function inputProblems(blocks: readonly string[]): string[] {
  const code = blocks.join('\n').split('#[test]')[0] ?? ''
  const sans = code.replace(/^[ \t]*#(?!\[).*$/gm, '')
  const blocs = sans.split(DEBUT_DE_BLOC)
  const assertions = blocs.filter((b) => /^\s*assertion(?![\p{L}\p{N}_])/u.test(b))
  // Les déclarations citent toutes les entrées côte à côte : seule une règle peut les comparer.
  const regles = blocs.filter((b) =>
    /^\s*(?:assertion|définition|règle|exception|étiquette)(?![\p{L}\p{N}_])/u.test(b),
  )
  const admis = (mention: string, nom: string) =>
    new RegExp(`#[ \\t]*${mention} : \`?${echappe(nom)}\`?[ \\t]*[,;:(.—-][ \\t]*\\S`, 'u').test(code)
  const problemes: string[] = []
  const vus = new Set<string>()
  for (const [, nom, type] of sans.matchAll(/^[ \t]+entrée[ \t]+(\S+)[ \t]+contenu[ \t]+(.+?)[ \t]*$/gm)) {
    if (!nom || !type || vus.has(nom)) continue
    vus.add(nom)
    if (QUANTITE.test(type)) {
      const bornee = assertions.some((b) => mot(nom).test(b) && />/.test(b))
      if (!bornee && !admis('Valeur négative admise', nom))
        problemes.push(
          `« ${nom} » accepte une valeur négative : ajouter une assertion (>= 0), ou un commentaire « # Valeur négative admise : ${nom} — raison ».`,
        )
    }
    if (DATE.test(type) && !EVALUATION.test(nom)) {
      const comparee = regles.some(
        (b) =>
          mot(nom).test(b) && /[<>]/.test(b) && /date_(?:d_)?(?:application|évaluation|appréciation)/.test(b),
      )
      if (!comparee && !admis('Date à venir admise', nom))
        problemes.push(
          `« ${nom} » peut être postérieure à la date d'évaluation sans que rien ne le voie : la comparer à date_d_application, ou écrire « # Date à venir admise : ${nom} — raison ».`,
        )
    }
  }
  return problemes
}
