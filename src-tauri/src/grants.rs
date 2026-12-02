//! Rutas que el usuario eligió en un selector nativo o arrastró a la ventana (DUO-SEC-0002/0003).
//!
//! La interfaz web no decide qué rutas del sistema de archivos puede usar el backend: solo el
//! propio backend registra las que proceden de un acto del usuario (selector nativo de Tauri o
//! arrastre sobre la ventana principal). Los comandos que crean carpetas o revelan metadatos
//! consultan este registro, que vive en memoria durante la sesión.
use parking_lot::Mutex;
use std::{collections::HashSet, path::{Path, PathBuf}};

/// Clave de comparación: en Windows, sin distinguir mayúsculas y con `\` como separador.
pub fn key(path: &Path) -> String {
    let text = path.to_string_lossy();
    if cfg!(windows) {
        text.replace('/', "\\").trim_end_matches('\\').to_lowercase()
    } else {
        text.trim_end_matches('/').to_owned()
    }
}

#[derive(Default)]
pub struct PathGrants(Mutex<HashSet<String>>);

impl PathGrants {
    pub fn grant<I: IntoIterator<Item = PathBuf>>(&self, paths: I) {
        let mut set = self.0.lock();
        for path in paths {
            if path.is_absolute() {
                set.insert(key(&path));
            }
        }
    }

    pub fn contains(&self, path: &Path) -> bool {
        path.is_absolute() && self.0.lock().contains(&key(path))
    }

    /// Consume el permiso: una carpeta elegida autoriza una sola cuenta.
    pub fn take(&self, path: &Path) -> bool {
        path.is_absolute() && self.0.lock().remove(&key(path))
    }
}

/// Carpetas de configuración de cuenta elegidas con el selector nativo.
#[derive(Default)]
pub struct AccountDirs(pub PathGrants);

/// Archivos y carpetas adjuntados mediante el selector nativo o arrastrados a la ventana principal.
#[derive(Default)]
pub struct Attachments(pub PathGrants);

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn solo_se_autorizan_rutas_absolutas_registradas() {
        let grants = PathGrants::default();
        let base = std::env::temp_dir();
        let chosen = base.join("Elegida");
        grants.grant([chosen.clone(), PathBuf::from("relativa")]);
        assert!(grants.contains(&chosen));
        assert!(!grants.contains(Path::new("relativa")));
        assert!(!grants.contains(&base.join("Otra")));
        #[cfg(windows)]
        {
            let variant = PathBuf::from(chosen.to_string_lossy().to_uppercase().replace('\\', "/") + "/");
            assert!(grants.contains(&variant), "misma ruta con otra grafía");
        }
        assert!(grants.take(&chosen));
        assert!(!grants.take(&chosen), "un permiso de carpeta se consume una vez");
    }
}
