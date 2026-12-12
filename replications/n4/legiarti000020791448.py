"""Référence de l'article R433-14 (LEGIARTI000020791448), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre3/section4/article_r433-14.catala_fr"


def ref(i):
    if i["ptr_tonnes"] < 0:
        return None
    contravention = bool(
        i["conducteur"]
        and i["bois_ronds"]
        and i["ptr_tonnes"] > 44
        and not i["equipement_ou_documents_bord"]
    )
    return {"contravention_quatrieme_classe": contravention}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
