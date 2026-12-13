// Contrôle un lot entier en une commande, dans un seul conteneur, et écrit un dossier par article.
//   bun lot.ts <worktree absolu> <numéro de lot | ARTICLE…>
// Sorties : lots/<numéro>/<ARTICLE>.md (à lire) et lots/<numéro>/rapport.json. Rien n'est écrit dans le corpus.
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const [wt, ...choix] = process.argv.slice(2)
if (!wt?.startsWith('/') || !choix.length) throw new Error('Usage : bun lot.ts <worktree absolu> <numéro de lot | ARTICLE…>')
// Le bundle est à côté du script (.compare/subq) ou au-dessus (branche de transfert).
const ici = import.meta.dir
const bundle = existsSync(`${ici}/cr-subq-audit`) ? `${ici}/cr-subq-audit` : `${ici}/..`
const sol = `${bundle}/sol`
const lots: Record<string, string[]> = JSON.parse(readFileSync(`${ici}/lots.json`, 'utf8'))
const numero = choix.length === 1 && /^\d+$/.test(choix[0]!) ? choix[0]! : null
if (numero && !lots[numero]) throw new Error(`Lot ${numero} inconnu. Lots : ${Object.keys(lots).join(', ')}.`)
const noms = numero ? lots[numero]! : choix
const { buildPythonHarness } = await import(`${wt}/scripts/lib/catala-python.ts`)

// Image verrouillée par le dépôt ; sinon, celle que cette machine a construite (ARM neuf) ou BDL_IMAGE.
async function image(): Promise<string> {
  if (process.env.BDL_IMAGE) return process.env.BDL_IMAGE
  try {
    const { resolveSandboxImage } = await import(`${wt}/packages/runner/src/index.ts`)
    return await resolveSandboxImage()
  } catch (error) {
    const locale = 'localhost/bugdeloi-catala:1.3.2'
    if (Bun.spawnSync(['podman', 'image', 'exists', locale]).exitCode === 0) return locale
    throw error
  }
}

const work = JSON.parse(readFileSync(`${sol}/work.json`, 'utf8'))
const references = readdirSync(sol)
  .filter((nom) => /^ref_\d+\.py$/.test(nom))
  .map((nom) => [nom, readFileSync(`${sol}/${nom}`, 'utf8')] as const)
const articles = noms.map((nom) => {
  const cle = Object.keys(work).find((k) => work[k].num.toLowerCase() === nom.toLowerCase())
  if (!cle) throw new Error(`${nom} : article absent de work.json.`)
  const a = work[cle]
  const reference = references.find(([, texte]) => texte.includes(`def ${cle}(i):`))
  if (!reference) throw new Error(`${nom} : référence absente.`)
  const brut = readFileSync(`${wt}/corpus/${a.file}`, 'utf8')
  const module = /^>\s*Module\s+([A-Za-z0-9_]+)/m.exec(brut.split('\n').slice(0, 8).join('\n'))?.[1]
  const debut = reference[1].indexOf(`def ${cle}(i):`)
  const fin = reference[1].indexOf('\n\n\n', debut)
  return {
    cle,
    num: a.num as string,
    champ: a.scope as string,
    id: a.id as string,
    file: a.file as string,
    ref: reference[0],
    harnais: buildPythonHarness(a.file, module ?? `N4_${a.id}`, module !== undefined),
    source: brut,
    fonction: reference[1].slice(debut, fin < 0 ? undefined : fin),
  }
})

// Quatre articles à la fois ; chacun travaille dans son propre dossier.
const chef = `import sys, json, subprocess, concurrent.futures as f
def un(a):
    p = subprocess.run(['python3', '/lot_article.py', json.dumps(a)], capture_output=True, text=True)
    return json.loads(p.stdout) if p.returncode == 0 else {'article': a['num'], 'erreur': p.stderr[-1500:]}
with f.ThreadPoolExecutor(4) as x:
    print(json.dumps(list(x.map(un, json.load(sys.stdin))), ensure_ascii=False))`
