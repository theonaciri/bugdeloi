"""Référence de l'article L223-1 (LEGIARTI000036749888), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre3/article_l223-1.catala_fr"


def ref(i):
    # Texte : moitié du maximum à l'obtention ; délai probatoire de 3 ans (2 ans si apprentissage anticipé) ;
    # majoration d'un sixième (un quart si apprentissage) ; permis invalide à zéro point.
    maximum = Fraction(i["points_maximum"])
    restants = Fraction(i["points_restants"])
    if maximum <= 0 or restants < 0:
        return None
    apprenti = bool(i["apprentissage_anticipe_suivi"])
    delai = 2 if apprenti else 3
    fraction_majoration = Fraction(1, 4) if apprenti else Fraction(1, 6)
    majore = bool(i["annee_probatoire_ecoulee"] and not i["infraction_retrait_depuis_debut"])
    majoration = maximum * fraction_majoration if majore else Fraction(0)
    etablie = bool(
        i["amende_forfaitaire_payee"]
        or i["titre_executoire_majoree"]
        or i["composition_penale_executee"]
        or i["condamnation_definitive"]
    )
    reduction_formation = bool(
        i["premier_permis"]
        and i["formation_complementaire_suivie"]
        and not i["infraction_ou_mesure_durant_delai"]
    )
    return {
        "points_a_obtention": maximum / 2,
        "delai_probatoire_annees": delai,
        "majoration_annuelle_points": majoration,
        "permis_perd_validite": restants == 0,
        "infraction_retrait_etablie": etablie,
        "alinea_223_6_inapplicable": bool(i["dans_delai_probatoire"]),
        "reduction_delai_formation_applicable": reduction_formation,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
