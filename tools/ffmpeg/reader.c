// A small door to FFmpeg for reading older video files. The file is read a range at a time, and comes back one step at a
// time: a decoded picture, decoded sound, or a packet that can be copied as it is. One file for each instance.
#include <emscripten.h>
#include <math.h>
#include <string.h>
#include "libavcodec/avcodec.h"
#include "libavformat/avformat.h"
#include "libavutil/display.h"
#include "libavutil/opt.h"
#include "libavutil/pixdesc.h"
#include "libswscale/swscale.h"

enum { END = 0, PICTURE = 1, SOUND = 2, PICTURE_PACKET = 3, SOUND_PACKET = 4 };

// The bytes of the file from `at`, at most `n` of them. Returns how many came, or -1.
EM_JS(int, js_read, (uint8_t *to, double at, int n), { return Module.oldRead(to, at, n); });

static AVFormatContext *file;
static AVCodecContext *dec[2];
static int stream[2] = { -1, -1 }, copy[2], failures, eof, draining;
static AVPacket *packet;
static AVFrame *frame;
static struct SwsContext *scale;
static uint8_t *picture; static int out_w, out_h;
static float *samples; static int samples_room;
static double position, length, at_time, at_dts, lasts;
static int sound_channels, sound_rate, sound_count, packet_key, interlaced, matrix;
static int64_t decoded;

static int read_bytes(void *o, uint8_t *to, int n) {
  if (position >= length) return AVERROR_EOF;
  int got = js_read(to, position, n);
  if (got <= 0) return AVERROR(EIO);
  position += got;
  return got;
}
static int64_t seek_to(void *o, int64_t at, int whence) {
  if (whence == AVSEEK_SIZE) return (int64_t)length;
  if (whence == SEEK_CUR) at += (int64_t)position; else if (whence == SEEK_END) at += (int64_t)length;
  if (at < 0) return -1;
  position = (double)at;
  return at;
}

EMSCRIPTEN_KEEPALIVE int old_open(double size) {
  av_log_set_level(AV_LOG_QUIET);
  length = size;
  uint8_t *room = av_malloc(1 << 16);
  file = avformat_alloc_context();
  file->pb = avio_alloc_context(room, 1 << 16, 0, 0, read_bytes, 0, seek_to);
  if (avformat_open_input(&file, "", 0, 0) < 0) return 1;
  if (avformat_find_stream_info(file, 0) < 0) return 2;
  packet = av_packet_alloc(); frame = av_frame_alloc();
  for (int i = 0; i < 2; i++) {
    int n = av_find_best_stream(file, i ? AVMEDIA_TYPE_AUDIO : AVMEDIA_TYPE_VIDEO, -1, i ? stream[0] : -1, 0, 0);
    if (n < 0 || (file->streams[n]->disposition & AV_DISPOSITION_ATTACHED_PIC)) continue;
    stream[i] = n;
  }
  for (unsigned i = 0; i < file->nb_streams; i++) if ((int)i != stream[0] && (int)i != stream[1]) file->streams[i]->discard = AVDISCARD_ALL;
  return stream[0] < 0 && stream[1] < 0 ? 3 : 0;
}

// What the file holds. `kind` is 0 for the picture and 1 for the sound.
static AVCodecParameters *par(int kind) { return stream[kind] < 0 ? 0 : file->streams[stream[kind]]->codecpar; }
EMSCRIPTEN_KEEPALIVE const char *old_container(void) { return file->iformat->name; }
EMSCRIPTEN_KEEPALIVE const char *old_codec(int kind) { return par(kind) ? avcodec_get_name(par(kind)->codec_id) : ""; }
EMSCRIPTEN_KEEPALIVE int old_can_decode(int kind) { return par(kind) && avcodec_find_decoder(par(kind)->codec_id) != 0; }
EMSCRIPTEN_KEEPALIVE double old_duration(void) { return file->duration > 0 ? file->duration / (double)AV_TIME_BASE : 0; }
/** When the file's own clock begins. */
EMSCRIPTEN_KEEPALIVE double old_begin(void) { return file->start_time != AV_NOPTS_VALUE ? file->start_time / (double)AV_TIME_BASE : 0; }
EMSCRIPTEN_KEEPALIVE double old_bitrate(void) { return par(0) ? (double)par(0)->bit_rate : 0; }
EMSCRIPTEN_KEEPALIVE int old_width(void) { return par(0) ? par(0)->width : 0; }
EMSCRIPTEN_KEEPALIVE int old_height(void) { return par(0) ? par(0)->height : 0; }
/** The width of one pixel against its height. */
EMSCRIPTEN_KEEPALIVE double old_aspect(void) {
  if (stream[0] < 0) return 1;
  AVRational r = av_guess_sample_aspect_ratio(file, file->streams[stream[0]], 0);
  return r.num > 0 && r.den > 0 ? av_q2d(r) : 1;
}
EMSCRIPTEN_KEEPALIVE double old_fps(void) {
  if (stream[0] < 0) return 0;
  AVRational r = av_guess_frame_rate(file, file->streams[stream[0]], 0);
  return r.num > 0 && r.den > 0 ? av_q2d(r) : 0;
}
/** How far to turn the picture clockwise, in degrees. */
EMSCRIPTEN_KEEPALIVE int old_turn(void) {
  if (stream[0] < 0) return 0;
  const AVPacketSideData *s = av_packet_side_data_get(par(0)->coded_side_data, par(0)->nb_coded_side_data, AV_PKT_DATA_DISPLAYMATRIX);
  if (!s) return 0;
  double a = -av_display_rotation_get((const int32_t *)s->data);
  return isnan(a) ? 0 : (((int)lround(a / 90) % 4 + 4) % 4) * 90;
}
EMSCRIPTEN_KEEPALIVE int old_channels(void) { return par(1) ? par(1)->ch_layout.nb_channels : 0; }
EMSCRIPTEN_KEEPALIVE int old_rate(void) { return par(1) ? par(1)->sample_rate : 0; }
EMSCRIPTEN_KEEPALIVE uint8_t *old_extra(int kind) { return par(kind) ? par(kind)->extradata : 0; }
EMSCRIPTEN_KEEPALIVE int old_extra_size(int kind) { return par(kind) ? par(kind)->extradata_size : 0; }

