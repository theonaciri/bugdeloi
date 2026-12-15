"""Différentiel et mutants génériques pour les dossiers N4.

Chaque article n'écrit que sa fonction de référence `ref(i) -> dict`, rédigée depuis le texte et
l'interface seuls. Valeurs : bool, int, Fraction/float (décimal), euros (argent), datetime.date,
None (optionnel absent), list (liste). Une clé de sortie manquante est une erreur ; `ref` rend None
quand l’entrée est hors du domaine de la référence. Seul un rejet des deux côtés l’écarte du différentiel.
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
    total = bornes = ecarts = invalides = ecarts_domaine = 0
    exemples = []
    distincts = set()
    essais = 0
    while total < cas and essais < cas * 30:
        essais += 1
        x = {n: gen.valeur(n, t) for n, t in entrees}
        attendu = ref(dict(x))
        if attendu is not None:
            attendu = {n: normaliser(t, attendu[n]) for n, t in sorties}
        refuse_catala = False
        try:
            obtenu = evaluer(x)
        except rt.AssertionFailed:
            refuse_catala = True
            obtenu = None
        except rt.CatalaError as e:
            obtenu = {'erreur': type(e).__name__}
        if attendu is None and refuse_catala:
            invalides += 1
            continue
        conflit_domaine = (attendu is None) != refuse_catala
        total += 1
        bornes += gen.aux_bornes(entrees, x)
        distincts.add(repr(x))
        if conflit_domaine or obtenu != attendu:
            ecarts += 1
            ecarts_domaine += int(conflit_domaine)
            if len(exemples) < 3:
                exemples.append({
                    'entrees': {k: str(v) for k, v in x.items()},
                    'reference': 'hors domaine' if attendu is None else {k: str(v) for k, v in attendu.items()},
                    'catala': 'assertion échouée' if refuse_catala else {k: str(v) for k, v in obtenu.items()},
                })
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
                f'exclues par les deux évaluateurs, {ecarts_domaine} écarts de domaine. '
                f'Référence Python rédigée depuis le texte et l’interface.',
    }


def compilables(trouves):
    """Garde, pour chaque modification, la première écriture que le compilateur accepte."""
    travail = [f for f in glob.glob('/tmp/work/*.catala_fr') if 'prologue' not in f]
    if not travail:
        raise RuntimeError('Aucun fichier dans /tmp/work : les mutants ne peuvent pas être compilés.')
    fichier = travail[0]
    contenu = open(fichier, encoding='utf-8').read()
    commande = ['clerk', 'typecheck', '--color=never', os.path.basename(fichier)]
    gardes = []
    try:
        for description, *ecritures in trouves:
            for ancien, nouveau in ecritures:
                open(fichier, 'w', encoding='utf-8').write(contenu.replace(ancien, nouveau, 1))
                if subprocess.run(commande, cwd='/tmp/work', capture_output=True).returncode == 0:
                    gardes.append((description, ancien, nouveau))
                    break
    finally:
        open(fichier, 'w', encoding='utf-8').write(contenu)
    return gardes


# Ce qui borne l'opérande d'un « et » ou d'un « ou » au même niveau de parenthèses. Les comparaisons et
# « non » lient plus fort que ces connecteurs : ils restent dans l'opérande.
JETON = re.compile(
    r'[()\[\]{}]|;|:|--|\bégal à\b|\b(?:et|ou|si|alors|sinon|assertion|condition|conséquence|contenu|'
    r'définition|règle|exception|étiquette|dans|avec|que)\b')


def sans_commentaires(bloc):
    """Remplace chaque commentaire par des espaces, sans déplacer le reste."""
    return re.sub(r'#[^\n]*', lambda m: ' ' * len(m.group(0)), bloc)


def operandes(code, debut, fin):
    """Bornes des deux opérandes du connecteur `code[debut:fin]`, même s'ils courent sur plusieurs lignes."""
    gauche, profondeur = 0, 0
    for j in reversed(list(JETON.finditer(code, 0, debut))):
        t = j.group(0)
        if t in ')]}':
            profondeur += 1
        elif profondeur == 0:
            gauche = j.end()
            break
        elif t in '([{':
            profondeur -= 1
    droite, profondeur = len(code), 0
    for j in JETON.finditer(code, fin):
        t = j.group(0)
        if t in '([{':
            profondeur += 1
        elif profondeur == 0 and t != 'que':  # « tel que » ouvre la suite d'un opérande droit
            droite = j.start()
            break
        elif t in ')]}':
            profondeur -= 1
    g = debut - len(code[gauche:debut].lstrip())
    d = fin + len(code[fin:droite].rstrip())
    return (g, d) if code[g:debut].strip() and code[fin:d].strip() else None


def encadrer(bloc, debut, fin, remplacement):
    """Change un connecteur et met ses deux opérandes entre parenthèses : (anciennes lignes, nouvelles)."""
    bornes = operandes(sans_commentaires(bloc), debut, fin)
    if bornes is None:
        return None
    g, d = bornes
    haut = bloc.rfind('\n', 0, g) + 1
    bas = bloc.find('\n', d)
    bas = len(bloc) if bas < 0 else bas
    return bloc[haut:bas], (bloc[haut:g] + '(' + bloc[g:debut] + remplacement + bloc[fin:d] + ')' + bloc[d:bas])


