"""Référence de l'article R325-33 (LEGIARTI000006841934), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre5/section3/sous-section1/article_r325-33.catala_fr"


def ref(i):
    if not i["notification_4_faite"]:
        return {"infraction_non_restitution": False}
    restitution_immediate = bool(i["certificat_restitué"] and i["appréciation_restitution_immédiate"])
    return {"infraction_non_restitution": bool(not restitution_immediate)}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
