"""Référence de l'article R315-1 (LEGIARTI000042266088), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre5/article_r315-1.catala_fr"


def ref(i):
    # Dispositifs de freinage, R. 315-1 I à VII.
    poids_remorque = i["poids_remorque_kg"]
    poids_tracteur = i["poids_tracteur_à_vide_kg"]
    if poids_remorque < 0 or poids_tracteur < 0:
        return None
    attelee_cycle = i["remorque_attelée_cycle_motorisé"]
    unique = i["remorque_unique"]
    # III 1° : remorque de 80 kg au plus attelée à un cyclomoteur, motocyclette, tricycle ou quadricycle à moteur.
    exempt_1 = attelee_cycle and poids_remorque <= 80
    # III 2° : remorque unique attelée à tout autre véhicule, 750 kg au plus et moitié du poids à vide du tracteur au plus.
    exempt_2 = (not attelee_cycle) and unique and poids_remorque <= 750 and poids_remorque <= Fraction(poids_tracteur) / 2
    exemptee = exempt_1 or exempt_2
    # I : véhicules à moteur et remorques, hors agricoles, TP et EDPM.
    concerne = i["véhicule_moteur_ou_remorque"] and not i["agricole_tp_ou_edpm"]
    obligation = concerne and not exemptee
    # I et II : deux dispositifs à commandes indépendantes, action rapide et puissante,
    # sans effet sur la direction, et au moins un agissant sur les surfaces freinées des roues.
    conforme = (
        i["deux_dispositifs_freinage_indépendants"]
        and i["action_rapide_puissante"]
        and not i["freinage_affecte_direction"]
        and i["surfaces_freinées_fixées_roues"]
    )
    infraction = obligation and not conforme
    transport_lourd = i["transport_en_commun_ou_plus_3_5t"]
    return {
        "remorque_exemptée": exemptee,
        "obligation_freinage": obligation,
        "infraction_freinage": infraction,
        # V : transport en commun ou plus de 3,5 t : quatrième classe
        "contravention_quatrième_classe": infraction and transport_lourd,
        # VI : autres infractions : troisième classe
        "contravention_troisième_classe": infraction and not transport_lourd,
        # VII : dans tous les cas
        "immobilisation_possible": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
