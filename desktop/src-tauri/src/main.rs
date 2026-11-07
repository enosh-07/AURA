// Prevents additional console window on Windows in release.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    std::panic::set_hook(Box::new(|info| {
        let msg = format!("AURA Panic: {}\n", info);
        eprintln!("{}", msg);
        if let Ok(mut f) = std::fs::OpenOptions::new()
            .create(true)
            .append(true)
            .open("C:\\Users\\benos\\Desktop\\AURA\\crash.log")
        {
            use std::io::Write;
            let _ = f.write_all(msg.as_bytes());
        }
    }));
    aura_lib::run();
}
