#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `norma mcp` é iniciado pelo assistente de IA e conversa com o app aberto.
    if std::env::args().nth(1).as_deref() == Some("mcp") {
        norma_lib::mcp_bridge()
    } else {
        norma_lib::run()
    }
}
