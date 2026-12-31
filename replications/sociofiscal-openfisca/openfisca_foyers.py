#!/usr/bin/env python3
"""Calcule avec OpenFisca-France les foyers reçus sur stdin, pour la comparaison avec `@bugdeloi/sociofiscal`.

Entrée : `{"foyers": [situation, ...], "suivre": [{"depart": i, "foyer": j}, ...]}` (`SituationFoyer` du moteur).
Sortie : `{"versions", "parametres", "resultats", "suivis"}`, un résultat par foyer, dans le même ordre.

L'aide au logement dépend du RSA du mois précédent. `resultats` donne le régime d'un revenu stable : chaque foyer a
le passé qui correspond à son propre revenu. `suivis` donne au contraire au foyer `foyer` les revenus et le RSA du
foyer `depart` jusqu'en juin, puis ses propres revenus à partir de juillet, et calcule un mois après l'autre.

Hypothèses, alignées sur celles du moteur : revenu stable, parts égales entre les mois ; impôt sur les revenus
2025 à partir du revenu net imposable ; aides du mois de juillet 2026 × 12. `primeActivite` est la prime
calculée avec les paramètres de juillet, comme le moteur ; `primeVersee` est la moyenne des trois mois précédents
qu'OpenFisca verse réellement. Les aides ne sont calculées qu'en
métropole et sans résidence alternée.
"""

import contextlib
import json
import sys
from importlib import metadata

import numpy

ANNEE_IMPOT = 2025
MOIS_AIDES = "2026-07"
MOIS_REVENUS = [f"{a}-{m:02d}" for a in (2023, 2024, 2025, 2026) for m in range(1, 13)]
MOIS_AVANT = [f"2026-{m:02d}" for m in range(1, 7)]
MOIS_SUIVIS = [MOIS_AIDES, "2026-08", "2026-09", "2026-10", "2026-11"]
# Prestations que le moteur déclare ne pas modéliser, ou n'a pas : OpenFisca les ajouterait aux ressources.
HORS_MOTEUR = ("asf", "cf", "cf_non_majore_avant_cumul", "paje_base")
STATUTS = {"Célibataire": "celibataire", "Divorcé": "divorce", "Veuf": "veuf", "ImpositionCommune": "marie"}
DOM = {
    "GuadeloupeMartiniqueRéunion": "residence_fiscale_guadeloupe",
    "GuyaneMayotte": "residence_fiscale_guyane",
}


def brut_avant_abattement(net, abattement):
    """Salaire imposable annuel dont OpenFisca, après l'abattement arrondi de 10 %, retrouve exactement `net`.

    Sans cela un euro d'écart suffit à changer de centaine dans les ressources de l'aide au logement.
    """
    if net <= 0:
        return 0.0
    proche = numpy.round(net * abattement.taux / (1 - abattement.taux))
    candidats = [proche - 1, proche, proche + 1, numpy.round(abattement.min), numpy.round(abattement.max)]
    for retrait in candidats:
        brut = net + retrait
        if numpy.round(min(max(abattement.taux * brut, abattement.min), abattement.max)) == retrait:
            return float(brut)
    return float(net + proche)


def age_enfant(rang, majores):
    """Aîné majoré : 16 ans ; autres majorés : 15 ; les autres enfants : 8. Sans jumeaux aînés, qu'OpenFisca écarte."""
    if rang >= majores:
        return 8
    return 16 if rang == 0 else 15


def composer(s, prefixe):
    """Les personnes d'un foyer : adultes puis enfants."""
    couple = s["situationFamiliale"] == "ImpositionCommune"
    adultes = [f"{prefixe}a{i}" for i in range(2 if couple else 1)]
    exclusifs = s["enfantsAChargeExclusiveOuPrincipale"]
    alternes = s.get("enfantsEnResidenceAlternee") or 0
    enfants = [f"{prefixe}e{i}" for i in range(exclusifs + alternes)]
    majores = s.get("enfantsOuvrantMajoration") or 0
    return couple, adultes, enfants, exclusifs, majores


