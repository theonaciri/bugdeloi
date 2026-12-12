"""Référence de l'article R313-6 (LEGIARTI000042266017), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-6.catala_fr"


def ref(i):
    # Feux de position latéraux : véhicules à moteur ou remorques de plus de 6 m, hors châssis-cabines
    # et véhicules agricoles ou forestiers.
    obligation = (
        bool(i["véhicule_moteur_ou_remorque"])
        and i["longueur_m"] > Fraction("6")
        and not bool(i["châssis_cabine_ou_agricole_forestier"])
    )
    infraction = obligation and not bool(i["feux_latéraux_présents"])
    return {
        "obligation_feux_latéraux": obligation,
        "infraction_feux_latéraux": infraction,
        "contravention_troisième_classe": infraction,
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
