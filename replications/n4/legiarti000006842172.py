"""Référence de l'article R412-48 (LEGIARTI000006842172), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section7/article_r412-48.catala_fr"


def ref(i):
    infraction = bool(
        i["dès_chute_du_jour"]
        and i["hors_agglomération"]
        and not i["cavalier"]
        and not i["lanterne_allumée_visible_arrière"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
