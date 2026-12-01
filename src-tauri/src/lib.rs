use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::process::Stdio;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use sysinfo::System;
use tauri::{AppHandle, Emitter, Manager, State, Window};
use tauri_plugin_opener::OpenerExt;
use tokio::io::{AsyncBufReadExt, BufReader};
use tokio::process::Command as TokioCommand;
use tokio::sync::{oneshot, Mutex};

const USER_AGENT: &str = "KyroCraftLauncher/8.0 (Tauri v2)";

#[derive(Default)]
pub struct LauncherState {
    pub is_running: Arc<AtomicBool>,
    pub kill_tx: Arc<Mutex<Option<oneshot::Sender<()>>>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsItem {
    pub id: String,
    pub badge: String,
    pub title: String,
    pub date: String,
    pub summary: String,
    pub url: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NewsResponse {
    pub ok: bool,
    pub source: String,
    pub items: Vec<NewsItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkinSearchItem {
    pub id: String,
    pub name: String,
    pub source: String,
    pub texture_url: String,
    pub data_url: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SkinSearchResponse {
    pub ok: bool,
    pub query: String,
    pub exact_ign: bool,
    pub results: Vec<SkinSearchItem>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSkinResponse {
    pub ok: bool,
    pub saved_path: String,
    pub data_url: String,
    pub message: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CurseForgeSearchRequest {
    pub content_type: String,
    pub query: Option<String>,
    pub mc_version: Option<String>,
    pub loader: Option<String>,
    pub explicit_version: Option<bool>,
    pub explicit_loader: Option<bool>,
    pub sort: Option<String>,
    pub offset: Option<u32>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchHit {
    pub source: String,
    pub content_type: String,
    #[serde(rename = "project_id")]
    pub project_id: String,
    pub slug: String,
    pub title: String,
    pub author: String,
    pub description: String,
    pub downloads: u64,
    #[serde(rename = "icon_url")]
    pub icon_url: String,
    pub mc_version: String,
    pub loader: String,
    pub page_url: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContentSearchResponse {
    pub hits: Vec<ContentSearchHit>,
    #[serde(rename = "total_hits")]
    pub total_hits: u64,
    pub fallback_used: Option<bool>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JavaRuntimeInfo {
    pub major: u32,
    pub version: String,
    pub vendor: String,
    pub arch: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SystemInfo {
    pub total_ram_mb: u64,
    pub available_ram_mb: u64,
    pub total_ram_gb: f64,
    pub available_ram_gb: f64,
    pub recommended_ram_gb: u32,
    pub low_ram_mode: bool,
    pub os: String,
    pub arch: String,
    pub javas: Vec<JavaRuntimeInfo>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchRequest {
    pub instance_name: String,
    pub version: String,
    pub mc_version: String,
    pub loader: String,
    pub ram_gb: u32,
    pub game_dir: String,
    pub username: String,
    pub uuid: String,
    pub java_path: Option<String>,
    pub jvm_args: Option<String>,
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub fullscreen: Option<bool>,
    pub server: Option<String>,
    pub quick_play: Option<bool>,
    pub minimize_on_launch: Option<bool>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchResult {
    pub ok: bool,
    pub pid: Option<u32>,
    pub java_path: String,
    pub command_preview: String,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallStatusResponse {
    pub installed: bool,
    pub resolved_version: Option<String>,
    pub instance_exists: bool,
    pub version_dir: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct InstallResult {
    pub ok: bool,
    pub resolved_version: String,
    pub jar_count: usize,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DeleteResult {
    pub ok: bool,
    pub removed_paths: Vec<String>,
    pub message: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct McLogEvent {
    line: String,
    stream: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct McExitEvent {
    code: Option<i32>,
    killed: bool,
}

fn offline_news_fallback() -> Vec<NewsItem> {
    vec![
        NewsItem {
            id: "offline-rel".to_string(),
            badge: "RELEASE".to_string(),
            title: "Minecraft: Java Edition — Ready to Launch Offline".to_string(),
            date: "Local".to_string(),
            summary: "Installed Vanilla, Fabric, Forge, and NeoForge instances launch cleanly from your local files even when offline.".to_string(),
            url: String::new(),
        },
        NewsItem {
            id: "offline-snap".to_string(),
            badge: "SNAPSHOT".to_string(),
            title: "Auto Java Runtime & Loader Setup Built-In".to_string(),
            date: "Guide".to_string(),
            summary: "Kyro automatically detects system RAM and local Java runtimes for smooth low-overhead gameplay.".to_string(),
            url: String::new(),
        },
        NewsItem {
            id: "offline-tip".to_string(),
            badge: "TIP".to_string(),
            title: "Tuned G1GC Flags & Low-RAM Optimization".to_string(),
            date: "Tip".to_string(),
            summary: "Performance G1GC JVM flags and native WebView2 shell keep background memory usage minimal on 4GB–6GB PCs.".to_string(),
            url: String::new(),
        },
    ]
}

fn http_client(timeout_secs: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| format!("Failed to initialize HTTP client: {e}"))
}

fn encode_base64(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(input.len().div_ceil(3) * 4);
    for chunk in input.chunks(3) {
        let b0 = chunk[0] as u32;
        let b1 = if chunk.len() > 1 { chunk[1] as u32 } else { 0 };
        let b2 = if chunk.len() > 2 { chunk[2] as u32 } else { 0 };
        let triple = (b0 << 16) | (b1 << 8) | b2;

        out.push(TABLE[((triple >> 18) & 0x3F) as usize] as char);
        out.push(TABLE[((triple >> 12) & 0x3F) as usize] as char);
        if chunk.len() > 1 {
            out.push(TABLE[((triple >> 6) & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
        if chunk.len() > 2 {
            out.push(TABLE[(triple & 0x3F) as usize] as char);
        } else {
            out.push('=');
        }
    }
    out
}

fn decode_base64(input: &str) -> Option<Vec<u8>> {
    fn val(c: u8) -> Option<u32> {
        match c {
            b'A'..=b'Z' => Some((c - b'A') as u32),
            b'a'..=b'z' => Some((c - b'a' + 26) as u32),
            b'0'..=b'9' => Some((c - b'0' + 52) as u32),
            b'+' => Some(62),
            b'/' => Some(63),
            _ => None,
        }
    }
    let clean: Vec<u8> = input
        .bytes()
        .filter(|b| !b.is_ascii_whitespace())
        .collect();
    if clean.len() % 4 != 0 {
        return None;
    }
    let mut out = Vec::with_capacity((clean.len() / 4) * 3);
    for chunk in clean.chunks(4) {
        let a = val(chunk[0])?;
        let b = val(chunk[1])?;
        let c = if chunk[2] == b'=' { 0 } else { val(chunk[2])? };
        let d = if chunk[3] == b'=' { 0 } else { val(chunk[3])? };
        let triple = (a << 18) | (b << 12) | (c << 6) | d;
        out.push(((triple >> 16) & 0xFF) as u8);
        if chunk[2] != b'=' {
            out.push(((triple >> 8) & 0xFF) as u8);
        }
        if chunk[3] != b'=' {
            out.push((triple & 0xFF) as u8);
        }
    }
    Some(out)
}

fn home_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        std::env::var_os("USERPROFILE")
            .or_else(|| std::env::var_os("HOME"))
            .map(PathBuf::from)
    }
    #[cfg(not(target_os = "windows"))]
    {
        std::env::var_os("HOME").map(PathBuf::from)
    }
}

fn expand_tilde(raw: &str) -> PathBuf {
    let trimmed = raw.trim();
    if trimmed == "~" {
        return home_dir().unwrap_or_else(|| PathBuf::from("."));
    }
    if let Some(rest) = trimmed.strip_prefix("~/").or_else(|| trimmed.strip_prefix("~\\")) {
        if let Some(home) = home_dir() {
            return home.join(rest);
        }
    }
    PathBuf::from(trimmed)
}

fn strip_html_tags(input: &str) -> String {
    let mut out = String::with_capacity(input.len());
    let mut inside = false;
    for ch in input.chars() {
        match ch {
            '<' => inside = true,
            '>' => inside = false,
            _ if !inside => out.push(ch),
            _ => {}
        }
    }
    out.split_whitespace().collect::<Vec<_>>().join(" ")
}

mod commands {
    use super::*;

#[tauri::command]
pub async fn fetch_minecraft_news() -> Result<NewsResponse, String> {
    let client = match http_client(7) {
        Ok(c) => c,
        Err(_) => {
            return Ok(NewsResponse {
                ok: true,
                source: "OFFLINE".to_string(),
                items: offline_news_fallback(),
            });
        }
    };

    let mut items: Vec<NewsItem> = Vec::new();
    let mut seen: HashSet<String> = HashSet::new();

    if let Ok(resp) = client
        .get("https://launchercontent.mojang.com/v2/news.json")
        .send()
        .await
    {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(entries) = json.get("entries").and_then(|e| e.as_array()) {
                    for entry in entries.iter().take(12) {
                        let title = entry
                            .get("title")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .trim();
                        if title.is_empty() {
                            continue;
                        }
                        let key = title.to_lowercase();
                        if !seen.insert(key) {
                            continue;
                        }
                        let cat = entry
                            .get("category")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .to_lowercase();
                        let badge = if title.to_lowercase().contains("snapshot")
                            || title.to_lowercase().contains("pre-release")
                            || cat.contains("snapshot")
                        {
                            "SNAPSHOT"
                        } else {
                            "RELEASE"
                        };
                        let date = entry
                            .get("date")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .chars()
                            .take(10)
                            .collect::<String>();
                        let summary = entry
                            .get("text")
                            .and_then(|v| v.as_str())
                            .unwrap_or("")
                            .trim()
                            .to_string();
                        let url = entry
                            .get("readMoreLink")
                            .and_then(|v| v.as_str())
                            .unwrap_or("https://www.minecraft.net/en-us/articles")
                            .to_string();

                        items.push(NewsItem {
                            id: entry
                                .get("id")
                                .and_then(|v| v.as_str())
                                .unwrap_or(title)
                                .to_string(),
                            badge: badge.to_string(),
                            title: title.to_string(),
                            date,
                            summary: if summary.is_empty() {
                                title.to_string()
                            } else {
                                summary
                            },
                            url,
                        });
                        if items.len() >= 4 {
                            break;
                        }
                    }
                }
            }
        }
    }

    if items.len() < 3 {
        if let Ok(resp) = client
            .get("https://launchercontent.mojang.com/v2/javaPatchNotes.json")
            .send()
            .await
        {
            if resp.status().is_success() {
                if let Ok(json) = resp.json::<serde_json::Value>().await {
                    if let Some(entries) = json.get("entries").and_then(|e| e.as_array()) {
                        for entry in entries.iter().take(10) {
                            let title = entry
                                .get("title")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .trim();
                            if title.is_empty() {
                                continue;
                            }
                            let key = title.to_lowercase();
                            if !seen.insert(key) {
                                continue;
                            }
                            let kind = entry
                                .get("type")
                                .and_then(|v| v.as_str())
                                .unwrap_or("release");
                            let badge = if kind == "snapshot" {
                                "SNAPSHOT"
                            } else {
                                "RELEASE"
                            };
                            let date = entry
                                .get("date")
                                .and_then(|v| v.as_str())
                                .unwrap_or("")
                                .chars()
                                .take(10)
                                .collect::<String>();
                            let raw_body = entry
                                .get("body")
                                .and_then(|v| v.as_str())
                                .unwrap_or("");
                            let clean_body = strip_html_tags(raw_body)
                                .chars()
                                .take(240)
                                .collect::<String>();
                            let version_name = entry
                                .get("version")
                                .and_then(|v| v.as_str())
                                .unwrap_or(title);
                            items.push(NewsItem {
                                id: entry
                                    .get("id")
                                    .and_then(|v| v.as_str())
                                    .unwrap_or(version_name)
                                    .to_string(),
                                badge: badge.to_string(),
                                title: title.to_string(),
                                date,
                                summary: if clean_body.is_empty() {
                                    format!("Minecraft Java Edition {version_name} update.")
                                } else {
                                    clean_body
                                },
                                url: "https://www.minecraft.net/en-us/articles".to_string(),
                            });
                            if items.len() >= 4 {
                                break;
                            }
                        }
                    }
                }
            }
        }
    }

    if items.is_empty() {
        return Ok(NewsResponse {
            ok: true,
            source: "OFFLINE".to_string(),
            items: offline_news_fallback(),
        });
    }

    Ok(NewsResponse {
        ok: true,
        source: "LIVE".to_string(),
        items,
    })
}

fn url_encode_component(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len() * 3);
    for &b in raw.as_bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            b' ' => out.push_str("%20"),
            _ => {
                out.push('%');
                out.push_str(&format!("{:02X}", b));
            }
        }
    }
    out
}

fn sanitize_skin_filename(raw: &str) -> String {
    let mut out: String = raw
        .trim()
        .chars()
        .map(|c| {
            if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
                c
            } else if c.is_whitespace() {
                '_'
            } else {
                '-'
            }
        })
        .collect();
    while out.contains("__") {
        out = out.replace("__", "_");
    }
    let trimmed = out.trim_matches(|c| c == '_' || c == '-').to_string();
    if trimmed.is_empty() {
        "custom_skin".to_string()
    } else {
        trimmed.chars().take(48).collect()
    }
}

fn upgrade_texture_url(raw: &str) -> String {
    let trimmed = raw.trim();
    if let Some(rest) = trimmed.strip_prefix("http://textures.minecraft.net/") {
        format!("https://textures.minecraft.net/{rest}")
    } else if let Some(rest) = trimmed.strip_prefix("http://minotar.net/") {
        format!("https://minotar.net/{rest}")
    } else {
        trimmed.to_string()
    }
}

fn is_valid_ign(clean: &str) -> bool {
    clean.len() >= 3
        && clean.len() <= 16
        && clean
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_')
}

fn is_nsfw_skin_name(name: &str) -> bool {
    let lower = name.to_lowercase();
    const BLOCKED: &[&str] = &[
        "nsfw", "nude", "naked", "hentai", "porn", "xxx", "18+", "boob", "dick", "cock",
        "pussy", "stripper",
    ];
    BLOCKED.iter().any(|word| lower.contains(word))
}

async fn lookup_exact_ign_skin(client: &reqwest::Client, clean: &str) -> Option<SkinSearchItem> {
    if !is_valid_ign(clean) {
        return None;
    }

    // Primary: Mojang profile -> session texture PNG
    let profile_url = format!("https://api.mojang.com/users/profiles/minecraft/{clean}");
    if let Ok(prof_resp) = client.get(&profile_url).send().await {
        if prof_resp.status().is_success() {
            if let Ok(prof_json) = prof_resp.json::<serde_json::Value>().await {
                if let Some(uuid) = prof_json.get("id").and_then(|v| v.as_str()) {
                    let resolved_name = prof_json
                        .get("name")
                        .and_then(|v| v.as_str())
                        .unwrap_or(clean)
                        .to_string();
                    let sess_url = format!(
                        "https://sessionserver.mojang.com/session/minecraft/profile/{uuid}"
                    );
                    if let Ok(sess_resp) = client.get(&sess_url).send().await {
                        if sess_resp.status().is_success() {
                            if let Ok(sess_json) = sess_resp.json::<serde_json::Value>().await {
                                if let Some(props) =
                                    sess_json.get("properties").and_then(|v| v.as_array())
                                {
                                    for prop in props {
                                        if prop.get("name").and_then(|v| v.as_str())
                                            == Some("textures")
                                        {
                                            if let Some(val_b64) =
                                                prop.get("value").and_then(|v| v.as_str())
                                            {
                                                if let Some(decoded) = decode_base64(val_b64) {
                                                    if let Ok(tex_json) = serde_json::from_slice::<
                                                        serde_json::Value,
                                                    >(
                                                        &decoded
                                                    ) {
                                                        if let Some(skin_url) = tex_json
                                                            .pointer("/textures/SKIN/url")
                                                            .and_then(|v| v.as_str())
                                                        {
                                                            let tex_https =
                                                                upgrade_texture_url(skin_url);
                                                            if let Ok(img_resp) =
                                                                client.get(&tex_https).send().await
                                                            {
                                                                if img_resp.status().is_success() {
                                                                    if let Ok(bytes) =
                                                                        img_resp.bytes().await
                                                                    {
                                                                        if bytes.len() >= 8
                                                                            && &bytes[0..4]
                                                                                == b"\x89PNG"
                                                                        {
                                                                            let data_url = format!(
                                                                                "data:image/png;base64,{}",
                                                                                encode_base64(&bytes)
                                                                            );
                                                                            return Some(
                                                                                SkinSearchItem {
                                                                                    id: format!("ign-{resolved_name}"),
                                                                                    name: resolved_name,
                                                                                    source: "Exact IGN".to_string(),
                                                                                    texture_url: tex_https,
                                                                                    data_url: Some(data_url),
                                                                                },
                                                                            );
                                                                        }
                                                                    }
                                                                }
                                                            }
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // Secondary fallback: Minotar API (gracefully handles offline/404)
    let minotar_url = format!("https://minotar.net/skin/{clean}");
    if let Ok(resp) = client.get(&minotar_url).send().await {
        if resp.status().is_success() {
            if let Ok(bytes) = resp.bytes().await {
                if bytes.len() >= 8 && &bytes[0..4] == b"\x89PNG" {
                    let data_url = format!("data:image/png;base64,{}", encode_base64(&bytes));
                    return Some(SkinSearchItem {
                        id: format!("ign-{clean}"),
                        name: clean.to_string(),
                        source: "Exact IGN".to_string(),
                        texture_url: minotar_url,
                        data_url: Some(data_url),
                    });
                }
            }
        }
    }

    None
}

async fn query_mineskin_filter(
    client: &reqwest::Client,
    filter_term: &str,
) -> Vec<serde_json::Value> {
    let encoded = url_encode_component(filter_term);
    let url = format!("https://api.mineskin.org/get/list/0?size=24&filter={encoded}");
    if let Ok(resp) = client.get(&url).send().await {
        if resp.status().is_success() {
            if let Ok(json) = resp.json::<serde_json::Value>().await {
                if let Some(arr) = json.get("skins").and_then(|v| v.as_array()) {
                    return arr.clone();
                }
            }
        }
    }
    Vec::new()
}

fn score_skin_title(title: &str, query_lower: &str, tokens: &[String]) -> i32 {
    let tl = title.to_lowercase();
    let mut score = 0;
    if tl == query_lower {
        score += 1000;
    } else if tl.contains(query_lower) {
        score += 500;
    }
    let matched_tokens = tokens.iter().filter(|t| tl.contains(t.as_str())).count();
    if !tokens.is_empty() && matched_tokens == tokens.len() {
        score += 250;
    }
    score += (matched_tokens as i32) * 60;
    score
}

async fn fetch_mineskin_catalog(
    client: &reqwest::Client,
    query: &str,
) -> Vec<SkinSearchItem> {
    let tokens: Vec<String> = query
        .split_whitespace()
        .map(|s| s.trim().to_lowercase())
        .filter(|s| s.len() >= 2)
        .collect();

    let primary_token = tokens
        .iter()
        .find(|t| t.len() >= 3)
        .or_else(|| tokens.first())
        .cloned()
        .unwrap_or_default();

    let (full_hits, token_hits) = if tokens.len() > 1 && !primary_token.is_empty() && primary_token != query.to_lowercase() {
        tokio::join!(
            query_mineskin_filter(client, query),
            query_mineskin_filter(client, &primary_token)
        )
    } else {
        (query_mineskin_filter(client, query).await, Vec::new())
    };

    let mut seen_urls: HashSet<String> = HashSet::new();
    let mut ranked: Vec<(i32, SkinSearchItem)> = Vec::new();
    let query_lower = query.to_lowercase();

    for raw in full_hits.into_iter().chain(token_hits.into_iter()) {
        let tex_raw = raw
            .get("url")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        if tex_raw.is_empty() {
            continue;
        }
        let tex_url = upgrade_texture_url(tex_raw);
        if !seen_urls.insert(tex_url.clone()) {
            continue;
        }

        let raw_name = raw
            .get("name")
            .and_then(|v| v.as_str())
            .unwrap_or("")
            .trim();
        let display_name = if raw_name.is_empty() {
            let id_num = raw.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            format!("{query} #{id_num}")
        } else {
            raw_name.to_string()
        };

        if is_nsfw_skin_name(&display_name) {
            continue;
        }

        let id = raw
            .get("skinUuid")
            .and_then(|v| v.as_str())
            .map(str::to_string)
            .or_else(|| raw.get("id").and_then(|v| v.as_u64()).map(|n| format!("ms-{n}")))
            .unwrap_or_else(|| tex_url.clone());

        let score = score_skin_title(&display_name, &query_lower, &tokens);
        ranked.push((
            score,
            SkinSearchItem {
                id,
                name: display_name,
                source: "MineSkin".to_string(),
                texture_url: tex_url,
                data_url: None,
            },
        ));
    }

    ranked.sort_by(|a, b| b.0.cmp(&a.0));
    ranked.into_iter().take(18).map(|(_, item)| item).collect()
}

#[tauri::command]
pub async fn search_skins(query: String) -> Result<SkinSearchResponse, String> {
    let clean = query.split_whitespace().collect::<Vec<_>>().join(" ");
    if clean.is_empty() {
        return Ok(SkinSearchResponse {
            ok: false,
            query: clean,
            exact_ign: false,
            results: Vec::new(),
            message: Some("Enter a Minecraft username or skin keyword to search.".to_string()),
        });
    }

    let exact_ign = is_valid_ign(&clean);
    let client = match http_client(10) {
        Ok(c) => c,
        Err(_) => {
            return Ok(SkinSearchResponse {
                ok: false,
                query: clean.clone(),
                exact_ign,
                results: Vec::new(),
                message: Some(format!("Skin search is offline right now for '{clean}'.")),
            });
        }
    };

    let (ign_hit, catalog_hits) = tokio::join!(
        async {
            if exact_ign {
                lookup_exact_ign_skin(&client, &clean).await
            } else {
                None
            }
        },
        fetch_mineskin_catalog(&client, &clean)
    );

    let mut results: Vec<SkinSearchItem> = Vec::new();
    let mut seen_urls: HashSet<String> = HashSet::new();

    if let Some(hit) = ign_hit {
        seen_urls.insert(hit.texture_url.clone());
        results.push(hit);
    }

    for item in catalog_hits {
        if seen_urls.insert(item.texture_url.clone()) {
            results.push(item);
        }
    }

    if results.is_empty() {
        return Ok(SkinSearchResponse {
            ok: false,
            query: clean.clone(),
            exact_ign,
            results,
            message: Some(format!(
                "No skins found for '{clean}'. Try another keyword or Minecraft IGN."
            )),
        });
    }

    let message = if exact_ign && results.first().map(|r| r.source.as_str()) == Some("Exact IGN") {
        format!("Found player skin for '{clean}' plus {} tag match(es).", results.len().saturating_sub(1))
    } else {
        format!("Found {} skin(s) matching '{clean}'. Click any card to preview or install.", results.len())
    };

    Ok(SkinSearchResponse {
        ok: true,
        query: clean,
        exact_ign,
        results,
        message: Some(message),
    })
}

#[tauri::command]
pub async fn save_skin_to_instance(
    game_dir: String,
    skin_name: String,
    player_username: String,
    skin_src: String,
) -> Result<SaveSkinResponse, String> {
    let png_bytes: Vec<u8> = if let Some(b64_part) = skin_src.strip_prefix("data:image/png;base64,") {
        decode_base64(b64_part).ok_or_else(|| "Invalid PNG skin data.".to_string())?
    } else if skin_src.starts_with("https://") || skin_src.starts_with("http://") {
        let client = http_client(12)?;
        let safe_url = upgrade_texture_url(&skin_src);
        let resp = client
            .get(&safe_url)
            .send()
            .await
            .map_err(|e| format!("Failed to download skin texture: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Could not download skin texture (HTTP {}).", resp.status()));
        }
        let bytes = resp
            .bytes()
            .await
            .map_err(|e| format!("Failed reading skin PNG bytes: {e}"))?;
        bytes.to_vec()
    } else {
        return Err("Unsupported skin source format.".to_string());
    };

    if png_bytes.len() < 24 || &png_bytes[0..4] != b"\x89PNG" {
        return Err("Downloaded file is not a valid PNG skin texture.".to_string());
    }

    let base_dir = expand_tilde(&game_dir);
    let skins_dir = base_dir
        .join("CustomSkinLoader")
        .join("LocalSkin")
        .join("skins");
    tokio::fs::create_dir_all(&skins_dir)
        .await
        .map_err(|e| format!("Failed creating CustomSkinLoader folder '{}': {e}", skins_dir.display()))?;

    let safe_name = sanitize_skin_filename(&skin_name);
    let named_path = skins_dir.join(format!("{safe_name}.png"));
    tokio::fs::write(&named_path, &png_bytes)
        .await
        .map_err(|e| format!("Failed saving skin '{}': {e}", named_path.display()))?;

    let clean_player = player_username.trim();
    if !clean_player.is_empty() {
        let safe_player = sanitize_skin_filename(clean_player);
        let player_path = skins_dir.join(format!("{safe_player}.png"));
        if player_path != named_path {
            let _ = tokio::fs::write(&player_path, &png_bytes).await;
        }
    }

    let data_url = format!("data:image/png;base64,{}", encode_base64(&png_bytes));
    let saved_str = named_path.to_string_lossy().to_string();

    Ok(SaveSkinResponse {
        ok: true,
        saved_path: saved_str.clone(),
        data_url,
        message: format!("Saved '{skin_name}' to {saved_str}"),
    })
}

fn parse_java_major(ver_str: &str) -> u32 {
    let clean = ver_str.trim();
    if let Some(rest) = clean.strip_prefix("1.") {
        if let Some(num) = rest.split(|c: char| !c.is_ascii_digit()).next() {
            if let Ok(n) = num.parse::<u32>() {
                return n;
            }
        }
    }
    if let Some(num) = clean.split(|c: char| !c.is_ascii_digit()).next() {
        if let Ok(n) = num.parse::<u32>() {
            return n;
        }
    }
    17
}

fn probe_java_binary(bin: &Path) -> Option<JavaRuntimeInfo> {
    if !bin.is_file() {
        return None;
    }
    let mut cmd = std::process::Command::new(bin);
    cmd.arg("-version");
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x08000000);
    }
    let out = cmd.output().ok()?;
    let combined = format!(
        "{}\n{}",
        String::from_utf8_lossy(&out.stderr),
        String::from_utf8_lossy(&out.stdout)
    );
    let mut version = String::new();
    for line in combined.lines() {
        if let Some(start) = line.find('"') {
            if let Some(end_rel) = line[start + 1..].find('"') {
                version = line[start + 1..start + 1 + end_rel].to_string();
                break;
            }
        }
    }
    if version.is_empty() {
        return None;
    }
    let major = parse_java_major(&version);
    let lower = combined.to_lowercase();
    let vendor = if lower.contains("temurin") || lower.contains("adoptium") {
        "Eclipse Adoptium"
    } else if lower.contains("zulu") {
        "Azul Zulu"
    } else if lower.contains("corretto") {
        "Amazon Corretto"
    } else if lower.contains("microsoft") {
        "Microsoft OpenJDK"
    } else if lower.contains("graalvm") {
        "GraalVM"
    } else if lower.contains("openjdk") {
        "OpenJDK"
    } else {
        "Oracle / HotSpot"
    };

    Some(JavaRuntimeInfo {
        major,
        version,
        vendor: vendor.to_string(),
        arch: std::env::consts::ARCH.to_string(),
        path: bin.to_string_lossy().to_string(),
    })
}

fn collect_java_candidates() -> Vec<PathBuf> {
    let mut dirs: Vec<PathBuf> = Vec::new();
    let exe_name = if cfg!(target_os = "windows") {
        "java.exe"
    } else {
        "java"
    };

    if let Some(jh) = std::env::var_os("JAVA_HOME") {
        dirs.push(PathBuf::from(jh).join("bin").join(exe_name));
    }

    if let Some(path_env) = std::env::var_os("PATH") {
        for p in std::env::split_paths(&path_env) {
            let candidate = p.join(exe_name);
            if candidate.is_file() {
                dirs.push(candidate);
            }
        }
    }

    let mut search_roots: Vec<PathBuf> = Vec::new();
    #[cfg(target_os = "windows")]
    {
        for root in [
            "C:\\Program Files\\Java",
            "C:\\Program Files\\Eclipse Adoptium",
            "C:\\Program Files\\Zulu",
            "C:\\Program Files\\Microsoft",
            "C:\\Program Files\\BellSoft",
            "C:\\Program Files (x86)\\Java",
        ] {
            search_roots.push(PathBuf::from(root));
        }
        if let Some(local_app) = std::env::var_os("LOCALAPPDATA") {
            let lp = PathBuf::from(local_app);
            search_roots.push(lp.join("Programs").join("Eclipse Adoptium"));
        }
    }
    #[cfg(target_os = "linux")]
    {
        search_roots.push(PathBuf::from("/usr/lib/jvm"));
        search_roots.push(PathBuf::from("/usr/java"));
    }
    #[cfg(target_os = "macos")]
    {
        search_roots.push(PathBuf::from("/Library/Java/JavaVirtualMachines"));
    }

    if let Some(home) = home_dir() {
        search_roots.push(home.join(".jdks"));
        search_roots.push(home.join(".sdkman").join("candidates").join("java"));
        search_roots.push(home.join(".neoncraft").join("runtimes"));
        search_roots.push(home.join(".minecraft").join("runtime"));
    }

    for root in search_roots {
        if !root.is_dir() {
            continue;
        }
        if let Ok(entries) = std::fs::read_dir(&root) {
            for entry in entries.flatten() {
                let ep = entry.path();
                if !ep.is_dir() {
                    continue;
                }
                dirs.push(ep.join("bin").join(exe_name));
                dirs.push(ep.join("Contents").join("Home").join("bin").join(exe_name));
                // Nested Minecraft / Adoptium runtime folders
                if let Ok(sub) = std::fs::read_dir(&ep) {
                    for s in sub.flatten() {
                        let sp = s.path();
                        if sp.is_dir() {
                            dirs.push(sp.join("bin").join(exe_name));
                            dirs.push(
                                sp.join("windows-x64")
                                    .join(sp.file_name().unwrap_or_default())
                                    .join("bin")
                                    .join(exe_name),
                            );
                        }
                    }
                }
            }
        }
    }

    dirs
}

#[tauri::command]
pub async fn get_system_info() -> Result<SystemInfo, String> {
    tokio::task::spawn_blocking(|| {
        let mut sys = System::new();
        sys.refresh_memory();

        let total_bytes = sys.total_memory();
        let avail_bytes = sys.available_memory();
        let total_ram_mb = total_bytes / (1024 * 1024);
        let available_ram_mb = avail_bytes / (1024 * 1024);
        let total_ram_gb = (total_ram_mb as f64 / 1024.0 * 10.0).round() / 10.0;
        let available_ram_gb = (available_ram_mb as f64 / 1024.0 * 10.0).round() / 10.0;
        let low_ram_mode = total_ram_gb <= 6.5;

        let recommended_ram_gb = if total_ram_gb <= 4.5 {
            2
        } else if total_ram_gb <= 6.5 {
            3
        } else if total_ram_gb <= 10.5 {
            4
        } else if total_ram_gb <= 16.5 {
            6
        } else {
            8
        };

        let mut seen_paths = HashSet::new();
        let mut javas = Vec::new();
        for candidate in collect_java_candidates() {
            let canonical = std::fs::canonicalize(&candidate).unwrap_or(candidate);
            let key = canonical.to_string_lossy().to_string();
            if !seen_paths.insert(key) {
                continue;
            }
            if let Some(info) = probe_java_binary(&canonical) {
                javas.push(info);
            }
        }
        javas.sort_by(|a, b| b.major.cmp(&a.major).then(a.path.cmp(&b.path)));

        SystemInfo {
            total_ram_mb,
            available_ram_mb,
            total_ram_gb,
            available_ram_gb,
            recommended_ram_gb,
            low_ram_mode,
            os: std::env::consts::OS.to_string(),
            arch: std::env::consts::ARCH.to_string(),
            javas,
        }
    })
    .await
    .map_err(|e| format!("System scan failed: {e}"))
}

fn emit_mc_log(app: &AppHandle, stream: &str, line: impl Into<String>) {
    let _ = app.emit(
        "mc-log",
        McLogEvent {
            line: line.into(),
            stream: stream.to_string(),
        },
    );
}

fn resolve_launcher_data_dir(game_dir: &Path) -> PathBuf {
    if game_dir.join("versions").is_dir() && game_dir.join("libraries").is_dir() {
        return game_dir.to_path_buf();
    }
    if let Some(parent) = game_dir.parent() {
        if parent.file_name().and_then(|n| n.to_str()) == Some("instances") {
            if let Some(root) = parent.parent() {
                return root.to_path_buf();
            }
        }
    }
    home_dir()
        .unwrap_or_else(|| game_dir.to_path_buf())
        .join(".neoncraft")
}

fn current_mojang_os() -> &'static str {
    if cfg!(target_os = "windows") {
        "windows"
    } else if cfg!(target_os = "macos") {
        "osx"
    } else {
        "linux"
    }
}

fn eval_mojang_rules(
    rules: Option<&serde_json::Value>,
    has_custom_resolution: bool,
) -> bool {
    let Some(arr) = rules.and_then(|r| r.as_array()) else {
        return true;
    };
    if arr.is_empty() {
        return true;
    }

    let cur_os = current_mojang_os();
    let is_x86_32 = std::env::consts::ARCH == "x86";
    let mut allowed = false;

    for rule in arr {
        let action = rule
            .get("action")
            .and_then(|v| v.as_str())
            .unwrap_or("allow");

        let mut matches = true;

        if let Some(os_obj) = rule.get("os").and_then(|v| v.as_object()) {
            if let Some(name) = os_obj.get("name").and_then(|v| v.as_str()) {
                if name != cur_os {
                    matches = false;
                }
            }
            if let Some(arch) = os_obj.get("arch").and_then(|v| v.as_str()) {
                if (arch == "x86" && !is_x86_32) || (arch != "x86" && is_x86_32) {
                    matches = false;
                }
            }
        }

        if matches {
            if let Some(features) = rule.get("features").and_then(|v| v.as_object()) {
                for (k, v) in features {
                    let expected = v.as_bool().unwrap_or(false);
                    let actual = match k.as_str() {
                        "has_custom_resolution" => has_custom_resolution,
                        _ => false,
                    };
                    if expected != actual {
                        matches = false;
                        break;
                    }
                }
            }
        }

        if matches {
            allowed = action == "allow";
        }
    }

    allowed
}

fn maven_coord_to_rel_path(coord: &str) -> Option<String> {
    let (base, ext) = match coord.trim().split_once('@') {
        Some((b, e)) if !e.trim().is_empty() => (b.trim(), e.trim()),
        _ => (coord.trim(), "jar"),
    };
    let parts: Vec<&str> = base.split(':').collect();
    if parts.len() < 3 {
        return None;
    }
    let group_path = parts[0].replace('.', "/");
    let artifact = parts[1];
    let version = parts[2];
    let file_name = if parts.len() >= 4 && !parts[3].is_empty() {
        format!("{artifact}-{version}-{}.{ext}", parts[3])
    } else {
        format!("{artifact}-{version}.{ext}")
    };
    Some(format!("{group_path}/{artifact}/{version}/{file_name}"))
}

fn library_dedup_key(lib: &serde_json::Value) -> String {
    if let Some(name) = lib.get("name").and_then(|v| v.as_str()) {
        let base = name.split('@').next().unwrap_or(name);
        let parts: Vec<&str> = base.split(':').collect();
        if parts.len() >= 4 {
            return format!("{}:{}:{}", parts[0], parts[1], parts[3]);
        }
        if parts.len() >= 2 {
            return format!("{}:{}", parts[0], parts[1]);
        }
        return name.to_string();
    }
    lib.pointer("/downloads/artifact/path")
        .and_then(|v| v.as_str())
        .unwrap_or("")
        .to_string()
}

async fn download_to_file(
    client: &reqwest::Client,
    url: &str,
    dest: &Path,
    expected_size: Option<u64>,
) -> Result<(), String> {
    if let Some(parent) = dest.parent() {
        tokio::fs::create_dir_all(parent)
            .await
            .map_err(|e| format!("Failed creating directory '{}': {e}", parent.display()))?;
    }

    let resp = client
        .get(url)
        .send()
        .await
        .map_err(|e| format!("HTTP request failed for '{url}': {e}"))?;

    if !resp.status().is_success() {
        return Err(format!("HTTP {} downloading '{url}'", resp.status()));
    }

    let bytes = resp
        .bytes()
        .await
        .map_err(|e| format!("Failed reading bytes from '{url}': {e}"))?;

    if bytes.is_empty() {
        return Err(format!("Downloaded empty file from '{url}'"));
    }
    if let Some(sz) = expected_size {
        if sz > 0 && bytes.len() as u64 != sz {
            return Err(format!(
                "Size mismatch for '{}': expected {} bytes, got {} bytes",
                dest.display(),
                sz,
                bytes.len()
            ));
        }
    }

    let tmp_path = dest.with_extension("tmp_dl");
    tokio::fs::write(&tmp_path, &bytes)
        .await
        .map_err(|e| format!("Failed writing '{}': {e}", tmp_path.display()))?;
    tokio::fs::rename(&tmp_path, dest)
        .await
        .map_err(|e| format!("Failed moving '{}' to '{}': {e}", tmp_path.display(), dest.display()))?;

    Ok(())
}

fn file_matches_expected(path: &Path, expected_size: Option<u64>) -> bool {
    let Ok(meta) = std::fs::metadata(path) else {
        return false;
    };
    if !meta.is_file() || meta.len() == 0 {
        return false;
    }
    if let Some(sz) = expected_size {
        if sz > 0 && meta.len() != sz {
            return false;
        }
    }
    true
}

async fn ensure_vanilla_version_json(
    client: &reqwest::Client,
    data_dir: &Path,
    mc_version: &str,
    app: &AppHandle,
) -> Result<serde_json::Value, String> {
    let json_path = data_dir
        .join("versions")
        .join(mc_version)
        .join(format!("{mc_version}.json"));

    if json_path.is_file() {
        if let Ok(raw) = tokio::fs::read_to_string(&json_path).await {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&raw) {
                return Ok(val);
            }
        }
    }

    emit_mc_log(
        app,
        "info",
        format!("Downloading Minecraft {mc_version} version manifest..."),
    );

    let manifest_resp = client
        .get("https://piston-meta.mojang.com/mc/game/version_manifest_v2.json")
        .send()
        .await
        .map_err(|e| format!("Could not fetch Mojang version manifest: {e}"))?;
    if !manifest_resp.status().is_success() {
        return Err(format!(
            "Mojang version manifest returned HTTP {}",
            manifest_resp.status()
        ));
    }
    let manifest: serde_json::Value = manifest_resp
        .json()
        .await
        .map_err(|e| format!("Invalid Mojang version manifest JSON: {e}"))?;

    let ver_url = manifest
        .get("versions")
        .and_then(|v| v.as_array())
        .and_then(|arr| {
            arr.iter()
                .find(|entry| entry.get("id").and_then(|id| id.as_str()) == Some(mc_version))
        })
        .and_then(|entry| entry.get("url"))
        .and_then(|u| u.as_str())
        .ok_or_else(|| format!("Minecraft version '{mc_version}' not found in Mojang manifest."))?
        .to_string();

    download_to_file(client, &ver_url, &json_path, None).await?;
    let raw = tokio::fs::read_to_string(&json_path)
        .await
        .map_err(|e| format!("Failed reading '{}': {e}", json_path.display()))?;
    serde_json::from_str(&raw).map_err(|e| format!("Invalid JSON in '{}': {e}", json_path.display()))
}

async fn ensure_launcher_profiles(data_dir: &Path) -> Result<(), String> {
    let profiles_path = data_dir.join("launcher_profiles.json");
    if !profiles_path.exists() {
        tokio::fs::write(&profiles_path, r#"{"profiles":{}}"#)
            .await
            .map_err(|e| format!("Failed creating '{}': {e}", profiles_path.display()))?;
    }
    Ok(())
}

fn find_local_version_json(data_dir: &Path, prefix: &str, mc_version: &str) -> Option<String> {
    let versions_dir = data_dir.join("versions");
    let entries = std::fs::read_dir(&versions_dir).ok()?;
    let mut matches: Vec<String> = Vec::new();
    for entry in entries.flatten() {
        if !entry.path().is_dir() {
            continue;
        }
        let name = entry.file_name().to_string_lossy().to_string();
        let has_json = entry.path().join(format!("{name}.json")).is_file();
        if !has_json {
            continue;
        }
        if name.starts_with(prefix) && name.contains(mc_version) {
            matches.push(name);
        }
    }
    matches.sort();
    matches.pop()
}

fn console_java_for_installer(java_bin: &str) -> String {
    #[cfg(target_os = "windows")]
    {
        if java_bin.to_lowercase().ends_with("javaw.exe") {
            let candidate = format!("{}java.exe", &java_bin[..java_bin.len() - 9]);
            if Path::new(&candidate).is_file() {
                return candidate;
            }
        } else if java_bin.eq_ignore_ascii_case("javaw") {
            return "java".to_string();
        }
    }
    java_bin.to_string()
}

async fn run_installer_jar(
    app: &AppHandle,
    java_bin: &str,
    installer_jar: &Path,
    data_dir: &Path,
    label: &str,
) -> Result<(), String> {
    ensure_launcher_profiles(data_dir).await?;
    let installer_java = console_java_for_installer(java_bin);
    emit_mc_log(
        app,
        "info",
        format!("Running {label} installer (this may take a moment)..."),
    );

    let mut cmd = TokioCommand::new(&installer_java);
    cmd.arg("-jar")
        .arg(installer_jar)
        .arg("--installClient")
        .arg(data_dir)
        .current_dir(data_dir)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }

    let out = cmd
        .output()
        .await
        .map_err(|e| format!("Failed running {label} installer with '{installer_java}': {e}"))?;

    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr);
        let stdout = String::from_utf8_lossy(&out.stdout);
        let tail: String = stderr
            .lines()
            .chain(stdout.lines())
            .rev()
            .take(8)
            .collect::<Vec<_>>()
            .into_iter()
            .rev()
            .collect::<Vec<_>>()
            .join(" | ");
        return Err(format!(
            "{label} installer exited with {:?}: {}",
            out.status.code(),
            tail
        ));
    }

    emit_mc_log(app, "info", format!("{label} client installation completed."));
    Ok(())
}

async fn resolve_effective_version_id(
    client: &reqwest::Client,
    data_dir: &Path,
    req: &LaunchRequest,
    java_bin: &str,
    app: &AppHandle,
) -> Result<String, String> {
    let req_ver = req.version.trim();
    let mc_ver = req.mc_version.trim();
    let loader = req.loader.trim().to_lowercase();

    if loader.is_empty() || loader == "vanilla" {
        return Ok(if req_ver.is_empty() {
            mc_ver.to_string()
        } else {
            req_ver.to_string()
        });
    }

    let exact_json = data_dir
        .join("versions")
        .join(req_ver)
        .join(format!("{req_ver}.json"));
    if !req_ver.is_empty() && !req_ver.ends_with("-latest") && exact_json.is_file() {
        return Ok(req_ver.to_string());
    }

    if loader == "fabric" {
        if let Some(local) = find_local_version_json(data_dir, "fabric-loader-", mc_ver) {
            return Ok(local);
        }
        emit_mc_log(
            app,
            "info",
            format!("Resolving Fabric loader for Minecraft {mc_ver}..."),
        );
        let list_url = format!("https://meta.fabricmc.net/v2/versions/loader/{mc_ver}");
        let resp = client
            .get(&list_url)
            .send()
            .await
            .map_err(|e| format!("Failed querying Fabric Meta API: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Fabric Meta API returned HTTP {}", resp.status()));
        }
        let entries: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| format!("Invalid Fabric Meta JSON: {e}"))?;
        let requested_loader_ver = req_ver
            .strip_prefix("fabric-loader-")
            .and_then(|s| s.strip_suffix(&format!("-{mc_ver}")))
            .filter(|s| !s.is_empty() && *s != "latest");
        let picked_ver = entries
            .as_array()
            .and_then(|arr| {
                if let Some(wanted) = requested_loader_ver {
                    arr.iter()
                        .find(|e| e.pointer("/loader/version").and_then(|v| v.as_str()) == Some(wanted))
                } else {
                    arr.iter()
                        .find(|e| e.pointer("/loader/stable").and_then(|v| v.as_bool()) == Some(true))
                        .or_else(|| arr.first())
                }
            })
            .and_then(|e| e.pointer("/loader/version"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| format!("No Fabric loader found for Minecraft {mc_ver}."))?
            .to_string();

        let version_id = format!("fabric-loader-{picked_ver}-{mc_ver}");
        let profile_url =
            format!("https://meta.fabricmc.net/v2/versions/loader/{mc_ver}/{picked_ver}/profile/json");
        let dest = data_dir
            .join("versions")
            .join(&version_id)
            .join(format!("{version_id}.json"));
        download_to_file(client, &profile_url, &dest, None).await?;
        return Ok(version_id);
    }

    if loader == "quilt" {
        if let Some(local) = find_local_version_json(data_dir, "quilt-loader-", mc_ver) {
            return Ok(local);
        }
        emit_mc_log(
            app,
            "info",
            format!("Resolving Quilt loader for Minecraft {mc_ver}..."),
        );
        let list_url = format!("https://meta.quiltmc.org/v3/versions/loader/{mc_ver}");
        let resp = client
            .get(&list_url)
            .send()
            .await
            .map_err(|e| format!("Failed querying Quilt Meta API: {e}"))?;
        if !resp.status().is_success() {
            return Err(format!("Quilt Meta API returned HTTP {}", resp.status()));
        }
        let entries: serde_json::Value = resp
            .json()
            .await
            .map_err(|e| format!("Invalid Quilt Meta JSON: {e}"))?;
        let picked_ver = entries
            .as_array()
            .and_then(|arr| arr.first())
            .and_then(|e| e.pointer("/loader/version"))
            .and_then(|v| v.as_str())
            .ok_or_else(|| format!("No Quilt loader found for Minecraft {mc_ver}."))?
            .to_string();

        let version_id = format!("quilt-loader-{picked_ver}-{mc_ver}");
        let profile_url =
            format!("https://meta.quiltmc.org/v3/versions/loader/{mc_ver}/{picked_ver}/profile/json");
        let dest = data_dir
            .join("versions")
            .join(&version_id)
            .join(format!("{version_id}.json"));
        download_to_file(client, &profile_url, &dest, None).await?;
        return Ok(version_id);
    }

    if loader == "forge" {
        let prefix = format!("{mc_ver}-forge-");
        if let Some(local) = find_local_version_json(data_dir, &prefix, mc_ver) {
            return Ok(local);
        }

        emit_mc_log(
            app,
            "info",
            format!("Resolving Forge build for Minecraft {mc_ver}..."),
        );
        let requested_forge_ver = req_ver
            .strip_prefix(&prefix)
            .filter(|s| !s.is_empty() && *s != "latest")
            .map(str::to_string);

        let forge_ver = if let Some(v) = requested_forge_ver {
            v
        } else {
            let promos_resp = client
                .get("https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json")
                .send()
                .await
                .map_err(|e| format!("Failed fetching Forge promotions: {e}"))?;
            if !promos_resp.status().is_success() {
                return Err(format!(
                    "Forge promotions returned HTTP {}",
                    promos_resp.status()
                ));
            }
            let promos_json: serde_json::Value = promos_resp
                .json()
                .await
                .map_err(|e| format!("Invalid Forge promotions JSON: {e}"))?;
            let promos = promos_json
                .get("promos")
                .and_then(|v| v.as_object())
                .ok_or_else(|| "Missing 'promos' in Forge promotions JSON.".to_string())?;
            promos
                .get(&format!("{mc_ver}-recommended"))
                .or_else(|| promos.get(&format!("{mc_ver}-latest")))
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("No Forge build found for Minecraft {mc_ver}."))?
                .to_string()
        };

        let forge_full = format!("{mc_ver}-{forge_ver}");
        let installer_jar = data_dir
            .join("_loader_tmp")
            .join(format!("forge_{forge_full}"))
            .join(format!("forge-{forge_full}-installer.jar"));

        if !file_matches_expected(&installer_jar, None) {
            let installer_url = format!(
                "https://maven.minecraftforge.net/net/minecraftforge/forge/{forge_full}/forge-{forge_full}-installer.jar"
            );
            emit_mc_log(
                app,
                "info",
                format!("Downloading Forge {forge_full} installer..."),
            );
            download_to_file(client, &installer_url, &installer_jar, None).await?;
        }

        run_installer_jar(
            app,
            java_bin,
            &installer_jar,
            data_dir,
            &format!("Forge {forge_full}"),
        )
        .await?;

        let expected_id = format!("{mc_ver}-forge-{forge_ver}");
        if data_dir
            .join("versions")
            .join(&expected_id)
            .join(format!("{expected_id}.json"))
            .is_file()
        {
            return Ok(expected_id);
        }
        find_local_version_json(data_dir, &prefix, mc_ver)
            .ok_or_else(|| format!("Forge installer finished but '{expected_id}.json' was not created."))
    } else if loader == "neoforge" {
        if let Some(local) = find_local_version_json(data_dir, "neoforge-", "") {
            if local.contains(mc_ver) || req_ver == local {
                return Ok(local);
            }
        }
        // Check if an installer jar already exists under versions/neoforge-*
        let versions_dir = data_dir.join("versions");
        if let Ok(entries) = std::fs::read_dir(&versions_dir) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.starts_with("neoforge-") {
                    let installer = entry.path().join(format!("{name}-installer.jar"));
                    if installer.is_file() {
                        run_installer_jar(app, java_bin, &installer, data_dir, &name).await?;
                        if entry.path().join(format!("{name}.json")).is_file() {
                            return Ok(name);
                        }
                    }
                }
            }
        }
        Err(format!(
            "NeoForge profile for '{req_ver}' is not installed in '{}'.",
            versions_dir.display()
        ))
    } else {
        Ok(req_ver.to_string())
    }
}

struct PreparedLaunchPlan {
    main_class: String,
    resolved_version_id: String,
    jvm_args: Vec<String>,
    game_args: Vec<String>,
    jar_count: usize,
}

async fn prepare_minecraft_launch(
    app: &AppHandle,
    req: &LaunchRequest,
    game_dir_path: &Path,
    java_bin: &str,
) -> Result<PreparedLaunchPlan, String> {
    let client = http_client(30)?;
    let data_dir = resolve_launcher_data_dir(game_dir_path);
    let mc_ver = req.mc_version.trim();

    for sub in ["versions", "libraries", "assets/indexes", "assets/objects"] {
        tokio::fs::create_dir_all(data_dir.join(sub))
            .await
            .map_err(|e| format!("Failed creating '{}': {e}", data_dir.join(sub).display()))?;
    }

    // 1. Ensure base Minecraft JSON & client JAR
    let base_json = ensure_vanilla_version_json(&client, &data_dir, mc_ver, app).await?;
    let client_jar = data_dir
        .join("versions")
        .join(mc_ver)
        .join(format!("{mc_ver}.jar"));
    if let Some(client_dl) = base_json.pointer("/downloads/client") {
        let expected_size = client_dl.get("size").and_then(|v| v.as_u64());
        if !file_matches_expected(&client_jar, expected_size) {
            let url = client_dl
                .get("url")
                .and_then(|v| v.as_str())
                .ok_or_else(|| format!("Missing client JAR download URL in {mc_ver}.json"))?;
            emit_mc_log(
                app,
                "info",
                format!("Downloading Minecraft {mc_ver} client JAR..."),
            );
            download_to_file(&client, url, &client_jar, expected_size).await?;
        }
    }
    if !file_matches_expected(&client_jar, None) {
        return Err(format!(
            "Minecraft client JAR is missing or empty: '{}'",
            client_jar.display()
        ));
    }

    // 2. Resolve effective version ID (Vanilla / Fabric / Quilt / Forge / NeoForge)
    let resolved_version_id =
        resolve_effective_version_id(&client, &data_dir, req, java_bin, app).await?;

    let version_json_path = data_dir
        .join("versions")
        .join(&resolved_version_id)
        .join(format!("{resolved_version_id}.json"));
    let version_raw = tokio::fs::read_to_string(&version_json_path)
        .await
        .map_err(|e| {
            format!(
                "Failed reading version profile '{}': {e}",
                version_json_path.display()
            )
        })?;
    let version_json: serde_json::Value = serde_json::from_str(&version_raw)
        .map_err(|e| format!("Invalid JSON in '{}': {e}", version_json_path.display()))?;

    // 3. Merge parent JSON if inheritsFrom is set
    let parent_json: Option<serde_json::Value> =
        if let Some(parent_id) = version_json.get("inheritsFrom").and_then(|v| v.as_str()) {
            if parent_id == mc_ver {
                Some(base_json.clone())
            } else {
                let p_path = data_dir
                    .join("versions")
                    .join(parent_id)
                    .join(format!("{parent_id}.json"));
                let p_raw = tokio::fs::read_to_string(&p_path)
                    .await
                    .map_err(|e| format!("Missing parent version '{}': {e}", p_path.display()))?;
                Some(
                    serde_json::from_str(&p_raw)
                        .map_err(|e| format!("Invalid parent JSON '{}': {e}", p_path.display()))?,
                )
            }
        } else {
            None
        };

    let effective_base = parent_json.as_ref().unwrap_or(&version_json);
    let main_class = version_json
        .get("mainClass")
        .or_else(|| effective_base.get("mainClass"))
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .unwrap_or("net.minecraft.client.main.Main")
        .to_string();

    let asset_index_id = version_json
        .pointer("/assetIndex/id")
        .or_else(|| effective_base.pointer("/assetIndex/id"))
        .and_then(|v| v.as_str())
        .unwrap_or(mc_ver)
        .to_string();

    // Ensure asset index JSON exists
    let assets_dir = data_dir.join("assets");
    let asset_index_path = assets_dir
        .join("indexes")
        .join(format!("{asset_index_id}.json"));
    if !file_matches_expected(&asset_index_path, None) {
        if let Some(idx_url) = version_json
            .pointer("/assetIndex/url")
            .or_else(|| effective_base.pointer("/assetIndex/url"))
            .and_then(|v| v.as_str())
        {
            let _ = download_to_file(&client, idx_url, &asset_index_path, None).await;
        }
    }

    // 4. Collect & deduplicate libraries (child overrides parent for same group:artifact)
    let has_custom_resolution = req.width.is_some() || req.height.is_some();
    let mut merged_libs: Vec<serde_json::Value> = Vec::new();
    let mut seen_lib_keys: HashSet<String> = HashSet::new();

    if parent_json.is_some() {
        if let Some(child_libs) = version_json.get("libraries").and_then(|v| v.as_array()) {
            for lib in child_libs {
                if eval_mojang_rules(lib.get("rules"), has_custom_resolution) {
                    let key = library_dedup_key(lib);
                    if seen_lib_keys.insert(key) {
                        merged_libs.push(lib.clone());
                    }
                }
            }
        }
    }
    if let Some(base_libs) = effective_base.get("libraries").and_then(|v| v.as_array()) {
        for lib in base_libs {
            if eval_mojang_rules(lib.get("rules"), has_custom_resolution) {
                let key = library_dedup_key(lib);
                if seen_lib_keys.insert(key) {
                    merged_libs.push(lib.clone());
                }
            }
        }
    }

    // 5. Verify & download all required libraries
    let libraries_dir = data_dir.join("libraries");
    let natives_dir = {
        let ver_natives = data_dir
            .join("versions")
            .join(&resolved_version_id)
            .join("natives");
        if ver_natives.is_dir() {
            ver_natives
        } else {
            let mc_natives = data_dir.join("versions").join(mc_ver).join("natives");
            if mc_natives.is_dir() {
                mc_natives
            } else {
                let fallback = game_dir_path.join("natives");
                let _ = tokio::fs::create_dir_all(&fallback).await;
                fallback
            }
        }
    };

    let mut classpath_entries: Vec<PathBuf> = Vec::new();
    let mut seen_cp_paths: HashSet<PathBuf> = HashSet::new();
    let mut download_jobs: Vec<(String, PathBuf, Option<u64>)> = Vec::new();
    let mut missing_without_url: Vec<String> = Vec::new();

    for lib in &merged_libs {
        let name = lib.get("name").and_then(|v| v.as_str()).unwrap_or("");
        let artifact = lib.pointer("/downloads/artifact");

        let rel_path_opt = artifact
            .and_then(|a| a.get("path"))
            .and_then(|v| v.as_str())
            .filter(|s| !s.is_empty())
            .map(str::to_string)
            .or_else(|| maven_coord_to_rel_path(name));

        if let Some(rel_path) = rel_path_opt {
            let full_path = libraries_dir.join(rel_path.replace('/', std::path::MAIN_SEPARATOR_STR));
            let expected_size = artifact.and_then(|a| a.get("size")).and_then(|v| v.as_u64());

            if !file_matches_expected(&full_path, expected_size) {
                let url_opt = artifact
                    .and_then(|a| a.get("url"))
                    .and_then(|v| v.as_str())
                    .filter(|s| !s.is_empty())
                    .map(str::to_string)
                    .or_else(|| {
                        lib.get("url")
                            .and_then(|v| v.as_str())
                            .filter(|s| !s.is_empty())
                            .map(|base| format!("{}/{}", base.trim_end_matches('/'), rel_path))
                    })
                    .or_else(|| {
                        if !name.is_empty() && lib.get("downloads").is_none() {
                            Some(format!("https://libraries.minecraft.net/{rel_path}"))
                        } else {
                            None
                        }
                    });

                if let Some(url) = url_opt {
                    download_jobs.push((url, full_path.clone(), expected_size));
                } else {
                    missing_without_url.push(format!("{name} ({})", full_path.display()));
                }
            }

            if seen_cp_paths.insert(full_path.clone()) {
                classpath_entries.push(full_path);
            }
        }

        // Legacy natives classifier support (1.18 and older)
        let os_key = current_mojang_os();
        if let Some(native_key) = lib
            .pointer(&format!("/natives/{os_key}"))
            .and_then(|v| v.as_str())
        {
            let native_key_resolved = native_key.replace("${arch}", if cfg!(target_pointer_width = "64") { "64" } else { "32" });
            if let Some(cls) = lib.pointer(&format!("/downloads/classifiers/{native_key_resolved}")) {
                if let Some(rel) = cls.get("path").and_then(|v| v.as_str()) {
                    let native_jar = libraries_dir.join(rel.replace('/', std::path::MAIN_SEPARATOR_STR));
                    let sz = cls.get("size").and_then(|v| v.as_u64());
                    if !file_matches_expected(&native_jar, sz) {
                        if let Some(url) = cls.get("url").and_then(|v| v.as_str()).filter(|s| !s.is_empty()) {
                            download_jobs.push((url.to_string(), native_jar, sz));
                        }
                    }
                }
            }
        }
    }

    if !download_jobs.is_empty() {
        emit_mc_log(
            app,
            "info",
            format!(
                "Downloading {} missing/corrupt library file(s) for {}...",
                download_jobs.len(),
                resolved_version_id
            ),
        );

        let mut join_set = tokio::task::JoinSet::new();
        let semaphore = Arc::new(tokio::sync::Semaphore::new(8));
        for (url, dest, expected_size) in download_jobs {
            let permit = semaphore.clone();
            let c = client.clone();
            join_set.spawn(async move {
                let _guard = permit
                    .acquire()
                    .await
                    .map_err(|e| format!("Semaphore error: {e}"))?;
                download_to_file(&c, &url, &dest, expected_size).await
            });
        }

        let mut dl_errors: Vec<String> = Vec::new();
        while let Some(res) = join_set.join_next().await {
            match res {
                Ok(Ok(())) => {}
                Ok(Err(e)) => dl_errors.push(e),
                Err(e) => dl_errors.push(format!("Download task panicked: {e}")),
            }
        }
        if !dl_errors.is_empty() {
            return Err(format!(
                "Failed to download required libraries ({} error(s)): {}",
                dl_errors.len(),
                dl_errors.into_iter().take(3).collect::<Vec<_>>().join("; ")
            ));
        }
    }

    // Add Minecraft client JAR to classpath
    if seen_cp_paths.insert(client_jar.clone()) {
        classpath_entries.push(client_jar.clone());
    }

    // Verify every classpath JAR exists and is non-empty
    let missing_cp: Vec<String> = classpath_entries
        .iter()
        .filter(|p| !file_matches_expected(p, None))
        .map(|p| p.display().to_string())
        .collect();
    if !missing_cp.is_empty() || !missing_without_url.is_empty() {
        let mut combined = missing_without_url;
        combined.extend(missing_cp);
        return Err(format!(
            "Missing required JAR(s) on classpath: {}",
            combined.into_iter().take(5).collect::<Vec<_>>().join(", ")
        ));
    }

    let cp_sep = if cfg!(target_os = "windows") { ";" } else { ":" };
    let classpath = classpath_entries
        .iter()
        .map(|p| p.to_string_lossy().to_string())
        .collect::<Vec<_>>()
        .join(cp_sep);

    // 6. Build JVM & Game argument lists from version JSON
    let mut jvm_args: Vec<String> = Vec::new();
    let mut game_args: Vec<String> = Vec::new();

    let username = if req.username.trim().is_empty() {
        "Player"
    } else {
        req.username.trim()
    };
    let uuid = req.uuid.trim();
    let width_str = req.width.unwrap_or(854).max(320).to_string();
    let height_str = req.height.unwrap_or(480).max(240).to_string();

    let substitute = |raw: &str| -> String {
        raw.replace("${natives_directory}", &natives_dir.to_string_lossy())
            .replace("${launcher_name}", "kyro-craft")
            .replace("${launcher_version}", "8.0")
            .replace("${classpath}", &classpath)
            .replace("${classpath_separator}", cp_sep)
            .replace("${library_directory}", &libraries_dir.to_string_lossy())
            .replace("${version_name}", &resolved_version_id)
            .replace("${auth_player_name}", username)
            .replace("${game_directory}", &game_dir_path.to_string_lossy())
            .replace("${assets_root}", &assets_dir.to_string_lossy())
            .replace("${assets_index_name}", &asset_index_id)
            .replace("${auth_uuid}", uuid)
            .replace("${auth_access_token}", "0")
            .replace("${clientid}", "0")
            .replace("${auth_xuid}", "0")
            .replace("${user_type}", "msa")
            .replace("${version_type}", "release")
            .replace("${user_properties}", "{}")
            .replace("${resolution_width}", &width_str)
            .replace("${resolution_height}", &height_str)
    };

    let collect_arg_array = |arr_opt: Option<&serde_json::Value>, out: &mut Vec<String>| {
        let Some(arr) = arr_opt.and_then(|v| v.as_array()) else {
            return;
        };
        for item in arr {
            match item {
                serde_json::Value::String(s) => out.push(substitute(s)),
                serde_json::Value::Object(obj) => {
                    if eval_mojang_rules(obj.get("rules"), has_custom_resolution) {
                        match obj.get("value") {
                            Some(serde_json::Value::String(s)) => out.push(substitute(s)),
                            Some(serde_json::Value::Array(vals)) => {
                                for v in vals {
                                    if let Some(s) = v.as_str() {
                                        out.push(substitute(s));
                                    }
                                }
                            }
                            _ => {}
                        }
                    }
                }
                _ => {}
            }
        }
    };

    if parent_json.is_some() {
        collect_arg_array(effective_base.pointer("/arguments/jvm"), &mut jvm_args);
        collect_arg_array(version_json.pointer("/arguments/jvm"), &mut jvm_args);
    } else {
        collect_arg_array(version_json.pointer("/arguments/jvm"), &mut jvm_args);
    }

    if !jvm_args.iter().any(|a| a == "-cp" || a == "-classpath") {
        jvm_args.push(format!("-Djava.library.path={}", natives_dir.display()));
        jvm_args.push("-Dminecraft.launcher.brand=kyro-craft".to_string());
        jvm_args.push("-Dminecraft.launcher.version=8.0".to_string());
        jvm_args.push("-cp".to_string());
        jvm_args.push(classpath.clone());
    }

    if version_json.pointer("/arguments/game").is_some()
        || effective_base.pointer("/arguments/game").is_some()
    {
        if parent_json.is_some() {
            collect_arg_array(effective_base.pointer("/arguments/game"), &mut game_args);
            collect_arg_array(version_json.pointer("/arguments/game"), &mut game_args);
        } else {
            collect_arg_array(version_json.pointer("/arguments/game"), &mut game_args);
        }
    } else if let Some(legacy_args) = version_json
        .get("minecraftArguments")
        .or_else(|| effective_base.get("minecraftArguments"))
        .and_then(|v| v.as_str())
    {
        for tok in legacy_args.split_whitespace() {
            game_args.push(substitute(tok));
        }
    } else {
        for raw in [
            "--username",
            "${auth_player_name}",
            "--version",
            "${version_name}",
            "--gameDir",
            "${game_directory}",
            "--assetsDir",
            "${assets_root}",
            "--assetIndex",
            "${assets_index_name}",
            "--uuid",
            "${auth_uuid}",
            "--accessToken",
            "${auth_access_token}",
            "--versionType",
            "${version_type}",
            "--width",
            "${resolution_width}",
            "--height",
            "${resolution_height}",
        ] {
            game_args.push(substitute(raw));
        }
    }

    Ok(PreparedLaunchPlan {
        main_class,
        resolved_version_id,
        jvm_args,
        game_args,
        jar_count: classpath_entries.len(),
    })
}

fn split_jvm_args(raw: &str) -> Vec<String> {
    let mut args = Vec::new();
    let mut cur = String::new();
    let mut quote: Option<char> = None;

    for ch in raw.chars() {
        match quote {
            Some(q) if ch == q => quote = None,
            Some(_) => cur.push(ch),
            None if ch == '"' || ch == '\'' => quote = Some(ch),
            None if ch.is_whitespace() => {
                if !cur.is_empty() {
                    args.push(std::mem::take(&mut cur));
                }
            }
            None => cur.push(ch),
        }
    }
    if !cur.is_empty() {
        args.push(cur);
    }
    args
}

#[tauri::command]
pub async fn launch_minecraft(
    app: AppHandle,
    window: Window,
    state: State<'_, LauncherState>,
    req: LaunchRequest,
) -> Result<LaunchResult, String> {
    if state.is_running.load(Ordering::SeqCst) {
        return Err("Minecraft is already running.".to_string());
    }

    let game_dir_path = expand_tilde(&req.game_dir);
    if let Err(e) = tokio::fs::create_dir_all(&game_dir_path).await {
        return Err(format!(
            "Failed to prepare instance folder '{}': {e}",
            game_dir_path.display()
        ));
    }

    let java_bin = req
        .java_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            if cfg!(target_os = "windows") {
                "javaw".to_string()
            } else {
                "java".to_string()
            }
        });

    let safe_ram = req.ram_gb.clamp(1, 32);
    let min_heap_mb = if safe_ram <= 2 { 512 } else { 1024 };

    emit_mc_log(
        &app,
        "info",
        format!(
            "Preparing '{}' ({}, {}) with {} GB RAM...",
            req.instance_name, req.mc_version, req.loader, safe_ram
        ),
    );

    let plan = match prepare_minecraft_launch(&app, &req, &game_dir_path, &java_bin).await {
        Ok(p) => p,
        Err(err_msg) => {
            emit_mc_log(&app, "stderr", format!("Launch preparation failed: {err_msg}"));
            return Err(err_msg);
        }
    };

    let mut args: Vec<String> = Vec::new();
    args.push(format!("-Xmx{safe_ram}G"));
    args.push(format!("-Xms{min_heap_mb}M"));

    if let Some(extra) = &req.jvm_args {
        let mut skip_next = false;
        for flag in split_jvm_args(extra) {
            if skip_next {
                skip_next = false;
                continue;
            }
            if flag == "-cp" || flag == "-classpath" {
                skip_next = true;
                continue;
            }
            if !flag.starts_with("-Xmx") && !flag.starts_with("-Xms") {
                args.push(flag);
            }
        }
    }

    args.extend(plan.jvm_args.iter().cloned());
    args.push(plan.main_class.clone());
    args.extend(plan.game_args.iter().cloned());

    if req.fullscreen.unwrap_or(false) && !args.iter().any(|a| a == "--fullscreen") {
        args.push("--fullscreen".to_string());
    }

    if let Some(server) = req.server.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
        let (host, port) = match server.rsplit_once(':') {
            Some((h, p)) if !server.ends_with(']') && !h.is_empty() => {
                (h, if p.is_empty() { "25565" } else { p })
            }
            _ => (server, "25565"),
        };
        if req.quick_play.unwrap_or(true) {
            args.push("--quickPlayMultiplayer".to_string());
            args.push(format!("{host}:{port}"));
        } else {
            args.push("--server".to_string());
            args.push(host.to_string());
            args.push("--port".to_string());
            args.push(port.to_string());
        }
    }

    let preview_args: Vec<String> = {
        let mut out = Vec::with_capacity(args.len());
        let mut mask_cp = false;
        for a in &args {
            if mask_cp {
                out.push(format!("<{} JARs on classpath>", plan.jar_count));
                mask_cp = false;
            } else if a == "-cp" || a == "-classpath" {
                out.push(a.clone());
                mask_cp = true;
            } else {
                out.push(a.clone());
            }
        }
        out
    };
    let command_preview = format!("{} {}", java_bin, preview_args.join(" "));

    emit_mc_log(
        &app,
        "info",
        format!(
            "Classpath verified ({} JARs). Launching {} via {}...",
            plan.jar_count, plan.resolved_version_id, plan.main_class
        ),
    );

    let mut cmd = TokioCommand::new(&java_bin);
    cmd.args(&args)
        .current_dir(&game_dir_path)
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());

    #[cfg(target_os = "windows")]
    {
        cmd.creation_flags(0x08000000);
    }

    let mut child = match cmd.spawn() {
        Ok(c) => c,
        Err(e) => {
            let err_msg = format!(
                "Could not start Java ('{}'): {}. Install Java {} or scan Java in Settings.",
                java_bin,
                e,
                if req.mc_version.starts_with("1.16") || req.mc_version.starts_with("1.12") {
                    "8"
                } else if req.mc_version.starts_with("1.21") {
                    "21"
                } else {
                    "17"
                }
            );
            let _ = app.emit(
                "mc-log",
                McLogEvent {
                    line: err_msg.clone(),
                    stream: "stderr".to_string(),
                },
            );
            return Err(err_msg);
        }
    };

    let pid = child.id();
    state.is_running.store(true, Ordering::SeqCst);

    let minimize_flag = req.minimize_on_launch.unwrap_or(true);
    if minimize_flag {
        let _ = window.minimize();
    }

    if let Some(stdout) = child.stdout.take() {
        let app_handle = app.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stdout).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let _ = app_handle.emit(
                    "mc-log",
                    McLogEvent {
                        line,
                        stream: "stdout".to_string(),
                    },
                );
            }
        });
    }

    if let Some(stderr) = child.stderr.take() {
        let app_handle = app.clone();
        tokio::spawn(async move {
            let mut lines = BufReader::new(stderr).lines();
            while let Ok(Some(line)) = lines.next_line().await {
                let _ = app_handle.emit(
                    "mc-log",
                    McLogEvent {
                        line,
                        stream: "stderr".to_string(),
                    },
                );
            }
        });
    }

    let (kill_tx, kill_rx) = oneshot::channel::<()>();
    {
        let mut guard = state.kill_tx.lock().await;
        *guard = Some(kill_tx);
    }

    let running_flag = state.is_running.clone();
    let kill_slot = state.kill_tx.clone();
    let app_handle = app.clone();

    tokio::spawn(async move {
        let (code, killed) = tokio::select! {
            status = child.wait() => {
                let c = status.ok().and_then(|s| s.code());
                (c, false)
            }
            _ = kill_rx => {
                let _ = child.kill().await;
                let status = child.wait().await;
                let c = status.ok().and_then(|s| s.code());
                (c, true)
            }
        };

        {
            let mut guard = kill_slot.lock().await;
            *guard = None;
        }
        running_flag.store(false, Ordering::SeqCst);

        if minimize_flag {
            if let Some(main_win) = app_handle.get_webview_window("main") {
                let _ = main_win.unminimize();
                let _ = main_win.show();
                let _ = main_win.set_focus();
            }
        }

        let _ = app_handle.emit("mc-exit", McExitEvent { code, killed });
    });

    Ok(LaunchResult {
        ok: true,
        pid,
        java_path: java_bin,
        command_preview,
        message: format!("Launched '{}'", req.instance_name),
    })
}

#[tauri::command]
pub async fn kill_minecraft(state: State<'_, LauncherState>) -> Result<bool, String> {
    let mut guard = state.kill_tx.lock().await;
    if let Some(tx) = guard.take() {
        let _ = tx.send(());
        return Ok(true);
    }
    Ok(false)
}

#[tauri::command]
pub async fn check_instance_installed(
    game_dir: String,
    version: String,
    mc_version: String,
    loader: String,
) -> Result<InstallStatusResponse, String> {
    let game_dir_path = expand_tilde(&game_dir);
    let data_dir = resolve_launcher_data_dir(&game_dir_path);
    let mc_ver = mc_version.trim();
    let req_ver = version.trim();
    let loader_norm = loader.trim().to_lowercase();

    let mc_jar = data_dir
        .join("versions")
        .join(mc_ver)
        .join(format!("{mc_ver}.jar"));
    let mc_json = data_dir
        .join("versions")
        .join(mc_ver)
        .join(format!("{mc_ver}.json"));
    let base_ok = file_matches_expected(&mc_jar, None) && mc_json.is_file();

    let resolved_version = if !base_ok {
        None
    } else if loader_norm.is_empty() || loader_norm == "vanilla" {
        let target = if req_ver.is_empty() { mc_ver } else { req_ver };
        let target_json = data_dir
            .join("versions")
            .join(target)
            .join(format!("{target}.json"));
        if target_json.is_file() {
            Some(target.to_string())
        } else {
            None
        }
    } else {
        let exact_json = data_dir
            .join("versions")
            .join(req_ver)
            .join(format!("{req_ver}.json"));
        if !req_ver.is_empty() && !req_ver.ends_with("-latest") && exact_json.is_file() {
            Some(req_ver.to_string())
        } else {
            match loader_norm.as_str() {
                "fabric" => find_local_version_json(&data_dir, "fabric-loader-", mc_ver),
                "quilt" => find_local_version_json(&data_dir, "quilt-loader-", mc_ver),
                "forge" => find_local_version_json(&data_dir, &format!("{mc_ver}-forge-"), mc_ver),
                "neoforge" => find_local_version_json(&data_dir, "neoforge-", "")
                    .filter(|v| v.contains(mc_ver) || v == req_ver),
                _ => None,
            }
        }
    };

    let version_dir = resolved_version
        .as_deref()
        .map(|v| data_dir.join("versions").join(v))
        .unwrap_or_else(|| data_dir.join("versions").join(mc_ver))
        .to_string_lossy()
        .to_string();

    Ok(InstallStatusResponse {
        installed: base_ok && resolved_version.is_some(),
        resolved_version,
        instance_exists: game_dir_path.is_dir(),
        version_dir,
    })
}

#[tauri::command]
pub async fn install_minecraft_version(
    app: AppHandle,
    req: LaunchRequest,
) -> Result<InstallResult, String> {
    let game_dir_path = expand_tilde(&req.game_dir);
    tokio::fs::create_dir_all(&game_dir_path).await.map_err(|e| {
        format!(
            "Failed to prepare instance folder '{}': {e}",
            game_dir_path.display()
        )
    })?;

    let java_bin = req
        .java_path
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string)
        .unwrap_or_else(|| {
            if cfg!(target_os = "windows") {
                "javaw".to_string()
            } else {
                "java".to_string()
            }
        });

    emit_mc_log(
        &app,
        "info",
        format!(
            "Installing '{}' ({}, {})...",
            req.instance_name, req.mc_version, req.loader
        ),
    );

    let plan = match prepare_minecraft_launch(&app, &req, &game_dir_path, &java_bin).await {
        Ok(p) => p,
        Err(err_msg) => {
            emit_mc_log(&app, "stderr", format!("Install failed: {err_msg}"));
            return Err(err_msg);
        }
    };

    let msg = format!(
        "Installed {} ({} verified JARs).",
        plan.resolved_version_id, plan.jar_count
    );
    emit_mc_log(&app, "info", msg.clone());

    Ok(InstallResult {
        ok: true,
        resolved_version: plan.resolved_version_id,
        jar_count: plan.jar_count,
        message: msg,
    })
}

#[tauri::command]
pub async fn delete_instance_files(
    game_dir: String,
    version: String,
    mc_version: String,
    loader: String,
    delete_instance_dir: bool,
    delete_version_dir: bool,
) -> Result<DeleteResult, String> {
    let game_dir_path = expand_tilde(&game_dir);
    let data_dir = resolve_launcher_data_dir(&game_dir_path);
    let mut removed_paths: Vec<String> = Vec::new();

    if delete_instance_dir {
        let is_under_instances = game_dir_path
            .parent()
            .and_then(|p| p.file_name())
            .and_then(|n| n.to_str())
            == Some("instances");
        let is_not_root = game_dir_path != data_dir
            && home_dir().as_deref() != Some(game_dir_path.as_path());
        if is_under_instances && is_not_root && game_dir_path.is_dir() {
            tokio::fs::remove_dir_all(&game_dir_path)
                .await
                .map_err(|e| {
                    format!(
                        "Failed deleting instance folder '{}': {e}",
                        game_dir_path.display()
                    )
                })?;
            removed_paths.push(game_dir_path.to_string_lossy().to_string());
        }
    }

    if delete_version_dir {
        let mc_ver = mc_version.trim();
        let req_ver = version.trim();
        let loader_norm = loader.trim().to_lowercase();
        let target_ver = if loader_norm.is_empty() || loader_norm == "vanilla" {
            Some(if req_ver.is_empty() { mc_ver.to_string() } else { req_ver.to_string() })
        } else if !req_ver.is_empty()
            && !req_ver.ends_with("-latest")
            && data_dir.join("versions").join(req_ver).is_dir()
        {
            Some(req_ver.to_string())
        } else {
            match loader_norm.as_str() {
                "fabric" => find_local_version_json(&data_dir, "fabric-loader-", mc_ver),
                "quilt" => find_local_version_json(&data_dir, "quilt-loader-", mc_ver),
                "forge" => find_local_version_json(&data_dir, &format!("{mc_ver}-forge-"), mc_ver),
                "neoforge" => find_local_version_json(&data_dir, "neoforge-", "")
                    .filter(|v| v.contains(mc_ver) || v == req_ver),
                _ => None,
            }
        };

        if let Some(ver_id) = target_ver {
            let clean = ver_id.trim();
            if !clean.is_empty()
                && !clean.contains("..")
                && !clean.contains('/')
                && !clean.contains('\\')
            {
                let ver_dir = data_dir.join("versions").join(clean);
                if ver_dir.is_dir() {
                    tokio::fs::remove_dir_all(&ver_dir).await.map_err(|e| {
                        format!("Failed deleting version folder '{}': {e}", ver_dir.display())
                    })?;
                    removed_paths.push(ver_dir.to_string_lossy().to_string());
                }
            }
        }
    }

    Ok(DeleteResult {
        ok: true,
        message: if removed_paths.is_empty() {
            "Removed entry (no local files needed deletion).".to_string()
        } else {
            format!("Deleted {} folder(s) from disk.", removed_paths.len())
        },
        removed_paths,
    })
}

#[tauri::command]
pub async fn open_folder(app: AppHandle, path: String) -> Result<(), String> {
    let resolved = expand_tilde(&path);
    if !resolved.exists() {
        std::fs::create_dir_all(&resolved)
            .map_err(|e| format!("Could not create folder '{}': {e}", resolved.display()))?;
    }
    let resolved_str = resolved.to_string_lossy().to_string();
    app.opener()
        .open_path(&resolved_str, None::<&str>)
        .map_err(|e| format!("Could not open folder '{}': {e}", resolved_str))
}

fn parse_env_key_from_file(path: &Path, var_name: &str) -> Option<String> {
    let contents = std::fs::read_to_string(path).ok()?;
    for line in contents.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with('#') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            if k.trim() == var_name {
                let cleaned = v
                    .trim()
                    .trim_matches('"')
                    .trim_matches('\'')
                    .trim()
                    .to_string();
                if !cleaned.is_empty() {
                    return Some(cleaned);
                }
            }
        }
    }
    None
}

fn parse_json_key_from_file(path: &Path) -> Option<String> {
    let raw = std::fs::read_to_string(path).ok()?;
    let val: serde_json::Value = serde_json::from_str(&raw).ok()?;
    for field in ["curseforgeApiKey", "curseforge_api_key", "CURSEFORGE_API_KEY", "apiKey"] {
        if let Some(s) = val.get(field).and_then(|v| v.as_str()) {
            let trimmed = s.trim();
            if !trimmed.is_empty() {
                return Some(trimmed.to_string());
            }
        }
    }
    None
}

fn resolve_curseforge_api_key(app: &AppHandle) -> Option<String> {
    if let Ok(val) = std::env::var("CURSEFORGE_API_KEY") {
        let trimmed = val.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }
    if let Some(build_val) = option_env!("CURSEFORGE_API_KEY") {
        let trimmed = build_val.trim().to_string();
        if !trimmed.is_empty() {
            return Some(trimmed);
        }
    }

    let mut env_candidates = vec![PathBuf::from(".env")];
    if let Ok(exe_path) = std::env::current_exe() {
        if let Some(parent) = exe_path.parent() {
            env_candidates.push(parent.join(".env"));
        }
    }
    if let Some(home) = home_dir() {
        env_candidates.push(home.join(".neoncraft").join(".env"));
        env_candidates.push(home.join(".kyrocraft").join(".env"));
    }
    for env_path in env_candidates {
        if let Some(k) = parse_env_key_from_file(&env_path, "CURSEFORGE_API_KEY") {
            return Some(k);
        }
    }

    let mut json_candidates = Vec::new();
    if let Ok(cfg_dir) = app.path().app_config_dir() {
        json_candidates.push(cfg_dir.join("config.json"));
        json_candidates.push(cfg_dir.join("curseforge.json"));
    }
    if let Some(home) = home_dir() {
        json_candidates.push(home.join(".neoncraft").join("curseforge.json"));
        json_candidates.push(home.join(".neoncraft").join("config.json"));
        json_candidates.push(home.join(".kyrocraft").join("curseforge.json"));
        json_candidates.push(home.join(".kyrocraft").join("config.json"));
    }
    for json_path in json_candidates {
        if let Some(k) = parse_json_key_from_file(&json_path) {
            return Some(k);
        }
    }

    if let Some(home) = home_dir() {
        for txt in [
            home.join(".neoncraft").join("curseforge_key.txt"),
            home.join(".kyrocraft").join("curseforge_key.txt"),
        ] {
            if let Ok(raw) = std::fs::read_to_string(txt) {
                let trimmed = raw.trim().to_string();
                if !trimmed.is_empty() {
                    return Some(trimmed);
                }
            }
        }
    }

    None
}

fn map_cf_modloader_type(raw: &str) -> Option<u32> {
    let norm: String = raw
        .trim()
        .to_lowercase()
        .chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .collect();
    match norm.as_str() {
        "forge" => Some(1),
        "fabric" => Some(4),
        "quilt" => Some(5),
        "neoforge" | "newforge" => Some(6),
        _ => None,
    }
}

#[tauri::command]
pub async fn search_curseforge(
    app: AppHandle,
    req: CurseForgeSearchRequest,
) -> Result<ContentSearchResponse, String> {
    let api_key = resolve_curseforge_api_key(&app).ok_or_else(|| {
        "CURSEFORGE_API_KEY is missing. Set CURSEFORGE_API_KEY in env / .env or ~/.neoncraft/curseforge.json."
            .to_string()
    })?;

    let ct = req.content_type.trim().to_lowercase();
    let is_modpack = ct == "modpack";
    let class_id = match ct.as_str() {
        "modpack" => 4471u32,
        "resourcepack" => 12u32,
        "shader" => 6552u32,
        _ => 6u32,
    };

    let clean_query = req
        .query
        .as_deref()
        .unwrap_or("")
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    let sort_field = match req.sort.as_deref().unwrap_or("Popular") {
        "Most downloaded" => "6",
        "Recently updated" => "3",
        "Newest" => "11",
        _ => "2",
    };

    let mut params: Vec<(String, String)> = vec![
        ("gameId".to_string(), "432".to_string()),
        ("classId".to_string(), class_id.to_string()),
        ("sortField".to_string(), sort_field.to_string()),
        ("sortOrder".to_string(), "desc".to_string()),
        ("pageSize".to_string(), "20".to_string()),
        ("index".to_string(), req.offset.unwrap_or(0).to_string()),
    ];

    if !clean_query.is_empty() {
        params.push(("searchFilter".to_string(), clean_query.clone()));
    }

    let raw_mc = req.mc_version.as_deref().unwrap_or("").trim();
    let explicit_ver = req.explicit_version.unwrap_or(false);
    let send_mc = if is_modpack {
        explicit_ver && !raw_mc.is_empty() && !raw_mc.eq_ignore_ascii_case("all")
    } else {
        !raw_mc.is_empty() && !raw_mc.eq_ignore_ascii_case("all")
    };
    if send_mc {
        params.push(("gameVersion".to_string(), raw_mc.to_string()));
    }

    let raw_loader = req.loader.as_deref().unwrap_or("").trim();
    let explicit_loader = req.explicit_loader.unwrap_or(false);
    let send_loader = if is_modpack {
        explicit_loader
            .then(|| map_cf_modloader_type(raw_loader))
            .flatten()
    } else if ct == "mod" {
        map_cf_modloader_type(raw_loader)
    } else {
        None
    };
    if let Some(loader_id) = send_loader {
        params.push(("modLoaderType".to_string(), loader_id.to_string()));
    }

    let client = http_client(12)?;
    let resp = client
        .get("https://api.curseforge.com/v1/mods/search")
        .query(&params)
        .header("x-api-key", api_key)
        .header("Accept", "application/json")
        .send()
        .await
        .map_err(|e| format!("CurseForge request failed: {e}"))?;

    let status = resp.status();
    if !status.is_success() {
        let body = resp.text().await.unwrap_or_default();
        return Err(format!(
            "CurseForge HTTP {} ({}): {}",
            status.as_u16(),
            status.canonical_reason().unwrap_or("Error"),
            body
        ));
    }

    let data: serde_json::Value = resp
        .json()
        .await
        .map_err(|e| format!("Failed to parse CurseForge JSON response: {e}"))?;

    let list = data
        .get("data")
        .and_then(|v| v.as_array())
        .cloned()
        .unwrap_or_default();

    let hits: Vec<ContentSearchHit> = list
        .into_iter()
        .map(|m| {
            let id = m.get("id").and_then(|v| v.as_u64()).unwrap_or(0);
            let slug = m
                .get("slug")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let title = m
                .get("name")
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown")
                .to_string();
            let author = m
                .get("authors")
                .and_then(|v| v.as_array())
                .and_then(|a| a.first())
                .and_then(|u| u.get("name"))
                .and_then(|v| v.as_str())
                .unwrap_or("Unknown")
                .to_string();
            let description = m
                .get("summary")
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let downloads = m
                .get("downloadCount")
                .and_then(|v| v.as_u64())
                .unwrap_or(0);
            let icon_url = m
                .pointer("/logo/thumbnailUrl")
                .or_else(|| m.pointer("/logo/url"))
                .and_then(|v| v.as_str())
                .unwrap_or("")
                .to_string();
            let latest_idx = m
                .get("latestFilesIndexes")
                .and_then(|v| v.as_array())
                .and_then(|arr| arr.first());
            let inferred_mc = latest_idx
                .and_then(|idx| idx.get("gameVersion"))
                .and_then(|v| v.as_str())
                .unwrap_or(if send_mc { raw_mc } else { "" })
                .to_string();
            let inferred_loader = match latest_idx.and_then(|idx| idx.get("modLoader")).and_then(|v| v.as_u64()) {
                Some(6) => "NeoForge".to_string(),
                Some(4) => "Fabric".to_string(),
                Some(5) => "Quilt".to_string(),
                Some(1) => "Forge".to_string(),
                _ => {
                    if send_loader.is_some() {
                        raw_loader.to_string()
                    } else {
                        String::new()
                    }
                }
            };
            let fallback_section = if is_modpack { "modpacks" } else { "mc-mods" };
            let page_url = m
                .pointer("/links/websiteUrl")
                .and_then(|v| v.as_str())
                .map(str::to_string)
                .unwrap_or_else(|| format!("https://www.curseforge.com/minecraft/{fallback_section}/{slug}"));

            ContentSearchHit {
                source: "curseforge".to_string(),
                content_type: ct.clone(),
                project_id: id.to_string(),
                slug,
                title,
                author,
                description,
                downloads,
                icon_url,
                mc_version: inferred_mc,
                loader: inferred_loader,
                page_url,
            }
        })
        .collect();

    let total_hits = data
        .pointer("/pagination/totalCount")
        .and_then(|v| v.as_u64())
        .unwrap_or(hits.len() as u64);

    Ok(ContentSearchResponse {
        hits,
        total_hits,
        fallback_used: Some(false),
        error: None,
    })
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtTrackItem {
    pub source: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub id: String,
    pub title: String,
    pub artist: String,
    pub length: Option<u64>,
    pub thumbnail: String,
    pub url: String,
    pub genre: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct YtRelatedRequest {
    pub video_id: String,
    pub title: String,
    pub artist: String,
    pub seed_query: Option<String>,
    pub exclude_ids: Vec<String>,
    pub limit: Option<usize>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YtResolvePayload {
    pub ok: bool,
    pub mode: String,
    pub video_id: String,
    pub stream_url: Option<String>,
    pub length: Option<u64>,
}

fn extract_yt_id_rust(raw: &str) -> Option<String> {
    let s = raw.trim();
    if s.len() == 11 && s.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') {
        return Some(s.to_string());
    }
    for marker in ["v=", "youtu.be/", "/embed/", "/shorts/", "/live/"] {
        if let Some(pos) = s.find(marker) {
            let candidate: String = s[pos + marker.len()..]
                .chars()
                .take_while(|c| c.is_ascii_alphanumeric() || *c == '_' || *c == '-')
                .collect();
            if candidate.len() == 11 {
                return Some(candidate);
            }
        }
    }
    None
}

fn is_music_noise_title(title: &str) -> bool {
    let lower = title.to_lowercase();
    for bad in [
        "reaction",
        "reacts to",
        "unboxing",
        "podcast",
        "interview",
        "walkthrough",
        "gameplay",
        "tutorial",
        "#shorts",
    ] {
        if lower.contains(bad) {
            return true;
        }
    }
    false
}

fn youtube_web_client(timeout_secs: u64) -> Result<reqwest::Client, String> {
    reqwest::Client::builder()
        .user_agent("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36")
        .timeout(Duration::from_secs(timeout_secs))
        .build()
        .map_err(|e| format!("Failed to initialize YouTube HTTP client: {e}"))
}

fn parse_yt_duration_secs(raw: &str) -> Option<u64> {
    let clean = raw.trim();
    if clean.is_empty() {
        return None;
    }
    let parts: Vec<u64> = clean
        .split(':')
        .map(|p| p.trim().parse::<u64>().ok())
        .collect::<Option<Vec<u64>>>()?;
    match parts.as_slice() {
        [m, s] => Some(m * 60 + s),
        [h, m, s] => Some(h * 3600 + m * 60 + s),
        [s] => Some(*s),
        _ => None,
    }
}

fn extract_yt_runs_text(val: &serde_json::Value) -> String {
    if let Some(simple) = val.get("simpleText").and_then(|v| v.as_str()) {
        return simple.trim().to_string();
    }
    if let Some(runs) = val.get("runs").and_then(|v| v.as_array()) {
        let combined: String = runs
            .iter()
            .filter_map(|r| r.get("text").and_then(|t| t.as_str()))
            .collect();
        return combined.trim().to_string();
    }
    String::new()
}

fn extract_yt_initial_data(html: &str) -> Option<serde_json::Value> {
    let bytes = html.as_bytes();
    let markers = [
        "var ytInitialData = ",
        "window[\"ytInitialData\"] = ",
        "ytInitialData = ",
    ];

    for marker in markers {
        let Some(pos) = html.find(marker) else { continue };
        let after = pos + marker.len();
        let Some(rel_brace) = html[after..].find('{') else { continue };
        let start = after + rel_brace;

        let mut depth: usize = 0;
        let mut in_str = false;
        let mut escape = false;
        let mut end: Option<usize> = None;

        for (offset, &b) in bytes[start..].iter().enumerate() {
            if in_str {
                if escape {
                    escape = false;
                } else if b == b'\\' {
                    escape = true;
                } else if b == b'"' {
                    in_str = false;
                }
            } else {
                match b {
                    b'"' => in_str = true,
                    b'{' => depth += 1,
                    b'}' => {
                        depth = depth.saturating_sub(1);
                        if depth == 0 {
                            end = Some(start + offset + 1);
                            break;
                        }
                    }
                    _ => {}
                }
            }
        }

        if let Some(end_idx) = end {
            if let Ok(val) = serde_json::from_str::<serde_json::Value>(&html[start..end_idx]) {
                return Some(val);
            }
        }
    }

    None
}

fn parse_lockup_view_model(
    lvm: &serde_json::Value,
    genre: Option<&str>,
) -> Option<YtTrackItem> {
    let raw_id = lvm.get("contentId").and_then(|v| v.as_str()).unwrap_or("");
    let id = extract_yt_id_rust(raw_id)?;

    let title = lvm
        .pointer("/metadata/lockupMetadataViewModel/title/content")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())?
        .to_string();
    if is_music_noise_title(&title) {
        return None;
    }

    let mut length_secs: Option<u64> = None;
    if let Some(overlays) = lvm
        .pointer("/contentImage/thumbnailViewModel/overlays")
        .and_then(|v| v.as_array())
    {
        for ov in overlays {
            if let Some(badges) = ov
                .pointer("/thumbnailBottomOverlayViewModel/badges")
                .and_then(|v| v.as_array())
            {
                for b in badges {
                    if let Some(txt) = b
                        .pointer("/thumbnailBadgeViewModel/text")
                        .and_then(|v| v.as_str())
                    {
                        if txt.eq_ignore_ascii_case("LIVE") {
                            return None;
                        }
                        if let Some(sec) = parse_yt_duration_secs(txt) {
                            length_secs = Some(sec);
                            break;
                        }
                    }
                }
            }
        }
    }

    let sec = length_secs?;
    if sec < 30 || sec > 14400 {
        return None;
    }

    let artist = lvm
        .get("metadata")
        .and_then(|v| v.get("lockupMetadataViewModel"))
        .and_then(|v| v.get("metadata"))
        .and_then(|v| v.get("contentMetadataViewModel"))
        .and_then(|v| v.get("metadataRows"))
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .and_then(|v| v.get("metadataParts"))
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.first())
        .and_then(|v| v.pointer("/text/content"))
        .and_then(|v| v.as_str())
        .map(|s| s.trim_end_matches(" - Topic").trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "YouTube".to_string());

    let thumb = lvm
        .get("contentImage")
        .and_then(|v| v.get("thumbnailViewModel"))
        .and_then(|v| v.get("image"))
        .and_then(|v| v.get("sources"))
        .and_then(|v| v.as_array())
        .and_then(|arr| arr.last())
        .and_then(|s| s.get("url"))
        .and_then(|u| u.as_str())
        .filter(|s| !s.is_empty())
        .map(|u| {
            if u.starts_with("//") {
                format!("https:{u}")
            } else {
                u.to_string()
            }
        })
        .unwrap_or_else(|| format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg"));

    Some(YtTrackItem {
        source: "youtube".to_string(),
        kind: "video".to_string(),
        id: id.clone(),
        title,
        artist,
        length: Some(sec),
        thumbnail: thumb,
        url: format!("https://www.youtube.com/watch?v={id}"),
        genre: genre.map(str::to_string),
    })
}

fn collect_yt_video_renderers(
    node: &serde_json::Value,
    genre: Option<&str>,
    out: &mut Vec<YtTrackItem>,
    seen: &mut HashSet<String>,
    limit: usize,
) {
    if out.len() >= limit {
        return;
    }

    match node {
        serde_json::Value::Object(map) => {
            for renderer_key in ["videoRenderer", "compactVideoRenderer", "gridVideoRenderer"] {
                if let Some(vr) = map.get(renderer_key).and_then(|v| v.as_object()) {
                    let raw_id = vr.get("videoId").and_then(|v| v.as_str()).unwrap_or("");
                    if let Some(id) = extract_yt_id_rust(raw_id) {
                        if !seen.contains(&id) {
                            let is_live_badge = vr
                                .get("badges")
                                .and_then(|b| b.as_array())
                                .map(|arr| {
                                    arr.iter().any(|badge| {
                                        badge
                                            .pointer("/metadataBadgeRenderer/style")
                                            .and_then(|s| s.as_str())
                                            .map(|s| s.contains("LIVE"))
                                            .unwrap_or(false)
                                            || badge
                                                .pointer("/metadataBadgeRenderer/label")
                                                .and_then(|s| s.as_str())
                                                .map(|s| s.eq_ignore_ascii_case("LIVE"))
                                                .unwrap_or(false)
                                    })
                                })
                                .unwrap_or(false);

                            let length_str = vr
                                .get("lengthText")
                                .map(extract_yt_runs_text)
                                .unwrap_or_default();
                            let length_secs = parse_yt_duration_secs(&length_str);

                            let title = vr
                                .get("title")
                                .map(extract_yt_runs_text)
                                .filter(|s| !s.is_empty())
                                .unwrap_or_else(|| "Untitled Track".to_string());

                            let valid_duration = match length_secs {
                                Some(sec) => sec >= 30 && sec <= 14400,
                                None => false,
                            };

                            if !is_live_badge && valid_duration && !is_music_noise_title(&title) {
                                let artist_raw = vr
                                    .get("ownerText")
                                    .or_else(|| vr.get("longBylineText"))
                                    .or_else(|| vr.get("shortBylineText"))
                                    .map(extract_yt_runs_text)
                                    .filter(|s| !s.is_empty())
                                    .unwrap_or_else(|| "YouTube".to_string());
                                let artist = artist_raw
                                    .trim_end_matches(" - Topic")
                                    .trim()
                                    .to_string();

                                let thumb = vr
                                    .get("thumbnail")
                                    .and_then(|v| v.get("thumbnails"))
                                    .and_then(|v| v.as_array())
                                    .and_then(|arr| arr.last())
                                    .and_then(|t| t.get("url"))
                                    .and_then(|u| u.as_str())
                                    .filter(|s| !s.is_empty())
                                    .map(|u| {
                                        if u.starts_with("//") {
                                            format!("https:{u}")
                                        } else {
                                            u.to_string()
                                        }
                                    })
                                    .unwrap_or_else(|| {
                                        format!("https://i.ytimg.com/vi/{id}/hqdefault.jpg")
                                    });

                                seen.insert(id.clone());
                                out.push(YtTrackItem {
                                    source: "youtube".to_string(),
                                    kind: "video".to_string(),
                                    id: id.clone(),
                                    title,
                                    artist: if artist.is_empty() {
                                        "YouTube".to_string()
                                    } else {
                                        artist
                                    },
                                    length: length_secs,
                                    thumbnail: thumb,
                                    url: format!("https://www.youtube.com/watch?v={id}"),
                                    genre: genre.map(str::to_string),
                                });
                                if out.len() >= limit {
                                    return;
                                }
                            }
                        }
                    }
                }
            }

            if let Some(lvm) = map.get("lockupViewModel") {
                if let Some(item) = parse_lockup_view_model(lvm, genre) {
                    if seen.insert(item.id.clone()) {
                        out.push(item);
                        if out.len() >= limit {
                            return;
                        }
                    }
                }
            }

            for val in map.values() {
                if out.len() >= limit {
                    break;
                }
                collect_yt_video_renderers(val, genre, out, seen, limit);
            }
        }
        serde_json::Value::Array(arr) => {
            for val in arr {
                if out.len() >= limit {
                    break;
                }
                collect_yt_video_renderers(val, genre, out, seen, limit);
            }
        }
        _ => {}
    }
}

async fn fetch_youtube_html_search(
    query: &str,
    genre: Option<&str>,
    limit: usize,
    videos_only: bool,
) -> Vec<YtTrackItem> {
    let Ok(client) = youtube_web_client(8) else {
        return Vec::new();
    };
    let mut params: Vec<(&str, &str)> = vec![("search_query", query)];
    if videos_only {
        params.push(("sp", "EgIQAQ=="));
    }
    let resp = client
        .get("https://www.youtube.com/results")
        .query(&params)
        .header("Accept-Language", "en-US,en;q=0.9")
        .header(
            "Cookie",
            "CONSENT=YES+cb.20210328-17-p0.en+FX+678; SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjMwODI5LjA3X3AxGgJlbiADGgYIgJnPpwY;",
        )
        .send()
        .await;

    let Ok(r) = resp else {
        return Vec::new();
    };
    if !r.status().is_success() {
        return Vec::new();
    }
    let Ok(html) = r.text().await else {
        return Vec::new();
    };
    let Some(initial_data) = extract_yt_initial_data(&html) else {
        return Vec::new();
    };

    let mut out = Vec::new();
    let mut seen = HashSet::new();
    collect_yt_video_renderers(&initial_data, genre, &mut out, &mut seen, limit);
    out
}

async fn fetch_youtube_watch_related(
    video_id: &str,
    genre: Option<&str>,
    seen: &mut HashSet<String>,
    limit: usize,
) -> Vec<YtTrackItem> {
    let Ok(client) = youtube_web_client(8) else {
        return Vec::new();
    };
    let resp = client
        .get("https://www.youtube.com/watch")
        .query(&[("v", video_id)])
        .header("Accept-Language", "en-US,en;q=0.9")
        .header(
            "Cookie",
            "CONSENT=YES+cb.20210328-17-p0.en+FX+678; SOCS=CAISNQgDEitib3FfaWRlbnRpdHlmcm9udGVuZHVpc2VydmVyXzIwMjMwODI5LjA3X3AxGgJlbiADGgYIgJnPpwY;",
        )
        .send()
        .await;

    let Ok(r) = resp else {
        return Vec::new();
    };
    if !r.status().is_success() {
        return Vec::new();
    }
    let Ok(html) = r.text().await else {
        return Vec::new();
    };
    let Some(initial_data) = extract_yt_initial_data(&html) else {
        return Vec::new();
    };

    let secondary = initial_data
        .pointer("/contents/twoColumnWatchNextResults/secondaryResults/secondaryResults")
        .unwrap_or(&initial_data);

    let mut out = Vec::new();
    collect_yt_video_renderers(secondary, genre, &mut out, seen, limit);
    out
}

#[tauri::command]
pub async fn search_youtube(query: String) -> Result<Vec<YtTrackItem>, String> {
    let clean = query.split_whitespace().collect::<Vec<_>>().join(" ");
    let q = if clean.is_empty() {
        "lofi hip hop music".to_string()
    } else if clean.to_lowercase().contains("music")
        || clean.to_lowercase().contains("song")
        || clean.to_lowercase().contains("ost")
        || clean.to_lowercase().contains("lofi")
        || clean.to_lowercase().contains("lo-fi")
        || clean.to_lowercase().contains("phonk")
        || clean.split_whitespace().count() >= 3
    {
        clean.clone()
    } else {
        format!("{clean} music")
    };

    let genre = if clean.is_empty() { None } else { Some(clean.as_str()) };
    let mut results = fetch_youtube_html_search(&q, genre, 18, true).await;

    if results.len() < 6 {
        let mut seen: HashSet<String> = results.iter().map(|t| t.id.clone()).collect();
        for item in fetch_youtube_html_search(&q, genre, 18, false).await {
            if results.len() >= 18 {
                break;
            }
            if seen.insert(item.id.clone()) {
                results.push(item);
            }
        }
    }

    Ok(results)
}

#[tauri::command]
pub async fn search_youtube_music(query: String) -> Result<Vec<YtTrackItem>, String> {
    search_youtube(query).await
}

#[tauri::command]
pub async fn related_youtube_music(req: YtRelatedRequest) -> Result<Vec<YtTrackItem>, String> {
    let limit = req.limit.unwrap_or(8).clamp(1, 15);
    let mut seen: HashSet<String> = req.exclude_ids.into_iter().collect();
    if let Some(cur) = extract_yt_id_rust(&req.video_id) {
        seen.insert(cur);
    }
    let mut picks = Vec::new();
    let seed = req
        .seed_query
        .as_deref()
        .map(str::trim)
        .filter(|s| !s.is_empty())
        .map(str::to_string);

    if let Some(cur_id) = extract_yt_id_rust(&req.video_id) {
        for item in fetch_youtube_watch_related(&cur_id, seed.as_deref(), &mut seen, limit).await {
            if picks.len() >= limit {
                break;
            }
            picks.push(item);
        }
    }

    if picks.len() < limit {
        let search_q = seed
            .as_deref()
            .map(|s| format!("{s} music"))
            .unwrap_or_else(|| {
                let a = req.artist.trim();
                if !a.is_empty() && !a.eq_ignore_ascii_case("youtube") {
                    format!("{a} official audio")
                } else {
                    format!("{} music", req.title.trim())
                }
            });
        for item in fetch_youtube_html_search(&search_q, seed.as_deref(), limit * 2, true).await {
            if picks.len() >= limit {
                break;
            }
            if seen.insert(item.id.clone()) {
                picks.push(item);
            }
        }
    }

    Ok(picks)
}

#[tauri::command]
pub async fn resolve_youtube_audio(video_id: String) -> Result<YtResolvePayload, String> {
    let clean_id = extract_yt_id_rust(&video_id).ok_or_else(|| "Invalid YouTube ID".to_string())?;
    Ok(YtResolvePayload {
        ok: true,
        mode: "embed".to_string(),
        video_id: clean_id,
        stream_url: None,
        length: None,
    })
}

} // end mod commands

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .manage(LauncherState::default())
        .invoke_handler(tauri::generate_handler![
            commands::fetch_minecraft_news,
            commands::search_skins,
            commands::save_skin_to_instance,
            commands::search_curseforge,
            commands::search_youtube,
            commands::search_youtube_music,
            commands::related_youtube_music,
            commands::resolve_youtube_audio,
            commands::get_system_info,
            commands::launch_minecraft,
            commands::kill_minecraft,
            commands::check_instance_installed,
            commands::install_minecraft_version,
            commands::delete_instance_files,
            commands::open_folder,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Kyro Craft Launcher");
}
