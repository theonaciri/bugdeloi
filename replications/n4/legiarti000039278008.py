"""Référence de l'article R313-18 (LEGIARTI000039278008), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-18.catala_fr"


def ref(i):
    # Catadioptres arrière, R. 313-18 I à XI. Catégories codées par l'appelant.
    cat = i["catégorie"]
    n = i["catadioptres_arrière_présents"]
    largeur = i["largeur_véhicule_m"]
    if n < 0 or largeur < 0:
        return None
    if cat == 1:  # véhicule à moteur ou remorque (I) : deux catadioptres
        seuil = 2
    elif cat == 2:  # motocyclette, cyclomoteur à deux roues (II) : un catadioptre
        seuil = 1
    elif cat == 3:  # tricycle, quadricycle, cyclomoteur à trois roues (III, IV)
        seuil = 2 if largeur > Fraction("1") else 1
    elif cat == 4:  # engin de déplacement personnel motorisé ou cycle (V)
        seuil = 1
    elif cat == 5:  # traction animale, de nuit (VII) : deux catadioptres
        seuil = 2
    elif cat == 6:  # voiture à bras (VIII) : un catadioptre à gauche
        seuil = 1
    else:
        return None
    infraction = n < seuil
    return {
        "seuil_requis_catadioptres": seuil,
        "infraction_catadioptres": infraction,
        # X : véhicule à moteur ou à traction animale. XI : engin ou cycle.
        "contravention_troisième_classe": infraction and cat in (1, 2, 3, 5),
        "contravention_première_classe": infraction and cat == 4,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
