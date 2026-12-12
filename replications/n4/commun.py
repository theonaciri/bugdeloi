"""Différentiel et mutants génériques pour les dossiers N4.

Chaque article n'écrit que sa fonction de référence `ref(i) -> dict`, rédigée depuis le texte et
l'interface seuls. Valeurs : bool, int, Fraction/float (décimal), euros (argent), datetime.date,
None (optionnel absent), list (liste). Une clé de sortie manquante est une erreur ; `ref` rend None
quand l'entrée n'est pas réaliste.
"""
import datetime
import glob
import inspect
import os
import random
import re
import subprocess
from fractions import Fraction

CAS = 10_000
MAX_MUTANTS = 24


def source(rel):
    return open('/corpus/' + rel, encoding='utf-8').read()


def regles(src):
    """Partie règle du fichier : tout ce qui précède le premier scope de test."""
    i = src.find('#[test]')
    return src if i < 0 else src[:i]


def blocs(src):
    return re.findall(r'```catala\n(.*?)```', src, re.S)


def interface(src):
    for bloc in blocs(src):
        m = re.search(r"déclaration champ d'application (\S+?)\s*:\n((?:[ \t]+.*\n?|\s*\n)+)", bloc)
        if not m:
            continue
        entrees, sorties = [], []
        for ligne in m.group(2).split('\n'):
            d = re.match(r'\s*(entrée|résultat|sortie)\s+(\S+)\s+(?:contenu\s+(.+?)|condition)\s*(?:#.*)?$', ligne)
            if d:
                (entrees if d.group(1) == 'entrée' else sorties).append((d.group(2), (d.group(3) or 'booléen').strip()))
        return m.group(1), entrees, sorties
    raise ValueError('interface introuvable')


def seuils(src):
    code = '\n'.join(blocs(regles(src)))
    code = re.sub(r'#.*', '', code)
    dates = {datetime.date(int(a), int(b), int(c)) for a, b, c in re.findall(r'\|(\d{4})-(\d\d)-(\d\d)\|', code)}
    sans_dates = re.sub(r'\|[\d-]+\|', ' ', code)
    nombres = set()
    for m in re.finditer(r'(?<![\w,.])(\d[\d ]*(?:,\d+)?)(?![\w])', sans_dates):
        brut = m.group(1).replace(' ', '')
        nombres.add(Fraction(brut.replace(',', '.')))
    euros = set()
    for m in re.finditer(r'(\d[\d ]*)(?:,\d+)?\s*€', code):
        euros.add(int(m.group(1).replace(' ', '')))
    debut = re.search(r'date_d_application\s*>=\s*\|(\d{4})-(\d\d)-(\d\d)\|', code)
    debut = datetime.date(*map(int, debut.groups())) if debut else datetime.date(2026, 1, 1)
    return sorted(nombres), sorted(dates), sorted(euros), debut


