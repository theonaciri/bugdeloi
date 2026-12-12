"""Référence de l'article R318-2 (LEGIARTI000034621562), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre3/titre1/chapitre8/article_r318-2.catala_fr"


def ref(i):
    # R. 318-2 : certificat qualité de l'air.
    vignette = i["categorie_m_n_l"] and i["appreciation_vignette_necessaire"]
    infraction = i["certificat_appose_non_conforme"] and (
        i["proprietaire"] or i["locataire_contrat_long_ou_creditbail"]
    )
    return {
        "vignette_requise": vignette,
        "infraction_certificat": infraction,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
