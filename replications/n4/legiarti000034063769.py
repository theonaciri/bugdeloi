"""Référence de l'article R234-5 (LEGIARTI000034063769), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/partie-reglementaire/livre2/titre3/chapitre4/article_r234-5.catala_fr"


def ref(i):
    """R234-5 : conduite d'un véhicule équipé d'un éthylotest après neutralisation ou démarrage par un tiers."""
    personne_concernee = bool(
        i["interdiction_sans_éthylotest_prononcée"]
        or i["composition_pénale_4bis_validée"]
        or i["interdiction_contrôle_judiciaire"]
        or i["interdiction_peine_aménagée"]
    )
    faits = bool(
        i["conduit_véhicule_équipé"]
        and (i["démarrage_par_tiers"] or i["dispositif_neutralisé_ou_détérioré"] or i["usage_empêchant_mesure"])
    )
    contravention = bool(personne_concernee and faits)
    return {
        "contravention_cinquième_classe": contravention,
        "facilitation_punie": bool(i["facilite_sciemment"] and contravention),
        "réduction_points": 6 if contravention else 0,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
