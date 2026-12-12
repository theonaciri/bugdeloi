"""Référence de l'article R313-5 (LEGIARTI000051682590), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-5.catala_fr"


def ref(i):
    # Feux de position arrière, R. 313-5 I à XI. Catégories codées par l'appelant.
    cat = i["catégorie"]
    largeur = i["largeur_m"]
    n = i["feux_position_arrière"]
    nuit = i["nuit_ou_visibilité_insuffisante"]
    if n < 0 or largeur < 0:
        return None
    applicable = True
    if cat == 1:  # véhicule à moteur (I) : deux feux rouges
        seuil = 2
    elif cat == 2:  # motocyclette ou cyclomoteur à deux roues (II) : un ou deux
        seuil = 1
    elif cat == 3:  # tricycle, quadricycle à moteur, cyclomoteur à trois roues (II, III)
        seuil = 2 if largeur > Fraction("1.30") else 1
    elif cat == 4:  # engin de déplacement personnel motorisé ou cycle (V) : de nuit
        seuil = 1
        applicable = nuit
    elif cat == 5:  # remorque (I, VI) : deux feux
        seuil = 2
    elif cat == 6:  # véhicule ou matériel agricole ou TP automoteur (VII) : deux feux
        seuil = 2
    elif cat == 7:  # side-car (IV) : un feu
        seuil = 1
    elif cat == 8:  # remorqué agricole ou TP ne masquant pas les feux du tracteur (VII) : exempté
        seuil = 0
    else:
        return None
    infraction = applicable and seuil > 0 and n < seuil
    return {
        "seuil_requis_feux_position_arrière": seuil,
        "infraction_position_arrière": infraction,
        # IX : conducteur d'un véhicule autre qu'un engin ou cycle
        "contravention_troisième_classe": infraction and cat != 4,
        # XI : engin de déplacement personnel motorisé ou cycle
        "contravention_première_classe": infraction and cat == 4,
        # X : immobilisation possible de nuit ou par visibilité insuffisante
        "immobilisation_possible": infraction and nuit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
