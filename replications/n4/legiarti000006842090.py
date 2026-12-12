"""Référence de l'article R411-28 (LEGIARTI000006842090), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre1/section4/article_r411-28.catala_fr"


def ref(i):
    agent_present = bool(i["agent_regle_circulation_present"])
    return {
        "indication_agent_prevaut": agent_present,
        "contravention_4e_classe": bool(
            agent_present and i["indication_agent_non_respectee"]
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
