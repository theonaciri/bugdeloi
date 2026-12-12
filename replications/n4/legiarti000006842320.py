"""Référence de l'article R421-8 (LEGIARTI000006842320), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre2/chapitre1/article_r421-8.catala_fr"


def ref(i):
    interdit = bool(i["essai_vehicule_autoroute"] or i["course_ou_competition_autoroute"])
    contravention = bool(i["conducteur"] and interdit)
    return {"contravention_deuxieme_classe": contravention}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
