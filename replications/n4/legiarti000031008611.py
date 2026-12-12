"""Référence de l'article L212-4 (LEGIARTI000031008611), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre1/chapitre2/article_l212-4.catala_fr"


def ref(i):
    # Texte : 1 an d'emprisonnement et 15 000 € d'amende ; peines complémentaires pour les personnes physiques.
    activite = bool(i["enseigne_a_titre_onereux"] or i["anime_un_stage"])
    sans_autorisation = bool((not i["titulaire_autorisation"]) or i["suspension_provisoire_en_cours"])
    infraction = bool((activite and sans_autorisation) or i["exercice_temporaire_hors_cadre"])
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 12 if infraction else 0,
        "amende": Fraction(15000) if infraction else Fraction(0),
        "peines_complementaires_eligibles": bool(infraction and i["personne_physique"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
