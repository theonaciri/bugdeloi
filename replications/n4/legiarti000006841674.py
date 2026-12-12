"""Référence de l'article R315-3 (LEGIARTI000006841674), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre5/article_r315-3.catala_fr"


def ref(i):
    # R. 315-3 : deux dispositifs de freinage efficaces pour tout cycle.
    n = i["freins_efficaces_présents"]
    if n < 0:
        return None
    infraction = i["cycle"] and n < 2
    return {
        "infraction_freinage_cycle": infraction,
        "contravention_première_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
