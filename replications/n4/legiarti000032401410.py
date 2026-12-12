"""Référence de l'article R317-9 (LEGIARTI000032401410), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre7/section2/article_r317-9.catala_fr"


def ref(i):
    # Plaque du constructeur et plaque relative aux dimensions, R. 317-9 I à VII.
    date_mise = i["date_premiere_mise_en_circulation"]
    # I : tout véhicule à moteur, semi-remorque agricole et remorque, sauf exceptions d'entrée.
    obligation = i["vehicule_vise_plaque"] and not i["remorque_agricole_bandages_ou_leger"]
    manquement_constructeur = obligation and not i["plaque_constructeur_presente"]
    # II : plaque des matériels TP, avec l'adresse du constructeur.
    manquement_tp = i["materiel_tp"] and not i["plaque_tp_adresse_presente"]
    # III : motocyclettes, tricycles et quadricycles à moteur, cyclomoteurs : mentions complètes.
    manquement_cyclo = i["cyclo_moto_quadri_moteur"] and not i["cyclo_moto_plaque_complete"]
    # IV : marchandises de plus de 12 t, remorques de plus de 10 t, mises en circulation après le 1er octobre 1990.
    obligation_dimensions = (
        (i["vehicule_marchandises_plus_12t"] or i["remorque_plus_10t"])
        and date_mise > datetime.date(1990, 10, 1)
        and not i["agricole_ou_tp"]
    )
    manquement_dimensions = obligation_dimensions and not i["plaque_dimensions_presente"]
    # VI : modalités fixées par arrêté
    infraction = (
        manquement_constructeur
        or manquement_tp
        or manquement_cyclo
        or manquement_dimensions
        or (obligation and i["arrete_non_respecte"])
    )
    return {
        "obligation_plaque_constructeur": obligation,
        "manquement_plaque_constructeur": manquement_constructeur,
        "manquement_plaque_tp": manquement_tp,
        "manquement_plaque_cyclo": manquement_cyclo,
        "obligation_plaque_dimensions": obligation_dimensions,
        "manquement_plaque_dimensions": manquement_dimensions,
        "infraction_plaques_constructeur": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
