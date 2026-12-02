// WebSockets for the backend webview: browsers can't set the User-Agent header that
// ws.warframe.market's Cloudflare demands, so the socket lives here and talks through events.
use futures_util::{SinkExt, StreamExt};
use std::{collections::HashMap, sync::Mutex};
use tauri::{AppHandle, Emitter, Manager, State};
use tokio::sync::mpsc::{unbounded_channel, UnboundedSender};
use tokio_tungstenite::tungstenite::{client::IntoClientRequest, Message};

enum Out {
    Text(String),
    Close,
}

#[derive(Default)]
pub struct Sockets(Mutex<HashMap<u32, UnboundedSender<Out>>>);

// The webview is untrusted: one host only.
fn allowed(url: &str) -> bool {
    url.starts_with("wss://ws.warframe.market/")
}

fn emit(app: &AppHandle, event: &str, payload: serde_json::Value) {
    let _ = app.emit_to("backend", event, payload);
}

async fn run(
    app: AppHandle,
    id: u32,
    req: tokio_tungstenite::tungstenite::handshake::client::Request,
    mut rx: tokio::sync::mpsc::UnboundedReceiver<Out>,
) {
    let mut ws = match tokio_tungstenite::connect_async(req).await {
        Ok((ws, _)) => ws,
        Err(e) => {
            emit(&app, "ws:error", serde_json::json!({ "id": id, "error": e.to_string() }));
            emit(&app, "ws:close", serde_json::json!({ "id": id }));
            return;
        }
    };
    emit(&app, "ws:open", serde_json::json!({ "id": id }));
    loop {
        tokio::select! {
            out = rx.recv() => match out {
                Some(Out::Text(t)) => {
                    if let Err(e) = ws.send(Message::Text(t.into())).await {
                        emit(&app, "ws:error", serde_json::json!({ "id": id, "error": e.to_string() }));
                        break;
                    }
                }
                _ => { let _ = ws.close(None).await; break; }
            },
            msg = ws.next() => match msg {
                Some(Ok(Message::Text(t))) => {
                    emit(&app, "ws:message", serde_json::json!({ "id": id, "text": t.as_str() }))
                }
                Some(Ok(Message::Close(_))) | None => break,
                Some(Ok(_)) => {} // ping/pong are answered by the library
                Some(Err(e)) => {
                    emit(&app, "ws:error", serde_json::json!({ "id": id, "error": e.to_string() }));
                    break;
                }
            },
        }
    }
    app.state::<Sockets>().0.lock().unwrap().remove(&id);
    emit(&app, "ws:close", serde_json::json!({ "id": id }));
}

// The caller picks the id (so no event can beat the reply); send/close work as soon as this returns.
#[tauri::command]
pub fn ws_open(
    app: AppHandle,
    sockets: State<Sockets>,
    id: u32,
    url: String,
    protocols: Option<Vec<String>>,
    headers: Option<HashMap<String, String>>,
) -> Result<(), String> {
    if !allowed(&url) {
        return Err(format!("websocket URL not allowed: {url}"));
    }
    let mut req = url.into_client_request().map_err(|e| e.to_string())?;
    let h = req.headers_mut();
    if let Some(p) = protocols.filter(|p| !p.is_empty()) {
        h.insert("Sec-WebSocket-Protocol", p.join(", ").parse().map_err(|_| "bad protocol")?);
    }
    for (k, v) in headers.unwrap_or_default() {
        let name: tauri::http::HeaderName = k.parse().map_err(|_| format!("bad header {k}"))?;
        h.insert(name, v.parse().map_err(|_| format!("bad header value for {k}"))?);
    }
    let (tx, rx) = unbounded_channel();
    {
        let mut map = sockets.0.lock().unwrap();
        if map.contains_key(&id) {
            return Err("socket id in use".into());
        }
        map.insert(id, tx);
    }
    tauri::async_runtime::spawn(run(app, id, req, rx));
    Ok(())
}

#[tauri::command]
pub fn ws_send(sockets: State<Sockets>, id: u32, text: String) -> Result<(), String> {
    let map = sockets.0.lock().unwrap();
    map.get(&id).ok_or("no such socket")?.send(Out::Text(text)).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn ws_close(sockets: State<Sockets>, id: u32) {
    if let Some(tx) = sockets.0.lock().unwrap().get(&id) {
        let _ = tx.send(Out::Close);
    }
}

#[cfg(test)]
mod tests {
    use super::allowed;

    #[test]
    fn only_the_wfm_socket_is_allowed() {
        assert!(allowed("wss://ws.warframe.market/socket"));
        assert!(!allowed("wss://ws.warframe.market.evil.com/socket"));
        assert!(!allowed("ws://ws.warframe.market/socket"));
        assert!(!allowed("wss://example.com/"));
        assert!(!allowed("https://ws.warframe.market/socket"));
    }
}
