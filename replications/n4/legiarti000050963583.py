"""Référence de l'article R412-11-3 (LEGIARTI000050963583), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-11-3.catala_fr"


def ref(i):
    vitesse_max = i["vitesse_maximale_fixée_km_h"]
    vitesse_inter = i["vitesse_inter_files_km_h"]
    largeur = i["largeur_véhicule_en_mètres"]
    if vitesse_max < 0 or vitesse_inter < 0 or largeur < 0:
        return None

    cadre = bool(
        i["route_à_deux_chaussées_avec_deux_voies"]
        and vitesse_max >= 70
        and i["files_ininterrompues_toutes_voies"]
        and i["véhicule_l3e_ou_l5e"]
        and largeur <= 1
        and i["sur_deux_voies_les_plus_à_gauche"]
    )
    violations = (
        not i["appréciation_espacement_latéral_suffisant"],
        i["voie_en_travaux_ou_couverte_neige_verglas"],
        not i["avertissement_donné"],
        vitesse_inter > 50,
        bool(i["une_file_à_l_arrêt"] and vitesse_inter > 30),
        i["dépassement_d_un_autre_inter_files"],
        i["reprise_de_place_non_conforme"],
    )
    infraction = bool(
        i["circule_en_inter_files"] and cadre and any(violations)
    )
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "réduction_de_points": 3 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
