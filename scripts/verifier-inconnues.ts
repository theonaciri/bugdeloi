import { chmod, copyFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { runInSandbox } from '../packages/runner/src/index.ts'
import { buildPythonHarness } from './lib/catala-python.ts'

// Les essais compilés construisent eux-mêmes les entrées, y compris les structures imbriquées.
const sonde = String.raw`
import re, typing, unicodedata
def normal(s):
    return ''.join(c for c in unicodedata.normalize('NFD',s.lower()) if c.isalnum())
def incertain(s):
    return any(x in normal(s) for x in ('donneemanquante','donneesmanquantes','aqualifier','inconnu','indetermine'))
def abstention(v):
    return any(x in normal(str(v)) for x in ('donneemanquante','donneesmanquantes','aqualifier'))
def domaine(t):
    option = typing.get_origin(t) is rt.Option
    if option: t=typing.get_args(t)[0]
    if t is rt.Bool and option:
        return [rt.Option(rt.Bool(b)) for b in (True,False)], [rt.Option(None)]
    if not hasattr(t,'Code'): return [],[]
    # Refus intégral des énumérations mixtes.
    bloc=re.search(r"^déclaration énumération "+re.escape(t.name)+r"\s*:\s*\n((?:[ \t]+.*\n)+)",raw,re.M)
    if not bloc or 'contenu' in bloc[1] or bloc[1].count('--')!=len(t.Code): return [],[]
    connus, inconnus=[],[rt.Option(None)] if option else []
    for c in t.Code:
        v=t(c,rt.Unit())
        (inconnus if incertain(c.name) else connus).append(rt.Option(v) if option else v)
    return connus,inconnus

fonctions=[f for f in vars(mod).values() if inspect.isfunction(f) and f.__module__==mod.__name__]
def entree(f):
    return next(iter(inspect.signature(f).parameters.values())).annotation
tests=set(re.findall(r"#\[test\]\s+déclaration champ d'application\s+([^\s:]+)",raw))
scopes=set(re.findall(r"^déclaration champ d'application\s+([^\s:]+)",raw,re.M))-tests
captures=[]
def espion(f):
    def appel(x):
        captures.append((f,x))
        return f(x)
    return appel
for f in fonctions:
    if getattr(inspect.signature(f).return_annotation,'name',None) in scopes:
        setattr(mod,f.__name__,espion(f))
for f in fonctions:
    if getattr(inspect.signature(f).return_annotation,'name',None) in tests:
        f(entree(f)())
if not captures: raise RuntimeError("aucun appel capturé dans les essais")
vus=set()
relire=set()
rejets=essais=0
for f,x in captures:
    for champ,t in typing.get_type_hints(type(x)).items():
        connus,inconnus=domaine(t)
        if not connus or not inconnus: continue
        def calcul(v):
            global rejets,essais
            y=type(x)(**{k:v if k==champ else getattr(x,k) for k in x.fields})
            essais+=1
            try: return y,f(y)
            except rt.AssertionFailed:
                rejets+=1
                return y,None
        valides=[r for _,r in map(calcul,connus) if r is not None]
        if not valides: continue
        # Un état de synthèse peut être certain quand la valeur qu'il accompagne ne l'est pas : s'abstenir est alors juste.
        partiel=any(len({getattr(a,k).to_json() for a in valides})>1 for k in valides[0].fields)
        for v in inconnus:
            y,r=calcul(v)
            if r is None: continue
            for k,nom in r.fields.items():
                actuel=getattr(r,k).to_json()
                valeurs=[getattr(a,k).to_json() for a in valides]
                if not abstention(actuel) or incertain(str(valeurs[0])) or valeurs[0] in ('null','"Absent"'): continue
                if any(a!=valeurs[0] for a in valeurs): continue
                if actuel==valeurs[0]: continue
                situation={k.removesuffix('_in'):v for k,v in json.loads(y.to_json()).items()}
                ligne=json.dumps([x.fields[champ].removesuffix('_in'),nom,json.loads(actuel),json.loads(valeurs[0]),situation],ensure_ascii=False)
                if partiel:
                    relire.add(ligne)
                    continue
                if ligne not in vus: print(ligne)
                vus.add(ligne)
print(len(captures),"situations,",essais,"exécutions,",rejets,"rejets,",len(relire),"à relire,",len(vus),"alertes")
`

export async function verifier(fichier: string) {
  const dir = await mkdtemp(join(tmpdir(), 'inconnues-'))
  try {
    await chmod(dir, 0o711)
    await copyFile(fichier, join(dir, 'source.catala_fr'))
    await mkdir(join(dir, 'interfaces'))
    await copyFile(
      'corpus/interfaces/prologue_france.catala_fr',
      join(dir, 'interfaces/prologue_france.catala_fr'),
    )
    const raw = await Bun.file(fichier).text()
    const module = /^> Module ([A-Za-z][A-Za-z0-9_]*)\s*$/m.exec(raw)?.[1]
    const programme = buildPythonHarness('source.catala_fr', module ?? 'Article', !!module, '/work') + sonde
    const r = await runInSandbox({
      workdir: dir,
      command: ['python3', '-c', programme],
      timeoutMs: 60000,
      memoryMb: 1024,
      cpus: 1,
      network: false,
    })
    if (r.exitCode !== 0 || r.timedOut) throw Error(r.stderr || 'Exécution interrompue')
    return r.stdout
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
if (import.meta.main) {
  if (!Bun.argv[2]) throw Error('Usage : bun scripts/verifier-inconnues.ts <fichiers…>')
  console.log('Entrée, sortie, valeur observée, valeur commune, situation')
  for (const fichier of Bun.argv.slice(2)) {
    console.log(fichier)
    try {
      console.log(await verifier(fichier))
    } catch (e) {
      console.error(String(e))
      process.exitCode = 1
    }
  }
}
