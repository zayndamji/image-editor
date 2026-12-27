#!/bin/bash
# Builds the reader for older video files (src/engine/old/) from the official FFmpeg source. It needs Emscripten (made
# with 3.1.6, `apt install emscripten`), make and curl. A few minutes on two cores.
#   tools/ffmpeg/build.sh [work folder]
# Only parts under the LGPL 2.1 are built: no --enable-gpl, no --enable-nonfree, and no encoder.
set -euo pipefail

version=7.1.1
sha=f117507dc501f2a6c11f9241d8d0c3213846cfad91764361af37befd6b6c523d
here=$(cd "$(dirname "$0")" && pwd)
out=$here/../../src/engine/old
work=${1:-$(mktemp -d)}
mkdir -p "$work"
work=$(cd "$work" && pwd)
src=$work/FFmpeg-n$version

[ -f "$work/source.tar.gz" ] || curl -fsSL -o "$work/source.tar.gz" "https://github.com/FFmpeg/FFmpeg/archive/refs/tags/n$version.tar.gz"
echo "$sha  $work/source.tar.gz" | sha256sum -c -
rm -rf "$src" "$work/build"
tar xzf "$work/source.tar.gz" -C "$work"
mkdir "$work/build"

join() { local IFS=,; echo "$*"; }
demuxers=(avi asf flv live_flv mpegps mpegts mpegvideo mov matroska h263 m4v)
decoders=(mpeg1video mpeg2video mpeg4 msmpeg4v1 msmpeg4v2 msmpeg4v3 wmv1 wmv2 wmv3 vc1 h263 h263i flv mjpeg cinepak
  svq1 svq3 vp6 vp6f vp6a indeo3 msvideo1 msrle rawvideo dvvideo
  mp1float mp2float mp3float ac3 eac3 aac aac_latm wmav1 wmav2 wmapro amrnb amrwb nellymoser qdm2 mace3 mace6 dvaudio
  adpcm_ms adpcm_ima_wav adpcm_ima_qt adpcm_swf adpcm_yamaha
  pcm_u8 pcm_s8 pcm_s16le pcm_s16be pcm_s24le pcm_s24be pcm_s32le pcm_s32be pcm_f32le pcm_f64le pcm_alaw pcm_mulaw pcm_bluray pcm_dvd)
parsers=(mpegvideo mpeg4video h263 h264 vc1 mjpeg aac aac_latm mpegaudio ac3)

cd "$work/build"
emconfigure "$src/configure" --cc=emcc --cxx=em++ --ar=emar --ranlib=emranlib --nm=llvm-nm --target-os=none --arch=x86_32 \
  --enable-cross-compile --disable-asm --disable-inline-asm --disable-x86asm --disable-stripping --disable-debug \
  --disable-everything --disable-autodetect --disable-programs --disable-doc --disable-network --disable-pthreads \
  --disable-avdevice --disable-avfilter --disable-swresample --disable-postproc \
  --enable-demuxer="$(join "${demuxers[@]}")" --enable-decoder="$(join "${decoders[@]}")" --enable-parser="$(join "${parsers[@]}")" \
  --extra-cflags="-msimd128" --optflags="-O3" > "$work/configure.log" || { tail -30 ffbuild/config.log; exit 1; }
grep -q '^License: LGPL version 2.1 or later' "$work/configure.log"
nice make -j2 > "$work/make.log" 2>&1 || { grep -m20 'error:' "$work/make.log"; exit 1; }

emcc "$here/reader.c" -O3 -msimd128 -I "$work/build" -I "$src" libavformat/libavformat.a libavcodec/libavcodec.a libswscale/libswscale.a libavutil/libavutil.a \
  -o "$work/ffmpeg.mjs" -sMODULARIZE -sEXPORT_ES6 -sALLOW_MEMORY_GROWTH -sINITIAL_MEMORY=32MB -sMAXIMUM_MEMORY=1GB -sENVIRONMENT=worker -sFILESYSTEM=0 \
  -sEXPORTED_RUNTIME_METHODS=HEAPU8,HEAPF32,UTF8ToString -sTOTAL_STACK=1MB

# The app passes the bytes in, so the loader must not point at a file of its own, which the bundler would copy.
sed -e 's#new URL("ffmpeg.wasm",import.meta.url).toString()#"ffmpeg.wasm"#' -e 's#var _scriptDir = import.meta.url;#var _scriptDir = "";#' "$work/ffmpeg.mjs" > "$out/ffmpeg.js"
! grep -q 'import\.meta' "$out/ffmpeg.js"
cp "$work/ffmpeg.wasm" "$out/ffmpeg.wasm"
{
  printf 'FFmpeg %s (libavformat, libavcodec, libavutil, libswscale), used to open older video files\n' "$version"
  printf 'Licence: LGPL-2.1-or-later. No GPL or non-free parts are built.\nSource: https://github.com/FFmpeg/FFmpeg/archive/refs/tags/n%s.tar.gz (sha256 %s)\n' "$version" "$sha"
  printf 'The source is used unchanged. tools/ffmpeg/build.sh builds it with tools/ffmpeg/reader.c into ffmpeg.wasm. You may\n'
  printf 'change either, run the script again, and use the result in your own copy of this editor, and reverse engineer the\n'
  printf 'program to debug such changes.\n\n'
  cat "$src/LICENSE.md"; printf '\n'; cat "$src/COPYING.LGPLv2.1"
} > "$out/LICENSES.txt"
ls -l "$out"
