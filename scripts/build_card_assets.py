#!/usr/bin/env python3
"""
Deterministic Low-Poly Sun & Moon 92-Card WebP Compiler & Manifest Generator.

Designated Source: C:/P6/lowpoly
  - 01-majors/                 -> 20/20 Sun & Moon Majors
  - 02-minors-sun/             -> 36/36 Sunlight Minors (Roses, Vines, Vessels, Crystals)
  - 03-minors-moon/            -> Moonlight Minors (Air, Earth, Fire, Water: 9/9 each)
  - 04-card-backs-and-frames/  -> 4 Real Painted Card Backs

Outputs:
  - public/cards/backs/*.webp  (360px wide WebP real painted card backs)
  - public/cards/sm/<id>.webp  (360px wide WebP tabletop cards)
  - public/cards/lg/<id>.webp  (720px wide WebP high-res lightbox zoom)
  - src/app/generated/nexus92Manifest.ts
"""

from __future__ import annotations

import json
import re
from pathlib import Path
from PIL import Image

ROOT = Path("C:/P6/nexus-eclipse-engine")
MASTER_JSON = Path("C:/P6/NEXUS_92_MASTER.json")
LOWPOLY_ROOT = Path("C:/P6/lowpoly")

MAJORS_DIR = LOWPOLY_ROOT / "01-majors"
SUN_MINORS_DIR = LOWPOLY_ROOT / "02-minors-sun"
MOON_MINORS_DIR = LOWPOLY_ROOT / "03-minors-moon"
BACKS_DIR = LOWPOLY_ROOT / "04-card-backs-and-frames"

OUT_SM = ROOT / "public" / "cards" / "sm"
OUT_LG = ROOT / "public" / "cards" / "lg"
OUT_BACKS = ROOT / "public" / "cards" / "backs"
OUT_MANIFEST = ROOT / "src" / "app" / "generated" / "nexus92Manifest.ts"

for d in (OUT_SM, OUT_LG, OUT_BACKS, OUT_MANIFEST.parent):
    d.mkdir(parents=True, exist_ok=True)

# Exact curated low-poly Major Arcana picks (reconciled to Nov 26 Level 2 Game Blueprint & lowpoly filenames)
MAJOR_EXACT: dict[str, str] = {
    "SUN-MAJ-00": "sunlight-major-00-the-sun-four-aces-convergence-candidate-01.png",
    "MOON-MAJ-00": "moonlight-major-00-the-moon-corrected-emissaries-recovered-canon-candidate-01.png",
    "SUN-MAJ-01": "sun-major-01-the-wise-final-candidate.png",
    "MOON-MAJ-01": "moon-major-01-the-daydreamer-physical-portals-candidate.png",
    "SUN-MAJ-02": "sun-major-02-the-connection-evolved-final-candidate.png",
    "MOON-MAJ-02": "moon-major-02-the-reflection-evolved-final-candidate.png",
    "SUN-MAJ-03": "sun-major-03-lucid-dreamer-final-candidate.png",
    "MOON-MAJ-03": "moon-major-03-sheman-final-candidate.png",
    "SUN-MAJ-04": "sun-major-04-sun-light-house-upgraded-final-candidate.png",
    "MOON-MAJ-04": "moon-major-04-split-moon-tower-upgraded-final-candidate.png",
    "SUN-MAJ-05": "sun-major-05-the-hidden-garden-final-candidate.png",
    "MOON-MAJ-05": "moon-major-05-the-garden-gate-final-candidate.png",
    "SUN-MAJ-06": "sun-major-06-rising-star-final-candidate.png",
    "MOON-MAJ-06": "moonlight-major-06-falling-star-clean-cradle-recovered-canon-candidate-01.png",
    "SUN-MAJ-07": "sunlight-major-07-tree-of-life-pregnant-mother-recovered-canon-candidate-01.png",
    "MOON-MAJ-07": "moonlight-major-07-decay-regrowth-rebirth-spirit-recovered-canon-candidate-01.png",
    "SUN-MAJ-08": "sunlight-major-08-pangea-living-world-recovered-canon-candidate-01.png",
    "MOON-MAJ-08": "moonlight-major-08-the-merkaba-space-vessel-lemuria-recovered-canon-candidate-01.png",
    "SUN-MAJ-09": "sunlight-major-09-dual-harmony-creators-visible-beings-recovered-canon-candidate-01.png",
    "MOON-MAJ-09": "moonlight-major-09-the-shechina-final-particle-recovered-canon-candidate-01.png",
}

