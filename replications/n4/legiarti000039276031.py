"""Référence de l'article R321-4-2 (LEGIARTI000039276031), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre1/section1/article_r321-4-2.catala_fr"


def ref(i):
    # R. 321-4-2 : EDPM dépassant la vitesse maximale par construction.
    infraction = i["circulation_voie_publique"] and i["edpm_vitesse_superieure_limite"]
    return {
        "infraction_edpm_vitesse": infraction,
        "mesure_possible": infraction and i["appreciation_mesure_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
