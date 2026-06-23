// ====== Estado global ======
const API_URL = "/.netlify/functions/fallos";

let data = [];
let canEdit = false;
let currentFilter = "TODOS";
let searchQuery = "";
let selectedMarca = "";
let selectedModelo = "";
let saving = false;

// ====== Utilidades ======
function normalize(s) {
  return (s || "").toString().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function escapeHtml(s) {
  return (s || "").toString()
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function highlightMatch(text, query) {
  const safe = escapeHtml(text);
  if (!query) return safe;
  const nText = normalize(text);
  const nQuery = normalize(query);
  const idx = nText.indexOf(nQuery);
  if (idx === -1) return safe;
  const before = escapeHtml(text.slice(0, idx));
  const match = escapeHtml(text.slice(idx, idx + query.length));
  const after = escapeHtml(text.slice(idx + query.length));
  return `${before}<mark>${match}</mark>${after}`;
}

function matchReason(item, query) {
  if (!query) return null;
  const q = normalize(query);
  if (item.dtc && normalize(item.dtc).includes(q)) return "Código DTC";
  if (normalize(item.marca).includes(q)) return "Marca";
  if (normalize(item.modelo).includes(q)) return "Modelo";
  if (normalize(item.motor).includes(q)) return "Motor";
  if (normalize(item.fallos).includes(q)) return "Descripción";
  return null;
}

// ====== API ======
async function fetchData() {
  const res = await fetch(API_URL);
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || "Error cargando datos");
  return json.data;
}

async function saveData(password, newData) {
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password, data: newData }),
  });
  const json = await res.json();
  if (!json.ok) throw new Error(json.error || "Error guardando datos");
  return json;
}

// ====== Render: stats ======
function renderStats() {
  const total = data.length;
  const stoppers = data.filter(d => d.stopper).length;
  const prevision = data.filter(d => d.prevision).length;
  const marcas = new Set(data.map(d => d.marca)).size;

  document.getElementById("stats").innerHTML = `
    <div class="stat"><div class="label">Total registros</div><div class="value">${total}</div></div>
    <div class="stat"><div class="label">Marcas</div><div class="value">${marcas}</div></div>
    <div class="stat stopper"><div class="label">Stoppers</div><div class="value">${stoppers}</div></div>
    <div class="stat prevision"><div class="label">Previsiones</div><div class="value">${prevision}</div></div>
  `;
}

// ====== Render: header actions ======
function renderHeaderActions() {
  const el = document.getElementById("header-actions");
  if (canEdit) {
    el.innerHTML = `
      <span class="saving-pill" id="saving-pill" style="display:${saving ? "inline-flex" : "none"}">⏳ guardando…</span>
      <button class="primary" id="btn-add">+ Agregar</button>
      <button class="ghost" id="btn-lock">🔒 Bloquear</button>
    `;
    document.getElementById("btn-add").onclick = () => openFormModal(null);
    document.getElementById("btn-lock").onclick = () => { canEdit = false; renderAll(); };
  } else {
    el.innerHTML = `<button id="btn-unlock">🔒 Modo edición</button>`;
    document.getElementById("btn-unlock").onclick = () => openPasswordModal();
  }
}

// ====== Render: selects (marca / modelo) ======
function renderSelects() {
  const marcas = [...new Set(data.map(d => d.marca))].sort();
  const marcaSelect = document.getElementById("marca-select");
  const modeloSelect = document.getElementById("modelo-select");

  marcaSelect.innerHTML = `<option value="">Todas las marcas</option>` +
    marcas.map(m => `<option value="${escapeHtml(m)}" ${m === selectedMarca ? "selected" : ""}>${escapeHtml(m)}</option>`).join("");

  const modelos = selectedMarca
    ? [...new Set(data.filter(d => d.marca === selectedMarca).map(d => d.modelo))].sort()
    : [];
  modeloSelect.innerHTML = `<option value="">Todos los modelos</option>` +
    modelos.map(m => `<option value="${escapeHtml(m)}" ${m === selectedModelo ? "selected" : ""}>${escapeHtml(m)}</option>`).join("");
  modeloSelect.disabled = !selectedMarca;

  document.getElementById("selects-row").style.display = searchQuery ? "none" : "grid";
}

