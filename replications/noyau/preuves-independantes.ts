#!/usr/bin/env bun
/**
 * Fait vérifier les réponses « impossible » du noyau par deux programmes qu'il n'utilise pas : cvc5 écrit une preuve, Ethos la contrôle
 * contre la question d'origine. Les réponses « possible » sont confirmées par cvc5. Les questions reçues doivent être, une à une, celles
 * de la référence : sans ce contrôle, une question remplacée par une autre serait « vérifiée » à sa place.
 *   bun replications/noyau/conservation.ts --smt <questions>
 *   bun replications/noyau/preuves-independantes.ts <questions> <cvc5> <ethos> <proofs/eo/cpc/Cpc.eo> [dossier des preuves]
 */
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { sha256Hex } from '../../packages/core/src/legi.ts'
import { controlerQuestions, type Manifeste } from './controles-conservation.ts'

const [questions, cvc5, ethos, regles, garde] = process.argv.slice(2)
if (!questions || !cvc5 || !ethos || !regles)
  throw new Error('Usage : preuves-independantes.ts <questions> <cvc5> <ethos> <Cpc.eo> [preuves]')
const sortie = garde ?? mkdtempSync(join(tmpdir(), 'preuves-'))
mkdirSync(sortie, { recursive: true })

/** cvc5 abîme les noms accentués : chaque caractère non ASCII devient ~uXXXX~. Le ~ n'est dans aucun nom, donc rien ne se confond. */
export function ascii(smt: string): string {
  if (smt.includes('~')) throw new Error('Un nom contient déjà ~')
  return [...smt]
    .map((c) => (c.charCodeAt(0) < 128 ? c : `~u${c.codePointAt(0)?.toString(16).padStart(4, '0')}~`))
    .join('')
}
/** « (and X) » à un seul membre a le même sens que X, et cvc5 le récrit : la preuve ne retrouverait plus son hypothèse. */
export const membreSeul = (smt: string) =>
  smt.replace(/\(assert \(and (\((?:not|=) \|[^|]*\|(?: [^()]*)?\)|\|[^|]*\|)\)\)/g, '(assert $1)')

const lancer = (commande: string[], entree?: string) => {
  const p = Bun.spawnSync(commande, { stdin: entree ? Buffer.from(entree) : undefined, timeout: 30_000 })
  return { code: p.exitCode, texte: p.stdout.toString() }
}
const compte = { impossibles: 0, preuves_verifiees: 0, possibles: 0, possibles_confirmees: 0 }
const ecarts: string[] = []
if (import.meta.main) {
  const manifeste = readFileSync(join(import.meta.dir, 'conservation.json'), 'utf8')
  const fichiers = new Map(
    readdirSync(questions)
      .sort()
      .map((f) => [f, readFileSync(join(questions, f), 'utf8')]),
  )
  const refuses = controlerQuestions(JSON.parse(manifeste) as Manifeste, fichiers)
  if (refuses.length) {
    console.error(
      `Questions différentes de la référence, rien n'est vérifié :\n${refuses.slice(0, 20).join('\n')}`,
    )
    process.exit(1)
  }
  for (const [f, lu] of fichiers) {
    const source = lu
      .split('\n')
      .filter((l) => !l.startsWith(';'))
      .join('\n')
    const smt = membreSeul(ascii(source))
    const nom = basename(f, '.smt2')
    if (nom.endsWith('.sat')) {
      compte.possibles++
      const r = lancer([cvc5, '--lang=smt2'], smt)
      // Un programme qui signale un échec ne confirme rien, quoi qu'il ait écrit.
      if (r.code === 0 && r.texte.trim() === 'sat') compte.possibles_confirmees++
      else ecarts.push(nom)
      continue
    }
    compte.impossibles++
    const question = join(sortie, `${nom}.smt2`)
    const preuve = join(sortie, `${nom}.cpc`)
    writeFileSync(question, smt)
    const { code, texte } = lancer(
      [
        cvc5,
        '--lang=smt2',
        '--proof-format-mode=cpc',
        '--proof-granularity=dsl-rewrite',
        '--proof-print-reference',
      ],
      `(set-option :produce-proofs true)\n${smt}\n(get-proof)\n`,
    )
    const m = code !== 0 ? null : /^unsat\n\(([\s\S]*)\)\s*$/.exec(texte)
    if (m?.[1]) writeFileSync(preuve, m[1])
    // Une étape admise sans justification rendrait la vérification vide.
    const admise = !m?.[1] || /:rule (?:trust|hole)/.test(m[1])
    const v = admise
      ? null
      : lancer([ethos, `--include=${regles}`, `--reference=${question}`, '--require-proof-of-false', preuve])
    if (v?.code === 0 && v.texte.trim() === 'correct') compte.preuves_verifiees++
    else ecarts.push(nom)
  }
  console.log(JSON.stringify({ reference_sha256: sha256Hex(manifeste), ...compte, ecarts }))
  process.exit(ecarts.length ? 1 : 0)
}
