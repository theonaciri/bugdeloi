"""Référence de l'article R412-27 (LEGIARTI000006842148), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section4/article_r412-27.catala_fr"


def ref(i):
    infraction = bool(
        i["obstacle_chaussée_place_ou_carrefour"]
        and not i["dispositions_différentes_autorité_police"]
        and not i["contourné_par_la_droite"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
