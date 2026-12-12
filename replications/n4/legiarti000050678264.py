"""Référence de l'article R313-7 (LEGIARTI000050678264), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-7.catala_fr"


def ref(i):
    # Feux stop, R. 313-7 I à X. Catégories codées par l'appelant.
    cat = i["catégorie"]
    poids = i["poids_total_autorisé_t"]
    largeur = i["largeur_m"]
    n = i["feux_stop_arrière"]
    nuit = i["nuit_ou_visibilité_insuffisante"]
    if n < 0 or poids < 0 or largeur < 0:
        return None
    lourd = poids > Fraction("0.5")  # I : poids total autorisé en charge supérieur à 0,5 t
    if cat == 1:  # véhicule à moteur (I) : deux ou trois feux
        seuil = 2 if lourd else 0
    elif cat == 2:  # motocyclette, cyclomoteur à deux roues (IV) : un, deux ou trois
        seuil = 1
    elif cat == 3:  # side-car (V) : un feu
        seuil = 1
    elif cat == 4:  # engin de déplacement personnel motorisé ou cycle (VI bis) : facultatif
        seuil = 0
    elif cat == 5:  # remorque (I) : deux ou trois feux si poids supérieur à 0,5 t
        seuil = 2 if lourd else 0
    elif cat == 6:  # véhicule ou matériel agricole ou TP (VII) : facultatif
        seuil = 0
    elif cat == 7:  # tricycle, quadricycle à moteur, cyclomoteur à trois roues (IV, VI)
        seuil = 2 if largeur > Fraction("1.30") else 1
    else:
        return None
    infraction = seuil > 0 and n < seuil
    return {
        "seuil_requis_feux_stop": seuil,
        "infraction_feux_stop": infraction,
        # IX : conducteur d'un véhicule autre qu'un engin ou cycle
        "contravention_troisième_classe": infraction and cat != 4,
        # IX bis : engin de déplacement personnel motorisé ou cycle
        "contravention_première_classe": infraction and cat == 4,
        # X : immobilisation possible de nuit ou par visibilité insuffisante
        "immobilisation_possible": infraction and nuit,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
