#!/usr/bin/env python3
"""Lecteur indépendant et en flux des archives officielles DILA (LEGI).

Lit directement le stock global (`Freemium_legi_global_*.tar.gz`) et les
incréments (`LEGI_*.tar.gz`) via un parseur POSIX tar brut (lookup O(1) sur le
nom de fichier), sans dépendre de PostgreSQL ni du code de `packages/sweep`.
Aucun fichier d'archive n'est modifié ni extrait en masse sur disque.

Garanties d'intégrité :
- l'état historique de chaque version est lu sur l'élément parent `<VERSION etat="...">`
  (avec repli sur `<LIEN_ART etat="...">` si absent) ;
- la sélection de l'archive globale respecte `global_archive` (épinglage d'instantané)
  et `up_to_stamp` (jamais un global postérieur à la coupure) ;
- le SHA-256 de CHAQUE archive parcourue (y compris les incréments ne contenant
  que des suppressions) est vérifié contre son fichier `.sha256` ou `pinned_archives`.
"""

from __future__ import annotations

import hashlib
import html
import os
import re
import subprocess
import xml.etree.ElementTree as ET
from dataclasses import dataclass, field
from pathlib import Path

DEFAULT_DILA_DIR = Path("/home/ubuntu/.cache/bugdeloi/dila")

GLOBAL_RE = re.compile(r"^Freemium_legi_global_(\d{8}-\d{6})\.tar\.gz$")
INCR_RE = re.compile(r"^LEGI_(\d{8}-\d{6})\.tar\.gz$")
STAMP_IN_NAME_RE = re.compile(r"(\d{8}-\d{6})")
TAG_RE = re.compile(r"<[^>]+>")
BR_P_RE = re.compile(r"<(?:/?(?:p|div|li|tr|h[1-6]|blockquote)\b[^>]*|br\s*/?)>", re.IGNORECASE)
WS_RE = re.compile(r"\s+")
SUP_LINE_RE = re.compile(r"^\s*(.+?)(?:\s+D)?\s*$")
SUP_NAMES = {b"liste_suppression_legi.dat", b"liste_suppression_legi_dossier.dat"}


@dataclass
class ArchiveEntry:
    path: Path
    kind: str  # "global" | "increment"
    stamp: str
    sha256: str = ""
    sha256_source: str = ""  # "sidecar" | "pinned" | "unverified"


@dataclass
class LegiVersionLink:
    id: str
    num: str
    etat: str
    debut: str
    fin: str
    origine: str


@dataclass
class LegiCitationLink:
    id: str
    cidtexte: str
    naturetexte: str
    num: str
    sens: str
    typelien: str
    label: str


