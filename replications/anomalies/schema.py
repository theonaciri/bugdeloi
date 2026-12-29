#!/usr/bin/env python3
"""Validation commune (sans nouvelle dépendance) des dossiers `replications/anomalies/<id>/dossier.yaml`."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path
from typing import Any

import yaml

SCHEMA_ID = "bugdeloi/anomalie-dossier@1"
CONCLUSIONS_VALIDES = {"reproduit", "réfuté", "indéterminé"}
SHA256_RE = re.compile(r"^[0-9a-f]{64}$")
LEGIARTI_RE = re.compile(r"^LEGIARTI\d{12}$")
FINDING_ID_RE = re.compile(r"^F-\d{4}-\d+$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
STAMP_RE = re.compile(r"^\d{8}-\d{6}$")

REQUIRED_TOP_KEYS = (
    "schema",
    "id",
    "type",
    "verification",
    "detecteur",
    "famille_agent",
    "modele_agent",
    "date_examen",
    "sources_officielles",
    "citations_exactes",
    "dates_effet",
    "faits_du_cas",
    "rejeu_detecteur_existant",
    "resultat_obtenu",
    "resultat_attendu",
    "source_resultat_attendu",
    "commande_rejeu",
    "conclusion",
    "motif_conclusion",
    "distinction_juridique",
    "ce_que_cela_change_concretement",
    "claim_publie",
    "preuve_sha256",
    "snapshot_up_to_stamp",
    "objections_essayees",
    "limites",
)


def _require_non_empty_str(obj: dict[str, Any], key: str, ctx: str, errors: list[str]) -> None:
    val = obj.get(key)
    if not isinstance(val, str) or not val.strip():
        errors.append(f"{ctx}.{key} : chaîne non vide requise.")


def _require_sha256(obj: dict[str, Any], key: str, ctx: str, errors: list[str]) -> None:
    val = obj.get(key)
    if not isinstance(val, str) or not SHA256_RE.match(val):
        errors.append(f"{ctx}.{key} : empreinte SHA-256 hexadécimale (64 car.) requise.")


def load_dossier(path: Path) -> dict[str, Any]:
    data = yaml.safe_load(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"{path} : la racine YAML doit être un mapping.")
    return data


def validate_dossier(data: dict[str, Any], expected_dir_name: str | None = None) -> list[str]:
    """Retourne la liste des erreurs de schéma (vide si valide)."""
    errors: list[str] = []
    for key in REQUIRED_TOP_KEYS:
        if key not in data:
            errors.append(f"champ manquant : {key}")
    if "verdict" in data:
        errors.append("champ interdit : verdict (ne pas écrire de verdict, utiliser conclusion).")

    if data.get("schema") != SCHEMA_ID:
        errors.append(f"schema doit valoir {SCHEMA_ID!r}, reçu {data.get('schema')!r}.")

    fid = data.get("id")
    if not isinstance(fid, str) or not FINDING_ID_RE.match(fid):
        errors.append(f"id invalide : {fid!r}.")
    elif expected_dir_name is not None and fid != expected_dir_name:
        errors.append(f"id {fid!r} différent du nom de dossier {expected_dir_name!r}.")

    for key in (
        "type",
        "verification",
        "detecteur",
        "famille_agent",
        "modele_agent",
        "resultat_obtenu",
        "resultat_attendu",
        "source_resultat_attendu",
        "commande_rejeu",
        "motif_conclusion",
        "distinction_juridique",
        "ce_que_cela_change_concretement",
        "claim_publie",
    ):
        _require_non_empty_str(data, key, "racine", errors)

    date_examen = data.get("date_examen")
    if not isinstance(date_examen, str) or not DATE_RE.match(date_examen):
        errors.append(f"date_examen invalide : {date_examen!r}.")

    _require_sha256(data, "preuve_sha256", "racine", errors)

    snap = data.get("snapshot_up_to_stamp")
    if not isinstance(snap, str) or not STAMP_RE.match(snap):
        errors.append(f"snapshot_up_to_stamp invalide ou manquant (YYYYMMDD-HHMMSS requis) : {snap!r}.")

    conclusion = data.get("conclusion")
    if conclusion not in CONCLUSIONS_VALIDES:
        errors.append(
            f"conclusion doit être un seul mot parmi {sorted(CONCLUSIONS_VALIDES)}, reçu {conclusion!r}."
        )

    sources = data.get("sources_officielles")
    if not isinstance(sources, list) or not sources:
        errors.append("sources_officielles : liste non vide requise.")
        source_ids: set[str] = set()
    else:
        source_ids = set()
        for i, src in enumerate(sources):
            ctx = f"sources_officielles[{i}]"
            if not isinstance(src, dict):
                errors.append(f"{ctx} : mapping requis.")
                continue
            lid = src.get("legiarti")
            if not isinstance(lid, str) or not LEGIARTI_RE.match(lid):
                errors.append(f"{ctx}.legiarti invalide : {lid!r}.")
            else:
                source_ids.add(lid)
            for k in ("code", "num", "archive", "member_path"):
                _require_non_empty_str(src, k, ctx, errors)
            # Les articles modificatifs (LOI/DECRET) ont parfois un tag <ETAT/> vide dans LEGI.
            if src.get("code") in {"LOI", "DECRET"}:
                if not isinstance(src.get("etat"), str):
                    errors.append(f"{ctx}.etat : chaîne requise.")
            else:
                _require_non_empty_str(src, "etat", ctx, errors)
            for k in ("date_debut", "date_fin"):
                dv = src.get(k)
                if not isinstance(dv, str) or not DATE_RE.match(dv):
                    errors.append(f"{ctx}.{k} invalide : {dv!r}.")
            for k in ("archive_sha256", "xml_sha256", "text_sha256"):
                _require_sha256(src, k, ctx, errors)

    citations = data.get("citations_exactes")
    if not isinstance(citations, list) or not citations:
        errors.append("citations_exactes : liste non vide requise.")
    else:
        for i, cit in enumerate(citations):
            ctx = f"citations_exactes[{i}]"
            if not isinstance(cit, dict):
                errors.append(f"{ctx} : mapping requis.")
                continue
            lid = cit.get("legiarti")
            if not isinstance(lid, str) or not LEGIARTI_RE.match(lid):
                errors.append(f"{ctx}.legiarti invalide : {lid!r}.")
            elif lid not in source_ids:
                errors.append(f"{ctx}.legiarti {lid!r} absent de sources_officielles.")
            _require_non_empty_str(cit, "role", ctx, errors)
            _require_non_empty_str(cit, "extrait", ctx, errors)
            _require_sha256(cit, "extrait_sha256", ctx, errors)
            extrait = cit.get("extrait")
            if isinstance(extrait, str):
                computed = hashlib.sha256(extrait.encode("utf-8")).hexdigest()
                if computed != cit.get("extrait_sha256"):
                    errors.append(f"{ctx}.extrait_sha256 ne correspond pas à extrait.")

    dates_effet = data.get("dates_effet")
    if not isinstance(dates_effet, dict) or not dates_effet:
        errors.append("dates_effet : mapping non vide requis.")
    else:
        for k, v in dates_effet.items():
            if not isinstance(k, str) or not isinstance(v, str) or not DATE_RE.match(v):
                errors.append(f"dates_effet.{k} invalide (YYYY-MM-DD requis) : {v!r}.")

    faits = data.get("faits_du_cas")
    if not isinstance(faits, list) or not faits or not all(isinstance(x, str) and x.strip() for x in faits):
        errors.append("faits_du_cas : liste non vide de chaînes requise.")

    rejeu_existant = data.get("rejeu_detecteur_existant")
    if not isinstance(rejeu_existant, dict):
        errors.append("rejeu_detecteur_existant : mapping requis.")
    else:
        _require_non_empty_str(rejeu_existant, "commande", "rejeu_detecteur_existant", errors)
        _require_non_empty_str(rejeu_existant, "verdict", "rejeu_detecteur_existant", errors)
        _require_non_empty_str(rejeu_existant, "detail", "rejeu_detecteur_existant", errors)
        if not isinstance(rejeu_existant.get("code_retour"), int):
            errors.append("rejeu_detecteur_existant.code_retour : entier requis.")

    objections = data.get("objections_essayees")
    if not isinstance(objections, list) or not objections:
        errors.append("objections_essayees : liste non vide requise.")
    else:
        for i, obj in enumerate(objections):
            ctx = f"objections_essayees[{i}]"
            if not isinstance(obj, dict):
                errors.append(f"{ctx} : mapping requis.")
                continue
            for k in ("hypothese", "verification", "resultat"):
                _require_non_empty_str(obj, k, ctx, errors)

    limites = data.get("limites")
    if (
        not isinstance(limites, list)
        or not limites
        or not all(isinstance(x, str) and x.strip() for x in limites)
    ):
        errors.append("limites : liste non vide de chaînes requise.")

    return errors


if __name__ == "__main__":
    import sys

    root = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("replications/anomalies")
    paths = sorted(root.glob("F-*/dossier.yaml"))
    if not paths:
        print(f"Aucun dossier trouvé sous {root}", file=sys.stderr)
        sys.exit(1)
    bad = 0
    for p in paths:
        errs = validate_dossier(load_dossier(p), expected_dir_name=p.parent.name)
        if errs:
            bad += 1
            print(f"ECHEC {p}:")
            for e in errs:
                print(f"  - {e}")
        else:
            print(f"OK {p}")
    sys.exit(1 if bad else 0)
