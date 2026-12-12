"""Référence de l'article R350-3 (LEGIARTI000035418493), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre5/article_r350-3.catala_fr"


def ref(i):
    annees = i["annees_depuis_demarche"]
    if annees < 0:
        return None
    conservation = annees < 5
    return {
        "conservation_obligatoire": conservation,
        "contravention_quatrieme_classe": bool(conservation and not i["presentation_certificat_possible"]),
        "destruction_obligatoire": not conservation,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
