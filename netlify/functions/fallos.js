const { getStore } = require("@netlify/blobs");

// Clave para poder editar (agregar / modificar / eliminar registros).
// Para cambiarla: editar el valor de abajo y volver a subir el proyecto a Netlify.
const EDIT_PASSWORD = "taller2026";

const STORE_NAME = "base-fallos";
const KEY = "datos";

const seedData = require("./seed-data.json");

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

  const store = getStore(STORE_NAME);

  // GET: devolver todos los registros (no requiere contraseña)
  if (event.httpMethod === "GET") {
    try {
      let data = await store.get(KEY, { type: "json" });
      if (!data) {
        data = seedData;
        await store.setJSON(KEY, data);
      }
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true, data }) };
    } catch (err) {
      return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: "Error leyendo datos" }) };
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

      await store.setJSON(KEY, data);
      return { statusCode: 200, headers, body: JSON.stringify({ ok: true }) };
    } catch (err) {
      return { statusCode: 500, headers, body: JSON.stringify({ ok: false, error: "Error guardando datos" }) };
    }
  }

  return { statusCode: 405, headers, body: JSON.stringify({ ok: false, error: "Método no permitido" }) };
};
