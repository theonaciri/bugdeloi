"""Référence de l'article R412-9 (LEGIARTI000050965688), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-9.catala_fr"


def ref(i):
    vmax = i["vitesse_maximale_autorisée_km_h"]
    exempt = bool(
        i["exemption_R411_31_ou_R414_3_1"] or i["exemption_R412_11_1_ou_R412_11_3"]
    )
    edp = i["edp_cyclomobile_léger_ou_cycle"]
    # Écarts autorisés au bord droit.
    ecart_permis = bool(
        i["giratoire_plusieurs_voies_sortie_à_gauche"]
        or i["appréciation_état_profil_empêche"]
        or (edp and i["trajectoire_cycle_matérialisée_permet"])
        or (edp and vmax <= 50 and i["écart_véhicule_stationné_nécessaire"])
    )
    bord = bool(
        i["marche_normale"]
        and not i["véhicule_près_bord_droit"]
        and not ecart_permis
        and not exempt
    )
    gauche = bool(
        i["marche_normale"] and i["circule_partie_gauche_double_sens"] and not exempt
    )
    return {
        "infraction_bord_droit": bord,
        "infraction_partie_gauche": gauche,
        "classe_bord_droit": 2 if bord else None,
        "classe_partie_gauche": 4 if gauche else None,
        "suspension_partie_gauche_années": 3 if gauche else None,
        "réduction_de_points_partie_gauche": 3 if gauche else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