def candidats(src):
    """Une modification par candidat : sa description, puis ses écritures possibles (anciennes lignes, nouvelles)."""
    lignes = []
    for bloc in blocs(src):
        dans_declaration = False
        position = 0
        for ligne in bloc.split('\n'):
            s = ligne.strip()
            if s.startswith('déclaration '):
                dans_declaration = True
            elif s.startswith('champ d\'application '):
                dans_declaration = False
            if not dans_declaration and s and not s.startswith(('#', 'assertion date_d_application', 'champ d')):
                lignes.append((bloc, position, ligne))
            position += len(ligne) + 1
    connecteurs = [(r'(?<= )et(?= )', 'ou'), (r'(?<= )ou(?= )', 'et')]
    echanges = [
        (r'>=', '>'), (r'<=', '<'), (r'(?<![<>=-])>(?![=.])(?= )', '>='), (r'(?<![<>=])<(?![=-])(?= )', '<='),
        *connecteurs, (r'\bvrai\b', 'faux'), (r'\bfaux\b', 'vrai'), (r'\bnon (?=[\w(])', ''),
    ]
    trouves = []
    for bloc, position, ligne in lignes:
        if src.count(ligne) != 1:
            continue
        code = ligne.split('#')[0]
        for motif, remplacement in echanges:
            for m in re.finditer(motif, code):
                ecritures = [(ligne, ligne[:m.start()] + remplacement + ligne[m.end():])]
                if (motif, remplacement) in connecteurs:
                    # Catala refuse « et » et « ou » mêlés sans parenthèses : seconde écriture, encadrée.
                    encadre = encadrer(bloc, position + m.start(), position + m.end(), remplacement)
                    if encadre and src.count(encadre[0]) == 1:
                        ecritures.append(encadre)
                trouves.append((f'{m.group(0).strip()} → {remplacement or "(retiré)"}', *ecritures))
        for m in re.finditer(r'(?<![\w,.|-])(\d[\d ]*\d|\d)(?![\w-]|,\d)', code):
            if re.match(r'\s*\.', code[m.end():]) or '|' in code[max(0, m.start() - 9):m.start()]:
                continue
            n = int(m.group(1).replace(' ', ''))
            trouves.append((f'{n} → {n + 1}', (ligne, ligne[:m.start()] + str(n + 1) + ligne[m.end():])))
    return trouves


def mutants(rel, maximum=MAX_MUTANTS):
    """Une modification par mutant, que le compilateur accepte."""
    trouves = compilables(candidats(regles(source(rel))))
    if len(trouves) > maximum:
        pas = len(trouves) / maximum
        trouves = [trouves[int(k * pas)] for k in range(maximum)]
    return [(f'm{k}', d, a, b) for k, (d, a, b) in enumerate(trouves, 1)]


# --- Tests témoins -------------------------------------------------------------------------------

def litteral(typ, v):
    if typ.startswith('optionnel de '):
        if v is None:
            return 'Absent'
        contenu = litteral(typ[13:], v)
        return None if contenu is None else 'Présent contenu ' + contenu
    if typ.startswith('liste de '):
        elements = [litteral(typ[9:], x) for x in v]
        return None if None in elements else '[' + '; '.join(elements) + ']'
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



def cas_rendable(entrees, sorties, x, y):
    """Littéraux réellement disponibles à l'émission du test, pas seulement évaluables en Python."""
    ins = {n: litteral(t, x[n]) for n, t in entrees}
    if None in ins.values():
        return None
    outs = {n: v for n, t in sorties if (v := litteral(t, y[n])) is not None}
    return (ins, outs) if outs else None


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

    couverts, choisis = set(), {}

    def prendre(x, y):
        choisis.setdefault(repr(x), (x, y))

    bases = []
    for _ in range(4000):
        x = {n: gen.valeur(n, t) for n, t in entrees}
        y = juste(x)
        if y is not None and (rendu := cas_rendable(entrees, sorties, x, y)) is not None:
            bases.append((x, y, rendu[1]))
    for x, y, assertions in bases[:800]:
        for n, t in entrees:
            z = dict(x)
            z[n] = (not x[n]) if t == 'booléen' else gen.valeur(n, t)
            if z[n] == x[n]:
                continue
            w = juste(z)
            if w is None or w == y or (rendu := cas_rendable(entrees, sorties, z, w)) is None:
                continue
            # Une différence que le test ne peut pas écrire ou affirmer ne couvre aucune règle.
            nouvelles = {(n, sortie) for sortie in assertions.keys() & rendu[1].keys()
                         if assertions[sortie] != rendu[1][sortie]} - couverts
            # Les deux côtés du contraste doivent tenir ensemble dans le budget.
            places = len({repr(x), repr(z)} - choisis.keys())
            if nouvelles and len(choisis) + places <= maximum:
                couverts.update(nouvelles)
                prendre(x, y)
                prendre(z, w)
    vus = set()
    for x, y, assertions in bases:
        cle = tuple(assertions.items())
        if cle not in vus and len(choisis) < maximum:
            vus.add(cle)
            prendre(x, y)
    return entrees, sorties, list(choisis.values())


def bloc_de_test(src, entrees, sorties, cas, fichier_ref):
    scope, _, _ = interface(src)
    lignes, noms = [], []
    for k, (x, y) in enumerate(cas, 1):
        rendu = cas_rendable(entrees, sorties, x, y)
        if rendu is None:
            continue
        ins, outs = rendu
        noms.append(f'  t{k} champ d\'application {scope}')
        lignes.extend(f'  définition t{k}.{n} égal à {v}' for n, v in ins.items())
        for n, t in sorties:
            if n not in outs:
                continue
            if t == 'booléen':
                lignes.append(f'  assertion {"" if y[n] else "non "}t{k}.{n}')
            else:
                lignes.append(f'  assertion t{k}.{n} = {outs[n]}')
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
