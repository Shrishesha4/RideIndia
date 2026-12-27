// Decodes one map square. Must mirror encode() in factory/packs.py.
export async function gunzip(buf) {
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

export function decode(ab) {
  const n = new DataView(ab).getUint32(0, true), b = new Uint8Array(ab, 4 + n);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(ab, 4, n))), out = { names: head.names, bnames: head.bnames };
  for (const [k, [at, len, w, delta]] of Object.entries(head.cols)) {
    const a = new Int32Array(len);
    for (let i = 0, p = 0; i < len; i++) {
      let z = 0;
      for (let j = 0; j < w; j++) z |= b[at + j * len + i] << (8 * j);
      const v = (z >>> 1) ^ -(z & 1);
      a[i] = delta ? (p += v) : v;
    }
    out[k] = a;
  }
  return out;
}
