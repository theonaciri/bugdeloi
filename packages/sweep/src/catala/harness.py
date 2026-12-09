"""Recherche de CONFLIT, de VIDE et de falaises locales dans les traductions Catala du corpus.

Exécuté dans la sandbox Catala épinglée (réseau coupé, dossier de travail en lecture seule).
Usage : python3 harness.py <corpus> <échantillons> <graine> <fichier relatif>...

Pour chaque fichier : compilation Python par clerk, puis appels de chaque champ d'application
hors `#[test]` avec des entrées générées depuis les types de l'interface et des valeurs tirées du
code (seuils ± 1, dates ± 1 jour). Avant chaque appel, les assertions qui ne lisent que des
entrées sont évaluées : une entrée qui en viole une est écartée, même si le calcul aurait levé
une erreur avant d'atteindre l'assertion. Après chaque appel réussi, une entrée argent tirée au
sort est augmentée de 1 € : toute sortie argent qui varie alors de plus de 1 € est relevée
(falaise locale). Chaque résultat est une ligne `@@FZ <json>` sur stdout.
"""
import ast
import contextlib
import datetime
import glob
import io
import json
import os
import random
import re
import shutil
import subprocess
import sys
import typing
import unicodedata

RUNTIME = '/opt/opam/4.14.2/lib/catala/runtime/python/src/catala'
sys.path.insert(0, RUNTIME)
import catala_runtime as rt  # noqa: E402

CORPUS = sys.argv[1]
SAMPLES = int(sys.argv[2])
SEED = sys.argv[3]
FILES = sys.argv[4:]
BUILD_ROOT = '/build'
OUT = sys.stdout

DATE_RE = re.compile(r'\|(\d{4})-(\d{2})-(\d{2})\|')
MONEY_RE = re.compile(r'(?<![\w.,])(\d[\d ]*(?:,\d+)?)\s?€')
DEC_RE = re.compile(r'(?<![\w|])(\d+,\d+)(?![\w€%])')
PCT_RE = re.compile(r'(\d+(?:,\d+)?)\s?%')
INT_RE = re.compile(r'(?<![\w.,|-])(\d+)(?![\w.,€%|-])')
DUR_RE = re.compile(r'(\d+)\s+(an|mois)\b')
START_RE = re.compile(r'assertion\s+date_d_application\s*>=\s*\|(\d{4})-(\d{2})-(\d{2})\|')
END_RE = re.compile(r'assertion\s+date_d_application\s*<\s*\|(\d{4})-(\d{2})-(\d{2})\|')
ENUM_DECL_RE = re.compile(r"déclaration énumération\s+([^\s:]+)\s*:\s*\n((?:\s*--[^\n]*\n?)+)")
CASE_RE = re.compile(r"--\s*([^\s:]+)(?:\s+contenu\s+([^\n#]+))?")
TEST_SCOPE_RE = re.compile(r"#\[test\]\s*\n\s*déclaration champ d'application\s+([^\s:]+)")
SCOPE_RE = re.compile(r"déclaration champ d'application\s+([^\s:]+)")
# Pas de la sonde de falaise : 1 € en centimes (AGENTS.md §4.4, FALAISE).
CLIFF_STEP = 100
RUNTIME_ERRORS = (rt.Conflict, rt.NoValue, rt.DivisionByZero, rt.ListEmpty, rt.DateError,
                  rt.NotSameLength, rt.UncomparableValues, rt.Impossible)


def emit(record):
    OUT.write('@@FZ ' + json.dumps(record, ensure_ascii=False, sort_keys=True) + '\n')
    OUT.flush()


def code_blocks(src):
    return '\n'.join(re.findall(r'```catala(?:-metadata)?\n(.*?)```', src, re.S))


def norm(name):
    return ''.join(c for c in unicodedata.normalize('NFD', name) if unicodedata.category(c) != 'Mn')


