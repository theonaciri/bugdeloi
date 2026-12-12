"""Référence de l'article L313-1 (LEGIARTI000039679316), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre3/titre1/chapitre3/article_l313-1.catala_fr"


def ref(i):
    # Texte : véhicules de plus de 3,5 tonnes (seuil strict) doivent porter la signalisation des angles morts.
    poids = Fraction(i["poids_total_tonnes"])
    if poids < 0:
        return None
    obligation = bool(poids > Fraction(7, 2))
    return {
        "obligation_signalisation_angle_mort": obligation,
        "infraction_non_signalisation": bool(obligation and not i["signalisation_angle_mort_apposee"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
