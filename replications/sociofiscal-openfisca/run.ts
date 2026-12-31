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
import { compare, comparer, NON_EXPLIQUE, POSTES, TOLERANCE, type Valeurs } from './comparaison.ts'

type OpenFisca = Valeurs & { primeVersee?: number; soutienFamilial?: number; complementFamilial?: number }

const foyers = situations()
const moteur = foyers.map((s) => calculerSituation(s))
/** La falaise du site (foyers 0 et 1), puis les foyers sans état cohérent, suivis mois par mois. */
const suivre = [
  { depart: 0, foyer: 0 },
  { depart: 0, foyer: 1 },
  { depart: 1, foyer: 0 },
  { depart: 1, foyer: 1 },
  ...moteur.flatMap((r, i) => (r.rsaAplIndetermine ? [{ depart: i, foyer: i }] : [])),
]
const python = process.env.OPENFISCA_PYTHON ?? join(import.meta.dir, '.venv/bin/python')
const processus = Bun.spawn([python, '-I', join(import.meta.dir, 'openfisca_foyers.py')], {
  stdin: new TextEncoder().encode(JSON.stringify({ foyers, suivre })),
  stdout: 'pipe',
  stderr: 'inherit',
})
const sortie = await new Response(processus.stdout).text()
if ((await processus.exited) !== 0) throw new Error('OpenFisca n’a pas répondu.')
const { versions, parametres, resultats, suivis } = JSON.parse(sortie) as {
  versions: Record<string, string>
  parametres: Record<string, number | number[]>
  resultats: OpenFisca[]
  suivis: {
    depart: number
    foyer: number
    departAuRsa: boolean
    mois: { mois: string; aideLogement: number; rsa: number }[]
  }[]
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

/**
 * La falaise affichée par le site : un euro de plus à la sortie du RSA. Chaque côté est un revenu stable, avec le
 * passé qui lui correspond ; `suivis` montre ce que donne un passé commun.
 */
const falaise = (valeurs: Valeurs[]) =>
  Object.fromEntries(
    (['aideLogement', 'rsa', 'primeActivite'] as const).map((p) => [
      p,
      Math.round(((valeurs[1]?.[p] ?? 0) - (valeurs[0]?.[p] ?? 0)) * 100) / 100,
    ]),
  )
const temoin = { foyers: [foyers[0], foyers[1]], moteur: falaise(moteur), openfisca: falaise(resultats) }

const bilan = { foyers: foyers.length, versions, parametres, comptes, omissions, temoin, suivis }
writeFileSync(join(import.meta.dir, 'resultats.json'), `${JSON.stringify({ ...bilan, ecarts }, null, 2)}\n`)

const euros = (n: number) => `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`
const causes = Map.groupBy(ecarts, (e) => e.cause)
const revenuDe = (i: number) => euros(foyers[i]?.revenuNetImposableEuros ?? 0)
const nomDuMois = (mois: string) =>
  new Date(`${mois}-15T00:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' })

/** Les deux revenus après le même passé, côte à côte. */
function parMois(premier: number) {
  const [bas, haut] = [suivis[premier], suivis[premier + 1]]
  const lignes = (bas?.mois ?? []).map((m, k) => {
    const n = haut?.mois[k]
    return `| ${m.mois} | ${euros(m.aideLogement)} | ${euros(m.rsa)} | ${euros(n?.aideLogement ?? 0)} | ${euros(n?.rsa ?? 0)} |`
  })
  return `| Mois | Aide au logement à ${revenuDe(0)} | RSA à ${revenuDe(0)} | Aide au logement à ${revenuDe(1)} | RSA à ${revenuDe(1)} |
| --- | ---: | ---: | ---: | ---: |
${lignes.join('\n')}`
}

// Après des mois avec RSA : le premier mois sans RSA, puis le premier mois où l'aide au logement diffère.
const [avant, apres] = [suivis[0]?.mois ?? [], suivis[1]?.mois ?? []]
const moisSortie = apres.find((m) => m.rsa === 0)?.mois
const moisBaisse = apres.find((m, k) => m.aideLogement !== avant[k]?.aideLogement)?.mois
if (!moisSortie || !moisBaisse)
  throw new Error('Le suivi ne montre plus la sortie du RSA : relire le texte du rapport.')
const alternances = suivis
  .slice(4)
  .map(
    (s) =>
      `foyer ${s.foyer} : RSA de ${s.mois
        .slice(0, 3)
        .map((m) => euros(m.rsa))
        .join(', puis ')}`,
  )
  .join(' ; ')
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

Un euro de revenu en plus (${euros(foyers[0]?.revenuNetImposableEuros ?? 0)} à ${euros(foyers[1]?.revenuNetImposableEuros ?? 0)}), couple avec deux enfants, en euros par an.

Chaque côté est ici un revenu stable depuis des mois : le foyer à ${euros(foyers[0]?.revenuNetImposableEuros ?? 0)} touchait le RSA, celui à
${euros(foyers[1]?.revenuNetImposableEuros ?? 0)} non. C'est la comparaison que fait le moteur, pas la suite des mois d'un même foyer.

| Aide | Moteur | OpenFisca |
| --- | ---: | ---: |
| Aide au logement | ${euros(temoin.moteur.aideLogement ?? 0)} | ${euros(temoin.openfisca.aideLogement ?? 0)} |
| RSA | ${euros(temoin.moteur.rsa ?? 0)} | ${euros(temoin.openfisca.rsa ?? 0)} |
| Prime d'activité | ${euros(temoin.moteur.primeActivite ?? 0)} | ${euros(temoin.openfisca.primeActivite ?? 0)} |

### Mois par mois, avec le même passé

Ici le foyer garde les mêmes revenus et le même RSA jusqu'en juin, puis passe à l'autre revenu à partir de juillet.
Montants mensuels d'OpenFisca.

Après des mois à ${revenuDe(0)}, avec le RSA :

${parMois(0)}

Après des mois à ${revenuDe(1)}, sans le RSA :

${parMois(2)}

La baisse n'est pas immédiate. Le RSA se calcule sur les trois mois précédents : après un euro de plus par an, il
tombe sous son minimum en ${nomDuMois(moisSortie)}, et l'aide au logement baisse en ${nomDuMois(moisBaisse)}, le mois suivant. La différence
de ${euros(-(temoin.openfisca.aideLogement ?? 0))} par an d'aide au logement est celle de deux revenus stables. Ce suivi ne reproduit ni le
calcul trimestriel du RSA par la caisse ni ses dates de déclaration.

Les barèmes d'aide au logement d'OpenFisca changent en octobre : les montants des deux colonnes bougent alors ensemble.

Pour le foyer sans état cohérent, le même suivi alterne de juillet à septembre : ${alternances}.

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
console.log(comptes, omissions, temoin.moteur, temoin.openfisca, JSON.stringify(suivis))
if (causes.has(NON_EXPLIQUE)) process.exit(1)
