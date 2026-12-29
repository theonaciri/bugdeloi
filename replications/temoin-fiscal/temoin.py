#!/usr/bin/env python3
"""Témoin fiscal reproductible (`replications/temoin-fiscal/`).

Couvre :
- `noyau_ir` (`CalculImpôtRevenu@v1` : CGI 193, 194 I/II, 197, 1657 1 bis, revenus 2025)
  en arithmétique rationnelle exacte (`fractions.Fraction`) face aux sorties **live** du
  binaire DGFiP code M protocole v2 (`dgfip-m-presence`, via `run_noyau_m.ts`).
- `assiette_ir` (`replications/ir-assiette/compare.ts --catala --strict`) : lecture de
  l'artefact JSON produit sur la version courante (10 241 foyers, `dgfip-m-presence` v2
  et Catala 1.3.2).

Ne couvre pas l'ensemble de l'impôt sur le revenu. L'inventaire est intégralement calculé
par le programme à partir des artefacts d'exécution ; aucune statistique n'est recopiée
en dur dans un tableau.
"""

from __future__ import annotations

import hashlib
import json
from collections import Counter
from fractions import Fraction
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[2]
C010_DIR = REPO_ROOT / "replications" / "c0.10-dgfip"
ECARTS_PATH = REPO_ROOT / "replications" / "ecarts-fiscaux" / "resultats.json"
SITUATIONS_VALIDES = frozenset({"Célibataire", "Divorcé", "Veuf", "ImpositionCommune"})
DOMICILES_VALIDES = frozenset({"Métropole", "GuadeloupeMartiniqueRéunion", "Guyane", "GuyaneMayotte"})

# Barème et paramètres revenus 2025 (CGI 197, LEGIARTI000053542636@2026-02-21 ; CGI 1657, LEGIARTI000051219510@2025-02-16)
TRANCHES_2025: tuple[tuple[Fraction | None, Fraction], ...] = (
    (Fraction(11600), Fraction(0)),
    (Fraction(29579), Fraction(11, 100)),
    (Fraction(84577), Fraction(30, 100)),
    (Fraction(181917), Fraction(41, 100)),
    (None, Fraction(45, 100)),
)
PLAFOND_DEMI_PART = Fraction(1807)
PLAFOND_PARENT_ISOLE = Fraction(4262)
PLAFOND_VEUF_ENFANT = Fraction(2011)  # CGI 197 I 2, dernier alinéa (LEGIARTI000053542636@2026-02-21)
DECOTE_SEUL = Fraction(897)
DECOTE_COUPLE = Fraction(1483)
DECOTE_TAUX = Fraction(4525, 10000)
SEUIL_RECOUVREMENT = Fraction(61)
REFACTION: dict[str, tuple[Fraction, Fraction]] = {
    "GuadeloupeMartiniqueRéunion": (Fraction(30, 100), Fraction(2450)),
    "Guyane": (Fraction(40, 100), Fraction(4050)),
    "GuyaneMayotte": (Fraction(40, 100), Fraction(4050)),
}
OUTPUT_KEYS = (
    "parts",
    "bareme",
    "plafonnement_et_refaction",
    "decote",
    "cotisation_arrondie",
    "recouvrement",
)


def round_half_up(x: Fraction, scale: int = 1) -> Fraction:
    """Arrondi exact demi vers le haut (`0,50 -> 1`, CGI 1657-1)."""
    scaled = x * scale
    num, den = scaled.numerator, scaled.denominator
    if num >= 0:
        q, r = divmod(num, den)
        if 2 * r >= den:
            q += 1
    else:
        q, r = divmod(-num, den)
        if 2 * r >= den:
            q += 1
        q = -q
    return Fraction(q, scale)


def round_half_even(x: Fraction, scale: int = 1) -> Fraction:
    """Arrondi bancaire (au pair), pour mesurer l'écart face au demi-euro vers le haut."""
    scaled = x * scale
    num, den = scaled.numerator, scaled.denominator
    if num >= 0:
        q, r = divmod(num, den)
        if 2 * r > den or (2 * r == den and (q % 2 == 1)):
            q += 1
    else:
        q, r = divmod(-num, den)
        if 2 * r > den or (2 * r == den and (q % 2 == 1)):
            q += 1
        q = -q
    return Fraction(q, scale)


