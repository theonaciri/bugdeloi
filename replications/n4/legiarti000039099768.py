"""Référence de l'article L223-5 (LEGIARTI000039099768), écrite depuis le texte et l'interface seuls
par un modèle de la famille anthropic (claude-haiku-5-5), sans lire la traduction.
Seconde référence : la première, écrite sans les conventions de l’interface, divergeait de la traduction.
Celle-ci a aussi reçu la description en prose de l’interface (fiche d’analyse, sans code)."""
import datetime
from fractions import Fraction
import calendar
import sys

sys.path.insert(0, '/n4lib')
import commun  # noqa: E402

REL = "cr/livre2/titre2/chapitre3/article_l223-5.catala_fr"


def ref(i):
    def ajouter_mois(d, mois):
        total = d.month - 1 + mois
        annee = d.year + total // 12
        mois_cible = total % 12 + 1
        jour = min(d.day, calendar.monthrange(annee, mois_cible)[1])
        return datetime.date(annee, mois_cible, jour)

    # L. 223-5 I : injonction de remettre le permis en cas de retrait de la totalité des points.
    applicable = bool(i["retrait_total_points"])
    remise = i["date_remise_permis"]
    indetermine = False
    delai_mois = None
    if applicable:
        # L. 223-5 II : six mois à compter de la remise ; un an si un nouveau retrait total
        # intervient dans les cinq ans suivant le précédent.
        if i["precedent_retrait_total"]:
            precedent = i["date_precedent_retrait"]
            nouveau = i["date_nouveau_retrait"]
            if precedent is None or nouveau is None:
                indetermine = True
            else:
                delai_mois = 12 if nouveau <= ajouter_mois(precedent, 60) else 6
        else:
            delai_mois = 6
        if not i["permis_remis_prefet"] or remise is None:
            indetermine = True
        if i["date_demande_nouveau_permis"] is None:
            indetermine = True
    respecte = False
    if applicable and not indetermine and delai_mois is not None:
        # « Avant l'expiration » : la demande est recevable à compter du terme.
        terme = ajouter_mois(remise, delai_mois)
        respecte = bool(
            i["appréciation_aptitude_reconnue"]
            and i["date_demande_nouveau_permis"] >= terme
        )
    # L. 223-5 III et V : deux ans d'emprisonnement et 4 500 € d'amende.
    faute = bool(applicable and (i["refus_injonction"] or i["conduit_malgre_injonction"]))
    # L. 223-5 IV : suspension trois ans au plus ; interdiction de conduire cinq ans au plus.
    return {
        "delai_nouveau_permis_applicable": applicable,
        "delai_nouveau_permis_indetermine": bool(applicable and indetermine),
        "delai_nouveau_permis_respecte": respecte,
        "emprisonnement_maximal_ans": 2 if faute else 0,
        "amende": Fraction(4500) if faute else Fraction(0),
        "peines_complementaires_eligibles": faute,
        "suspension_permis_maximale_ans": 3 if faute else None,
        "interdiction_conduite_maximale_ans": 5 if faute else None,
    }


def run_differential(mod, rt):
    return commun.differentiel(mod, rt, ref, REL)


MUTANTS = commun.mutants(REL)
