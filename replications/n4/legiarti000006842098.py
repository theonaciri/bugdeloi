"""Référence de l'article R411-32 (LEGIARTI000006842098), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section5/article_r411-32.catala_fr"


def ref(i):
    infraction = bool(
        i["est_organisateur"] and i["contrevient_dispositions_courses"] and not i["defaut_autorisation_courses_moteur"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