def r_eur(x: Fraction) -> Fraction:
    return round_half_up(x, 1)


def r_pair(x: Fraction) -> Fraction:
    return round_half_even(x, 1)


def r_cent(x: Fraction) -> Fraction:
    return round_half_up(x, 100)


def fmt_frac(x: Fraction) -> str:
    """Formate une Fraction exactement (entier si dénominateur 1, sinon décimal si exact ou fraction)."""
    if x.denominator == 1:
        return str(x.numerator)
    d = x.denominator
    twos = fives = 0
    while d % 2 == 0:
        d //= 2
        twos += 1
    while d % 5 == 0:
        d //= 5
        fives += 1
    if d == 1:
        places = max(twos, fives)
        scaled = x * (10**places)
        sign = "-" if scaled.numerator < 0 else ""
        digits = str(abs(scaled.numerator)).zfill(places + 1)
        return f"{sign}{digits[:-places]}.{digits[-places:]}"
    return f"{x.numerator}/{x.denominator}"


def calcul_parts(situation: str, nb_enfants: int, vit_seul: bool) -> Fraction:
    """CGI 194 I & II : célibataire/divorcé/veuf/couple, enfants mineurs en charge exclusive uniquement."""
    # CGI 194 I : un veuf ayant des enfants à charge conserve le quotient d'un couple (2 parts de base).
    base = Fraction(2) if (situation == "ImpositionCommune" or (situation == "Veuf" and nb_enfants >= 1)) else Fraction(1)
    if nb_enfants == 0:
        return base
    if nb_enfants == 1:
        extra = Fraction(1, 2)
    elif nb_enfants == 2:
        extra = Fraction(1)
    else:
        extra = Fraction(nb_enfants - 1)
    if vit_seul and situation not in ("ImpositionCommune", "Veuf"):
        extra += Fraction(1, 2)
    return base + extra


def bareme_une_part(rni_par_part: Fraction) -> Fraction:
    total = Fraction(0)
    bas = Fraction(0)
    for haut, taux in TRANCHES_2025:
        if rni_par_part <= bas:
            break
        borne = rni_par_part if haut is None else min(rni_par_part, haut)
        total += (borne - bas) * taux
        if haut is not None:
            bas = haut
    return total


def valider_entree_ir(inp: dict[str, Any]) -> None:
    """Refuse toute entrée hors du périmètre strict de `CalculImpôtRevenu@v1`."""
    if not isinstance(inp, dict):
        raise ValueError("Entrée foyer invalide : dictionnaire requis.")
    rni = inp.get("revenuEuros")
    if isinstance(rni, bool) or not isinstance(rni, int) or rni < 0:
        raise ValueError(f"revenuEuros hors périmètre (entier >= 0 requis) : {rni!r}")
    situation = inp.get("situationFamiliale")
    if situation not in SITUATIONS_VALIDES:
        raise ValueError(f"situationFamiliale hors périmètre : {situation!r}")
    domicile = inp.get("domicileFiscal")
    if domicile not in DOMICILES_VALIDES:
        raise ValueError(f"domicileFiscal hors périmètre : {domicile!r}")
    ages = inp.get("agesEnfants", [])
    if not isinstance(ages, (list, tuple)):
        raise ValueError(f"agesEnfants invalide : {ages!r}")
    if len(ages) > 8:
        raise ValueError(f"Plus de 8 enfants mineurs hors périmètre DGFiP : {len(ages)}")
    for age in ages:
        if isinstance(age, bool) or not isinstance(age, int) or age < 0 or age >= 18:
            raise ValueError(f"Âge d'enfant hors périmètre (mineur 0..17 requis) : {age!r}")
    if "chargeExclusive" in inp and inp["chargeExclusive"] is not True:
        raise ValueError(f"Charge non exclusive hors périmètre : {inp['chargeExclusive']!r}")
    if situation in ("Célibataire", "Divorcé") and len(ages) >= 1:
        if "appreciationVitSeul" not in inp or not isinstance(inp["appreciationVitSeul"], bool):
            raise ValueError(
                "appreciationVitSeul (booléen explicite) requis pour un célibataire ou divorcé avec enfant."
            )
    elif "appreciationVitSeul" in inp and not isinstance(inp["appreciationVitSeul"], bool):
        raise ValueError(f"appreciationVitSeul invalide : {inp['appreciationVitSeul']!r}")


