//! Máquina de estados de una ejecución Duo (1.0.13).
//!
//! Los estados y sus transiciones se validan aquí, sin efectos: el coordinador (`duo::mod`) y la
//! persistencia (`db::duo`) solo aceptan transiciones de esta tabla. Cualquier evento que no encaje
//! (tardío, duplicado o de otra fase) se descarta en lugar de forzar un estado.

use anyhow::{bail, Result};

pub const CREATED: &str = "created";
pub const PLANNING: &str = "planning";
pub const AWAITING_APPROVAL: &str = "awaitingApproval";
pub const PREPARING: &str = "preparingHandoff";
pub const BUILDING: &str = "building";
pub const VALIDATING: &str = "validating";
pub const REVIEWING: &str = "reviewing";
pub const FIXING: &str = "fixing";
pub const AWAITING_INTERVENTION: &str = "awaitingIntervention";
pub const PAUSED: &str = "paused";
pub const CANCELLING: &str = "cancelling";
pub const CANCELLED: &str = "cancelled";
pub const COMPLETED: &str = "completed";
pub const COMPLETED_WITH_NOTES: &str = "completedWithNotes";
pub const INCOMPLETE: &str = "incomplete";
pub const FAILED: &str = "failed";

pub const ALL: [&str; 16] = [
    CREATED, PLANNING, AWAITING_APPROVAL, PREPARING, BUILDING, VALIDATING, REVIEWING, FIXING,
    AWAITING_INTERVENTION, PAUSED, CANCELLING, CANCELLED, COMPLETED, COMPLETED_WITH_NOTES, INCOMPLETE, FAILED,
];

/// Estados finales: la ejecución ya no lanza fases ni acepta acciones salvo repetir la revisión.
pub const TERMINAL: [&str; 5] = [CANCELLED, COMPLETED, COMPLETED_WITH_NOTES, INCOMPLETE, FAILED];

/// Estados con una fase de proveedor en curso (un `Run` de Duovra vinculado).
pub const RUNNING: [&str; 4] = [PLANNING, BUILDING, REVIEWING, FIXING];

pub fn is_terminal(state: &str) -> bool {
    TERMINAL.contains(&state)
}

pub fn is_running(state: &str) -> bool {
    RUNNING.contains(&state)
}

/// Tabla de transiciones válidas. `cancelled` desde un estado sin fase activa es directo; con una
/// fase activa pasa por `cancelling` hasta que el proveedor confirma el cierre del turno.
pub fn allowed(from: &str, to: &str) -> bool {
    let targets: &[&str] = match from {
        CREATED => &[PLANNING, CANCELLED, FAILED],
        PLANNING => &[PLANNING, AWAITING_APPROVAL, PREPARING, AWAITING_INTERVENTION, PAUSED, CANCELLING, CANCELLED, FAILED, INCOMPLETE],
        AWAITING_APPROVAL => &[PREPARING, PLANNING, CANCELLED, INCOMPLETE],
        PREPARING => &[BUILDING, FIXING, REVIEWING, AWAITING_INTERVENTION, CANCELLED, FAILED, INCOMPLETE],
        BUILDING => &[VALIDATING, AWAITING_INTERVENTION, PAUSED, CANCELLING, CANCELLED, FAILED, INCOMPLETE],
        FIXING => &[VALIDATING, AWAITING_INTERVENTION, PAUSED, CANCELLING, CANCELLED, FAILED, INCOMPLETE],
        VALIDATING => &[REVIEWING, COMPLETED, COMPLETED_WITH_NOTES, INCOMPLETE, AWAITING_INTERVENTION, PAUSED, CANCELLED, FAILED],
        REVIEWING => &[REVIEWING, PREPARING, COMPLETED, COMPLETED_WITH_NOTES, INCOMPLETE, AWAITING_INTERVENTION, PAUSED, CANCELLING, CANCELLED, FAILED],
        AWAITING_INTERVENTION => &[PLANNING, PREPARING, REVIEWING, VALIDATING, AWAITING_APPROVAL, INCOMPLETE, CANCELLED],
        PAUSED => &[PLANNING, PREPARING, REVIEWING, VALIDATING, AWAITING_APPROVAL, AWAITING_INTERVENTION, INCOMPLETE, CANCELLED],
        CANCELLING => &[CANCELLED],
        // Repetir solo la revisión de una ejecución terminada sin éxito completo, o continuar (1.0.14):
        // corregir lo pendiente desde el trabajo acumulado (preparar la transferencia de corrección).
        // Si el paso reabierto no puede empezar, la ejecución reabierta espera al usuario.
        INCOMPLETE | COMPLETED_WITH_NOTES => &[REVIEWING, PREPARING, AWAITING_INTERVENTION],
        _ => &[],
    };
    targets.contains(&to)
}

