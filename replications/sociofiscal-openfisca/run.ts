/**
 * Compare `@bugdeloi/sociofiscal` à OpenFisca-France, un calculateur développé à part, sur les foyers d'essai.
 *
 *   python3.13 -m venv replications/sociofiscal-openfisca/.venv
 *   replications/sociofiscal-openfisca/.venv/bin/pip install -r replications/sociofiscal-openfisca/requirements.lock.txt
 *   bun replications/sociofiscal-openfisca/run.ts
 *
 * Écrit resultats.json et RAPPORT.md à côté de ce fichier. Sort en erreur s'il reste un écart sans cause connue.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { calculerSituation } from '../../packages/sociofiscal/src/engine.ts'
import { situations } from '../../packages/sociofiscal/src/foyers-essai.ts'
import { compare, comparer, POSTES, TOLERANCE, type Valeurs } from './comparaison.ts'

type OpenFisca = Valeurs & { primeVersee?: number; soutienFamilial?: number; complementFamilial?: number }

const foyers = situations()
const moteur = foyers.map((s) => calculerSituation(s))
const python = process.env.OPENFISCA_PYTHON ?? join(import.meta.dir, '.venv/bin/python')
const processus = Bun.spawn([python, '-I', join(import.meta.dir, 'openfisca_foyers.py')], {
  stdin: new TextEncoder().encode(JSON.stringify({ foyers })),
  stdout: 'pipe',
  stderr: 'inherit',
})
const sortie = await new Response(processus.stdout).text()
if ((await processus.exited) !== 0) throw new Error('OpenFisca n’a pas répondu.')
const { versions, parametres, resultats } = JSON.parse(sortie) as {
  versions: Record<string, string>
  parametres: Record<string, number | number[]>
  resultats: OpenFisca[]
}
if (resultats.length !== foyers.length) throw new Error('OpenFisca n’a pas rendu un résultat par foyer.')

const { comptes, ecarts } = comparer(foyers, moteur, resultats)

/** Nombre de foyers concernés et montant annuel médian. */
function resume(montants: number[]) {
  const tries = montants.filter((m) => m > 1).sort((a, b) => a - b)
  return { foyers: tries.length, medianeEuros: tries[Math.floor(tries.length / 2)] ?? 0 }
}
const aides = foyers.flatMap((s, i) =>
  compare(s, 'allocationsFamiliales') ? [resultats[i] as OpenFisca] : [],
)
const omissions = {
  soutienFamilial: resume(aides.map((r) => r.soutienFamilial ?? 0)),
  complementFamilial: resume(aides.map((r) => r.complementFamilial ?? 0)),
  primeVerseeAutrement: resume(
    foyers.flatMap((s, i) => {
      const r = resultats[i] as OpenFisca
      return compare(s, 'primeActivite') ? [Math.abs((r.primeVersee ?? 0) - (r.primeActivite ?? 0))] : []
    }),
  ),
}

/** La falaise affichée par le site : un euro de plus à la sortie du RSA, calculé des deux côtés. */
const falaise = (valeurs: Valeurs[]) =>
  Object.fromEntries(
    (['aideLogement', 'rsa', 'primeActivite'] as const).map((p) => [
      p,
      Math.round(((valeurs[1]?.[p] ?? 0) - (valeurs[0]?.[p] ?? 0)) * 100) / 100,
    ]),
  )
const temoin = { foyers: [foyers[0], foyers[1]], moteur: falaise(moteur), openfisca: falaise(resultats) }

const bilan = { foyers: foyers.length, versions, parametres, comptes, omissions, temoin }
writeFileSync(join(import.meta.dir, 'resultats.json'), `${JSON.stringify({ ...bilan, ecarts }, null, 2)}\n`)

const euros = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`
const causes = Map.groupBy(ecarts, (e) => e.cause)
writeFileSync(
  join(import.meta.dir, 'RAPPORT.md'),
  `# Moteur socio-fiscal contre OpenFisca-France ${versions.openfisca_france}

Produit par \`bun replications/sociofiscal-openfisca/run.ts\` sur ${foyers.length} foyers d'essai.
Un accord ne prouve pas que les deux calculs sont justes, et un écart ne dit pas lequel est faux.

| Poste | Foyers comparés | Écarts de plus de ${TOLERANCE} € par an |
| --- | ---: | ---: |
${POSTES.map((p) => `| ${p} | ${comptes[p].compares} | ${comptes[p].ecarts} |`).join('\n')}

## Écarts restants

${[...causes].map(([c, liste]) => `- ${liste.length} : ${c} (foyers ${liste.map((e) => e.foyer).join(', ')}).`).join('\n') || 'Aucun.'}

## La falaise affichée

Un euro de revenu en plus (${euros(foyers[0]?.revenuNetImposableEuros ?? 0)} à ${euros(foyers[1]?.revenuNetImposableEuros ?? 0)}), couple avec deux enfants, en euros par an :

| Aide | Moteur | OpenFisca |
| --- | ---: | ---: |
| Aide au logement | ${euros(temoin.moteur.aideLogement ?? 0)} | ${euros(temoin.openfisca.aideLogement ?? 0)} |
| RSA | ${euros(temoin.moteur.rsa ?? 0)} | ${euros(temoin.openfisca.rsa ?? 0)} |
| Prime d'activité | ${euros(temoin.moteur.primeActivite ?? 0)} | ${euros(temoin.openfisca.primeActivite ?? 0)} |

## Ce qu'il a fallu aligner

La comparaison porte sur les formules, sous les hypothèses du moteur. Pour l'obtenir :

- pour l'aide au logement, OpenFisca reçoit un salaire qui redonne le revenu net imposable après son abattement de 10 % ;
- le RSA et la prime reçoivent ce même montant comme salaire perçu, comme le fait le moteur ;
- les foyers en résidence alternée et outre-mer ne sont comparés que pour l'impôt ;
- la prime d'activité est celle calculée avec les paramètres de juillet, pas la moyenne des trois mois précédents ;
- le soutien familial et le complément familial sont mis à zéro.

## Ce que le moteur ne compte pas, selon OpenFisca

| Sujet | Foyers concernés | Montant annuel médian |
| --- | ---: | ---: |
| Allocation de soutien familial (parent seul sans pension) | ${omissions.soutienFamilial.foyers} | ${euros(omissions.soutienFamilial.medianeEuros)} |
| Complément familial | ${omissions.complementFamilial.foyers} | ${euros(omissions.complementFamilial.medianeEuros)} |
| Prime réellement versée en juillet, différente de celle du mois | ${omissions.primeVerseeAutrement.foyers} | ${euros(omissions.primeVerseeAutrement.medianeEuros)} |
`,
)
console.log(comptes, omissions, temoin)
if (causes.has('non expliqué')) process.exit(1)