def calculer_ir_2025(inp: dict[str, Any], mode_arrondi: str = "cgi_1657_etapes") -> dict[str, Fraction]:
    """Calcule l'impôt dans le périmètre `CalculImpôtRevenu@v1` en rationnels exacts."""
    valider_entree_ir(inp)
    rni = Fraction(inp["revenuEuros"])
    situation = inp["situationFamiliale"]
    nb_enfants = len(inp.get("agesEnfants", []))
    domicile = inp["domicileFiscal"]
    vit_seul = bool(inp.get("appreciationVitSeul", False))

    parts = calcul_parts(situation, nb_enfants, vit_seul)
    base_parts = Fraction(2) if situation == "ImpositionCommune" else Fraction(1)
    veuf_avec_enfants = situation == "Veuf" and nb_enfants >= 1
    b_part = bareme_une_part(rni / parts)
    b_base = bareme_une_part(rni / base_parts)

    arr = r_pair if mode_arrondi == "cgi_1657_etapes_pair" else r_eur

    if mode_arrondi == "arrondi_centime_par_part":
        bareme = r_cent(b_part) * parts
        bareme_ref = r_cent(b_base) * base_parts
    elif mode_arrondi in ("cgi_1657_etapes", "cgi_1657_etapes_pair"):
        bareme = arr(b_part * parts)
        bareme_ref = arr(b_base * base_parts)
    elif mode_arrondi == "sans_arrondi_intermediaire":
        bareme = b_part * parts
        bareme_ref = b_base * base_parts
    else:
        raise ValueError(f"Mode d'arrondi inconnu : {mode_arrondi!r}")

    # Plafonnement QF (CGI 197 I 2, alinéas 1 et dernier)
    if parts > base_parts:
        demi_parts = (parts - base_parts) * 2
        if vit_seul and situation not in ("ImpositionCommune", "Veuf") and nb_enfants >= 1:
            plafond = PLAFOND_PARENT_ISOLE + (demi_parts - 2) * PLAFOND_DEMI_PART
        else:
            plafond = demi_parts * PLAFOND_DEMI_PART
        if veuf_avec_enfants:
            plafond += PLAFOND_VEUF_ENFANT
        impot_qf = max(bareme, bareme_ref - plafond)
    else:
        impot_qf = bareme

    # Réfaction outre-mer (CGI 197 I 3)
    apres_ref = impot_qf
    if domicile in REFACTION:
        taux_ref, plaf_ref = REFACTION[domicile]
        if mode_arrondi in ("cgi_1657_etapes", "cgi_1657_etapes_pair"):
            ref = min(plaf_ref, arr(impot_qf * taux_ref))
        elif mode_arrondi == "arrondi_centime_par_part":
            ref = min(plaf_ref, r_cent(impot_qf * taux_ref))
        else:
            ref = min(plaf_ref, impot_qf * taux_ref)
        apres_ref = impot_qf - ref

    # Décote (CGI 197 I 4 a), plafonnée à l'impôt qu'elle réduit (`apres_ref`).
    fixe = DECOTE_COUPLE if situation == "ImpositionCommune" else DECOTE_SEUL
    decote_brute = max(Fraction(0), fixe - DECOTE_TAUX * apres_ref)
    if mode_arrondi in ("cgi_1657_etapes", "cgi_1657_etapes_pair"):
        decote = min(apres_ref, arr(decote_brute))
        cotisation = max(Fraction(0), apres_ref - decote)
    elif mode_arrondi == "arrondi_centime_par_part":
        decote = min(apres_ref, r_cent(decote_brute))
        cotisation = r_eur(max(Fraction(0), apres_ref - decote))
    else:
        decote = min(apres_ref, decote_brute)
        cotisation = max(Fraction(0), apres_ref - decote)

    recouvrement = Fraction(0) if cotisation < SEUIL_RECOUVREMENT else cotisation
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
        data = json.loads(raw)
        data["_file"] = str(p.relative_to(REPO_ROOT))
        data["_file_sha256"] = hashlib.sha256(raw).hexdigest()
        certs.append(data)
    return certs