// ====== Filtering ======
function getFilteredResults() {
  return data.filter(item => {
    if (searchQuery) {
      const q = normalize(searchQuery);
      const matches = normalize(item.marca).includes(q) || normalize(item.modelo).includes(q) ||
        normalize(item.motor).includes(q) || normalize(item.fallos).includes(q) ||
        normalize(item.dtc).includes(q) || normalize(item.transmision).includes(q);
      if (!matches) return false;
    } else {
      if (selectedMarca && item.marca !== selectedMarca) return false;
      if (selectedModelo && item.modelo !== selectedModelo) return false;
    }
    if (currentFilter === "STOPPER" && !item.stopper) return false;
    if (currentFilter === "PREVISION" && !item.prevision) return false;
    if (currentFilter === "SIN_ALERTA" && (item.stopper || item.prevision)) return false;
    return true;
  });
}

// ====== Render: results ======
function renderResults() {
  const results = getFilteredResults();
  const countEl = document.getElementById("results-count");
  let countText = `${results.length} resultado${results.length !== 1 ? "s" : ""}`;
  if (selectedMarca) countText += ` · ${selectedMarca}`;
  if (selectedModelo) countText += ` · ${selectedModelo}`;
  countEl.textContent = countText;

  const container = document.getElementById("results");

  if (results.length === 0) {
    container.innerHTML = `<div class="empty"><span class="big-icon">🔍</span>No se encontraron registros para esta búsqueda.</div>`;
    return;
  }

  container.innerHTML = results.map(item => renderCard(item)).join("");

  // Bind edit/delete buttons
  if (canEdit) {
    container.querySelectorAll("[data-edit-id]").forEach(btn => {
      btn.onclick = () => {
        const item = data.find(d => String(d.id) === btn.dataset.editId);
        openFormModal(item);
      };
    });
    container.querySelectorAll("[data-delete-id]").forEach(btn => {
      btn.onclick = () => handleDelete(btn.dataset.deleteId);
    });
  }
}

function renderCard(item) {
  const alertType = item.stopper ? "stopper" : item.prevision ? "prevision" : "ok";
  const badgeLabel = item.stopper ? "⛔ STOPPER" : item.prevision ? "⚠ PREVISIÓN" : "✓ SIN ALERTAS";
  const reason = matchReason(item, searchQuery);

  const metaItems = [];
  if (item.motor && item.motor !== "TODOS") metaItems.push(`<span class="card-meta-item">Motor: <strong>${highlightMatch(item.motor, searchQuery)}</strong></span>`);
  if (item.transmision && item.transmision !== "TODOS") metaItems.push(`<span class="card-meta-item">Trans: <strong>${escapeHtml(item.transmision)}</strong></span>`);
  if (item.dtc) metaItems.push(`<span class="card-meta-item">DTC: <strong>${highlightMatch(item.dtc, searchQuery)}</strong></span>`);

  const actions = canEdit ? `
    <div class="card-actions">
      <button class="icon-only ghost" data-edit-id="${item.id}" title="Editar">✏️</button>
      <button class="icon-only ghost danger-text" data-delete-id="${item.id}" title="Eliminar">🗑️</button>
    </div>` : "";

  return `
    <div class="card ${alertType}">
      <div class="card-top">
        <div style="min-width:0;">
          <div class="card-title-row">
            <span class="card-marca">${highlightMatch(item.marca, searchQuery)}</span>
            <span class="card-slash">/</span>
            <span class="card-modelo">${highlightMatch(item.modelo, searchQuery)}</span>
          </div>
          <div class="card-badges-row">
            <span class="badge ${alertType}">${badgeLabel}</span>
            ${item.anio ? `<span class="tag">${escapeHtml(item.anio)}</span>` : ""}
            ${reason && reason !== "Marca" && reason !== "Modelo" ? `<span class="tag match">coincide en: ${reason}</span>` : ""}
          </div>
          ${metaItems.length ? `<div class="card-meta-row">${metaItems.join("")}</div>` : ""}
        </div>
        ${actions}
      </div>
      <p class="card-desc">${highlightMatch(item.fallos, searchQuery)}</p>
    </div>
  `;
}

