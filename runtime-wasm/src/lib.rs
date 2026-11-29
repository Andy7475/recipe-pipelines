//! The Rust runtime as a WebAssembly module (target `wasm32-wasip1`).
//!
//! A host, such as the JVM with Chicory, runs recipes through four exported functions. Text passes
//! through the module's memory as UTF-8 bytes:
//!
//! - `alloc(len) -> ptr` reserves `len` bytes for the host to write into.
//! - `dealloc(ptr, len)` frees bytes from `alloc` or from a result.
//! - `run_recipe(recipe_ptr, recipe_len, input_ptr, input_len) -> result` runs a recipe file on input
//!   bytes and gives the run output JSON, pretty-printed exactly as `recipe run` prints it.
//! - `run_operation_case(case_ptr, case_len) -> result` runs one conformance operation case (its YAML
//!   text) and gives `{ "expected": …, "actual": … }`, or `{ "caseError": … }` for a bad case file.
//!
//! A result is a pointer and a length packed in one 64-bit number: `(ptr << 32) | len`.
//! The host reads the bytes, then calls `dealloc(ptr, len)`.

use serde_json::{Value as Json, json};

use recipe_runtime::{json as values, run_operation, run_recipe as run, yaml};

/// Reserves `len` bytes in the module's memory and returns where they start.
#[unsafe(no_mangle)]
pub extern "C" fn alloc(len: usize) -> *mut u8 {
    let mut bytes = Vec::<u8>::with_capacity(len);
    let ptr = bytes.as_mut_ptr();
    std::mem::forget(bytes);
    ptr
}

/// Frees `len` bytes that `alloc` reserved or that a result used.
///
/// # Safety
/// `ptr` and `len` must come from `alloc` or from a result, and be freed only once.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn dealloc(ptr: *mut u8, len: usize) {
    drop(unsafe { Vec::from_raw_parts(ptr, 0, len) });
}

/// # Safety
/// The two pointers and lengths must describe bytes the host wrote after calling `alloc`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn run_recipe(
    recipe_ptr: *const u8,
    recipe_len: usize,
    input_ptr: *const u8,
    input_len: usize,
) -> u64 {
    let recipe = unsafe { std::slice::from_raw_parts(recipe_ptr, recipe_len) };
    let input = unsafe { std::slice::from_raw_parts(input_ptr, input_len) };
    let output = match std::str::from_utf8(recipe) {
        Ok(recipe) => run(recipe, input).to_json(),
        Err(_) => {
            json!({ "error": { "code": "recipeInvalid", "message": "the recipe file is not valid UTF-8" } })
        }
    };
    let text = serde_json::to_string_pretty(&output).expect("JSON output");
    result(text)
}

/// # Safety
/// The pointer and length must describe bytes the host wrote after calling `alloc`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn run_operation_case(case_ptr: *const u8, case_len: usize) -> u64 {
    let case = unsafe { std::slice::from_raw_parts(case_ptr, case_len) };
    let output = operation_case(case).unwrap_or_else(|problem| json!({ "caseError": problem }));
    result(output.to_string())
}

fn operation_case(case: &[u8]) -> Result<Json, String> {
    let text = std::str::from_utf8(case).map_err(|e| e.to_string())?;
    let case = yaml::read_yaml(text)?;
    let op = case["op"].as_str().ok_or("op must be a string")?;
    let input = values::decode_input(&case["input"])?;
    let actual = values::encode_operation_result(&run_operation(op, &case["args"], input));
    Ok(json!({ "expected": case["expect"], "actual": actual }))
}

/// Moves text into memory the host can read, and packs its place and length into one number.
fn result(text: String) -> u64 {
    let bytes = text.into_bytes().into_boxed_slice();
    let len = bytes.len();
    let ptr = Box::into_raw(bytes) as *mut u8;
    ((ptr as u64) << 32) | len as u64
}
