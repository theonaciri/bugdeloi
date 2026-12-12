"""Référence de l'article L431-1 (LEGIARTI000006841246), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre4/titre3/chapitre1/article_l431-1.catala_fr"


def ref(i):
    heures = i["heures_depuis_immobilisation"]
    if heures < 0:
        return None
    # L. 431-1 : immobilisation d'un deux-roues sans casque ou équipement obligatoire.
    possible = bool(i["deux_roues_motorisé"] and i["conducteur_sans_casque_ou_équipement"])
    # L. 431-1 : mise en fourrière possible sans justification de cessation dans quarante-huit heures.
    fourriere = bool(
        possible
        and not i["cessation_de_l_infraction_justifiée"]
        and heures >= 48
    )
    return {
        "immobilisation_possible": possible,
        "fourrière_possible_après_48_heures": fourriere,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