// ====== Modal: contraseña ======
function openPasswordModal() {
  const root = document.getElementById("modal-root");
  root.innerHTML = `
    <div class="modal-overlay" id="pwd-overlay">
      <div class="modal small">
        <div class="modal-head"><h2>🔒 Modo edición</h2></div>
        <p class="modal-sub">Ingresá la clave para agregar, editar o eliminar registros.</p>
        <p class="modal-error" id="pwd-error" style="display:none;">Contraseña incorrecta.</p>
        <div class="field" style="margin-bottom: 16px;">
          <input type="password" id="pwd-input" placeholder="Contraseña" autocomplete="off">
        </div>
        <div class="modal-footer">
          <button id="pwd-cancel">Cancelar</button>
          <button class="primary" id="pwd-submit">Desbloquear</button>
        </div>
      </div>
    </div>
  `;
  const overlay = document.getElementById("pwd-overlay");
  const input = document.getElementById("pwd-input");
  input.focus();

  const close = () => { root.innerHTML = ""; };
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
  document.getElementById("pwd-cancel").onclick = close;

  const submit = async () => {
    const pwd = input.value;
    const errorEl = document.getElementById("pwd-error");
    try {
      // Probamos guardando los mismos datos actuales: si la clave es correcta, el server acepta.
      await saveData(pwd, data);
      canEdit = true;
      close();
      renderAll();
    } catch (err) {
      errorEl.style.display = "block";
    }
  };
  document.getElementById("pwd-submit").onclick = submit;
  input.onkeydown = (e) => { if (e.key === "Enter") submit(); };
}

// ====== Modal: formulario agregar/editar ======
let formPasswordCache = null; // guardamos la clave en memoria tras desbloquear, para no pedirla en cada guardado

function openFormModal(item) {
  const root = document.getElementById("modal-root");
  const isEdit = !!item;
  const f = item || { marca: "", modelo: "", motor: "", transmision: "", anio: "", dtc: "", stopper: false, prevision: false, fallos: "" };
  const marcas = [...new Set(data.map(d => d.marca))].sort();

  root.innerHTML = `
    <div class="modal-overlay" id="form-overlay">
      <div class="modal">
        <div class="modal-head">
          <h2>${isEdit ? "Editar registro" : "Nuevo registro"}</h2>
          <button class="icon-only ghost" id="form-close">✕</button>
        </div>
        <div class="form-grid">
          <div class="field">
            <label>Marca *</label>
            <input id="f-marca" value="${escapeHtml(f.marca)}" placeholder="Ej: TOYOTA" list="marcas-list">
            <datalist id="marcas-list">${marcas.map(m => `<option value="${escapeHtml(m)}">`).join("")}</datalist>
          </div>
          <div class="field">
            <label>Modelo *</label>
            <input id="f-modelo" value="${escapeHtml(f.modelo)}" placeholder="Ej: COROLLA">
          </div>
          <div class="field">
            <label>Motor</label>
            <input id="f-motor" value="${escapeHtml(f.motor)}" placeholder="Ej: 1.8 16v">
          </div>
          <div class="field">
            <label>Transmisión</label>
            <input id="f-transmision" value="${escapeHtml(f.transmision)}" placeholder="Ej: MT / AT">
          </div>
          <div class="field">
            <label>Año / Período</label>
            <input id="f-anio" value="${escapeHtml(f.anio)}" placeholder="Ej: 2015 al 2018">
          </div>
          <div class="field">
            <label>Códigos DTC</label>
            <input id="f-dtc" value="${escapeHtml(f.dtc)}" placeholder="Ej: P0016, P0301">
          </div>
        </div>
        <div class="field">
          <label>Descripción de fallos *</label>
          <textarea id="f-fallos" rows="5" placeholder="Describir los fallos típicos, síntomas, procedimientos...">${escapeHtml(f.fallos)}</textarea>
        </div>
        <div class="checkbox-row">
          <label><input type="checkbox" id="f-stopper" ${f.stopper ? "checked" : ""}> <span style="color:var(--danger-text)">STOPPER (rechazar)</span></label>
          <label><input type="checkbox" id="f-prevision" ${f.prevision ? "checked" : ""}> <span style="color:var(--warn-text)">PREVISIÓN</span></label>
        </div>
        <p class="modal-error" id="form-error" style="display:none;"></p>
        <div class="modal-footer">
          <button id="form-cancel">Cancelar</button>
          <button class="primary" id="form-save">Guardar</button>
        </div>
      </div>
    </div>
  `;

  const overlay = document.getElementById("form-overlay");
  const close = () => { root.innerHTML = ""; };
  overlay.onclick = (e) => { if (e.target === overlay) close(); };
  document.getElementById("form-close").onclick = close;
  document.getElementById("form-cancel").onclick = close;

  document.getElementById("form-save").onclick = async () => {
    const marca = document.getElementById("f-marca").value.trim().toUpperCase();
    const modelo = document.getElementById("f-modelo").value.trim().toUpperCase();
    const fallos = document.getElementById("f-fallos").value.trim();
    const errorEl = document.getElementById("form-error");

    if (!marca || !modelo || !fallos) {
      errorEl.textContent = "Marca, modelo y descripción son obligatorios.";
      errorEl.style.display = "block";
      return;
    }

    const newItem = {
      id: isEdit ? item.id : Date.now(),
      marca, modelo,
      motor: document.getElementById("f-motor").value.trim(),
      transmision: document.getElementById("f-transmision").value.trim(),
      anio: document.getElementById("f-anio").value.trim(),
      dtc: document.getElementById("f-dtc").value.trim().toUpperCase(),
      stopper: document.getElementById("f-stopper").checked,
      prevision: document.getElementById("f-prevision").checked,
      fallos,
    };

    let newData;
    if (isEdit) {
      newData = data.map(d => d.id === item.id ? newItem : d);
    } else {
      newData = [...data, newItem];
    }

    await persistAndRender(newData, errorEl, close);
  };
}

