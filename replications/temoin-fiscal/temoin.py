#!/usr/bin/env python3
"""Témoin fiscal reproductible (périmètre `CalculImpôtRevenu@v1` / `noyau_ir` uniquement).

Compare un calcul indépendant en `Decimal` (CGI 193, 194, 197, 1657, revenus 2025)
aux sorties déjà consignées du code M de la DGFiP (`replications/c0.10-dgfip/certificates/`)
et dresse l'inventaire des écarts par périmètre (scope), millésime et arrondi,
en séparant explicitement donnée manquante et divergence.

Ce script n'exécute pas le code M (l'image `localhost/bugdeloi-mlang-build:2025`
est absente localement) et ne couvre pas l'ensemble de l'impôt sur le revenu.
"""

from __future__ import annotations

import hashlib
import json
from decimal import ROUND_HALF_EVEN, ROUND_HALF_UP, Decimal
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
C010_DIR = REPO_ROOT / "replications" / "c0.10-dgfip"
ECARTS_PATH = REPO_ROOT / "replications" / "ecarts-fiscaux" / "resultats.json"

# Barème et paramètres revenus 2025 (CGI 197, LEGIARTI000053542636@2026-02-21 ; CGI 1657, LEGIARTI000051219510@2025-02-16)
TRANCHES_2025 = (
    (Decimal("11600"), Decimal("0.00")),
    (Decimal("29579"), Decimal("0.11")),
    (Decimal("84577"), Decimal("0.30")),
    (Decimal("181917"), Decimal("0.41")),
    (None, Decimal("0.45")),
)
PLAFOND_DEMI_PART = Decimal("1807")
PLAFOND_PARENT_ISOLE = Decimal("4262")
DECOTE_SEUL = Decimal("897")
DECOTE_COUPLE = Decimal("1483")
DECOTE_TAUX = Decimal("0.4525")
SEUIL_RECOUVREMENT = Decimal("61")
REFACTION = {
    "GuadeloupeMartiniqueRéunion": (Decimal("0.30"), Decimal("2450")),
    "Guyane": (Decimal("0.40"), Decimal("4050")),
}


def r_eur(x: Decimal) -> Decimal:
    """Arrondi CGI 1657-1 : euro le plus proche, 0,50 compté pour 1."""
    return x.quantize(Decimal("1"), rounding=ROUND_HALF_UP)


def r_pair(x: Decimal) -> Decimal:
    """Arrondi bancaire (au pair) utilisé historiquement par OpenFisca."""
    return x.quantize(Decimal("1"), rounding=ROUND_HALF_EVEN)


def r_cent(x: Decimal) -> Decimal:
    return x.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def calcul_parts(situation: str, nb_enfants: int, vit_seul: bool) -> Decimal:
    """CGI 194 I & II : célibataire/couple, enfants mineurs en charge exclusive uniquement."""
    base = Decimal("2") if situation == "ImpositionCommune" else Decimal("1")
    if nb_enfants == 0:
        return base
    if nb_enfants == 1:
        extra = Decimal("0.5")
    elif nb_enfants == 2:
        extra = Decimal("1")
    else:
        extra = Decimal(nb_enfants - 1)
    if vit_seul and situation != "ImpositionCommune":
        extra += Decimal("0.5")
    return base + extra


def bareme_une_part(rni_par_part: Decimal) -> Decimal:
    total = Decimal("0")
    bas = Decimal("0")
    for haut, taux in TRANCHES_2025:
        if rni_par_part <= bas:
            break
        borne = rni_par_part if haut is None else min(rni_par_part, haut)
        total += (borne - bas) * taux
        if haut is not None:
            bas = haut
    return total


