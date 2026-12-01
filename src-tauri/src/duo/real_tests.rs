//! Duo Mode con proveedores REALES (1.0.13). Ignoradas por defecto y además inertes sin
//! `DUOVRA_DUO_REAL`: nunca corren en CI ni en `cargo test` normal.
//!
//! Studio real, SQLite temporal y un proyecto sintético (Git, sin datos personales) en la carpeta
//! temporal. Usa las CLI instaladas con las cuentas que ya tienen iniciada sesión; no toca la base de
//! datos de Duovra del usuario. Cada prueba es una única ejecución Verificada: Claude planifica →
//! Codex construye → Claude revisa.
//!
//! - `DUOVRA_DUO_REAL=economy`: Claude Haiku 5.5 / Medio y Codex Luna 6.0 / Alto (política de pruebas).
//! - `DUOVRA_DUO_REAL=main`: configuración principal autorizada expresamente por el usuario el
//!   30-11-2026: alias `opus` (arquitecto y revisor) y Sol resuelto con el catálogo efectivo.
//!
//! Informe JSON en `DUOVRA_DUO_REAL_OUT` (carpeta). Ejecución: `cargo test --lib duo::real_tests -- --ignored --test-threads=1`.

use super::*;
use crate::agents::sim_tests::Sim;
use std::time::Duration;
use tauri::Listener;

const TEST_FILE: &str = r#"import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clamp } from './clamp.mjs';

test('deja igual un valor dentro del intervalo', () => assert.equal(clamp(5, 0, 10), 5));
test('sube al mínimo', () => assert.equal(clamp(-3, 0, 10), 0));
test('baja al máximo', () => assert.equal(clamp(42, 0, 10), 10));
test('admite los extremos', () => { assert.equal(clamp(0, 0, 10), 0); assert.equal(clamp(10, 0, 10), 10); });
test('lanza RangeError si min > max', () => assert.throws(() => clamp(1, 5, 2), RangeError));
"#;

const REQUEST: &str = "Implementa la función `clamp(value, min, max)` en un archivo nuevo `clamp.mjs` (exportación con nombre) \
para que pasen las pruebas de `clamp.test.mjs`. Criterios de aceptación: `node --test` termina con código 0; \
devuelve `min` si value < min, `max` si value > max y `value` en otro caso; lanza `RangeError` si min > max. \
No modifiques `clamp.test.mjs`, no añadas dependencias y no hagas commit. Es una tarea pequeña: plan breve.";

fn git(dir: &std::path::Path, args: &[&str]) -> String {
    let out = std::process::Command::new("git").current_dir(dir).args(args).output().expect("git");
    assert!(out.status.success(), "git {args:?}: {}", String::from_utf8_lossy(&out.stderr));
    String::from_utf8_lossy(&out.stdout).into_owned()
}

/// Igual que `preferredModel` de `src/lib/duo.ts`: alias exacto, si no el predeterminado de la
/// familia, si no el primero de la familia. Nunca inventa un identificador.
fn preferred(models: &[Value], family: &str) -> Option<Value> {
    let is_family = |m: &Value| format!("{} {}", m["id"].as_str().unwrap_or(""), m["label"].as_str().unwrap_or(""))
        .to_lowercase().split(|c: char| !c.is_ascii_alphanumeric()).any(|w| w == family);
    models.iter().find(|m| m["id"].as_str().is_some_and(|id| id.eq_ignore_ascii_case(family))).cloned()
        .or_else(|| models.iter().find(|m| m["isDefault"] == true && is_family(m)).cloned())
        .or_else(|| models.iter().find(|m| is_family(m)).cloned())
}

fn efforts(m: &Value) -> Vec<String> {
    m["efforts"].as_array().into_iter().flatten().filter_map(Value::as_str).map(str::to_owned).collect()
}

