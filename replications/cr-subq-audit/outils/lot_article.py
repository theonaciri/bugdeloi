# Un article : compilation, différentiel groupé, mutations, puis cas d'essai proposés. Écrit un JSON sur stdout.
import sys, json, os, contextlib, importlib.util, subprocess, collections, shutil
art = json.loads(sys.argv[1]); W = '/tmp/w_' + art['cle']; os.makedirs(W, exist_ok=True)
out = {'article': art['num'], 'fichier': art['file']}
def charger(nom, chemin):
    src = open(chemin, encoding='utf-8').read().replace('/tmp/', W + '/'); m = type(sys)(nom); m.__file__ = chemin
    sys.modules[nom] = m; exec(compile(src, chemin, 'exec'), m.__dict__); return m
def lisible(m):
    # Le nom de la définition, puis le passage changé : une règle longue n'est jamais coupée avant la mutation.
    avant, apres = m[2].strip(), m[3].strip()
    if len(apres) <= 260: return apres
    i = next((k for k, (x, y) in enumerate(zip(avant, apres)) if x != y), 0)
    return f"{apres[:70]} … {apres[max(70, i - 80):i + 110]} …"
def clerk(src, sous):
    # Même dossier d'un mutant à l'autre : la bibliothèque standard n'est compilée qu'une fois.
    d = f'{W}/{sous}'; os.makedirs(d, exist_ok=True)
    open(f'{d}/clerk.toml', 'w').close(); open(f'{d}/' + os.path.basename(art['file']), 'w').write(src)
    e = dict(os.environ); e.pop('CLERK_BUILD_DIR', None)
    return subprocess.run(['clerk', 'test', '.'], cwd=d, capture_output=True, text=True, env=e)
with contextlib.redirect_stdout(sys.stderr):
    src = open('/corpus/' + art['file'], encoding='utf-8').read()
    r = clerk(src, 'tests'); out['tests'] = r.returncode == 0
    if r.returncode: out['erreur'] = (r.stdout + r.stderr)[-1500:]
    c = charger('commun', '/n4lib/commun.py')
    if out['tests']:
        g = {}; exec(compile(art['harnais'].replace('/tmp/work', W + '/work'), 'h', 'exec'), g)
        s = importlib.util.spec_from_file_location('ref', '/sol/' + art['ref']); ref = importlib.util.module_from_spec(s); s.loader.exec_module(ref); f = getattr(ref, art['cle'])
        entrees, sorties, evaluer = c.evaluateur(g['mod'], g['rt'], src); gen = c.Generateur(src, 20261212); groupes = {}; n = 0
        for _ in range(300000):
            if n >= 10000: break
            x = {k: gen.valeur(k, t) for k, t in entrees}; a = f(dict(x))
            if a is None: continue
            a = {k: c.normaliser(t, a[k]) for k, t in sorties}
            try: o = evaluer(x)
            except g['rt'].AssertionFailed: continue
            except g['rt'].CatalaError as e: o = {k: type(e).__name__ for k, _ in sorties}
            n += 1; d = tuple(k for k in a if a[k] != o[k])
            if d:
                q = groupes.setdefault(' + '.join(d), {'cas': 0}); q['cas'] += 1
                # exemple le plus simple : le moins d'entrées vraies ou renseignées
                poids = sum(1 for v in x.values() if v not in (False, None))
                if q['cas'] == 1 or poids < q['_p']: q.update(_p=poids, entrees={k: str(v) for k, v in x.items()}, reference={k: str(a[k]) for k in d}, catala={k: str(o[k]) for k in d})
        for q in groupes.values(): q.pop('_p')
        out['differentiel'] = {'cas': n, 'ecarts': sum(q['cas'] for q in groupes.values()), 'groupes': groupes}
        ms = c.mutants(art['file'])
        def survivants(base, liste): return [m for m in liste if clerk(base.replace(m[2], m[3], 1), 'm').returncode == 0]
        sv = survivants(src, ms); out['mutations'] = {'total': len(ms), 'detectees': len(ms) - len(sv), 'survivantes': [f'{m[1]} : {lisible(m)}' for m in sv]}
        if sv:
            # Paires de cas qui ne diffèrent que d'une entrée, où la référence et le code concordent ; gardées si elles servent.
            e, so, cas = c.temoins(g['mod'], g['rt'], f, art['file'], maximum=40); garde = []; reste = sv
            for k in range(0, len(cas), 2):
                if not reste: break
                bloc = c.bloc_de_test(src, e, so, cas[k:k+2], art['ref'])
                if not bloc: continue
                r2 = survivants(src + bloc, reste)
                if len(r2) < len(reste): garde += cas[k:k+2]; reste = r2
            out['cas_proposes'] = {'nombre': len(garde), 'survivantes_apres': [m[1] + ' : ' + lisible(m) for m in reste], 'bloc': c.bloc_de_test(src, e, so, garde, art['ref']) if garde else ''}
print(json.dumps(out, ensure_ascii=False))
