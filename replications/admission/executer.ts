#!/usr/bin/env bun
/**
 * Mesure A : rejoue avec Catala les situations où un lecteur annonce une réponse fausse. Montre les réponses réelles ; ne juge pas.
 *   bun replications/admission/executer.ts <dossier des lectures d'un profil> <sortie.json> [LEGIARTI…]
 */
import { chmodSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { lireDeclaration } from '../../packages/core/src/traduction.ts'
import { runInSandbox } from '../../packages/runner/src/index.ts'

const [lectures, sortie, ...choix] = process.argv.slice(2)
if (!lectures || !sortie) throw new Error('Usage : executer.ts <lectures> <sortie.json> [LEGIARTI…]')
const tirage = (await Bun.file(join(import.meta.dir, 'echantillon.json')).json()) as {
  commit: string
  echantillon: { path: string; legiarti: string }[]
}
interface Constat {
  sorte: string
  citation: string
  situation: string
  repond: string
  attendu: string
  ligne: string
}

/** Valeur Catala d'une entrée, ou null si la situation ne la donne pas sous une forme lisible. */
function valeur(brut: string, type: string): string | null {
  // Un lecteur écrit parfois les booléens en anglais.
  const v = brut
    .trim()
    .replace(/^true\b/, 'vrai')
    .replace(/^false\b/, 'faux')
  const option = type.startsWith('optionnel de ')
  if (option && /^Absent\b/.test(v)) return 'Absent'
  const nu = v.replace(/^Présent (?:contenu )?/, '')
  const t = type.replace(/^optionnel de /, '')
  let r: string | null = null
  if (t === 'booléen') r = /^(vrai|faux)\b/.exec(nu)?.[1] ?? null
  else if (t === 'date') r = /^\|?(\d{4}-\d{2}-\d{2})/.exec(nu)?.[1] ?? null
  else if (t === 'entier') r = /^-?\d+/.exec(nu.replace(/[\s ](?=\d)/g, ''))?.[0] ?? null
  else if (t === 'décimal') r = /^-?\d+(?:,\d+)?/.exec(nu.replace(/[\s ](?=\d)/g, ''))?.[0] ?? null
  else if (t === 'argent') r = /^-?\d+(?:,\d+)?/.exec(nu.replace(/[\s ](?=\d)/g, ''))?.[0] ?? null
  else if (/^\p{Lu}/u.test(t)) r = /^[\p{L}\d_]+/u.exec(nu)?.[0] ?? null
  if (r === null) return null
  if (t === 'date') r = `|${r}|`
  if (t === 'décimal' && !r.includes(',')) r += ',0'
  if (t === 'argent') r += ' €'
  return option ? `Présent contenu ${r}` : r
}
const resultats: object[] = []
for (const f of readdirSync(lectures).sort()) {
  const x = JSON.parse(readFileSync(join(lectures, f), 'utf8')) as { legiarti: string; constats: Constat[] }
  const p = tirage.echantillon.find((e) => e.legiarti === x.legiarti)
  if (!p || (choix.length && !choix.includes(x.legiarti))) continue
  const faux = x.constats.filter((c) => c.sorte === 'faux')
  if (!faux.length) continue
  const texte = Bun.spawnSync(['git', 'show', `${tirage.commit}:${p.path}`]).stdout.toString()
  const bloc = /^```catala\n([\s\S]*?)^```/m.exec(texte)?.[1] ?? ''
  const d = lireDeclaration(bloc)
  if (!d) {
    resultats.push({ legiarti: x.legiarti, erreur: 'déclaration illisible' })
    continue
  }
  for (const c of faux) {
    const manque: string[] = []
    const lignes = d.entrees.map((e) => {
      const m = new RegExp(`(?<![\\p{L}\\d_])${e.nom}\\s*=\\s*([^;]+)`, 'u').exec(c.situation)
      const v = m?.[1] ? valeur(m[1], e.type) : null
      if (v === null && !e.type.startsWith('optionnel de ')) manque.push(e.nom)
      return `  définition cas.${e.nom} égal à ${v ?? 'Absent'}`
    })
    if (manque.length) {
      resultats.push({ legiarti: x.legiarti, path: p.path, constat: c, entrees_non_lues: manque })
      continue
    }
    const dossier = mkdtempSync(join(tmpdir(), 'execution-'))
    chmodSync(dossier, 0o755)
    const essai = `\n\n\`\`\`catala\ndéclaration champ d'application EssaiAdmission:\n  résultat cas champ d'application ${d.scope}\n\nchamp d'application EssaiAdmission:\n${lignes.join('\n')}\n\`\`\`\n`
    writeFileSync(join(dossier, 'essai.catala_fr'), texte + essai)
    const r = await runInSandbox({
      workdir: dossier,
      command: [
        'sh',
        '-c',
        'mkdir -p /tmp/w && cp /work/essai.catala_fr /tmp/w/ && cd /tmp/w && clerk run --color=never essai.catala_fr --scope=EssaiAdmission',
      ],
      timeoutMs: 60_000,
      memoryMb: 1024,
      cpus: 1,
      network: false,
    })
    rmSync(dossier, { recursive: true, force: true })
    resultats.push({
      legiarti: x.legiarti,
      path: p.path,
      constat: c,
      code: r.exitCode,
      reponses: (r.stdout || r.stderr).trim().slice(-1500),
    })
  }
}
writeFileSync(sortie, `${JSON.stringify(resultats, null, 1)}\n`)
console.log(`${resultats.length} situations`)
