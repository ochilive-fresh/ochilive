// Phase-1 media probe: fetches MP4/MOV metadata via HTTP Range requests and
// reports size, duration, resolution, bitrate, and codecs. Read-only.
import { readFileSync, writeFileSync } from 'node:fs';

const vids = JSON.parse(readFileSync(new URL('../videos-tmp.json', import.meta.url)));
const head = JSON.parse(readFileSync(new URL('../head-tmp.json', import.meta.url)));
const sizeByUrl = new Map(head.filter((h) => h.len > 0).map((h) => [h.u, h.len]));

const targets = vids
  .map((v) => ({ id: v.id, createdAt: v.createdAt, url: v.mediaUrl, thumb: v.thumbnailUrl }))
  .filter((v) => v.url && sizeByUrl.has(v.url));

const u32 = (b, o) => (o + 4 <= b.length ? b.readUInt32BE(o) : null);
const u64 = (b, o) => (o + 8 <= b.length ? Number(b.readBigUInt64BE(o)) : null);
const fourcc = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

// Walk top-level boxes; returns [{type,start,size}] for boxes fully inside buf.
function topBoxes(buf) {
  const boxes = [];
  let off = 0;
  while (off + 8 <= buf.length) {
    let size = u32(buf, off);
    const type = fourcc(buf, off + 4);
    let header = 8;
    if (size === 1) {
      const big = u64(buf, off + 8);
      if (big == null) break;
      size = big; header = 16;
    } else if (size === 0) {
      size = buf.length - off;
    }
    if (!size || size < header || off + size > buf.length + 8) break;
    boxes.push({ type, start: off, size, header });
    off += size;
  }
  return boxes;
}

function childBoxes(buf, box) {
  // children start after box header (no extra fields for container boxes)
  const start = box.start + box.header;
  const end = Math.min(box.start + box.size, buf.length);
  const sub = buf.subarray(start, end);
  return topBoxes(sub).map((b) => ({ ...b, start: b.start + start }));
}

function findChild(buf, box, type) {
  return childBoxes(buf, box).find((b) => b.type === type) || null;
}

const CODECS = {
  avc1: 'H.264', avc3: 'H.264', hvc1: 'HEVC', hev1: 'HEVC', av01: 'AV1',
  mp4a: 'AAC', mp4v: 'MPEG-4', mp4s: 'MPEG-4 systems',
  'ac-3': 'AC3', 'ec-3': 'E-AC3', Opus: 'Opus', vorbis: 'Vorbis', flac: 'FLAC',
  mp3: 'MP3', jpeg: 'MJPEG', png: 'PNG', tx3g: 'Text', stpp: 'TTML',
};

function parseMoov(buf, moov) {
  const result = { durationSec: null, width: 0, height: 0, videoCodec: null, audioCodec: null, timescale: null };
  const mvhd = findChild(buf, moov, 'mvhd');
  if (mvhd) {
    const v = buf[mvhd.start + mvhd.header];
    const tsOff = mvhd.start + mvhd.header + (v === 1 ? 20 : 12);
    const durOff = mvhd.start + mvhd.header + (v === 1 ? 28 : 16);
    const timescale = u32(buf, tsOff);
    const duration = v === 1 ? u64(buf, durOff) : u32(buf, durOff);
    if (timescale && duration != null) {
      result.timescale = timescale;
      result.durationSec = duration / timescale;
    }
  }
  for (const trak of childBoxes(buf, moov).filter((b) => b.type === 'trak')) {
    const tkhd = findChild(buf, trak, 'tkhd');
    if (tkhd) {
      // width/height are the last 8 bytes of the tkhd box payload (16.16 fixed)
      const end = tkhd.start + tkhd.size;
      if (end <= buf.length) {
        const w = buf.readUInt32BE(end - 8) / 65536;
        const h = buf.readUInt32BE(end - 4) / 65536;
        if (w > result.width) { result.width = Math.round(w); result.height = Math.round(h); }
      }
    }
    const mdia = findChild(buf, trak, 'mdia');
    if (!mdia) continue;
    const minf = findChild(buf, mdia, 'minf');
    const stbl = minf && findChild(buf, minf, 'stbl');
    const stsd = stbl && findChild(buf, stbl, 'stsd');
    if (!stsd) continue;
    // stsd: version/flags(4) + entry_count(4), then sample entries
    let off = stsd.start + stsd.header + 8;
    const end = Math.min(stsd.start + stsd.size, buf.length);
    while (off + 8 <= end) {
      const size = u32(buf, off);
      const format = fourcc(buf, off + 4);
      if (!size || off + size > end + 8) break;
      const codec = CODECS[format] || format;
      const isAudio = ['AAC', 'AC3', 'E-AC3', 'Opus', 'Vorbis', 'FLAC', 'MP3'].includes(codec);
      if (isAudio && !result.audioCodec) result.audioCodec = codec;
      if (!isAudio && !result.videoCodec) result.videoCodec = codec;
      off += size;
    }
  }
  return result;
}

