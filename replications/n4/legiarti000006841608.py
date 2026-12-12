"""Référence de l'article R312-21 (LEGIARTI000006841608), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section3/article_r312-21.catala_fr"


def ref(i):
    depassement_arriere = i['dépassement_arrière']
    longueur = i['longueur_ensemble']
    train_routier = i['train_routier']
    articule = i['véhicule_articulé']
    arriere_20 = i['arrière_plus_de_20_pourcent']
    longueur_20 = i['longueur_plus_de_20_pourcent']

    arriere_excessif = depassement_arriere > Fraction(3)
    longueur_excessive = (train_routier and longueur > Fraction('20.35')) or (
        articule and longueur > Fraction('16.5'))
    infraction = arriere_excessif or longueur_excessive
    amende_5 = (arriere_excessif and arriere_20) or (longueur_excessive and longueur_20)
    return {
        'infraction': infraction,
        'amende_cinquième_classe': amende_5,
        'amende_quatrième_classe': infraction and not amende_5,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