/** Chooses what to copy, and the size of decoded pictures. A kind that is not wanted is left out. */
EMSCRIPTEN_KEEPALIVE int old_start(int picture_as, int sound_as, int w, int h) {
  // 0 leaves it out, 1 decodes it, 2 copies it.
  int as[2] = { picture_as, sound_as };
  for (int i = 0; i < 2; i++) {
    if (stream[i] >= 0 && !as[i]) file->streams[stream[i]]->discard = AVDISCARD_ALL, stream[i] = -1;
    if (stream[i] < 0) continue;
    copy[i] = as[i] == 2;
    if (copy[i]) continue;
    const AVCodec *codec = avcodec_find_decoder(par(i)->codec_id);
    if (!codec) return 1;
    dec[i] = avcodec_alloc_context3(codec);
    if (avcodec_parameters_to_context(dec[i], par(i)) < 0) return 2;
    dec[i]->pkt_timebase = file->streams[stream[i]]->time_base;
    dec[i]->max_pixels = 4096 * 2304;
    AVDictionary *options = 0;
    if (i) av_dict_set(&options, "downmix", "stereo", 0);
    int r = avcodec_open2(dec[i], codec, &options);
    av_dict_free(&options);
    if (r < 0) return 3;
  }
  out_w = w; out_h = h;
  if (dec[0]) picture = av_malloc(w * h + 2 * ((w + 1) / 2) * ((h + 1) / 2) + 64);
  return 0;
}

static double seconds(int64_t t, int kind) { return t == AV_NOPTS_VALUE ? NAN : t * av_q2d(file->streams[stream[kind]]->time_base); }

/** Each line becomes a mix of itself and its neighbours, which hides the comb that two fields make when things move. */
static void deinterlace(AVFrame *f) {
  const AVPixFmtDescriptor *d = av_pix_fmt_desc_get(f->format);
  if (!d || d->comp[0].depth != 8 || !(d->flags & AV_PIX_FMT_FLAG_PLANAR) || av_frame_make_writable(f) < 0) return;
  static uint8_t above[8192];
  for (int p = 0; p < 3 && f->data[p]; p++) {
    int w = p ? AV_CEIL_RSHIFT(f->width, d->log2_chroma_w) : f->width, h = p ? AV_CEIL_RSHIFT(f->height, d->log2_chroma_h) : f->height;
    if (w > (int)sizeof above) return;
    memcpy(above, f->data[p], w);
    for (int y = 0; y < h; y++) {
      uint8_t *line = f->data[p] + y * f->linesize[p], *below = y + 1 < h ? line + f->linesize[p] : line;
      for (int x = 0; x < w; x++) { uint8_t was = line[x]; line[x] = (above[x] + 2 * was + below[x] + 2) >> 2; above[x] = was; }
    }
  }
}

static int show_picture(void) {
  int64_t t = frame->best_effort_timestamp;
  at_time = seconds(t, 0);
  lasts = frame->duration > 0 ? seconds(frame->duration, 0) : 0;
  interlaced = !!(frame->flags & AV_FRAME_FLAG_INTERLACED);
  if (interlaced) deinterlace(frame);
  const AVPixFmtDescriptor *d = av_pix_fmt_desc_get(frame->format);
  int rgb = d && (d->flags & (AV_PIX_FMT_FLAG_RGB | AV_PIX_FMT_FLAG_PAL));
  matrix = rgb ? AVCOL_SPC_SMPTE170M : frame->colorspace;
  scale = sws_getCachedContext(scale, frame->width, frame->height, frame->format, out_w, out_h, AV_PIX_FMT_YUV420P, SWS_BICUBIC | SWS_ACCURATE_RND, 0, 0, 0);
  if (!scale) return 0;
  if (frame->color_range == AVCOL_RANGE_JPEG) {
    int *in, *out, a, b, brightness, contrast, saturation;
    if (sws_getColorspaceDetails(scale, &in, &a, &out, &b, &brightness, &contrast, &saturation) >= 0) sws_setColorspaceDetails(scale, in, 1, out, 0, brightness, contrast, saturation);
  }
  int cw = (out_w + 1) / 2;
  uint8_t *to[4] = { picture, picture + out_w * out_h, picture + out_w * out_h + cw * ((out_h + 1) / 2), 0 };
  int strides[4] = { out_w, cw, cw, 0 };
  sws_scale(scale, (const uint8_t *const *)frame->data, frame->linesize, 0, frame->height, to, strides);
  decoded++;
  return 1;
}