def calculer_impot(tbs, builder, foyers):
    entites = {"individus": {}, "foyers_fiscaux": {}, "familles": {}, "menages": {}}
    annee = str(ANNEE_IMPOT)
    mois = [f"{ANNEE_IMPOT}-{m:02d}" for m in range(1, 13)]
    for i, s in enumerate(foyers):
        p = f"f{i}:"
        couple, adultes, enfants, exclusifs, majores = composer(s, p)
        veteran = bool(s.get("ancienCombattantPlus74"))
        for nom in adultes:
            entites["individus"][nom] = {
                "age": {m: 75 if veteran else 40 for m in mois},
                "statut_marital": {m: STATUTS[s["situationFamiliale"]] for m in mois},
            }
        for k, nom in enumerate(enfants):
            entites["individus"][nom] = {
                "age": {m: age_enfant(k, majores) for m in mois},
                "garde_alternee": {m: k >= exclusifs for m in mois},
            }
        invalides = s.get("adultesInvalides") or 0
        seul = s["situationFamiliale"] in ("Célibataire", "Divorcé")
        foyer = {
            "declarants": adultes,
            "personnes_a_charge": enfants,
            "rni": {annee: s["revenuNetImposableEuros"]},
            "caseT": {annee: seul and s["appreciationVitSeul"] and bool(enfants)},
            "caseP": {annee: invalides >= 1},
            "caseF": {annee: invalides >= 2},
            "caseS": {annee: veteran and couple},
            "caseW": {annee: veteran and not couple and not enfants},
        }
        for domicile, variable in DOM.items():
            foyer[variable] = {annee: s["domicileFiscal"] == domicile}
        entites["foyers_fiscaux"][p] = foyer
        entites["familles"][p] = {"parents": adultes, "enfants": enfants}
        entites["menages"][p] = {"personne_de_reference": [adultes[0]], "conjoint": adultes[1:], "enfants": enfants}
    simulation = builder().build_from_entities(tbs, entites)
    du = -simulation.calculate("impot_revenu_restant_a_payer", annee)
    parts = simulation.calculate("nbptr", annee)
    return [{"impot": round(float(a), 2) + 0.0, "nombreDeParts": float(b)} for a, b in zip(du, parts)]