class Pools:
    """Valeurs remarquables lues dans le code : seuils, taux, dates et durées, avec leurs voisins."""

    def __init__(self, code):
        self.dates = set()
        for y, m, d in DATE_RE.findall(code):
            try:
                base = datetime.date(int(y), int(m), int(d))
            except ValueError:
                continue
            for k in (-1, 0, 1):
                self.dates.add(base + datetime.timedelta(days=k))
        s = START_RE.search(code)
        e = END_RE.search(code)
        self.start = datetime.date(*map(int, s.groups())) if s else datetime.date(1990, 1, 1)
        self.end = datetime.date(*map(int, e.groups())) if e else datetime.date(2035, 12, 31)
        self.dates = {d for d in self.dates if d.year >= 1900}
        self.money = {0}
        for m in MONEY_RE.findall(code):
            c = round(float(m.replace(' ', '').replace(',', '.')) * 100)
            self.money |= {c - 100, c - 1, c, c + 1, c + 100}
        self.decs = {0.0, 0.5, 1.0}
        for m in DEC_RE.findall(code) + PCT_RE.findall(code):
            v = float(m.replace(',', '.'))
            self.decs |= {v, v / 100}
        self.ints = {0, 1, 2}
        for m in INT_RE.findall(code):
            v = int(m)
            if v < 100000:
                self.ints |= {v - 1, v, v + 1}
        # Contrat du corpus (corpus/CATALA.md, Durées) : une durée d'entrée se fournit en mois ou en années.
        self.durs = set()
        for n, u in DUR_RE.findall(code):
            for k in (int(n) - 1, int(n), int(n) + 1):
                if k >= 0:
                    self.durs.add((k, u))


class Gen:
    def __init__(self, mod, src, pools, rng):
        self.mod = mod
        self.p = pools
        self.r = rng
        self.enum_payload = {}
        for name, body in ENUM_DECL_RE.findall(code_blocks(src)):
            self.enum_payload[norm(name)] = {norm(c): (t.strip() if t else None) for c, t in CASE_RE.findall(body)}

    def date(self, field=''):
        r = self.r.random()
        if 'date_d_application' in field:
            if self.p.dates and r < 0.4:
                cands = sorted(d for d in self.p.dates if self.p.start <= d < self.p.end)
                if cands:
                    return self.r.choice(cands)
            span = (min(self.p.end, datetime.date(2035, 12, 31)) - self.p.start).days
            return self.p.start + datetime.timedelta(days=self.r.randint(0, max(span - 1, 0)))
        if self.p.dates and r < 0.5:
            return self.r.choice(sorted(self.p.dates))
        base = self.r.choice(sorted(self.p.dates)) if self.p.dates and r < 0.75 else self.p.start
        return base + datetime.timedelta(days=self.r.randint(-800, 800))

    def value(self, tp, field='', depth=0):
        origin = typing.get_origin(tp) or tp
        args = typing.get_args(tp)
        r = self.r
        if origin is rt.Bool:
            return rt.Bool(r.random() < 0.5)
        if origin is rt.Integer:
            return rt.Integer(max(0, r.choice(sorted(self.p.ints))) if r.random() < 0.6 else r.randint(0, 200))
        if origin is rt.Money:
            return rt.Money(max(0, r.choice(sorted(self.p.money))) if r.random() < 0.6 else r.randint(0, 10_000_000))
        if origin is rt.Decimal:
            v = r.choice(sorted(self.p.decs)) if r.random() < 0.6 else r.random() * r.choice([1, 10, 1000])
            return rt.Decimal(round(v, 4)) if v >= 0 else rt.Decimal(0)
        if origin is rt.Date:
            d = self.date(field)
            return rt.Date((d.year, d.month, d.day))
        if origin is rt.Duration:
            if self.p.durs and r.random() < 0.6:
                n, u = r.choice(sorted(self.p.durs))
            else:
                n, u = r.randint(0, 40), r.choice(['an', 'mois'])
            return rt.Duration((n, 0, 0) if u == 'an' else (0, n, 0))
        if origin is rt.Option:
            return rt.Option(None) if r.random() < 0.3 else rt.Option(self.value(args[0], field, depth + 1))
        if origin is rt.Array:
            n = r.choice([0, 1, 1, 2, 2, 3, 4]) if depth < 2 else 0
            return rt.Array([self.value(args[0], field, depth + 1) for _ in range(n)])
        if origin is rt.Unit:
            return rt.Unit()
        if isinstance(origin, type) and issubclass(origin, rt.CatalaEnum):
            code = r.choice(list(origin.Code))
            payload_t = self.enum_payload.get(norm(origin.name), {}).get(norm(code.label))
            return origin(code, self.payload(payload_t, depth))
        if isinstance(origin, type) and issubclass(origin, rt.CatalaStruct):
            hints = typing.get_type_hints(origin, vars(self.mod))
            return origin(**{f: self.value(hints[f], f, depth + 1) for f in origin.fields})
        raise TypeError(f'type non géré : {tp!r}')

    def payload(self, catala_t, depth):
        if not catala_t:
            return rt.Unit()
        t = catala_t.strip()
        simple = {'booléen': rt.Bool, 'entier': rt.Integer, 'argent': rt.Money, 'décimal': rt.Decimal,
                  'date': rt.Date, 'durée': rt.Duration}
        if t in simple:
            return self.value(simple[t], '', depth + 1)
        if t.startswith('optionnel de '):
            inner = t[len('optionnel de '):]
            return rt.Option(None) if self.r.random() < 0.3 else rt.Option(self.payload(inner, depth + 1))
        if t.startswith('liste de '):
            inner = t[len('liste de '):]
            return rt.Array([self.payload(inner, depth + 1) for _ in range(self.r.choice([0, 1, 2]))])
        for obj in vars(self.mod).values():
            if isinstance(obj, type) and getattr(obj, 'name', None) and norm(obj.name) == norm(t):
                return self.value(obj, '', depth + 1)
        raise TypeError(f'charge utile non gérée : {t}')


