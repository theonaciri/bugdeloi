"""Référence de l'article L224-16 (LEGIARTI000039099750), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre4/article_l224-16.catala_fr"


def ref(i):
    # L. 224-16 I : deux ans d'emprisonnement (24 mois) et 4 500 € d'amende.
    infraction = bool(i["conduit_malgre_mesure"])
    # L. 224-16 II 1° : confiscation obligatoire si propriétaire, sauf décision motivée
    # et sauf délit commis à la suite d'une mesure des articles L. 224-1, L. 224-2, L. 224-7.
    confiscation = bool(
        infraction
        and i["proprietaire_vehicule"]
        and not i["decision_motivee_non_confiscation"]
        and not i["mesure_administrative_L224_1_2_7"]
    )
    # L. 224-16 III : annulation et interdiction de solliciter un permis pendant trois ans au plus.
    # L. 224-16 V : réduction de moitié du nombre maximal de points.
    suite = bool(infraction and i["suite_suspension_ou_retention"])
    return {
        "infraction": infraction,
        "emprisonnement_en_mois": 24 if infraction else 0,
        "amende": Fraction(4500) if infraction else Fraction(0),
        "confiscation_obligatoire": confiscation,
        "annulation_et_interdiction_3_ans": suite,
        "reduction_moitie_points": suite,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
