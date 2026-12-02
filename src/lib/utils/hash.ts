/**
 * SHA-256 helpers — robust across environments (browser, Node, WebWorker)
 * - Tries WebCrypto subtle
 * - Falls back to Node crypto if available
 * - Finally pure-JS (for file:// or insecure contexts)
 */

export function normalizeUsername(u: string): string { return u.trim().toLowerCase(); }

// Pure-JS SHA256 (public domain, minimal)
function sha256Pure(input: Uint8Array): Uint8Array {
  const K = new Uint32Array([
    0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
  ]);
  let h0=0x6a09e667,h1=0xbb67ae85,h2=0x3c6ef372,h3=0xa54ff53a,h4=0x510e527f,h5=0x9b05688c,h6=0x1f83d9ab,h7=0x5be0cd19;
  const ml = input.length * 8;
  const blocks = Math.ceil((input.length + 9) / 64);
  const padded = new Uint8Array(blocks*64);
  padded.set(input); padded[input.length]=0x80;
  const dv = new DataView(padded.buffer);
  dv.setUint32(padded.length-4, ml>>>0, false); dv.setUint32(padded.length-8, Math.floor(ml/0x100000000), false);
  const w = new Uint32Array(64);
  for(let i=0;i<blocks;i++){
    for(let j=0;j<16;j++) w[j]=dv.getUint32(i*64+j*4,false);
    for(let j=16;j<64;j++){ const s0=(w[j-15]>>>7|w[j-15]<<25) ^ (w[j-15]>>>18|w[j-15]<<14) ^ (w[j-15]>>>3); const s1=(w[j-2]>>>17|w[j-2]<<15) ^ (w[j-2]>>>19|w[j-2]<<13) ^ (w[j-2]>>>10); w[j]=(w[j-16]+s0+w[j-7]+s1)>>>0; }
    let a=h0,b=h1,c=h2,d=h3,e=h4,f=h5,g=h6,h=h7;
    for(let j=0;j<64;j++){ const S1=(e>>>6|e<<26) ^ (e>>>11|e<<21) ^ (e>>>25|e<<7); const ch=(e&f)^(~e&g); const temp1=(h+S1+ch+K[j]+w[j])>>>0; const S0=(a>>>2|a<<30) ^ (a>>>13|a<<19) ^ (a>>>22|a<<10); const maj=(a&b)^(a&c)^(b&c); const temp2=(S0+maj)>>>0; h=g; g=f; f=e; e=(d+temp1)>>>0; d=c; c=b; b=a; a=(temp1+temp2)>>>0; }
    h0=(h0+a)>>>0; h1=(h1+b)>>>0; h2=(h2+c)>>>0; h3=(h3+d)>>>0; h4=(h4+e)>>>0; h5=(h5+f)>>>0; h6=(h6+g)>>>0; h7=(h7+h)>>>0;
  }
  const out=new Uint8Array(32); const ov=new DataView(out.buffer);
  ov.setUint32(0,h0,false); ov.setUint32(4,h1,false); ov.setUint32(8,h2,false); ov.setUint32(12,h3,false); ov.setUint32(16,h4,false); ov.setUint32(20,h5,false); ov.setUint32(24,h6,false); ov.setUint32(28,h7,false);
  return out;
}

function toHex(bytes: Uint8Array): string { return Array.from(bytes).map(b=>b.toString(16).padStart(2,'0')).join(''); }

async function trySubtle(data: Uint8Array): Promise<string|null> {
  try {
    const subtle = (globalThis.crypto as Crypto | undefined)?.subtle;
    if (!subtle) return null;
    const buf = await subtle.digest('SHA-256', data as unknown as ArrayBuffer);
    return toHex(new Uint8Array(buf));
  } catch { return null; }
}

async function tryNode(data: Uint8Array): Promise<string|null> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const imported: any = await import('crypto').catch(()=>null);
    if (imported && typeof imported.createHash === 'function') return (imported.createHash('sha256').update(data).digest('hex') as string);
  } catch {}
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const nc: any = eval("require");
    if (nc) return (nc('crypto').createHash('sha256').update(data).digest('hex') as string);
  } catch {}
  return null;
}

export async function sha256Hex(input: string): Promise<string> {
  const data = new TextEncoder().encode(input);
  return sha256HexBytes(data);
}

export async function sha256HexBytes(data: Uint8Array): Promise<string> {
  const s = await trySubtle(data);
  if (s) return s;
  const n = await tryNode(data);
  if (n) return n;
  return toHex(sha256Pure(data));
}

export async function sha256HexFromBlob(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  return sha256HexBytes(new Uint8Array(buf));
}

// Legacy helper for incremental checksum — reads File slice via arrayBuffer
export async function computeFileChecksum(file: File, onProgress?: (pct:number)=>void): Promise<string> {
  // For large files (>10MB) we do incremental chunk hashing by concatenating then hashing?
  // Simpler: read whole ArrayBuffer and hash — for 100MB this is okay in worker; for progress we hash chunkwise then hash hashes
  // Here we do full read (OK for Stage 2 limits). Later optimization can stream.
  const CHUNK = 4 * 1024 * 1024;
  if (file.size <= 32 * 1024 * 1024) {
    const buf = await file.arrayBuffer();
    return sha256HexBytes(new Uint8Array(buf));
  }
  // Large: hash via incremental read of slices and combine via hash-of-hash to keep progress
  // We still need a true hash: read all chunks, update WASM? For pure JS we can feed sequential blocks by hashing concatenated hashes is not correct, so fallback to full read in chunks reassembled in memory (may OOM for 500MB — caller should use worker)
  // For now, warn and do full read — Stage 3 will move to Worker
  const parts: Uint8Array[] = [];
  let offset = 0;
  while (offset < file.size) {
    const slice = file.slice(offset, Math.min(offset + CHUNK, file.size));
    const ab = await slice.arrayBuffer();
    parts.push(new Uint8Array(ab));
    offset += CHUNK;
    if (onProgress) onProgress(Math.round((offset / file.size) * 70)); // 0-70 for read
  }
  // Concatenate
  const totalLen = parts.reduce((a,b)=>a+b.length,0);
  const merged = new Uint8Array(totalLen);
  let pos=0; for(const p of parts){ merged.set(p,pos); pos+=p.length; }
  return sha256HexBytes(merged);
}
