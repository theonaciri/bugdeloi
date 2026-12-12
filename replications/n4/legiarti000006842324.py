"""Référence de l'article R422-2 (LEGIARTI000006842324), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre4/titre2/chapitre2/article_r422-2.catala_fr"


def ref(i):
    obligation = bool(i["conducteur"] and i["vehicule_lent"] and i["extremite_voie_reservee"])
    contravention = bool(obligation and not i["cede_passage"])
    return {
        "obligation_ceder_passage": obligation,
        "contravention_quatrieme_classe": contravention,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
