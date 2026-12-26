#!/usr/bin/env bun
/**
 * Clé et signature d'un relecteur (docs/review/verdicts-signes.md).
 *   bun scripts/verdict.ts cle <fichier privé>          crée la clé, affiche la clé publique à enregistrer
 *   bun scripts/verdict.ts signer <fichier privé> <famille> <pr> <sha> favorable|defavorable <défauts>
 *   bun scripts/verdict.ts lire <pr> <sha> <famille>    revues en JSON sur l'entrée standard : [{ body, submittedAt, lastEditedAt, commit }]
 */
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { avisEnVigueur, type Revue, signer, type Verdict } from './lib/verdict.ts'

const DEPOT = 'theonaciri/bugdeloi'
const [action, ...a] = process.argv.slice(2)
if (action === 'cle' && a[0]) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  // « wx » : une clé existante n'est jamais écrasée.
  writeFileSync(a[0], privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' })
  console.log(publicKey.export({ format: 'der', type: 'spki' }).toString('base64'))
} else if (action === 'signer' && a.length === 6) {
  const [cle = '', famille = '', pr, commit = '', avis, defauts] = a
  const date = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  console.log(
    signer(
      {
        depot: DEPOT,
        pr: Number(pr),
        commit,
        famille,
        avis: avis as Verdict['avis'],
        defauts: Number(defauts),
        date,
      },
      readFileSync(cle, 'utf8'),
    ),
  )
} else if (action === 'lire' && a.length === 3) {
  const [pr, commit = '', famille = ''] = a
  const revues = JSON.parse(await Bun.stdin.text()) as Revue[]
  // Sans ces champs, une revue modifiée passerait inaperçue : on ne conclut pas.
  if (
    revues.some(
      (r) => typeof r.body !== 'string' || !r.submittedAt || r.lastEditedAt === undefined || !r.commit,
    )
  )
    throw new Error('Chaque revue doit donner body, submittedAt, lastEditedAt (ou null) et commit.')
  const avis = avisEnVigueur(revues, { depot: DEPOT, pr: Number(pr), famille })
  console.log(avis?.verdict.commit === commit ? avis.verdict.avis : 'aucun')
} else {
  console.error('Usage : bun scripts/verdict.ts cle|signer|lire (voir docs/review/verdicts-signes.md)')
  process.exit(2)
}
