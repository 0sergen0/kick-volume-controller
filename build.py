"""Build installable extension archives for Chromium and Firefox."""

import argparse
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile


ROOT = Path(__file__).resolve().parent
EXTENSION_FILES = (
    "background.js",
    "disableChat.js",
    "disableChat.css",
    "icons/kick_icon.png",
    "playerControls.js",
    "popup.css",
    "popup.html",
    "popup.js",
    "styles.css",
    "volumeAdjuster.js",
)


def build_packages(output_dir: Path) -> None:
    manifest = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))
    firefox_settings = json.loads(
        (ROOT / "manifest.firefox.json").read_text(encoding="utf-8")
    )
    version = manifest["version"]
    manifests = {
        "chromium": manifest,
        "firefox-unsigned": manifest | firefox_settings,
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    for browser, browser_manifest in manifests.items():
        destination = output_dir / f"KickScroll-{version}-{browser}.zip"
        with ZipFile(destination, "w", compression=ZIP_DEFLATED) as archive:
            archive.writestr("manifest.json", json.dumps(browser_manifest, indent=2) + "\n")
            for file in EXTENSION_FILES:
                archive.write(ROOT / file, file)
        print(destination)
        if browser == "firefox-unsigned":
            xpi = destination.with_suffix(".xpi")
            xpi.write_bytes(destination.read_bytes())
            print(xpi)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", type=Path, default=ROOT / "dist")
    build_packages(parser.parse_args().output_dir)
