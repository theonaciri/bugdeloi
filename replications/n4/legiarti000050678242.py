"""Référence de l'article R313-4 (LEGIARTI000050678242), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-4.catala_fr"


def ref(i):
    # Feux de position avant, R. 313-4 I à XIII. Catégories codées par l'appelant.
    cat = i["catégorie"]
    largeur = i["largeur_m"]
    n = i["feux_position_avant"]
    nuit = i["nuit_ou_visibilité_insuffisante"]
    if n < 0 or largeur < 0:
        return None
    applicable = True
    if cat == 1:  # véhicule à moteur (I) : deux feux
        seuil = 2
    elif cat == 2:  # motocyclette, tricycle, quadricycle à moteur, cyclomoteur à trois roues (II, III)
        seuil = 2 if largeur > Fraction("1.30") else 1
    elif cat == 3:  # side-car (IV) : un feu
        seuil = 1
    elif cat == 4:  # engin de déplacement personnel motorisé ou cycle (X) : de nuit
        seuil = 1
        applicable = nuit
    elif cat == 5:  # remorque (VIII) : deux feux si largeur hors tout supérieure à 1,60 m
        seuil = 2 if largeur > Fraction("1.60") else 0
    elif cat == 6:  # cyclomoteur à deux roues (V) ou autre cas sans obligation
        seuil = 0
    else:
        return None
    infraction = applicable and seuil > 0 and n < seuil
    return {
        "seuil_requis_feux_position_avant": seuil,
        "infraction_feux_position_avant": infraction,
        # XI : conducteur d'un véhicule à moteur (catégories 1, 2, 3)
        "contravention_troisième_classe": infraction and cat in (1, 2, 3),
        # XIII : engin de déplacement personnel motorisé ou cycle
        "contravention_première_classe": infraction and cat == 4,
        # XII : immobilisation possible de nuit ou par visibilité insuffisante
        "immobilisation_possible": infraction and nuit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
