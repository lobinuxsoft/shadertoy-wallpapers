//! Client for the public Shadertoy REST API (`/api/v1`).
//! Only shaders published as "Public + API" are reachable through it.

use futures::future::join_all;
use reqwest::{Client, Url};
use serde::{Deserialize, Serialize};

use crate::error::{Error, Result};

const API: &str = "https://www.shadertoy.com/api/v1";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Shader {
    pub id: String,
    pub name: String,
    pub author: String,
    pub description: String,
    pub code: String,
}

#[derive(Deserialize)]
struct QueryReply {
    #[serde(rename = "Results", default)]
    results: Vec<String>,
    #[serde(rename = "Error")]
    error: Option<String>,
}

#[derive(Deserialize)]
struct ShaderReply {
    #[serde(rename = "Shader")]
    shader: Option<RawShader>,
    #[serde(rename = "Error")]
    error: Option<String>,
}

#[derive(Deserialize)]
struct RawShader {
    info: Info,
    renderpass: Vec<RenderPass>,
}

#[derive(Deserialize)]
struct Info {
    id: String,
    name: String,
    username: String,
    #[serde(default)]
    description: String,
}

#[derive(Deserialize)]
struct RenderPass {
    #[serde(default)]
    inputs: Vec<serde_json::Value>,
    code: String,
    #[serde(rename = "type")]
    kind: String,
}

/// Shadertoy ids are six alphanumerics; checking keeps them safe as URL and path segments.
pub fn validate_id(id: &str) -> Result<()> {
    if id.len() == 6 && id.bytes().all(|b| b.is_ascii_alphanumeric()) {
        Ok(())
    } else {
        Err(Error::InvalidId(id.to_owned()))
    }
}

pub async fn search(client: &Client, key: &str, query: &str, from: u32, num: u32) -> Result<Vec<String>> {
    let mut url = Url::parse(API).map_err(|e| Error::Api(e.to_string()))?;
    url.path_segments_mut()
        .map_err(|()| Error::Api("URL base inválida".into()))?
        .extend(["shaders", "query", query]);
    let reply: QueryReply = client
        .get(url)
        .query(&[("key", key), ("sort", "popular")])
        .query(&[("from", from), ("num", num)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    match reply.error {
        Some(e) => Err(Error::Api(e)),
        None => Ok(reply.results),
    }
}

pub async fn fetch(client: &Client, key: &str, id: &str) -> Result<Shader> {
    validate_id(id)?;
    let reply: ShaderReply = client
        .get(format!("{API}/shaders/{id}"))
        .query(&[("key", key)])
        .send()
        .await?
        .error_for_status()?
        .json()
        .await?;
    if let Some(e) = reply.error {
        return Err(Error::Api(e));
    }
    let raw = reply.shader.ok_or_else(|| Error::Api("respuesta sin shader".into()))?;
    single_pass(raw)
}

/// Search page with only the shaders this project can render; the API cannot filter them itself.
pub async fn search_single_pass(
    client: &Client,
    key: &str,
    query: &str,
    from: u32,
    num: u32,
) -> Result<Vec<Shader>> {
    let ids = search(client, key, query, from, num).await?;
    let fetched = join_all(ids.iter().map(|id| fetch(client, key, id))).await;
    let mut shaders = Vec::with_capacity(fetched.len());
    for shader in fetched {
        match shader {
            Ok(s) => shaders.push(s),
            Err(Error::NotSinglePass(_)) => {}
            Err(e) => return Err(e),
        }
    }
    Ok(shaders)
}

fn single_pass(raw: RawShader) -> Result<Shader> {
    let [pass] = raw.renderpass.as_slice() else {
        return Err(Error::NotSinglePass(raw.info.id));
    };
    if pass.kind != "image" || !pass.inputs.is_empty() {
        return Err(Error::NotSinglePass(raw.info.id));
    }
    Ok(Shader {
        code: pass.code.clone(),
        id: raw.info.id,
        name: raw.info.name,
        author: raw.info.username,
        description: raw.info.description,
    })
}