def calculer_aides(tbs, builder, foyers, indices, rsa_avant, neutraliser=True, mois_calcul=MOIS_AIDES, anciens=None):
    """Une simulation vectorisée ; `rsa_avant` donne le RSA de chaque foyer, mois par mois, avant `mois_calcul`.

    Un booléen vaut pour tous les mois : OpenFisca ne lit que sa positivité pour l'aide au logement. `anciens`
    donne, pour un foyer, la situation dont les revenus valent avant juillet 2026.
    """
    couverts = [m for m in MOIS_AVANT + MOIS_SUIVIS if m <= mois_calcul]
    avant = couverts[:-1]
    abattement = tbs.get_parameters_at_instant(f"{ANNEE_IMPOT}-01-01").impot_revenu.calcul_revenus_imposables.deductions.abatpro
    entites = {"individus": {}, "foyers_fiscaux": {}, "familles": {}, "menages": {}}
    for i in indices:
        s = foyers[i]
        p = f"f{i}:"
        couple, adultes, enfants, _, majores = composer(s, p)
        ancien = (anciens or {}).get(i, s)
        if {**ancien, "revenuNetImposableEuros": 0} != {**s, "revenuNetImposableEuros": 0}:
            raise ValueError("Le passé d'un foyer ne peut différer que par son revenu.")
        activite = s.get("activite")
        # `{}` veut dire : revenu d'activité, sans option.
        travaille = activite is not None
        deux = couple and travaille and bool(activite.get("deuxRevenus"))

        def revenu(mois):
            return (ancien if mois < MOIS_AIDES else s)["revenuNetImposableEuros"]

        def part(rang, mois):
            if deux:
                return revenu(mois) / 2
            return revenu(mois) if rang == 0 else 0

        for rang, nom in enumerate(adultes):
            imposable = {m: brut_avant_abattement(part(rang, m), abattement) / 12 for m in MOIS_REVENUS}
            entites["individus"][nom] = {
                "age": {m: 40 for m in MOIS_REVENUS},
                "statut_marital": {m: STATUTS[s["situationFamiliale"]] for m in MOIS_REVENUS},
                "salaire_imposable": imposable,
                "salaire_net": {m: (part(rang, m) / 12 if travaille else 0) for m in MOIS_REVENUS},
            }
        for k, nom in enumerate(enfants):
            entites["individus"][nom] = {"age": {m: age_enfant(k, majores) for m in MOIS_REVENUS}}
        entites["foyers_fiscaux"][p] = {"declarants": adultes, "personnes_a_charge": enfants}
        famille = {
            "parents": adultes,
            "enfants": enfants,
            "prestations_familiales_base_ressources": {m: revenu(m) for m in couverts},
            "rsa": {m: passe(rsa_avant[i], m) for m in avant},
        }
        isole = travaille and bool(activite.get("appreciationIsoleMajore")) and not couple and s["appreciationVitSeul"]
        famille["rsa_isolement_recent"] = {m: isole for m in couverts}
        if neutraliser:
            for nom in HORS_MOTEUR:
                famille[nom] = {m: 0.0 for m in couverts}
        entites["familles"][p] = famille
        menage = {"personne_de_reference": [adultes[0]], "conjoint": adultes[1:], "enfants": enfants}
        logement = s.get("logement")
        if logement:
            menage["statut_occupation_logement"] = {m: "locataire_vide" for m in couverts}
            menage["zone_apl"] = {m: f"zone_{logement['zone']}" for m in couverts}
            menage["loyer"] = {m: logement["loyerMensuelEuros"] for m in couverts}
        entites["menages"][p] = menage
    simulation = builder().build_from_entities(tbs, entites)
    variables = {
        "allocationsFamiliales": "af",
        "majorationAge": "af_majoration",
        "aideLogement": "aide_logement",
        "ressourcesAide": "aide_logement_base_ressources",
        "primeActivite": "ppa_fictive",
        "primeVersee": "ppa",
        "rsa": "rsa",
        "soutienFamilial": "asf",
        "complementFamilial": "cf",
    }
    colonnes = {k: simulation.calculate(v, mois_calcul) for k, v in variables.items()}
    prestations = tbs.get_parameters_at_instant(f"{mois_calcul}-01").prestations_sociales
    minimum = prestations.solidarite_insertion.minima_sociaux.ppa.pa_m.montant_minimum_verse
    lignes = []
    for n in range(len(indices)):
        mensuel = {k: float(c[n]) for k, c in colonnes.items()}
        # La prime d'un seul mois, avec les paramètres de ce mois, et le même montant minimum versé.
        if mensuel["primeActivite"] < minimum:
            mensuel["primeActivite"] = 0.0
        lignes.append(
            {
                k: round(v if k == "ressourcesAide" else 12 * round(v, 2), 2)
                for k, v in mensuel.items()
            }
        )
    return dict(zip(indices, lignes))


def passe(rsa_avant, mois):
    if isinstance(rsa_avant, dict):
        return rsa_avant[mois]
    return 1.0 if rsa_avant else 0.0


def suivre(tbs, builder, foyers, depart, depart_au_rsa, j):
    """Le foyer `j` à partir de juillet, après les revenus et le RSA du foyer `depart`. Montants mensuels."""
    rsa = {m: 1.0 if depart_au_rsa else 0.0 for m in MOIS_AVANT}
    lignes = []
    for mois in MOIS_SUIVIS:
        montants = calculer_aides(tbs, builder, foyers, [j], {j: rsa}, mois_calcul=mois, anciens={j: foyers[depart]})[j]
        rsa[mois] = montants["rsa"] / 12
        lignes.append({"mois": mois, "aideLogement": round(montants["aideLogement"] / 12, 2), "rsa": round(rsa[mois], 2)})
    return lignes


def aides_comparables(s):
    return s["domicileFiscal"] == "Métropole" and not (s.get("enfantsEnResidenceAlternee") or 0)