// Cas d'oracle des articles du lot (corpus/oracles) : la CI les rejoue, et un échec y coûte une revue entière.
async function oracles(): Promise<Map<string, string>> {
  const etat = new Map<string, string>()
  const genere = mkdtempSync(join(tmpdir(), 'oracles-'))
  const copie = mkdtempSync(join(tmpdir(), 'oracles-copie-'))
  try {
    chmodSync(genere, 0o755)
    const e = Bun.spawnSync(['bun', 'scripts/check-oracles.ts', '--emit-dir', genere], { cwd: wt, stdout: 'pipe', stderr: 'pipe' })
    if (e.exitCode) return new Map(articles.map((a) => [a.num, `schéma invalide : ${e.stderr.toString().trim().slice(0, 400)}`]))
    const fichiers = e.stdout.toString().trim().split('\n')
    const c = Bun.spawnSync(['tools/stage-corpus.sh', genere, copie], { cwd: wt, stdout: 'pipe', stderr: 'pipe' })
    if (c.exitCode) throw new Error(c.stderr.toString())
    chmodSync(copie, 0o755)
    for (const a of articles) {
      const miens = fichiers.filter((n) => new RegExp(`(^|/)oracles_generated_\\d+_${a.champ.toLowerCase()}\\.catala_fr$`).test(n))
      if (!miens.length) continue
      const t = Bun.spawnSync(
        ['podman', 'run', '--rm', '--pull=never', '--network=none', '--security-opt=label=disable', '--read-only', '--tmpfs', '/tmp:rw,mode=1777',
          '--tmpfs', '/build:rw,exec,mode=1777', '-e', 'CLERK_BUILD_DIR=/build', '-e', 'CLERK_TARGET_DIR=/build/targets', '-v', `${copie}:/work:ro`,
          '-w', '/work', IMAGE, 'clerk', 'test', '-I', '.', '--color=never', ...miens],
        { stdout: 'pipe', stderr: 'pipe' },
      )
      const texte = `${t.stdout}${t.stderr}`
      etat.set(a.num, t.exitCode === 0 ? 'verts' : `ROUGES : ${texte.split('\n').filter((l) => /Assertion failed|[Ee]rror/.test(l)).join(' ; ').trim().slice(0, 400)}`)
    }
    return etat
  } finally {
    for (const d of [genere, copie]) rmSync(d, { recursive: true, force: true })
  }
}
const IMAGE = await image()

// Règles du dépôt (citation des constantes, textes, doublons) : contrôlées d'abord, avant toute passe longue.
const regles = Bun.spawnSync(['bun', 'scripts/check-corpus-pr.ts'], { cwd: wt, stdout: 'pipe', stderr: 'pipe' })
if (regles.exitCode) {
  console.error(`${regles.stdout}${regles.stderr}`.trim())
  console.error('\nCorrige d’abord ces refus, puis relance.')
  process.exit(1)
}

const entree = articles.map(({ source: _s, fonction: _f, ...a }) => a)
const depart = performance.now()
const p = Bun.spawnSync(
  ['podman', 'run', '-i', '--rm', '--pull=never', '--network=none', '--security-opt=label=disable', '-e', 'PYTHONDONTWRITEBYTECODE=1',
    '-v', `${wt}/corpus:/corpus:ro`, '-v', `${sol}:/sol:ro`, '-v', `${wt}/replications/n4:/n4lib:ro`,
    '-v', `${ici}/lot_article.py:/lot_article.py:ro`, '-w', '/tmp', IMAGE, 'python3', '-c', chef],
  { stdin: Buffer.from(JSON.stringify(entree)), stdout: 'pipe', stderr: 'pipe' },
)
if (p.exitCode) { console.error(p.stderr.toString().slice(-2000)); process.exit(1) }
// biome-ignore lint/suspicious/noExplicitAny: rapport produit par lot_article.py
const resultats: any[] = JSON.parse(p.stdout.toString())

