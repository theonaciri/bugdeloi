import type { Categorie } from '../../../replications/c0.8-openfisca/classify.ts'
import type { candidates, compare, Pins } from './compare.ts'
import type { Mapping } from './mapping.ts'

export function summarize(
  mapping: Mapping,
  pins: Pins,
  levels: Record<string, string>,
  outcome: Awaited<ReturnType<typeof compare>>,
  found: ReturnType<typeof candidates>,
) {
  const counts: Record<Categorie, number> = {
    difference_de_millesime: 0,
    difference_de_perimetre: 0,
    divergence_simulateur: 0,
  }
  for (const { differences } of outcome.households) {
    for (const { category } of differences) counts[category]++
  }
  return {
    mapping: mapping.id,
    interface: mapping.interface,
    pins,
    period: mapping.openfisca.period,
    legalUnits: mapping.legalUnits,
    levels,
    households: outcome.households.length,
    outputs: mapping.outputs.length,
    counts,
    candidates: found.map(({ id, cause, evidence }) => ({
      id,
      cause,
      inputA: evidence.inputs_a.id,
      inputB: evidence.inputs_b.id,
    })),
  }
}

export type Summary = ReturnType<typeof summarize>

function countsTable(counts: Summary['counts']) {
  const values = Object.entries(counts)
  const labelWidth = Math.max(...values.map(([category]) => category.length + 2))
  const countWidth = Math.max('Écarts'.length, ...values.map(([, count]) => String(count).length))
  return [
    `| ${'Catégorie'.padEnd(labelWidth)} | ${'Écarts'.padStart(countWidth)} |`,
    `| ${'-'.repeat(labelWidth)} | ${'-'.repeat(countWidth - 1)}: |`,
    ...values.map(
      ([category, count]) =>
        `| ${(`\`${category}\``).padEnd(labelWidth)} | ${String(count).padStart(countWidth)} |`,
    ),
  ].join('\n')
}

export function report(summaries: Summary[]) {
  return `# C0.9 · Comparaison du corpus Catala à OpenFisca

_Fichier généré par \`bun packages/compare/src/cli.ts run\`._

Ce différentiel est **un compte, pas une probabilité**. **Un écart ne dit pas lequel des deux calculs est faux**.

Les écarts sont comptés par sortie et par foyer. Les écarts résiduels sont regroupés par première
étape comparable en écart dans la chaîne de calcul. Une étape oriente la relecture.

${summaries
  .map(
    (s) => `## ${s.interface}

Correspondance \`${s.mapping}\`, revenus ${s.period}, OpenFisca-France ${s.pins.oracle_versions.openfisca_france}.

${s.legalUnits.map((u) => `- \`${u}\` (${s.levels[u.split('@')[0] ?? '']})`).join('\n')}

Corpus \`${s.pins.corpus_commit}\`. Image Catala \`${s.pins.catala_image}\`.

${s.households} foyers, ${s.outputs} sorties par foyer, ${s.candidates.length} candidat(s).

${countsTable(s.counts)}

${s.candidates.length ? s.candidates.map((c) => `- \`${c.id}\` · \`${c.cause}\` · \`${c.inputA}\` / \`${c.inputB}\``).join('\n') : 'Aucun candidat sur ces foyers.'}
`,
  )
  .join('\n')}
## Limites

Les foyers synthétiques ont des revenus nets imposables en euros entiers. Sont hors champ la
construction de ces revenus, la résidence alternée, les rattachements, les demi-parts spéciales,
les réductions et crédits, les acomptes et les seuils propres aux autres impôts. Pour l’outre-mer,
Guadeloupe et Guyane représentent les deux régimes testés. Les seuils de calcul sont approchés
par profils à ± 1 €, avec des recherches de bascule sur les sorties Catala et une borne à 1 M€.
Les deux variables de décote et de cotisation incorporent les conventions d’arrondi de chaque moteur.
Le barème et le plafonnement admettent 0,25 € d’écart, compte tenu des arrondis aux centimes
Catala et de la représentation flottante OpenFisca. La tolérance de la décote est de 0,02 € et
celle de la cotisation arrondie et du recouvrement de 0,005 €. Le dépôt de candidats en base est optionnel.
Voir [la méthode](../../docs/notes/comparateur.md).
`
}
