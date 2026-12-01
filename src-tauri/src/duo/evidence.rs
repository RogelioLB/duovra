//! Evidencias que Duovra observa por sí misma (1.0.13).
//!
//! Lo que declara un agente no se da por bueno: Duovra consulta Git en el directorio de la
//! conversación (estado, archivos cambiados y diff acotado) y compara una huella del árbol antes y
//! después de cada fase de solo lectura. Nada de esto invoca a un proveedor.

use anyhow::Result;
use serde_json::{json, Value};
use std::path::Path;
use std::time::Duration;

use crate::worktrees::git;

const GIT_TIMEOUT: Duration = Duration::from_secs(20);
/// Diff que viaja al revisor: suficiente para orientar la revisión, que además puede leer el proyecto.
pub const DIFF_LIMIT: usize = 48_000;

/// Archivos cuyo contenido nunca se transfiere a otro proveedor (solo su nombre).
pub fn sensitive_path(path: &str) -> bool {
    let p = path.replace('\\', "/").to_lowercase();
    let name = p.rsplit('/').next().unwrap_or(&p);
    name.starts_with(".env")
        || name.ends_with(".pem") || name.ends_with(".key") || name.ends_with(".p12") || name.ends_with(".pfx")
        || name.ends_with(".keystore") || name.ends_with(".jks")
        || name.starts_with("id_rsa") || name.starts_with("id_ed25519") || name.starts_with("id_ecdsa")
        || name.contains("credential") || name.contains("secret")
        || name == ".npmrc" || name == ".pypirc" || name == ".netrc" || name == "auth.json"
        || p.contains("/.ssh/") || p.starts_with(".ssh/") || p.contains("/.aws/") || p.starts_with(".aws/")
}

/// Pathspecs de Git que excluyen esos archivos del diff.
const EXCLUDES: [&str; 14] = [
    ":(exclude,glob)**/.env*", ":(exclude,glob)**/*.pem", ":(exclude,glob)**/*.key", ":(exclude,glob)**/*.p12",
    ":(exclude,glob)**/*.pfx", ":(exclude,glob)**/id_rsa*", ":(exclude,glob)**/id_ed25519*", ":(exclude,glob)**/*credential*",
    ":(exclude,glob)**/*secret*", ":(exclude,glob)**/.npmrc", ":(exclude,glob)**/.netrc", ":(exclude,glob)**/auth.json",
    ":(exclude,glob)**/.ssh/**", ":(exclude,glob)**/.aws/**",
];

/// Redacción de alta confianza para texto de código: solo formatos inequívocos de credencial. A
/// diferencia de `redact_secrets` (pensada para diagnósticos), no oculta líneas de código corrientes
/// como `key: string`.
pub fn redact_code(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut in_key = false;
    for line in text.split_inclusive('\n') {
        if line.contains("-----BEGIN") && line.contains("PRIVATE KEY-----") {
            in_key = true;
            out.push_str("[clave privada oculta por Duovra]\n");
            continue;
        }
        if in_key {
            if line.contains("-----END") { in_key = false; }
            continue;
        }
        out.push_str(&redact_tokens(line));
    }
    out
}

fn redact_tokens(line: &str) -> String {
    let mut out = String::with_capacity(line.len());
    let mut word = String::new();
    let flush = |word: &mut String, out: &mut String| {
        let lower = word.to_ascii_lowercase();
        let secret = (lower.starts_with("sk-") && word.len() >= 20)
            || lower.starts_with("ghp_") || lower.starts_with("gho_") || lower.starts_with("github_pat_")
            || lower.starts_with("xoxb-") || lower.starts_with("xoxp-")
            || (word.starts_with("AKIA") && word.len() == 20 && word.chars().all(|c| c.is_ascii_uppercase() || c.is_ascii_digit()))
            || (lower.starts_with("eyj") && word.matches('.').count() == 2 && word.len() > 40);
        out.push_str(if secret { "[oculto]" } else { word });
        word.clear();
    };
    for c in line.chars() {
        if c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.') {
            word.push(c);
        } else {
            flush(&mut word, &mut out);
            out.push(c);
        }
    }
    flush(&mut word, &mut out);
    out
}

/// Estado de Git del directorio de trabajo. `None` si no es un repositorio o Git no responde.
pub async fn git_state(root: &Path) -> Option<Value> {
    let inside = git(root, &["rev-parse", "--is-inside-work-tree"], GIT_TIMEOUT).await.ok()?;
    if inside.code != Some(0) || inside.stdout.trim() != "true" {
        return None;
    }
    let head = git(root, &["rev-parse", "HEAD"], GIT_TIMEOUT).await.ok().filter(|o| o.code == Some(0)).map(|o| o.stdout.trim().to_owned());
    let branch = git(root, &["rev-parse", "--abbrev-ref", "HEAD"], GIT_TIMEOUT).await.ok().filter(|o| o.code == Some(0)).map(|o| o.stdout.trim().to_owned());
    let status = git(root, &["status", "--porcelain=v1", "--untracked-files=all", "-z"], GIT_TIMEOUT).await.ok()?;
    if status.code != Some(0) {
        return None;
    }
    let changed = parse_porcelain(&status.stdout);
    Some(json!({ "head": head, "branch": branch, "changed": changed }))
}