const etatOracles = await oracles()
const sortie = `${ici}/lots/${numero ?? 'libre'}`
mkdirSync(sortie, { recursive: true })
writeFileSync(`${sortie}/rapport.json`, JSON.stringify(resultats, null, 1))
const verifs = new Map(
  readFileSync(`${bundle}/subq/verifications.jsonl`, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).map((v) => [v.article, v]),
)
// Un article aux sorties nombreuses donne parfois des milliers de groupes : seuls les plus gros sont détaillés, et un
// décompte par sortie montre d'où viennent les autres.
// biome-ignore lint/suspicious/noExplicitAny: rapport produit par lot_article.py
type Groupes = Record<string, any>
const MAX_GROUPES = 8
const principaux = (g: Groupes) => Object.entries(g).sort(([a, x], [b, y]) => a.split(' + ').length - b.split(' + ').length || y.cas - x.cas).slice(0, MAX_GROUPES)
const resumeGroupes = (g: Groupes) => {
  if (Object.keys(g).length <= MAX_GROUPES) return ''
  const parSortie = new Map<string, number>()
  for (const [sorties, { cas }] of Object.entries(g)) for (const sortie of sorties.split(' + ')) parSortie.set(sortie, (parSortie.get(sortie) ?? 0) + cas)
  return `\n\nLes ${MAX_GROUPES} groupes les plus simples sont détaillés ci-dessous, sur ${Object.keys(g).length} ; tous sont dans rapport.json. Écarts par sortie :\n\n${[...parSortie].sort((a, b) => b[1] - a[1]).map(([sortie, cas]) => `- \`${sortie}\` : ${cas}`).join('\n')}`
}
const bloc = (langage: string, texte: string) => `\`\`\`\`${langage}\n${texte.trim()}\n\`\`\`\``
for (const [i, r] of resultats.entries()) {
  const a = articles[i]!
  const fiches = readdirSync(`${wt}/corpus/analyses`).filter((n) => n === `${a.id}.md` || new RegExp(`^${a.id}\\.v\\d+\\.md$`).test(n))
  const rang = (n: string) => Number(/\.v(\d+)\.md$/.exec(n)?.[1] ?? 1)
  const fiche = fiches.sort((x, y) => rang(y) - rang(x))[0]
  const texteFiche = fiche ? readFileSync(`${wt}/corpus/analyses/${fiche}`, 'utf8') : ''
  const v = verifs.get(a.num)
  const n4 = existsSync(`${wt}/corpus/redteam/${a.id.toLowerCase()}.yaml`)
  const avantTests = a.source.split('```catala\n#[test]')[0]!
  const sections = [
    `# ${a.num} · ${a.id}`,
    `Fichier à corriger : \`corpus/${a.file}\`${n4 ? '\n\n**Dossier N4 existant** : si un témoin ou un test encode la règle actuelle, mets l’article de côté.' : ''}`,
    `## 1. Texte officiel et règles actuelles\n\n${bloc('markdown', avantTests)}`,
    `## 2. Fiche d’analyse (${fiche ?? 'absente'})\n\n${bloc('markdown', texteFiche.slice(Math.max(0, texteFiche.indexOf('## Interface'))))}`,
    r.erreur ? `## 3. Contrôles\n\nErreur :\n\n${bloc('text', r.erreur)}` : `## 3. Contrôles\n\n- Tests Catala : ${r.tests ? 'verts' : 'rouges'}
- Cas d’oracle : ${etatOracles.get(a.num) ?? 'aucun'}${etatOracles.get(a.num)?.startsWith('ROUGES') ? `\n\n  Lis corpus/oracles/cr/${a.num.toLowerCase()}.yaml. Si la source citée confirme la valeur attendue, la correction est fausse ou l’article est à mettre de côté. Si le scénario contredit sa propre source, signale-le dans la PR sans toucher au fichier.\n` : ''}
- Différentiel : ${r.differentiel.ecarts} écart(s) sur ${r.differentiel.cas} cas, en ${Object.keys(r.differentiel.groupes).length} groupe(s)
- Mutations : ${r.mutations.detectees} détectée(s) sur ${r.mutations.total}${resumeGroupes(r.differentiel.groupes)}${principaux(r.differentiel.groupes).map(([sorties, g]) => `\n\n### Écart sur ${sorties}\n\n${bloc('json', JSON.stringify(g, null, 1))}`).join('')}${r.mutations.survivantes.length ? `\n\n### Mutations non détectées\n\n${r.mutations.survivantes.map((s: string) => `- \`${s}\``).join('\n')}` : ''}${r.cas_proposes?.bloc ? `\n\n### Cas d’essai proposés\n\nLa référence et le code actuel concordent sur ces cas : ils peuvent partager une erreur. Contrôle chaque valeur contre le texte, renomme les cas et cite l’alinéa avant de les reprendre.\n\n${bloc('markdown', r.cas_proposes.bloc)}${r.cas_proposes.survivantes_apres.length ? `\n\nEncore non détectées avec ces cas :\n\n${r.cas_proposes.survivantes_apres.map((s: string) => `- \`${s}\``).join('\n')}` : ''}` : ''}`,
    `## 4. Référence indépendante (${a.ref})\n\nÉcrite par une autre famille de modèles. Elle peut avoir tort.\n\n${bloc('python', a.fonction)}`,
    `## 5. Proposition SubQ\n\n${v ? `Indice à vérifier, jamais une autorité.\n\n- Constat : ${v.evidence}\n- Correctif : ${v.proposed_fix}\n- Doutes : ${v.remaining_uncertainties}` : 'Aucune.'}`,
  ]
  writeFileSync(`${sortie}/${a.num}.md`, `${sections.join('\n\n')}\n`)
  console.log(a.num.padEnd(10), r.erreur ? `ERREUR : ${r.erreur.trim().split('\n').at(-1)}` : `${r.tests ? 'tests verts' : 'TESTS ROUGES'} · ${r.differentiel.ecarts} écart(s), ${Object.keys(r.differentiel.groupes).length} groupe(s) · mutations ${r.mutations.detectees}/${r.mutations.total}${r.cas_proposes ? ` (${r.mutations.total - r.cas_proposes.survivantes_apres.length}/${r.mutations.total} avec ${r.cas_proposes.nombre} cas proposés)` : ''}${etatOracles.has(a.num) ? ` · oracles ${etatOracles.get(a.num)!.startsWith('verts') ? 'verts' : 'ROUGES'}` : ''}${n4 ? ' · dossier N4' : ''}`)
}
console.log(`\n${Math.round((performance.now() - depart) / 1000)} s. Dossiers : ${sortie}`)
if (resultats.some((r) => r.erreur || !r.tests) || [...etatOracles.values()].some((e) => e !== 'verts')) process.exitCode = 1
