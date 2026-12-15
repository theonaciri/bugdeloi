#!/usr/bin/env bun
/**
 * Ouvre les dossiers N4 d'un lot d'articles à partir de fonctions de référence.
 *
 * Usage : bun scripts/n4-lot.ts <dossier contenant work.json et ref_*.py> [parallélisme]
 * Dans work.json, déclarer ensemble translation_family, reference_family et reference_model.
 * Leur absence ne permet pas de déduire une indépendance entre familles.
 *
 * Pour chaque fonction `r_<article>` : écrit replications/n4/<legiarti>.py, lance le différentiel,
 * ajoute à l'article les cas témoins dérivés de la référence, puis appelle run-n4.ts. Un article en
 * échec est remis en l'état ; son motif est consigné dans <dossier>/resultats.json.
 */
import { closeSync, existsSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { detectEngineAndImage } from './lib/catala-image.ts'
import { buildPythonHarness } from './lib/catala-python.ts'
import { provenanceYaml } from './n4-provenance.ts'

const { engine, image } = await detectEngineAndImage()
const dossier = process.argv[2]
const parallele = Number(process.argv[3] ?? 3)
if (!dossier) throw new Error('Usage : bun scripts/n4-lot.ts <dossier> [parallélisme]')

type Article = {
  num: string
  id: string
  file: string
  scope: string
  translation_family?: string
  reference_family?: string
  reference_model?: string
}
type Resultat = { num: string; etat: 'ok' | 'ecart' | 'mutation' | 'erreur'; detail?: unknown }

const work = JSON.parse(readFileSync(join(dossier, 'work.json'), 'utf8')) as Record<string, Article>

// Extrait chaque fonction de référence sans exécuter le fichier sur l'hôte.
function fonctions(): Map<string, { code: string; imports: string; modele: string }> {
  const out = new Map<string, { code: string; imports: string; modele: string }>()
  for (const f of readdirSync(dossier as string).sort()) {
    if (!/^ref_.*\.py$/.test(f)) continue
    const lignes = readFileSync(join(dossier as string, f), 'utf8').split('\n')
    const imports = lignes
      .filter((l) => /^(import (datetime|calendar)|from fractions import Fraction)\s*$/.test(l))
      .join('\n')
    for (let i = 0; i < lignes.length; i++) {
      const m = /^def (r_[a-z0-9_]+)\(i\):/.exec(lignes[i] ?? '')
      if (!m?.[1]) continue
      let j = i + 1
      while (j < lignes.length && (/^\s/.test(lignes[j] ?? '') || (lignes[j] ?? '') === '')) j++
      const code = lignes.slice(i, j).join('\n').trimEnd()
      const a = work[m[1]]
      if (!a) throw new Error(`Référence hors lot : ${m[1]}`)
      if (out.has(m[1])) throw new Error(`Référence en double : ${m[1]}`)
      provenanceYaml(a.translation_family, a.reference_family)
      if (a.reference_family && !a.reference_model) throw new Error('Modèle de référence manquant')
      if (a.reference_model && (!a.reference_family || !/^[a-zA-Z0-9._-]+$/.test(a.reference_model)))
        throw new Error('Provenance du modèle incorrecte')
      out.set(m[1], { code, imports, modele: a.reference_model ?? 'non déclaré' })
      i = j - 1
    }
  }
  return out
}

async function lancer(cmd: string[], stdin?: string) {
  const p = Bun.spawn(cmd, {
    stdin: stdin === undefined ? 'ignore' : Buffer.from(stdin),
    stdout: 'pipe',
    stderr: 'pipe',
  })
  const minuteur = setTimeout(() => p.kill(), 900_000)
  try {
    const [stdout, stderr, code] = await Promise.all([
      new Response(p.stdout).text(),
      new Response(p.stderr).text(),
      p.exited,
    ])
    return { stdout, stderr, code }
  } finally {
    clearTimeout(minuteur)
  }
}

async function traiter(nom: string, a: Article, f: { code: string; imports: string; modele: string }) {
  const bas = a.id.toLowerCase()
  const spec = `replications/n4/${bas}.py`
  const fichier = `corpus/${a.file}`
  if (existsSync(`corpus/redteam/${bas}.yaml`) || existsSync(spec)) return null
  // Une seconde référence remplace une première qui divergeait : le dossier le dit.
  const mention = /n4b\/?$/.test(dossier as string)
    ? '\nSeconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.\nCelle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code).'
    : ''
  const imports = new Set(['import datetime', 'from fractions import Fraction', ...f.imports.split('\n')])
  const originalBytes = readFileSync(fichier)
  const original = originalBytes.toString('utf8')
  let fd: number
  try {
    fd = openSync(spec, 'wx')
  } catch (error) {
    // Une autre exécution peut avoir réservé le fichier depuis le contrôle ci-dessus.
    if ((error as NodeJS.ErrnoException | null)?.code === 'EEXIST') return null
    throw error
  }
  let retained = false
  let articleTouched = false
  const abandon = (etat: Resultat['etat'], detail: unknown): Resultat => ({ num: a.num, etat, detail })
  try {
    try {
      writeFileSync(
        fd,
        `"""Référence de l'article ${a.num} (${a.id}), écrite depuis le texte et l'interface seuls
par un modèle de la famille ${a.reference_family ?? 'non déclarée'} (${f.modele}), sans lire la traduction.${mention}"""
${[...imports].filter(Boolean).join('\n')}
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = ${JSON.stringify(a.file)}
${a.reference_family ? `TRANSLATION_FAMILY = ${JSON.stringify(a.translation_family)}\nREFERENCE_FAMILY = ${JSON.stringify(a.reference_family)}` : ''}


${f.code.replace(`def ${nom}(i):`, 'def ref(i):')}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
`,
      )
    } finally {
      closeSync(fd)
    }
    const module = /^>\s*Module\s+([A-Za-z0-9_]+)/m.exec(original.split('\n').slice(0, 8).join('\n'))?.[1]
    const script = `${buildPythonHarness(a.file, module ?? `N4_${a.id}`, module !== undefined)}
import contextlib, importlib.util
with contextlib.redirect_stdout(sys.stderr):
    s = importlib.util.spec_from_file_location('n4_spec', '/spec.py')
    spec = importlib.util.module_from_spec(s)
    s.loader.exec_module(spec)
    diff = spec.run_differential(mod, rt)
    bloc = ''
    if diff['unexplainedDivergences'] == 0 and diff['totalCases'] >= 10000:
        e, so, cas = spec.commun.temoins(mod, rt, spec.ref, spec.REL)
        bloc = spec.commun.bloc_de_test(spec.commun.source(spec.REL), e, so, cas, ${JSON.stringify(spec)})
print(json.dumps({'diff': diff, 'bloc': bloc, 'mutants': len(spec.MUTANTS)}, ensure_ascii=False))
`
    const prep = await lancer(
      [
        engine,
        'run',
        '-i',
        '--rm',
        '--network=none',
        '--memory=2g',
        '-v',
        `${resolve('corpus')}:/corpus:ro`,
        '-v',
        `${resolve(spec)}:/spec.py:ro`,
        '-v',
        `${resolve('replications/n4')}:/n4lib:ro`,
        '-e',
        'PYTHONDONTWRITEBYTECODE=1',
        '-w',
        '/tmp',
        image,
        'python3',
        '-',
      ],
      script,
    )
    if (prep.code !== 0) return abandon('erreur', prep.stderr.slice(-800))
    const { diff, bloc, mutants } = JSON.parse(prep.stdout) as {
      diff: { totalCases: number; unexplainedDivergences: number; samples: unknown[] }
      bloc: string
      mutants: number
    }
    if (diff.unexplainedDivergences !== 0 || diff.totalCases < 10_000) {
      return abandon('ecart', {
        cas: diff.totalCases,
        ecarts: diff.unexplainedDivergences,
        exemples: diff.samples.slice(0, 2),
      })
    }
    if (mutants === 0) return abandon('mutation', 'aucun mutant')
    articleTouched = true
    writeFileSync(fichier, `${original.trimEnd()}\n${bloc}`)
    const run = await lancer(['bun', 'scripts/run-n4.ts', 'run', a.id, spec])
    if (run.code !== 0) return abandon('mutation', (run.stderr + run.stdout).slice(-600))
    retained = true
    return { num: a.num, etat: 'ok' } satisfies Resultat
  } finally {
    if (!retained) {
      try {
        if (articleTouched) writeFileSync(fichier, originalBytes)
      } finally {
        rmSync(spec, { force: true })
      }
    }
  }
}

const refs = fonctions()
const chemin = join(dossier, 'resultats.json')
const resultats = (existsSync(chemin) ? JSON.parse(readFileSync(chemin, 'utf8')) : {}) as Record<
  string,
  Resultat
>
const file = [...refs.keys()].filter((n) => work[n] && resultats[n]?.etat !== 'ok')
console.log(`${refs.size} références, ${file.length} à traiter`)
await Promise.all(
  Array.from({ length: parallele }, async () => {
    for (let nom = file.shift(); nom; nom = file.shift()) {
      const r = await traiter(nom, work[nom] as Article, refs.get(nom) as never).catch(
        (e): Resultat => ({
          num: work[nom as string]?.num ?? (nom as string),
          etat: 'erreur',
          detail: String(e),
        }),
      )
      if (!r) continue
      resultats[nom] = r
      writeFileSync(chemin, JSON.stringify(resultats, null, 1))
      console.log(r.num, r.etat)
    }
  }),
)
const bilan: Record<string, number> = {}
for (const r of Object.values(resultats)) bilan[r.etat] = (bilan[r.etat] ?? 0) + 1
console.log(bilan)
