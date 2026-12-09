export function buildPythonHarness(
  relPath: string,
  modName: string,
  hasDeclaredModule: boolean,
  sourceRoot = '/corpus',
  additionalModules: ReadonlyArray<{ path: string; name: string }> = [],
): string {
  const fileName = `${modName}.catala_fr`
  return `
import glob, inspect, json, os, shutil, subprocess, sys

os.makedirs('/tmp/work', exist_ok=True)
src = ${JSON.stringify(`${sourceRoot}/${relPath}`)}
raw = open(src, encoding='utf-8').read()
content = raw if ${hasDeclaredModule ? 'True' : 'False'} else '> Module ${modName}\\n\\n' + raw
open('/tmp/work/${fileName}', 'w', encoding='utf-8').write(content)

# Copie Prologue_france si utilisé par l'article
if 'Prologue_france' in raw:
    p_src = ${JSON.stringify(`${sourceRoot}/interfaces/prologue_france.catala_fr`)}
    if os.path.exists(p_src):
        shutil.copy(p_src, '/tmp/work/prologue_france.catala_fr')

modules = ['${modName}']
for path, name in ${JSON.stringify(additionalModules.map(({ path, name }) => [`${sourceRoot}/${path}`, name]))}:
    with open(path, encoding='utf-8') as source, open(f'/tmp/work/{name}.catala_fr', 'w', encoding='utf-8') as dest:
        dest.write(f'> Module {name}\\n\\n' + source.read())
    modules.append(name)
if 'Prologue_france' in raw and os.path.exists('/tmp/work/prologue_france.catala_fr'):
    modules.insert(0, 'Prologue_france')

toml = '[project]\\ninclude_dirs = ["."]\\n\\n[[target]]\\nname = "n4target"\\nmodules = ' + json.dumps(modules) + '\\nbackends = ["python"]\\n'
open('/tmp/work/clerk.toml', 'w', encoding='utf-8').write(toml)

r = subprocess.run(['clerk', 'build', 'n4target'], cwd='/tmp/work', capture_output=True, text=True)
if r.returncode != 0:
    sys.stderr.write(r.stdout + '\\n' + r.stderr + '\\n')
    sys.exit(r.returncode)

build = os.environ.get('CLERK_BUILD_DIR', '/tmp/work/_build')
for p in glob.glob(build + '/libcatala/python/*.py'):
    shutil.copy(p, build + '/python/')
open(build + '/python/__init__.py', 'w').close()
sys.path.insert(0, '/opt/opam/4.14.2/lib/catala/runtime/python/src/catala')
sys.path.insert(0, build)

import catala_runtime as rt
mod = __import__('python.${modName}', fromlist=['*'])
`
}
