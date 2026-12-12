"""Référence de l'article R412-12 (LEGIARTI000051682619), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-12.catala_fr"


def ref(i):
    delai = i["délai_de_sécurité_secondes"]
    ptac = i["ptac_tonnes"]
    longueur = i["longueur_mètres"]
    distance = i["distance_mètres"]
    if delai < 0 or ptac < 0 or longueur < 0 or distance < 0:
        return None

    suit = i["suit_un_véhicule"]
    infr_delai = bool(suit and delai < 2)
    lourd = bool(ptac > Fraction(7, 2) or longueur > 7)
    infr_distance = bool(
        suit
        and i["hors_agglomération"]
        and lourd
        and i["même_vitesse_en_suite"]
        and distance < 50
        and not i["convoi_ou_transport_militaire_police_ou_sécurité_civile"]
    )
    infraction = bool(infr_delai or infr_distance)
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
        "suspension_permis_maximale_années": 3 if infraction else None,
        "suspension_hors_activité_professionnelle": bool(
            infraction and i["suspension_limitée_hors_activité_professionnelle"]
        ),
        "réduction_de_points": 3 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
