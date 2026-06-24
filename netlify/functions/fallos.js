// ====== Configuración ======
// La clave de edición se guarda acá. Para cambiarla: editar el valor y
// volver a subir el archivo al repositorio de GitHub.
const EDIT_PASSWORD = "taller2026";

// Datos del repositorio donde se guarda la base de datos (el JSON con los registros).
// El token NUNCA va escrito acá: se lee desde una variable de entorno configurada
// en Netlify (Site settings > Environment variables), por seguridad.
const GITHUB_OWNER = "pablopivetta-max";
const GITHUB_REPO = "base-fallos-app";
const GITHUB_BRANCH = "main";
const DATA_PATH = "netlify/functions/seed-data.json"; // archivo que actúa como "base de datos"

const GITHUB_TOKEN = process.env.GITHUB_TOKEN;
const GITHUB_API = `https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${DATA_PATH}`;

async function githubRequest(method, body) {
  const res = await fetch(GITHUB_API + (method === "GET" ? `?ref=${GITHUB_BRANCH}` : ""), {
    method,
    headers: {
      Authorization: `Bearer ${GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "Content-Type": "application/json",
      "User-Agent": "base-fallos-app",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = json.message || `GitHub API error (${res.status})`;
    throw new Error(msg);
  }
  return json;
}

async function readData() {
  const file = await githubRequest("GET");
  const content = Buffer.from(file.content, "base64").toString("utf-8");
  return { data: JSON.parse(content), sha: file.sha };
}

async function writeData(newData, sha) {
  const content = Buffer.from(JSON.stringify(newData, null, 2)).toString("base64");
  await githubRequest("PUT", {
    message: "Actualizar base de fallos",
    content,
    sha,
    branch: GITHUB_BRANCH,
  });
}

exports.handler = async (event) => {
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 200, headers, body: "" };
  }

  if (!GITHUB_TOKEN) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        ok: false,
        error: "Falta configurar GITHUB_TOKEN en las variables de entorno de Netlify.",
      }),
    };
  }

  // GET: devolver todos los registros (no requiere contraseña)
  if (event.httpMethod === "GET") {
    try {
      const { data } = await readData();
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, data }) };
    } catch (err) {
      return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: "Error leyendo datos: " + err.message }) };
    }
  }

  // POST: guardar registros (requiere contraseña)
  if (event.httpMethod === "POST") {
    try {
      const body = JSON.parse(event.body || "{}");
      const { password, data } = body;

      if (password !== EDIT_PASSWORD) {
        return { statusCode: 401, headers, body: JSON.stringify({ ok: false, error: "Contraseña incorrecta" }) };
      }
      if (!Array.isArray(data)) {
        return { statusCode: 400, headers, body: JSON.stringify({ ok: false, error: "Formato de datos inválido" }) };
      }

      const { sha } = await readData();
      await writeData(data, sha);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    } catch (err) {
      return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: "Error guardando datos: " + err.message }) };
    }
  }

  return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: "Método no permitido" }) };
};

