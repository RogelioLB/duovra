//! Contratos versionados de Duo Mode (1.0.13).
//!
//! Tres documentos viajan entre agentes: el plan del arquitecto (`duovra.duo.plan/1`), el informe del
//! constructor (`duovra.duo.report/1`) y el informe del revisor (`duovra.duo.review/1`). Cada agente los
//! entrega en un bloque cercado (```duo-plan, ```duo-report, ```duo-review) al final de su respuesta.
//!
//! - La extracción recorre las líneas buscando cercas de Markdown (no usa expresiones regulares sobre
//!   texto arbitrario) y toma el último bloque con la etiqueta pedida.
//! - El JSON se deserializa en tipos estrictos y después se valida su coherencia (identificadores
//!   únicos, dependencias existentes y sin ciclos, rutas dentro del proyecto, límites de tamaño).
//! - Los datos que proceden de un agente son datos: nunca amplían permisos. Si contienen secretos se
//!   ocultan, y las operaciones sensibles que el usuario no pidió exigen su aprobación expresa.
//! - Duovra conserva siempre la respuesta original del agente (el mensaje del historial).

use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};

pub const PLAN_CONTRACT: &str = "duovra.duo.plan/1";
pub const REPORT_CONTRACT: &str = "duovra.duo.report/1";
pub const REVIEW_CONTRACT: &str = "duovra.duo.review/1";

pub const PLAN_FENCE: &str = "duo-plan";
pub const REPORT_FENCE: &str = "duo-report";
pub const REVIEW_FENCE: &str = "duo-review";

const MAX_TEXT: usize = 6_000;
const MAX_ITEMS: usize = 200;

// ---------- Extracción ----------

