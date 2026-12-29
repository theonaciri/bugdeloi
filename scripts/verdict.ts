#!/usr/bin/env bun
/**
 * Clé et signature d'un relecteur (docs/review/verdicts-signes.md).
 *   bun scripts/verdict.ts cle <fichier privé>          crée la clé, affiche la clé publique à enregistrer
 *   bun scripts/verdict.ts signer <fichier privé> <famille> <pr> <sha> favorable|defavorable <défauts>
 *   bun scripts/verdict.ts lire <pr> <sha> <famille>    revues en JSON sur l'entrée standard : [{ body, submittedAt, lastEditedAt, commit }]
 *   V2, liée à la base, au diff et à la politique (docs/review/avis-v2.md) ; à lancer dans un clone à jour :
 *   bun scripts/verdict.ts cible <pr> <base> <sha> <auteurs>          affiche ce qui sera signé
 *   bun scripts/verdict.ts signer-v2 <fichier privé> auteur|relecteur <famille> <pr> <base> <sha> <auteurs> favorable|defavorable <défauts>
 */
import { execFileSync } from 'node:child_process'
import { generateKeyPairSync } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import {
  type Cible,
  type Entree,
  empreinteDiff,
  empreintePolitique,
  type Role,
  signerAvis,
} from './lib/avis.ts'
import { avisEnVigueur, type Revue, signer, type Verdict } from './lib/verdict.ts'

const DEPOT = 'theonaciri/bugdeloi'
const git = (...args: string[]) =>
  execFileSync('git', args, { encoding: 'utf8', maxBuffer: 1 << 28 }).trimEnd()
const arbre = (commit: string): Entree[] =>
  git('ls-tree', '-r', '-z', '--full-tree', commit)
    .split('\0')
    .filter(Boolean)
    .map((l) => {
      const [meta = '', path = ''] = l.split('\t')
      const [mode = '', , sha = ''] = meta.split(' ')
      return { path, mode, sha }
    })
const maintenant = () => new Date().toISOString().replace(/\.\d+Z$/, 'Z')

/** Calculée depuis Git, jamais recopiée de la PR : le signataire voit ce qu'il signe. */
function cible(pr: string, base: string, commit: string, auteurs: string): Cible {
  if (git('merge-base', base, commit) !== base)
    throw new Error('La tête ne contient pas la base : mets la branche à jour')
  const avant = arbre(base)
  const politique = empreintePolitique(avant)
  if (!politique) throw new Error('La base ne contient pas toute la politique de relecture')
  return {
    depot: DEPOT,
    pr: Number(pr),
    commit,
    base,
    diff: empreinteDiff(avant, arbre(commit)),
    politique,
    auteurs: [...new Set(auteurs.split(','))].sort(),
  }
}

const [action, ...a] = process.argv.slice(2)
if (action === 'cle' && a[0]) {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  // « wx » : une clé existante n'est jamais écrasée.
  writeFileSync(a[0], privateKey.export({ format: 'pem', type: 'pkcs8' }), { mode: 0o600, flag: 'wx' })
  console.log(publicKey.export({ format: 'der', type: 'spki' }).toString('base64'))
} else if (action === 'signer' && a.length === 6) {
  const [cle = '', famille = '', pr, commit = '', avis, defauts] = a
  console.log(
    signer(
      {
        depot: DEPOT,
        pr: Number(pr),
        commit,
        famille,
        avis: avis as Verdict['avis'],
        defauts: Number(defauts),
        date: maintenant(),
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
  console.log(avis?.verdict.commit === commit ? 'favorable' : 'aucun')
} else if (action === 'cible' && a.length === 4) {
  const [pr = '', base = '', sha = '', auteurs = ''] = a
  console.log(JSON.stringify(cible(pr, base, sha, auteurs), null, 2))
} else if (action === 'signer-v2' && a.length === 9) {
  const [cle = '', role, famille = '', pr = '', base = '', sha = '', auteurs = '', avis, defauts] = a
  console.log(
    signerAvis(
      {
        ...cible(pr, base, sha, auteurs),
        role: role as Role,
        famille,
        avis: avis as Verdict['avis'],
        defauts: Number(defauts),
        date: maintenant(),
      },
      readFileSync(cle, 'utf8'),
    ),
  )
} else {
  console.error(
    'Usage : bun scripts/verdict.ts cle|signer|lire|cible|signer-v2 (voir docs/review/verdicts-signes.md et avis-v2.md)',
  )
  process.exit(2)
}
