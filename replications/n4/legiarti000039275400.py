"""Référence de l'article R315-7 (LEGIARTI000039275400), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre5/article_r315-7.catala_fr"


def ref(i):
    # R. 315-7 : dispositif de freinage efficace des engins de déplacement personnel motorisés.
    infraction = i["edpm"] and not i["dispositif_freinage_efficace"]
    return {
        "infraction_frein_edpm": infraction,
        "contravention_première_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