class Generateur:
    def __init__(self, src, graine):
        self.nombres, self.dates, self.euros, self.debut = seuils(src)
        self.alea = random.Random(graine)
        jour = datetime.timedelta(days=1)
        fin = max([self.debut, datetime.date(2026, 12, 31)])
        self.fin = fin + datetime.timedelta(days=800)
        self.bornes_dates = sorted(
            {d + k * jour for d in [*self.dates, self.debut] for k in (-1, 0, 1)}
            | {self.debut + datetime.timedelta(days=n) for n in (7, 30, 45, 90, 180, 365, 730)}
        )
        entiers = {int(n) + k for n in self.nombres if n < 10**7 for k in (-1, 0, 1)}
        self.entiers = sorted({x for x in entiers if x >= 0} | {0, 1, 2})
        decimaux = {n + k for n in self.nombres for k in (-1, Fraction(-1, 100), 0, Fraction(1, 100), 1)}
        self.decimaux = sorted({x for x in decimaux if x >= 0} | {Fraction(0), Fraction(1)})
        montants = {Fraction(e) + k for e in [*self.euros, *[int(n) for n in self.nombres if n >= 10]] for k in (-1, 0, 1)}
        self.montants = sorted({x for x in montants if x >= 0} | {Fraction(0), Fraction(100)})

    def valeur(self, nom, typ):
        a = self.alea
        if typ.startswith('optionnel de '):
            return None if a.random() < 0.2 else self.valeur(nom, typ[len('optionnel de '):])
        if typ.startswith('liste de '):
            return [self.valeur(nom, typ[len('liste de '):]) for _ in range(a.randrange(0, 4))]
        if typ == 'booléen':
            return a.random() < 0.5
        if typ == 'entier':
            return a.choice(self.entiers) if a.random() < 0.8 else a.randrange(0, 500)
        if typ == 'décimal':
            return a.choice(self.decimaux) if a.random() < 0.8 else Fraction(a.randrange(0, 50000), 100)
        if typ == 'argent':
            return a.choice(self.montants) if a.random() < 0.8 else Fraction(a.randrange(0, 2_000_000), 100)
        if typ == 'date':
            if nom == 'date_d_application':
                choix = [d for d in self.bornes_dates if d >= self.debut] + [self.debut]
            else:
                choix = self.bornes_dates
            if a.random() < 0.7:
                return a.choice(choix)
            bas = self.debut if nom == 'date_d_application' else self.debut - datetime.timedelta(days=800)
            return bas + datetime.timedelta(days=a.randrange(0, max(1, (self.fin - bas).days)))
        raise ValueError('type non géré : ' + typ)

    def aux_bornes(self, entrees, x):
        for nom, typ in entrees:
            v = x[nom]
            base = typ.replace('optionnel de ', '')
            if v is None:
                continue
            if base == 'date' and v in self.bornes_dates:
                return True
            if base == 'entier' and v in self.entiers:
                return True
            if base == 'décimal' and v in self.decimaux:
                return True
            if base == 'argent' and v in self.montants:
                return True
        return False


def vers_catala(rt, typ, v):
    if typ.startswith('optionnel de '):
        return rt.Option(None if v is None else vers_catala(rt, typ[13:], v))
    if typ.startswith('liste de '):
        return rt.Array(vers_catala(rt, typ[9:], x) for x in v)
    if typ == 'booléen':
        return rt.Bool(v)
    if typ == 'entier':
        return rt.Integer(v)
    if typ == 'décimal':
        return rt.Decimal(Fraction(v))
    if typ == 'argent':
        return rt.Money(int(Fraction(v) * 100))
    if typ == 'date':
        return rt.Date((v.year, v.month, v.day))
    raise ValueError(typ)


def de_catala(typ, v):
    if typ.startswith('optionnel de '):
        return None if v.value is None else de_catala(typ[13:], v.value)
    if typ.startswith('liste de '):
        return [de_catala(typ[9:], x) for x in v]
    if typ == 'booléen':
        return bool(v)
    if typ == 'entier':
        return int(v)
    if typ == 'décimal':
        return Fraction(v.numerator, v.denominator)
    if typ == 'argent':
        return Fraction(int(v), 100)
    if typ == 'date':
        return v.value if not hasattr(v.value, 'year') else datetime.date(int(v.value.year), int(v.value.month), int(v.value.day))
    raise ValueError(typ)


def normaliser(typ, v):
    if v is None:
        return None
    if typ.startswith('optionnel de '):
        return normaliser(typ[13:], v)
    if typ.startswith('liste de '):
        return [normaliser(typ[9:], x) for x in v]
    if typ == 'booléen':
        return bool(v)
    if typ == 'entier':
        return int(v)
    if typ in ('décimal', 'argent'):
        return Fraction(str(v)) if isinstance(v, float) else Fraction(v)
    return v


def fonction(mod):
    for nom, f in inspect.getmembers(mod, inspect.isfunction):
        if f.__module__ == mod.__name__ and not nom.startswith(('test_', '_')):
            params = list(inspect.signature(f).parameters.values())
            if len(params) == 1:
                return f, getattr(mod, str(params[0].annotation).split('.')[-1].strip("'>"))
    raise ValueError('champ d’application introuvable dans le module')