/// Contenido del último bloque cercado con la etiqueta `tag` (```tag o ~~~tag). Si no hay ninguno y
/// la respuesta completa es un objeto JSON, se acepta como tal.
pub fn extract_block(content: &str, tag: &str) -> Option<String> {
    let mut found: Option<String> = None;
    let mut open: Option<(char, usize, bool)> = None; // (carácter, longitud de la cerca, es el bloque buscado)
    let mut body = String::new();
    for line in content.lines() {
        let trimmed = line.trim_start();
        let indent = line.len() - trimmed.len();
        let fence_char = trimmed.chars().next().filter(|c| *c == '`' || *c == '~');
        match open {
            None => {
                if let Some(c) = fence_char {
                    let run = trimmed.chars().take_while(|x| *x == c).count();
                    if run >= 3 && indent <= 3 {
                        let info = trimmed[run..].trim();
                        let lang = info.split_whitespace().next().unwrap_or_default();
                        open = Some((c, run, lang.eq_ignore_ascii_case(tag)));
                        body.clear();
                    }
                }
            }
            Some((c, run, wanted)) => {
                let closing = fence_char == Some(c)
                    && trimmed.chars().take_while(|x| *x == c).count() >= run
                    && trimmed.trim_start_matches(c).trim().is_empty();
                if closing {
                    if wanted {
                        found = Some(std::mem::take(&mut body));
                    }
                    open = None;
                } else {
                    body.push_str(line);
                    body.push('\n');
                }
            }
        }
    }
    // Un bloque sin cerrar al final (respuesta cortada) también se intenta: la validación decidirá.
    if found.is_none() {
        if let Some((_, _, true)) = open {
            found = Some(body);
        }
    }
    found.or_else(|| {
        let whole = content.trim();
        (whole.starts_with('{') && whole.ends_with('}')).then(|| whole.to_owned())
    })
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Problem {
    pub path: String,
    pub message: String,
}

fn problem(path: impl Into<String>, message: impl Into<String>) -> Problem {
    Problem { path: path.into(), message: message.into() }
}

/// Resultado de interpretar un contrato: el documento validado o los problemas encontrados.
#[derive(Debug, Clone)]
pub struct Parsed<T> {
    pub value: Option<T>,
    pub problems: Vec<Problem>,
    /// Avisos que no invalidan el documento (secretos ocultados, campos recortados…).
    pub warnings: Vec<String>,
}

fn parse_json<T: for<'de> Deserialize<'de>>(content: &str, tag: &str) -> Result<T, Vec<Problem>> {
    let Some(block) = extract_block(content, tag) else {
        return Err(vec![problem("$", format!("No hay un bloque ```{tag} en la respuesta."))]);
    };
    serde_json::from_str::<T>(block.trim()).map_err(|err| vec![problem("$", format!("JSON no válido para el contrato: {err}"))])
}

// ---------- Plan ----------

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Requirement {
    pub id: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Scope {
    #[serde(default, rename = "in")]
    pub included: Vec<String>,
    #[serde(default, rename = "out")]
    pub excluded: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Decision {
    pub decision: String,
    #[serde(default)]
    pub rationale: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct FileRef {
    pub path: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Task {
    pub id: String,
    pub title: String,
    #[serde(default)]
    pub detail: String,
    #[serde(default)]
    pub depends_on: Vec<String>,
    #[serde(default)]
    pub files: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Phase {
    pub id: String,
    pub title: String,
    pub tasks: Vec<Task>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct TestSpec {
    pub id: String,
    pub description: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub command: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Risk {
    pub text: String,
    #[serde(default)]
    pub mitigation: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct PendingDecision {
    pub question: String,
    #[serde(default)]
    pub blocking: bool,
    #[serde(default)]
    pub options: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Plan {
    pub contract: String,
    pub objective: String,
    #[serde(default)]
    pub scope: Scope,
    #[serde(default)]
    pub functional_requirements: Vec<Requirement>,
    #[serde(default)]
    pub technical_requirements: Vec<Requirement>,
    #[serde(default)]
    pub constraints: Vec<String>,
    #[serde(default)]
    pub architecture_decisions: Vec<Decision>,
    #[serde(default)]
    pub relevant_files: Vec<FileRef>,
    pub phases: Vec<Phase>,
    pub acceptance_criteria: Vec<Requirement>,
    #[serde(default)]
    pub tests: Vec<TestSpec>,
    #[serde(default)]
    pub risks: Vec<Risk>,
    #[serde(default)]
    pub edge_cases: Vec<String>,
    #[serde(default)]
    pub forbidden_operations: Vec<String>,
    #[serde(default)]
    pub pending_decisions: Vec<PendingDecision>,
    #[serde(default)]
    pub completion_conditions: Vec<String>,
}

impl Plan {
    pub fn task_ids(&self) -> Vec<String> {
        self.phases.iter().flat_map(|p| p.tasks.iter().map(|t| t.id.clone())).collect()
    }

    pub fn blocking_decisions(&self) -> Vec<&PendingDecision> {
        self.pending_decisions.iter().filter(|d| d.blocking).collect()
    }

    fn texts_mut(&mut self) -> Vec<&mut String> {
        let mut out: Vec<&mut String> = vec![&mut self.objective];
        out.extend(self.scope.included.iter_mut());
        out.extend(self.scope.excluded.iter_mut());
        for r in self.functional_requirements.iter_mut().chain(self.technical_requirements.iter_mut()).chain(self.acceptance_criteria.iter_mut()) {
            out.push(&mut r.text);
        }
        out.extend(self.constraints.iter_mut());
        for d in self.architecture_decisions.iter_mut() {
            out.push(&mut d.decision);
            out.push(&mut d.rationale);
        }
        for f in self.relevant_files.iter_mut() {
            out.push(&mut f.reason);
        }
        for p in self.phases.iter_mut() {
            out.push(&mut p.title);
            for t in p.tasks.iter_mut() {
                out.push(&mut t.title);
                out.push(&mut t.detail);
            }
        }
        for t in self.tests.iter_mut() {
            out.push(&mut t.description);
            if let Some(c) = t.command.as_mut() { out.push(c); }
        }
        for r in self.risks.iter_mut() {
            out.push(&mut r.text);
            out.push(&mut r.mitigation);
        }
        out.extend(self.edge_cases.iter_mut());
        out.extend(self.forbidden_operations.iter_mut());
        for d in self.pending_decisions.iter_mut() {
            out.push(&mut d.question);
            out.extend(d.options.iter_mut());
        }
        out.extend(self.completion_conditions.iter_mut());
        out
    }
}

/// Interpreta y valida el plan del arquitecto.
pub fn parse_plan(content: &str) -> Parsed<Plan> {
    let mut plan: Plan = match parse_json(content, PLAN_FENCE) {
        Ok(p) => p,
        Err(problems) => return Parsed { value: None, problems, warnings: vec![] },
    };
    let mut warnings = Vec::new();
    let mut problems = Vec::new();
    if plan.contract != PLAN_CONTRACT {
        problems.push(problem("contract", format!("Se esperaba «{PLAN_CONTRACT}».")));
    }
    if plan.objective.trim().is_empty() {
        problems.push(problem("objective", "El objetivo está vacío."));
    }
    if plan.phases.is_empty() {
        problems.push(problem("phases", "El plan no tiene fases."));
    }
    if plan.acceptance_criteria.is_empty() {
        problems.push(problem("acceptanceCriteria", "El plan no tiene criterios de aceptación."));
    }
    let mut ids = HashSet::new();
    for (i, phase) in plan.phases.iter().enumerate() {
        if phase.id.trim().is_empty() { problems.push(problem(format!("phases[{i}].id"), "Fase sin identificador.")); }
        if !ids.insert(phase.id.clone()) { problems.push(problem(format!("phases[{i}].id"), format!("Identificador repetido: {}", phase.id))); }
        if phase.tasks.is_empty() { problems.push(problem(format!("phases[{i}].tasks"), "Fase sin tareas.")); }
        for (j, task) in phase.tasks.iter().enumerate() {
            if task.id.trim().is_empty() || task.title.trim().is_empty() {
                problems.push(problem(format!("phases[{i}].tasks[{j}]"), "Tarea sin identificador o sin título."));
            }
            if !ids.insert(task.id.clone()) { problems.push(problem(format!("phases[{i}].tasks[{j}].id"), format!("Identificador repetido: {}", task.id))); }
        }
    }
    for list in [&plan.functional_requirements, &plan.technical_requirements, &plan.acceptance_criteria] {
        for r in list {
            if r.id.trim().is_empty() || r.text.trim().is_empty() {
                problems.push(problem("requirements", "Requisito sin identificador o sin texto."));
            } else if !ids.insert(r.id.clone()) {
                problems.push(problem("requirements", format!("Identificador repetido: {}", r.id)));
            }
        }
    }
    // Dependencias: deben existir y no formar ciclos.
    let tasks: HashMap<String, Vec<String>> = plan.phases.iter().flat_map(|p| p.tasks.iter())
        .map(|t| (t.id.clone(), t.depends_on.clone())).collect();
    for (id, deps) in &tasks {
        for d in deps {
            if !tasks.contains_key(d) {
                problems.push(problem(format!("tasks.{id}.dependsOn"), format!("Depende de una tarea inexistente: {d}")));
            }
        }
    }
    if let Some(cycle) = find_cycle(&tasks) {
        problems.push(problem("tasks.dependsOn", format!("Dependencias circulares: {cycle}")));
    }
    // Rutas: relativas al proyecto, sin salir de él.
    let paths = plan.relevant_files.iter().map(|f| f.path.clone())
        .chain(plan.phases.iter().flat_map(|p| p.tasks.iter().flat_map(|t| t.files.clone())));
    for path in paths {
        if let Err(msg) = check_relative_path(&path) {
            problems.push(problem("files", format!("{path}: {msg}")));
        }
    }
    let total = plan.task_ids().len() + plan.relevant_files.len() + plan.tests.len() + plan.risks.len();
    if total > MAX_ITEMS * 4 {
        problems.push(problem("$", "El plan supera el tamaño admitido."));
    }
    // Textos: se recortan los desmesurados y se ocultan secretos (nunca deben viajar a otro proveedor).
    let mut redacted = false;
    let mut trimmed = false;
    for text in plan.texts_mut() {
        let clean = crate::agents::redact_secrets(text);
        if clean != *text { redacted = true; *text = clean; }
        if text.chars().count() > MAX_TEXT {
            *text = text.chars().take(MAX_TEXT).collect::<String>() + "…";
            trimmed = true;
        }
    }
    if redacted { warnings.push("El plan contenía datos con forma de credencial; Duovra los ha ocultado.".into()); }
    if trimmed { warnings.push("Algunos textos del plan superaban el límite y se han recortado.".into()); }
    if problems.is_empty() {
        Parsed { value: Some(plan), problems, warnings }
    } else {
        Parsed { value: None, problems, warnings }
    }
}

fn find_cycle(graph: &HashMap<String, Vec<String>>) -> Option<String> {
    fn visit(node: &str, graph: &HashMap<String, Vec<String>>, state: &mut HashMap<String, u8>, path: &mut Vec<String>) -> bool {
        match state.get(node) {
            Some(1) => { path.push(node.to_owned()); return true; }
            Some(2) => return false,
            _ => {}
        }
        state.insert(node.to_owned(), 1);
        path.push(node.to_owned());
        for next in graph.get(node).into_iter().flatten() {
            if graph.contains_key(next) && visit(next, graph, state, path) { return true; }
        }
        path.pop();
        state.insert(node.to_owned(), 2);
        false
    }
    let mut state = HashMap::new();
    let mut keys: Vec<&String> = graph.keys().collect();
    keys.sort();
    for k in keys {
        let mut path = Vec::new();
        if visit(k, graph, &mut state, &mut path) { return Some(path.join(" → ")); }
    }
    None
}

/// Una ruta del plan debe ser relativa al proyecto y no salir de él.
pub fn check_relative_path(path: &str) -> Result<(), &'static str> {
    let p = path.trim().replace('\\', "/");
    if p.is_empty() { return Err("ruta vacía"); }
    if p.starts_with('/') || p.starts_with("//") || p.chars().nth(1) == Some(':') || p.starts_with('~') {
        return Err("ruta absoluta: debe ser relativa al proyecto");
    }
    if p.split('/').any(|seg| seg == "..") {
        return Err("la ruta sale del proyecto");
    }
    Ok(())
}

/// Operaciones que una solicitud debe pedir de forma explícita. Si el plan las propone y el usuario
/// no las mencionó, la continuación automática se detiene para que las apruebe.
const SENSITIVE: [(&str, &str); 14] = [
    ("git push", "publicar commits en un remoto"),
    ("push --force", "reescribir el historial remoto"),
    ("force-push", "reescribir el historial remoto"),
    ("git commit", "crear commits"),
    ("git reset --hard", "descartar cambios"),
    ("rm -rf", "borrado recursivo"),
    ("remove-item -recurse", "borrado recursivo"),
    ("drop table", "borrar tablas"),
    ("deploy", "desplegar"),
    ("despleg", "desplegar"),
    ("publish", "publicar"),
    ("publicar", "publicar"),
    ("npm publish", "publicar un paquete"),
    ("release", "publicar una versión"),
];

/// Operaciones sensibles que el plan propone y la solicitud original no menciona.
pub fn unrequested_sensitive(plan: &Plan, request: &str) -> Vec<String> {
    let request = request.to_lowercase();
    let mut text = String::new();
    for p in &plan.phases {
        for t in &p.tasks {
            text.push_str(&t.title.to_lowercase());
            text.push(' ');
            text.push_str(&t.detail.to_lowercase());
            text.push('\n');
        }
    }
    for t in &plan.tests {
        if let Some(c) = &t.command { text.push_str(&c.to_lowercase()); text.push('\n'); }
    }
    let mut found = Vec::new();
    for (needle, label) in SENSITIVE {
        if text.contains(needle) && !request.contains(needle) && !found.contains(&label.to_string()) {
            found.push(label.to_string());
        }
    }
    found
}

// ---------- Informe de implementación ----------

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PendingTask {
    pub id: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Deviation {
    #[serde(default)]
    pub plan_ref: String,
    pub description: String,
    #[serde(default)]
    pub justification: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TestRun {
    pub command: String,
    /// `passed`, `failed`, `skipped` o `not_run`.
    pub result: String,
    #[serde(default)]
    pub summary: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AuthorizationRequest {
    pub operation: String,
    #[serde(default)]
    pub reason: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Report {
    pub contract: String,
    #[serde(default)]
    pub completed_tasks: Vec<String>,
    #[serde(default)]
    pub pending_tasks: Vec<PendingTask>,
    #[serde(default)]
    pub files_modified: Vec<String>,
    #[serde(default)]
    pub files_created: Vec<String>,
    #[serde(default)]
    pub files_deleted: Vec<String>,
    #[serde(default)]
    pub decisions: Vec<String>,
    #[serde(default)]
    pub deviations: Vec<Deviation>,
    #[serde(default)]
    pub tests_run: Vec<TestRun>,
    #[serde(default)]
    pub problems: Vec<String>,
    #[serde(default)]
    pub blockers: Vec<String>,
    #[serde(default)]
    pub risks: Vec<String>,
    #[serde(default)]
    pub evidence: Vec<String>,
    #[serde(default)]
    pub needs_authorization: Vec<AuthorizationRequest>,
}

pub const TEST_RESULTS: [&str; 4] = ["passed", "failed", "skipped", "not_run"];

pub fn parse_report(content: &str) -> Parsed<Report> {
    let mut report: Report = match parse_json(content, REPORT_FENCE) {
        Ok(r) => r,
        Err(problems) => return Parsed { value: None, problems, warnings: vec![] },
    };
    let mut problems = Vec::new();
    if report.contract != REPORT_CONTRACT {
        problems.push(problem("contract", format!("Se esperaba «{REPORT_CONTRACT}».")));
    }
    for (i, t) in report.tests_run.iter().enumerate() {
        if !TEST_RESULTS.contains(&t.result.as_str()) {
            problems.push(problem(format!("testsRun[{i}].result"), format!("Resultado no admitido: {}", t.result)));
        }
    }
    let mut redacted = false;
    for s in report.decisions.iter_mut().chain(report.problems.iter_mut()).chain(report.blockers.iter_mut())
        .chain(report.risks.iter_mut()).chain(report.evidence.iter_mut()) {
        let clean = crate::agents::redact_secrets(s);
        if clean != *s { redacted = true; *s = clean; }
    }
    for t in report.tests_run.iter_mut() {
        let clean = crate::agents::redact_secrets(&t.summary);
        if clean != t.summary { redacted = true; t.summary = clean; }
    }
    let warnings = if redacted { vec!["El informe contenía datos con forma de credencial; Duovra los ha ocultado.".into()] } else { vec![] };
    if problems.is_empty() { Parsed { value: Some(report), problems, warnings } } else { Parsed { value: None, problems, warnings } }
}

// ---------- Revisión ----------

pub const VERDICTS: [&str; 5] = ["approved", "approved_with_notes", "changes_required", "blocked", "incomplete"];
pub const SEVERITIES: [&str; 5] = ["blocking", "major", "minor", "suggestion", "disagreement"];
pub const REQUIREMENT_STATUS: [&str; 4] = ["met", "unmet", "partial", "unverified"];

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RequirementCheck {
    pub id: String,
    pub status: String,
    #[serde(default)]
    pub evidence: String,
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Finding {
    pub id: String,
    pub severity: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub file: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub line: Option<u64>,
    pub description: String,
    #[serde(default)]
    pub impact: String,
    #[serde(default)]
    pub evidence: String,
    #[serde(default)]
    pub fix: String,
}

impl Finding {
    /// Problemas que justifican un ciclo de corrección: bloqueantes y defectos relevantes.
    pub fn relevant(&self) -> bool {
        self.severity == "blocking" || self.severity == "major"
    }
}

#[derive(Debug, Clone, Default, PartialEq, Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Review {
    pub contract: String,
    pub verdict: String,
    #[serde(default)]
    pub scope_reviewed: Vec<String>,
    #[serde(default)]
    pub requirements: Vec<RequirementCheck>,
    #[serde(default)]
    pub findings: Vec<Finding>,
    #[serde(default)]
    pub tests_assessment: String,
    #[serde(default)]
    pub not_reviewed: Vec<String>,
}

impl Review {
    pub fn relevant_findings(&self) -> Vec<&Finding> {
        self.findings.iter().filter(|f| f.relevant()).collect()
    }
}

/// Recuento de requisitos de una revisión (1.0.14). Un estado desconocido cuenta como sin verificar.
#[derive(Debug, Clone, Copy, Default, PartialEq)]
pub struct GoalCounts {
    pub met: usize,
    pub partial: usize,
    pub unmet: usize,
    pub unverified: usize,
}

impl GoalCounts {
    /// Estado del objetivo: `met` (todo cumplido), `partial` (algo parcial o incumplido), `blocked`
    /// (bloqueado por el revisor, cancelado o fallido) o `pending` (falta verificar algún requisito).
    pub fn status(&self, blocked: bool) -> &'static str {
        if blocked { "blocked" }
        else if self.unmet + self.partial > 0 { "partial" }
        else if self.unverified > 0 || self.met == 0 { "pending" }
        else { "met" }
    }
}

pub fn goal_counts(review: &Review) -> GoalCounts {
    let mut c = GoalCounts::default();
    for r in &review.requirements {
        match r.status.as_str() {
            "met" => c.met += 1,
            "partial" => c.partial += 1,
            "unmet" => c.unmet += 1,
            _ => c.unverified += 1,
        }
    }
    c
}

/// Interpreta la revisión. Duovra corrige un veredicto incoherente a la baja (nunca al alza): un
/// «aprobado» con hallazgos bloqueantes o requisitos incumplidos pasa a «requiere correcciones».
pub fn parse_review(content: &str) -> Parsed<Review> {
    let mut review: Review = match parse_json(content, REVIEW_FENCE) {
        Ok(r) => r,
        Err(problems) => return Parsed { value: None, problems, warnings: vec![] },
    };
    let mut problems = Vec::new();
    let mut warnings = Vec::new();
    if review.contract != REVIEW_CONTRACT {
        problems.push(problem("contract", format!("Se esperaba «{REVIEW_CONTRACT}».")));
    }
    if !VERDICTS.contains(&review.verdict.as_str()) {
        problems.push(problem("verdict", format!("Veredicto no admitido: {}", review.verdict)));
    }
    let mut ids = HashSet::new();
    for (i, f) in review.findings.iter().enumerate() {
        if !SEVERITIES.contains(&f.severity.as_str()) {
            problems.push(problem(format!("findings[{i}].severity"), format!("Severidad no admitida: {}", f.severity)));
        }
        if f.description.trim().is_empty() {
            problems.push(problem(format!("findings[{i}].description"), "Hallazgo sin descripción."));
        }
        if !ids.insert(f.id.clone()) {
            problems.push(problem(format!("findings[{i}].id"), format!("Identificador repetido: {}", f.id)));
        }
        if let Some(file) = &f.file {
            if check_relative_path(file).is_err() {
                problems.push(problem(format!("findings[{i}].file"), "La ruta debe ser relativa al proyecto."));
            }
        }
    }
    for (i, r) in review.requirements.iter().enumerate() {
        if !REQUIREMENT_STATUS.contains(&r.status.as_str()) {
            problems.push(problem(format!("requirements[{i}].status"), format!("Estado no admitido: {}", r.status)));
        }
    }
    if !problems.is_empty() {
        return Parsed { value: None, problems, warnings };
    }
    let unmet = review.requirements.iter().any(|r| r.status == "unmet");
    let relevant = review.findings.iter().any(Finding::relevant);
    let notes = review.findings.iter().any(|f| !f.relevant());
    let corrected = match review.verdict.as_str() {
        "approved" | "approved_with_notes" if relevant || unmet => Some("changes_required"),
        "approved" if notes => Some("approved_with_notes"),
        _ => None,
    };
    if let Some(next) = corrected {
        warnings.push(format!("El revisor indicó «{}», pero sus hallazgos corresponden a «{next}». Duovra aplica el más estricto.", review.verdict));
        review.verdict = next.to_owned();
    }
    for f in review.findings.iter_mut() {
        f.description = crate::agents::redact_secrets(&f.description);
        f.evidence = crate::agents::redact_secrets(&f.evidence);
    }
    Parsed { value: Some(review), problems, warnings }
}

// ---------- Evidencias ----------

/// Nivel de acreditación de cada afirmación.
pub const DECLARED: &str = "declared";
pub const OBSERVED: &str = "observed";
pub const VERIFIED: &str = "verified";
pub const CONTRADICTED: &str = "contradicted";
pub const PENDING: &str = "pending";

/// Comando que Duovra observó en la cronología del turno (evento del protocolo, no texto del agente).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ObservedCommand {
    pub command: String,
    pub exit_code: Option<i64>,
    pub status: String,
}

pub fn observed_commands(items: &Value) -> Vec<ObservedCommand> {
    items.as_array().into_iter().flatten()
        .filter(|i| i["kind"] == "command")
        .filter_map(|i| {
            let command = i["command"].as_str()?.trim().to_owned();
            if command.is_empty() { return None; }
            Some(ObservedCommand {
                command,
                exit_code: i["exitCode"].as_i64(),
                status: i["status"].as_str().unwrap_or_default().to_owned(),
            })
        })
        .collect()
}

fn normalize_command(c: &str) -> String {
    c.split_whitespace().collect::<Vec<_>>().join(" ").to_lowercase()
}

/// Orden interior de un comando envuelto por el intérprete que lanza Codex
/// (`"…powershell.exe" -Command '…'`, `cmd /c …`, `bash -lc '…'`), ya normalizado.
fn inner_command(seen: &str) -> &str {
    let inner = [" -command ", " /c ", " -lc ", " -c "].iter()
        .find_map(|flag| seen.find(flag).map(|i| &seen[i + flag.len()..]))
        .unwrap_or(seen);
    inner.trim().trim_matches(|c| c == '\'' || c == '"').trim()
}

/// Un código de salida solo acredita una prueba si el comando observado es exactamente esa prueba:
/// en un comando compuesto (`a; b`, `a && b`, `a | b`) el código es el del conjunto (en PowerShell,
/// el de la última orden). Medido el 30-11-2026 con Codex real: `node --test; git status` → 0
/// aunque `node --test` había fallado.
fn compound(command: &str) -> bool {
    command.contains(';') || command.contains("&&") || command.contains("||") || command.contains('|')
}

/// Contrasta las pruebas declaradas con los comandos observados. Verificada si una ejecución
/// exacta coincide con lo declarado; contradicha solo si todas las ejecuciones que la acreditan lo
/// desmienten y ninguna otra la deja en duda; observada si solo hay ejecuciones no concluyentes.
pub fn classify_tests(report: Option<&Report>, observed: &[ObservedCommand]) -> Vec<Value> {
    let mut out = Vec::new();
    for t in report.map(|r| r.tests_run.as_slice()).unwrap_or_default() {
        let wanted = normalize_command(&t.command);
        let mut exact: Vec<&ObservedCommand> = Vec::new();
        let mut loose = false;
        for o in observed {
            let seen = normalize_command(&o.command);
            let inner = inner_command(&seen);
            if wanted.is_empty() { continue; }
            if inner == wanted && !compound(inner) { exact.push(o); }
            else if seen.contains(&wanted) || (!inner.is_empty() && wanted.contains(inner)) { loose = true; }
        }
        let agrees = |o: &&ObservedCommand| match t.result.as_str() {
            "passed" => o.exit_code == Some(0),
            "failed" => o.exit_code.is_some_and(|c| c != 0),
            _ => false,
        };
        let attested = |o: &&ObservedCommand| o.exit_code.is_some() && matches!(t.result.as_str(), "passed" | "failed");
        let (level, code) = if let Some(o) = exact.iter().rev().find(|o| agrees(o)) {
            (VERIFIED, o.exit_code)
        } else if !loose && !exact.is_empty() && exact.iter().all(|o| attested(o)) {
            (CONTRADICTED, exact.last().and_then(|o| o.exit_code))
        } else if loose || !exact.is_empty() {
            (OBSERVED, exact.last().and_then(|o| o.exit_code))
        } else {
            (DECLARED, None)
        };
        out.push(serde_json::json!({ "command": t.command, "declared": t.result, "level": level, "exitCode": code }));
    }
    out
}

/// Contrasta los archivos declarados con los cambios que Git muestra.
pub fn classify_files(report: Option<&Report>, changed: &[String]) -> Vec<Value> {
    let norm = |p: &str| p.trim().replace('\\', "/").trim_start_matches("./").to_owned();
    let changed: HashSet<String> = changed.iter().map(|p| norm(p)).collect();
    let mut out = Vec::new();
    let mut declared = HashSet::new();
    if let Some(r) = report {
        for (kind, list) in [("modified", &r.files_modified), ("created", &r.files_created), ("deleted", &r.files_deleted)] {
            for p in list {
                let p = norm(p);
                declared.insert(p.clone());
                let level = if changed.contains(&p) { VERIFIED } else { PENDING };
                out.push(serde_json::json!({ "path": p, "declared": kind, "level": level }));
            }
        }
    }
    let mut extra: Vec<&String> = changed.iter().filter(|p| !declared.contains(*p)).collect();
    extra.sort();
    for p in extra {
        out.push(serde_json::json!({ "path": p, "declared": null, "level": OBSERVED }));
    }
    out
}

#[cfg(test)]
pub(crate) mod tests;
