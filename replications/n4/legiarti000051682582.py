"""Référence de l'article R313-12 (LEGIARTI000051682582), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-12.catala_fr"


def ref(i):
    # Plaque arrière : dispositif lisible à 20 m. Véhicules d'incendie et militaires : seulement si compatible
    # avec leurs caractéristiques (appréciation_compatibilité_technique).
    applicable = (not i["véhicule_incendie_ou_armée"]) or bool(i["appréciation_compatibilité_technique"])
    obligation = bool(i["véhicule_moteur_ou_remorque"]) and applicable
    infraction = obligation and not bool(i["dispositif_capable_lisibilité_20_m"])
    return {
        "obligation_éclairage_plaque": obligation,
        "infraction_éclairage_plaque": infraction,
        "contravention_troisième_classe": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