async fn run_real(kind: &str) {
    if std::env::var("DUOVRA_DUO_REAL").ok().as_deref() != Some(kind) {
        eprintln!("omitida: DUOVRA_DUO_REAL != {kind}");
        return;
    }
    let out_dir = std::path::PathBuf::from(std::env::var("DUOVRA_DUO_REAL_OUT").expect("DUOVRA_DUO_REAL_OUT"));
    std::fs::create_dir_all(&out_dir).unwrap();
    let sim = Sim::new(&format!("real-{kind}"));
    let project = sim.dir.join("project");
    git(&project, &["init", "-q"]);
    git(&project, &["config", "user.email", "qa@qa.invalid"]);
    git(&project, &["config", "user.name", "QA"]);
    std::fs::write(project.join("package.json"), "{\n  \"name\": \"duo-qa\",\n  \"private\": true,\n  \"type\": \"module\",\n  \"scripts\": { \"test\": \"node --test\" }\n}\n").unwrap();
    std::fs::write(project.join("clamp.test.mjs"), TEST_FILE).unwrap();
    std::fs::write(project.join("README.md"), "# Proyecto sintético de QA de Duo Mode\n").unwrap();
    git(&project, &["add", "."]);
    git(&project, &["commit", "-q", "-m", "inicio"]);
    let head = git(&project, &["rev-parse", "HEAD"]).trim().to_owned();

    // Catálogos efectivos (sin inferencia: `initialize` y `model/list`).
    let claude_cat = crate::agents::capabilities::catalog(&sim.studio, "claude", false, sim.studio.provider_target("claude", None).unwrap()).await.expect("catálogo Claude");
    let codex_cat = crate::agents::capabilities::catalog(&sim.studio, "codex", false, sim.studio.provider_target("codex", None).unwrap()).await.expect("catálogo Codex");
    let claude_models = claude_cat["models"].as_array().cloned().unwrap_or_default();
    let codex_models = codex_cat["models"].as_array().cloned().unwrap_or_default();
    let find = |models: &[Value], id: &str| models.iter().find(|m| m["id"] == id).cloned();
    let (claude_model, claude_effort, codex_model, codex_effort) = if kind == "economy" {
        let h = find(&claude_models, "haiku").expect("NOT TESTED: «haiku» no figura en el catálogo de Claude Code");
        let l = find(&codex_models, "gpt-6-luna").expect("NOT TESTED: «gpt-6-luna» no figura en el catálogo de Codex");
        assert!(efforts(&h).contains(&"medium".into()) && efforts(&l).contains(&"high".into()), "esfuerzos de la política no disponibles");
        (h, Some("medium".to_owned()), l, Some("high".to_owned()))
    } else {
        let o = find(&claude_models, "opus").expect("NOT TESTED: el alias «opus» no figura en el catálogo de Claude Code");
        let s = preferred(&codex_models, "sol").expect("NOT TESTED: ningún modelo Sol en el catálogo de Codex");
        // Mismos esfuerzos que propone la interfaz: `high` para Opus si lo admite; el predeterminado de Sol.
        let oe = efforts(&o).contains(&"high".into()).then(|| "high".to_owned());
        let se = s["defaultEffort"].as_str().map(str::to_owned);
        (o, oe, s, se)
    };
    let role = |m: &Value, e: &Option<String>| json!({ "model": m["id"], "effort": e });

    // Eventos que alimentan la interfaz y Activity Center; aprobaciones de herramientas respondidas
    // como lo haría el usuario (solo dentro de esta conversación) y anotadas.
    let events = Arc::new(Mutex::new(Vec::<Value>::new()));
    let approvals = Arc::new(Mutex::new(Vec::<Value>::new()));
    let (ev, ap) = (events.clone(), approvals.clone());
    let conv = sim.conversation.clone();
    let studio = sim.studio.clone();
    let rt = tokio::runtime::Handle::current();
    let h1 = crate::agents::sim_tests::app().listen("duo-event", move |e| {
        if let Ok(v) = serde_json::from_str::<Value>(e.payload()) { ev.lock().push(v); }
    });
    let h2 = crate::agents::sim_tests::app().listen("run-event", move |e| {
        let Ok(v) = serde_json::from_str::<Value>(e.payload()) else { return };
        if v["type"] != "approval" || v["conversationId"] != conv.as_str() { return; }
        ap.lock().push(v.clone());
        let (studio, id) = (studio.clone(), v["approvalId"].as_str().unwrap_or_default().to_owned());
        rt.spawn(async move { let _ = studio.respond_approval(&id, "accept").await; });
    });

    let req: StartRequest = serde_json::from_value(json!({
        "conversationId": sim.conversation, "text": REQUEST, "modality": state::VERIFIED,
        "config": { "architect": role(&claude_model, &claude_effort), "builder": role(&codex_model, &codex_effort),
            "reviewer": role(&claude_model, &claude_effort), "approval": "auto", "maxMinutes": 30 },
    })).unwrap();
    let started = std::time::Instant::now();
    let view = start(&sim.studio, req).await.expect("inicio Duo");
    let id = view["run"]["id"].as_str().unwrap().to_owned();
    let finals = [state::COMPLETED, state::COMPLETED_WITH_NOTES, state::INCOMPLETE, state::AWAITING_INTERVENTION, state::FAILED, state::CANCELLED];
    let run = sim.until("fin de la ejecución Duo real", Duration::from_secs(40 * 60), |s| {
        let run = s.studio.db.duo_get(&id).unwrap();
        (finals.contains(&run.state.as_str()) && s.studio.active_runs().is_empty()).then_some(run)
    }).await;
    let elapsed = started.elapsed();
    crate::agents::sim_tests::app().unlisten(h1);
    crate::agents::sim_tests::app().unlisten(h2);

    let phases = sim.studio.db.duo_phases(&id).unwrap();
    let messages = sim.studio.db.list_messages(&sim.conversation).unwrap();
    let node_test = std::process::Command::new("node").arg("--test").current_dir(&project).output().expect("node --test");
    let status = git(&project, &["status", "--porcelain"]);
    let test_untouched = std::fs::read_to_string(project.join("clamp.test.mjs")).unwrap() == TEST_FILE;
    let head_after = git(&project, &["rev-parse", "HEAD"]).trim().to_owned();
    let plan_phase = phases.iter().find(|p| p.kind == "plan");
    let duo_states: Vec<Value> = events.lock().iter().filter_map(|e| e.get("run").and_then(|r| r.get("state")).cloned()
        .or_else(|| e.get("state").cloned())).collect();

    let report = json!({
        "kind": kind, "at": now_ms(), "elapsedSec": elapsed.as_secs(),
        "models": { "architect": claude_model["id"], "architectEffort": claude_effort, "builder": codex_model["id"], "builderEffort": codex_effort,
            "codexCatalog": codex_models.iter().map(|m| json!({ "id": m["id"], "isDefault": m["isDefault"] })).collect::<Vec<_>>() },
        "state": run.state, "detail": run.detail, "summary": run.summary, "planVersion": run.plan_version, "approval": run.approval,
        "phases": phases.iter().map(|p| json!({ "kind": p.kind, "agent": p.agent, "model": p.model, "effort": p.effort, "status": p.status,
            "cycle": p.cycle, "problems": p.problems, "error": p.error, "warnings": p.warnings, "evidence": p.evidence })).collect::<Vec<_>>(),
        "messages": messages.iter().map(|m| json!({ "role": m.role, "agent": m.agent, "model": m.model, "status": m.status,
            "duo": m.context_note.get("duo"), "usage": m.usage, "chars": m.content.chars().count(),
            "content": if m.role == "assistant" { m.content.clone() } else { m.content.chars().take(600).collect::<String>() } })).collect::<Vec<_>>(),
        "planReadOnly": plan_phase.map(|p| p.evidence.clone()),
        "duoEventStates": duo_states, "duoEvents": events.lock().len(), "toolApprovals": approvals.lock().clone(),
        "project": { "headBefore": head, "headAfter": head_after, "gitStatus": status, "testFileUntouched": test_untouched,
            "nodeTestExit": node_test.status.code(), "nodeTestTail": String::from_utf8_lossy(&node_test.stdout).lines().rev().take(8).collect::<Vec<_>>() },
        "activeRuns": sim.studio.active_runs().len(), "duoBlocksConversation": sim.studio.db.duo_blocks(&sim.conversation),
    });
    std::fs::write(out_dir.join(format!("duo-real-{kind}.json")), serde_json::to_string_pretty(&report).unwrap()).unwrap();
    eprintln!("{}", serde_json::to_string_pretty(&json!({ "state": report["state"], "phases": report["phases"].as_array().map(|a| a.len()),
        "verification": report["summary"]["verification"], "nodeTestExit": report["project"]["nodeTestExit"] })).unwrap());

    // Exigencias: plan → build → review, sin escrituras de Claude, Codex implementa y las pruebas pasan.
    let kinds: Vec<&str> = phases.iter().map(|p| p.kind.as_str()).collect();
    assert_eq!(&kinds[..3.min(kinds.len())], &["plan", "build", "review"][..3.min(kinds.len())], "fases: {kinds:?}");
    assert!(kinds.len() >= 3, "fases incompletas: {kinds:?} · estado {} · {:?}", run.state, run.detail);
    assert!(phases.iter().all(|p| p.status == "done"), "fases: {:?}", phases.iter().map(|p| (&p.kind, &p.status)).collect::<Vec<_>>());
    assert!([state::COMPLETED, state::COMPLETED_WITH_NOTES].contains(&run.state.as_str()), "estado final {} · {:?}", run.state, run.detail);
    assert_eq!(node_test.status.code(), Some(0), "las pruebas del proyecto deben pasar");
    assert!(test_untouched, "el archivo de pruebas no debía cambiar");
    assert_eq!(head, head_after, "sin commits");
    assert!(sim.studio.active_runs().is_empty() && !sim.studio.db.duo_blocks(&sim.conversation));
    let agents: Vec<String> = messages.iter().filter(|m| m.role == "assistant").map(|m| m.agent.clone().unwrap_or_default()).collect();
    assert_eq!(&agents[..3], &["claude", "codex", "claude"]);
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "proveedores reales: solo con DUOVRA_DUO_REAL=economy y autorización"]
async fn duo_real_economico_haiku_luna() {
    run_real("economy").await;
}

#[tokio::test(flavor = "multi_thread", worker_threads = 2)]
#[ignore = "proveedores reales: solo con DUOVRA_DUO_REAL=main y autorización"]
async fn duo_real_principal_opus_sol() {
    run_real("main").await;
}