# Level 2 Game Blueprint reconciliation: swap 02 <-> 03 metadata from older NEXUS_92_MASTER.json
# so Connection/Reflection sit at 02 and Champions Lucid Dreamer/She-Man sit at 03 (matching lowpoly filenames!)
BLUEPRINT_META_SWAP: dict[str, str] = {
    "SUN-MAJ-02": "SUN-MAJ-03",
    "SUN-MAJ-03": "SUN-MAJ-02",
    "MOON-MAJ-02": "MOON-MAJ-03",
    "MOON-MAJ-03": "MOON-MAJ-02",
}
BLUEPRINT_TITLE_OVERRIDES: dict[str, str] = {
    "SUN-MAJ-04": "SUN LIGHTHOUSE",
    "MOON-MAJ-03": "SHE-MAN",
    "MOON-MAJ-05": "GARDEN GATES",
    "MOON-MAJ-07": "DEATH / REBIRTH",
}

# Curated low-poly Moon Fire & Water picks from 03-minors-moon/
MOON_EXACT: dict[str, Path] = {
    "MOON-FIRE-01": MOON_MINORS_DIR / "fire" / "call_gXE6UStEQaYlI2sH9GEpuNIp.png",
    "MOON-FIRE-02": MOON_MINORS_DIR / "fire" / "call_4JRIMBVSOf0eL64O797pdBvk.png",
    "MOON-FIRE-03": MOON_MINORS_DIR / "fire" / "call_ifu5gXWbKsaVYOS2AG7fhqoM.png",
    "MOON-FIRE-04": MOON_MINORS_DIR / "fire" / "call_p0I6naU2REApOPYXasQzo6aE.png",
    "MOON-FIRE-05": MOON_MINORS_DIR / "fire" / "05-five-of-fire-art.png",
    "MOON-FIRE-06": MOON_MINORS_DIR / "fire" / "call_83AndU0FN2SAhoGlgoF2U3Ao.png",
    "MOON-FIRE-07": MOON_MINORS_DIR / "fire" / "07-seven-of-fire-art.png",
    "MOON-FIRE-08": MOON_MINORS_DIR / "fire" / "08-eight-of-fire-art.png",
    "MOON-FIRE-09": MOON_MINORS_DIR / "fire" / "call_pvVDhhLFJDh6YymcRW8eBO1H.png",
    "MOON-WATER-01": MOON_MINORS_DIR / "water" / "01-ace-of-water-art.png",
    "MOON-WATER-02": MOON_MINORS_DIR / "water" / "02-two-of-water-art.png",
    "MOON-WATER-03": MOON_MINORS_DIR / "water" / "03-prince-of-water-art.png",
    "MOON-WATER-04": MOON_MINORS_DIR / "water" / "04-four-of-water-art.png",
    "MOON-WATER-05": MOON_MINORS_DIR / "water" / "05-five-of-water-art.png",
    "MOON-WATER-06": MOON_MINORS_DIR / "water" / "06-queen-of-water-art.png",
    "MOON-WATER-07": MOON_MINORS_DIR / "water" / "07-seven-of-water-art.png",
    "MOON-WATER-08": MOON_MINORS_DIR / "water" / "08-eight-of-water-art.png",
    "MOON-WATER-09": MOON_MINORS_DIR / "water" / "09-king-of-water-art.png",
}

CARD_BACK_SOURCES: dict[str, Path] = {
    "sun-major": BACKS_DIR / "sun-major-back.png",
    "sun-minor": BACKS_DIR / "sun-minor-back.png",
    "moon-major": BACKS_DIR / "moon-major-back.png",
    "moon-minor": BACKS_DIR / "moon-minor-back.png",
}


