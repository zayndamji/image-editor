// A small door to SVT-AV1 for one-threaded WebAssembly. Frames are I420, 8 bits. One encoder for each instance.
#include <emscripten.h>
#include <stdlib.h>
#include <string.h>
#include "EbSvtAv1Enc.h"
static EbComponentType *enc; static EbSvtAv1EncConfiguration cfg; static EbBufferHeaderType in; static EbSvtIOFormat pic; static uint8_t *frame; static int W, H; static EbBufferHeaderType *out;
EMSCRIPTEN_KEEPALIVE int enc_open(int w, int h, int num, int den, int preset, int crf, int keyint, int tune, int grain, int maxkbps,
                                  int primaries, int transfer, int matrix, int full) {
  if (svt_av1_enc_init_handle(&enc, &cfg)) return 1;
  W = w; H = h;
  cfg.enc_mode = preset; cfg.source_width = w; cfg.source_height = h; cfg.frame_rate_numerator = num; cfg.frame_rate_denominator = den;
  cfg.encoder_bit_depth = 8; cfg.encoder_color_format = EB_YUV420; cfg.rate_control_mode = SVT_AV1_RC_MODE_CQP_OR_CRF; cfg.qp = crf; cfg.intra_period_length = keyint; cfg.intra_refresh_type = SVT_AV1_KF_REFRESH;
  cfg.level_of_parallelism = 1; cfg.tune = tune; cfg.film_grain_denoise_strength = grain; if (maxkbps) cfg.max_bit_rate = maxkbps * 1000;
  cfg.color_primaries = primaries; cfg.transfer_characteristics = transfer; cfg.matrix_coefficients = matrix; cfg.color_range = full;
  if (svt_av1_enc_set_parameter(enc, &cfg)) return 2;
  if (svt_av1_enc_init(enc)) return 3;
  frame = malloc(w * h + 2 * ((w + 1) / 2) * ((h + 1) / 2));
  memset(&in, 0, sizeof in); in.size = sizeof in; in.p_buffer = (uint8_t *)&pic; in.pic_type = EB_AV1_INVALID_PICTURE;
  return 0;
}
EMSCRIPTEN_KEEPALIVE uint8_t *enc_buffer(void) { return frame; }
EMSCRIPTEN_KEEPALIVE int enc_send(int n) {
  int cw = (W + 1) / 2, ch = (H + 1) / 2;
  pic.luma = frame; pic.cb = frame + W * H; pic.cr = pic.cb + cw * ch; pic.y_stride = W; pic.cb_stride = pic.cr_stride = cw;
  in.n_filled_len = W * H + 2 * cw * ch; in.flags = 0; in.pts = n;
  return svt_av1_enc_send_picture(enc, &in);
}
EMSCRIPTEN_KEEPALIVE int enc_end(void) { EbBufferHeaderType e; memset(&e, 0, sizeof e); e.flags = EB_BUFFERFLAG_EOS; e.pic_type = EB_AV1_INVALID_PICTURE; return svt_av1_enc_send_picture(enc, &e); }
EMSCRIPTEN_KEEPALIVE int enc_next(int done) { if (out) svt_av1_enc_release_out_buffer(&out); out = 0; int r = svt_av1_enc_get_packet(enc, &out, done); return r == 0 && out ? (int)out->n_filled_len : r == EB_NoErrorEmptyQueue ? 0 : -1; }
EMSCRIPTEN_KEEPALIVE uint8_t *enc_data(void) { return out->p_buffer; }
EMSCRIPTEN_KEEPALIVE int enc_pts(void) { return (int)out->pts; }
EMSCRIPTEN_KEEPALIVE int enc_key(void) { return out->pic_type == EB_AV1_KEY_PICTURE; }
EMSCRIPTEN_KEEPALIVE int enc_last(void) { return !!(out->flags & EB_BUFFERFLAG_EOS); }
#include <stdint.h>
uintptr_t __stack_chk_guard = 0x595e9fbd; void __stack_chk_fail(void) { abort(); }
