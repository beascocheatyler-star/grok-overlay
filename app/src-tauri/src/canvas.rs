//! Read-only Canvas LMS client (REST API + personal access token).
//! Docs: https://canvas.instructure.com/doc/api/
//! Only GET requests are implemented on purpose. There is no code here that submits
//! assignments, quizzes or discussion posts (see the Academic Integrity section of README.md).

use serde_json::{json, Value};

const MAX_PAGES: usize = 10;

fn base(url: &str) -> Result<String, String> {
    let u = url.trim().trim_end_matches('/');
    if !u.starts_with("https://") {
        return Err("Canvas URL must start with https:// (e.g. https://canvas.txstate.edu)".into());
    }
    Ok(u.to_string())
}

/// Parse the RFC 5988 Link header Canvas uses for pagination.
fn next_link(headers: &reqwest::header::HeaderMap) -> Option<String> {
    let link = headers.get(reqwest::header::LINK)?.to_str().ok()?;
    link.split(',').find_map(|part| {
        let mut it = part.split(';');
        let url = it.next()?.trim().trim_start_matches('<').trim_end_matches('>');
        it.any(|p| p.trim() == "rel=\"next\"").then(|| url.to_string())
    })
}

async fn get(http: &reqwest::Client, base_url: &str, token: &str, path: &str) -> Result<Value, String> {
    let root = base(base_url)?;
    let mut url = format!("{root}{path}");
    let mut out: Vec<Value> = Vec::new();
    for _ in 0..MAX_PAGES {
        let resp = http
            .get(&url)
            .bearer_auth(token)
            .header("Accept", "application/json")
            .send()
            .await
            .map_err(|e| format!("Canvas network error: {e}"))?;
        let status = resp.status();
        let next = next_link(resp.headers());
        let text = resp.text().await.map_err(|e| e.to_string())?;
        if !status.is_success() {
            let hint = if status.as_u16() == 401 { " (token missing, expired or wrong Canvas URL)" } else { "" };
            return Err(format!("Canvas error {status}{hint}: {}", text.chars().take(300).collect::<String>()));
        }
        let v: Value = serde_json::from_str(&text).map_err(|e| format!("Canvas returned non-JSON: {e}"))?;
        match v {
            Value::Array(items) => out.extend(items),
            other => return Ok(other),
        }
        // Only follow pagination links on the same Canvas host (token must not leak elsewhere).
        match next {
            Some(n) if n.starts_with(&root) => url = n,
            _ => break,
        }
    }
    Ok(Value::Array(out))
}

pub async fn courses(http: &reqwest::Client, base_url: &str, token: &str) -> Result<Value, String> {
    let v = get(http, base_url, token, "/api/v1/courses?enrollment_state=active&per_page=50").await?;
    let list: Vec<Value> = v
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .filter(|c| c.get("name").is_some())
        .map(|c| json!({ "id": c["id"], "name": c["name"], "course_code": c["course_code"] }))
        .collect();
    Ok(Value::Array(list))
}

/// Upcoming work: one course's upcoming assignments, or the planner across all courses.
pub async fn upcoming(http: &reqwest::Client, base_url: &str, token: &str, course_id: Option<u64>) -> Result<Value, String> {
    if let Some(cid) = course_id {
        let v = get(http, base_url, token, &format!("/api/v1/courses/{cid}/assignments?bucket=upcoming&order_by=due_at&per_page=50")).await?;
        let list: Vec<Value> = v
            .as_array()
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .map(|a| json!({
                "course_id": cid, "assignment_id": a["id"], "title": a["name"],
                "due_at": a["due_at"], "type": "assignment", "html_url": a["html_url"],
                "points": a["points_possible"]
            }))
            .collect();
        return Ok(Value::Array(list));
    }
    let start = chrono::Local::now().format("%Y-%m-%d").to_string();
    let v = get(http, base_url, token, &format!("/api/v1/planner/items?start_date={start}&per_page=50")).await?;
    let list: Vec<Value> = v
        .as_array()
        .cloned()
        .unwrap_or_default()
        .into_iter()
        .map(|p| {
            let kind = p["plannable_type"].as_str().unwrap_or("").to_string();
            let pl = &p["plannable"];
            let assignment_id = if kind == "assignment" { p["plannable_id"].clone() } else { pl["assignment_id"].clone() };
            json!({
                "course_id": p["course_id"], "assignment_id": assignment_id,
                "title": pl["title"], "due_at": pl.get("due_at").cloned().unwrap_or(p["plannable_date"].clone()),
                "type": kind, "html_url": p["html_url"], "points": pl["points_possible"],
                "context_name": p["context_name"]
            })
        })
        .collect();
    Ok(Value::Array(list))
}

pub async fn assignment(http: &reqwest::Client, base_url: &str, token: &str, course_id: u64, assignment_id: u64) -> Result<Value, String> {
    let a = get(http, base_url, token, &format!("/api/v1/courses/{course_id}/assignments/{assignment_id}")).await?;
    Ok(json!({
        "id": a["id"], "course_id": course_id, "name": a["name"], "description_html": a["description"],
        "due_at": a["due_at"], "points_possible": a["points_possible"],
        "submission_types": a["submission_types"], "rubric": a["rubric"], "html_url": a["html_url"]
    }))
}
