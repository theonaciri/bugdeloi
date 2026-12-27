#!/usr/bin/env bun
/**
 * Relève dans LEGI les versions citées par ANOMALIES.md et README.md et les écrit dans `pieces-anomalies.json`.
 *
 *   bun replications/audit-traductions/pieces.ts --source ~/.cache/bugdeloi/dila
 *
 * Les archives doivent être celles de `inventaire-legi.json`. Deux documents LEGI en désaccord donnent `divergences`.
 *
 * Le fichier est un relevé de LEGI, pas une qualification : aucun verdict n'y figure.
 */
import { writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import { type DocumentsLegi, documentUnique, inventaireFige, lireSource } from './legi.ts'

export const PIECES: Record<string, string[]> = {
  '1649': ['LEGIARTI000018124442', 'LEGIARTI000006648489', 'LEGIARTI000006648072'],
  '1648': [
    'LEGIARTI000018260994',
    'LEGIARTI000018260985',
    'LEGIARTI000018261108',
    'LEGIARTI000018261020',
    'LEGIARTI000051011486',
    'LEGIARTI000018518628',
  ],
  '1645': [
    'LEGIARTI000006907638',
    'LEGIARTI000006907639',
    'LEGIARTI000006645120',
    'LEGIARTI000018261028',
    'LEGIARTI000006650735',
    'LEGIARTI000006650738',
  ],
  '1644': ['LEGIARTI000018124419', 'LEGIARTI000006646600', 'LEGIARTI000006646547'],
  '1561': [
    'LEGIARTI000006798285',
    'LEGIARTI000006798284',
    'LEGIARTI000006796588',
    'LEGIARTI000006796589',
    'LEGIARTI000006796590',
    'LEGIARTI000006796591',
    'LEGIARTI000049391874',
  ],
  // Renvois dont la traduction recopie la peine en dur (README.md, défauts C6 et K1).
  'renvoi L321-2 vers L321-1': ['LEGIARTI000006841119', 'LEGIARTI000006841120', 'LEGIARTI000018873982'],
  'renvoi L317-6 vers L317-5': ['LEGIARTI000006841109', 'LEGIARTI000006841110', 'LEGIARTI000039784399'],
  '1470': [
    'LEGIARTI000021431100',
    'LEGIARTI000018526334',
    'LEGIARTI000006904945',
    'LEGIARTI000006904948',
    'LEGIARTI000006904950',
    'LEGIARTI000006904952',
  ],
}

export const relever = (documents: DocumentsLegi, ids: string[]) =>
  ids.map((id) => {
    const { article, divergences } = documentUnique(documents, id)
    if (divergences.length) return { id, divergences }
    if (!article) return { id, absent: true }
    const { num, etat, debut, fin, texte, note, provenance } = article
    return { id, num, etat, debut, fin, sha256: sha256Hex(texte), texte, note, provenance }
  })

if (import.meta.main) {
  const { values } = parseArgs({ options: { source: { type: 'string' } } })
  if (!values.source) throw new Error('--source <archives DILA> est nécessaire')
  const { documents, lectures } = await lireSource(
    values.source,
    Object.values(PIECES).flat(),
    inventaireFige(),
  )
  const pieces = Object.entries(PIECES).map(([sujet, ids]) => ({
    sujet: /^\d+$/.test(sujet) ? `issue #${sujet}` : sujet,
    versions: relever(documents, ids),
  }))
  writeFileSync(
    join(import.meta.dir, 'pieces-anomalies.json'),
    `${JSON.stringify({ lectures, pieces }, null, 2)}\n`,
  )
  for (const p of pieces)
    for (const v of p.versions)
      console.log(
        `${p.sujet} ${v.id} ${'num' in v ? `${v.num} ${v.etat} ${v.debut} → ${v.fin}` : v.divergences ? `divergent (${v.divergences.join(', ')})` : 'absent'}`,
      )
}