@dataclass
class LegiArticle:
    id: str
    archive: str
    archive_sha256: str
    member_path: str
    xml_sha256: str
    text_id: str
    titre_txt: str
    num: str
    etat: str
    date_debut: str
    date_fin: str
    type_article: str
    content_html: str
    nota_html: str
    content_text: str
    content_text_sha256: str
    paragraphs: list[str]
    versions: list[LegiVersionLink] = field(default_factory=list)
    liens: list[LegiCitationLink] = field(default_factory=list)
    deleted_by: str | None = None


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        while True:
            chunk = f.read(1024 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


def sha256_text(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()


def normalize_text(raw_html: str) -> str:
    """Normalisation texte brut indépendante : retire les balises, décode HTML, replie les espaces."""
    no_tags = TAG_RE.sub(" ", raw_html)
    unescaped = html.unescape(no_tags)
    unescaped = unescaped.replace("\u00a0", " ").replace("\u202f", " ")
    return WS_RE.sub(" ", unescaped).strip()


def split_paragraphs(raw_html: str) -> list[str]:
    """Découpe un bloc HTML LEGI en alinéas non vides (séparateurs <p>, <br>, <div>, <li>)."""
    if not raw_html:
        return []
    parts = BR_P_RE.split(raw_html)
    return [t for part in parts if (t := normalize_text(part))]


def normalize_num(num: str) -> str:
    s = num.strip().upper().replace("\u00a0", " ")
    s = re.sub(r"\s+", " ", s)
    s = re.sub(r"^([LRDA])\.\s*", r"\1", s)
    s = re.sub(r"^([LRDA])\s+", r"\1", s)
    return s


def canonical_member_path(member_name: str) -> str:
    idx = member_name.find("legi/")
    return member_name[idx:] if idx >= 0 else member_name.lstrip("./")


def _strip_xml_ext(path: str) -> str:
    """Retire l'extension `.xml` finale (insensible à la casse) pour comparer les suppressions DILA."""
    return path[:-4] if path.lower().endswith(".xml") else path


def archive_stamp(name: str) -> str | None:
    m = STAMP_IN_NAME_RE.search(name)
    return m.group(1) if m else None


def list_archives(
    dila_dir: Path = DEFAULT_DILA_DIR,
    up_to_stamp: str | None = None,
    global_archive: str | None = None,
) -> list[ArchiveEntry]:
    """Sélectionne l'instantané global épinglé (ou le plus récent <= up_to_stamp) et ses incréments."""
    globals_: list[ArchiveEntry] = []
    incrs: list[ArchiveEntry] = []
    for name in sorted(os.listdir(dila_dir)):
        p = dila_dir / name
        if not p.is_file():
            continue
        m_g = GLOBAL_RE.match(name)
        if m_g:
            globals_.append(ArchiveEntry(path=p, kind="global", stamp=m_g.group(1)))
            continue
        m_i = INCR_RE.match(name)
        if m_i:
            incrs.append(ArchiveEntry(path=p, kind="increment", stamp=m_i.group(1)))

    if global_archive is not None:
        matches = [e for e in globals_ if e.path.name == global_archive]
        if not matches:
            raise FileNotFoundError(
                f"Archive globale épinglée introuvable dans {dila_dir} : {global_archive}"
            )
        selected_global = matches[0]
        if up_to_stamp is not None and selected_global.stamp > up_to_stamp:
            raise ValueError(
                f"Archive globale épinglée {global_archive} postérieure à up_to_stamp {up_to_stamp}."
            )
    else:
        eligible_globals = [
            e for e in globals_ if up_to_stamp is None or e.stamp <= up_to_stamp
        ]
        if not eligible_globals:
            raise FileNotFoundError(
                f"Aucune archive globale Freemium_legi_global_*.tar.gz compatible dans {dila_dir}"
                + (f" (<= {up_to_stamp})" if up_to_stamp else "")
            )
        eligible_globals.sort(key=lambda e: e.stamp)
        selected_global = eligible_globals[-1]

    selected_incrs = [
        e
        for e in sorted(incrs, key=lambda x: x.stamp)
        if e.stamp >= selected_global.stamp and (up_to_stamp is None or e.stamp <= up_to_stamp)
    ]
    return [selected_global, *selected_incrs]


def verify_archive_sha256(
    entry: ArchiveEntry,
    pinned_sha256: str | None = None,
    require_verification: bool = True,
) -> str:
    """Calcule le SHA-256 réel de l'archive et exige sa correspondance avec `.sha256` et/ou `pinned_sha256`."""
    digest = sha256_file(entry.path)
    sidecar = Path(str(entry.path) + ".sha256")
    verified_by: list[str] = []

    if sidecar.is_file():
        raw_sidecar = sidecar.read_text(encoding="utf-8").strip().split()
        expected_sidecar = raw_sidecar[0].lower() if raw_sidecar else ""
        if not expected_sidecar:
            raise ValueError(f"Fichier sidecar vide pour {entry.path.name}")
        if expected_sidecar != digest:
            raise ValueError(
                f"Empreinte SHA-256 sidecar incohérente pour {entry.path.name}: "
                f"attendu {expected_sidecar}, obtenu {digest}"
            )
        verified_by.append("sidecar")

    if pinned_sha256 is not None:
        exp_pin = pinned_sha256.strip().lower()
        if exp_pin != digest:
            raise ValueError(
                f"Empreinte SHA-256 épinglée incohérente pour {entry.path.name}: "
                f"attendu {exp_pin}, obtenu {digest}"
            )
        verified_by.append("pinned")

    if require_verification and not verified_by:
        raise ValueError(
            f"Intégrité non attestée pour {entry.path.name} : aucun sidecar .sha256 ni empreinte épinglée."
        )

    entry.sha256 = digest
    entry.sha256_source = "+".join(verified_by) if verified_by else "unverified"
    return digest


def verify_sidecar_sha256(entry: ArchiveEntry) -> str:
    """Alias rétrocompatible de `verify_archive_sha256`."""
    return verify_archive_sha256(entry, require_verification=True)


def _inner_xml(elem: ET.Element | None) -> str:
    if elem is None:
        return ""
    chunks: list[str] = []
    if elem.text:
        chunks.append(elem.text)
    for child in elem:
        chunks.append(ET.tostring(child, encoding="unicode", method="xml"))
    return "".join(chunks).strip()


def parse_article_xml(
    raw_bytes: bytes,
    archive_name: str,
    archive_sha256: str,
    member_path: str,
) -> LegiArticle:
    root = ET.fromstring(raw_bytes)
    art_id = (root.findtext("./META/META_COMMUN/ID") or "").strip()
    num = (root.findtext("./META/META_SPEC/META_ARTICLE/NUM") or "").strip()
    etat = (root.findtext("./META/META_SPEC/META_ARTICLE/ETAT") or "").strip()
    date_debut = (root.findtext("./META/META_SPEC/META_ARTICLE/DATE_DEBUT") or "").strip()
    date_fin = (root.findtext("./META/META_SPEC/META_ARTICLE/DATE_FIN") or "").strip()
    type_art = (root.findtext("./META/META_SPEC/META_ARTICLE/TYPE") or "").strip()

    texte_el = root.find("./CONTEXTE/TEXTE")
    text_id = ""
    titre_txt = ""
    if texte_el is not None:
        titre_el = texte_el.find("./TITRE_TXT")
        if titre_el is not None:
            text_id = (titre_el.attrib.get("id_txt") or "").strip()
            titre_txt = (titre_el.text or "").strip()
        if not text_id:
            text_id = (texte_el.attrib.get("cid") or "").strip()

    content_html = _inner_xml(root.find("./BLOC_TEXTUEL/CONTENU"))
    nota_html = _inner_xml(root.find("./NOTA/CONTENU"))
    content_text = normalize_text(content_html)
    paragraphs = split_paragraphs(content_html)

    # DILA stocke l'état historique sur l'élément parent <VERSION etat="...">,
    # pas sur son enfant <LIEN_ART>. Repli sur LIEN_ART.etat uniquement si absent.
    versions: list[LegiVersionLink] = []
    for ver_el in root.findall("./VERSIONS/VERSION"):
        ver_etat = (ver_el.attrib.get("etat") or "").strip()
        for el in ver_el.findall("./LIEN_ART"):
            child_etat = (el.attrib.get("etat") or "").strip()
            versions.append(
                LegiVersionLink(
                    id=(el.attrib.get("id") or "").strip(),
                    num=(el.attrib.get("num") or "").strip(),
                    etat=ver_etat or child_etat,
                    debut=(el.attrib.get("debut") or "").strip(),
                    fin=(el.attrib.get("fin") or "").strip(),
                    origine=(el.attrib.get("origine") or "").strip(),
                )
            )

    liens = [
        LegiCitationLink(
            id=(el.attrib.get("id") or "").strip(),
            cidtexte=(el.attrib.get("cidtexte") or "").strip(),
            naturetexte=(el.attrib.get("naturetexte") or "").strip(),
            num=(el.attrib.get("num") or "").strip(),
            sens=(el.attrib.get("sens") or "").strip(),
            typelien=(el.attrib.get("typelien") or "").strip(),
            label=(el.text or "").strip(),
        )
        for el in root.findall("./LIENS/LIEN")
    ]

    return LegiArticle(
        id=art_id,
        archive=archive_name,
        archive_sha256=archive_sha256,
        member_path=member_path,
        xml_sha256=hashlib.sha256(raw_bytes).hexdigest(),
        text_id=text_id,
        titre_txt=titre_txt,
        num=num,
        etat=etat,
        date_debut=date_debut,
        date_fin=date_fin,
        type_article=type_art,
        content_html=content_html,
        nota_html=nota_html,
        content_text=content_text,
        content_text_sha256=sha256_text(content_text),
        paragraphs=paragraphs,
        versions=versions,
        liens=liens,
    )


def _read_exact(stream, n: int) -> bytes:
    out = bytearray()
    while len(out) < n:
        chunk = stream.read(n - len(out))
        if not chunk:
            return bytes(out)
        out.extend(chunk)
    return bytes(out)


def _skip_exact(stream, n: int) -> None:
    rem = n
    while rem > 0:
        chunk = stream.read(min(rem, 65536))
        if not chunk:
            return
        rem -= len(chunk)


def _scan_tar_raw(
    archive_path: Path,
    wanted_names: set[bytes],
    read_suppressions: bool = True,
) -> tuple[dict[str, bytes], list[str], list[str]]:
    proc = subprocess.Popen(
        ["gzip", "-dc", str(archive_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        bufsize=1024 * 1024,
    )
    assert proc.stdout is not None
    st = proc.stdout
    found: dict[str, bytes] = {}
    sup_files: list[str] = []
    sup_dirs: list[str] = []
    long_name: bytes | None = None
    pax_path: bytes | None = None
    try:
        while True:
            hdr = _read_exact(st, 512)
            if len(hdr) < 512 or hdr == b"\x00" * 512:
                break
            typeflag = hdr[156:157]
            size_field = hdr[124:136].rstrip(b"\x00 ")
            if not size_field:
                size = 0
            elif size_field[0] & 0x80:
                size = int.from_bytes(size_field, "big") & ((1 << (8 * len(size_field) - 1)) - 1)
            else:
                size = int(size_field, 8)
            pad = (-size) & 511

            if typeflag == b"L":
                long_name = _read_exact(st, size).rstrip(b"\x00")
                _skip_exact(st, pad)
                continue
            if typeflag == b"x":
                data = _read_exact(st, size)
                _skip_exact(st, pad)
                for line in data.splitlines():
                    sp = line.find(b" path=")
                    if sp != -1:
                        pax_path = line[sp + 6 :]
                continue
            if typeflag == b"g":
                _skip_exact(st, size + pad)
                continue

            if pax_path is not None:
                name = pax_path
            elif long_name is not None:
                name = long_name
            else:
                raw_name = hdr[0:100].split(b"\x00", 1)[0]
                prefix = hdr[345:500].split(b"\x00", 1)[0]
                name = (prefix + b"/" + raw_name) if prefix else raw_name
            pax_path = None
            long_name = None

            if typeflag in (b"0", b"\x00", b""):
                slash = name.rfind(b"/")
                base = name[slash + 1 :] if slash >= 0 else name
                if base in wanted_names or (read_suppressions and base in SUP_NAMES):
                    data = _read_exact(st, size)
                    _skip_exact(st, pad)
                    if base in wanted_names:
                        found[name.decode("utf-8", errors="replace")] = data
                    else:
                        is_dir = base == b"liste_suppression_legi_dossier.dat"
                        for line in data.decode("utf-8", errors="ignore").splitlines():
                            m = SUP_LINE_RE.match(line)
                            if not m or not m.group(1):
                                continue
                            norm_p = canonical_member_path(m.group(1))
                            if is_dir:
                                sup_dirs.append(norm_p.rstrip("/") + "/")
                            else:
                                sup_files.append(norm_p)
                    continue
            _skip_exact(st, size + pad)

        # Drainer le bourrage final pour éviter SIGPIPE sur gzip et valider l'intégrité du flux.
        while st.read(65536):
            pass
    finally:
        st.close()
        stderr = ""
        if proc.stderr:
            stderr = proc.stderr.read().decode("utf-8", errors="replace")
            proc.stderr.close()
        rc = proc.wait()
        if rc != 0:
            raise RuntimeError(f"gzip -dc a échoué sur {archive_path.name} (code {rc}): {stderr}")
    return found, sup_files, sup_dirs


def load_articles_from_dila(
    wanted_ids: set[str],
    dila_dir: Path = DEFAULT_DILA_DIR,
    up_to_stamp: str | None = None,
    global_archive: str | None = None,
    pinned_archives: dict[str, str] | None = None,
    compute_archive_sha256: bool = True,
    require_integrity: bool = True,
    strict_manifest: bool = False,
) -> tuple[dict[str, LegiArticle], list[ArchiveEntry]]:
    """Lit les archives DILA en ordre chronologique et retourne les articles demandés + toutes les archives lues.

    Chaque archive parcourue (global et incréments, même sans article trouvé) est contrôlée
    par `.sha256` et/ou `pinned_archives`, et retournée dans la seconde valeur pour attester
    l'absence de modification ou de suppression ultérieure.
    Si `strict_manifest=True`, seules les archives listées dans `pinned_archives` sont lues ;
    toute archive absente provoque `FileNotFoundError`, et aucune archive locale hors manifeste
    n'est admise même avec un fichier `.sha256`.
    """
    if strict_manifest:
        if not pinned_archives:
            raise ValueError("strict_manifest=True exige un manifeste non vide (pinned_archives).")
        entries: list[ArchiveEntry] = []
        missing: list[str] = []
        for name in pinned_archives:
            p = dila_dir / name
            if not p.is_file():
                missing.append(name)
                continue
            st = archive_stamp(name)
            if not st:
                raise ValueError(f"Nom d'archive invalide dans le manifeste : {name!r}")
            kind = "global" if GLOBAL_RE.match(name) else "increment" if INCR_RE.match(name) else ""
            if not kind:
                raise ValueError(f"Type d'archive inconnu dans le manifeste : {name!r}")
            entries.append(ArchiveEntry(path=p, kind=kind, stamp=st))
        if missing:
            raise FileNotFoundError(
                f"Archives du manifeste absentes du répertoire {dila_dir} : {sorted(missing)}"
            )
        archives = sorted(entries, key=lambda e: (e.stamp, 0 if e.kind == "global" else 1, e.path.name))
    else:
        archives = list_archives(
            dila_dir=dila_dir,
            up_to_stamp=up_to_stamp,
            global_archive=global_archive,
        )
        if pinned_archives:
            present = {e.path.name for e in archives}
            missing = sorted(set(pinned_archives.keys()) - present)
            if missing:
                raise FileNotFoundError(
                    f"Archives épinglées absentes du répertoire {dila_dir} : {missing}"
                )

    wanted_names = {f"{lid}.xml".encode("ascii") for lid in wanted_ids}
    articles: dict[str, LegiArticle] = {}
    scanned_archives: list[ArchiveEntry] = []

    for entry in archives:
        if compute_archive_sha256:
            pin = pinned_archives.get(entry.path.name) if pinned_archives else None
            verify_archive_sha256(entry, pinned_sha256=pin, require_verification=require_integrity)
        scanned_archives.append(entry)

        found, sup_files, sup_dirs = _scan_tar_raw(
            entry.path,
            wanted_names,
            read_suppressions=(entry.kind == "increment"),
        )
        if found:
            for member_name, raw in found.items():
                canon = canonical_member_path(member_name)
                art = parse_article_xml(raw, entry.path.name, entry.sha256, canon)
                articles[art.id] = art
        if sup_files or sup_dirs:
            sup_set = {_strip_xml_ext(s) for s in sup_files}
            for art in articles.values():
                if art.archive == entry.path.name:
                    continue
                art_no_ext = _strip_xml_ext(art.member_path)
                if art_no_ext in sup_set or any(art.member_path.startswith(d) for d in sup_dirs):
                    art.deleted_by = entry.path.name
    return articles, scanned_archives