def to_jsonable(v):
    if isinstance(v, rt.Value):
        try:
            return json.loads(v.to_json())
        except Exception:
            return str(v)
    return str(v)


def build(rel, idx):
    work = f'{BUILD_ROOT}/w{idx}'
    shutil.rmtree(work, ignore_errors=True)
    os.makedirs(work)
    raw = open(f'{CORPUS}/{rel}', encoding='utf-8').read()
    m = re.search(r'^>\s*Module\s+([A-Za-z0-9_]+)', '\n'.join(raw.split('\n')[:8]), re.M)
    modname = m.group(1) if m else f'Fz{idx}'
    content = raw if m else f'> Module {modname}\n\n' + raw
    open(f'{work}/{modname}.catala_fr', 'w', encoding='utf-8').write(content)
    modules = [modname]
    for dep in re.findall(r'>\s*Usage de\s+([A-Za-z0-9_]+)', raw):
        for f in sorted(glob.glob(f'{CORPUS}/**/*.catala_fr', recursive=True)):
            if re.search(rf'^>\s*Module\s+{dep}\b', open(f, encoding='utf-8').read(400), re.M):
                shutil.copy(f, f'{work}/{dep}.catala_fr')
                modules.insert(0, dep)
                break
    open(f'{work}/clerk.toml', 'w').write(
        '[project]\ninclude_dirs = ["."]\n\n[[target]]\nname = "fz"\nmodules = '
        + json.dumps(modules) + '\nbackends = ["python"]\n')
    env = dict(os.environ, CLERK_BUILD_DIR=f'{work}/_build', CLERK_TARGET_DIR=f'{work}/_targets')
    r = subprocess.run(['clerk', 'build', 'fz'], cwd=work, env=env, capture_output=True, text=True, timeout=300)
    if r.returncode != 0:
        raise RuntimeError('build: ' + (r.stdout + r.stderr)[-600:])
    bdir = f'{work}/_build'
    for p in glob.glob(bdir + '/libcatala/python/*.py'):
        shutil.copy(p, bdir + '/python/')
    open(bdir + '/python/__init__.py', 'w').close()
    sys.path.insert(0, bdir)
    for k in [k for k in sys.modules if k == 'python' or k.startswith('python.')]:
        del sys.modules[k]
    mod = __import__(f'python.{modname}', fromlist=['*'])
    sys.path.remove(bdir)
    return raw, mod, 0 if m else 2


def snake(name):
    s = norm(name)
    s = re.sub(r'([a-z0-9])([A-Z])', r'\1_\2', s)
    s = re.sub(r'([A-Z]+)([A-Z][a-z])', r'\1_\2', s)
    return s.lower()


def is_assertion(stmt):
    return (isinstance(stmt, ast.If) and not stmt.orelse and stmt.body
            and isinstance(stmt.body[-1], ast.Raise)
            and isinstance(stmt.body[-1].exc, ast.Call)
            and getattr(stmt.body[-1].exc.func, 'id', None) == 'AssertionFailed')


