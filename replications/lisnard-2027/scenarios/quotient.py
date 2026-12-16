#!/usr/bin/env python3
"""Isole le plafonnement du quotient familial avec le noyau IR du corpus existant."""
import argparse
from decimal import Decimal
from fractions import Fraction
from hashlib import sha256
import json
import os
from pathlib import Path
import subprocess

from replay import arrondi, CATALA_VERSION

HERE = Path(__file__).resolve().parent
CORPUS = HERE.parents[2] / 'corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'
PIN = '78c74e3e13630cd2f31332474055fe8af813f0eaf76b00cab15bd05c289495fe'
MODEL = HERE / 'quotient.catala_fr'
RESULTS = HERE / 'quotient.json'
TRANCHES = ((11600, 0), (29579, 11), (84577, 30), (181917, 41), (None, 45))
PROFILS = (
    ('couple-sans-enfant', 120_000, 0),
    ('couple-un-enfant', 60_000, 1),
    ('couple-deux-enfants', 60_000, 2),
    ('couple-deux-enfants-120k', 120_000, 2),
    ('couple-trois-enfants', 120_000, 3),
    ('couple-quatre-enfants', 220_000, 4),
)


def cotisation(revenu, parts):
    tranche_basse = 0
    quot = Fraction(revenu) / parts
    total = Fraction(0)
    for plafond, taux in TRANCHES:
        largeur = max(0, (quot if plafond is None else min(plafond, quot)) - tranche_basse)
        total += largeur * Fraction(taux, 100)
        if plafond is None or plafond >= quot:
            break
        tranche_basse = plafond
    return total * parts


def calcule(catala, revenu, enfants):
    entrees = {'revenu_imposable_euros': revenu, 'nombre_enfants': enfants}
    cmd = [catala, 'interpret', '--no-stdlib', '--whole-program', '--color=never', '-I',
           str(CORPUS.parent), '-F', 'json', '-s', 'QuotientCouple', '--input', json.dumps(entrees), str(MODEL)]
    raw = json.loads(subprocess.check_output(cmd, text=True, timeout=20))
    observe = {k: int(Decimal(v) * 100) for k, v in raw.items()}
    parts_enfants = Fraction(min(enfants, 2), 2) + max(0, enfants - 2)
    sans_plafond = cotisation(revenu, 2 + parts_enfants)
    avec_plafond = max(sans_plafond, cotisation(revenu, 2) - 1807 * 2 * parts_enfants)
    reference, proposition = arrondi(avec_plafond * 100), arrondi(sans_plafond * 100)
    attendu = {'reference': reference, 'proposition': proposition, 'ecart': reference - proposition}
    if observe != attendu:
        raise ValueError(f'Divergence pour {entrees}: {observe} ≠ {attendu}')
    return {'inputs': entrees, 'reference': reference / 100,
            'proposal': proposition / 100, 'difference': (reference - proposition) / 100}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--catala', default=os.environ.get('CATALA_BIN', 'catala'))
    parser.add_argument('--write', action='store_true')
    args = parser.parse_args()
    if subprocess.check_output([args.catala, '--version'], text=True).strip() != CATALA_VERSION:
        raise SystemExit(f'Le rejeu exige Catala {CATALA_VERSION}.')
    if sha256(CORPUS.read_bytes()).hexdigest() != PIN:
        raise SystemExit('Noyau IR différent : revoir le millésime et les résultats avant régénération.')
    cases = []
    for identifiant, revenu, n in PROFILS:
        enfants = f'{n} enfant' + ('s' if n > 1 else '')
        amount = f'{revenu:,}'.replace(',', '\u202f')
        cases.append({'id': identifiant, 'label': f'{enfants} · {amount} €',
                      'description': 'Couple imposé en commun, revenu net imposable annuel. Enfants à charge exclusive.',
                      **calcule(args.catala, revenu, n)})
    controles = {(max(0, int((2 + Fraction(min(n, 2), 2) + max(n - 2, 0)) * seuil) + d), n)
                 for n in range(5) for seuil in (11600, 29579, 84577, 181917) for d in (-1, 0, 1)}
    for revenu, n in sorted(controles):
        calcule(args.catala, revenu, n)
    doc = {
        'id': 'quotient-familial', 'title': 'Déplafonnement du quotient familial',
        'description': 'Effet du seul plafond ordinaire sur l’impôt brut. Le calcul importe directement le noyau IR 2026 de BugDeLoi.',
        'unit': 'EUR', 'period': 'year',
        'series': [{'id': 'reference', 'label': 'Impôt brut avec plafond'},
                   {'id': 'proposal', 'label': 'Impôt brut sans plafond'},
                   {'id': 'difference', 'label': 'Écart de cotisation brute'}],
        'cases': cases,
        'sources': [
            {'label': 'Nouvelle Énergie · axe 2, politique familiale',
             'url': 'https://www.unenouvelleenergie.fr/notre-programme/reussir-une-nouvelle-ambition-francaise/'},
            {'label': 'Légifrance · CGI art. 197, I.2',
             'url': 'https://www.legifrance.gouv.fr/codes/article_lc/LEGIARTI000053542636'},
            {'label': 'GitHub · noyau IR du corpus épinglé',
             'url': 'https://github.com/theonaciri/bugdeloi/blob/0c9777015f43e3c827d44e98747852ba3687190f/corpus/cgi/livre1/partie1/titre1/chapitre1/section5/noyau_ir.catala_fr'}
        ],
        'limitations': [
            'Couples imposés en commun en métropole, sans demi-part spéciale et avec enfants à charge exclusive.',
            'Le reste du droit 2026 est inchangé. Ni décote, crédits, réductions ni mise en recouvrement ne sont recomposés.',
            'L’écart porte sur la cotisation brute uniquement. Le programme ne décrit pas de texte de transition.'
        ],
        'provenance': {'compiler': f'Catala {CATALA_VERSION}', 'corpusSha256': PIN,
                       'modelSha256': sha256(MODEL.read_bytes()).hexdigest(),
                       'controlCases': len(controles)}
    }
    if args.write:
        RESULTS.write_text(json.dumps(doc, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    elif json.loads(RESULTS.read_text(encoding='utf-8')) != doc:
        raise SystemExit('quotient.json est différent du rejeu.')
    print(f'Quotient familial : {len(cases)} profils et {len(controles)} cas aux seuils concordent avec le calcul indépendant.')


if __name__ == '__main__':
    main()