async function fetchRange(url, start, end) {
  const r = await fetch(url, { headers: { Range: `bytes=${start}-${end}` } });
  if (r.status !== 206 && r.status !== 200) throw new Error(`HTTP ${r.status}`);
  return Buffer.from(await r.arrayBuffer());
}

async function probe(v) {
  const size = sizeByUrl.get(v.url);
  const headSize = Math.min(size, 1024 * 1024);
  let headBuf = await fetchRange(v.url, 0, headSize - 1);
  let boxes = topBoxes(headBuf);
  let moov = boxes.find((b) => b.type === 'moov');
  // moov header found but body may extend past head buffer
  if (moov && moov.start + moov.size <= headBuf.length) {
    return { ...v, size, ...parseMoov(headBuf, moov) };
  }
  if (moov) {
    // fetch the full moov range
    const need = moov.start + moov.size;
    headBuf = await fetchRange(v.url, 0, Math.min(need, size) - 1);
    boxes = topBoxes(headBuf);
    moov = boxes.find((b) => b.type === 'moov');
    if (moov && moov.start + moov.size <= headBuf.length) {
      return { ...v, size, ...parseMoov(headBuf, moov) };
    }
  }
  // non-faststart: moov near end — fetch tail (cap 16MB)
  const tailSize = Math.min(size, 16 * 1024 * 1024);
  const tail = await fetchRange(v.url, size - tailSize, size - 1);
  // find 'moov' box: scan backwards for plausible box header
  let parsed = null;
  for (let i = tail.length - 8; i >= 0; i--) {
    if (tail.toString('latin1', i + 4, i + 8) === 'moov') {
      const boxSize = tail.readUInt32BE(i);
      if (boxSize > 8 && i + boxSize <= tail.length) {
        const fake = { type: 'moov', start: i, size: boxSize, header: 8 };
        parsed = parseMoov(tail, fake);
        break;
      }
    }
  }
  if (parsed) return { ...v, size, ...parsed };
  return { ...v, size, durationSec: null, width: 0, height: 0, videoCodec: null, audioCodec: null, error: 'moov not found' };
}

const results = [];
let i = 0;
async function worker() {
  while (i < targets.length) {
    const v = targets[i++];
    try { results.push(await probe(v)); }
    catch (e) { results.push({ ...v, size: sizeByUrl.get(v.url), error: e.message }); }
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
writeFileSync(new URL('../probe-tmp.json', import.meta.url), JSON.stringify(results, null, 1));

const ok = results.filter((r) => r.durationSec);
console.log(`probed ${results.length}: ok=${ok.length} errors=${results.length - ok.length}`);
for (const r of results.sort((a, b) => (b.size || 0) - (a.size || 0)).slice(0, 25)) {
  const mb = ((r.size || 0) / 1048576).toFixed(1);
  const dur = r.durationSec ? r.durationSec.toFixed(1) : '?';
  const res = r.width ? `${r.width}x${r.height}` : '?';
  const br = r.durationSec && r.size ? ((r.size * 8) / r.durationSec / 1e6).toFixed(2) : '?';
  console.log(`${mb.padStart(6)}MB ${String(dur).padStart(6)}s ${res.padStart(9)} ${String(br).padStart(6)}Mbps ${r.videoCodec || '?'}/${r.audioCodec || '-'} ${r.error || ''} ${r.id}`);
}
