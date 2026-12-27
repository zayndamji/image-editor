/*
 * Emscripten copies these three x86 instructions with loops over single bytes, and motion search is made of them.
 * Written here with WebAssembly SIMD instead. Included before every file of the encoder.
 */
#ifndef FAST_SSE_H
#define FAST_SSE_H
#include <smmintrin.h>
#include <wasm_simd128.h>

static __inline__ v128_t __attribute__((__always_inline__)) absdiff_u8(v128_t a, v128_t b) {
    return wasm_v128_or(wasm_u8x16_sub_sat(a, b), wasm_u8x16_sub_sat(b, a));
}

/*
 * Eight sums of four absolute differences, each starting one byte further into `a`. `imm` is a plain number at every
 * call, so the bytes can be picked with shuffles known at compile time.
 */
#define PICK_A(a, o) wasm_i8x16_shuffle(a, a, (o), (o) + 1, (o) + 1, (o) + 2, (o) + 2, (o) + 3, (o) + 3, (o) + 4, \
                                        (o) + 4, (o) + 5, (o) + 5, (o) + 6, (o) + 6, (o) + 7, (o) + 7, (o) + 8)
#define PICK_B(b, o) wasm_i8x16_shuffle(b, b, (o), (o) + 1, (o), (o) + 1, (o), (o) + 1, (o), (o) + 1, \
                                        (o), (o) + 1, (o), (o) + 1, (o), (o) + 1, (o), (o) + 1)
#define fast_mpsadbw(a, b, imm) ((__m128i)wasm_i16x8_add( \
    wasm_u16x8_extadd_pairwise_u8x16(absdiff_u8(PICK_A((v128_t)(a), (imm) & 4), PICK_B((v128_t)(b), ((imm) & 3) * 4))), \
    wasm_u16x8_extadd_pairwise_u8x16(absdiff_u8(PICK_A((v128_t)(a), ((imm) & 4) + 2), PICK_B((v128_t)(b), ((imm) & 3) * 4 + 2)))))

/* The smallest of eight values and the first place it is in. */
static __inline__ __m128i __attribute__((__always_inline__)) fast_minpos(__m128i a) {
    v128_t m = wasm_u16x8_min((v128_t)a, wasm_i16x8_shuffle((v128_t)a, (v128_t)a, 4, 5, 6, 7, 0, 1, 2, 3));
    m        = wasm_u16x8_min(m, wasm_i16x8_shuffle(m, m, 2, 3, 0, 1, 6, 7, 4, 5));
    m        = wasm_u16x8_min(m, wasm_i16x8_shuffle(m, m, 1, 0, 3, 2, 5, 4, 7, 6));
    const unsigned least = wasm_u16x8_extract_lane(m, 0);
    const unsigned place = __builtin_ctz(wasm_i16x8_bitmask(wasm_i16x8_eq((v128_t)a, m)));
    return (__m128i)wasm_i32x4_make((int)(least | (place << 16)), 0, 0, 0);
}

/* The sum of absolute differences of each half. */
static __inline__ __m128i __attribute__((__always_inline__)) fast_sad(__m128i a, __m128i b) {
    const v128_t four = wasm_u32x4_extadd_pairwise_u16x8(wasm_u16x8_extadd_pairwise_u8x16(absdiff_u8((v128_t)a, (v128_t)b)));
    return (__m128i)wasm_v128_and(wasm_i32x4_add(four, wasm_u64x2_shr(four, 32)), wasm_i64x2_splat(0xffffffff));
}

#define _mm_mpsadbw_epu8 fast_mpsadbw
#define _mm_minpos_epu16 fast_minpos
#define _mm_sad_epu8 fast_sad
#endif