def charger_assiette_historique_v1(ecarts_path: Path = ECARTS_PATH) -> dict[str, Any] | None:
    """Lit le relevé historique v1 (`replications/ecarts-fiscaux/resultats.json`) sans confondre déterminés et indéterminés."""
    if not ecarts_path.is_file():
        return None
    raw = json.loads(ecarts_path.read_text(encoding="utf-8"))
    hyp = raw.get("assiette", {}).get("hypothesesM")
    if not isinstance(hyp, dict):
        return None
    return {
        "source": str(ecarts_path.relative_to(REPO_ROOT)) if ecarts_path.is_relative_to(REPO_ROOT) else str(ecarts_path),
        "protocole": "historique-v1 (0 vs NA confondus avant #1706)",
        "foyers": hyp.get("foyers"),
        "determines": hyp.get("determines"),
        "indetermines": hyp.get("indetermines"),
        "diagnostics_totaux": hyp.get("diagnostics"),
        "ecarts_par_sortie": hyp.get("ecartsParSortie"),
    }


def comparer_noyau_live(noyau_data: dict[str, Any]) -> dict[str, Any]:
    """Compare le calcul exact en Fraction aux sorties live `dgfip-m-presence` v2."""
    foyers = noyau_data["foyers"]
    modes = (
        "cgi_1657_etapes",
        "cgi_1657_etapes_pair",
        "sans_arrondi_intermediaire",
        "arrondi_centime_par_part",
    )
    ecarts_par_mode: dict[str, int] = {m: 0 for m in modes}
    ecarts_par_sortie_etapes: Counter[str] = Counter()
    absentes_m: Counter[str] = Counter()
    exemples_ecarts_etapes: list[dict[str, Any]] = []
    exemples_pair_vs_half_up: list[dict[str, Any]] = []

    for row in foyers:
        inp = row["input"]
        m_out = row["m"]
        for k in OUTPUT_KEYS:
            if m_out.get(k) is None:
                absentes_m[k] += 1

        res_by_mode = {m: calculer_ir_2025(inp, m) for m in modes}
        if res_by_mode["cgi_1657_etapes"] != res_by_mode["cgi_1657_etapes_pair"] and len(exemples_pair_vs_half_up) < 5:
            exemples_pair_vs_half_up.append(
                {
                    "id": row["id"],
                    "revenuEuros": inp["revenuEuros"],
                    "half_up": {k: fmt_frac(v) for k, v in res_by_mode["cgi_1657_etapes"].items()},
                    "half_even": {k: fmt_frac(v) for k, v in res_by_mode["cgi_1657_etapes_pair"].items()},
                    "dgfip_m": m_out,
                }
            )

        for mode in modes:
            res = res_by_mode[mode]
            diff_keys = [
                k
                for k in OUTPUT_KEYS
                if m_out.get(k) is None or res[k] != Fraction(str(m_out[k]))
            ]
            if diff_keys:
                ecarts_par_mode[mode] += 1
                if mode == "cgi_1657_etapes":
                    for k in diff_keys:
                        ecarts_par_sortie_etapes[k] += 1
                    if len(exemples_ecarts_etapes) < 10:
                        exemples_ecarts_etapes.append(
                            {
                                "id": row["id"],
                                "input": inp,
                                "diff_keys": diff_keys,
                                "fraction": {k: fmt_frac(res[k]) for k in OUTPUT_KEYS},
                                "dgfip_m": m_out,
                            }
                        )

    return {
        "protocol": noyau_data.get("protocol"),
        "arch": noyau_data.get("arch"),
        "binary_sha256": noyau_data.get("binarySha256"),
        "period": noyau_data.get("period"),
        "seed": noyau_data.get("seed"),
        "total_foyers": len(foyers),
        "sorties_m_non_definies": dict(absentes_m),
        "ecarts_par_mode_vs_dgfip_m": ecarts_par_mode,
        "ecarts_par_sortie_cgi_1657_etapes": dict(ecarts_par_sortie_etapes),
        "exemples_ecarts_cgi_1657_etapes": exemples_ecarts_etapes,
        "exemples_half_up_vs_half_even": exemples_pair_vs_half_up,
    }


