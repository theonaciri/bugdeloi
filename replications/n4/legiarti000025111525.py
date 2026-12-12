"""Référence de l'article R412-22 (LEGIARTI000025111525), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section3/article_r412-22.catala_fr"


def ref(i):
    infraction = bool(
        i["ligne_bande_arrêt_urgence"]
        and i["franchissement_ou_chevauchement"]
        and not i["appréciation_nécessité_absolue"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "réduction_de_points": 1 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
