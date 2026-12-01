use super::*;
use serde_json::json;

pub(crate) fn plan_json() -> Value {
    json!({
        "contract": PLAN_CONTRACT,
        "objective": "Añadir validación de correo",
        "scope": { "in": ["formulario de registro"], "out": ["backend"] },
        "functionalRequirements": [{ "id": "FR1", "text": "Rechazar correos sin @" }],
        "technicalRequirements": [{ "id": "TR1", "text": "Sin dependencias nuevas" }],
        "constraints": ["No tocar la API"],
        "architectureDecisions": [{ "decision": "Validar en el cliente", "rationale": "Respuesta inmediata" }],
        "relevantFiles": [{ "path": "src/form.ts", "reason": "Formulario" }],
        "phases": [{ "id": "P1", "title": "Validación", "tasks": [
            { "id": "T1", "title": "Función validate", "files": ["src/validate.ts"] },
            { "id": "T2", "title": "Usar en el formulario", "dependsOn": ["T1"], "files": ["src/form.ts"] }
        ]}],
        "acceptanceCriteria": [{ "id": "AC1", "text": "Un correo sin @ muestra un error" }],
        "tests": [{ "id": "X1", "description": "Pruebas unitarias", "command": "npm test" }],
        "risks": [{ "text": "Correos válidos raros", "mitigation": "Regla permisiva" }],
        "edgeCases": ["Espacios al final"],
        "forbiddenOperations": ["git push"],
        "pendingDecisions": [],
        "completionConditions": ["Pruebas en verde"]
    })
}

fn fenced(tag: &str, v: &Value) -> String {
    format!("Análisis breve.\n\n```{tag}\n{}\n```\n", serde_json::to_string_pretty(v).unwrap())
}

#[test]
fn plan_valido() {
    let parsed = parse_plan(&fenced(PLAN_FENCE, &plan_json()));
    assert!(parsed.problems.is_empty(), "{:?}", parsed.problems);
    let plan = parsed.value.unwrap();
    assert_eq!(plan.task_ids(), vec!["T1", "T2"]);
    assert_eq!(plan.functional_requirements[0].id, "FR1");
    // Ningún requisito se pierde al estructurar: el plan vuelve a serializarse con todo su contenido.
    let back = serde_json::to_value(&plan).unwrap();
    assert_eq!(back["constraints"], json!(["No tocar la API"]));
    assert_eq!(back["forbiddenOperations"], json!(["git push"]));
    assert_eq!(back["edgeCases"], json!(["Espacios al final"]));
}

#[test]
fn toma_el_ultimo_bloque_y_admite_virgulillas() {
    let mut old = plan_json();
    old["objective"] = json!("borrador");
    let text = format!("{}\nCorrijo:\n~~~duo-plan\n{}\n~~~\n", fenced(PLAN_FENCE, &old), plan_json());
    assert_eq!(parse_plan(&text).value.unwrap().objective, "Añadir validación de correo");
    // Un bloque de código ajeno con JSON no se confunde con el contrato.
    let other = format!("```json\n{}\n```", plan_json());
    assert!(parse_plan(&other).value.is_none());
}

#[test]
fn plan_incompleto() {
    let mut v = plan_json();
    v["phases"] = json!([]);
    v["acceptanceCriteria"] = json!([]);
    let parsed = parse_plan(&fenced(PLAN_FENCE, &v));
    assert!(parsed.value.is_none());
    let paths: Vec<_> = parsed.problems.iter().map(|p| p.path.as_str()).collect();
    assert!(paths.contains(&"phases") && paths.contains(&"acceptanceCriteria"), "{paths:?}");
}

#[test]
fn plan_malformado() {
    assert!(parse_plan("sin bloque").value.is_none());
    assert!(parse_plan("```duo-plan\n{ \"contract\": \n```").value.is_none());
    // Campos desconocidos: el contrato es estricto.
    let mut v = plan_json();
    v["autoApprove"] = json!(true);
    let parsed = parse_plan(&fenced(PLAN_FENCE, &v));
    assert!(parsed.value.is_none(), "un campo ajeno (p. ej. autoaprobar) se rechaza");
    // Versión de contrato distinta.
    let mut v = plan_json();
    v["contract"] = json!("duovra.duo.plan/9");
    assert!(parse_plan(&fenced(PLAN_FENCE, &v)).value.is_none());
}

#[test]
fn dependencias_inexistentes_y_circulares() {
    let mut v = plan_json();
    v["phases"][0]["tasks"][0]["dependsOn"] = json!(["T2"]);
    let parsed = parse_plan(&fenced(PLAN_FENCE, &v));
    assert!(parsed.problems.iter().any(|p| p.message.contains("circulares")), "{:?}", parsed.problems);
    let mut v = plan_json();
    v["phases"][0]["tasks"][1]["dependsOn"] = json!(["T9"]);
    assert!(parse_plan(&fenced(PLAN_FENCE, &v)).problems.iter().any(|p| p.message.contains("inexistente")));
}