def evaluateur(mod, rt, src):
    _, entrees, sorties = interface(src)
    f, classe = fonction(mod)
    champs = {etiquette.removesuffix('_in'): py for py, etiquette in classe.fields.items()}

    def evaluer(x):
        args = {champs[n]: vers_catala(rt, t, x[n]) for n, t in entrees}
        out = f(classe(**args))
        noms = {etiquette: py for py, etiquette in type(out).fields.items()}
        return {n: de_catala(t, getattr(out, noms[n])) for n, t in sorties}

    return entrees, sorties, evaluer


def differentiel(mod, rt, ref, rel, graine=20261212, cas=CAS):
    src = source(rel)
    entrees, sorties, evaluer = evaluateur(mod, rt, src)
    gen = Generateur(src, graine)
    total = bornes = ecarts = invalides = 0
    exemples = []
    distincts = set()
    essais = 0
    while total < cas and essais < cas * 30:
        essais += 1
        x = {n: gen.valeur(n, t) for n, t in entrees}
        attendu = ref(dict(x))
        if attendu is None:
            invalides += 1
            continue
        attendu = {n: normaliser(t, attendu[n]) for n, t in sorties}
        try:
            obtenu = evaluer(x)
        except rt.AssertionFailed:
            invalides += 1
            continue
        except rt.CatalaError as e:
            obtenu = {'erreur': type(e).__name__}
        total += 1
        bornes += gen.aux_bornes(entrees, x)
        distincts.add(repr(x))
        if obtenu != attendu:
            ecarts += 1
            if len(exemples) < 3:
                exemples.append({'entrees': {k: str(v) for k, v in x.items()},
                                 'reference': {k: str(v) for k, v in attendu.items()},
                                 'catala': {k: str(v) for k, v in obtenu.items() if attendu.get(k) != v}})
    descriptions = [f'Début de version {gen.debut} ± 1 jour']
    descriptions += [f'{e} € ± 1 €' for e in gen.euros]
    autres = [str(float(n)) if n.denominator != 1 else str(int(n)) for n in gen.nombres]
    if autres:
        descriptions.append('Constantes du code ± 1 : ' + ' ; '.join(autres))
    if gen.dates:
        descriptions.append('Dates du code ± 1 jour : ' + ' ; '.join(map(str, gen.dates)))
    return {
        'totalCases': total, 'thresholdCasesIncluded': bornes, 'thresholdsTested': descriptions,
        'divergences': ecarts, 'unexplainedDivergences': ecarts, 'samples': exemples, 'seed': graine,
        'note': f'Un compte, pas une probabilité. {len(distincts)} entrées distinctes, {invalides} entrées '
                f'hors contraintes écartées. Référence Python rédigée depuis le texte et l’interface.',
    }


def compilables(trouves):
    """Écarte les modifications que le compilateur refuse (un « et » changé en « ou » sans parenthèses)."""
    travail = [f for f in glob.glob('/tmp/work/*.catala_fr') if 'prologue' not in f]
    if not travail:
        raise RuntimeError('compilables : aucun fichier de travail dans /tmp/work ; le filtre de compilation est obligatoire')
    fichier = travail[0]
    contenu = open(fichier, encoding='utf-8').read()
    gardes = []
    for m in trouves:
        open(fichier, 'w', encoding='utf-8').write(contenu.replace(m[1], m[2], 1))
        commande = ['clerk', 'typecheck', '--color=never', os.path.basename(fichier)]
        if subprocess.run(commande, cwd='/tmp/work', capture_output=True).returncode == 0:
            gardes.append(m)
    open(fichier, 'w', encoding='utf-8').write(contenu)
    return gardes


def _operande_gauche(code, fin):
    """Début de l'opérande qui se termine juste avant `fin` (atome ou groupe parenthésé)."""
    i = fin - 1
    while i >= 0 and code[i] == ' ':
        i -= 1
    if i < 0:
        return None
    if code[i] in ')]':
        ouvrant, fermant = ('(', ')') if code[i] == ')' else ('[', ']')
        profondeur = 0
        while i >= 0:
            if code[i] == fermant:
                profondeur += 1
            elif code[i] == ouvrant:
                profondeur -= 1
                if profondeur == 0:
                    return i
            i -= 1
        return None
    while i >= 0 and (code[i].isalnum() or code[i] in "_àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ.'"):
        i -= 1
    return i + 1


