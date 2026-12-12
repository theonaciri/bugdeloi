"""Référence de l'article R412-11-1 (LEGIARTI000037408335), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre1/chapitre2/section2/article_r412-11-1.catala_fr"


def ref(i):
    signale = i["véhicule_feux_spéciaux_ou_détresse"]
    non_reduction = i["non_réduction_vitesse_à_l_approche"]
    non_eloignement = i["non_changement_de_voie_ni_éloignement"]

    accotement = bool(
        signale
        and i["véhicule_signalé_sur_accotement"]
        and i["conducteur_sur_bord_droit"]
    )
    infr_accotement = bool(accotement and (non_reduction or non_eloignement))
    infr_meme_voie = bool(
        signale
        and i["véhicule_signalé_même_voie"]
        and not accotement
        and non_reduction
    )
    infr_adjacente = bool(
        signale
        and i["véhicule_signalé_voie_adjacente"]
        and (non_reduction or non_eloignement)
    )
    infraction = bool(infr_accotement or infr_meme_voie or infr_adjacente)
    return {
        "infraction": infraction,
        "classe_de_contravention": 4 if infraction else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
