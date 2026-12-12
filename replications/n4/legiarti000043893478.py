"""Référence de l'article R312-5 (LEGIARTI000043893478), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section1/article_r312-5.catala_fr"


def ref(i):
    charge_essieu = i['charge_essieu']
    ensemble = i['ensemble_articulé_ou_train_double']
    plus_de_40t = i['circulant_plus_de_40t']
    derogation = i['dérogation_arrêté_travaux_publics']
    tranches = i['tranches_0_3_entamées']
    depassement_5 = i['dépassement_charge_plus_5_pourcent']

    limite = Fraction(12) if (ensemble and plus_de_40t) else Fraction(13)
    # Lecture retenue : une dérogation d'arrêté écarte la limite de cet article.
    infraction = (not derogation) and charge_essieu > limite
    return {
        'infraction_essieu': infraction,
        'amendes_quatrième_classe': tranches if infraction else 0,
        'immobilisation_possible': infraction and depassement_5,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