def parametres_lus(tbs):
    """Les valeurs d'OpenFisca à la date des calculs, pour distinguer un écart de barème d'un écart de formule."""
    p = tbs.get_parameters_at_instant(f"{MOIS_AIDES}-01")
    minima = p.prestations_sociales.solidarite_insertion.minima_sociaux
    familles = p.prestations_sociales.prestations_familiales
    ir = tbs.get_parameters_at_instant(f"{ANNEE_IMPOT}-01-01").impot_revenu
    bareme = ir.bareme_ir_depuis_1945.bareme
    return {
        "impot.seuils": [float(x) for x in bareme.thresholds[1:]],
        "impot.plafondDemiPart": float(ir.calcul_impot_revenu.plaf_qf.plafond_avantages_procures_par_demi_part.general),
        "impot.decoteSeul": float(ir.calcul_impot_revenu.plaf_qf.decote.seuil_celib),
        "impot.decoteCouple": float(ir.calcul_impot_revenu.plaf_qf.decote.seuil_couple),
        "af.bmaf": float(familles.bmaf.bmaf),
        "af.plafond1Base": float(familles.prestations_generales.af.af_cond_ress.plafond_tranche_1_base),
        "rsa.base": float(minima.rsa.rsa_m.montant_de_base_du_rsa),
        "prime.base": float(minima.ppa.pa_m.montant_de_base),
        "smic.horaire": float(p.marche_travail.salaire_minimum.smic.smic_b_horaire),
    }


def main():
    entree = json.load(sys.stdin)
    foyers = entree["foyers"]
    with contextlib.redirect_stdout(sys.stderr):
        from openfisca_core.simulation_builder import SimulationBuilder
        from openfisca_france import CountryTaxBenefitSystem

        tbs = CountryTaxBenefitSystem()
        impots = calculer_impot(tbs, SimulationBuilder, foyers)
        indices = [i for i, s in enumerate(foyers) if aides_comparables(s)]
        # Comme le moteur : on suppose d'abord le foyer bénéficiaire du RSA (revenus d'activité neutralisés pour
        # l'aide au logement) ; s'il ne l'est pas sous cette hypothèse, on recalcule sans.
        avec_activite = {i: foyers[i].get("activite") is not None for i in indices}
        sous_rsa = calculer_aides(tbs, SimulationBuilder, foyers, indices, avec_activite)
        sans_rsa = calculer_aides(tbs, SimulationBuilder, foyers, indices, {i: False for i in indices})
        beneficiaire = {i: avec_activite[i] and sous_rsa[i]["rsa"] > 0 for i in indices}
        aides = {i: dict(sous_rsa[i] if beneficiaire[i] else sans_rsa[i]) for i in indices}
        # Les deux passés possibles : un passé positif et un passé nul ne donnent pas toujours le même RSA.
        for i in indices:
            aides[i]["rsaHistoriquePositif"] = sous_rsa[i]["rsa"] if avec_activite[i] else 0.0
            aides[i]["rsaHistoriqueNul"] = sans_rsa[i]["rsa"]
        suivis = [
            d | {"departAuRsa": beneficiaire[d["depart"]], "mois": suivre(tbs, SimulationBuilder, foyers, d["depart"], beneficiaire[d["depart"]], d["foyer"])}
            for d in entree.get("suivre", [])
        ]
        # Ce que le moteur ne compte pas, selon OpenFisca : un montant annuel par foyer.
        entier = calculer_aides(tbs, SimulationBuilder, foyers, indices, {i: False for i in indices}, neutraliser=False)
        for i in indices:
            aides[i] |= {k: entier[i][k] for k in ("soutienFamilial", "complementFamilial")}
        parametres = parametres_lus(tbs)
    json.dump(
        {
            "versions": {
                "openfisca_france": metadata.version("openfisca-france"),
                "openfisca_core": metadata.version("openfisca-core"),
                "numpy": numpy.__version__,
                "python": ".".join(map(str, sys.version_info[:3])),
            },
            "parametres": parametres,
            "resultats": [{**impots[i], **aides.get(i, {})} for i in range(len(foyers))],
            "suivis": suivis,
        },
        sys.stdout,
        allow_nan=False,
    )


if __name__ == "__main__":
    main()
