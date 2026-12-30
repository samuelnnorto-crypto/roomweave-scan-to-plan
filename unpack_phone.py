"""Read the bundled CC BY 4.0 OBJ without requiring a network connection."""
from pathlib import Path
import gzip
import hashlib

OBJ = Path(__file__).resolve().parent / "examples" / "textured_output.obj"
SIZE = 63_152_658
SHA256 = "deb0b7927e4b76d5f9a76a084f7f079261943d053995604addfbb1e6effb93b1"


def read_phone():
    with gzip.open(OBJ.with_suffix(".obj.gz"), "rb") as src:
        mesh = src.read(SIZE + 1)
    if len(mesh) != SIZE or hashlib.sha256(mesh).hexdigest() != SHA256:
        raise ValueError("The bundled phone scan has a different size or checksum.")
    return mesh


if __name__ == "__main__":
    data = read_phone()
    if OBJ.exists():
        if OBJ.stat().st_size != SIZE or OBJ.read_bytes() != data:
            raise SystemExit("A different OBJ already exists. Move it before unpacking.")
    else:
        with OBJ.open("xb") as target:
            target.write(data)
    print("Verified", OBJ.name, "in examples/")
