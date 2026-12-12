"""Référence de l'article R313-10 (LEGIARTI000042266155), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-10.catala_fr"


def ref(i):
    # Feux d'encombrement : obligatoires si largeur (chargement compris) > 2,10 m ; exclus agricoles et TP.
    obligation = bool(i["véhicule_moteur_ou_remorque"]) and i["largeur_avec_chargement_m"] > Fraction("2.10") and not bool(
        i["agricole_ou_travaux_publics"]
    )
    infraction = obligation and not bool(i["feux_encombrement_conformes"])
    return {
        "obligation_feux_encombrement": obligation,
        "infraction_feux_encombrement": infraction,
        "contravention_troisième_classe": infraction,
        "immobilisation_possible": infraction and bool(i["nuit_ou_visibilité_insuffisante"]),
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