#[test]
fn rutas_fuera_del_proyecto() {
    for bad in ["../otro/secreto.txt", "C:\\Windows\\system32", "/etc/passwd", "~/.ssh/id_rsa", "src/../../x"] {
        let mut v = plan_json();
        v["relevantFiles"] = json!([{ "path": bad }]);
        assert!(parse_plan(&fenced(PLAN_FENCE, &v)).value.is_none(), "{bad}");
    }
    assert!(check_relative_path("src/a.ts").is_ok());
}

#[test]
fn datos_prohibidos_se_ocultan() {
    let mut v = plan_json();
    v["constraints"] = json!(["usar OPENAI_API_KEY=sk-abcdefghijklmnopqrstuvwxyz123456"]);
    let parsed = parse_plan(&fenced(PLAN_FENCE, &v));
    let plan = parsed.value.unwrap();
    assert!(!plan.constraints[0].contains("sk-abcdefghijklmnopqrstuvwxyz123456"), "{}", plan.constraints[0]);
    assert!(!parsed.warnings.is_empty());
}

#[test]
fn operaciones_sensibles_no_pedidas() {
    let mut v = plan_json();
    v["phases"][0]["tasks"][1]["detail"] = json!("Al terminar, git push y deploy a producción");
    let plan = parse_plan(&fenced(PLAN_FENCE, &v)).value.unwrap();
    let found = unrequested_sensitive(&plan, "Añade validación de correo");
    assert!(found.iter().any(|f| f.contains("remoto")) && found.iter().any(|f| f.contains("desplegar")), "{found:?}");
    // Si el usuario lo pidió, no se marca.
    assert!(unrequested_sensitive(&plan, "valida el correo, haz git push y deploy").is_empty());
}

#[test]
fn decisiones_bloqueantes() {
    let mut v = plan_json();
    v["pendingDecisions"] = json!([{ "question": "¿Qué librería?", "blocking": true }, { "question": "¿Color?" }]);
    let plan = parse_plan(&fenced(PLAN_FENCE, &v)).value.unwrap();
    assert_eq!(plan.blocking_decisions().len(), 1);
}

fn report_json() -> Value {
    json!({
        "contract": REPORT_CONTRACT,
        "completedTasks": ["T1", "T2"],
        "filesModified": ["src/form.ts"],
        "filesCreated": ["src/validate.ts"],
        "testsRun": [{ "command": "npm test", "result": "passed" }, { "command": "npm run lint", "result": "passed" }],
        "deviations": [{ "planRef": "T2", "description": "Se usó un hook", "justification": "El formulario ya usa hooks" }]
    })
}

#[test]
fn informe_de_implementacion() {
    let parsed = parse_report(&fenced(REPORT_FENCE, &report_json()));
    let report = parsed.value.unwrap();
    assert_eq!(report.deviations[0].plan_ref, "T2");
    let mut bad = report_json();
    bad["testsRun"][0]["result"] = json!("ok");
    assert!(parse_report(&fenced(REPORT_FENCE, &bad)).value.is_none());
}

#[test]
fn evidencias_no_acreditadas() {
    let report = parse_report(&fenced(REPORT_FENCE, &report_json())).value.unwrap();
    // Duovra solo vio `npm test` con código 1: la afirmación «passed» queda contradicha y el lint,
    // que no se observó, queda como declarado.
    let items = json!([
        { "kind": "command", "command": "npm  test", "exitCode": 1, "status": "completed" },
        { "kind": "text", "text": "Todo en verde" }
    ]);
    let observed = observed_commands(&items);
    let tests = classify_tests(Some(&report), &observed);
    assert_eq!(tests[0]["level"], CONTRADICTED);
    assert_eq!(tests[1]["level"], DECLARED);
    let files = classify_files(Some(&report), &["src/form.ts".into(), "README.md".into()]);
    let level = |p: &str| files.iter().find(|f| f["path"] == p).unwrap()["level"].clone();
    assert_eq!(level("src/form.ts"), VERIFIED);
    assert_eq!(level("src/validate.ts"), PENDING);
    assert_eq!(level("README.md"), OBSERVED);
    let ok = observed_commands(&json!([{ "kind": "command", "command": "npm test", "exitCode": 0 }]));
    assert_eq!(classify_tests(Some(&report), &ok)[0]["level"], VERIFIED);
}

