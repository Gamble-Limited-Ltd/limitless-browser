//! WebAssembly side of app/tokwasm.js: the JS scanner's twin (tok.rs). Same license as this repo (AGPL-3.0, see LICENSE).
//! Calls: input(len) -> write UTF-8 there -> rewrite(imp) -> -2 declined, -1 unchanged, else output length at out_ptr().
mod tok;

// wasm has one thread; these hold the buffers between calls
static mut IN: Vec<u8> = Vec::new();
static mut OUT: Vec<u8> = Vec::new();

#[no_mangle]
pub extern "C" fn input(len: usize) -> *mut u8 {
    unsafe {
        let v = &mut *std::ptr::addr_of_mut!(IN);
        v.clear();
        v.resize(len, 0);
        v.as_mut_ptr()
    }
}

#[no_mangle]
pub extern "C" fn out_ptr() -> *const u8 {
    unsafe { (*std::ptr::addr_of!(OUT)).as_ptr() }
}

#[no_mangle]
pub extern "C" fn rewrite(imp: u32) -> i32 {
    let src = unsafe { &*std::ptr::addr_of!(IN) };
    match tok::tok_rewrite(src, imp != 0) {
        Err(()) => -2,
        Ok(None) => -1,
        Ok(Some(v)) => {
            let n = v.len() as i32;
            unsafe { *std::ptr::addr_of_mut!(OUT) = v };
            n
        }
    }
}