def pick_best_from_folder(folder: Path, patterns: list[str]) -> Path | None:
    if not folder.exists():
        return None
    files = sorted(folder.glob("*.png"))
    for pat in patterns:
        rx = re.compile(pat, re.IGNORECASE)
        matches = [p for p in files if rx.search(p.name)]
        if matches:
            return matches[0]
    return None


def find_lowpoly_source(cid: str, deck: str, arcana: str, lineage: str, rank: int) -> Path | None:
    if arcana == "Major":
        exact = MAJOR_EXACT.get(cid)
        if exact:
            p = MAJORS_DIR / exact
            if p.exists():
                return p
        return None

    if cid in MOON_EXACT:
        p = MOON_EXACT[cid]
        return p if p.exists() else None

    rr = f"{rank:02d}"
    lin = lineage.lower()

    if deck == "sunlight":
        folder = SUN_MINORS_DIR / lin
        if lin == "roses":
            return pick_best_from_folder(
                folder,
                [rf"^sun-roses-{rr}-.*stylized-lowpoly-candidate\.png$", rf"^{rr}-.*-art\.png$"],
            )
        if lin == "vines":
            return pick_best_from_folder(
                folder,
                [rf"^{rr}-.*-upgraded-candidate\.png$", rf"^{rr}-.*-art\.png$"],
            )
        if lin == "vessels":
            return pick_best_from_folder(
                folder,
                [
                    rf"^sun-vessels-{rr}-.*complete-run-stylized-lowpoly-candidate\.png$",
                    rf"^{rr}-.*-evolved-candidate\.png$",
                    rf"^{rr}-.*-upgraded-candidate\.png$",
                    rf"^{rr}-.*-art\.png$",
                ],
            )
        if lin == "crystals":
            return pick_best_from_folder(
                folder,
                [
                    rf"^sun-crystals-{rr}-.*stylized-lowpoly-candidate\.png$",
                    rf"^sun-crystals-{rr}-.*candidate-01\.png$",
                    rf"^{rr}-.*-art\.png$",
                ],
            )

    if deck == "moonlight":
        folder = MOON_MINORS_DIR / lin
        if lin == "air":
            return pick_best_from_folder(
                folder,
                [
                    rf"^moon-air-{rr}-.*complete-run-stylized-lowpoly-candidate\.png$",
                    rf"^{rr}-.*-art\.png$",
                ],
            )
        if lin == "earth":
            return pick_best_from_folder(
                folder,
                [
                    rf"^moon-earth-{rr}-.*human-canon-candidate-01\.png$",
                    rf"^{rr}-.*-replacement-candidate\.png$",
                    rf"^{rr}-.*-art\.png$",
                ],
            )
        if lin in ("fire", "water"):
            return pick_best_from_folder(
                folder,
                [
                    rf"^moon-{lin}-{rr}-.*candidate.*\.png$",
                    rf"^{rr}-.*-art\.png$",
                ],
            )

    return None


def convert_card_webp(src: Path, dst_sm: Path, dst_lg: Path) -> tuple[int, int]:
    with Image.open(src) as img:
        rgb = img.convert("RGB")
        w, h = rgb.size

        sm_w = min(360, w)
        sm_h = max(1, round(h * (sm_w / w)))
        rgb.resize((sm_w, sm_h), Image.Resampling.LANCZOS).save(dst_sm, "WEBP", quality=82, method=6)

        lg_w = min(720, w)
        lg_h = max(1, round(h * (lg_w / w)))
        rgb.resize((lg_w, lg_h), Image.Resampling.LANCZOS).save(dst_lg, "WEBP", quality=86, method=6)

        return dst_sm.stat().st_size, dst_lg.stat().st_size


def convert_back_webp(src: Path, dst: Path) -> int:
    with Image.open(src) as img:
        rgb = img.convert("RGB")
        w, h = rgb.size
        bw = min(360, w)
        bh = max(1, round(h * (bw / w)))
        rgb.resize((bw, bh), Image.Resampling.LANCZOS).save(dst, "WEBP", quality=85, method=6)
        return dst.stat().st_size


