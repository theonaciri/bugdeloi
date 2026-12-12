"""Référence de l'article R221-1-1 (LEGIARTI000032289698), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre1/section1/article_r221-1-1.catala_fr"


def ref(i):
    conforme = bool(i["categorie_valide"] and i["restrictions_respectees"])
    # R. 221-1-1 I et III : conduite sans catégorie valide ou hors restrictions ; exception R. 221-16.
    infraction = bool((not conforme) and not i["cas_R221_16"])
    # R. 221-1-1 I bis : quinze ans (A1, A2, A, B, B1, BE) ; cinq ans (C, D et sous-catégories).
    duree = 15 if i["categorie_longue_validite"] else 5
    # R. 221-1-1 I bis : validité jusqu'à la date limite inscrite sur le titre, incluse.
    encore_valide = bool(i["jour_de_verification"] <= i["date_limite_validite"])
    # R. 221-1-1 IV : immobilisation facultative.
    immobilisation = bool(infraction and i["appréciation_immobilisation"])
    # R. 221-1-1 VI : réduction de trois points de plein droit pour la contravention du III.
    reduction = 3 if infraction else 0
    return {
        "infraction_conduite_sans_permis_valide": infraction,
        "duree_validite_ans": duree,
        "titre_encore_valide": encore_valide,
        "immobilisation_prescrite": immobilisation,
        "reduction_points_permis": reduction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
