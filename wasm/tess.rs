//! Splits the triangles near a point into ever smaller ones, so the graphics card has real vertices to push up and down.
//! Whether an edge is cut depends only on that edge, so the two triangles that share it always agree and no crack can open.
//! Build: pnpm wasm
#![no_std]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { loop {} }

const S: usize = 8; // floats per vertex: x, y, z, then five values carried along
const MAXV: usize = 1 << 18;
const MAXT: usize = 1 << 19;
const TABLE: usize = 1 << 20;
static mut V: [f32; MAXV * S] = [0.0; MAXV * S];
static mut A: [u32; MAXT * 3] = [0; MAXT * 3];
static mut B: [u32; MAXT * 3] = [0; MAXT * 3];
static mut OUT: [u32; MAXT * 3] = [0; MAXT * 3];
static mut KEY: [u64; TABLE] = [0; TABLE];
static mut VAL: [u32; TABLE] = [0; TABLE];
static mut COUNT: u32 = 0;
static mut SEG: [f32; 6 * 4096] = [0.0; 6 * 4096];

#[no_mangle]
pub extern "C" fn verts() -> *mut f32 { &raw mut V as *mut f32 }
#[no_mangle]
pub extern "C" fn tris() -> *mut u32 { &raw mut A as *mut u32 }
#[no_mangle]
pub extern "C" fn out() -> *mut u32 { &raw mut OUT as *mut u32 }
#[no_mangle]
pub extern "C" fn segs() -> *mut f32 { &raw mut SEG as *mut f32 }
#[no_mangle]
pub extern "C" fn count() -> u32 { unsafe { COUNT } }

/// The point halfway along edge a-b: made once, then shared.
unsafe fn mid(a: u32, b: u32) -> u32 {
    let (lo, hi) = if a < b { (a, b) } else { (b, a) };
    let key = ((lo as u64) << 32 | hi as u64) + 1;
    let mut h = (key.wrapping_mul(0x9E37_79B9_7F4A_7C15) >> 44) as usize & (TABLE - 1);
    let (k, w) = (&raw mut KEY as *mut u64, &raw mut VAL as *mut u32);
    loop {
        let at = *k.add(h);
        if at == key { return *w.add(h); }
        if at == 0 { break; }
        h = (h + 1) & (TABLE - 1);
    }
    let (v, n) = (verts(), COUNT);
    for i in 0..S { *v.add(n as usize * S + i) = (*v.add(lo as usize * S + i) + *v.add(hi as usize * S + i)) * 0.5; }
    *k.add(h) = key; *w.add(h) = n; COUNT = n + 1;
    n
}

