#!/bin/bash
# Builds the AV1 encoder the app ships (src/engine/av1/) from the official SVT-AV1 source. It needs Emscripten (made
# with 3.1.6, `apt install emscripten`), cmake, ninja, curl and patch. A few minutes on two cores.
#   tools/av1/build.sh [work folder]
set -euo pipefail

version=4.3.0
sha=95ce8fc2381ba707e65ac8b9b2e165915bfbe9cd4d2f7b0f58d64ce31bd98f6d
here=$(cd "$(dirname "$0")" && pwd)
out=$here/../../src/engine/av1
work=${1:-$(mktemp -d)}
mkdir -p "$work"
work=$(cd "$work" && pwd)
src=$work/SVT-AV1-v$version

[ -f "$work/source.tar.gz" ] || curl -fsSL -o "$work/source.tar.gz" "https://gitlab.com/AOMediaCodec/SVT-AV1/-/archive/v$version/SVT-AV1-v$version.tar.gz"
echo "$sha  $work/source.tar.gz" | sha256sum -c -
rm -rf "$src" "$work/build"
tar xzf "$work/source.tar.gz" -C "$work"
for p in "$here"/*.patch; do patch -d "$src" -p1 < "$p"; done

# Only the C intrinsics for SSE2 to SSE4.1 are built, as WebAssembly SIMD. There is one thread and no shared memory.
emcmake cmake -S "$src" -B "$work/build" -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF -DBUILD_APPS=OFF \
  -DBUILD_TESTING=OFF -DLOG_QUIET=ON -DMINIMAL_BUILD=ON -DMOBILE_BUILD=ON -DHAVE_X86_PLATFORM=1 -DCOMPILE_C_ONLY=OFF \
  -DENABLE_AVX512=OFF -DCMAKE_C_FLAGS="-O3 -msimd128 -msse4.1 -pthread -include $here/fast-sse.h" > "$work/cmake.log"
nice ninja -C "$work/build" -j2 SvtAv1Enc > "$work/build.log" || { grep error: "$work/build.log"; exit 1; }

# A table that only the AVX2 file defines.
{
  printf '#include "definitions.h"\n#include "warped_motion.h"\n'
  awk '/^DECLARE_ALIGNED\(8, const int8_t,$/{p=1} p{print} p&&/^};/{exit}' "$src/Source/Lib/ASM_AVX2/warp_plane_avx2.c"
} > "$work/tables.c"

# The library lands inside the source folder.
emcc "$here/encoder.c" "$work/tables.c" "$src/Bin/Release/libSvtAv1Enc.a" -O3 -msimd128 -I "$src" -I "$src/Source/API" \
  -I "$src/Source/Lib/Codec" -I "$src/Source/Lib/C_DEFAULT" -o "$work/svt-av1.mjs" -sMODULARIZE -sEXPORT_ES6 \
  -sALLOW_MEMORY_GROWTH -sMAXIMUM_MEMORY=2GB -sENVIRONMENT=web,worker -sFILESYSTEM=0 -sEXPORTED_RUNTIME_METHODS=HEAPU8 -sTOTAL_STACK=2MB

# The app passes the bytes in, so the loader must not point at a file of its own, which the bundler would copy.
sed -e 's#new URL("svt-av1.wasm",import.meta.url).toString()#"svt-av1.wasm"#' -e 's#var _scriptDir = import.meta.url;#var _scriptDir = "";#' "$work/svt-av1.mjs" > "$out/svt-av1.js"
! grep -q 'import\.meta' "$out/svt-av1.js"
cp "$work/svt-av1.wasm" "$out/svt-av1.wasm"
{
  printf 'SVT-AV1 %s\nLicence: BSD-3-Clause-Clear, with the Alliance for Open Media Patent License 1.0. Parts are BSD-2-Clause, BSD-3-Clause and MIT.\nSource: https://gitlab.com/AOMediaCodec/SVT-AV1\nBuilt to WebAssembly with the changes in tools/av1/.\n\n' "$version"
  for f in LICENSE.md PATENTS.md LICENSE-BSD2.md third_party/fastfeat/LICENSE third_party/safestringlib/LICENSE; do cat "$src/$f"; printf '\n'; done
} > "$out/LICENSES.txt"
ls -l "$out"
