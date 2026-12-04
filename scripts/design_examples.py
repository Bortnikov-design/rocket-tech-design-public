"""Find a layout in the public catalogue by intent or ID."""

import argparse
import json
from pathlib import Path


CATALOG = Path(__file__).resolve().parents[1] / "artifacts/reference-catalog.json"


def compositions(*, include_figma_only=True):
    catalogue = json.loads(CATALOG.read_text(encoding="utf-8"))
    main = {str(entry["sourcePage"]).zfill(3): entry for entry in catalogue["entries"]}
    extra = {key: value for key, value in catalogue["patterns"].items()
             if include_figma_only or key.startswith("LP-")}
    return {**main, **extra}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("query", nargs="*", help="Назначение или номер композиции")
    query = " ".join(parser.parse_args().query).casefold()
    catalog = compositions()
    for key, entry in catalog.items():
        name = entry["name"]
        purpose = entry.get("selectWhen", "")
        if not query or key.casefold() == query or query in (name + " " + purpose).casefold():
            print(f"{key} · {name}. {purpose}")


if __name__ == "__main__":
    main()