static int show_sound(void) {
  int channels = frame->ch_layout.nb_channels, n = frame->nb_samples;
  if (channels < 1 || channels > 16 || n < 1 || frame->sample_rate < 1) return 0;
  if (n * channels > samples_room) { samples_room = n * channels; samples = av_realloc(samples, samples_room * sizeof *samples); }
  int planar = av_sample_fmt_is_planar(frame->format), step = planar ? 1 : channels;
  for (int c = 0; c < channels; c++) {
    const uint8_t *from = frame->extended_data[planar ? c : 0];
    float *to = samples + c * n;
    for (int i = 0, at = planar ? 0 : c; i < n; i++, at += step) {
      switch (av_get_packed_sample_fmt(frame->format)) {
        case AV_SAMPLE_FMT_U8: to[i] = (from[at] - 128) / 128.f; break;
        case AV_SAMPLE_FMT_S16: to[i] = ((const int16_t *)from)[at] / 32768.f; break;
        case AV_SAMPLE_FMT_S32: to[i] = ((const int32_t *)from)[at] / 2147483648.f; break;
        case AV_SAMPLE_FMT_FLT: to[i] = ((const float *)from)[at]; break;
        case AV_SAMPLE_FMT_DBL: to[i] = ((const double *)from)[at]; break;
        default: return 0;
      }
      if (!(to[i] >= -4 && to[i] <= 4)) to[i] = 0;
    }
  }
  sound_channels = channels; sound_rate = frame->sample_rate; sound_count = n;
  at_time = seconds(frame->best_effort_timestamp, 1);
  return 1;
}

/** The next thing in the file. Damaged parts are skipped, and a damaged end counts as the end. */
EMSCRIPTEN_KEEPALIVE int old_step(void) {
  for (;;) {
    for (int i = 0; i < 2; i++) {
      if (!dec[i]) continue;
      int r = avcodec_receive_frame(dec[i], frame);
      if (r < 0) continue;
      int shown = i ? show_sound() : show_picture();
      av_frame_unref(frame);
      return shown ? (i ? SOUND : PICTURE) : old_step();
    }
    if (eof) return END;
    av_packet_unref(packet);
    int r = av_read_frame(file, packet);
    if (r < 0) {
      // Some errors are only about one packet. Many in a row, or the end of the file, mean there is nothing more.
      if (r != AVERROR_EOF && ++failures < 100 && !file->pb->eof_reached) continue;
      eof = 1;
      for (int i = 0; i < 2; i++) if (dec[i]) avcodec_send_packet(dec[i], 0);
      continue;
    }
    failures = 0;
    int i = packet->stream_index == stream[0] ? 0 : packet->stream_index == stream[1] ? 1 : -1;
    if (i < 0) continue;
    if (copy[i]) {
      if (!packet->size) continue;
      at_time = seconds(packet->pts, i); at_dts = seconds(packet->dts, i);
      lasts = packet->duration > 0 ? seconds(packet->duration, i) : 0;
      packet_key = !!(packet->flags & AV_PKT_FLAG_KEY);
      return i ? SOUND_PACKET : PICTURE_PACKET;
    }
    avcodec_send_packet(dec[i], packet);
  }
}

EMSCRIPTEN_KEEPALIVE uint8_t *old_picture(void) { return picture; }
EMSCRIPTEN_KEEPALIVE float *old_samples(void) { return samples; }
EMSCRIPTEN_KEEPALIVE int old_sample_count(void) { return sound_count; }
EMSCRIPTEN_KEEPALIVE int old_sample_channels(void) { return sound_channels; }
EMSCRIPTEN_KEEPALIVE int old_sample_rate(void) { return sound_rate; }
EMSCRIPTEN_KEEPALIVE double old_time(void) { return at_time; }
EMSCRIPTEN_KEEPALIVE double old_dts(void) { return at_dts; }
EMSCRIPTEN_KEEPALIVE double old_lasts(void) { return lasts; }
EMSCRIPTEN_KEEPALIVE int old_interlaced(void) { return interlaced; }
EMSCRIPTEN_KEEPALIVE int old_matrix(void) { return matrix; }
EMSCRIPTEN_KEEPALIVE int old_key(void) { return packet_key; }
EMSCRIPTEN_KEEPALIVE uint8_t *old_data(void) { return packet->data; }
EMSCRIPTEN_KEEPALIVE int old_size(void) { return packet->size; }
/** How far into the file it has read, from 0 to 1. */
EMSCRIPTEN_KEEPALIVE double old_read_share(void) { return length ? position / length : 0; }