def resumer_assiette_live(assiette_data: dict[str, Any]) -> dict[str, Any]:
    """Agrège mécaniquement la sortie de `replications/ir-assiette/compare.ts`."""
    stats = assiette_data.get("stats", {})
    diagnostic_stats = assiette_data.get("diagnosticStats", {})
    foyers = int(assiette_data["foyers"])
    non_identiques = foyers - int(stats.get("identique", 0))
    return {
        "mapping_version": assiette_data.get("mappingVersion"),
        "revision": assiette_data.get("revision"),
        "mlang_presence_lock": assiette_data.get("mlangPresenceLock"),
        "catala_sources": assiette_data.get("catalaSources"),
        "total_foyers": foyers,
        "stats_exclusives": stats,
        "diagnostic_stats": diagnostic_stats,
        "ecarts_bruts_par_sortie": assiette_data.get("ecartsParSortie"),
        "non_identiques_a_reference_exacte": non_identiques,
        "catala": assiette_data.get("catala"),
        "indetermines_m": int(stats.get("indéterminé", 0)),
    }


def comparer_c010_consignes() -> dict[str, Any]:
    """Compare aussi les 6 foyers (a/b) des 3 certificats historiques C0.10 (Catala pré-#283 et OpenFisca consignés)."""
    certs = charger_certificats_c010()
    ecarts_etapes = 0
    ecarts_openfisca = 0
    ecarts_catala_pre283 = 0
    cas = []
    for c in certs:
        for side in ("a", "b"):
            inp = c["evidence"][f"inputs_{side}"]
            outs = c["evidence"][f"outputs_{side}"]
            res = calculer_ir_2025(inp, "cgi_1657_etapes")
            if any(res[k] != Fraction(str(outs[k]["dgfip_m"])) for k in OUTPUT_KEYS):
                ecarts_etapes += 1
            if outs["recouvrement"].get("openfisca") != outs["recouvrement"]["dgfip_m"]:
                ecarts_openfisca += 1
            if outs["recouvrement"].get("catala") != outs["recouvrement"]["dgfip_m"]:
                ecarts_catala_pre283 += 1
            cas.append(
                {
                    "cert_id": c["id"],
                    "side": side,
                    "foyer": inp["id"],
                    "fraction_cgi_1657_etapes": {k: fmt_frac(res[k]) for k in OUTPUT_KEYS},
                    "dgfip_m_consigne": {k: outs[k]["dgfip_m"] for k in OUTPUT_KEYS},
                    "openfisca_consigne_recouvrement": outs["recouvrement"].get("openfisca"),
                    "catala_pre283_consigne_recouvrement": outs["recouvrement"].get("catala"),
                }
            )
    return {
        "total_foyers": len(cas),
        "ecarts_fraction_vs_dgfip_m_consigne": ecarts_etapes,
        "ecarts_openfisca_recouvrement": ecarts_openfisca,
        "ecarts_catala_pre283_recouvrement": ecarts_catala_pre283,
        "cas": cas,
    }


