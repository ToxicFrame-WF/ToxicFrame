//! tf-helper: prints the inventory JSON (see `toxicframe_helper::inventory`) on stdout.
//! Errors go to stderr; exit codes: 0 ok, 1 game not running, 2 open failed,
//! 3 session not found, 4 server rejected, 5 network or response error.

fn main() {
    // --summary adds section names and entry counts (no values) for diagnostics.
    let summary = std::env::args().any(|a| a == "--summary");
    match toxicframe_helper::inventory::fetch_inventory(summary) {
        Ok(out) => println!("{out}"),
        Err((code, msg)) => {
            eprintln!("tf-helper: {msg}");
            std::process::exit(code);
        }
    }
}