def main() -> None:
    # Clear previous sm/lg outputs so no non-lowpoly stale art remains
    for old in OUT_SM.glob("*.webp"):
        old.unlink()
    for old in OUT_LG.glob("*.webp"):
        old.unlink()
    for old in OUT_BACKS.glob("*.webp"):
        old.unlink()

    # 1. Compile all 4 painted low-poly card backs
    back_urls: dict[str, str] = {}
    back_bytes = 0
    for key, src in CARD_BACK_SOURCES.items():
        if not src.exists():
            raise FileNotFoundError(f"Missing required lowpoly card back: {src}")
        dst = OUT_BACKS / f"{key}-back.webp"
        back_bytes += convert_back_webp(src, dst)
        back_urls[key] = f"/cards/backs/{key}-back.webp"
    # Classic generic back aliases map cleanly to the lowpoly Moon Minor & Sun Major backs
    back_urls["minor"] = back_urls["moon-minor"]
    back_urls["major"] = back_urls["sun-major"]

    # 2. Compile all 92 Sun & Moon cards from C:/P6/lowpoly
    raw = json.loads(MASTER_JSON.read_text(encoding="utf-8"))
    cards = raw["cards"]
    raw_by_id = {c["id"]: c for c in cards}
    entries = []

    total_sm_bytes = 0
    total_lg_bytes = 0
    art_ready_count = 0

    for c in cards:
        cid = c["id"]
        meta_src = raw_by_id.get(BLUEPRINT_META_SWAP.get(cid, cid), c)
        deck = str(c["deck"]).lower()
        arcana = c["arcana"]
        rank = int(c["rank"])
        lineage = str(c["lineage"]).lower()
        raw_el = str(c["element"]).lower()
        element = None
        for candidate in ("air", "fire", "water", "earth"):
            if candidate in raw_el:
                element = candidate
                break

        src = find_lowpoly_source(cid, deck, arcana, lineage, rank)
        has_art = src is not None
        sm_url = None
        lg_url = None
        source_file = None

        if src is not None:
            slug = cid.lower()
            dst_sm = OUT_SM / f"{slug}.webp"
            dst_lg = OUT_LG / f"{slug}.webp"
            sm_b, lg_b = convert_card_webp(src, dst_sm, dst_lg)
            total_sm_bytes += sm_b
            total_lg_bytes += lg_b
            art_ready_count += 1
            sm_url = f"/cards/sm/{slug}.webp"
            lg_url = f"/cards/lg/{slug}.webp"
            source_file = src.name

        printed_title = BLUEPRINT_TITLE_OVERRIDES.get(cid, meta_src["printed_title"])
        entries.append(
            {
                "id": cid,
                "deck": deck,
                "arcana": arcana,
                "element": element,
                "lineage": lineage,
                "rank": rank,
                "printedTitle": printed_title,
                "pairedCard": c["paired_card"],
                "lifecycle": meta_src["lifecycle"],
                "coreMeaning": meta_src["core_meaning"],
                "hasArtwork": has_art,
                "smUrl": sm_url,
                "lgUrl": lg_url,
                "sourceFile": source_file,
            }
        )

    entry_by_id = {e["id"]: e for e in entries}

    def pick_minor_art(element: str, rank: int, preferred_decks: list[str]) -> str:
        candidates = [
            e
            for deck_pref in preferred_decks
            for e in entries
            if e["arcana"] == "Minor" and e["deck"] == deck_pref and e["element"] == element and e["rank"] == rank
        ]
        for cand in candidates:
            if cand["hasArtwork"]:
                return cand["id"]
        return candidates[0]["id"]

    classic_map: dict[str, str] = {}
    for r in range(1, 10):
        rr = f"{r:02d}"
        classic_map[f"classic-air-{rr}"] = pick_minor_art("air", r, ["moonlight", "sunlight"])
        classic_map[f"classic-fire-{rr}"] = pick_minor_art("fire", r, ["moonlight", "sunlight"])
        classic_map[f"classic-water-{rr}"] = pick_minor_art("water", r, ["sunlight", "moonlight"])
        classic_map[f"classic-earth-{rr}"] = pick_minor_art("earth", r, ["sunlight", "moonlight"])

    # 12 Classic Courts -> 6 iconic Low-Poly Sun/Moon Major Pairs
    classic_map["classic-air-prince"] = "MOON-MAJ-01"
    classic_map["classic-fire-prince"] = "MOON-MAJ-06"
    classic_map["classic-water-prince"] = "SUN-MAJ-01"
    classic_map["classic-earth-prince"] = "SUN-MAJ-06"
    classic_map["classic-air-queen"] = "MOON-MAJ-02"
    classic_map["classic-fire-queen"] = "MOON-MAJ-03"
    classic_map["classic-water-queen"] = "SUN-MAJ-02"
    classic_map["classic-earth-queen"] = "SUN-MAJ-03"
    classic_map["classic-air-king"] = "MOON-MAJ-00"
    classic_map["classic-fire-king"] = "MOON-MAJ-09"
    classic_map["classic-water-king"] = "SUN-MAJ-00"
    classic_map["classic-earth-king"] = "SUN-MAJ-09"

    classic_art_ready = sum(1 for target_id in classic_map.values() if entry_by_id[target_id]["hasArtwork"])
    missing_ids = [e["id"] for e in entries if not e["hasArtwork"]]

    ts_content = (
        "// AUTO-GENERATED by scripts/build_card_assets.py from C:/P6/lowpoly — do not hand-edit.\n"
        "import type { BackGroup, Element } from '../../engine/index.js';\n\n"
        "export interface Nexus92CardMeta {\n"
        "  readonly id: string;\n"
        "  readonly deck: 'sunlight' | 'moonlight';\n"
        "  readonly arcana: 'Major' | 'Minor';\n"
        "  readonly element: Element | null;\n"
        "  readonly lineage: string;\n"
        "  readonly rank: number;\n"
        "  readonly printedTitle: string;\n"
        "  readonly pairedCard: string;\n"
        "  readonly lifecycle: string;\n"
        "  readonly coreMeaning: string;\n"
        "  readonly hasArtwork: boolean;\n"
        "  readonly smUrl: string | null;\n"
        "  readonly lgUrl: string | null;\n"
        "  readonly sourceFile: string | null;\n"
        "}\n\n"
        f"export const CARD_BACK_URLS: Readonly<Record<BackGroup, string>> = {json.dumps(back_urls, indent=2)} as const;\n\n"
        f"export const NEXUS_92_CARDS: readonly Nexus92CardMeta[] = {json.dumps(entries, indent=2, ensure_ascii=False)} as const;\n\n"
        "export const NEXUS_92_BY_ID: Readonly<Record<string, Nexus92CardMeta>> = Object.fromEntries(\n"
        "  NEXUS_92_CARDS.map((c) => [c.id, c])\n"
        ");\n\n"
        f"export const CLASSIC_TO_NEXUS92_SKIN: Readonly<Record<string, string>> = {json.dumps(classic_map, indent=2)} as const;\n\n"
        "export function getVisualCardArt(cardId: string): Nexus92CardMeta | null {\n"
        "  if (NEXUS_92_BY_ID[cardId]) return NEXUS_92_BY_ID[cardId]!;\n"
        "  const mappedId = CLASSIC_TO_NEXUS92_SKIN[cardId];\n"
        "  return mappedId ? NEXUS_92_BY_ID[mappedId] ?? null : null;\n"
        "}\n"
    )

    OUT_MANIFEST.write_text(ts_content, encoding="utf-8")
    print(
        f"Compiled {art_ready_count}/92 Low-Poly Sun & Moon cards + 4 painted backs "
        f"(backs: {back_bytes / 1024:.1f} KB, sm: {total_sm_bytes / 1024:.1f} KB, lg: {total_lg_bytes / 1024:.1f} KB). "
        f"48-Card Classic skin coverage: {classic_art_ready}/48. "
        f"Pending low-poly art ({len(missing_ids)}): {', '.join(missing_ids)}"
    )


if __name__ == "__main__":
    main()