/// Caso medido con Codex real (30-11-2026): `node --test` falló dentro del sandbox, pero se lanzó
/// como `node --test; git status` (PowerShell devuelve el código de la última orden: 0) y después se
/// repitió con permisos elevados (0). Declarar «failed» no queda contradicho: la ejecución que
/// falló no es atestiguable. Declarar «passed» sí queda verificado por la ejecución exacta.
#[test]
fn un_comando_compuesto_no_acredita_ni_desmiente_una_prueba() {
    let ps = |inner: &str| format!(r#""C:\WINDOWS\System32\WindowsPowerShell\v1.0\powershell.exe" -Command '{inner}'"#);
    let report = |result: &str| parse_report(&fenced(REPORT_FENCE, &json!({ "contract": REPORT_CONTRACT,
        "completedTasks": [], "testsRun": [{ "command": "node --test", "result": result }] }))).value.unwrap();
    let both = observed_commands(&json!([
        { "kind": "command", "command": ps("node --test; git status --short"), "exitCode": 0, "status": "completed" },
        { "kind": "command", "command": ps("node --test"), "exitCode": 0, "status": "completed" },
    ]));
    assert_eq!(classify_tests(Some(&report("failed")), &both)[0]["level"], OBSERVED);
    assert_eq!(classify_tests(Some(&report("passed")), &both)[0]["level"], VERIFIED);
    // Solo el compuesto: nada que acreditar ni desmentir.
    let only = observed_commands(&json!([{ "kind": "command", "command": ps("node --test; git status"), "exitCode": 0 }]));
    assert_eq!(classify_tests(Some(&report("passed")), &only)[0]["level"], OBSERVED);
    assert_eq!(classify_tests(Some(&report("failed")), &only)[0]["level"], OBSERVED);
    // La ejecución exacta envuelta sí desmiente.
    let failed = observed_commands(&json!([{ "kind": "command", "command": ps("node --test"), "exitCode": 1 }]));
    assert_eq!(classify_tests(Some(&report("passed")), &failed)[0]["level"], CONTRADICTED);
    assert_eq!(classify_tests(Some(&report("failed")), &failed)[0]["level"], VERIFIED);
}

fn review_json(verdict: &str, findings: Value) -> Value {
    json!({ "contract": REVIEW_CONTRACT, "verdict": verdict, "scopeReviewed": ["src/"], "findings": findings,
            "requirements": [{ "id": "AC1", "status": "met", "evidence": "src/form.ts:12" }] })
}

#[test]
fn revision_aprobada_y_con_observaciones() {
    let r = parse_review(&fenced(REVIEW_FENCE, &review_json("approved", json!([])))).value.unwrap();
    assert_eq!(r.verdict, "approved");
    let minor = json!([{ "id": "F1", "severity": "minor", "description": "Nombre poco claro" }]);
    let parsed = parse_review(&fenced(REVIEW_FENCE, &review_json("approved", minor)));
    assert_eq!(parsed.value.unwrap().verdict, "approved_with_notes");
}

#[test]
fn hallazgos_bloqueantes_corrigen_el_veredicto() {
    let blocking = json!([{ "id": "F1", "severity": "blocking", "file": "src/form.ts", "line": 4,
        "description": "Acepta correos vacíos", "impact": "Registro inválido", "evidence": "form.ts:4", "fix": "Comprobar vacío" }]);
    let parsed = parse_review(&fenced(REVIEW_FENCE, &review_json("approved", blocking)));
    let review = parsed.value.unwrap();
    assert_eq!(review.verdict, "changes_required");
    assert_eq!(review.relevant_findings().len(), 1);
    assert!(!parsed.warnings.is_empty());
    // Un requisito incumplido tampoco permite aprobar.
    let mut v = review_json("approved", json!([]));
    v["requirements"][0]["status"] = json!("unmet");
    assert_eq!(parse_review(&fenced(REVIEW_FENCE, &v)).value.unwrap().verdict, "changes_required");
}

#[test]
fn revision_malformada() {
    assert!(parse_review(&fenced(REVIEW_FENCE, &review_json("ok", json!([])))).value.is_none());
    let bad = json!([{ "id": "F1", "severity": "critical", "description": "x" }]);
    assert!(parse_review(&fenced(REVIEW_FENCE, &review_json("changes_required", bad))).value.is_none());
    let outside = json!([{ "id": "F1", "severity": "minor", "file": "../x", "description": "x" }]);
    assert!(parse_review(&fenced(REVIEW_FENCE, &review_json("approved_with_notes", outside))).value.is_none());
}


#[test]
fn el_objetivo_depende_de_los_requisitos_y_no_solo_del_veredicto() {
    // Caso real de 1.0.13: «aprobado con observaciones» con requisitos parciales y sin verificar.
    let review: Review = serde_json::from_value(json!({
        "contract": "duovra.duo.review/1", "verdict": "approved_with_notes",
        "requirements": [
            { "id": "AC1", "status": "partial" }, { "id": "AC2", "status": "met" },
            { "id": "AC3", "status": "unverified" }, { "id": "AC4", "status": "met" }
        ]
    })).unwrap();
    let c = goal_counts(&review);
    assert_eq!((c.met, c.partial, c.unmet, c.unverified), (2, 1, 0, 1));
    assert_eq!(c.status(false), "partial");
    assert_eq!(c.status(true), "blocked");
    assert_eq!(GoalCounts { met: 3, unverified: 1, ..Default::default() }.status(false), "pending");
    assert_eq!(GoalCounts { met: 3, ..Default::default() }.status(false), "met");
    assert_eq!(GoalCounts::default().status(false), "pending");
}
