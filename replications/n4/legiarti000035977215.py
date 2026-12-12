"""Référence de l'article R221-13 (LEGIARTI000035977215), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre1/section5/article_r221-13.catala_fr"


def ref(i):
    """R221-13 : soumission au contrôle médical de l'aptitude à la conduite."""
    return {
        "controle_medical_prefet": bool(
            (i["infraction_imputable_L234_L235"] and i["conducteur_ou_accompagnateur_eleve"])
            or i["mesure_restriction_droit_conduire"]
            or i["suspension_plus_un_mois_autre_infraction"]
        ),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
