"""Référence de l'article R224-20 (LEGIARTI000024777482), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre4/section2/article_r224-20.catala_fr"


def ref(i):
    """R224-20 : conditions de nouveau permis après perte de validité ou annulation."""
    annees = i["annees_detention_permis"]
    mois = i["mois_depuis_autorisation_sollicitation"]
    if annees < 0 or mois < 0:
        return None
    conditions = bool(i["perte_validite_L223_1"] or i["annulation_apres_condamnation"])
    # Dispense d'épreuve pratique : permis détenu depuis 3 ans au moins, interdiction de moins d'un an,
    # demande présentée moins de 9 mois après l'autorisation de solliciter.
    dispense = bool(annees >= 3 and i["interdiction_inferieure_1_an"] and mois < 9)
    return {
        "conditions_D221_3_requises": conditions,
        "epreuve_pratique_ou_formation_requise": bool(conditions and not dispense),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
