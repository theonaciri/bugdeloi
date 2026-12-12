"""Référence de l'article R313-23 (LEGIARTI000006841648), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-23.catala_fr"


def ref(i):
    # Feux des véhicules à traction animale et des voitures à bras, R. 313-23.
    avant = i["feux_avant_présents"]
    arriere = i["feux_arrière_présents"]
    if avant < 0 or arriere < 0:
        return None
    concerne = i["traction_animale"] or i["voiture_à_bras"]
    nuit = i["nuit_ou_visibilité_insuffisante"]
    # I et VII : un ou deux feux à l'avant (blancs ou jaunes) et à l'arrière (rouges), de nuit.
    equipement_ok = 1 <= avant <= 2 and 1 <= arriere <= 2
    infraction_equipement = concerne and nuit and not equipement_ok
    # VI : à l'arrêt ou en stationnement en agglomération, éclairage suffisant : usage non requis.
    obligation_usage = concerne and nuit and not i["arrêt_agglomération_éclairé"]
    # X : ne pas faire usage des feux de nuit : quatrième classe.
    contravention_quatrieme = obligation_usage and i["feux_non_allumés"]
    return {
        "obligation_feux_traction": obligation_usage,
        "infraction_équipement_feux": infraction_equipement,
        # IX : équipement, troisième classe
        "contravention_troisième_classe": infraction_equipement,
        "contravention_quatrième_classe": contravention_quatrieme,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
