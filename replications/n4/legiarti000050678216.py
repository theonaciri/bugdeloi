"""Référence de l'article R313-1 (LEGIARTI000050678216), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre3/section1/article_r313-1.catala_fr"


def ref(i):
    moteur_ou_traction = i['véhicule_moteur_ou_traction_animale']
    engin_ou_cycle = i['engin_déplacement_personnel_ou_cycle']
    hors_previsions = i['dispositif_hors_prévisions_code']
    non_conforme = i['installation_non_conforme']
    eclairage_interieur = i['éclairage_intérieur']
    eclairage_gênant = i['éclairage_intérieur_gênant']
    # L'éclairage intérieur n'entre dans le champ de l'article que s'il gêne.
    exclu_interieur = eclairage_interieur and not eclairage_gênant
    infraction = (hors_previsions or non_conforme) and not exclu_interieur
    return {
        'infraction_dispositifs': infraction,
        'contravention_troisième_classe': infraction and moteur_ou_traction,
        'contravention_première_classe': infraction and engin_ou_cycle,
        'immobilisation_possible': infraction and moteur_ou_traction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