async function persistAndRender(newData, errorEl, onSuccess) {
  const pwd = await getEditPassword();
  if (pwd === null) return; // usuario canceló el reingreso de clave

  saving = true;
  renderHeaderActions();
  try {
    await saveData(pwd, newData);
    data = newData;
    saving = false;
    onSuccess();
    renderAll();
  } catch (err) {
    saving = false;
    renderHeaderActions();
    if (errorEl) {
      errorEl.textContent = "No se pudo guardar: " + err.message;
      errorEl.style.display = "block";
    } else {
      alert("No se pudo guardar: " + err.message);
    }
  }
}

// Pedimos la clave una vez y la cacheamos en memoria para esta sesión de edición
async function getEditPassword() {
  if (formPasswordCache) return formPasswordCache;
  const pwd = prompt("Confirmá la contraseña de edición para guardar este cambio:");
  if (pwd === null) return null;
  formPasswordCache = pwd;
  return pwd;
}

// ====== Eliminar ======
async function handleDelete(id) {
  if (!confirm("¿Eliminar este registro?")) return;
  const newData = data.filter(d => String(d.id) !== String(id));
  await persistAndRender(newData, null, () => {});
}

// ====== Render orquestador ======
function renderAll() {
  renderStats();
  renderHeaderActions();
  renderSelects();
  renderResults();
}

// ====== Init ======
async function init() {
  document.getElementById("results-count").textContent = "Cargando base de datos...";

  document.getElementById("search-input").addEventListener("input", (e) => {
    searchQuery = e.target.value;
    selectedMarca = "";
    selectedModelo = "";
    document.getElementById("clear-search").style.display = searchQuery ? "block" : "none";
    renderSelects();
    renderResults();
  });

  document.getElementById("clear-search").addEventListener("click", () => {
    searchQuery = "";
    document.getElementById("search-input").value = "";
    document.getElementById("clear-search").style.display = "none";
    renderSelects();
    renderResults();
  });

  document.getElementById("marca-select").addEventListener("change", (e) => {
    selectedMarca = e.target.value;
    selectedModelo = "";
    renderSelects();
    renderResults();
  });

  document.getElementById("modelo-select").addEventListener("change", (e) => {
    selectedModelo = e.target.value;
    renderResults();
  });

  document.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      currentFilter = chip.dataset.filter;
      document.querySelectorAll(".chip").forEach(c => c.classList.remove("active"));
      chip.classList.add("active");
      renderResults();
    });
  });

  try {
    data = await fetchData();
  } catch (err) {
    document.getElementById("results-count").textContent = "";
    document.getElementById("results").innerHTML = `<div class="empty">⚠️ No se pudo conectar con el servidor.<br><span style="font-size:11px">${escapeHtml(err.message)}</span></div>`;
    return;
  }

  renderAll();
}

init();