/// In: `nv` vertices and `nt` triangles. Edges are cut until shorter than max(least, distance * rate); triangles beyond `reach` are dropped.
/// Returns the number of triangles in `out`; `count` then tells how many vertices there are.
#[no_mangle]
pub unsafe extern "C" fn run(nv: u32, nt: u32, x: f32, y: f32, z: f32, reach: f32, least: f32, rate: f32) -> u32 {
    COUNT = nv;
    core::ptr::write_bytes(&raw mut KEY as *mut u64, 0, TABLE);
    let (v, o) = (verts(), out());
    let (mut from, mut to) = (tris(), &raw mut B as *mut u32);
    let (mut n, mut done) = (nt as usize, 0usize);
    let at = |i: u32| (*v.add(i as usize * S) - x, *v.add(i as usize * S + 2) - z);
    let long = |a: u32, b: u32| {
        let ((ax, az), (bx, bz)) = (at(a), at(b));
        let (ay, by) = (*v.add(a as usize * S + 1) - y, *v.add(b as usize * S + 1) - y);
        let (dx, dy, dz) = (bx - ax, by - ay, bz - az);
        let (mx, my, mz) = ((ax + bx) * 0.5, (ay + by) * 0.5, (az + bz) * 0.5);
        let (l2, d2) = (dx * dx + dy * dy + dz * dz, mx * mx + my * my + mz * mz);
        l2 > least * least && l2 > d2 * rate * rate
    };
    while n > 0 {
        let mut m = 0usize;
        for t in 0..n {
            let (a, b, c) = (*from.add(t * 3), *from.add(t * 3 + 1), *from.add(t * 3 + 2));
            let ((ax, az), (bx, bz), (cx, cz)) = (at(a), at(b), at(c));
            let gap = |p: f32, q: f32, r: f32| { let (lo, hi) = (p.min(q).min(r), p.max(q).max(r)); if lo > 0.0 { lo } else if hi < 0.0 { -hi } else { 0.0 } };
            let (gx, gz) = (gap(ax, bx, cx), gap(az, bz, cz));
            if gx * gx + gz * gz > reach * reach { continue; }
            let room = COUNT as usize + 3 < MAXV && m + 4 < MAXT && done + n - t + m + 4 < MAXT; // full: keep what is left as it is
            let (e, f, g) = if room { (long(a, b), long(b, c), long(c, a)) } else { (false, false, false) };
            let mut put = |p: u32, q: u32, r: u32| { *to.add(m * 3) = p; *to.add(m * 3 + 1) = q; *to.add(m * 3 + 2) = r; m += 1; };
            match (e, f, g) {
                (false, false, false) => { *o.add(done * 3) = a; *o.add(done * 3 + 1) = b; *o.add(done * 3 + 2) = c; done += 1; }
                (true, false, false) => { let p = mid(a, b); put(a, p, c); put(p, b, c); }
                (false, true, false) => { let p = mid(b, c); put(a, b, p); put(a, p, c); }
                (false, false, true) => { let p = mid(c, a); put(a, b, p); put(p, b, c); }
                (true, true, false) => { let (p, q) = (mid(a, b), mid(b, c)); put(p, b, q); put(a, p, q); put(a, q, c); }
                (false, true, true) => { let (p, q) = (mid(b, c), mid(c, a)); put(p, c, q); put(b, p, q); put(b, q, a); }
                (true, false, true) => { let (p, q) = (mid(c, a), mid(a, b)); put(p, a, q); put(c, p, q); put(c, q, b); }
                (true, true, true) => { let (p, q, r) = (mid(a, b), mid(b, c), mid(c, a)); put(a, p, r); put(p, b, q); put(r, q, c); put(p, q, r); }
            }
        }
        core::mem::swap(&mut from, &mut to);
        n = m;
    }
    done as u32
}

/// Writes into slot `slot` of every vertex how far it lies outside the nearest road (negative: on it), plus 1000 times that road's kind.
/// Roads are straight pieces of six numbers: both ends, half width, kind.
#[no_mangle]
pub unsafe extern "C" fn rim(ns: u32, slot: u32) {
    use core::arch::wasm32::*;
    let (v, g) = (verts(), segs());
    let n = COUNT as usize;
    let mut i = 0;
    while i < n { // four vertices at a time
        let at = |k: usize, o: usize| *v.add((i + k).min(n - 1) * S + o);
        let (x, z) = (f32x4(at(0, 0), at(1, 0), at(2, 0), at(3, 0)), f32x4(at(0, 2), at(1, 2), at(2, 2), at(3, 2)));
        let (mut best, mut kind) = (f32x4_splat(99.0), f32x4_splat(2.0));
        for s in 0..ns as usize {
            let q = g.add(s * 6);
            let (ax, az, ex, ez) = (*q, *q.add(1), *q.add(2) - *q, *q.add(3) - *q.add(1));
            let (px, pz) = (f32x4_sub(x, f32x4_splat(ax)), f32x4_sub(z, f32x4_splat(az)));
            let inv = 1.0 / (ex * ex + ez * ez).max(1e-6);
            let t = f32x4_mul(f32x4_add(f32x4_mul(px, f32x4_splat(ex)), f32x4_mul(pz, f32x4_splat(ez))), f32x4_splat(inv));
            let t = f32x4_min(f32x4_max(t, f32x4_splat(0.0)), f32x4_splat(1.0));
            let (dx, dz) = (f32x4_sub(px, f32x4_mul(t, f32x4_splat(ex))), f32x4_sub(pz, f32x4_mul(t, f32x4_splat(ez))));
            let d = f32x4_sub(f32x4_sqrt(f32x4_add(f32x4_mul(dx, dx), f32x4_mul(dz, dz))), f32x4_splat(*q.add(4)));
            let less = f32x4_lt(d, best);
            best = v128_bitselect(d, best, less);
            kind = v128_bitselect(f32x4_splat(*q.add(5)), kind, less);
        }
        let r = f32x4_add(best, f32x4_mul(kind, f32x4_splat(1000.0)));
        let w = [f32x4_extract_lane::<0>(r), f32x4_extract_lane::<1>(r), f32x4_extract_lane::<2>(r), f32x4_extract_lane::<3>(r)];
        for k in 0..4 { if i + k < n { *v.add((i + k) * S + slot as usize) = w[k]; } }
        i += 4;
    }
}