def input_guard(mod, fname):
    """Fonction qui évalue, avant tout calcul, les assertions du champ qui ne lisent que ses entrées.

    Le code Python généré lit les entrées en tête (`x = <param>.x_in`) et vérifie les assertions
    à la fin. On recopie ces lectures et les seules assertions dont les noms libres sont des
    entrées ou des globaux du module. Renvoie (garde ou None, assertions retenues, assertions
    écartées parce qu'elles lisent une variable calculée).
    """
    tree = ast.parse(open(mod.__file__, encoding='utf-8').read())
    fdef = next((n for n in tree.body if isinstance(n, ast.FunctionDef) and n.name == fname), None)
    if fdef is None or not fdef.args.args:
        return None, 0, 0
    param = fdef.args.args[0].arg
    reads, inputs = [], set()
    for stmt in fdef.body:
        if (isinstance(stmt, ast.Assign) and len(stmt.targets) == 1 and isinstance(stmt.targets[0], ast.Name)
                and isinstance(stmt.value, ast.Attribute) and isinstance(stmt.value.value, ast.Name)
                and stmt.value.value.id == param):
            reads.append(stmt)
            inputs.add(stmt.targets[0].id)
    kept, skipped = [], 0
    for stmt in fdef.body:
        if not is_assertion(stmt):
            continue
        names = {n.id for n in ast.walk(stmt.test) if isinstance(n, ast.Name)}
        if all(n in inputs or n in vars(mod) for n in names):
            kept.append(ast.If(test=stmt.test, body=[stmt.body[-1]], orelse=[]))
        else:
            skipped += 1
    if not kept:
        return None, 0, skipped
    guard = ast.FunctionDef(name='__garde', args=fdef.args, body=reads + kept + [ast.Return(value=None)],
                            decorator_list=[], returns=None, type_params=[])
    module = ast.fix_missing_locations(ast.Module(body=[guard], type_ignores=[]))
    namespace = dict(vars(mod))
    exec(compile(module, mod.__file__, 'exec'), namespace)
    return namespace['__garde'], len(kept), skipped


def money_of(v):
    """Centimes d'une valeur argent, ou d'une valeur optionnelle présente ; sinon None."""
    if isinstance(v, rt.Money):
        return int(v)
    if isinstance(v, rt.Option) and isinstance(getattr(v, 'value', None), rt.Money):
        return int(v.value)
    return None


def money_outputs(res):
    out = {}
    for f in getattr(type(res), 'fields', None) or []:
        c = money_of(getattr(res, f, None))
        if c is not None:
            out[f] = c
    return out


def probe_cliff(fn, guard, in_cls, args, field, res, cliffs, stats):
    """Sonde de falaise locale : recalcule avec `field` augmenté de 1 €, puis de 2 €. Une sortie argent
    est relevée quand la variation du premier euro et celle du second diffèrent de plus de 1 € : c'est
    un saut, pas une pente (une formule proportionnelle donne deux variations égales). Une erreur Catala
    ou une assertion violée à la sonde est ignorée : l'entrée n'a pas de sortie comparable, et le tirage
    principal rencontre ces erreurs de toute façon. Toute autre exception est comptée dans
    `sonde_echecs` : la sonde n'a pas observé ce qu'elle devait, et le champ n'est pas couvert."""
    base = money_of(args[field])
    wrap = isinstance(args[field], rt.Option)
    outs = []
    for step in (CLIFF_STEP, 2 * CLIFF_STEP):
        args2 = dict(args)
        moved = rt.Money(base + step)
        args2[field] = rt.Option(moved) if wrap else moved
        value2 = in_cls(**args2)
        try:
            if guard is not None:
                guard(value2)
            outs.append(money_outputs(fn(value2)))
        except (rt.AssertionFailed, *RUNTIME_ERRORS):
            return
        except Exception as e:  # erreur du harnais ou du runtime : la sonde n'a rien observé
            stats['sonde_echecs'] = stats.get('sonde_echecs', 0) + 1
            stats.setdefault('sonde_exemple', repr(e)[:300])
            return
    before = money_outputs(res)
    after, after2 = outs
    for out in sorted(before.keys() & after.keys() & after2.keys()):
        jump = (after[out] - before[out]) - (after2[out] - after[out])
        if abs(jump) <= CLIFF_STEP:
            continue
        key = (field, out)
        cur = cliffs.get(key)
        if cur is None:
            cur = cliffs[key] = {'input_field': field, 'output_field': out, 'count': 0, 'delta': 0}
        cur['count'] += 1
        if abs(jump) > abs(cur['delta']):
            cur.update({'delta': jump, 'input_before': base, 'output_before': before[out],
                        'output_after': after[out], 'output_after2': after2[out],
                        'input': {k: to_jsonable(v) for k, v in args.items()}})


