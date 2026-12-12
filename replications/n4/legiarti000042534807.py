"""Référence de l'article R313-32-1 (LEGIARTI000042534807), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-32-1.catala_fr"


def ref(i):
    # Signalisation des angles morts : véhicules de plus de 3,5 t, sauf agricoles, forestiers, engins de service
    # hivernal et véhicules d'intervention des autoroutes.
    obligation = (
        i["poids_total_autorisé_t"] > Fraction("3.5")
        and not bool(i["agricole_ou_forestier"])
        and not bool(i["engin_hivernal_ou_intervention_autoroute"])
    )
    infraction = obligation and not bool(i["signalisation_angles_morts_présente"])
    return {
        "obligation_angles_morts": obligation,
        "infraction_angles_morts": infraction,
        "contravention_quatrième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
