"""Référence de l'article R412-46 (LEGIARTI000006842169), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section7/article_r412-46.catala_fr"


def ref(i):
    infraction = bool(
        i["animaux_entrave_circulation_publique"]
        or not i["appréciation_croisement_dépassement_satisfaisants"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 2 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
