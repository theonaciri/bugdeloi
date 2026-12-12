"""Référence de l'article R323-19 (LEGIARTI000021864959), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre3/section2/article_r323-19.catala_fr"


def ref(i):
    infraction = i["controle_non_conforme"] or i["conclusions_non_tirees"]
    return {"infraction_quatrieme_classe": bool(infraction)}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
