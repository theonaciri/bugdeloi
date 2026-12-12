import type { Categorie } from '../../../replications/c0.8-openfisca/classify.ts'
import type { candidates, compare, Pins, Simulator } from './compare.ts'
import type { Mapping } from './mapping.ts'

const c09Witnesses = [
  ['ir-celibataire-1-enfant-84577', 'plafonnement_et_refaction'],
  ['ir-celibataire-1-enfant-84578', 'plafonnement_et_refaction'],
  ['ir-celibataire-1-enfant-84577', 'cotisation_arrondie'],
  ['ir-celibataire-1-enfant-84578', 'cotisation_arrondie'],
  ['ir-celibataire-1-enfant-17400', 'decote'],
  ['ir-celibataire-1-enfant-17401', 'decote'],
] as const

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
    outputs: outcome.tolerances.length,
    tolerances: outcome.tolerances,
    openfiscaVsM: outcome.openfiscaVsM,
    witnesses: c09Witnesses.flatMap(([id, field]) => {
      const row = outcome.households.find(({ input }) => input.id === id)?.outputs[field]
      return row?.dgfip_m === undefined ? [] : [{ id, field, ...row }]
    }),
    counts,
    candidates: found.map(({ id, cause, divergence_kind, evidence }) => ({
      id,
      cause,
      divergenceKind: divergence_kind,
      inputA: evidence.inputs_a.id,
      inputB: evidence.inputs_b.id,
    })),
  }
}

export type Summary = ReturnType<typeof summarize>

function countsTable(counts: Summary['counts'], dgfip: boolean) {
  const values: [string, number][] = dgfip
    ? [
        ['`différence_de_périmètre`', counts.difference_de_perimetre],
        ['Écarts inexpliqués au sens du N4', counts.divergence_simulateur + counts.difference_de_millesime],
      ]
    : Object.entries(counts).map(([category, count]) => [`\`${category}\``, count])
  const labelWidth = Math.max(...values.map(([label]) => label.length))
  const countWidth = Math.max('Écarts'.length, ...values.map(([, count]) => String(count).length))
  return [
    `| ${'Catégorie'.padEnd(labelWidth)} | ${'Écarts'.padStart(countWidth)} |`,
    `| ${'-'.repeat(labelWidth)} | ${'-'.repeat(countWidth - 1)}: |`,
    ...values.map(
      ([label, count]) => `| ${label.padEnd(labelWidth)} | ${String(count).padStart(countWidth)} |`,
    ),
  ].join('\n')
}

function witnessTable(witnesses: Summary['witnesses']) {
  const headers = ['Foyer', 'Sortie (EUR)', 'Catala', 'OpenFisca', 'Code M']
  const rows = witnesses.map((w) => [w.id, w.field, String(w.catala), String(w.openfisca), String(w.dgfip_m)])
  const widths = headers.map((header, i) =>
    Math.max(header.length, ...rows.map((row) => row[i]?.length ?? 0)),
  )
  const line = (row: string[], align = false) =>
    `| ${widths.map((width, i) => (align && i >= 2 ? (row[i] ?? '').padStart(width) : (row[i] ?? '').padEnd(width))).join(' | ')} |`
  return [
    line(headers, true),
    line(widths.map((width, i) => (i >= 2 ? `${'-'.repeat(width - 1)}:` : '-'.repeat(width)))),
    ...rows.map((row) => line(row, true)),
  ].join('\n')
}

export function report(summaries: Summary[], engine: Simulator = 'openfisca') {
  const dgfip = engine === 'dgfip_m'
  const title = dgfip
    ? 'C0.10 · Comparaison avec le code M de la DGFiP'
    : 'C0.9 · Comparaison du corpus Catala à OpenFisca'
  return `# ${title}

_Fichier généré par \`bun packages/compare/src/cli.ts run${dgfip ? ' --dgfip-m' : ''}\`._

Ce différentiel est **un compte, pas une probabilité**. **Un écart ne dit pas lequel des deux calculs est faux**.

Les écarts sont comptés par sortie et par foyer. Les écarts résiduels sont regroupés par première
étape comparable en écart dans la chaîne de calcul. Une étape oriente la relecture.

${summaries
  .map(
    (s) => `## ${s.interface}

Correspondance \`${s.mapping}\`, revenus ${s.period}, OpenFisca-France ${s.pins.oracle_versions.openfisca_france}.${
      dgfip
        ? `

Code M \`${s.pins.oracle_versions.dgfip_m_commit}\`, revenus ${s.pins.oracle_versions.dgfip_m_period}.
Mlang \`${s.pins.oracle_versions.mlang_commit}\`.

[L’audit N4](AUDIT-N4.md) reprend les 508 écarts historiques sur les mêmes foyers avant et après
la correction. Les niveaux ci-dessous sont ceux enregistrés en base au moment de ce relevé.
La comparaison sur cet échantillon ne constitue pas un dossier N4.
Le [différentiel élargi](DIFFERENTIAL-10K.md) porte sur un autre échantillon de 12 000 foyers.`
        : ''
    }

${s.legalUnits.map((u) => `- \`${u}\` (${s.levels[u.split('@')[0] ?? '']})`).join('\n')}

Corpus \`${s.pins.corpus_commit}\`. Image Catala \`${s.pins.catala_image}\`.

${s.households} foyers, ${s.outputs} sorties par foyer, ${s.candidates.length} candidat(s).

${countsTable(s.counts, dgfip)}

Tolérances appliquées par sortie

${s.tolerances.map(({ id, unit, tolerance }) => `- \`${id}\` · ${tolerance.toLocaleString('fr-FR', { maximumSignificantDigits: 15 })} ${unit}`).join('\n')}${
  dgfip
    ? `

### OpenFisca ↔ code M

${Object.values(s.openfiscaVsM).reduce((total, count) => total + count, 0)} écarts par sortie au-delà des mêmes tolérances, toutes causes confondues.

${s.tolerances.map(({ id }) => `- \`${id}\` · ${s.openfiscaVsM[id] ?? 0}`).join('\n')}

### Paires C0.9

${witnessTable(s.witnesses)}`
    : ''
}

### Candidats

${s.candidates.length ? s.candidates.map((c) => `- \`${c.id}\` · \`${c.cause}\` · \`${c.divergenceKind}\` · \`${c.inputA}\` / \`${c.inputB}\``).join('\n') : 'Aucun candidat sur ces foyers.'}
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
Le dépôt de candidats en base est optionnel.
Voir [la méthode](../../docs/notes/comparateur.md).
`
}
