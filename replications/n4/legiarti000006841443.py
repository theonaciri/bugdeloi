"""Référence de l'article R224-1 (LEGIARTI000006841443), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre2/chapitre4/section1/article_r224-1.catala_fr"


def ref(i):
    retention = i['retention_decidee']
    avis_remis = i['avis_remis_immediatement']
    return {
        'avis_retention_conforme': (not retention) or avis_remis,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
