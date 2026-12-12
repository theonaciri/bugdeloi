"""Référence de l'article R318-3 (LEGIARTI000044944995), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre8/article_r318-3.catala_fr"


def ref(i):
    # Bruits des véhicules à moteur, R. 318-3 al. 1 à 5.
    vitesse = i["vitesse_max_voie_km_h"]
    if vitesse < 0:
        return None
    # Al. 5 : émissions liées à l'usage des avertisseurs exclues.
    exclu_avertisseur = i["emission_avertisseur_exclue"]
    # Al. 2 : voie d'agglomération dont la vitesse maximale n'excède pas 50 km/h.
    applicable = i["dans_agglomeration"] and vitesse <= 50
    # Al. 1 : bruits susceptibles de causer une gêne (appréciation).
    gene = i["appreciation_bruit_gene"] and not exclu_avertisseur
    manquement_niveau = applicable and i["niveau_sonore_depasse_arrete"] and not exclu_avertisseur
    # Al. 3 : échappement silencieux en bon état, sans interruption possible par le conducteur.
    manquement_echappement = (
        (not i["echappement_silencieux_conforme"])
        or i["echappement_interruptible_par_conducteur"]
        or i["operation_reduisant_echappement"]
    )
    # Al. 4 : conditions d'application fixées par arrêté.
    infraction = gene or manquement_niveau or manquement_echappement or i["arrete_non_respecte"]
    return {
        "limite_sonore_arrete_applicable": applicable,
        "manquement_niveau_sonore": manquement_niveau,
        "manquement_echappement": manquement_echappement,
        "infraction_bruit": infraction,
        # Immobilisation possible (appréciation)
        "immobilisation_possible": infraction and i["appreciation_immobilisation_justifiee"],
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
