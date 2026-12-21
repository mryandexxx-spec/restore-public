"""Lossless ZIP deflate for editable Rigby projects. Preserve every named member."""
from io import BytesIO
from sys import stdin, stdout
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

packed = BytesIO()
with ZipFile(BytesIO(stdin.buffer.read())) as source, ZipFile(packed, "w") as target:
    for name in source.namelist():
        target.writestr(ZipInfo(name), source.read(name), compress_type=ZIP_DEFLATED)
stdout.buffer.write(packed.getvalue())
