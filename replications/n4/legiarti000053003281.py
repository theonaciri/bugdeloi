"""Référence de l'article R323-1 (LEGIARTI000053003281), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre2/chapitre3/section1/article_r323-1.catala_fr"


def ref(i):
    chapitre = i["vehicule_du_chapitre"]
    ct_valide = i["controle_technique_valide"]
    circulation_autorisee = bool(not chapitre or ct_valide)
    mention_pv = bool(chapitre and i["vehicule_rappel_non_execute"])
    infraction = bool(chapitre and i["vehicule_en_circulation"] and not ct_valide)
    fourriere = bool(
        chapitre
        and (
            i["presentation_controle_obligatoire_absente"]
            or i["reparations_prescrites_non_executees"]
        )
    )
    return {
        "circulation_autorisee": circulation_autorisee,
        "mention_pv_rappel": mention_pv,
        "infraction_quatrieme_classe": infraction,
        "fourriere_possible": fourriere,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
