"""Référence de l'article R411-23 (LEGIARTI000006842085), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section3/article_r411-23.catala_fr"


def ref(i):
    articule = i["autobus_articule"]
    hors_zone = i["hors_zone_utilisation"]
    autorise = bool(i["autorisation_prefectorale"] and i["prescriptions_respectees"])
    admise = bool(not articule or not hors_zone or (i["vehicule_vide"] and autorise))
    infraction = bool(
        articule
        and hors_zone
        and (i["transporte_passagers"] or not autorise)
    )
    return {
        "circulation_hors_zone_admise": admise,
        "contravention_4e_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
