use serde::{Serialize, Serializer};

/// Every failure the UI can show; messages are user-facing, hence Spanish.
#[derive(Debug, thiserror::Error)]
pub enum Error {
    #[error("no se pudo conectar con Shadertoy: {0}")]
    Http(reqwest::Error),
    #[error("Shadertoy rechazó el pedido: {0}")]
    Api(String),
    #[error("este shader todavía no se puede usar de fondo: {0}")]
    Unsupported(String),
    #[error("Shadertoy pidió un archivo que no es una imagen suya: {0}")]
    InvalidMedia(String),
    #[error("no se pudo bajar {0} de Shadertoy ({1}); elegí una imagen propia para ese canal")]
    Download(String, String),
    #[error("falta la imagen {0}; volvé a elegirla")]
    MissingPicture(String),
    #[error("un cubemap necesita seis imágenes, en orden +X, -X, +Y, -Y, +Z, -Z")]
    CubemapFaces,
    #[error("la ruta {0:?} no es UTF-8")]
    NonUtf8Path(std::path::PathBuf),
    #[error("el id de shader «{0}» no es válido")]
    InvalidId(String),
    #[error("todavía no guardaste tu API key de Shadertoy")]
    MissingKey,
    #[error("la API key tiene que ser alfanumérica y de hasta 64 caracteres")]
    InvalidKey,
    #[error("no se pudo usar el llavero del sistema: {0}")]
    Keyring(#[from] keyring::Error),
    #[error("no encontré qsb; instalá Qt Shader Tools (qt6-qtshadertools)")]
    QsbMissing,
    #[error("qsb no pudo compilar el shader: {0}")]
    Qsb(String),
    #[error("no se pudo leer o escribir la caché: {0}")]
    Io(#[from] std::io::Error),
    #[error("metadatos inválidos: {0}")]
    Json(#[from] serde_json::Error),
    #[error("no se pudo hablar con Plasma: {0}")]
    Dbus(#[from] zbus::Error),
    #[error("Plasma: {0}")]
    Plasma(String),
    #[error("«{0}» es tu fondo ahora: poné otro antes de borrarlo")]
    InUse(String),
    #[error("no encontré la carpeta de datos del usuario")]
    NoDataDir,
    #[error("no pude abrir tu navegador ({0}); entrá a {1} a mano")]
    Browser(String, &'static str),
    #[error("la tarea se cortó: {0}")]
    Join(String),
}

impl From<reqwest::Error> for Error {
    /// Without the address: its query carries the user's API key, and this text is shown.
    fn from(e: reqwest::Error) -> Self {
        Error::Http(e.without_url())
    }
}

pub type Result<T> = std::result::Result<T, Error>;

impl Serialize for Error {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        serializer.serialize_str(&self.to_string())
    }
}