/// Rutas de `git status --porcelain=v1 -z` (con renombrados, la ruta nueva).
pub fn parse_porcelain(raw: &str) -> Vec<Value> {
    let mut out = Vec::new();
    let mut parts = raw.split('\0').filter(|s| !s.is_empty());
    while let Some(entry) = parts.next() {
        if entry.len() < 4 { continue; }
        let code = &entry[..2];
        let path = entry[3..].to_owned();
        if code.starts_with('R') || code.starts_with('C') {
            let _ = parts.next(); // ruta de origen
        }
        out.push(json!({ "code": code.trim(), "path": path }));
    }
    out
}

pub fn changed_paths(state: &Value) -> Vec<String> {
    state["changed"].as_array().into_iter().flatten().filter_map(|c| c["path"].as_str().map(str::to_owned)).collect()
}

/// Huella del árbol de trabajo: estado, diff respecto a HEAD y tamaño/fecha de los no rastreados.
/// Si cambia durante una fase de solo lectura, algo modificó el proyecto.
pub async fn fingerprint(root: &Path) -> Option<String> {
    let state = git_state(root).await?;
    let diff = git(root, &["diff", "HEAD", "--no-ext-diff", "--binary"], GIT_TIMEOUT).await.ok()
        .filter(|o| o.code == Some(0)).map(|o| o.stdout)
        // Sin commits todavía: el índice y el árbol bastan.
        .unwrap_or_default();
    let mut material = state.to_string();
    material.push_str(&diff);
    for c in state["changed"].as_array().into_iter().flatten() {
        if c["code"] == "??" {
            if let Some(p) = c["path"].as_str() {
                if let Ok(meta) = std::fs::metadata(root.join(p)) {
                    let modified = meta.modified().ok().and_then(|t| t.duration_since(std::time::UNIX_EPOCH).ok()).map(|d| d.as_nanos()).unwrap_or(0);
                    material.push_str(&format!("\n{p}:{}:{modified}", meta.len()));
                }
            }
        }
    }
    let digest = ring::digest::digest(&ring::digest::SHA256, material.as_bytes());
    Some(digest.as_ref().iter().map(|b| format!("{b:02x}")).collect())
}

/// Cambios efectivos para la revisión: resumen y diff acotado (sin archivos sensibles).
pub async fn changes(root: &Path, base: Option<&str>) -> Result<Value> {
    let Some(state) = git_state(root).await else {
        return Ok(json!({ "git": false }));
    };
    let mut args: Vec<&str> = vec!["diff", "--no-ext-diff", "--stat=200"];
    let base_ref = base.unwrap_or("HEAD");
    let has_head = state["head"].is_string();
    if has_head { args.push(base_ref); }
    args.push("--");
    args.push(".");
    args.extend(EXCLUDES);
    let stat = git(root, &args, GIT_TIMEOUT).await.map(|o| o.stdout).unwrap_or_default();
    let mut diff_args: Vec<&str> = vec!["diff", "--no-ext-diff", "--no-color"];
    if has_head { diff_args.push(base_ref); }
    diff_args.push("--");
    diff_args.push(".");
    diff_args.extend(EXCLUDES);
    let diff = git(root, &diff_args, GIT_TIMEOUT).await.map(|o| o.stdout).unwrap_or_default();
    let truncated = diff.len() > DIFF_LIMIT;
    let mut diff = if truncated {
        let mut cut = DIFF_LIMIT;
        while !diff.is_char_boundary(cut) { cut -= 1; }
        diff[..cut].to_owned()
    } else { diff };
    diff = redact_code(&diff);
    let paths = changed_paths(&state);
    let hidden: Vec<&String> = paths.iter().filter(|p| sensitive_path(p)).collect();
    let untracked: Vec<String> = state["changed"].as_array().into_iter().flatten()
        .filter(|c| c["code"] == "??").filter_map(|c| c["path"].as_str().map(str::to_owned)).collect();
    Ok(json!({
        "git": true, "head": state["head"], "branch": state["branch"], "base": base_ref,
        "changed": state["changed"], "stat": redact_code(&stat), "diff": diff, "truncated": truncated,
        "hidden": hidden, "untracked": untracked,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn archivos_sensibles() {
        for p in [".env", "config/.env.local", "keys/server.pem", "id_rsa", ".ssh/config", "aws_credentials.json", "app.secret.yml", "auth.json"] {
            assert!(sensitive_path(p), "{p}");
        }
        for p in ["src/env.ts", "README.md", "src/keyboard.ts", "src/keys.ts"] {
            assert!(!sensitive_path(p), "{p}");
        }
    }

    #[test]
    fn la_redaccion_de_codigo_no_rompe_el_codigo_corriente() {
        let code = "const key: string = props.key;\nconst token = useToken();\n";
        assert_eq!(redact_code(code), code);
        let leaked = "const k = 'sk-abcdefghijklmnopqrstuvwxyz0123';\nlet g = \"ghp_1234567890abcdef\";\n";
        let out = redact_code(leaked);
        assert!(!out.contains("sk-abcdef") && !out.contains("ghp_1234"), "{out}");
        let pem = "+-----BEGIN RSA PRIVATE KEY-----\n+MIIEow\n+-----END RSA PRIVATE KEY-----\nresto\n";
        let out = redact_code(pem);
        assert!(!out.contains("MIIEow") && out.contains("resto"), "{out}");
    }

    #[test]
    fn porcelain_con_renombrados() {
        let raw = " M src/a.ts\0R  nuevo.ts\0viejo.ts\0?? notas.md\0";
        let parsed = parse_porcelain(raw);
        let paths: Vec<_> = parsed.iter().map(|v| v["path"].as_str().unwrap()).collect();
        assert_eq!(paths, vec!["src/a.ts", "nuevo.ts", "notas.md"]);
        assert_eq!(parsed[2]["code"], "??");
    }
}
