"""Référence de l'article R412-1 (LEGIARTI000037411287), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section1/article_r412-1.catala_fr"


def ref(i):
    concerne = bool(i["occupant_véhicule_à_moteur"] and i["siège_équipé_de_ceinture"])
    agglo = i["en_agglomération"]
    exempt = bool(
        i["morphologie_inadaptée"]
        or i["certificat_exemption_valide"]
        or i["intervention_urgence_prioritaire"]
        or (i["taxi_en_service"] and i["est_conducteur"])
        or (agglo and (i["service_public_arrêts_fréquents"] or i["livraison_porte_à_porte"]))
    )
    infraction = bool(concerne and not i["ceinture_portée_homologuée"] and not exempt)
    return {
        "classe_de_contravention": 4 if infraction else None,
        "réduction_de_points": 3 if (infraction and i["est_conducteur"]) else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