def construire_inventaire(
    noyau_live: dict[str, Any] | None,
    assiette_live: dict[str, Any] | None,
    c010: dict[str, Any],
) -> dict[str, list[dict[str, Any]]]:
    """Construit l'inventaire par scope, millésime et arrondi uniquement depuis les mesures."""
    par_scope: list[dict[str, Any]] = []
    if noyau_live is not None:
        n_div = noyau_live["ecarts_par_mode_vs_dgfip_m"]["cgi_1657_etapes"]
        n_abs = sum(noyau_live["sorties_m_non_definies"].values())
        par_scope.append(
            {
                "scope": "noyau_ir (CalculImpôtRevenu@v1 : CGI 193, 194 I/II, 197, 1657 1 bis)",
                "nature": "divergence" if n_div > 0 else "couvert_et_compare",
                "mesures": {
                    "foyers": noyau_live["total_foyers"],
                    "ecarts_fraction_etapes_vs_m": n_div,
                    "sorties_m_non_definies": n_abs,
                },
            }
        )
    else:
        par_scope.append(
            {
                "scope": "noyau_ir (live dgfip-m-presence)",
                "nature": "donnee_manquante",
                "mesures": {"raison": "artefact noyau_ir live non fourni"},
            }
        )

    if assiette_live is not None:
        a_stats = assiette_live["stats_exclusives"]
        par_scope.append(
            {
                "scope": "assiette_ir (CGI 158, 196 B, 157 bis) + CGI 83",
                "nature": "divergence" if assiette_live["non_identiques_a_reference_exacte"] > 0 else "couvert_et_compare",
                "mesures": {
                    "foyers": assiette_live["total_foyers"],
                    "identiques_reference_exacte": int(a_stats.get("identique", 0)),
                    "non_identiques_reference_exacte": assiette_live["non_identiques_a_reference_exacte"],
                    "stats_exclusives": a_stats,
                    "indetermines_m_protocole_v2": assiette_live["indetermines_m"],
                    "catala_ecarts_contrat": (assiette_live.get("catala") or {}).get("ecartsContrat"),
                    "catala_ecarts_m": (assiette_live.get("catala") or {}).get("ecartsM"),
                },
            }
        )
    else:
        par_scope.append(
            {
                "scope": "assiette_ir (live dgfip-m-presence + Catala)",
                "nature": "donnee_manquante",
                "mesures": {"raison": "artefact ir-assiette live non fourni"},
            }
        )

    par_scope.append(
        {
            "scope": "hors_perimetre_ir (résidence alternée 194, art. 195, rattachements 196 B/196 A bis, quarts de part, réductions/crédits 197 I 5, seuil 12 € 1657 2, CHR 223 sexies)",
            "nature": "donnee_manquante",
            "mesures": {"foyers_compares": 0},
        }
    )

    par_millesime: list[dict[str, Any]] = [
        {
            "millesime": "revenus 2025 (liquidation 2026)",
            "nature": "couvert_et_compare" if (noyau_live or assiette_live) else "donnee_manquante",
            "mesures": {
                "noyau_live_foyers": noyau_live["total_foyers"] if noyau_live else 0,
                "assiette_live_foyers": assiette_live["total_foyers"] if assiette_live else 0,
            },
        },
        {
            "millesime": "revenus 2024 (liquidation 2025)",
            "nature": "donnee_manquante",
            "mesures": {"foyers_compares": 0},
        },
        {
            "millesime": "revenus 2026 (liquidation 2027)",
            "nature": "donnee_manquante",
            "mesures": {"foyers_compares": 0},
        },
    ]

    par_arrondi: list[dict[str, Any]] = []
    if noyau_live is not None:
        modes = noyau_live["ecarts_par_mode_vs_dgfip_m"]
        par_arrondi.extend(
            [
                {
                    "point": "noyau_ir : cgi_1657_etapes (half-up) vs dgfip_m",
                    "nature": "divergence" if modes["cgi_1657_etapes"] > 0 else "concordance",
                    "mesures": {"ecarts": modes["cgi_1657_etapes"], "foyers": noyau_live["total_foyers"]},
                },
                {
                    "point": "noyau_ir : cgi_1657_etapes_pair (half-even) vs dgfip_m",
                    "nature": "divergence" if modes["cgi_1657_etapes_pair"] > 0 else "concordance",
                    "mesures": {"ecarts": modes["cgi_1657_etapes_pair"], "foyers": noyau_live["total_foyers"]},
                },
                {
                    "point": "noyau_ir : sans_arrondi_intermediaire vs dgfip_m",
                    "nature": "divergence" if modes["sans_arrondi_intermediaire"] > 0 else "concordance",
                    "mesures": {"ecarts": modes["sans_arrondi_intermediaire"], "foyers": noyau_live["total_foyers"]},
                },
                {
                    "point": "noyau_ir : arrondi_centime_par_part vs dgfip_m",
                    "nature": "divergence" if modes["arrondi_centime_par_part"] > 0 else "concordance",
                    "mesures": {"ecarts": modes["arrondi_centime_par_part"], "foyers": noyau_live["total_foyers"]},
                },
            ]
        )
    if assiette_live is not None:
        a_stats = assiette_live["stats_exclusives"]
        for k in ("arrondi", "arrondi_par_personne", "frais", "imputation", "cumul", "résidu"):
            n = int(a_stats.get(k, 0))
            if n > 0 or k in ("arrondi", "frais", "imputation", "cumul", "résidu"):
                par_arrondi.append(
                    {
                        "point": f"assiette_ir : classe {k}",
                        "nature": "divergence" if n > 0 else "concordance",
                        "mesures": {"foyers": n, "total": assiette_live["total_foyers"]},
                    }
                )
    par_arrondi.extend(
        [
            {
                "point": "c0.10_consigne : openfisca vs dgfip_m (recouvrement)",
                "nature": "divergence" if c010["ecarts_openfisca_recouvrement"] > 0 else "concordance",
                "mesures": {"ecarts": c010["ecarts_openfisca_recouvrement"], "foyers": c010["total_foyers"]},
            },
            {
                "point": "c0.10_consigne : catala pré-#283 vs dgfip_m (recouvrement)",
                "nature": "divergence" if c010["ecarts_catala_pre283_recouvrement"] > 0 else "concordance",
                "mesures": {"ecarts": c010["ecarts_catala_pre283_recouvrement"], "foyers": c010["total_foyers"]},
            },
            {
                "point": "revenu net imposable en centimes (CGI 193)",
                "nature": "donnee_manquante",
                "mesures": {"raison": "mapping M limité aux euros entiers"},
            },
        ]
    )

    return {
        "par_scope": par_scope,
        "par_millesime": par_millesime,
        "par_arrondi": par_arrondi,
    }


