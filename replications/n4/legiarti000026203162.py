"""Référence de l'article R226-4 (LEGIARTI000026203162), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre6/article_r226-4.catala_fr"


def ref(i):
    decision_restrictive = i['decision_prefectorale_restrictive']
    demande_appel = i['demande_appel']
    apres_avis_appel = i['decision_apres_avis_appel']
    mois_depuis = i['mois_depuis_decision']
    return {
        'appel_recevable': demande_appel and decision_restrictive,
        'nouveau_controle_possible': apres_avis_appel and decision_restrictive and mois_depuis >= 6,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