def _operande_droite(code, debut):
    """Fin de l'opérande qui commence juste après `debut` (atome ou groupe parenthésé)."""
    i = debut
    while i < len(code) and code[i] == ' ':
        i += 1
    if i >= len(code):
        return None
    if code[i] in '([':
        ouvrant, fermant = (code[i], ')' if code[i] == '(' else ']')
        profondeur = 0
        while i < len(code):
            if code[i] == ouvrant:
                profondeur += 1
            elif code[i] == fermant:
                profondeur -= 1
                if profondeur == 0:
                    return i + 1
            i += 1
        return None
    while i < len(code) and (code[i].isalnum() or code[i] in "_àâäéèêëîïôöùûüçÀÂÄÉÈÊËÎÏÔÖÙÛÜÇ.'"):
        i += 1
    return i


def mutants(rel, maximum=MAX_MUTANTS):
    """Une modification par mutant, appliquée à une ligne entière de règle."""
    src = regles(source(rel))
    lignes = []
    for bloc in blocs(src):
        dans_declaration = False
        for ligne in bloc.split('\n'):
            s = ligne.strip()
            if s.startswith('déclaration '):
                dans_declaration = True
            elif s.startswith('champ d\'application '):
                dans_declaration = False
            if not dans_declaration and s and not s.startswith(('#', 'assertion date_d_application', 'champ d')):
                lignes.append(ligne)
    echanges = [
        (r'>=', '>'), (r'<=', '<'), (r'(?<![<>=-])>(?![=.])(?= )', '>='), (r'(?<![<>=])<(?![=-])(?= )', '<='),
        (r'(?<= )et(?= )', 'ou'), (r'(?<= )ou(?= )', 'et'), (r'\bvrai\b', 'faux'), (r'\bfaux\b', 'vrai'),
        (r'\bnon (?=[\w(])', ''),
    ]
    trouves = []
    for ligne in lignes:
        if src.count(ligne) != 1:
            continue
        code = ligne.split('#')[0]
        for motif, remplacement in echanges:
            for m in re.finditer(motif, code):
                neuf = ligne[:m.start()] + remplacement + ligne[m.end():]
                if motif in (r'(?<= )et(?= )', r'(?<= )ou(?= )'):
                    # Catala refuse de mélanger « et » et « ou » sans parenthèses : encadre les
                    # deux opérandes immédiats du connecteur muté plutôt que de perdre le mutant.
                    g = _operande_gauche(ligne, m.start())
                    d = _operande_droite(ligne, m.end())
                    if g is None or d is None:
                        continue
                    neuf = (ligne[:g] + '(' + ligne[g:m.start()] + remplacement
                            + ligne[m.end():d] + ')' + ligne[d:])
                trouves.append((f'{m.group(0).strip()} → {remplacement or "(retiré)"}', ligne, neuf))
        for m in re.finditer(r'(?<![\w,.|-])(\d[\d ]*\d|\d)(?![\w-]|,\d)', code):
            if re.match(r'\s*\.', code[m.end():]) or '|' in code[max(0, m.start() - 9):m.start()]:
                continue
            n = int(m.group(1).replace(' ', ''))
            neuf = ligne[:m.start()] + str(n + 1) + ligne[m.end():]
            trouves.append((f'{n} → {n + 1}', ligne, neuf))
    trouves = compilables(trouves)
    if len(trouves) > maximum:
        pas = len(trouves) / maximum
        trouves = [trouves[int(k * pas)] for k in range(maximum)]
    return [(f'm{k}', d, a, b) for k, (d, a, b) in enumerate(trouves, 1)]


# --- Tests témoins -------------------------------------------------------------------------------

