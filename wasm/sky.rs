//! How much open sky each point of a map square sees, at four heights. Compiled to WebAssembly with 4-wide SIMD and run in the map workers.
//! Build: pnpm wasm
#![no_std]
use core::arch::wasm32::*;
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { unreachable() }

pub const N: usize = 1024; // metres per side, one cell per metre
const LEVELS: [f32; 4] = [0.6, 4.0, 10.0, 22.0]; // metres above the street; stored as r, g, b, a
const REACH: [f32; 9] = [1.0, 2.0, 3.0, 4.5, 6.5, 10.0, 16.0, 27.0, 45.0];
const DIRS: usize = 12;
static mut HEIGHT: [u8; N * N] = [0; N * N]; // in: building height, 0.4 m per step
static mut SKY: [u8; N * N * 4] = [0; N * N * 4]; // out: 255 = whole sky

#[no_mangle]
pub extern "C" fn height() -> *mut u8 { &raw mut HEIGHT as *mut u8 }
#[no_mangle]
pub extern "C" fn sky() -> *mut u8 { &raw mut SKY as *mut u8 }

/// `cos`/`sin` are passed in for each direction because core has no trigonometry.
#[no_mangle]
pub unsafe extern "C" fn run(dirs: *const f32) {
    let (h, out) = (height() as *const u8, sky());
    let mut step = [(0i32, 0i32, 0f32); DIRS * 9];
    for d in 0..DIRS { for (k, &r) in REACH.iter().enumerate() {
        let (x, y) = (*dirs.add(d * 2) * r, *dirs.add(d * 2 + 1) * r);
        let round = |v: f32| if v < 0.0 { (v - 0.5) as i32 } else { (v + 0.5) as i32 };
        step[d * 9 + k] = (round(x), round(y), 0.4 / r);
    } }
    let lv = f32x4(LEVELS[0] / 0.4, LEVELS[1] / 0.4, LEVELS[2] / 0.4, LEVELS[3] / 0.4);
    let (one, zero, scale) = (f32x4_splat(1.0), f32x4_splat(0.0), f32x4_splat(255.0 / DIRS as f32));
    let n = N as i32;
    for y in 0..n { for x in 0..n {
        let mut sum = zero;
        let safe = x >= 46 && y >= 46 && x < n - 46 && y < n - 46;
        for d in 0..DIRS {
            let mut tan = zero;
            for k in 0..9 {
                let (sx, sy, inv) = *step.get_unchecked(d * 9 + k);
                let (mut px, mut py) = (x + sx, y + sy);
                if !safe { px = px.clamp(0, n - 1); py = py.clamp(0, n - 1); }
                let b = *h.add((py * n + px) as usize);
                if b != 0 { tan = f32x4_pmax(tan, f32x4_mul(f32x4_sub(f32x4_splat(b as f32), lv), f32x4_splat(inv))); }
            }
            sum = f32x4_add(sum, f32x4_div(one, f32x4_add(one, f32x4_mul(tan, tan))));
        }
        let v = i32x4_trunc_sat_f32x4(f32x4_mul(sum, scale));
        let p = out.add(((y * n + x) * 4) as usize);
        *p = i32x4_extract_lane::<0>(v) as u8; *p.add(1) = i32x4_extract_lane::<1>(v) as u8;
        *p.add(2) = i32x4_extract_lane::<2>(v) as u8; *p.add(3) = i32x4_extract_lane::<3>(v) as u8;
    } }
}
static mut DIR: [f32; DIRS * 2] = [0.0; DIRS * 2];
#[no_mangle]
pub extern "C" fn dirs() -> *mut f32 { &raw mut DIR as *mut f32 }
