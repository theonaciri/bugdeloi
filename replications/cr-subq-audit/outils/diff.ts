// Différentiel de 10 000 cas contre la référence Sol, sans rien écrire dans le corpus.
// bun diff.ts <worktree absolu> <ARTICLE…>
import { readdirSync, readFileSync } from 'node:fs'
const [wt, ...noms] = process.argv.slice(2)
const { buildPythonHarness } = await import(`${wt}/scripts/lib/catala-python.ts`)
// Image verrouillée de l'hôte (arm64 ou amd64), contrôlée par le runner et lancée par son identifiant.
const { resolveSandboxImage } = await import(`${wt}/packages/runner/src/index.ts`)
const image = await resolveSandboxImage()
const sol = `${import.meta.dir}/cr-subq-audit/sol`
const work = JSON.parse(readFileSync(`${sol}/work.json`, 'utf8'))
for (const nom of noms) {
  const cle = Object.keys(work).find((k) => work[k].num.toLowerCase() === nom.toLowerCase())
  if (!cle) { console.log(nom, 'absent de work.json'); continue }
  const a = work[cle]
  const f = readdirSync(sol).find((x) => /^ref_.*py$/.test(x) && readFileSync(`${sol}/${x}`, 'utf8').includes(`def ${cle}(i):`))
  const raw = readFileSync(`${wt}/corpus/${a.file}`, 'utf8')
  const module = /^>\s*Module\s+([A-Za-z0-9_]+)/m.exec(raw.split('\n').slice(0, 8).join('\n'))?.[1]
  const script = `${buildPythonHarness(a.file, module ?? `N4_${a.id}`, module !== undefined)}
import contextlib, importlib.util
sys.path.insert(0,'/n4lib'); import commun
with contextlib.redirect_stdout(sys.stderr):
    s=importlib.util.spec_from_file_location('r','/sol/${f}'); m=importlib.util.module_from_spec(s); s.loader.exec_module(m)
    d=commun.differentiel(mod, rt, m.${cle}, ${JSON.stringify(a.file)})
print(json.dumps({k:d[k] for k in('totalCases','divergences','samples')}, ensure_ascii=False))
`
  const p = Bun.spawnSync(['podman','run','-i','--rm','--pull=never','--network=none','-e','PYTHONDONTWRITEBYTECODE=1','-v',`${wt}/corpus:/corpus:ro`,'-v',`${sol}:/sol:ro`,'-v',`${wt}/replications/n4:/n4lib:ro`,'-w','/tmp',image,'python3','-'],{stdin:Buffer.from(script),stdout:'pipe',stderr:'pipe'})
  if (p.exitCode) { console.log(nom,'ERREUR',p.stderr.toString().slice(-600)); continue }
  const d = JSON.parse(p.stdout.toString())
  console.log(nom, a.file.split('/').pop(), d.totalCases, 'cas', d.divergences, 'écarts', d.divergences ? JSON.stringify(d.samples[0]) : '')
}