def calculer_ir_2025(inp: dict[str, Any], mode_arrondi: str = "cgi_1657_etapes") -> dict[str, Decimal]:
    """Calcule l'impôt dans le périmètre restreint `CalculImpôtRevenu@v1` selon 3 modes d'arrondi."""
    rni = Decimal(str(inp["revenuEuros"]))
    situation = inp["situationFamiliale"]
    nb_enfants = len(inp.get("agesEnfants", []))
    domicile = inp["domicileFiscal"]
    vit_seul = bool(inp.get("appreciationVitSeul", False))

    parts = calcul_parts(situation, nb_enfants, vit_seul)
    base_parts = Decimal("2") if situation == "ImpositionCommune" else Decimal("1")
    qf = rni / parts
    b_part = bareme_une_part(qf)
    b_base = bareme_une_part(rni / base_parts)

    if mode_arrondi == "arrondi_centime_par_part":
        bareme = r_cent(b_part) * parts
        bareme_ref = r_cent(b_base) * base_parts
    elif mode_arrondi == "cgi_1657_etapes":
        bareme = r_eur(b_part * parts)
        bareme_ref = r_eur(b_base * base_parts)
    elif mode_arrondi == "sans_arrondi_intermediaire":
        bareme = b_part * parts
        bareme_ref = b_base * base_parts
    else:
        raise ValueError(f"Mode d'arrondi inconnu : {mode_arrondi!r}")

    # Plafonnement QF (CGI 197 I 2)
    if parts > base_parts:
        demi_parts = (parts - base_parts) * Decimal("2")
        if vit_seul and situation != "ImpositionCommune" and nb_enfants >= 1:
            plafond = PLAFOND_PARENT_ISOLE + (demi_parts - Decimal("2")) * PLAFOND_DEMI_PART
        else:
            plafond = demi_parts * PLAFOND_DEMI_PART
        impot_qf = max(bareme, bareme_ref - plafond)
    else:
        impot_qf = bareme

    # Réfaction outre-mer (CGI 197 I 3)
    apres_ref = impot_qf
    if domicile in REFACTION:
        taux_ref, plaf_ref = REFACTION[domicile]
        if mode_arrondi == "cgi_1657_etapes":
            ref = min(plaf_ref, r_eur(impot_qf * taux_ref))
            apres_ref = impot_qf - ref
        elif mode_arrondi == "arrondi_centime_par_part":
            ref = min(plaf_ref, r_cent(impot_qf * taux_ref))
            apres_ref = impot_qf - ref
        else:
            ref = min(plaf_ref, impot_qf * taux_ref)
            apres_ref = impot_qf - ref

    # Décote (CGI 197 I 4 a)
    fixe = DECOTE_COUPLE if situation == "ImpositionCommune" else DECOTE_SEUL
    if mode_arrondi == "cgi_1657_etapes":
        decote = r_eur(max(Decimal("0"), fixe - DECOTE_TAUX * apres_ref))
        cotisation = max(Decimal("0"), apres_ref - decote)
    elif mode_arrondi == "arrondi_centime_par_part":
        decote = r_cent(max(Decimal("0"), fixe - DECOTE_TAUX * apres_ref))
        cotisation = r_eur(max(Decimal("0"), apres_ref - decote))
    else:
        decote = max(Decimal("0"), fixe - DECOTE_TAUX * apres_ref)
        cotisation = r_eur(max(Decimal("0"), apres_ref - decote))

    recouvrement = Decimal("0") if cotisation < SEUIL_RECOUVREMENT else cotisation
    return {
        "parts": parts,
        "bareme": bareme,
        "plafonnement_et_refaction": apres_ref,
        "decote": decote,
        "cotisation_arrondie": cotisation,
        "recouvrement": recouvrement,
    }


def charger_certificats_c010() -> list[dict[str, Any]]:
    certs = []
    for p in sorted((C010_DIR / "certificates").glob("C10-*.json")):
        raw = p.read_bytes()
        data = json.loads(raw.decode("utf-8"))
        data["_file"] = str(p.relative_to(REPO_ROOT))
        data["_file_sha256"] = hashlib.sha256(raw).hexdigest()
        certs.append(data)
    return certs


