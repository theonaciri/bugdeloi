"""Référence de l'article R412-7 (LEGIARTI000047794459), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-7.catala_fr"


def ref(i):
    # I, al. 1 : circulation sur la chaussée, sauf nécessité absolue.
    # I, al. 2 à 4 : franchissements du trottoir et engins d'entretien du trottoir.
    # I, al. 5 et 6 (bandes cyclables, pistes, voies vertes ; collecte) : ne visent pas le trottoir,
    # ils ne modifient donc pas le constat sur trottoir (entrées non utilisées ici).
    exception_trottoir = (
        i["franchit_pour_accès_riverain_ou_accès_non_ouvert"]
        or i["franchit_pour_rejoindre_chaussée_aménagée"]
        or i["engin_entretien_trottoir_mission_sans_disposition_contraire"]
    )
    manquement_I = bool(
        i["circule_sur_trottoir"] and not i["nécessité_absolue"] and not exception_trottoir
    )
    # II : voie réservée ; aire piétonne et voie verte pour les véhicules motorisés.
    manquement_II = bool(
        i["circule_sur_voie_réservée_hors_catégorie"]
        or (i["motorisé_en_aire_piétonne"] and not i["cas_R411_3_autorisé"])
        or (i["motorisé_sur_voie_verte"] and not i["cas_R411_3_2_autorisé"])
    )
    infraction = manquement_I or manquement_II
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