def executer_temoin(
    noyau_m_path: Path | None = None,
    ir_assiette_path: Path | None = None,
) -> dict[str, Any]:
    noyau_live = None
    if noyau_m_path is not None:
        noyau_live = comparer_noyau_live(json.loads(noyau_m_path.read_text()))
    assiette_live = None
    if ir_assiette_path is not None:
        assiette_live = resumer_assiette_live(json.loads(ir_assiette_path.read_text()))
    c010 = comparer_c010_consignes()
    assiette_v1 = charger_assiette_historique_v1()
    inventaire = construire_inventaire(noyau_live, assiette_live, c010)
    return {
        "note": "Un compte, pas une probabilité. Périmètre restreint : noyau_ir (CalculImpôtRevenu@v1) et assiette_ir (CGI 83/158/196 B/157 bis), revenus 2025. Arithmétique rationnelle exacte (fractions.Fraction).",
        "noyau_live_dgfip_m_v2": noyau_live,
        "assiette_live_dgfip_m_v2": assiette_live,
        "assiette_historique_v1": assiette_v1,
        "c010_certificats_consignes": c010,
        "inventaire": inventaire,
    }


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description="Calcule l'inventaire fiscal à partir des sorties live Mlang v2.")
    parser.add_argument("--noyau-m", type=Path, default=None, help="JSON produit par run_noyau_m.ts")
    parser.add_argument("--ir-assiette", type=Path, default=None, help="JSON produit par replications/ir-assiette/compare.ts")
    args = parser.parse_args()
    print(json.dumps(executer_temoin(args.noyau_m, args.ir_assiette), ensure_ascii=False, indent=2))