def executer_temoin() -> dict[str, Any]:
    certs = charger_certificats_c010()
    diff10k = json.loads((C010_DIR / "differential-10k.json").read_text(encoding="utf-8"))
    ecarts = json.loads(ECARTS_PATH.read_text(encoding="utf-8")) if ECARTS_PATH.is_file() else {}

    cas_c010: list[dict[str, Any]] = []
    concordance_m_etapes = 0
    total_foyers = 0
    ecarts_par_mode: dict[str, int] = {
        "cgi_1657_etapes": 0,
        "sans_arrondi_intermediaire": 0,
        "arrondi_centime_par_part": 0,
    }
    ecarts_m_vs_openfisca = 0
    ecarts_m_vs_catala_pre283 = 0

    for c in certs:
        for slot in ("a", "b"):
            total_foyers += 1
            inp = c["evidence"][f"inputs_{slot}"]
            out = c["evidence"][f"outputs_{slot}"]
            m_rec = Decimal(str(out["recouvrement"]["dgfip_m"]))
            of_rec = Decimal(str(out["recouvrement"]["openfisca"]))
            cat_rec = Decimal(str(out["recouvrement"]["catala"]))
            if of_rec != m_rec:
                ecarts_m_vs_openfisca += 1
            if cat_rec != m_rec:
                ecarts_m_vs_catala_pre283 += 1

            modes: dict[str, dict[str, str]] = {}
            for mode in ecarts_par_mode:
                res = calculer_ir_2025(inp, mode)
                ok_m = all(
                    res[k] == Decimal(str(out[k]["dgfip_m"]))
                    for k in ("parts", "bareme", "plafonnement_et_refaction", "decote", "cotisation_arrondie", "recouvrement")
                )
                if not ok_m:
                    ecarts_par_mode[mode] += 1
                modes[mode] = {
                    k: str(v) for k, v in res.items()
                }
                modes[mode]["egale_dgfip_m_toutes_etapes"] = str(ok_m)
            if modes["cgi_1657_etapes"]["egale_dgfip_m_toutes_etapes"] == "True":
                concordance_m_etapes += 1
            cas_c010.append(
                {
                    "certificat": c["id"],
                    "foyer": inp["id"],
                    "revenu_euros": inp["revenuEuros"],
                    "domicile": inp["domicileFiscal"],
                    "dgfip_m_consigne": {k: out[k]["dgfip_m"] for k in ("parts", "bareme", "plafonnement_et_refaction", "decote", "cotisation_arrondie", "recouvrement")},
                    "openfisca_consigne": {k: out[k]["openfisca"] for k in ("parts", "bareme", "plafonnement_et_refaction", "decote", "cotisation_arrondie", "recouvrement")},
                    "catala_pre283_consigne": {k: out[k]["catala"] for k in ("parts", "bareme", "plafonnement_et_refaction", "decote", "cotisation_arrondie", "recouvrement")},
                    "decimal_modes": modes,
                }
            )

    inventaire = {
        "par_scope": [
            {"scope": "noyau_ir (CalculImpôtRevenu@v1 : CGI 193, 194 I/II, 197, 1657 1 bis)", "nature": "couvert_et_compare", "detail": "0 écart hors tolérance sur 12 000 foyers (C0.10 après #283) ; 6/6 foyers C10-* reproduits à l'identique en Decimal (cgi_1657_etapes)."},
            {"scope": "assiette_ir (CGI 158, 196 B, 157 bis) + CGI 83", "nature": "divergence", "detail": "Relevé du 23/12/2026 : 8 505 diagnostics divergents / 10 240 (arrondis E11, frais réels E12, imputation E13) ; non rejoué sur la version courante."},
            {"scope": "pont C vers code M (sortie nulle vs absente, E14)", "nature": "donnee_manquante", "detail": "Un zéro de M ne se distingue pas d'une sortie absente ; empêche le mode --strict sur l'assiette."},
            {"scope": "résidence alternée (194 I a-c, II), art. 195, rattachements (196 B, 196 A bis), imposition distincte (6, 4), changement en cours d'année (196 bis), quarts de part, réductions/crédits (197 I 5), seuil 12 € (1657, 2), CHR (223 sexies)", "nature": "donnee_manquante", "detail": "Hors périmètre actuel de noyau_ir et non comparé au code M."},
        ],
        "par_millesime": [
            {"millesime": "revenus 2025 (liquidation 2026)", "nature": "couvert_et_compare", "detail": "Code M adc9c5a1… épinglé (période 2025) et CGI 197 LEGIARTI000053542636@2026-02-21."},
            {"millesime": "revenus 2024 (liquidation 2025)", "nature": "donnee_manquante", "detail": "Aucune comparaison face au code M 2024 (seuils distincts : 11 497 €, 29 315 €, etc.)."},
            {"millesime": "revenus 2026 (liquidation 2027)", "nature": "donnee_manquante", "detail": "Code M 2026 non épinglé ; la note LEGI de LEGIARTI000053542636 s'applique à « 2025 et des années suivantes » tant qu'aucune loi ne la remplace."},
        ],
        "par_arrondi": [
            {"point": "barème par part / cotisation brute (E1, C10-68d2cfda5188)", "nature": "divergence", "detail": "Pré-#283 Catala arrondissait par part au centime (3 318 € vs 3 317 € M). Corrigé par #283."},
            {"point": "décote avant/après arrondi de l'impôt brut (E1, C10-a69680bd0afd)", "nature": "divergence", "detail": "Pré-#283 Catala calculait la décote sur 659,24 € non arrondi (61 € vs 0 € M). Corrigé par #283."},
            {"point": "réfaction outre-mer (E6, C10-f283a2e6bd44)", "nature": "divergence", "detail": "OpenFisca n'arrondit ni la cotisation ni la réfaction (1 113 € vs 1 115 € M à 29 579 €). M et Decimal cgi_1657_etapes concordent."},
            {"point": "demi-euro (0,50 €) : half-up vs pair (E5)", "nature": "divergence", "detail": "CGI 1657-1 compte 0,50 pour 1 ; OpenFisca arrondit au pair (8 sorties / 4 foyers sur 1 794)."},
            {"point": "précision de mesure bareme & plafonnement_et_refaction (E10)", "nature": "precision_mesure", "detail": "9 814 et 9 817 écarts <= 0,50 € sur 12 000 foyers (Catala au centime, M à l'euro) ; 0 écart après arrondi."},
            {"point": "revenu net imposable en centimes (CGI 193, E9)", "nature": "donnee_manquante", "detail": "Le différentiel C0.10 de 12 000 foyers ne teste que des RNI en euros entiers."},
            {"point": "image Podman code M (localhost/bugdeloi-mlang-build:2025)", "nature": "donnee_manquante", "detail": "Absente localement : les sorties M ici comparées sont celles déjà consignées dans le dépôt."},
        ],
    }

    return {
        "note": "Un compte, pas une probabilité. Le code M n'a pas été exécuté localement (image Mlang absente).",
        "sources": {
            "differential_10k_total": diff10k["totalCases"],
            "differential_10k_divergences": diff10k["divergences"],
            "differential_10k_dgfip_commit": diff10k["versions"]["dgfip_m_commit"],
            "differential_10k_period": diff10k["versions"]["dgfip_m_period"],
            "c09_courant_divergence_simulateur": ecarts.get("noyau", {}).get("c09Courant", {}).get("divergence_simulateur"),
            "certificats": [{"id": c["id"], "file": c["_file"], "sha256": c["_file_sha256"]} for c in certs],
        },
        "temoin_6_foyers": {
            "total_foyers": total_foyers,
            "concordance_decimal_cgi_1657_etapes_vs_dgfip_m": concordance_m_etapes,
            "ecarts_par_mode_decimal_vs_dgfip_m": ecarts_par_mode,
            "ecarts_recouvrement_openfisca_vs_dgfip_m": ecarts_m_vs_openfisca,
            "ecarts_recouvrement_catala_pre283_vs_dgfip_m": ecarts_m_vs_catala_pre283,
            "cas": cas_c010,
        },
        "inventaire": inventaire,
    }


if __name__ == "__main__":
    print(json.dumps(executer_temoin(), ensure_ascii=False, indent=2))
