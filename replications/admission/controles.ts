#!/usr/bin/env bun
/**
 * Campagne B, étape 1 : contrôles mécaniques des traductions figées dans campagne.json. Ne corrige rien, n'écrit rien en base.
 * Reprend où il s'est arrêté : une ligne par traduction dans le fichier de sortie.
 *   bun replications/admission/controles.ts <sortie.jsonl> [parallèles]
 */
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { uniteDeDuree } from '../../packages/core/src/fiche.ts'
import {
  assertionsPrincipales,
  extraireInvariants,
  invariantsManquants,
} from '../../packages/core/src/invariants.ts'
import { lireDeclaration } from '../../packages/core/src/traduction.ts'
import { createSql } from '../../packages/db/src/client.ts'
import { verifier } from '../../scripts/verifier-inconnues.ts'

const [sortie, paralleles = '3'] = process.argv.slice(2)
if (!sortie) throw new Error('Usage : controles.ts <sortie.jsonl> [parallèles]')
const h = (s: string) => createHash('sha256').update(s).digest('hex')
const { traductions } = (await Bun.file(join(import.meta.dir, 'campagne.json')).json()) as {
  traductions: { id: number; path: string; legiarti: string; sha256: string }[]
}
const faits = new Set(
  existsSync(sortie)
    ? readFileSync(sortie, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((l) => (JSON.parse(l) as { id: number }).id)
    : [],
)
const sql = createSql(undefined, { max: 1, connection: { default_transaction_read_only: true } })
const textes = new Map(
  (
    await sql<{ id: string; content: string }[]>`
      select id::text, content from work_submission where id = any(${traductions.map((t) => t.id)})`
  ).map((l) => [Number(l.id), l.content]),
)
await sql.end()
const fiches = readdirSync('corpus/analyses')
const ficheDe = (id: string) => {
  const versions = fiches.filter((f) => f.startsWith(`${id}.`))
  const v = (f: string) => Number(/\.v(\d+)\.md$/.exec(f)?.[1] ?? 1)
  const f = versions.sort((a, b) => v(b) - v(a))[0]
  return f ? { nom: f, texte: readFileSync(`corpus/analyses/${f}`, 'utf8') } : null
}
const dossier = mkdtempSync(join(tmpdir(), 'admission-'))

async function controler(t: (typeof traductions)[number]) {
  const debut = performance.now()
  const texte = textes.get(t.id)
  if (!texte || h(texte) !== t.sha256)
    return { id: t.id, path: t.path, erreur: 'texte changé depuis le relevé' }
  const blocs = [...texte.matchAll(/^```catala\n([\s\S]*?)^```/gm)].map((m) => m[1] ?? '')
  const fiche = ficheDe(t.legiarti)
  const interfaceFiche = fiche ? /^```catala\n([\s\S]*?)^```/m.exec(fiche.texte)?.[1] : undefined
  const d = interfaceFiche ? lireDeclaration(interfaceFiche) : null
  const durees = (d?.entrees ?? []).filter((e) => /durée/.test(e.type))
  // Une unité peut être dite dans n'importe quelle phrase de la fiche qui nomme l'entrée.
  const sansUnite = durees
    .filter((e) => !(fiche?.texte.split('\n') ?? []).some((l) => l.includes(e.nom) && uniteDeDuree(l)))
    .map((e) => e.nom)
  const contraintes = d && fiche ? extraireInvariants(fiche.texte, d) : []
  const manquantes = d ? invariantsManquants(contraintes, assertionsPrincipales(blocs, d.scope)) : []
  let inconnues:
    | { alertes: number; a_relire: number; situations: number; exemple?: string }
    | { erreur: string }
    | null = null
  if (/optionnel de/.test(blocs[0] ?? '') || /Inconnu/i.test(blocs[0] ?? '')) {
    const f = join(dossier, `${t.id}.catala_fr`)
    writeFileSync(f, texte)
    try {
      const r = (await verifier(f)).trim().split('\n')
      const bilan = /^(\d+) situations.* (\d+) à relire, (\d+) alertes$/.exec(r.at(-1) ?? '')
      inconnues = {
        situations: Number(bilan?.[1]),
        a_relire: Number(bilan?.[2]),
        alertes: Number(bilan?.[3]),
        ...(r.length > 1 ? { exemple: r[0]?.slice(0, 900) } : {}),
      }
    } catch (e) {
      inconnues = { erreur: String(e).slice(0, 300) }
    }
  }
  return {
    id: t.id,
    path: t.path,
    legiarti: t.legiarti,
    fiche: fiche?.nom ?? null,
    interface_lue: Boolean(d),
    durees: durees.length,
    durees_sans_unite: sansUnite,
    contraintes: contraintes.length,
    contraintes_manquantes: manquantes.map((i) => ({
      entree: [i.entree, ...i.champs].join('.'),
      sens: i.sens,
      citation: i.citation.slice(0, 300),
    })),
    inconnues,
    ms: Math.round(performance.now() - debut),
  }
}
const reste = traductions.filter((t) => !faits.has(t.id))
await Promise.all(
  Array.from({ length: Number(paralleles) }, async () => {
    for (let t = reste.shift(); t; t = reste.shift())
      appendFileSync(sortie, `${JSON.stringify(await controler(t))}\n`)
  }),
)
