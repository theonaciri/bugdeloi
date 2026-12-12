"""Référence de l'article R433-11 (LEGIARTI000020791456), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre3/chapitre3/section4/article_r433-11.catala_fr"


def ref(i):
    if i["chiffre_affaires_millions_euros"] < 0:
        return None
    # Constante du texte : plus de cinq millions d'euros.
    obligation = bool(i["chiffre_affaires_millions_euros"] > 5)
    plan_bilan = bool(
        obligation and (
            (i["plan_demande"] and not i["plan_transmis_dans_un_mois"])
            or (i["bilan_demande"] and not i["bilan_transmis"])
        )
    )
    mode = bool(
        i["appreciation_alternative_viable"] and i["mise_en_demeure_sans_effet"]
        and not i["mode_non_routier_utilise"]
    )
    attestation = bool(i["vehicule_concerne"] and not i["attestation_a_bord"])
    return {
        "obligation_plan_transport": obligation,
        "contravention_quatrieme_plan_bilan": plan_bilan,
        "contravention_cinquieme_mode": mode,
        "contravention_quatrieme_attestation": attestation,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
