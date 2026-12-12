"""Référence de l'article R412-10 (LEGIARTI000006842127), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-10.catala_fr"


def ref(i):
    infraction = bool(i["changement_de_direction"] and i["avertissement_non_donné"])
    limitee = bool(infraction and i["suspension_limitée_hors_activité_professionnelle"])
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": limitee,
        "réduction_de_points": 3 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
