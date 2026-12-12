"""Référence de l'article R211-6 (LEGIARTI000025842922), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre1/chapitre1/section2/article_r211-6.catala_fr"


def ref(i):
    """R211-6 : leçons de conduite sur autoroute non conformes à l'arrêté conjoint."""
    return {
        "contravention_2e_classe": bool(i["enseigne_conduite"] and i["contrevient_arrete_conjoint"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
