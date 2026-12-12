"""Référence de l'article R412-43 (LEGIARTI000006842166), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section6/article_r412-43.catala_fr"


def ref(i):
    classe = 1 if (i["piéton"] and i["contrevient_section_piétons"]) else None
    return {"classe_de_contravention": classe}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
