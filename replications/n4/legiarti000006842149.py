"""Référence de l'article R412-28 (LEGIARTI000006842149), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section4/article_r412-28.catala_fr"


def ref(i):
    infraction = bool(i["circule_en_sens_interdit"])
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": bool(
            infraction and i["suspension_limitée_hors_activité_professionnelle"]
        ),
        "réduction_de_points": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
