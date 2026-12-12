"""Référence de l'article R223-1 (LEGIARTI000037302633), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre3/section1/article_r223-1.catala_fr"


def ref(i):
    points_obtention = i['points_a_obtention']
    points = i['points_actuels']
    majoration_acquise = i['majoration_acquise']
    mois = i['mois_depuis_obtention']
    apprenti = i['apprentissage_anticipe']
    mois_b_connu = i['mois_obtention_b_connu']
    mois_b = i['mois_obtention_b']
    formation = i['formation_complementaire']
    premier_permis = i['premier_permis']
    infraction = i['infraction_retrait_probatoire']

    if apprenti and formation:
        duree = 18
    elif apprenti:
        # Lecture retenue (V) : 24 mois si la catégorie B est obtenue au plus tard au 24e mois ;
        # fin à son obtention entre le 24e et le 36e mois ; sinon 36 mois.
        if mois_b_connu and mois_b <= 24:
            duree = 24
        elif mois_b_connu and mois_b < 36:
            duree = mois_b
        else:
            duree = 36
    elif formation and premier_permis:
        duree = 24
    else:
        duree = 36

    majoration = 0 if infraction else (3 if apprenti else 2)
    en_probation = mois < duree
    admis = (points <= 6 + majoration_acquise) if en_probation else True
    return {
        'duree_probatoire_mois': duree,
        'majoration_fin_annee_points': majoration,
        'points_admis_pendant_probation': admis,
        'fin_probation_12_points': (mois >= duree) and not infraction,
        'points_initiaux_conformes': points_obtention == 6,
        'maximum_12_points_respecte': points <= 12,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
