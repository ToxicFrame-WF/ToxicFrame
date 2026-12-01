// release builds are a windowed app: without this Windows opens a console that kills the app when closed
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    toxicframe_lib::run()
}