pub fn check(from: &str, to: &str) -> Result<()> {
    if !ALL.contains(&to) {
        bail!("Estado de Duo desconocido: {to}");
    }
    if !allowed(from, to) {
        bail!("Transición de Duo no válida: {from} → {to}");
    }
    Ok(())
}

/// Modalidades de Duo Mode.
pub const QUICK: &str = "quick";
pub const VERIFIED: &str = "verified";
pub const AUTONOMOUS: &str = "autonomous";
pub const MODALITIES: [&str; 3] = [QUICK, VERIFIED, AUTONOMOUS];

/// Clases de fase. `plan` y `review` son de solo lectura; `build` y `fix` modifican el proyecto.
pub const PHASE_PLAN: &str = "plan";
pub const PHASE_BUILD: &str = "build";
pub const PHASE_REVIEW: &str = "review";
pub const PHASE_FIX: &str = "fix";

pub fn phase_state(kind: &str) -> &'static str {
    match kind {
        PHASE_PLAN => PLANNING,
        PHASE_BUILD => BUILDING,
        PHASE_REVIEW => REVIEWING,
        _ => FIXING,
    }
}

pub fn read_only_phase(kind: &str) -> bool {
    kind == PHASE_PLAN || kind == PHASE_REVIEW
}

/// Paso pendiente que se ejecuta al reanudar (pausa o intervención). Se guarda como texto.
pub const STEP_PLAN: &str = "plan";
pub const STEP_BUILD: &str = "build";
pub const STEP_REVIEW: &str = "review";
pub const STEP_FIX: &str = "fix";
pub const STEP_VALIDATE: &str = "validate";
pub const STEP_APPROVAL: &str = "approval";

/// Repetir un paso que modifica archivos exige confirmar los efectos del intento anterior.
pub fn step_has_effects(step: &str) -> bool {
    step == STEP_BUILD || step == STEP_FIX
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn transiciones_validas_e_invalidas() {
        assert!(allowed(CREATED, PLANNING));
        assert!(allowed(PLANNING, AWAITING_APPROVAL));
        assert!(allowed(AWAITING_APPROVAL, PREPARING));
        assert!(allowed(PREPARING, BUILDING));
        assert!(allowed(BUILDING, VALIDATING));
        assert!(allowed(VALIDATING, REVIEWING));
        assert!(allowed(REVIEWING, PREPARING));
        assert!(allowed(PREPARING, FIXING));
        assert!(allowed(FIXING, VALIDATING));
        assert!(allowed(BUILDING, CANCELLING));
        assert!(allowed(CANCELLING, CANCELLED));
        // Sin atajos: no se construye sin plan ni se completa sin pasar por validación.
        assert!(!allowed(CREATED, BUILDING));
        assert!(!allowed(PLANNING, BUILDING));
        assert!(!allowed(BUILDING, COMPLETED));
        assert!(!allowed(FIXING, COMPLETED));
        assert!(!allowed(AWAITING_APPROVAL, BUILDING));
        // Los finales no vuelven a empezar (salvo repetir la revisión).
        for t in TERMINAL {
            assert!(!allowed(t, PLANNING), "{t}");
            assert!(!allowed(t, BUILDING), "{t}");
        }
        assert!(allowed(INCOMPLETE, REVIEWING));
        assert!(!allowed(CANCELLED, REVIEWING));
        assert!(!allowed(COMPLETED, REVIEWING));
        assert!(!allowed(CANCELLING, COMPLETED));
        assert!(check(BUILDING, "inventado").is_err());
    }

    #[test]
    fn todos_los_estados_tienen_salida_o_son_finales() {
        for s in ALL {
            let exits = ALL.iter().any(|t| allowed(s, t));
            assert!(exits || is_terminal(s), "{s} no tiene salida");
        }
    }

    #[test]
    fn fases_de_solo_lectura() {
        assert!(read_only_phase(PHASE_PLAN));
        assert!(read_only_phase(PHASE_REVIEW));
        assert!(!read_only_phase(PHASE_BUILD));
        assert!(!read_only_phase(PHASE_FIX));
        assert!(step_has_effects(STEP_BUILD) && step_has_effects(STEP_FIX));
        assert!(!step_has_effects(STEP_REVIEW) && !step_has_effects(STEP_PLAN));
    }
}
