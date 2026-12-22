#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // `norma mcp` é iniciado pelo assistente de IA e conversa com o app aberto.
    // O que vem depois do hífen, como em `mcp-chatgpt`, diz qual é o assistente.
    let first = std::env::args().nth(1).unwrap_or_default();
    match first.strip_prefix("mcp") {
        Some("") => norma_lib::mcp_bridge(""),
        Some(client) if client.starts_with('-') => norma_lib::mcp_bridge(&client[1..]),
        _ => norma_lib::run(),
    }
}
