"""Référence de l'article R312-22 (LEGIARTI000006841609), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre2/section3/article_r312-22.catala_fr"


def ref(i):
    # Avant : pas au-delà de l'aplomb avant (ou du tracteur). Arrière : ne traîne pas sur le sol.
    # Support de charge des ensembles spécialisés : pas de saillie à l'arrière.
    infraction = bool(
        i["dépasse_aplomb_avant"]
        or i["traîne_sol_arrière"]
        or (i["transport_véhicules_spécialisé"] and i["support_saille_arrière"])
    )
    return {
        "infraction_avant_arrière": infraction,
        "sanction_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
