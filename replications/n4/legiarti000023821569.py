"""Référence de l'article R318-1 (LEGIARTI000023821569), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre8/article_r318-1.catala_fr"


def ref(i):
    # R. 318-1 : émissions incommodantes ou dangereuses.
    infraction = i["appreciation_emission_incommodante"] or i["arrete_non_respecte"]
    return {
        "infraction_emission": infraction,
        "immobilisation_possible": infraction and i["appreciation_immobilisation_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
