"""Référence de l'article R412-6-2 (LEGIARTI000025111520), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-6-2.catala_fr"


def ref(i):
    infraction = bool(
        i["appareil_écran_en_fonctionnement_dans_champ_vision"]
        and not i["appareil_aide_conduite_ou_navigation"]
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 5 if infraction else None,
        "réduction_de_points": 3 if infraction else None,
        # Confiscation de plein droit à toute condamnation : lue comme liée à l'infraction.
        "confiscation_de_plein_droit": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
