"""Référence de l'article R411-22 (LEGIARTI000006842084), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-22.catala_fr"


def ref(i):
    autobus = i["autobus_articule_plus_une_section"]
    infraction = bool(
        i["vehicule_circule"] and autobus and (not i["autorisation_prefectorale"] or not i["prescriptions_arrete_respectees"])
    )
    return {
        "autorisation_requise": bool(autobus),
        "contravention_4e_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
