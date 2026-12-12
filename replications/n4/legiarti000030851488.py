"""Référence de l'article R412-38 (LEGIARTI000030851488), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section6/article_r412-38.catala_fr"


def ref(i):
    manquement_feu = bool(
        i["traversée_réglée_par_feux_piétons"] and not i["piéton_engagé_au_vert"]
    )
    manquement_agent = bool(
        i["traversée_réglée_par_agent"] and not i["piéton_engagé_au_signal_agent"]
    )
    return {
        "manquement_feu_piéton": manquement_feu,
        "manquement_signal_agent": manquement_agent,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
