//! Streaming chat against the xAI API (OpenAI-compatible):
//! POST {api_base_url}/chat/completions with "stream": true -> Server-Sent Events.
//! Docs: https://docs.x.ai/docs/api-reference

use futures_util::StreamExt;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::ipc::Channel;

#[derive(Serialize, Deserialize, Clone, Debug)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Serialize, Clone, Debug)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum StreamEvent {
    Delta { text: String },
    Done,
}

fn short(s: &str) -> String {
    s.chars().take(600).collect()
}

pub async fn stream_chat(
    http: &reqwest::Client,
    base_url: &str,
    api_key: &str,
    model: &str,
    messages: Vec<ChatMessage>,
    channel: &Channel<StreamEvent>,
) -> Result<(), String> {
    let url = format!("{}/chat/completions", base_url.trim_end_matches('/'));
    let body = json!({ "model": model, "messages": messages, "stream": true });
    let resp = http
        .post(url)
        .bearer_auth(api_key)
        .json(&body)
        .send()
        .await
        .map_err(|e| format!("network error: {e}"))?;

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let hint = match status.as_u16() {
            401 | 403 => " (check the xAI API key in Settings; API access is billed at console.x.ai, separate from SuperGrok)",
            404 => " (model id not found; check Settings > Model against docs.x.ai/docs/models)",
            429 => " (rate limited or out of API credits)",
            _ => "",
        };
        return Err(format!("xAI API error {status}{hint}: {}", short(&text)));
    }

    let mut stream = resp.bytes_stream();
    let mut buf: Vec<u8> = Vec::new();
    while let Some(chunk) = stream.next().await {
        let chunk = chunk.map_err(|e| format!("stream error: {e}"))?;
        buf.extend_from_slice(&chunk);
        while let Some(pos) = buf.iter().position(|b| *b == b'\n') {
            let line: Vec<u8> = buf.drain(..=pos).collect();
            let line = String::from_utf8_lossy(&line);
            let Some(data) = line.trim().strip_prefix("data:") else { continue };
            let data = data.trim();
            if data == "[DONE]" {
                let _ = channel.send(StreamEvent::Done);
                return Ok(());
            }
            if let Ok(v) = serde_json::from_str::<Value>(data) {
                if let Some(err) = v.get("error") {
                    return Err(format!("xAI API error: {}", short(&err.to_string())));
                }
                if let Some(t) = v["choices"][0]["delta"]["content"].as_str() {
                    if !t.is_empty() {
                        channel
                            .send(StreamEvent::Delta { text: t.to_string() })
                            .map_err(|e| e.to_string())?;
                    }
                }
            }
        }
    }
    let _ = channel.send(StreamEvent::Done);
    Ok(())
}
