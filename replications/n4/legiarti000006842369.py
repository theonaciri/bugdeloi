"""Référence de l'article R434-4 (LEGIARTI000006842369), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre4/article_r434-4.catala_fr"


def ref(i):
    betes = i["nombre_betes_trait"]
    enfilade = i["nombre_enfilade"]
    if betes < 0 or enfilade < 0:
        return None
    manquant = bool((betes > 6 or enfilade > 5) and not i["aide_present"])
    return {"contravention_deuxieme_classe": manquant}


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
