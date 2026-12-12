"""Référence de l'article R412-43-2 (LEGIARTI000039276191), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section6-bis/article_r412-43-2.catala_fr"


def ref(i):
    infraction = bool(
        i["edp_pousse_ou_tracte_charge_ou_véhicule"]
        or i["edp_se_fait_remorquer_par_véhicule"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