def run_file(rel, idx):
    raw, mod, shift = build(rel, idx)
    code = code_blocks(raw)
    tests = set(TEST_SCOPE_RE.findall(raw))
    scopes = [s for s in SCOPE_RE.findall(code) if s not in tests]
    if not scopes:
        emit({'file': rel, 'status': 'aucun_champ'})
    pools = Pools(code)
    funcs = {n: f for n, f in vars(mod).items()
             if callable(f) and getattr(f, '__module__', '') == mod.__name__ and not isinstance(f, type)}
    for scope in scopes:
        rng = random.Random(f'{SEED}:{rel}:{scope}')
        # Générateur distinct pour la sonde : les tirages de Gen restent ceux de la version 1.0.0.
        probe_rng = random.Random(f'{SEED}:sonde:{rel}:{scope}')
        gen = Gen(mod, raw, pools, rng)
        fname = snake(scope)
        if fname not in funcs:
            alt = [n for n in funcs if n.replace('_', '') == fname.replace('_', '')]
            fname = alt[0] if alt else None
        if fname is None:
            emit({'file': rel, 'scope': scope, 'status': 'scope_introuvable'})
            continue
        fn = funcs[fname]
        hints_fn = typing.get_type_hints(fn, vars(mod))
        in_cls = hints_fn[next(iter(hints_fn))]
        hints = typing.get_type_hints(in_cls, vars(mod))
        guard, guarded, unguarded = input_guard(mod, fname)
        stats = {'appels': 0, 'sans_erreur': 0, 'ecartees_garde': 0, 'ecartees_assertion': 0, 'autres': 0,
                 'assertions_sur_entrees': guarded, 'assertions_sur_calculs': unguarded}
        found = {}
        cliffs = {}
        # Entrées argent, et entrées `optionnel de argent` (sondées seulement quand elles sont présentes).
        money_fields = [f for f in in_cls.fields
                        if (typing.get_origin(hints[f]) or hints[f]) is rt.Money
                        or (typing.get_origin(hints[f]) is rt.Option and typing.get_args(hints[f])[:1] == (rt.Money,))]
        for _ in range(SAMPLES):
            try:
                args = {f: gen.value(hints[f], f) for f in in_cls.fields}
            except TypeError as e:
                stats['generation'] = str(e)
                break
            value = in_cls(**args)
            with contextlib.redirect_stdout(io.StringIO()):
                if guard is not None:
                    try:
                        guard(value)
                    except rt.AssertionFailed:
                        stats['ecartees_garde'] += 1
                        continue
                stats['appels'] += 1
                try:
                    res = fn(value)
                    stats['sans_erreur'] += 1
                    present = [f for f in money_fields if money_of(args[f]) is not None]
                    if present:
                        probe_cliff(fn, guard, in_cls, args, probe_rng.choice(present), res, cliffs, stats)
                except rt.AssertionFailed:
                    stats['ecartees_assertion'] += 1
                except RUNTIME_ERRORS as e:
                    kind = type(e).__name__
                    positions = [{'line': p.start_line - shift, 'column': p.start_column,
                                  'end_line': p.end_line - shift, 'end_column': p.end_column}
                                 for p in e.source_positions]
                    key = (kind, json.dumps(positions))
                    if key not in found:
                        found[key] = {'kind': kind, 'positions': positions, 'count': 0,
                                      'input': {k: to_jsonable(v) for k, v in args.items()}}
                    found[key]['count'] += 1
                except Exception as e:  # erreur du harnais ou du runtime, hors erreurs Catala
                    stats['autres'] += 1
                    stats.setdefault('autre_exemple', repr(e)[:300])
        emit({'file': rel, 'scope': scope, 'status': 'ok', 'stats': stats,
              'errors': sorted(found.values(), key=lambda x: (x['kind'], json.dumps(x['positions']))),
              'cliffs': sorted(cliffs.values(), key=lambda x: (x['input_field'], x['output_field']))})
    shutil.rmtree(f'{BUILD_ROOT}/w{idx}', ignore_errors=True)
    # Marqueur de fin : sans lui, le parcours du fichier est incomplet et n'est pas mis en cache.
    emit({'file': rel, 'status': 'fin'})


def main():
    for i, rel in enumerate(FILES):
        try:
            run_file(rel, i)
        except Exception as e:
            emit({'file': rel, 'status': 'echec', 'error': repr(e)[:800]})


main()