def litteral(typ, v):
    if typ.startswith('optionnel de '):
        return 'Absent' if v is None else 'Présent contenu ' + litteral(typ[13:], v)
    if typ.startswith('liste de '):
        return '[' + '; '.join(litteral(typ[9:], x) for x in v) + ']'
    if typ == 'booléen':
        return 'vrai' if v else 'faux'
    if typ == 'entier':
        return str(int(v))
    if typ == 'date':
        return f'|{v.isoformat()}|'
    q = Fraction(v)
    centiemes = q * 100
    if centiemes.denominator != 1:
        return None
    n = int(centiemes)
    texte = f'{"-" if n < 0 else ""}{abs(n) // 100},{abs(n) % 100:02d}'
    return texte + ' €' if typ == 'argent' else texte


def temoins(mod, rt, ref, rel, graine=7, maximum=60):
    """Cas qui fixent les règles : pour chaque entrée, deux cas qui ne diffèrent que d'elle et de sortie."""
    src = source(rel)
    entrees, sorties, evaluer = evaluateur(mod, rt, src)
    gen = Generateur(src, graine)

    def juste(x):
        attendu = ref(dict(x))
        if attendu is None:
            return None
        attendu = {n: normaliser(t, attendu[n]) for n, t in sorties}
        try:
            obtenu = evaluer(x)
        except rt.CatalaError:
            return None
        return attendu if obtenu == attendu else None

    couverts, choisis = {}, {}

    def prendre(x, y):
        choisis.setdefault(repr(x), (x, y))

    bases = []
    for _ in range(4000):
        x = {n: gen.valeur(n, t) for n, t in entrees}
        y = juste(x)
        if y is not None:
            bases.append((x, y))
    for x, y in bases[:800]:
        for n, t in entrees:
            z = dict(x)
            z[n] = (not x[n]) if t == 'booléen' else gen.valeur(n, t)
            if z[n] == x[n]:
                continue
            w = juste(z)
            if w is None or w == y:
                continue
            base = t.replace('optionnel de ', '')
            cles = [(n, str(x[n]) if base != 'booléen' else x[n], s) for s, _ in sorties if y[s] != w[s]]
            if any(couverts.get(c, 0) < 1 for c in cles) and len(choisis) < maximum:
                for c in cles:
                    couverts[c] = couverts.get(c, 0) + 1
                prendre(x, y)
                prendre(z, w)
    vus = set()
    for x, y in bases:
        cle = repr(y)
        if cle not in vus and len(choisis) < maximum + 10:
            vus.add(cle)
            prendre(x, y)
    return entrees, sorties, list(choisis.values())


def bloc_de_test(src, entrees, sorties, cas, fichier_ref):
    scope, _, _ = interface(src)
    lignes, noms = [], []
    for k, (x, y) in enumerate(cas, 1):
        defs = []
        for n, t in entrees:
            v = litteral(t, x[n])
            if v is None:
                break
            defs.append(f'  définition t{k}.{n} égal à {v}')
        else:
            attendus = []
            for n, t in sorties:
                v = litteral(t, y[n])
                if v is None:
                    continue
                if t == 'booléen':
                    attendus.append(f'  assertion {"" if y[n] else "non "}t{k}.{n}')
                else:
                    attendus.append(f'  assertion t{k}.{n} = {v}')
            if attendus:
                noms.append(f'  t{k} champ d\'application {scope}')
                lignes += defs + attendus
    if not noms:
        return ''
    # Conserver les témoins des lectures antérieures lors d'un second différentiel.
    base = 'TestTemoinsN4_' + scope
    nom = base
    index = 1
    while f"déclaration champ d'application {nom}:" in src:
        index += 1
        nom = f'{base}_{index}'
    return (
        '\n```catala\n#[test]\ndéclaration champ d\'application ' + nom + ':\n' + '\n'.join(noms)
        + '\n\nchamp d\'application ' + nom + ':\n'
        + f'  # Cas d\'essai synthétique : témoins de l\'implémentation indépendante {fichier_ref}.\n'
        + '\n'.join(lignes) + '\n```\n'
    )
