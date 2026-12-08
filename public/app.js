// ==========================================================================
// INVERSIONES DG 67, C.A. - FRONTEND LOGIC (TURSO CLOUD)
// ==========================================================================

const state = {
  products: [],
  catalogProducts: [],
  suppliers: [],
  categories: [],
  warehouses: [],
  tasasBcv: [],
  metodoValoracionKardex: 'CPP',
  dashboard: null,
  activeTab: 'tab-dashboard',
  modalBcvAbierto: false,
  tomaFisicaEstatus: 'ABIERTA',
  tomaFisicaInfo: null
};

// --------------------------------------------------------------------------
// UTILIDADES SEGURAS MULTI-NAVEGADOR (HTML Escape, Fechas Locales, Descargas)
// --------------------------------------------------------------------------
function getPeriodoActivoFiscal() {
  if (window.CalendarioFiscal && typeof window.CalendarioFiscal.getPeriodoActivo === 'function') {
    return window.CalendarioFiscal.getPeriodoActivo();
  }
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getFechaActivaFiscal() {
  if (window.CalendarioFiscal && typeof window.CalendarioFiscal.getFechaActiva === 'function') {
    return window.CalendarioFiscal.getFechaActiva();
  }
  return new Date().toISOString().slice(0, 10);
}

function getEtiquetaMesCierreDinamica(periodo) {
  if (periodo === '2025-12') return 'Diciembre 2025 (Inventario Inicial Base)';
  if (window.CalendarioFiscal) {
    const info = window.CalendarioFiscal.getPeriodoInfo(periodo);
    const nombre = window.CalendarioFiscal.formatearPeriodo(periodo, 'nombre');
    if (info?.solo_lectura) return `${nombre} (Mes Declarado)`;
    if (info?.es_actual) return `${nombre} (Mes Activo en Curso)`;
    if (info?.es_pendiente_cierre) return `${nombre} (Pendiente de Cierre)`;
    return nombre;
  }
  return periodo;
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}
window.escapeHtml = escapeHtml;

function parseFechaLocalSegura(raw) {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  const s = String(raw).trim();
  const soloFecha = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (soloFecha) {
    return new Date(Number(soloFecha[1]), Number(soloFecha[2]) - 1, Number(soloFecha[3]), 12, 0, 0);
  }
  const normalized = s.includes(' ') && !s.includes('T') ? s.replace(' ', 'T') : s;
  const d = new Date(normalized);
  return Number.isNaN(d.getTime()) ? null : d;
}

function getHoyLocalISO() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function descargarDesdeUrlDirecta(url) {
  if (!url) return;
  const a = document.createElement('a');
  a.href = url;
  a.rel = 'noopener';
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => a.remove(), 1000);
}

function exportarWorkbookSeguro(wb, fileName) {
  try {
    const wbout = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
    const blob = new Blob([wbout], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      a.remove();
      URL.revokeObjectURL(url);
    }, 10000);
  } catch (e) {
    XLSX.writeFile(wb, fileName);
  }
}

// Descarga segura de reportes planos .TXT exclusivos del contribuyente INVERSIONES DG 67, C.A.
function descargarTxtOficialDG67(fileName, lines) {
  const contenido = '\uFEFF' + (Array.isArray(lines) ? lines.join('\r\n') : String(lines || ''));
  const blob = new Blob([contenido], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.style.display = 'none';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => {
    a.remove();
    URL.revokeObjectURL(url);
  }, 10000);
}
window.descargarTxtOficialDG67 = descargarTxtOficialDG67;

function _padR(str, len) {
  const s = String(str ?? '').replace(/\r?\n/g, ' ').trim();
  return s.length > len ? s.slice(0, Math.max(1, len - 1)) + '…' : s.padEnd(len, ' ');
}
function _padL(str, len) {
  const s = String(str ?? '').replace(/\r?\n/g, ' ').trim();
  return s.length > len ? s.slice(0, len) : s.padStart(len, ' ');
}

// Matriz centralizada de permisos por rol (Punto 7)
function getRolUsuarioActual() {
  return String(state.currentUser?.rol || '').toUpperCase();
}
function isOperadorTiendaRol() {
  const rol = getRolUsuarioActual();
  return rol === 'OPERADOR' || rol === 'VENDEDOR';
}
function puedeEditarTomaFisica() {
  const rol = getRolUsuarioActual();
  return ['TOMA_FISICA', 'OPERADOR', 'VENDEDOR', 'ADMIN', 'ADMINISTRADOR', 'AUDITOR', 'AUDITOR_MASTER'].includes(rol);
}
function puedeGestionarActaFormalTomaFisica() {
  const rol = getRolUsuarioActual();
  return ['TOMA_FISICA', 'ADMIN', 'ADMINISTRADOR', 'AUDITOR', 'AUDITOR_MASTER'].includes(rol);
}
window.puedeEditarTomaFisica = puedeEditarTomaFisica;
window.puedeGestionarActaFormalTomaFisica = puedeGestionarActaFormalTomaFisica;

// --------------------------------------------------------------------------
// FORMATEO MONETARIO GLOBAL BIMONETARIO (Bs. / USD)
// --------------------------------------------------------------------------
function fmtBs(val) {
  return Number(val || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function fmtUsd(val) {
  return Number(val || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// --------------------------------------------------------------------------
// OPTIMIZADOR DE RENDIMIENTO: DEBOUNCE PARA ENTRADAS Y BÚSQUEDAS EN VIVO
// Evita el congelamiento y sobrecarga del hilo principal del navegador
// --------------------------------------------------------------------------
function debounce(func, wait) {
  let timeout;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeout);
      func(...args);
    };
    clearTimeout(timeout);
    timeout = setTimeout(later, wait);
  };
}

const debouncedBuscarSalidasTienda = debounce((q) => buscarSalidasTiendaParaVenta(q), 300);
const debouncedCargarTablaSalidasModal = debounce(() => cargarTablaSalidasTiendaModal(), 300);
const debouncedCargarTablaEntradasModal = debounce(() => cargarTablaEntradasTiendaModal(), 300);
const debouncedFiltrarAuditoriaEnVivo = debounce(() => filtrarAuditoriaEnVivo(), 200);
const debouncedFiltrarEntradasPendientes = debounce((q) => filtrarEntradasPendientesTienda(q), 250);

window.debouncedBuscarSalidasTienda = debouncedBuscarSalidasTienda;
window.debouncedCargarTablaSalidasModal = debouncedCargarTablaSalidasModal;
window.debouncedCargarTablaEntradasModal = debouncedCargarTablaEntradasModal;
window.debouncedFiltrarAuditoriaEnVivo = debouncedFiltrarAuditoriaEnVivo;
window.debouncedFiltrarEntradasPendientes = debouncedFiltrarEntradasPendientes;

// --------------------------------------------------------------------------
// CONTROL DE ACCESO CORPORATIVO Y AUTENTICACIÓN (UNIÓN CONTABLE GLOBAL)
// --------------------------------------------------------------------------
const AUTH_STORAGE_KEY = 'dg67_auth_session';

// Interceptor global de fetch para adjuntar automáticamente token HMAC y rol en peticiones /api/*
(function installAuthFetchInterceptor() {
  const nativeFetch = window.fetch.bind(window);
  window.fetch = function(input, init) {
    try {
      const reqUrl = typeof input === 'string' ? input : (input && input.url ? input.url : '');
      const isApiReq = reqUrl.startsWith('/api/') || reqUrl.startsWith(window.location.origin + '/api/');
      if (isApiReq) {
        const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
        if (raw) {
          const sess = JSON.parse(raw);
          const nextInit = Object.assign({}, init || {});
          const hdrs = new Headers(nextInit.headers || (input instanceof Request ? input.headers : undefined));
          if (sess?.token && !hdrs.has('Authorization')) {
            hdrs.set('Authorization', 'Bearer ' + sess.token);
          }
          if (sess?.usuario?.rol && !hdrs.has('X-Suma-Role')) {
            hdrs.set('X-Suma-Role', String(sess.usuario.rol).toUpperCase());
          }
          nextInit.headers = hdrs;
          return nativeFetch(input, nextInit);
        }
      }
    } catch (e) { }
    return nativeFetch(input, init);
  };
})();

// --------------------------------------------------------------------------
// SISTEMA DE SEGURIDAD: CIERRE AUTOMÁTICO DE SESIÓN POR INACTIVIDAD (15 MIN)
// Política de Seguridad Corporativa para Sistemas Contables y Fiscales
// --------------------------------------------------------------------------
const TIEMPO_INACTIVIDAD_TOTAL_MS = 15 * 60 * 1000; // 15 minutos exactos
const TIEMPO_ADVERTENCIA_MS = 14 * 60 * 1000;       // 14 minutos (advertencia con 60 seg)
let ultimaActividadTimestamp = Date.now();
let inactividadIntervalId = null;
let inactividadModalAbierto = false;
let throttleActividadTimeout = null;

function registrarActividadUsuario() {
  if (inactividadModalAbierto) return;
  if (!throttleActividadTimeout) {
    ultimaActividadTimestamp = Date.now();
    throttleActividadTimeout = setTimeout(() => {
      throttleActividadTimeout = null;
    }, 2000);

    // Mantener sincronizado el sello de actividad en sessionStorage
    try {
      const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
      if (raw) {
        const s = JSON.parse(raw);
        s.lastActivity = Date.now();
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(s));
      }
    } catch (e) { }
  }
}

let inactividadListenersBound = false;
function iniciarMonitoreoInactividad() {
  if (!inactividadListenersBound) {
    ['mousemove', 'mousedown', 'keydown', 'touchstart', 'scroll'].forEach(evt => {
      window.addEventListener(evt, registrarActividadUsuario, { passive: true, capture: evt === 'scroll' });
    });
    inactividadListenersBound = true;
  }

  if (inactividadIntervalId) clearInterval(inactividadIntervalId);
  inactividadIntervalId = setInterval(evaluarInactividadSesion, 1000);
}

function evaluarInactividadSesion() {
  if (!state.currentUser) return;

  const transcurrido = Date.now() - ultimaActividadTimestamp;

  if (transcurrido >= TIEMPO_INACTIVIDAD_TOTAL_MS) {
    cerrarSesionPorInactividad(false);
  } else if (transcurrido >= TIEMPO_ADVERTENCIA_MS) {
    if (!inactividadModalAbierto) {
      inactividadModalAbierto = true;
      const modalAdv = document.getElementById('modal-advertencia-inactividad');
      if (modalAdv) modalAdv.style.display = 'flex';
    }
    const segRestantes = Math.max(0, Math.ceil((TIEMPO_INACTIVIDAD_TOTAL_MS - transcurrido) / 1000));
    const countEl = document.getElementById('inactividad-countdown');
    if (countEl) countEl.textContent = segRestantes;
  } else {
    if (inactividadModalAbierto) {
      inactividadModalAbierto = false;
      const modalAdv = document.getElementById('modal-advertencia-inactividad');
      if (modalAdv) modalAdv.style.display = 'none';
    }
  }
}

function continuarSesionInactividad() {
  ultimaActividadTimestamp = Date.now();
  inactividadModalAbierto = false;
  const modalAdv = document.getElementById('modal-advertencia-inactividad');
  if (modalAdv) modalAdv.style.display = 'none';
  try {
    const raw = sessionStorage.getItem(AUTH_STORAGE_KEY);
    if (raw) {
      const s = JSON.parse(raw);
      s.lastActivity = Date.now();
      sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(s));
    }
  } catch (e) { }
  showToast('✅ Sesión activa renovada. Puede continuar trabajando.', 'success');
}

function cerrarSesionPorInactividad(manual = false) {
  inactividadModalAbierto = false;
  const modalAdv = document.getElementById('modal-advertencia-inactividad');
  if (modalAdv) modalAdv.style.display = 'none';
  if (inactividadIntervalId) {
    clearInterval(inactividadIntervalId);
    inactividadIntervalId = null;
  }

  try {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.clear();
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem('dg67_auth_session');
    localStorage.removeItem('dg67_auth_token');
  } catch (e) { }
  try {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  } catch (e) { }

  appInitialized = false;
  state.currentUser = null;
  state.activeTab = 'tab-dashboard';
  state.products = [];
  state.dashboard = null;

  const userEl = document.getElementById('login-username');
  const pwdEl = document.getElementById('login-password');
  if (userEl) userEl.value = '';
  if (pwdEl) pwdEl.value = '';

  showLogin();

  const alertEl = document.getElementById('login-error-alert');
  const alertText = document.getElementById('login-error-text');
  if (alertEl && alertText) {
    alertEl.style.display = 'flex';
    if (manual) {
      alertEl.style.background = '#eff6ff';
      alertEl.style.border = '1px solid #93c5fd';
      alertEl.style.color = '#1e40af';
      alertText.textContent = 'ℹ️ Sesión de trabajo finalizada a petición del usuario.';
    } else {
      alertEl.style.background = '#fef2f2';
      alertEl.style.border = '1.5px solid #f87171';
      alertEl.style.color = '#991b1b';
      alertText.innerHTML = '🔒 <strong>Sesión cerrada por inactividad (15 minutos):</strong> Por resguardo de la seguridad contable y fiscal, su sesión fue cerrada automáticamente. Por favor ingrese sus credenciales nuevamente.';
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  checkAuthSession();
});

function checkAuthSession() {
  // 1. Limpieza preventiva y forzosa de cualquier clave persistente residual en localStorage
  try {
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem('dg67_auth_session');
    localStorage.removeItem('dg67_auth_token');
  } catch (e) { }

  // 2. Política de Seguridad Fiscal: Solo se admite sesión activa en sessionStorage (se destruye al cerrar la ventana)
  const sessionData = sessionStorage.getItem(AUTH_STORAGE_KEY);
  if (sessionData) {
    try {
      const session = JSON.parse(sessionData);
      const now = Date.now();
      const lastActive = Number(session.lastActivity || now);

      // Caducidad de sesión por inactividad estricta (15 minutos)
      if (now - lastActive > TIEMPO_INACTIVIDAD_TOTAL_MS) {
        sessionStorage.removeItem(AUTH_STORAGE_KEY);
        state.currentUser = null;
        showLogin();
        const alertEl = document.getElementById('login-error-alert');
        const alertText = document.getElementById('login-error-text');
        if (alertEl && alertText) {
          alertEl.style.display = 'flex';
          alertEl.style.background = '#fef2f2';
          alertEl.style.border = '1.5px solid #f87171';
          alertEl.style.color = '#991b1b';
          alertText.innerHTML = '🔒 <strong>Sesión finalizada por inactividad:</strong> Ingrese sus credenciales para continuar.';
        }
        return;
      }

      if (session && session.usuario && session.token) {
        session.lastActivity = now;
        sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
        showApp(session.usuario);
        initApp();
        return;
      }
    } catch (e) {
      sessionStorage.removeItem(AUTH_STORAGE_KEY);
    }
  }
  showLogin();
}

function showLogin() {
  const loginScreen = document.getElementById('login-screen');
  const appLayout = document.getElementById('app-layout');
  if (loginScreen) loginScreen.style.display = 'flex';
  if (appLayout) appLayout.style.display = 'none';

  // Cerrar cualquier modal, drawer o menú lateral residual
  document.body.classList.remove('print-modal-impresion', 'print-modal-acta', 'modal-scroll-lock');
  document.querySelectorAll('.modal-overlay').forEach(m => {
    m.style.display = 'none';
    m.classList.remove('is-open');
  });
  document.getElementById('pzero-drawer')?.classList.remove('open');
  document.getElementById('pzero-drawer-backdrop')?.classList.remove('active');
  document.getElementById('app-sidebar')?.classList.remove('sidebar-open');
  document.getElementById('sidebar-backdrop')?.classList.remove('active');

  const userInput = document.getElementById('login-username');
  const pwdInput = document.getElementById('login-password');
  if (userInput) {
    userInput.value = '';
    try { userInput.focus({ preventScroll: true }); } catch (e) {}
  }
  if (pwdInput) {
    pwdInput.value = '';
  }
}

function actualizarIdentidadUsuarioVisual(user) {
  if (!user) return;

  const initials = (user.nombre || user.usuario || 'DG')
    .split(' ')
    .map(w => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase() || 'DG';

  const roleText = (user.rol === 'TOMA_FISICA' ? 'TOMA FÍSICA' : (user.rol || 'USUARIO')).toUpperCase();
  const userName = user.nombre || user.usuario || 'Usuario';

  // 1. Sidebar Ficha
  const nameEl = document.getElementById('user-name-display');
  const roleEl = document.getElementById('user-role-display');
  const avatarEl = document.getElementById('user-avatar');
  if (nameEl) nameEl.textContent = userName;
  if (roleEl) roleEl.textContent = roleText;
  if (avatarEl) avatarEl.textContent = initials;

  // 2. Topbar Ficha Superior (Siempre visible en todas las pantallas)
  const topName = document.getElementById('topbar-user-name');
  const topRole = document.getElementById('topbar-user-role');
  const topAvatar = document.getElementById('topbar-user-avatar');
  if (topName) topName.textContent = userName;
  if (topRole) {
    topRole.textContent = roleText;
    if (user.rol === 'TOMA_FISICA') {
      topRole.style.background = '#d1fae5';
      topRole.style.color = '#065f46';
      topRole.style.border = '1px solid #a7f3d0';
    } else if (user.rol === 'ADMIN') {
      topRole.style.background = '#dbeafe';
      topRole.style.color = '#1e40af';
      topRole.style.border = '1px solid #bfdbfe';
    } else if (user.rol === 'AUDITOR_MASTER') {
      topRole.style.background = '#fef3c7';
      topRole.style.color = '#92400e';
      topRole.style.border = '1px solid #fde68a';
    } else {
      topRole.style.background = '#e2e8f0';
      topRole.style.color = '#334155';
      topRole.style.border = '1px solid #cbd5e1';
    }
  }
  if (topAvatar) topAvatar.textContent = initials;
}

function showApp(user) {
  const loginScreen = document.getElementById('login-screen');
  const appLayout = document.getElementById('app-layout');
  if (loginScreen) loginScreen.style.display = 'none';
  if (appLayout) appLayout.style.display = 'flex';

  state.currentUser = user || null;
  ultimaActividadTimestamp = Date.now();
  iniciarMonitoreoInactividad();

  if (user) {
    actualizarIdentidadUsuarioVisual(user);

    // Restricción de Navegación por Rol (Punto 7):
    // - TOMA_FISICA: Solo Toma Física y Ajuste de Stock
    // - OPERADOR (Tienda/Almacén): Exclusivamente Gestión de Inventarios (Dashboard, Inventario, Entradas, Salidas, Kardex, Toma Física habilitada para edición). CERO acceso fiscal.
    const rolActual = String(user.rol || '').toUpperCase();
    const isAuditorTomaFisica = (rolActual === 'TOMA_FISICA');
    const isOperadorTienda = (rolActual === 'OPERADOR' || rolActual === 'VENDEDOR');
    const tabsOperadorPermitidas = new Set([
      'tab-dashboard', 'tab-inventario', 'tab-entrada', 'tab-salida',
      'tab-kardex', 'tab-punto-cero'
    ]);

    document.querySelectorAll('#main-nav .nav-tab').forEach(tab => {
      const tId = tab.dataset.tab;
      if (isAuditorTomaFisica) {
        tab.style.display = (tId === 'tab-punto-cero') ? 'flex' : 'none';
      } else if (isOperadorTienda) {
        tab.style.display = tabsOperadorPermitidas.has(tId) ? 'flex' : 'none';
      } else {
        tab.style.display = 'flex';
      }
    });

    document.querySelectorAll('#main-nav .nav-section-title').forEach(sec => {
      if (isAuditorTomaFisica) {
        sec.style.display = 'none';
      } else if (isOperadorTienda) {
        const txt = (sec.textContent || '').toUpperCase();
        const esSeccionOculta = txt.includes('FISCAL') || txt.includes('SENIAT') || txt.includes('ADMINISTRACI') || txt.includes('CONFIGURACI') || txt.includes('SISTEMA');
        sec.style.display = esSeccionOculta ? 'none' : 'block';
      } else {
        sec.style.display = 'block';
      }
    });

    // Etiqueta dinámica de especialidad en Topbar y Sidebar
    const crumbSuma = document.querySelector('.crumb-suma');
    if (crumbSuma) {
      crumbSuma.textContent = isOperadorTienda ? 'SUMA • Gestión de Inventarios' : 'SUMA • Inventario & Fiscal';
    }

    const bannerAuditor = document.getElementById('pzero-banner-auditor-rol');
    if (bannerAuditor) {
      bannerAuditor.style.display = (isAuditorTomaFisica || isOperadorTienda) ? 'flex' : 'none';
    }

    const canAccessFiscal = !isAuditorTomaFisica && !isOperadorTienda;
    const btnTopExcel = document.getElementById('btn-export-excel');
    const btnTopPdf = document.getElementById('btn-export-pdf');
    const btnTabPdf = document.getElementById('btn-tab-export-pdf');
    const btnTabReportesMensuales = document.getElementById('btn-tab-reportes-mensuales');
    const panelConcSalidas = document.getElementById('panel-conciliacion-salidas');
    const formDailyBcv = document.getElementById('form-daily-bcv');
    const dailyBcvLeft = document.querySelector('.daily-bcv-left');

    if (btnTopExcel) btnTopExcel.style.display = isAuditorTomaFisica ? 'none' : '';
    if (btnTopPdf) btnTopPdf.style.display = canAccessFiscal ? '' : 'none';
    if (btnTabPdf) btnTabPdf.style.display = canAccessFiscal ? '' : 'none';
    if (btnTabReportesMensuales) btnTabReportesMensuales.style.display = canAccessFiscal ? '' : 'none';
    // Panel de Facturas Pendientes de Salida: VISIBLE para Operador y Admin (oculto solo para Auditor Toma Física)
    if (panelConcSalidas) panelConcSalidas.style.display = isAuditorTomaFisica ? 'none' : '';
    const tabBtnSalHuerf = document.getElementById('tab-btn-cruce-sal-huerfanas');
    if (tabBtnSalHuerf) tabBtnSalHuerf.style.display = canAccessFiscal ? '' : 'none';
    const kpiCardSalHuerf = document.getElementById('cruce-salidas-kpi-card-huerfanas');
    if (kpiCardSalHuerf) kpiCardSalHuerf.style.display = canAccessFiscal ? '' : 'none';
    const tituloPanelSal = document.getElementById('panel-salidas-titulo');
    if (tituloPanelSal) {
      tituloPanelSal.textContent = isOperadorTienda
        ? '📋 Facturas de Venta Pendientes por Dar Salida (Almacén)'
        : '📋 Facturas de Venta Pendientes por Dar Salida (Reportes Z vs Almacén)';
    }
    if (formDailyBcv) formDailyBcv.style.display = canAccessFiscal ? '' : 'none';
    if (dailyBcvLeft) {
      if (canAccessFiscal) {
        dailyBcvLeft.style.cursor = 'pointer';
        dailyBcvLeft.setAttribute('onclick', 'abrirModalTasaBcvDia()');
      } else {
        dailyBcvLeft.style.cursor = 'default';
        dailyBcvLeft.removeAttribute('onclick');
      }
    }

    document.querySelectorAll('[onclick*="tab-configuracion"], [onclick*="tab-movimientos"]').forEach(el => {
      el.style.display = canAccessFiscal ? '' : 'none';
    });

    // En Entradas, ocultar pestañas de auditoría fiscal para Operador (manteniendo Facturas Pendientes por Dar Entrada)
    const tabBtnSinFiscal = document.getElementById('tab-btn-cruce-sin-fiscal');
    if (tabBtnSinFiscal) tabBtnSinFiscal.style.display = canAccessFiscal ? '' : 'none';
  }
}

async function handleLoginSubmit(event) {
  if (event) event.preventDefault();

  const userEl = document.getElementById('login-username');
  const pwdEl = document.getElementById('login-password');
  const alertEl = document.getElementById('login-error-alert');
  const alertText = document.getElementById('login-error-text');
  const btnSubmit = document.getElementById('btn-login-submit');
  const btnText = document.getElementById('login-btn-text');

  const usuario = (userEl?.value || '').trim();
  const password = pwdEl?.value || '';

  if (!usuario || !password) {
    if (alertEl && alertText) {
      alertText.textContent = 'Por favor ingrese su usuario y contraseña.';
      alertEl.style.display = 'flex';
    }
    return;
  }

  // Ocultar error previo y poner estado de carga
  if (alertEl) alertEl.style.display = 'none';
  if (btnSubmit) btnSubmit.disabled = true;
  if (btnText) btnText.textContent = 'Verificando credenciales...';

  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ usuario, password })
    });

    const text = await res.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      throw new Error(text || `Error de comunicación con el servidor (${res.status})`);
    }

    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'Credenciales inválidas.');
    }

    // SEGURIDAD CORPORATIVA: Almacenar la sesión EXCLUSIVAMENTE en sessionStorage
    // Al cerrar la ventana o navegador, la sesión es destruida por el motor del navegador
    data.loginTimestamp = Date.now();
    data.lastActivity = Date.now();
    sessionStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(data));

    // Purgar cualquier dato residual previo de localStorage
    try {
      localStorage.removeItem(AUTH_STORAGE_KEY);
      localStorage.removeItem('dg67_auth_session');
      localStorage.removeItem('dg67_auth_token');
    } catch (e) { }

    showToast(`Bienvenido, ${data.usuario.nombre || data.usuario.usuario}`, 'success');
    showApp(data.usuario);
    initApp();

  } catch (error) {
    if (alertEl && alertText) {
      alertText.textContent = error.message;
      alertEl.style.display = 'flex';
      alertEl.style.background = '#fef2f2';
      alertEl.style.border = '1px solid #fecaca';
      alertEl.style.color = '#991b1b';
    }
    if (pwdEl) {
      pwdEl.value = '';
      pwdEl.focus();
    }
  } finally {
    if (btnSubmit) btnSubmit.disabled = false;
    if (btnText) btnText.textContent = 'Ingresar al Sistema';
  }
}

function logoutSession() {
  // 1. Limpieza total e irrevocable de credenciales en sessionStorage y localStorage
  try {
    sessionStorage.removeItem(AUTH_STORAGE_KEY);
    sessionStorage.clear();
    localStorage.removeItem(AUTH_STORAGE_KEY);
    localStorage.removeItem('dg67_auth_session');
    localStorage.removeItem('dg67_auth_token');
  } catch (e) {
    console.warn('Error clearing storage:', e);
  }

  // 2. Notificar al backend el cierre de sesión formal
  try {
    fetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
  } catch (e) { }

  // 3. Resetear estados de memoria de la sesión
  appInitialized = false;
  state.currentUser = null;
  state.activeTab = 'tab-dashboard';
  state.products = [];
  state.dashboard = null;
  inactividadModalAbierto = false;
  if (inactividadIntervalId) {
    clearInterval(inactividadIntervalId);
    inactividadIntervalId = null;
  }

  // 4. Limpiar inputs del formulario de acceso para evitar autofill residual
  const userEl = document.getElementById('login-username');
  const pwdEl = document.getElementById('login-password');
  if (userEl) userEl.value = '';
  if (pwdEl) pwdEl.value = '';

  // 5. Cerrar de forma forzada todos los modales, banners y paneles laterales
  document.querySelectorAll('.modal-overlay').forEach(m => {
    m.style.display = 'none';
  });
  const drawer = document.getElementById('pzero-drawer');
  const drawerBackdrop = document.getElementById('pzero-drawer-backdrop');
  if (drawer) drawer.classList.remove('open');
  if (drawerBackdrop) drawerBackdrop.classList.remove('active');

  // 6. Presentar pantalla de login
  showLogin();

  // 7. Alerta visual de confirmación de salida segura
  const alertEl = document.getElementById('login-error-alert');
  const alertText = document.getElementById('login-error-text');
  if (alertEl && alertText) {
    alertEl.style.display = 'flex';
    alertEl.style.background = '#eff6ff';
    alertEl.style.border = '1px solid #93c5fd';
    alertEl.style.color = '#1e40af';
    alertText.textContent = '🔒 Sesión finalizada correctamente por seguridad. Ingrese sus credenciales para acceder.';
  }

  showToast('🔒 Sesión cerrada con éxito', 'info');
}

function togglePasswordVisibility() {
  const pwdInput = document.getElementById('login-password');
  const eyeShow = document.getElementById('eye-icon-show');
  const eyeHide = document.getElementById('eye-icon-hide');
  if (!pwdInput) return;

  if (pwdInput.type === 'password') {
    pwdInput.type = 'text';
    if (eyeShow) eyeShow.style.display = 'none';
    if (eyeHide) eyeHide.style.display = 'inline';
  } else {
    pwdInput.type = 'password';
    if (eyeShow) eyeShow.style.display = 'inline';
    if (eyeHide) eyeHide.style.display = 'none';
  }
}

function fillQuickLogin(user) {
  const userEl = document.getElementById('login-username');
  const pwdEl = document.getElementById('login-password');
  const alertEl = document.getElementById('login-error-alert');
  if (userEl) userEl.value = user;
  if (pwdEl) {
    pwdEl.value = '';
    pwdEl.focus();
  }
  if (alertEl) alertEl.style.display = 'none';
}

let appInitialized = false;
async function initApp() {
  if (appInitialized) return;
  appInitialized = true;
  setupNavigation();
  setupEventListeners();

  // Fechas en hora local de Venezuela (UTC-4)
  const today = getHoyLocalISO();
  ['ent-fecha', 'ent-fecha-factura', 'sal-fecha', 'ent-fecha-tasa', 'sal-fecha-tasa'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = today;
  });

  // Responsable inicial con el usuario autenticado
  const respUsuario = state.currentUser?.usuario || 'TIENDA_DG67';
  const entUsu = document.getElementById('ent-usuario');
  const salUsu = document.getElementById('sal-usuario');
  if (entUsu) entUsu.value = respUsuario;
  if (salUsu) salUsu.value = respUsuario;

  // Predefinir modo de carga en Bolívares con referencia en Dólares por normativa
  if (document.getElementById('ent-modo-moneda')) document.getElementById('ent-modo-moneda').value = 'BS';
  if (document.getElementById('sal-modo-moneda')) document.getElementById('sal-modo-moneda').value = 'BS';

  // Carga inicial modular (evita cargar módulos fiscales en roles TOMA_FISICA / OPERADOR)
  const isTomaFisicaRole = (getRolUsuarioActual() === 'TOMA_FISICA');
  const isOperadorRole = isOperadorTiendaRol();
  const initialLoads = [
    checkHealth(),
    loadTasasBcvPeriodo(),
    loadCatalogs()
  ];
  if (!isTomaFisicaRole && !isOperadorRole) {
    initialLoads.push(loadDeclaracionesCache());
  }
  if (!isTomaFisicaRole) {
    initialLoads.push(loadProducts(), loadDashboard());
  }
  await Promise.all(initialLoads);

  // Enrutamiento determinista por Rol (soporta hash de navegación inicial en refresco)
  const hashTab = (window.location.hash || '').replace(/^#/, '');
  if (isTomaFisicaRole) {
    switchTab('tab-punto-cero', { replaceHistory: true });
  } else {
    const targetInitialTab = (hashTab && document.getElementById(hashTab)?.classList.contains('tab-pane')) ? hashTab : 'tab-dashboard';
    switchTab(targetInitialTab, { replaceHistory: true });
    if (!isOperadorRole) {
      verificarAperturaModalTasaBcvDia();
    }
  }

  // Inicializar filas limpias en Entradas y Salidas
  const tbEnt = document.getElementById('tbody-items-entrada');
  const tbSal = document.getElementById('tbody-items-salida');
  if (tbEnt) tbEnt.innerHTML = '';
  if (tbSal) tbSal.innerHTML = '';
  addEntryRow();
  addExitRow();
}

async function loadDeclaracionesCache() {
  try {
    const res = await fetch('/api/fiscal/declaraciones-iva');
    const data = await res.json();
    if (Array.isArray(data)) {
      cacheDeclaracionesIva = data;
    }
  } catch (e) {
    console.warn('Error cargando cache de declaraciones:', e);
  }
}

async function loadTasasBcvPeriodo() {
  try {
    const res = await fetch('/api/tasas-bcv');
    const data = await res.json();
    if (Array.isArray(data.tasas)) {
      state.tasasBcv = data.tasas;
    }
    if (data.metodo_valoracion_kardex) {
      state.metodoValoracionKardex = data.metodo_valoracion_kardex;
      const salMet = document.getElementById('sal-metodo-val');
      const karMet = document.getElementById('kardex-metodo-select');
      const tabMet = document.getElementById('cfg-metodo-kardex-tab');
      if (salMet) salMet.value = data.metodo_valoracion_kardex;
      if (karMet) karMet.value = data.metodo_valoracion_kardex;
      if (tabMet) tabMet.value = data.metodo_valoracion_kardex;
    }

    // Actualizar Widget Ejecutivo del Dashboard y formularios con la tasa activa
    const tasaActiva = data.tasa_activa || (state.tasasBcv && state.tasasBcv[state.tasasBcv.length - 1]);
    if (tasaActiva && Number(tasaActiva.tasa_bcv) > 0) {
      state.tasaActiva = tasaActiva;
      const rateNum = Number(tasaActiva.tasa_bcv || 0);

      try {
        localStorage.setItem('dg67_tasa_bcv_activa', JSON.stringify({
          tasa_bcv: rateNum,
          fecha: tasaActiva.fecha || getHoyLocalISO(),
          timestamp: Date.now()
        }));
      } catch (e) {}

      const displayRate = document.getElementById('dashboard-tasa-bcv-display');
      const displayFecha = document.getElementById('dashboard-tasa-bcv-fecha');
      const inputRate = document.getElementById('daily-bcv-input');
      const inputFecha = document.getElementById('daily-bcv-fecha-input');

      if (displayRate) displayRate.textContent = `Bs. ${rateNum.toFixed(4)}`;
      if (displayFecha) displayFecha.textContent = `Vigencia Oficial: ${tasaActiva.fecha || tasaActiva.fecha_cierre || 'Al día'}`;
      if (inputRate) inputRate.value = rateNum.toFixed(4);
      if (inputFecha) inputFecha.value = tasaActiva.fecha || tasaActiva.fecha_cierre || getHoyLocalISO();

      // Sincronizar modal flotante de Tasa BCV del día
      const popupTasaInput = document.getElementById('popup-tasa-valor');
      if (popupTasaInput) {
        popupTasaInput.value = rateNum.toFixed(4);
        if (typeof actualizarPreviewTasaModal === 'function') {
          actualizarPreviewTasaModal(rateNum);
        }
      }

      // Asignar tasa BCV por defecto en Entrada (Factura) y Salida (Venta)
      const entTasa = document.getElementById('ent-tasa');
      const salTasa = document.getElementById('sal-tasa');
      if (entTasa && !entTasa.value) entTasa.value = rateNum.toFixed(4);
      if (salTasa && !salTasa.value) salTasa.value = rateNum.toFixed(4);
      calculateEntryTotals();
      calculateExitTotals();
    }

    if (Array.isArray(data.historico_hoy) && typeof renderHistoricoTasasModal === 'function') {
      renderHistoricoTasasModal(data.historico_hoy);
    }
  } catch (err) {
    console.error('Error cargando tasas BCV:', err);
  }
}

async function safeParseJson(res) {
  const raw = await res.text();
  if (!raw || !raw.trim()) {
    return { error: `El servidor devolvió una respuesta vacía (HTTP ${res.status}). Recarga con Ctrl+Shift+R e intenta nuevamente.` };
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    return { error: `Respuesta inesperada del servidor (HTTP ${res.status}). Verifica tu conexión o recarga con Ctrl+Shift+R.` };
  }
}

function getTasaBcvPorFechaOPeriodo(fechaOPeriodo) {
  const per = String(fechaOPeriodo || '').slice(0, 7);
  const found = (state.tasasBcv || []).find(t => t.periodo === per);
  if (found) return Number(found.tasa_bcv);
  if (state.tasaActiva && Number(state.tasaActiva.tasa_bcv) > 0) {
    return Number(state.tasaActiva.tasa_bcv);
  }
  if (state.tasasBcv && state.tasasBcv.length > 0) {
    return Number(state.tasasBcv[state.tasasBcv.length - 1].tasa_bcv);
  }
  return 889.58;
}

function onCambioFechaFacturaEntrada() {
  const fFacturaEl = document.getElementById('ent-fecha-factura');
  const fTasaEl = document.getElementById('ent-fecha-tasa');
  const tasaEl = document.getElementById('ent-tasa');
  if (!fFacturaEl) return;
  const valFecha = fFacturaEl.value;
  if (fTasaEl) fTasaEl.value = valFecha;
  if (tasaEl && valFecha) {
    tasaEl.value = getTasaBcvPorFechaOPeriodo(valFecha).toFixed(4);
  }
  calculateEntryTotals();
}

function onCambioFechaAlmacenEntrada() {
  calculateEntryTotals();
}

function onCambioFechaMovimiento(prefijo) {
  const fechaEl = document.getElementById(`${prefijo}-fecha`);
  const tasaEl = document.getElementById(`${prefijo}-tasa`);
  const fechaTasaEl = document.getElementById(`${prefijo}-fecha-tasa`);
  if (!fechaEl) return;
  const valFecha = fechaEl.value;
  if (fechaTasaEl) fechaTasaEl.value = valFecha;
  if (tasaEl && valFecha) {
    tasaEl.value = getTasaBcvPorFechaOPeriodo(valFecha).toFixed(4);
  }
  if (prefijo === 'ent') calculateEntryTotals();
  else calculateExitTotals();
}

// 1. Navigation & Tabs
let navListenersBound = false;
function setupNavigation() {
  if (navListenersBound) return;
  navListenersBound = true;
  const tabs = document.querySelectorAll('.nav-tab');
  tabs.forEach(tab => {
    tab.addEventListener('click', () => {
      const targetId = tab.dataset.tab;
      switchTab(targetId);
    });
  });

  // Mobile sidebar toggle & backdrop
  const toggleBtn = document.getElementById('btn-toggle-sidebar');
  const sidebar = document.getElementById('app-sidebar');
  const backdrop = document.getElementById('sidebar-backdrop');

  if (toggleBtn && sidebar && backdrop) {
    toggleBtn.addEventListener('click', () => {
      const isOpen = sidebar.classList.toggle('sidebar-open');
      backdrop.classList.toggle('active', isOpen);
    });

    backdrop.addEventListener('click', () => {
      sidebar.classList.remove('sidebar-open');
      backdrop.classList.remove('active');
    });

    const closeBtn = document.getElementById('btn-close-sidebar');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        sidebar.classList.remove('sidebar-open');
        backdrop.classList.remove('active');
      });
    }

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1150) {
        sidebar.classList.remove('sidebar-open');
        backdrop.classList.remove('active');
      }
    });
  }

  window.addEventListener('popstate', (e) => {
    if (!state.currentUser) return;
    const hashTab = (window.location.hash || '').replace(/^#/, '');
    const targetTab = e.state?.tabId || (hashTab && document.getElementById(hashTab)?.classList.contains('tab-pane') ? hashTab : 'tab-dashboard');
    switchTab(targetTab, { skipHistory: true });
  });
}

function switchTab(tabId, opts = {}) {
  const rolAct = String(state.currentUser?.rol || '').toUpperCase();
  if (rolAct === 'TOMA_FISICA' && tabId !== 'tab-punto-cero') {
    showToast('Acceso restringido exclusivamente a Toma Física.', 'warning');
    tabId = 'tab-punto-cero';
  }
  const tabsOp = new Set(['tab-dashboard', 'tab-inventario', 'tab-entrada', 'tab-salida', 'tab-kardex', 'tab-punto-cero']);
  if ((rolAct === 'OPERADOR' || rolAct === 'VENDEDOR') && !tabsOp.has(tabId)) {
    showToast('Este módulo fiscal está reservado para Administración / Contabilidad.', 'warning');
    tabId = 'tab-dashboard';
  }

  state.activeTab = tabId;

  if (!opts.skipHistory && window.history?.pushState) {
    try {
      const nextHash = `#${tabId}`;
      if (opts.replaceHistory) {
        window.history.replaceState({ tabId }, '', nextHash);
      } else if (window.location.hash !== nextHash) {
        window.history.pushState({ tabId }, '', nextHash);
      }
    } catch (e) {}
  }

  // Close mobile sidebar and backdrop if open
  document.getElementById('app-sidebar')?.classList.remove('sidebar-open');
  document.getElementById('sidebar-backdrop')?.classList.remove('active');

  // Update buttons
  document.querySelectorAll('.nav-tab').forEach(b => {
    b.classList.toggle('active', b.dataset.tab === tabId);
  });

  // Update panes
  document.querySelectorAll('.tab-pane').forEach(p => {
    p.classList.toggle('active', p.id === tabId);
  });

  // Reset scroll across browsers on view switch
  window.scrollTo({ top: 0, behavior: 'auto' });
  const mainWrapperEl = document.querySelector('.main-content');
  if (mainWrapperEl) mainWrapperEl.scrollTop = 0;

  // Update dynamic topbar breadcrumb title
  const tabTitles = {
    'tab-dashboard': 'Panel Ejecutivo de Inventario',
    'tab-inventario': 'Gestión de Inventario',
    'tab-entrada': 'Entradas de Mercancía',
    'tab-salida': 'Salidas de Mercancía',
    'tab-kardex': 'Kardex de Artículos',
    'tab-libro-compras': 'Libro de Compras',
    'tab-libro-ventas': 'Libro de Ventas',
    'tab-declaraciones': 'Declaración de IVA (Forma 30)',
    'tab-retenciones-islr': 'Comprobantes de Retención ISLR',
    'tab-proveedores': 'Gestión de Proveedores',
    'tab-fiscal': 'Conciliación Fiscal',
    'tab-punto-cero': 'Toma Física y Ajuste de Inventario',
    'tab-mensual': 'Cierres Mensuales de Inventario',
    'tab-movimientos': 'Auditoría de Movimientos',
    'tab-configuracion': 'Configuración del Sistema'
  };
  const topbarTitleEl = document.getElementById('topbar-section-title');
  if (topbarTitleEl && tabTitles[tabId]) {
    topbarTitleEl.textContent = tabTitles[tabId];
  }

  // Lazy refresh based on tab
  if (tabId === 'tab-dashboard') loadDashboard();
  if (tabId === 'tab-inventario') loadProducts();
  if (tabId === 'tab-entrada') {
    if (!state.catalogProducts || state.catalogProducts.length === 0) {
      ensureCatalogProducts().then(() => {
        if (document.querySelectorAll('#tbody-items-entrada tr').length === 0) addEntryRow();
      });
    } else if (document.querySelectorAll('#tbody-items-entrada tr').length === 0) {
      addEntryRow();
    }
    cargarBorradoresMovimiento('ENTRADA_COMPRA').then(() => cargarPanelCruceEntradas());
  }
  if (tabId === 'tab-salida') {
    if (!state.catalogProducts || state.catalogProducts.length === 0) {
      ensureCatalogProducts().then(() => {
        if (document.querySelectorAll('#tbody-items-salida tr').length === 0) addExitRow();
      });
    } else if (document.querySelectorAll('#tbody-items-salida tr').length === 0) {
      addExitRow();
    }
    cargarBorradoresMovimiento('SALIDA_VENTA').then(() => cargarPanelCruceSalidas());
  }
  if (tabId === 'tab-mensual') loadMonthlyReport();
  if (tabId === 'tab-movimientos') loadMovements();
  if (tabId === 'tab-fiscal') loadFiscalReconciliation();
  if (tabId === 'tab-libro-compras') loadLibroCompras();
  if (tabId === 'tab-libro-ventas') loadLibroVentas();
  if (tabId === 'tab-declaraciones') loadDeclaracionDetalle();
  if (tabId === 'tab-retenciones-islr') loadModuloRetencionesISLR();
  if (tabId === 'tab-proveedores') loadProveedoresDirectorio();
  if (tabId === 'tab-punto-cero') {
    cargarAuditoriaEnVivo();
    if (typeof cargarEstatusTomaFisica === 'function') cargarEstatusTomaFisica('2026-10');
    if (typeof actualizarBannerActaActiva === 'function') actualizarBannerActaActiva();

    const canEdit = puedeEditarTomaFisica();
    const canManageActa = puedeGestionarActaFormalTomaFisica();
    const bannerConsulta = document.getElementById('pzero-banner-modo-consulta');
    const bannerAuditor = document.getElementById('pzero-banner-auditor-rol');
    if (bannerConsulta) bannerConsulta.style.display = canEdit ? 'none' : 'flex';
    if (bannerAuditor) bannerAuditor.style.display = canEdit ? 'flex' : 'none';

    const btnApertura = document.getElementById('btn-abrir-apertura-acta');
    const btnRapida = document.getElementById('btn-modo-rapido-auditoria') || document.getElementById('btn-modo-auditoria-rapida');
    const btnVerActaCard = document.getElementById('btn-generar-acta-oficial');
    const btnCerrar = document.getElementById('btn-cerrar-toma-fisica');
    const btnReabrir = document.getElementById('btn-reabrir-toma-fisica');
    const btnConfigActa = document.getElementById('btn-configurar-acta-banner');
    const btnVerActaBanner = document.getElementById('btn-ver-acta-banner');
    const btnConcluirConteo = document.getElementById('btn-concluir-conteo-auditor');
    const btnCrearTop = document.getElementById('btn-crear-repuesto-top');

    if (btnApertura) btnApertura.style.display = canManageActa ? 'flex' : 'none';
    if (btnRapida) btnRapida.style.display = (canEdit && state.tomaFisicaEstatus !== 'CERRADA') ? 'flex' : 'none';
    if (btnVerActaCard) btnVerActaCard.style.display = canManageActa ? 'flex' : 'none';
    if (btnCerrar) btnCerrar.style.display = (canManageActa && state.tomaFisicaEstatus !== 'CERRADA') ? 'flex' : 'none';
    if (btnReabrir) btnReabrir.style.display = (canManageActa && state.tomaFisicaEstatus === 'CERRADA') ? 'flex' : 'none';
    if (btnConfigActa) btnConfigActa.style.display = canManageActa ? 'inline-block' : 'none';
    if (btnVerActaBanner) btnVerActaBanner.style.display = canManageActa ? 'inline-block' : 'none';
    if (btnConcluirConteo) btnConcluirConteo.style.display = (canManageActa && state.tomaFisicaEstatus !== 'CERRADA') ? 'inline-block' : 'none';
    if (btnCrearTop) btnCrearTop.style.display = (canEdit && state.tomaFisicaEstatus !== 'CERRADA') ? 'flex' : 'none';
  }
  if (tabId === 'tab-configuracion') loadConfiguracionTab();
}

// Cliente HTTP Resiliente con Reintentos Automáticos (Protección contra microcortes y switches de Cloudflare)
async function fetchConReintento(url, options = {}, maxReintentos = 3, esperaMs = 700) {
  let ultimoError = null;
  for (let intento = 1; intento <= maxReintentos; intento++) {
    try {
      const res = await fetch(url, options);
      if ([502, 503, 520, 524].includes(res.status) && intento < maxReintentos) {
        await new Promise(r => setTimeout(r, esperaMs * intento));
        continue;
      }
      // Blindar res.json() para evitar "Unexpected end of JSON input" ante cortes de red o respuestas vacías
      const origJson = res.json.bind(res);
      res.json = async () => {
        try {
          return await safeParseJson(res);
        } catch (e) {
          return await origJson();
        }
      };
      return res;
    } catch (err) {
      ultimoError = err;
      if (intento < maxReintentos) {
        await new Promise(r => setTimeout(r, esperaMs * intento));
      }
    }
  }
  const msg = (ultimoError && (ultimoError.message === 'Failed to fetch' || ultimoError.name === 'TypeError'))
    ? 'Problema temporal de conexión o micro-corte de red. Por favor verifica tu señal y pulsa nuevamente.'
    : (ultimoError?.message || 'Error de conexión con el servidor');
  throw new Error(msg);
}

// 2. Health & Cloud Status
async function checkHealth() {
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    const badge = document.getElementById('cloud-badge');
    if (data.status === 'online') {
      badge.innerHTML = `<span class="status-pulse"></span> Sistema En Línea`;
    }
  } catch (err) {
    const badge = document.getElementById('cloud-badge');
    badge.innerHTML = `<span style="color: #fb7185;">● Sin Conexión</span>`;
  }
}

// 3. Catalogs (Suppliers, Categories, Warehouses)
async function loadCatalogs() {
  try {
    const [provRes, catRes, almRes] = await Promise.all([
      fetch('/api/proveedores'),
      fetch('/api/categorias'),
      fetch('/api/almacenes')
    ]);

    state.suppliers = await provRes.json();
    state.categories = await catRes.json();
    state.warehouses = await almRes.json();

    // Populate Supplier Dropdown
    const entProv = document.getElementById('ent-proveedor');
    if (entProv) {
      entProv.innerHTML = '<option value="">Seleccione Proveedor...</option>';
      state.suppliers.forEach(p => {
        entProv.innerHTML += `<option value="${p.id}">${p.razon_social} (${p.rif})</option>`;
      });
    }

    // Populate Category Filter
    const filterCat = document.getElementById('inv-filter-cat');
    if (filterCat) {
      filterCat.innerHTML = '<option value="TODAS">Todas las Categorías</option>';
      state.categories.forEach(c => {
        filterCat.innerHTML += `<option value="${c.nombre}">${c.nombre}</option>`;
      });
    }

    // Populate Warehouse Filter
    const filterAlm = document.getElementById('inv-filter-alm');
    if (filterAlm) {
      filterAlm.innerHTML = '<option value="TODOS">Todos los Almacenes</option>';
      state.warehouses.forEach(a => {
        filterAlm.innerHTML += `<option value="${a.nombre}">${a.nombre}</option>`;
      });
    }
  } catch (err) {
    console.error('Error loading catalogs:', err);
  }
}

function filtrarStockAlerta() {
  const sel = document.getElementById('inv-filter-estado');
  if (sel) sel.value = 'SOLICITAR MATERIAL';
  switchTab('tab-inventario');
}

function renderDashboardMonthly(data) {
  const tbody = document.getElementById('tbody-dashboard-monthly');
  if (!tbody) return;

  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const meses = data.flujoMensual || [];
  if (meses.length === 0) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding: 18px; color: #64748b;">No hay movimientos registrados.</td></tr>`;
    return;
  }

  tbody.innerHTML = meses.map(m => {
    const comprasBs = Number(m.compras_bs || 0);
    const comprasUsd = Number(m.compras_usd || 0);
    const ventasBs = Number(m.ventas_bs || 0);
    const ventasUsd = Number(m.ventas_usd || 0);
    const undsComp = Number(m.unidades_compradas || 0);
    const undsVent = Number(m.unidades_vendidas || 0);
    const cantFacs = Number(m.cant_compras || 0);
    const labelMes = getEtiquetaMesCierreDinamica(m.periodo);

    let subCompText = '';
    if (undsComp > 0) {
      subCompText = `$${fmtUsd(comprasUsd)} USD • ${undsComp.toLocaleString()} unds`;
    } else if (comprasBs > 0) {
      subCompText = `$${fmtUsd(comprasUsd)} USD • ${cantFacs} facturas`;
    } else {
      subCompText = `$0.00 USD • 0 unds`;
    }

    // Indicador visual de estado operativo amigable y positivo
    let badgeHtml = '';
    if (ventasBs > 0 && comprasBs > 0) {
      badgeHtml = `<span style="background: #ecfdf5; color: #059669; font-size: 0.73rem; font-weight: 700; padding: 4px 10px; border-radius: 12px; border: 1px solid #a7f3d0; display: inline-flex; align-items: center; gap: 4px;">🟢 Venta y Reposición</span>`;
    } else if (ventasBs > 0) {
      badgeHtml = `<span style="background: #f0fdf4; color: #15803d; font-size: 0.73rem; font-weight: 700; padding: 4px 10px; border-radius: 12px; border: 1px solid #bbf7d0; display: inline-flex; align-items: center; gap: 4px;">🏷️ Ventas Activas</span>`;
    } else if (comprasBs > 0) {
      badgeHtml = `<span style="background: #eff6ff; color: #1d4ed8; font-size: 0.73rem; font-weight: 700; padding: 4px 10px; border-radius: 12px; border: 1px solid #bfdbfe; display: inline-flex; align-items: center; gap: 4px;">🛒 Entrada Mercancía</span>`;
    } else {
      badgeHtml = `<span style="background: #f8fafc; color: #94a3b8; font-size: 0.73rem; font-weight: 600; padding: 4px 10px; border-radius: 12px; border: 1px solid #e2e8f0;">Sin Movimientos</span>`;
    }

    return `
      <tr>
        <td style="padding: 10px 14px;">
          <div class="font-bold" style="color: #0f172a; font-size: 0.86rem;">${labelMes}</div>
          <div style="font-size: 0.70rem; color: #64748b;">Período ${m.periodo}</div>
        </td>
        <td class="text-right font-mono font-bold" style="padding: 10px 14px; color: #0f172a; font-size: 0.82rem;">
          Bs. ${Number(m.tasa_bcv || 0).toFixed(2)}
        </td>
        <td class="text-right font-mono" style="padding: 10px 14px;">
          <div class="font-bold" style="color: #0f172a; font-size: 0.86rem;">Bs. ${fmtBs(comprasBs)}</div>
          <div style="font-size: 0.70rem; color: #64748b; font-family: var(--font-mono);">${subCompText}</div>
        </td>
        <td class="text-right font-mono" style="padding: 10px 14px;">
          <div class="font-bold" style="color: #0f172a; font-size: 0.86rem;">Bs. ${fmtBs(ventasBs)}</div>
          <div style="font-size: 0.70rem; color: #64748b; font-family: var(--font-mono);">$${fmtUsd(ventasUsd)} USD • ${undsVent.toLocaleString()} unds</div>
        </td>
        <td class="text-center" style="padding: 10px 14px;">
          ${badgeHtml}
        </td>
      </tr>
    `;
  }).join('');
}

function renderDashboardTopProducts(data) {
  const tbody = document.getElementById('tbody-top-vendidos');
  if (!tbody) return;

  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const prods = data.topProductosVendidos || [];
  if (prods.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 16px;">No hay datos de ventas registradas.</td></tr>`;
    return;
  }

  tbody.innerHTML = prods.map((p, idx) => {
    const rankClass = idx === 0 ? 'rank-1' : (idx === 1 ? 'rank-2' : (idx === 2 ? 'rank-3' : 'rank-default'));
    const stockColor = p.stock_actual > 0 ? '#059669' : '#dc2626';

    return `
      <tr>
        <td class="text-center" style="padding: 8px 6px;">
          <span class="rank-badge ${rankClass}">${idx + 1}</span>
        </td>
        <td style="padding: 8px 10px;">
          <div class="font-bold" style="color: #0B2447; font-size: 0.84rem; white-space: nowrap;">${p.codigo}</div>
          <div class="top-prod-desc" style="font-size: 0.72rem; color: #475569; max-width: 260px; line-height: 1.25;" title="${p.descripcion}">${p.descripcion}</div>
        </td>
        <td class="text-right font-mono font-bold" style="padding: 8px 10px; color: #059669; white-space: nowrap;">
          ${p.unidades_vendidas} und
        </td>
        <td class="text-right font-mono" style="padding: 8px 10px; white-space: nowrap;">
          <div class="font-bold" style="color: #0B2447; font-size: 0.82rem; white-space: nowrap;">Bs. ${fmtBs(p.total_ventas_bs)}</div>
          <div style="font-size: 0.7rem; color: #166534; font-family: monospace; white-space: nowrap;">$${fmtUsd(p.total_ventas_usd)} USD</div>
        </td>
        <td class="text-right font-mono font-bold" style="padding: 8px 10px; color: ${stockColor}; white-space: nowrap;">
          ${p.stock_actual}
        </td>
        <td class="text-center" style="padding: 8px 6px;">
          <button class="btn btn-sm btn-secondary" onclick="viewKardex('${p.codigo}')" style="padding: 2px 7px; font-size: 10px;" title="Ver Kardex">
            🔍
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

// 4. Dashboard KPIs & Distribution
async function loadDashboard() {
  try {
    const res = await fetch('/api/dashboard');
    const data = await res.json();
    state.dashboard = data;

    const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    // 5 KPI Cards
    const valUsdDash = Number(data.valorTotalUsd || 0);
    const valBsDash = Number(data.valorTotalBs || 0);
    const tasaAct = Number(data.tasaBcvActiva || 889.26);

    const elValBs = document.getElementById('kpi-dash-valor-bs');
    const elValUsd = document.getElementById('kpi-dash-valor-usd');
    if (elValBs) elValBs.textContent = `Bs. ${fmtBs(valBsDash)}`;
    if (elValUsd) elValUsd.textContent = `$${fmtUsd(valUsdDash)} USD • Tasa BCV: Bs. ${tasaAct.toFixed(2)}`;

    const elStock = document.getElementById('kpi-dash-stock-unidades');
    const elCatSub = document.getElementById('kpi-dash-cat-count');
    if (elStock) elStock.textContent = `${Math.round(data.stockTotalUnidades).toLocaleString()} und`;
    if (elCatSub) elCatSub.textContent = `${data.totalProductos} repuestos en catálogo`;

    const elRot = document.getElementById('kpi-dash-rotacion');
    const elDiasCob = document.getElementById('kpi-dash-dias-cobertura');
    if (elRot) elRot.textContent = `${data.rotacionInventario}x anual`;
    if (elDiasCob) elDiasCob.textContent = `Cobertura media: ${data.diasInventario} días de stock`;

    const elDisp = document.getElementById('kpi-dash-disponibilidad');
    const elOptSub = document.getElementById('kpi-dash-stock-optimo');
    if (elDisp) elDisp.textContent = `${data.nivelServicio}%`;
    if (elOptSub) elOptSub.textContent = `${data.stockOptimo} productos con stock óptimo`;

    const elAlertas = document.getElementById('kpi-dash-alertas');
    const elAlertDet = document.getElementById('kpi-dash-alertas-detalle');
    if (elAlertas) elAlertas.textContent = `${data.productosEnAlerta} alertas`;
    if (elAlertDet) elAlertDet.textContent = `${data.productosAgotados} agotados (${data.productosEnAlerta - data.productosAgotados} bajo mín.)`;

    // Resumen Anual Compras vs Ventas y Promedio Mensual
    const tot = data.totalesAnio || {};
    const elTotCompM = document.getElementById('dash-tot-compras-monto');
    const elTotCompU = document.getElementById('dash-tot-compras-und');
    if (elTotCompM) elTotCompM.textContent = `Bs. ${fmtBs(tot.totComprasBs)}`;
    if (elTotCompU) elTotCompU.textContent = `Ref: $${fmtUsd(tot.totComprasUsd)} USD • ${(tot.totUnidadesCompradas || 0).toLocaleString()} piezas ingresadas`;

    const elTotVentM = document.getElementById('dash-tot-ventas-monto');
    const elTotVentU = document.getElementById('dash-tot-ventas-und');
    if (elTotVentM) elTotVentM.textContent = `Bs. ${fmtBs(tot.totVentasBs)}`;
    if (elTotVentU) elTotVentU.textContent = `Ref: $${fmtUsd(tot.totVentasUsd)} USD • ${(tot.totUnidadesVendidas || 0).toLocaleString()} piezas despachadas`;

    // Promedio Mensual de Ventas (fórmula simple e intuitiva de tienda)
    const mesesConVentas = (data.flujoMensual || []).filter(m => Number(m.ventas_bs || 0) > 0);
    const cantMeses = mesesConVentas.length > 0 ? mesesConVentas.length : 1;
    const promVentasBs = Number(tot.totVentasBs || 0) / cantMeses;
    const promVentasUsd = Number(tot.totVentasUsd || 0) / cantMeses;

    const elTotPromM = document.getElementById('dash-tot-prom-ventas-monto');
    const elTotPromU = document.getElementById('dash-tot-prom-ventas-und');
    if (elTotPromM) elTotPromM.textContent = `Bs. ${fmtBs(promVentasBs)}`;
    if (elTotPromU) elTotPromU.textContent = `Ref: $${fmtUsd(promVentasUsd)} USD / mes (Base: ${cantMeses} meses)`;

    // Compatibilidad
    renderDashboardMonthly(data);
    renderDashboardTopProducts(data);

    // Render Category Distribution (Bs. + $ USD simultáneo)
    const categoryBars = document.getElementById('category-bars');
    if (categoryBars && data.topCategorias) {
      const maxUnidades = Math.max(...data.topCategorias.map(c => c.unidades_stock), 1);
      categoryBars.innerHTML = data.topCategorias.map(cat => {
        const pct = Math.round((cat.unidades_stock / maxUnidades) * 100);
        const valUsd = Number(cat.valor_usd || 0);
        const valBs = Number((valUsd * tasaAct).toFixed(2));
        return `
          <div class="category-item">
            <div class="category-label-flex">
              <span class="category-name">${cat.categoria} (${cat.productos_count} repuestos)</span>
              <span class="category-count font-mono">${cat.unidades_stock} und • Bs. ${fmtBs(valBs)} <span style="color:#64748b;">($${fmtUsd(valUsd)} USD)</span></span>
            </div>
            <div class="bar-bg">
              <div class="bar-fill" style="width: ${pct}%"></div>
            </div>
          </div>
        `;
      }).join('');
    }

    // Render Recent Movements
    const tbodyRecent = document.querySelector('#table-recent-movs tbody');
    if (tbodyRecent && data.recientes) {
      tbodyRecent.innerHTML = data.recientes.map(m => {
        const isEntrada = m.tipo === 'ENTRADA_COMPRA' || m.tipo === 'INVENTARIO_INICIAL';
        const typeBadge = isEntrada
          ? `<span class="badge-status badge-suficiente">📥 ${m.tipo === 'INVENTARIO_INICIAL' ? 'Inicial' : 'Compra'}</span>`
          : `<span class="badge-status badge-solicitar">📤 Venta</span>`;
        return `
          <tr>
            <td class="font-mono">${m.fecha}</td>
            <td>${typeBadge}</td>
            <td class="font-bold">${m.numero_documento}</td>
            <td>${m.proveedor_nombre}</td>
            <td class="font-mono font-bold">${m.total_unidades}</td>
          </tr>
        `;
      }).join('');
    }
  } catch (err) {
    console.error('Error loading dashboard:', err);
  }
}

// 5. Products & Inventory Table (Catálogo completo separado de vistas filtradas)
async function ensureCatalogProducts(forceRefresh = false) {
  if (!forceRefresh && Array.isArray(state.catalogProducts) && state.catalogProducts.length > 0) {
    return state.catalogProducts;
  }
  try {
    const res = await fetch('/api/productos');
    const data = await res.json();
    if (res.ok && Array.isArray(data)) {
      state.catalogProducts = data;
    }
  } catch (e) {
    console.warn('Error cargando catálogo completo:', e);
  }
  return state.catalogProducts || [];
}

async function editarProductoDesdeInventario(productoId) {
  if (!puedeEditarTomaFisica()) {
    showToast('No tiene permisos para editar artículos del catálogo.', 'warning');
    return;
  }
  switchTab('tab-punto-cero');
  if (!Array.isArray(pzeroProductos) || pzeroProductos.length === 0) {
    await cargarAuditoriaEnVivo();
  }
  setTimeout(() => {
    abrirDrawerAuditoriaPorId(Number(productoId));
  }, 150);
}
window.editarProductoDesdeInventario = editarProductoDesdeInventario;

async function loadProducts() {
  try {
    const q = document.getElementById('inv-search')?.value.trim() || '';
    const cat = document.getElementById('inv-filter-cat')?.value || 'TODAS';
    const alm = document.getElementById('inv-filter-alm')?.value || 'TODOS';
    const estado = document.getElementById('inv-filter-estado')?.value || 'TODOS';
    const fechaCorte = document.getElementById('inv-periodo-corte')?.value || '';
    const sinFiltros = !q && cat === 'TODAS' && alm === 'TODOS' && estado === 'TODOS' && !fechaCorte;

    const params = new URLSearchParams();
    if (q) params.append('q', q);
    if (cat !== 'TODAS') params.append('categoria', cat);
    if (alm !== 'TODOS') params.append('almacen', alm);
    if (estado !== 'TODOS') params.append('estado', estado);
    if (fechaCorte) params.append('fecha_corte', fechaCorte);

    // Update Export links to match active cutoff
    const exportExcelBtn = document.getElementById('btn-export-excel');
    const tabExportExcelBtn = document.getElementById('btn-tab-export-excel');
    const exportPdfBtn = document.getElementById('btn-export-pdf');
    const tabExportPdfBtn = document.getElementById('btn-tab-export-pdf');

    const periodoPdf = fechaCorte ? (fechaCorte === '2025-12-31' ? '2025-12' : fechaCorte.slice(0, 7)) : 'ANUAL_2026';
    const pdfUrl = `/reporte-seniat.html?periodo=${encodeURIComponent(periodoPdf)}`;

    if (exportExcelBtn) {
      exportExcelBtn.href = 'javascript:void(0)';
      exportExcelBtn.onclick = exportarInventarioExcel;
    }
    if (tabExportExcelBtn) {
      tabExportExcelBtn.href = 'javascript:void(0)';
      tabExportExcelBtn.onclick = exportarInventarioExcel;
    }
    if (exportPdfBtn) exportPdfBtn.href = pdfUrl;
    if (tabExportPdfBtn) tabExportPdfBtn.href = pdfUrl;

    const res = await fetch(`/api/productos?${params.toString()}`);
    const data = await res.json();
    if (!res.ok || !Array.isArray(data)) {
      throw new Error(data?.error || 'Error al obtener productos del servidor');
    }
    const products = data;
    state.products = products;
    if (sinFiltros) {
      state.catalogProducts = products;
    } else if (!state.catalogProducts || state.catalogProducts.length === 0) {
      ensureCatalogProducts();
    }

    // Update Counter & Title Badge
    const countBadge = document.getElementById('inv-count-badge');
    const bcvBadge = document.getElementById('inv-bcv-summary-badge');

    const tasaAplicada = Number(products[0]?.tasa_bcv_aplicada || (fechaCorte === '2025-12-31' ? 52.02 : 92.00));
    const fechaTasaAplicada = products[0]?.fecha_tasa_bcv || (fechaCorte || '31/10/2026');

    let sumValorUsd = 0;
    let sumValorBs = 0;
    products.forEach(p => {
      if (Number(p.stock_actual || 0) > 0) {
        const vUsd = Number(p.valor_total_usd || 0);
        const vBs = Number(p.valor_total_bs || (vUsd * tasaAplicada));
        sumValorUsd += vUsd;
        sumValorBs += vBs;
      }
    });

    const rateFormatted = tasaAplicada.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 });
    const valorBsFormatted = sumValorBs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const valorUsdFormatted = sumValorUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    if (countBadge) {
      if (fechaCorte === '2025-12-31') {
        countBadge.innerHTML = `🏁 Inventario Inicial (31/12/2025): <strong>${products.length} Productos</strong>`;
      } else if (fechaCorte) {
        countBadge.innerHTML = `📅 Inventario al Corte (${fechaCorte}): <strong>${products.length} Productos</strong>`;
      } else {
        countBadge.innerHTML = `📌 Catálogo al Día: <strong>${products.length} Productos</strong>`;
      }
    }

    // Actualizar elementos dedicados del Banner Ejecutivo Bimonetario
    const rateEl = document.getElementById('inv-bcv-rate-text');
    const dateEl = document.getElementById('inv-bcv-date-text');
    const totBsEl = document.getElementById('inv-bcv-total-bs');
    const totUsdEl = document.getElementById('inv-bcv-total-usd');

    if (rateEl) rateEl.innerHTML = `Bs. ${rateFormatted} <span class="inv-bcv-unit">/ USD</span>`;
    if (dateEl) dateEl.innerHTML = `Vigencia Oficial: <strong>${fechaTasaAplicada || 'Al día'}</strong>`;
    if (totBsEl) totBsEl.textContent = `Bs. ${valorBsFormatted}`;
    if (totUsdEl) totUsdEl.textContent = `$${valorUsdFormatted} USD`;

    if (bcvBadge) {
      bcvBadge.innerHTML = `💱 <strong>Tasa Oficial BCV: Bs. ${rateFormatted} por USD</strong> (${fechaTasaAplicada}) &nbsp;|&nbsp; Valor Total: <strong style="color:#059669;">Bs. ${valorBsFormatted}</strong> <span style="color:#0369a1;">($${valorUsdFormatted} USD)</span>`;
    }

    const tbody = document.getElementById('tbody-inventario');
    if (!tbody) return;

    if (products.length === 0) {
      tbody.innerHTML = `<tr><td colspan="11" class="text-center">No se encontraron productos coincidentes</td></tr>`;
      return;
    }

    const canEditCatalogo = puedeEditarTomaFisica() && state.tomaFisicaEstatus !== 'CERRADA';

    tbody.innerHTML = products.map(p => {
      const isLow = p.estado_stock === 'SOLICITAR MATERIAL';
      const statusBadge = isLow
        ? `<span class="badge-status badge-solicitar">⚠️ Solicitar</span>`
        : `<span class="badge-status badge-suficiente">✅ Suficiente</span>`;

      const stockColor = isLow ? 'color: #be123c; font-weight: 800;' : 'color: #0f172a; font-weight: 700;';
      const costoUsd = Number(p.costo_referencial_usd || 0);
      const valUsd = Number(p.valor_total_usd || 0);
      const tasaProd = Number(p.tasa_bcv_aplicada || tasaAplicada);
      const costoBs = Number(p.costo_unitario_bs !== undefined ? p.costo_unitario_bs : (costoUsd * tasaProd));
      const valBs = Number(p.valor_total_bs !== undefined ? p.valor_total_bs : (valUsd * tasaProd));

      return `
        <tr>
          <td><span class="badge-code">${escapeHtml(p.codigo)}</span></td>
          <td class="font-bold">${escapeHtml(p.descripcion)}</td>
          <td>${escapeHtml(p.unidad_medida)}</td>
          <td><span class="meta-tag">${escapeHtml(p.categoria)}</span></td>
          <td><span class="meta-tag">${escapeHtml(p.almacen)}</span></td>
          <td class="text-right font-mono">${p.stock_minimo}</td>
          <td class="text-right font-mono font-bold" style="${stockColor}">${p.stock_actual}</td>
          <td class="text-right font-mono" style="white-space:nowrap;">
            <div style="font-weight:700; color:#0f172a;">Bs. ${costoBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div class="sub-ref-usd" style="font-size:0.7rem; color:#0284c7;">$${costoUsd.toFixed(2)} USD</div>
          </td>
          <td class="text-right font-mono" style="white-space:nowrap;">
            <div style="font-weight:800; color:#059669;">Bs. ${valBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div class="sub-ref-usd" style="font-size:0.7rem; color:#64748b;">$${valUsd.toFixed(2)} USD</div>
          </td>
          <td class="text-center">${statusBadge}</td>
          <td class="text-center" style="white-space:nowrap;">
            <div style="display:inline-flex; gap:4px; align-items:center;">
              <button class="btn btn-sm btn-secondary" onclick="viewKardex('${escapeHtml(p.codigo)}')" title="Ver Historial Kardex">
                Kardex
              </button>
              ${canEditCatalogo ? `<button class="btn btn-sm btn-secondary" onclick="editarProductoDesdeInventario(${p.producto_id})" title="Editar datos, stock o precio en Toma Física" style="padding:4px 7px;">✏️</button>` : ''}
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading products:', err);
    const tbody = document.getElementById('tbody-inventario');
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="11" class="text-center" style="color: #dc2626; padding: 16px;">Error al cargar inventario: ${err.message}</td></tr>`;
    }
  }
}

async function exportarInventarioExcel(e) {
  if (e && e.preventDefault) e.preventDefault();
  showToast('Generando Inventario Valorizado en Excel (Art. 177 RISLR)...', 'info');

  const fechaCorte = document.getElementById('inv-periodo-corte')?.value || '';
  try {
    let url = `/api/productos`;
    if (fechaCorte) url += `?fecha_corte=${encodeURIComponent(fechaCorte)}`;
    const res = await fetch(url);
    const products = await res.json();
    if (!res.ok || !Array.isArray(products) || products.length === 0) {
      showToast('No se encontraron productos para exportar.', 'warning');
      return;
    }

    if (typeof XLSX === 'undefined') {
      descargarDesdeUrlDirecta(`/api/export/excel${fechaCorte ? `?fecha_corte=${encodeURIComponent(fechaCorte)}` : ''}`);
      return;
    }

    const fallbackTasa = Number(products[0]?.tasa_bcv_aplicada || state.tasaBcv || (typeof pzeroTasaBcv !== 'undefined' ? pzeroTasaBcv : 0) || 889.58);
    const rows = products.map(p => {
      const tasaActiva = Number(p.tasa_bcv_aplicada || fallbackTasa);
      const stock = Number(p.stock_actual || 0);
      const costoUsd = Number(p.costo_referencial_usd || 0);
      const costoBs = Number((costoUsd * tasaActiva).toFixed(2));
      const totalCostoBs = Number((stock * costoBs).toFixed(2));
      const totalCostoUsd = Number((stock * costoUsd).toFixed(2));
      const precioUsd = Number(p.precio_venta_usd || 0);
      const precioBs = Number((precioUsd * tasaActiva).toFixed(2));

      return {
        "CÓDIGO": p.codigo || '',
        "DESCRIPCIÓN": p.descripcion || '',
        "UND": p.unidad_medida || 'UND',
        "CATEGORÍA": p.categoria || 'GENERAL',
        "ALMACÉN": p.almacen || 'PRINCIPAL',
        "STOCK ACTUAL": stock,
        "COSTO UNIT S/IVA (BS)": costoBs,
        "COSTO UNIT REF ($ USD)": costoUsd,
        "TOTAL VALORIZADO (BS)": totalCostoBs,
        "TOTAL VALORIZADO ($ USD)": totalCostoUsd,
        "PRECIO VENTA S/IVA (BS)": precioBs,
        "PRECIO VENTA REF ($ USD)": precioUsd,
        "TASA BCV APLICADA": tasaActiva,
        "ESTATUS": stock <= 0 ? 'AGOTADO' : (stock <= Number(p.stock_minimo || 2) ? 'CRÍTICO' : 'DISPONIBLE')
      };
    });

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'INVENTARIO_DG67');
    const fileName = `INVENTARIO_DG67_${fechaCorte || 'AL_DIA'}.xlsx`;
    exportarWorkbookSeguro(wb, fileName);
    showToast(`✅ Inventario exportado exitosamente (${rows.length} repuestos).`, 'success');
  } catch (err) {
    console.error('Error exportando Inventario:', err);
    descargarDesdeUrlDirecta(`/api/export/excel${fechaCorte ? `?fecha_corte=${encodeURIComponent(fechaCorte)}` : ''}`);
  }
}

// =====================================================================
// BUSCADOR PREDICTIVO RÁPIDO DE CÓDIGOS / PRODUCTOS (ENTRADAS Y SALIDAS)
// =====================================================================
let activeProdSearch = null;
const borradoresCache = { ENTRADA_COMPRA: [], SALIDA_VENTA: [] };

function getCatalogoProductosRapido() {
  return (state.catalogProducts && state.catalogProducts.length > 0)
    ? state.catalogProducts
    : (state.products || []);
}

function initProdSearchGlobalListeners() {
  if (window.__prodSearchListenersAttached) return;
  window.__prodSearchListenersAttached = true;

  document.addEventListener('mousedown', (e) => {
    const portal = document.getElementById('prod-search-portal');
    if (!portal || portal.style.display === 'none') return;
    if (portal.contains(e.target)) return;
    if (activeProdSearch && activeProdSearch.inputEl && activeProdSearch.inputEl.contains(e.target)) return;
    cerrarPortalBusquedaProducto();
  });

  window.addEventListener('scroll', (e) => {
    const portal = document.getElementById('prod-search-portal');
    if (!portal || portal.style.display === 'none') return;
    if (e.target === portal || (e.target && portal.contains && portal.contains(e.target))) return;
    if (activeProdSearch && activeProdSearch.inputEl && document.body.contains(activeProdSearch.inputEl)) {
      posicionarPortalBusquedaProducto(activeProdSearch.inputEl);
    } else {
      cerrarPortalBusquedaProducto();
    }
  }, true);

  window.addEventListener('resize', () => {
    if (activeProdSearch && activeProdSearch.inputEl) {
      posicionarPortalBusquedaProducto(activeProdSearch.inputEl);
    }
  });
}

function filtrarCatalogoPorCodigoYNombre(queryRaw, tipo) {
  const catalogo = getCatalogoProductosRapido();
  const q = String(queryRaw || '').trim().toLowerCase();
  const isSalida = tipo === 'SALIDA';

  if (!q) {
    const ordered = catalogo.slice().sort((a, b) => {
      if (isSalida) {
        const aStock = Number(a.stock_actual || 0) > 0 ? 1 : 0;
        const bStock = Number(b.stock_actual || 0) > 0 ? 1 : 0;
        if (aStock !== bStock) return bStock - aStock;
      }
      return String(a.codigo || '').localeCompare(String(b.codigo || ''));
    });
    return ordered.slice(0, 30);
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = [];
  for (const p of catalogo) {
    const code = String(p.codigo || '').toLowerCase();
    const desc = String(p.descripcion || '').toLowerCase();
    const combined = `${code} ${desc}`;
    let score = 0;

    if (code === q) score = 100;
    else if (code.startsWith(q)) score = 85;
    else if (code.includes(q)) score = 65;
    else if (desc.startsWith(q)) score = 50;
    else if (desc.includes(q)) score = 40;
    else if (tokens.length > 1 && tokens.every(t => combined.includes(t))) score = 35;

    if (score > 0) {
      if (isSalida && Number(p.stock_actual || 0) > 0) score += 5;
      scored.push({ p, score });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.p.codigo || '').localeCompare(String(b.p.codigo || ''));
  });
  return scored.slice(0, 30).map(x => x.p);
}

function posicionarPortalBusquedaProducto(inputEl) {
  const portal = document.getElementById('prod-search-portal');
  if (!portal || !inputEl) return;
  const rect = inputEl.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) {
    cerrarPortalBusquedaProducto();
    return;
  }
  const vw = window.innerWidth || document.documentElement.clientWidth;
  const vh = window.innerHeight || document.documentElement.clientHeight;
  const desiredWidth = Math.min(Math.max(rect.width, 390), vw - 20);
  let left = rect.left;
  if (left + desiredWidth > vw - 10) {
    left = Math.max(10, vw - desiredWidth - 10);
  }

  portal.style.width = `${desiredWidth}px`;
  portal.style.left = `${left}px`;

  const spaceBelow = vh - rect.bottom - 12;
  const spaceAbove = rect.top - 12;
  if (spaceBelow >= 210 || spaceBelow >= spaceAbove) {
    portal.style.top = `${rect.bottom + 4}px`;
    portal.style.bottom = 'auto';
    portal.style.maxHeight = `${Math.max(160, Math.min(310, spaceBelow))}px`;
  } else {
    portal.style.top = 'auto';
    portal.style.bottom = `${vh - rect.top + 4}px`;
    portal.style.maxHeight = `${Math.max(160, Math.min(310, spaceAbove))}px`;
  }
}

function renderPortalBusquedaProducto() {
  const portal = document.getElementById('prod-search-portal');
  if (!portal || !activeProdSearch) return;

  const { rowId, tipo, items, activeIdx } = activeProdSearch;
  const isSalida = tipo === 'SALIDA';
  const tasa = parseFloat(document.getElementById(isSalida ? 'sal-tasa' : 'ent-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();
  const fmtBsL = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (!items || items.length === 0) {
    portal.innerHTML = `
      <div class="prod-search-empty">
        🔍 No se encontraron artículos con ese código o descripción.<br>
        <span style="font-size:0.72rem; color:#94a3b8;">Pruebe con menos caracteres o busque por parte del código.</span>
      </div>
    `;
    portal.style.display = 'block';
    return;
  }

  const headerHtml = `
    <div class="prod-search-dropdown-header">
      <span>${items.length} coincidencia(s) — Use ↑↓ y Enter</span>
      <span style="color:#0284c7;">Esc cerrar</span>
    </div>
  `;

  const listHtml = items.map((p, idx) => {
    const stock = Number(p.stock_actual || 0);
    const costoUsd = Number(p.costo_referencial_usd || 0);
    const precioUsd = Number(p.precio_venta_usd || (costoUsd > 0 ? costoUsd * 1.30 : 0));
    const refUsd = isSalida ? precioUsd : costoUsd;
    const refBs = refUsd * tasa;
    const refLabel = isSalida ? 'PVP Ref' : 'Costo Ref';
    const isActive = idx === activeIdx ? ' active' : '';
    return `
      <div class="prod-search-item${isActive}" data-idx="${idx}"
           onmousedown="event.preventDefault(); seleccionarProductoEnFila('${rowId}', '${tipo}', ${p.producto_id}, { focusQty: true })"
           onmouseenter="setActiveProdSearchIndex(${idx})">
        <div class="prod-search-item-top">
          <span class="psi-code">${escapeHtml(p.codigo || '')}</span>
          <span class="psi-desc" title="${escapeHtml(p.descripcion || '')}">${escapeHtml(p.descripcion || '')}</span>
        </div>
        <div class="prod-search-item-meta">
          <span class="psi-stock ${stock > 0 ? 'ok' : 'zero'}">${stock > 0 ? `Stock: ${stock} u.` : `Agotado (${stock})`}</span>
          <span class="psi-price">${refLabel}: Bs. ${fmtBsL(refBs)} ($${refUsd.toFixed(2)})</span>
        </div>
      </div>
    `;
  }).join('');

  portal.innerHTML = headerHtml + listHtml;
  portal.style.display = 'block';
  posicionarPortalBusquedaProducto(activeProdSearch.inputEl);
}

function setActiveProdSearchIndex(idx) {
  if (!activeProdSearch) return;
  activeProdSearch.activeIdx = idx;
  const portal = document.getElementById('prod-search-portal');
  if (!portal) return;
  portal.querySelectorAll('.prod-search-item').forEach((el, i) => {
    el.classList.toggle('active', i === idx);
  });
}

function cerrarPortalBusquedaProducto() {
  const portal = document.getElementById('prod-search-portal');
  if (portal) portal.style.display = 'none';
  activeProdSearch = null;
}

function abrirBuscadorProductoFila(inputEl) {
  initProdSearchGlobalListeners();
  if (!inputEl) return;
  const rowId = inputEl.dataset.rowId;
  const tipo = inputEl.dataset.tipo || 'ENTRADA';
  const tr = document.getElementById(rowId);
  const selEl = tr?.querySelector(tipo === 'SALIDA' ? '.sal-prod-select' : '.ent-prod-select');
  // Si ya hay producto seleccionado y el usuario apenas enfocó, mostrar query vacía o seleccionar texto
  const rawQuery = (selEl && selEl.value && inputEl.classList.contains('is-selected')) ? '' : inputEl.value;
  const items = filtrarCatalogoPorCodigoYNombre(rawQuery, tipo);
  activeProdSearch = { rowId, tipo, inputEl, items, activeIdx: 0 };
  renderPortalBusquedaProducto();
}

function onBuscadorProductoInput(inputEl) {
  initProdSearchGlobalListeners();
  if (!inputEl) return;
  const rowId = inputEl.dataset.rowId;
  const tipo = inputEl.dataset.tipo || 'ENTRADA';
  const tr = document.getElementById(rowId);
  const selEl = tr?.querySelector(tipo === 'SALIDA' ? '.sal-prod-select' : '.ent-prod-select');
  const clearBtn = tr?.querySelector('.prod-search-clear');

  // Al editar manualmente, limpiar selección previa hasta elegir del menú
  if (selEl && selEl.value) {
    selEl.innerHTML = '<option value="">Seleccione Producto...</option>';
    selEl.value = '';
    inputEl.classList.remove('is-selected');
    if (tipo === 'SALIDA') {
      const stockElem = tr?.querySelector('.sal-stock-disp');
      if (stockElem) stockElem.textContent = '--';
    }
  }
  if (clearBtn) clearBtn.style.display = inputEl.value.trim() ? 'flex' : 'none';

  const items = filtrarCatalogoPorCodigoYNombre(inputEl.value, tipo);
  activeProdSearch = { rowId, tipo, inputEl, items, activeIdx: 0 };
  renderPortalBusquedaProducto();
}

function onBuscadorProductoKeydown(event, inputEl) {
  if (!inputEl) return;
  const key = event.key;

  if (key === 'Escape') {
    cerrarPortalBusquedaProducto();
    return;
  }
  if (key === 'Tab') {
    cerrarPortalBusquedaProducto();
    return;
  }

  if (key === 'ArrowDown' || key === 'ArrowUp') {
    event.preventDefault();
    if (!activeProdSearch || activeProdSearch.inputEl !== inputEl) {
      abrirBuscadorProductoFila(inputEl);
      return;
    }
    const len = activeProdSearch.items.length;
    if (len === 0) return;
    if (key === 'ArrowDown') {
      activeProdSearch.activeIdx = (activeProdSearch.activeIdx + 1) % len;
    } else {
      activeProdSearch.activeIdx = (activeProdSearch.activeIdx - 1 + len) % len;
    }
    setActiveProdSearchIndex(activeProdSearch.activeIdx);
    const portal = document.getElementById('prod-search-portal');
    const actEl = portal?.querySelector('.prod-search-item.active');
    if (actEl) actEl.scrollIntoView({ block: 'nearest' });
    return;
  }

  if (key === 'Enter') {
    event.preventDefault();
    if (!activeProdSearch || activeProdSearch.inputEl !== inputEl) {
      abrirBuscadorProductoFila(inputEl);
    }
    if (activeProdSearch && activeProdSearch.items.length > 0) {
      const picked = activeProdSearch.items[activeProdSearch.activeIdx] || activeProdSearch.items[0];
      if (picked) {
        seleccionarProductoEnFila(activeProdSearch.rowId, activeProdSearch.tipo, picked.producto_id, { focusQty: true });
      }
    }
  }
}

function seleccionarProductoEnFila(rowId, tipo, prodId, opts = {}) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const catalogo = getCatalogoProductosRapido();
  const prod = catalogo.find(p => Number(p.producto_id) === Number(prodId)) || opts.fallbackProduct || null;
  if (!prod) return;

  const isSalida = tipo === 'SALIDA';
  const selEl = tr.querySelector(isSalida ? '.sal-prod-select' : '.ent-prod-select');
  const searchInp = tr.querySelector('.prod-code-search');
  const clearBtn = tr.querySelector('.prod-search-clear');

  const pVenta = Number(prod.precio_venta_usd || (prod.costo_referencial_usd ? Number(prod.costo_referencial_usd) * 1.30 : 0));
  const stockActual = Number(prod.stock_actual ?? 0);
  const costoRef = Number(prod.costo_referencial_usd ?? 0);

  if (selEl) {
    selEl.innerHTML = `<option value="${prod.producto_id}" selected data-codigo="${escapeHtml(prod.codigo || '')}" data-stock="${stockActual}" data-cost="${costoRef}" data-precio="${pVenta}" data-desc="${escapeHtml(prod.descripcion || '')}">${escapeHtml(prod.codigo || '')} - ${escapeHtml(prod.descripcion || '')}</option>`;
    selEl.value = String(prod.producto_id);
  }
  if (searchInp) {
    searchInp.value = `${prod.codigo || ''} — ${prod.descripcion || ''}`;
    searchInp.classList.add('is-selected');
    searchInp.title = `${prod.codigo || ''} — ${prod.descripcion || ''}`;
  }
  if (clearBtn) clearBtn.style.display = 'flex';

  cerrarPortalBusquedaProducto();

  if (opts.preserveValues) {
    if (isSalida) {
      const stockElem = tr.querySelector('.sal-stock-disp');
      if (stockElem) {
        stockElem.textContent = `${stockActual} und`;
        stockElem.style.color = stockActual <= 0 ? '#dc2626' : '#059669';
      }
      validateExitRow(rowId);
    } else {
      calculateEntryTotals(true);
    }
  } else {
    if (isSalida) onExitProductChange(rowId);
    else onEntryProductChange(rowId);
  }

  if (opts.focusQty) {
    const qtyInp = tr.querySelector(isSalida ? '.sal-qty-input' : '.ent-qty-input');
    if (qtyInp) {
      qtyInp.focus();
      qtyInp.select();
    }
  }
}

function limpiarProductoEnFila(rowId, tipo) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const isSalida = tipo === 'SALIDA';
  const selEl = tr.querySelector(isSalida ? '.sal-prod-select' : '.ent-prod-select');
  const searchInp = tr.querySelector('.prod-code-search');
  const clearBtn = tr.querySelector('.prod-search-clear');

  if (selEl) {
    selEl.innerHTML = '<option value="">Seleccione Producto...</option>';
    selEl.value = '';
  }
  if (searchInp) {
    searchInp.value = '';
    searchInp.classList.remove('is-selected');
    searchInp.title = '';
    searchInp.focus();
  }
  if (clearBtn) clearBtn.style.display = 'none';
  if (isSalida) {
    const stockElem = tr.querySelector('.sal-stock-disp');
    if (stockElem) stockElem.textContent = '--';
    calculateExitTotals(true);
  } else {
    calculateEntryTotals(true);
  }
  abrirBuscadorProductoFila(searchInp);
}

window.abrirBuscadorProductoFila = abrirBuscadorProductoFila;
window.onBuscadorProductoInput = onBuscadorProductoInput;
window.onBuscadorProductoKeydown = onBuscadorProductoKeydown;
window.seleccionarProductoEnFila = seleccionarProductoEnFila;
window.limpiarProductoEnFila = limpiarProductoEnFila;
window.setActiveProdSearchIndex = setActiveProdSearchIndex;

// 6. Dynamic Form Rows: ENTRADA (COMPRAS) — Buscador de Códigos + Doble Expresión Monetaria Bs./USD
function addEntryRow(initialData = null) {
  const tbody = document.getElementById('tbody-items-entrada');
  if (!tbody) return null;

  const isClickEvt = initialData && typeof initialData === 'object' && ('target' in initialData || initialData instanceof Event);
  const rowData = isClickEvt ? null : initialData;

  const rowId = `ent-row-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
  const tr = document.createElement('tr');
  tr.id = rowId;

  const qtyVal = rowData && rowData.cantidad !== undefined ? rowData.cantidad : 1;
  const bsVal = rowData && rowData.unit_bs !== undefined ? Number(rowData.unit_bs).toFixed(2) : '0.00';
  const usdVal = rowData && rowData.unit_usd !== undefined ? Number(rowData.unit_usd).toFixed(2) : '0.00';

  tr.innerHTML = `
    <td>
      <div class="prod-search-wrap">
        <input type="text" class="prod-code-search" placeholder="🔍 Escriba código o descripción..." autocomplete="off"
               data-row-id="${rowId}" data-tipo="ENTRADA"
               onfocus="abrirBuscadorProductoFila(this)"
               oninput="onBuscadorProductoInput(this)"
               onkeydown="onBuscadorProductoKeydown(event, this)" required>
        <button type="button" class="prod-search-clear" style="display:none;" title="Cambiar producto"
                onclick="limpiarProductoEnFila('${rowId}', 'ENTRADA')">&times;</button>
        <select class="ent-prod-select" style="display:none;" onchange="onEntryProductChange('${rowId}')">
          <option value="">Seleccione Producto...</option>
        </select>
      </div>
    </td>
    <td>
      <input type="number" class="ent-qty-input text-right font-mono" min="0.1" step="any" value="${qtyVal}" oninput="calculateEntryTotals()" required>
    </td>
    <td>
      <input type="number" class="ent-cost-bs-input text-right font-mono" min="0" step="0.01" value="${bsVal}" oninput="onEntryCostInput('${rowId}', 'BS')" required>
    </td>
    <td>
      <input type="number" class="ent-cost-input text-right font-mono" min="0" step="0.01" value="${usdVal}" oninput="onEntryCostInput('${rowId}', 'DIVISA')" required>
    </td>
    <td class="text-right font-mono ent-base-cell" style="font-size:0.78rem;">Bs. 0,00<br><span style="color:#64748b;">$0.00</span></td>
    <td class="text-right font-mono ent-iva-cell" style="font-size:0.76rem; color:#0369a1;">Bs. 0,00<br><span style="color:#64748b;">$0.00</span></td>
    <td class="text-right font-mono font-bold ent-subtotal" style="font-size:0.8rem; color:#0B2447;">Bs. 0,00<br><span style="color:#059669;">$0.00</span></td>
    <td class="text-center">
      <button type="button" class="btn-remove-row" onclick="removeRow('${rowId}', calculateEntryTotals)">&times;</button>
    </td>
  `;

  tbody.appendChild(tr);

  if (rowData && rowData.producto_id) {
    seleccionarProductoEnFila(rowId, 'ENTRADA', rowData.producto_id, {
      preserveValues: true,
      fallbackProduct: {
        producto_id: rowData.producto_id,
        codigo: rowData.codigo || '',
        descripcion: rowData.descripcion || '',
        costo_referencial_usd: Number(rowData.unit_usd || 0),
        stock_actual: 0
      }
    });
  } else if (rowData && rowData.search_text) {
    const inp = tr.querySelector('.prod-code-search');
    if (inp) inp.value = rowData.search_text;
  }

  calculateEntryTotals(Boolean(rowData));
  if (isClickEvt) {
    tr.querySelector('.prod-code-search')?.focus();
  }
  return rowId;
}

function onEntryProductChange(rowId) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const select = tr.querySelector('.ent-prod-select');
  const selectedOpt = select.options[select.selectedIndex];
  const costInput = tr.querySelector('.ent-cost-input');
  const costBsInput = tr.querySelector('.ent-cost-bs-input');
  const tasa = parseFloat(document.getElementById('ent-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();

  if (selectedOpt && selectedOpt.dataset.cost) {
    const cUsd = parseFloat(selectedOpt.dataset.cost) || 0;
    costInput.value = cUsd.toFixed(2);
    if (costBsInput) costBsInput.value = (cUsd * tasa).toFixed(2);
  }
  calculateEntryTotals();
}

function onEntryCostInput(rowId, editedCurrency) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const tasa = parseFloat(document.getElementById('ent-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();
  const costUsdInput = tr.querySelector('.ent-cost-input');
  const costBsInput = tr.querySelector('.ent-cost-bs-input');

  if (editedCurrency === 'DIVISA') {
    const valUsd = parseFloat(costUsdInput?.value || 0);
    if (costBsInput) costBsInput.value = (valUsd * tasa).toFixed(2);
  } else {
    const valBs = parseFloat(costBsInput?.value || 0);
    if (costUsdInput) costUsdInput.value = (tasa > 0 ? valBs / tasa : 0).toFixed(2);
  }
  calculateEntryTotals(true);
}

// ---------------------------------------------------------------------
// PANEL INTERACTIVO DE CONCILIACIÓN DE COMPRAS (ALMACÉN VS LIBRO DE COMPRAS)
// ---------------------------------------------------------------------
let cruceComprasCache = null;
let tabCruceEntradasActivo = 'PENDIENTES';

async function cargarPanelCruceEntradas() {
  const selPer = document.getElementById('filtro-cruce-entradas-periodo');
  const periodo = selPer ? selPer.value : getPeriodoActivoFiscal();

  try {
    const res = await fetch(`/api/fiscal/cruce-compras-entradas?periodo=${encodeURIComponent(periodo)}`);
    if (!res.ok) return;
    cruceComprasCache = await res.json();

    // Actualizar KPIs superiores
    const kpis = cruceComprasCache.kpis || {};
    const badgePend = document.getElementById('kpi-ent-pendientes-badge');
    const txtPend = document.getElementById('kpi-ent-pendientes-txt');
    if (badgePend) badgePend.textContent = kpis.pendientes_almacen_cant || 0;
    if (txtPend) txtPend.textContent = `${kpis.pendientes_almacen_cant || 0} facturas`;

    const badgeConc = document.getElementById('kpi-ent-conciliadas-badge');
    const txtConc = document.getElementById('kpi-ent-conciliadas-txt');
    if (badgeConc) badgeConc.textContent = kpis.conciliadas_cant || 0;
    if (txtConc) txtConc.textContent = `${kpis.conciliadas_cant || 0} facturas`;

    const badgeSin = document.getElementById('kpi-ent-sin-fiscal-badge');
    const txtSin = document.getElementById('kpi-ent-sin-fiscal-txt');
    if (badgeSin) badgeSin.textContent = kpis.entradas_sin_fiscal_cant || 0;
    if (txtSin) txtSin.textContent = `${kpis.entradas_sin_fiscal_cant || 0} entradas`;

    // Actualizar badges de conteo en las pestañas
    const countPend = document.getElementById('count-tab-pendientes');
    if (countPend) countPend.textContent = kpis.pendientes_almacen_cant || 0;
    const countConc = document.getElementById('count-tab-conciliadas');
    if (countConc) countConc.textContent = kpis.conciliadas_cant || 0;
    const countSin = document.getElementById('count-tab-sin-fiscal');
    if (countSin) countSin.textContent = kpis.entradas_sin_fiscal_cant || 0;

    renderTablasCruceEntradas();
  } catch (err) {
    console.error('Error cargando panel de cruce de compras/entradas:', err);
  }
}

function cambiarTabCruceEntradas(tabName) {
  tabCruceEntradasActivo = tabName;
  const tabs = [
    { 
      name: 'PENDIENTES', 
      btnIds: ['tab-btn-cruce-pendientes', 'tab-cruce-ent-btn-pendientes'], 
      viewIds: ['vista-cruce-pendientes', 'tab-cruce-ent-view-pendientes'],
      activeBg: '#0f172a'
    },
    { 
      name: 'CONCILIADAS', 
      btnIds: ['tab-btn-cruce-conciliadas', 'tab-cruce-ent-btn-conciliadas'], 
      viewIds: ['vista-cruce-conciliadas', 'tab-cruce-ent-view-conciliadas'],
      activeBg: '#16a34a'
    },
    { 
      name: 'SIN_FISCAL', 
      btnIds: ['tab-btn-cruce-sin-fiscal', 'tab-cruce-ent-btn-sin-fiscal'], 
      viewIds: ['vista-cruce-sin-fiscal', 'tab-cruce-ent-view-sin-fiscal'],
      activeBg: '#0284c7'
    }
  ];

  tabs.forEach(t => {
    const isActive = (t.name === tabName);
    t.btnIds.forEach(id => {
      const btnEl = document.getElementById(id);
      if (btnEl) {
        if (isActive) {
          btnEl.style.background = t.activeBg;
          btnEl.style.color = '#ffffff';
          btnEl.style.fontWeight = '800';
        } else {
          btnEl.style.background = '#f1f5f9';
          btnEl.style.color = '#475569';
          btnEl.style.fontWeight = '700';
        }
      }
    });
    t.viewIds.forEach(id => {
      const viewEl = document.getElementById(id);
      if (viewEl) {
        viewEl.style.display = isActive ? 'block' : 'none';
      }
    });
  });
}

function toggleVisibilidadPanelCruceEntradas() {
  const content = document.getElementById('cruce-entradas-content');
  const btn = document.getElementById('btn-toggle-panel-cruce-ent');
  if (!content) return;
  const isOculto = content.style.display === 'none';
  content.style.display = isOculto ? 'block' : 'none';
  if (btn) btn.textContent = isOculto ? '👁️ Ocultar / Mostrar' : '👁️ Mostrar Panel';
}

function renderTablasCruceEntradas() {
  if (!cruceComprasCache) return;

  // 1. PENDIENTES POR DETALLAR EN ALMACÉN
  const tbodyPend = document.getElementById('tbody-cruce-pendientes-almacen') || document.getElementById('tbody-cruce-ent-pendientes');
  if (tbodyPend) {
    const list = cruceComprasCache.facturas_pendientes_almacen || [];
    if (list.length === 0) {
      tbodyPend.innerHTML = `<tr><td colspan="7" class="text-center" style="padding: 20px; color: #16a34a; font-weight: 700;">✅ ¡Excelente! No hay facturas fiscales de mercancía pendientes por detallar en almacén.</td></tr>`;
    } else {
      tbodyPend.innerHTML = list.map(f => {
        const baseBs = Number(f.base_imponible_bs || 0);
        const totalBs = Number(f.total_bs || 0);
        const tasa = Number(f.tasa_bcv || 0);
        const baseUsd = tasa > 0 ? (baseBs / tasa) : 0;
        const totalUsd = Number(f.total_divisa || (tasa > 0 ? (totalBs / tasa) : 0));

        const borradorMatch = (borradoresCache.ENTRADA_COMPRA || []).find(b => Number(b.libro_compras_id) === Number(f.libro_compra_id));
        const badgeEstado = borradorMatch
          ? `<span class="badge" style="background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; font-size: 0.72rem; font-weight: 800; padding: 4px 8px; border-radius: 4px; display: inline-block;">💾 Avance Guardado (${borradorMatch.total_items || 0} ítems)</span>`
          : `<span class="badge" style="background: #ffedd5; color: #c2410c; font-size: 0.74rem; font-weight: 800; padding: 4px 8px; border-radius: 4px; display: inline-block;">⏳ Falta Entrada Almacén</span>`;
        const btnAccion = borradorMatch
          ? `<button type="button" class="btn btn-sm" onclick="retomarBorradorMovimiento(${borradorMatch.id}, 'ENTRADA_COMPRA')" style="font-size: 0.76rem; font-weight: 800; padding: 6px 14px; background: linear-gradient(135deg, #059669 0%, #047857 100%); color: #fff; border: none; border-radius: 6px; cursor: pointer; box-shadow: 0 2px 4px rgba(5,150,105,0.3); display: inline-flex; align-items: center; gap: 4px;" title="Retomar avance guardado para esta factura">
                ▶️ Retomar Avance
             </button>`
          : `<button type="button" class="btn btn-sm" onclick="seleccionarFacturaCompraParaDetallar(${f.libro_compra_id})" style="font-size: 0.76rem; font-weight: 800; padding: 6px 14px; background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: #fff; border: none; border-radius: 6px; cursor: pointer; box-shadow: 0 2px 4px rgba(2,132,199,0.3); display: inline-flex; align-items: center; gap: 4px;" title="Cargar datos de esta factura para detallar sus repuestos en almacén">
                📥 Detallar Entrada ➔
             </button>`;

        return `
          <tr style="border-bottom: 1px solid #fed7aa; transition: background 0.15s;" onmouseover="this.style.background='#fff7ed'" onmouseout="this.style.background='transparent'">
            <td class="font-mono font-bold" style="padding: 10px 8px; color: #0f172a; white-space: nowrap;">${f.fecha}</td>
            <td style="padding: 10px 8px; white-space: nowrap;">
              <span class="font-mono font-bold" style="color: #c2410c; font-size: 0.88rem;">${f.nro_factura}</span>
              <div style="font-size: 0.70rem; color: #64748b; font-family: monospace;">Ctrl: ${f.nro_control || 'S/N'}</div>
            </td>
            <td style="padding: 10px 8px;">
              <strong style="color: #1e293b; font-size: 0.82rem; display: block;">${f.razon_social}</strong>
              <div style="font-size: 0.72rem; color: #64748b; font-family: monospace; font-weight: 600;">${f.rif}</div>
            </td>
            <td style="padding: 10px 8px; text-align: right; font-family: monospace; white-space: nowrap;">
              <div style="font-weight: 700; color: #1e293b;">Bs. ${fmtBs(baseBs)}</div>
              <div style="font-size: 0.72rem; color: #059669; font-weight: 700;">$${baseUsd.toFixed(2)} USD</div>
            </td>
            <td style="padding: 10px 8px; text-align: right; font-family: monospace; white-space: nowrap;">
              <div style="font-weight: 800; color: #0B2447; font-size: 0.88rem;">Bs. ${fmtBs(totalBs)}</div>
              <div style="font-size: 0.72rem; color: #15803d; font-weight: 700;">$${totalUsd.toFixed(2)} USD</div>
              <div style="font-size: 0.68rem; color: #64748b;">Tasa: ${tasa.toFixed(2)}</div>
            </td>
            <td class="text-center" style="padding: 10px 8px; white-space: nowrap;">
              ${badgeEstado}
            </td>
            <td class="text-center" style="padding: 10px 8px; white-space: nowrap;">
              ${btnAccion}
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  // 2. CONCILIADAS
  const tbodyConc = document.getElementById('tbody-cruce-conciliadas') || document.getElementById('tbody-cruce-ent-conciliadas');
  if (tbodyConc) {
    const list = cruceComprasCache.compras_conciliadas || [];
    if (list.length === 0) {
      tbodyConc.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 20px; color: #64748b;">No hay compras conciliadas en este período.</td></tr>`;
    } else {
      tbodyConc.innerHTML = list.map(c => {
        const totalBs = Number(c.total_bs || 0);
        const totalUsd = Number(c.total_divisa || (c.tasa_bcv ? (totalBs / c.tasa_bcv) : 0));

        return `
          <tr style="border-bottom: 1px solid #bbf7d0;">
            <td class="font-mono" style="padding: 10px 8px; white-space: nowrap;">${c.fecha}</td>
            <td class="font-mono font-bold" style="padding: 10px 8px; color: #15803d; white-space: nowrap;">${c.nro_factura}</td>
            <td style="padding: 10px 8px;">
              <strong style="color: #1e293b; display: block;">${c.razon_social}</strong>
              <div style="font-size: 0.70rem; color: #64748b; font-family: monospace;">${c.rif}</div>
            </td>
            <td class="font-mono" style="padding: 10px 8px; white-space: nowrap;">Mov #${c.movimiento_id || '-'} (${c.fecha_almacen || c.fecha})</td>
            <td style="padding: 10px 8px; text-align: right; font-family: monospace; white-space: nowrap;">
              <div style="font-weight: 700; color: #0B2447;">Bs. ${fmtBs(totalBs)}</div>
              <div style="font-size: 0.72rem; color: #15803d; font-weight: 700;">$${totalUsd.toFixed(2)} USD</div>
            </td>
            <td class="text-center" style="padding: 10px 8px; white-space: nowrap;">
              <span class="badge" style="background: #dcfce7; color: #166534; font-size: 0.74rem; font-weight: 800; padding: 4px 8px; border-radius: 4px;">✅ CONCILIADO 100%</span>
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  // 3. ENTRADAS DE ALMACÉN SIN FACTURA FISCAL
  const tbodySin = document.getElementById('tbody-cruce-sin-fiscal') || document.getElementById('tbody-cruce-ent-sin-fiscal');
  if (tbodySin) {
    const list = cruceComprasCache.entradas_sin_factura_fiscal || [];
    if (list.length === 0) {
      tbodySin.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 20px; color: #16a34a; font-weight: 700;">✅ Todas las entradas de almacén están respaldadas con su factura fiscal en Libro de Compras.</td></tr>`;
    } else {
      tbodySin.innerHTML = list.map(e => {
        const costoBs = Number(e.total_costo_bs || 0);
        const costoUsd = Number(e.total_costo_usd || 0);

        return `
          <tr style="border-bottom: 1px solid #e2e8f0;">
            <td class="font-mono font-bold" style="padding: 10px 8px; white-space: nowrap;">${e.fecha}</td>
            <td class="font-mono font-bold" style="padding: 10px 8px; color: #0B2447; white-space: nowrap;">${e.numero_documento || 'S/N'}</td>
            <td style="padding: 10px 8px;">
              <strong style="color: #1e293b; display: block;">${e.proveedor_nombre || 'Proveedor General'}</strong>
              <div style="font-size: 0.70rem; color: #64748b; font-family: monospace;">${e.proveedor_rif || '-'}</div>
            </td>
            <td class="text-center" style="padding: 10px 8px; white-space: nowrap;">
              <span class="badge" style="background: #e0f2fe; color: #0369a1; font-weight: 700;">${e.total_unidades} unds (${e.total_items} items)</span>
            </td>
            <td style="padding: 10px 8px; text-align: right; font-family: monospace; white-space: nowrap;">
              <div style="font-weight: 700; color: #0B2447;">Bs. ${fmtBs(costoBs)}</div>
              <div style="font-size: 0.72rem; color: #059669;">$${costoUsd.toFixed(2)} USD</div>
            </td>
            <td class="text-center" style="padding: 10px 8px; white-space: nowrap;">
              <span class="badge" style="background: #f1f5f9; color: #475569; font-size: 0.72rem; font-weight: 700;">Sin Factura Fiscal</span>
            </td>
          </tr>
        `;
      }).join('');
    }
  }
}

const TOLERANCIA_CUADRE_BS = 0.99;
let compraFiscalVinculada = null;
let ventaFiscalVinculada = null;

function isControlFiscalValidoUI(val) {
  const cleaned = String(val || '').trim().toUpperCase()
    .replace(/^00-/, '')
    .replace(/S\/CTRL|N\/A|SIN\s*CONTROL/g, '')
    .replace(/[^A-Z0-9]/g, '');
  return cleaned.length >= 2;
}

function evaluarBloqueoCuadreEntrada(totTotalBs = 0, totTotalUsd = 0, totBaseBs = 0) {
  const box = document.getElementById('cuadre-fiscal-entrada-box');
  const icon = document.getElementById('cuadre-fiscal-entrada-icon');
  const msg = document.getElementById('cuadre-fiscal-entrada-msg');
  const submitBtn = document.getElementById('btn-submit-entrada');
  const dupVisible = document.getElementById('alerta-duplicado-entrada')?.style.display === 'block';
  const fmtBsL = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (!compraFiscalVinculada || !(Number(compraFiscalVinculada.total_bs) > 0)) {
    if (box && icon && msg) {
      box.style.background = '#fffbeb';
      box.style.border = '1px solid #fde68a';
      box.style.borderLeft = '4px solid #d97706';
      box.style.color = '#78350f';
      icon.textContent = '⚖️';
      msg.innerHTML = `<strong style="color:#92400e;">Control Espejo de Factura (Cero Diferencias):</strong> Antes de guardar, confirme que los artículos, la Base Imponible, el IVA y el <strong>Total en Bs. / $ USD</strong> sean un <strong>espejo exacto de la factura física de compra</strong>. Si la factura ya está en Libro de Compras, el sistema bloqueará el registro si la diferencia supera <strong>Bs. 0,99</strong> (tolerancia de céntimos).`;
    }
    if (submitBtn) {
      submitBtn.dataset.bloqueoCuadre = '0';
      if (!dupVisible) {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'pointer';
      }
    }
    return { bloqueado: false, diffBs: 0, targetBs: 0 };
  }

  const targetBs = Number(compraFiscalVinculada.total_bs || 0);
  const targetUsd = Number(compraFiscalVinculada.total_usd || (targetBs / (compraFiscalVinculada.tasa_bcv || 889.58)));
  const diffBs = Number((Number(totTotalBs || 0) - targetBs).toFixed(2));
  const absDiff = Math.abs(diffBs);
  const bloqueado = absDiff > TOLERANCIA_CUADRE_BS;

  if (bloqueado) {
    const accion = diffBs < 0 ? `Faltan Bs. ${fmtBsL(absDiff)}` : `Sobran Bs. ${fmtBsL(absDiff)}`;
    if (box && icon && msg) {
      box.style.background = '#fef2f2';
      box.style.border = '1.5px solid #ef4444';
      box.style.borderLeft = '5px solid #b91c1c';
      box.style.color = '#7f1d1d';
      icon.textContent = '⛔';
      msg.innerHTML = `
        <strong style="color:#991b1b; display:block; margin-bottom:2px;">BLOQUEO DE CONTINUACIÓN — DESCUADRE CONTRA LIBRO DE COMPRAS (Factura #${escapeHtml(compraFiscalVinculada.nro_factura)})</strong>
        <div>Libro de Compras: <strong class="font-mono">Bs. ${fmtBsL(targetBs)} ($${targetUsd.toFixed(2)})</strong> &nbsp;|&nbsp; Tu Entrada: <strong class="font-mono">Bs. ${fmtBsL(totTotalBs)} ($${Number(totTotalUsd || 0).toFixed(2)})</strong> &nbsp;|&nbsp; Diferencia: <strong class="font-mono" style="color:#b91c1c;">${diffBs > 0 ? '+' : '-'}Bs. ${fmtBsL(absDiff)} (${accion})</strong></div>
        <div style="font-size:0.74rem; margin-top:2px;">Cuadre los costos unitarios (en Bs.) o cantidades hasta quedar dentro de la tolerancia de céntimos (<strong>≤ Bs. 0,99</strong>) para habilitar el botón de registro.</div>
      `;
    }
    if (submitBtn) {
      submitBtn.dataset.bloqueoCuadre = '1';
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.5';
      submitBtn.style.cursor = 'not-allowed';
    }
    return { bloqueado: true, diffBs, targetBs };
  }

  if (box && icon && msg) {
    box.style.background = '#ecfdf5';
    box.style.border = '1.5px solid #86efac';
    box.style.borderLeft = '5px solid #059669';
    box.style.color = '#065f46';
    icon.textContent = '✅';
    msg.innerHTML = `
      <strong style="color:#065f46; display:block; margin-bottom:2px;">CUADRE ESPEJO VERIFICADO CONTRA LIBRO DE COMPRAS (Factura #${escapeHtml(compraFiscalVinculada.nro_factura)})</strong>
      <div>Libro de Compras: <strong class="font-mono">Bs. ${fmtBsL(targetBs)} ($${targetUsd.toFixed(2)})</strong> &nbsp;|&nbsp; Tu Entrada: <strong class="font-mono">Bs. ${fmtBsL(totTotalBs)} ($${Number(totTotalUsd || 0).toFixed(2)})</strong> &nbsp;|&nbsp; Diferencia: <strong class="font-mono">Bs. ${fmtBsL(absDiff)}</strong> (dentro de tolerancia de céntimos) — Listo para registrar.</div>
    `;
  }
  if (submitBtn) {
    submitBtn.dataset.bloqueoCuadre = '0';
    if (!dupVisible) {
      submitBtn.disabled = false;
      submitBtn.style.opacity = '1';
      submitBtn.style.cursor = 'pointer';
    }
  }
  return { bloqueado: false, diffBs, targetBs };
}

function evaluarBloqueoCuadreSalida(totTotalBs = 0, totTotalUsd = 0) {
  const box = document.getElementById('cuadre-fiscal-salida-box');
  const icon = document.getElementById('cuadre-fiscal-salida-icon');
  const msg = document.getElementById('cuadre-fiscal-salida-msg');
  const submitBtn = document.getElementById('btn-submit-salida');
  const fmtBsL = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (!ventaFiscalVinculada || !(Number(ventaFiscalVinculada.total_z_bs) > 0)) {
    if (box && icon && msg) {
      box.style.background = '#fffbeb';
      box.style.border = '1px solid #fde68a';
      box.style.borderLeft = '4px solid #d97706';
      box.style.color = '#78350f';
      icon.textContent = '⚖️';
      msg.innerHTML = `<strong style="color:#92400e;">Control Espejo de Factura (Cero Diferencias):</strong> En toda venta facturada, verifique antes de guardar que las cantidades, Base Imponible, IVA y el <strong>Total en Bs. / $ USD</strong> sean un <strong>espejo exacto de la factura física / ticket fiscal emitido</strong>. Si está vinculada al Libro de Ventas, el sistema bloqueará el registro si la diferencia supera <strong>Bs. 0,99</strong> (tolerancia de céntimos).`;
    }
    if (submitBtn) {
      submitBtn.dataset.bloqueoCuadre = '0';
      submitBtn.disabled = false;
      submitBtn.style.opacity = '1';
      submitBtn.style.cursor = 'pointer';
    }
    return { bloqueado: false, diffBs: 0, targetBs: 0 };
  }

  const targetZBs = Number(ventaFiscalVinculada.total_z_bs || 0);
  const cargadoBs = Number(ventaFiscalVinculada.total_cargado_bs || 0);
  const restanteBs = Number((ventaFiscalVinculada.saldo_restante_z_bs ?? (targetZBs - cargadoBs)).toFixed(2));
  const pendEnZ = Number(ventaFiscalVinculada.facturas_pendientes_en_z || 1);
  const tasaZ = Number(ventaFiscalVinculada.tasa_bcv || 889.58);
  const numZ = escapeHtml(ventaFiscalVinculada.numero_reporte_z || ('Z-' + ventaFiscalVinculada.reporte_z_id));

  if (pendEnZ <= 1) {
    const diffBs = Number((Number(totTotalBs || 0) - restanteBs).toFixed(2));
    const absDiff = Math.abs(diffBs);
    if (absDiff > TOLERANCIA_CUADRE_BS) {
      const accion = diffBs < 0 ? `Faltan Bs. ${fmtBsL(absDiff)}` : `Sobran Bs. ${fmtBsL(absDiff)}`;
      if (box && icon && msg) {
        box.style.background = '#fef2f2';
        box.style.border = '1.5px solid #ef4444';
        box.style.borderLeft = '5px solid #b91c1c';
        box.style.color = '#7f1d1d';
        icon.textContent = '⛔';
        msg.innerHTML = `
          <strong style="color:#991b1b; display:block; margin-bottom:2px;">BLOQUEO DE CONTINUACIÓN — DESCUADRE CONTRA LIBRO DE VENTAS (${numZ})</strong>
          <div>Saldo a Cuadrar en Libro: <strong class="font-mono">Bs. ${fmtBsL(restanteBs)} ($${(restanteBs / tasaZ).toFixed(2)})</strong> &nbsp;|&nbsp; Tu Salida: <strong class="font-mono">Bs. ${fmtBsL(totTotalBs)} ($${Number(totTotalUsd || 0).toFixed(2)})</strong> &nbsp;|&nbsp; Diferencia: <strong class="font-mono" style="color:#b91c1c;">${diffBs > 0 ? '+' : '-'}Bs. ${fmtBsL(absDiff)} (${accion})</strong></div>
          <div style="font-size:0.74rem; margin-top:2px;">Esta factura cierra el Reporte Z: ajuste los precios (en Bs.) o cantidades hasta quedar dentro de la tolerancia de céntimos (<strong>≤ Bs. 0,99</strong>) para habilitar el registro.</div>
        `;
      }
      if (submitBtn) {
        submitBtn.dataset.bloqueoCuadre = '1';
        submitBtn.disabled = true;
        submitBtn.style.opacity = '0.5';
        submitBtn.style.cursor = 'not-allowed';
      }
      return { bloqueado: true, diffBs, targetBs: restanteBs };
    }

    if (box && icon && msg) {
      box.style.background = '#ecfdf5';
      box.style.border = '1.5px solid #86efac';
      box.style.borderLeft = '5px solid #059669';
      box.style.color = '#065f46';
      icon.textContent = '✅';
      msg.innerHTML = `
        <strong style="color:#065f46; display:block; margin-bottom:2px;">CUADRE ESPEJO VERIFICADO CONTRA LIBRO DE VENTAS (${numZ})</strong>
        <div>Saldo a Cuadrar: <strong class="font-mono">Bs. ${fmtBsL(restanteBs)}</strong> &nbsp;|&nbsp; Tu Salida: <strong class="font-mono">Bs. ${fmtBsL(totTotalBs)} ($${Number(totTotalUsd || 0).toFixed(2)})</strong> &nbsp;|&nbsp; Diferencia: <strong class="font-mono">Bs. ${fmtBsL(absDiff)}</strong> (dentro de tolerancia de céntimos) — Listo para registrar.</div>
      `;
    }
    if (submitBtn) {
      submitBtn.dataset.bloqueoCuadre = '0';
      submitBtn.disabled = false;
      submitBtn.style.opacity = '1';
      submitBtn.style.cursor = 'pointer';
    }
    return { bloqueado: false, diffBs, targetBs: restanteBs };
  }

  // Reporte Z con varias facturas pendientes: impedir exceder el saldo restante del Reporte Z
  if (Number(totTotalBs || 0) > (restanteBs + TOLERANCIA_CUADRE_BS)) {
    const exceso = Number((Number(totTotalBs || 0) - restanteBs).toFixed(2));
    if (box && icon && msg) {
      box.style.background = '#fef2f2';
      box.style.border = '1.5px solid #ef4444';
      box.style.borderLeft = '5px solid #b91c1c';
      box.style.color = '#7f1d1d';
      icon.textContent = '⛔';
      msg.innerHTML = `
        <strong style="color:#991b1b; display:block; margin-bottom:2px;">BLOQUEO DE CONTINUACIÓN — EXCEDE EL SALDO DEL REPORTE Z (${numZ})</strong>
        <div>Saldo Pendiente del Z (${pendEnZ} facturas): <strong class="font-mono">Bs. ${fmtBsL(restanteBs)}</strong> &nbsp;|&nbsp; Tu Salida: <strong class="font-mono">Bs. ${fmtBsL(totTotalBs)}</strong> &nbsp;|&nbsp; Exceso: <strong class="font-mono" style="color:#b91c1c;">+Bs. ${fmtBsL(exceso)}</strong></div>
      `;
    }
    if (submitBtn) {
      submitBtn.dataset.bloqueoCuadre = '1';
      submitBtn.disabled = true;
      submitBtn.style.opacity = '0.5';
      submitBtn.style.cursor = 'not-allowed';
    }
    return { bloqueado: true, diffBs: exceso, targetBs: restanteBs };
  }

  const quedaraBs = Number((restanteBs - Number(totTotalBs || 0)).toFixed(2));
  if (box && icon && msg) {
    box.style.background = '#f0f9ff';
    box.style.border = '1.5px solid #7dd3fc';
    box.style.borderLeft = '5px solid #0284c7';
    box.style.color = '#0c4a6e';
    icon.textContent = '🔗';
    msg.innerHTML = `
      <strong style="color:#0369a1; display:block; margin-bottom:2px;">CUADRE PROGRESIVO CONTRA REPORTE Z (${numZ} • ${pendEnZ} facturas pendientes)</strong>
      <div>Total Z: <strong class="font-mono">Bs. ${fmtBsL(targetZBs)}</strong> &nbsp;|&nbsp; Saldo Pendiente: <strong class="font-mono">Bs. ${fmtBsL(restanteBs)}</strong> &nbsp;|&nbsp; Esta Factura: <strong class="font-mono">Bs. ${fmtBsL(totTotalBs)}</strong> &nbsp;|&nbsp; Quedará para las restantes: <strong class="font-mono">Bs. ${fmtBsL(Math.max(0, quedaraBs))}</strong>.</div>
    `;
  }
  if (submitBtn) {
    submitBtn.dataset.bloqueoCuadre = '0';
    submitBtn.disabled = false;
    submitBtn.style.opacity = '1';
    submitBtn.style.cursor = 'pointer';
  }
  return { bloqueado: false, diffBs: 0, targetBs: restanteBs };
}

function seleccionarFacturaCompraParaDetallar(compraId) {
  if (!cruceComprasCache) return;
  const list = cruceComprasCache.facturas_pendientes_almacen || [];
  const compra = list.find(c => Number(c.libro_compra_id) === Number(compraId));
  if (!compra) return;

  // 1. Guardar id en input oculto y monto fiscal objetivo para bloqueo espejo
  const hiddenLc = document.getElementById('ent-libro-compra-id');
  if (hiddenLc) hiddenLc.value = compra.libro_compra_id;
  const totBs = Number(compra.total_bs || 0);
  const totUsd = Number(compra.total_divisa || (totBs / (compra.tasa_bcv || 889.58)));
  compraFiscalVinculada = {
    libro_compra_id: Number(compra.libro_compra_id),
    nro_factura: compra.nro_factura || '',
    razon_social: compra.razon_social || '',
    base_bs: Number(compra.base_imponible_bs || 0),
    iva_bs: Number(compra.iva_bs || 0),
    total_bs: totBs,
    total_usd: totUsd,
    tasa_bcv: Number(compra.tasa_bcv || 889.58)
  };

  // 2. Autocompletar datos del documento en form-entrada
  const fDoc = document.getElementById('ent-factura');
  if (fDoc) fDoc.value = compra.nro_factura || '';

  const fCtrl = document.getElementById('ent-control');
  if (fCtrl) fCtrl.value = compra.nro_control || '00-';

  const fFechaFac = document.getElementById('ent-fecha-factura');
  if (fFechaFac) fFechaFac.value = compra.fecha || '';

  const fFechaRec = document.getElementById('ent-fecha');
  if (fFechaRec) fFechaRec.value = compra.fecha || '';

  const fTasa = document.getElementById('ent-tasa');
  if (fTasa && compra.tasa_bcv) fTasa.value = Number(compra.tasa_bcv).toFixed(4);

  const fFechaTasa = document.getElementById('ent-fecha-tasa');
  if (fFechaTasa) fFechaTasa.value = compra.fecha_tasa_bcv || compra.fecha || '';

  // 3. Seleccionar proveedor coincidente en select
  const selProv = document.getElementById('ent-proveedor');
  if (selProv && state.suppliers) {
    const provMatch = state.suppliers.find(p =>
      (compra.rif && p.rif && p.rif.toLowerCase().replace(/[^a-z0-9]/g, '') === compra.rif.toLowerCase().replace(/[^a-z0-9]/g, '')) ||
      (compra.razon_social && p.razon_social && p.razon_social.toLowerCase() === compra.razon_social.toLowerCase())
    );
    if (provMatch) selProv.value = provMatch.id;
  }

  // 4. Mostrar banner de vinculación activa
  const banner = document.getElementById('banner-entrada-vinculada-lc');
  const title = document.getElementById('banner-entrada-vinculada-title');
  const sub = document.getElementById('banner-entrada-vinculada-sub');
  if (banner) banner.style.display = 'block';
  if (title) title.innerHTML = `🔗 Vinculando Entrada con Factura #${compra.nro_factura} de ${compra.razon_social}`;
  if (sub) sub.innerHTML = `Monto Fiscal a Cuadrar al Espejo: <strong>Bs. ${fmtBs(totBs)} ($${totUsd.toFixed(2)} USD)</strong> • Base: Bs. ${fmtBs(compra.base_imponible_bs || 0)} • IVA: Bs. ${fmtBs(compra.iva_bs || 0)} • RIF: ${compra.rif}.`;

  // 5. Recalcular totales, activar bloqueo de cuadre y hacer scroll suave al formulario
  calculateEntryTotals();
  if (typeof verificarEntradaAlmacenDuplicadaUI === 'function') {
    verificarEntradaAlmacenDuplicadaUI();
  }
  document.getElementById('form-entrada')?.scrollIntoView({ behavior: 'smooth' });
  const primerSearchEnt = document.querySelector('#tbody-items-entrada .prod-code-search');
  if (primerSearchEnt && !primerSearchEnt.value) primerSearchEnt.focus();
  showToast(`Factura #${compra.nro_factura} vinculada. Cuadre el total con Bs. ${fmtBs(totBs)} (±Bs. 0,99) para habilitar el registro.`, 'info');
}

function onCambioSubtipoEntrada() {
  const subtipo = String(document.getElementById('ent-subtipo')?.value || 'COMPRA_NACIONAL').toUpperCase();
  const selProv = document.getElementById('ent-proveedor');
  const ctrlInp = document.getElementById('ent-control');
  if (selProv) {
    const provOpcional = subtipo.includes('AJUSTE') || subtipo.includes('DEVOLUCION');
    selProv.required = !provOpcional;
  }
  if (ctrlInp) {
    ctrlInp.required = (subtipo === 'COMPRA_NACIONAL');
  }
  calculateEntryTotals();
}
window.onCambioSubtipoEntrada = onCambioSubtipoEntrada;

function desvincularEntradaLibroCompra() {
  const hiddenLc = document.getElementById('ent-libro-compra-id');
  if (hiddenLc) hiddenLc.value = '';
  compraFiscalVinculada = null;
  const banner = document.getElementById('banner-entrada-vinculada-lc');
  if (banner) banner.style.display = 'none';
  calculateEntryTotals(true);
  showToast('Vinculación cancelada.', 'info');
}

function calculateEntryTotals(skipInputSync = false) {
  const tasaFactura = parseFloat(document.getElementById('ent-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();
  const fechaFactura = document.getElementById('ent-fecha-factura')?.value || '';
  const fechaAlmacen = document.getElementById('ent-fecha')?.value || '';
  const tasaAlmacen = getTasaBcvPorFechaOPeriodo(fechaAlmacen);
  const modoMoneda = document.getElementById('ent-modo-moneda')?.value || 'BS';
  const fmtBsLocal = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const legendText = `🏛️ Factura Fiscal: Bs. ${fmtBsLocal(tasaFactura)} (${fechaFactura || 'Hoy'}) | 📦 Entrada Almacén: Bs. ${fmtBsLocal(tasaAlmacen)} (${fechaAlmacen || 'Hoy'})`;
  const banner = document.getElementById('ent-bcv-legend-banner');
  if (banner) banner.textContent = legendText;
  const footLegend = document.getElementById('ent-footer-legend');
  if (footLegend) footLegend.textContent = `🏛️ Tasa BCV Factura Fiscal: Bs. ${fmtBsLocal(tasaFactura)} por USD:`;

  let totBaseUsd = 0, totBaseBs = 0, totIvaUsd = 0, totIvaBs = 0, totTotalUsd = 0, totTotalBs = 0;
  const rows = document.querySelectorAll('#tbody-items-entrada tr');

  rows.forEach(r => {
    const qty = parseFloat(r.querySelector('.ent-qty-input')?.value || 0);
    const costUsdInput = r.querySelector('.ent-cost-input');
    const costBsInput = r.querySelector('.ent-cost-bs-input');

    let unitUsd = parseFloat(costUsdInput?.value || 0);
    let unitBs = parseFloat(costBsInput?.value || 0);

    if (!skipInputSync) {
      if (modoMoneda === 'BS' && unitBs > 0) {
        unitUsd = Number((tasaFactura > 0 ? unitBs / tasaFactura : 0).toFixed(2));
        if (costUsdInput) costUsdInput.value = unitUsd.toFixed(2);
      } else if (unitUsd > 0) {
        unitBs = Number((unitUsd * tasaFactura).toFixed(2));
        if (costBsInput) costBsInput.value = unitBs.toFixed(2);
      }
    }

    const baseUsd = Number((qty * unitUsd).toFixed(2));
    const baseBs = Number((qty * unitBs).toFixed(2));
    const subtipoEnt = String(document.getElementById('ent-subtipo')?.value || 'COMPRA_NACIONAL').toUpperCase();
    const pctIvaEnt = subtipoEnt.includes('AJUSTE') ? 0 : 0.16;
    const ivaUsd = Number((baseUsd * pctIvaEnt).toFixed(2));
    const ivaBs = Number((baseBs * pctIvaEnt).toFixed(2));
    const totalUsd = Number((baseUsd + ivaUsd).toFixed(2));
    const totalBs = Number((baseBs + ivaBs).toFixed(2));

    const baseCell = r.querySelector('.ent-base-cell');
    const ivaCell = r.querySelector('.ent-iva-cell');
    const subElem = r.querySelector('.ent-subtotal');

    if (baseCell) baseCell.innerHTML = `Bs. ${fmtBsLocal(baseBs)}<br><span style="color:#64748b;">$${baseUsd.toFixed(2)}</span>`;
    if (ivaCell) ivaCell.innerHTML = `Bs. ${fmtBsLocal(ivaBs)}<br><span style="color:#64748b;">$${ivaUsd.toFixed(2)}</span>`;
    if (subElem) subElem.innerHTML = `Bs. ${fmtBsLocal(totalBs)}<br><span style="color:#059669;">$${totalUsd.toFixed(2)}</span>`;

    totBaseUsd += baseUsd;
    totBaseBs += baseBs;
    totIvaUsd += ivaUsd;
    totIvaBs += ivaBs;
    totTotalUsd += totalUsd;
    totTotalBs += totalBs;
  });

  const elBase = document.getElementById('total-entrada-base');
  const elIva = document.getElementById('total-entrada-iva');
  const elTot = document.getElementById('total-entrada-usd');
  if (elBase) elBase.textContent = `Bs. ${fmtBsLocal(totBaseBs)} ($${totBaseUsd.toFixed(2)})`;
  if (elIva) elIva.textContent = `Bs. ${fmtBsLocal(totIvaBs)} ($${totIvaUsd.toFixed(2)})`;
  if (elTot) elTot.textContent = `Bs. ${fmtBsLocal(totTotalBs)} ($${totTotalUsd.toFixed(2)})`;

  evaluarBloqueoCuadreEntrada(totTotalBs, totTotalUsd, totBaseBs);
}

// 7. Dynamic Form Rows: SALIDA (VENTAS) — Buscador de Códigos + Validación Kardex + Doble Expresión
function addExitRow(initialData = null) {
  const tbody = document.getElementById('tbody-items-salida');
  if (!tbody) return null;

  const isClickEvt = initialData && typeof initialData === 'object' && ('target' in initialData || initialData instanceof Event);
  const rowData = isClickEvt ? null : initialData;

  const rowId = `sal-row-${Date.now()}-${Math.random().toString(36).substr(2, 4)}`;
  const tr = document.createElement('tr');
  tr.id = rowId;

  const qtyVal = rowData && rowData.cantidad !== undefined ? rowData.cantidad : 1;
  const bsVal = rowData && rowData.unit_bs !== undefined ? Number(rowData.unit_bs).toFixed(2) : '0.00';
  const usdVal = rowData && rowData.unit_usd !== undefined ? Number(rowData.unit_usd).toFixed(2) : '0.00';

  tr.innerHTML = `
    <td>
      <div class="prod-search-wrap">
        <input type="text" class="prod-code-search" placeholder="🔍 Escriba código o descripción..." autocomplete="off"
               data-row-id="${rowId}" data-tipo="SALIDA"
               onfocus="abrirBuscadorProductoFila(this)"
               oninput="onBuscadorProductoInput(this)"
               onkeydown="onBuscadorProductoKeydown(event, this)" required>
        <button type="button" class="prod-search-clear" style="display:none;" title="Cambiar producto"
                onclick="limpiarProductoEnFila('${rowId}', 'SALIDA')">&times;</button>
        <select class="sal-prod-select" style="display:none;" onchange="onExitProductChange('${rowId}')">
          <option value="">Seleccione Producto...</option>
        </select>
      </div>
    </td>
    <td class="text-center font-mono font-bold sal-stock-disp">--</td>
    <td>
      <input type="number" class="sal-qty-input text-right font-mono" min="0.1" step="any" value="${qtyVal}" oninput="validateExitRow('${rowId}')" required>
    </td>
    <td>
      <input type="number" class="sal-price-bs-input text-right font-mono" min="0" step="0.01" value="${bsVal}" oninput="onExitPriceInput('${rowId}', 'BS')" required>
    </td>
    <td>
      <input type="number" class="sal-price-usd-input text-right font-mono" min="0" step="0.01" value="${usdVal}" oninput="onExitPriceInput('${rowId}', 'DIVISA')" required>
    </td>
    <td class="text-right font-mono sal-base-cell" style="font-size:0.78rem;">Bs. 0,00<br><span style="color:#64748b;">$0.00</span></td>
    <td class="text-right font-mono font-bold sal-total-cell" style="font-size:0.8rem; color:#0B2447;">Bs. 0,00<br><span style="color:#be123c;">$0.00</span></td>
    <td class="text-center">
      <button type="button" class="btn-remove-row" onclick="removeRow('${rowId}', calculateExitTotals)">&times;</button>
    </td>
  `;

  tbody.appendChild(tr);

  if (rowData && rowData.producto_id) {
    seleccionarProductoEnFila(rowId, 'SALIDA', rowData.producto_id, {
      preserveValues: true,
      fallbackProduct: {
        producto_id: rowData.producto_id,
        codigo: rowData.codigo || '',
        descripcion: rowData.descripcion || '',
        precio_venta_usd: Number(rowData.unit_usd || 0),
        stock_actual: 0
      }
    });
  } else if (rowData && rowData.search_text) {
    const inp = tr.querySelector('.prod-code-search');
    if (inp) inp.value = rowData.search_text;
  }

  calculateExitTotals(Boolean(rowData));
  if (isClickEvt) {
    tr.querySelector('.prod-code-search')?.focus();
  }
  return rowId;
}

function onExitProductChange(rowId) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const select = tr.querySelector('.sal-prod-select');
  const selectedOpt = select.options[select.selectedIndex];
  const stockElem = tr.querySelector('.sal-stock-disp');
  const priceUsdInput = tr.querySelector('.sal-price-usd-input');
  const priceBsInput = tr.querySelector('.sal-price-bs-input');
  const tasa = parseFloat(document.getElementById('sal-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();

  if (selectedOpt && selectedOpt.dataset.stock !== undefined) {
    const stock = parseFloat(selectedOpt.dataset.stock);
    stockElem.textContent = `${stock} und`;
    stockElem.style.color = stock <= 0 ? '#dc2626' : '#059669';
    const refPrecio = parseFloat(selectedOpt.dataset.precio || 0);
    const refCost = parseFloat(selectedOpt.dataset.cost || 0);
    const precioFinal = refPrecio > 0 ? refPrecio : (refCost > 0 ? refCost * 1.30 : 0);
    if (priceUsdInput) priceUsdInput.value = precioFinal.toFixed(2);
    if (priceBsInput) priceBsInput.value = (precioFinal * tasa).toFixed(2);
  } else {
    stockElem.textContent = '--';
  }
  validateExitRow(rowId);
}

function onExitPriceInput(rowId, editedCurrency) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const tasa = parseFloat(document.getElementById('sal-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();
  const priceUsdInput = tr.querySelector('.sal-price-usd-input');
  const priceBsInput = tr.querySelector('.sal-price-bs-input');

  if (editedCurrency === 'DIVISA') {
    const valUsd = parseFloat(priceUsdInput?.value || 0);
    if (priceBsInput) priceBsInput.value = (valUsd * tasa).toFixed(2);
  } else {
    const valBs = parseFloat(priceBsInput?.value || 0);
    if (priceUsdInput) priceUsdInput.value = (tasa > 0 ? valBs / tasa : 0).toFixed(2);
  }
  calculateExitTotals(true);
}

function validateExitRow(rowId) {
  const tr = document.getElementById(rowId);
  if (!tr) return;
  const select = tr.querySelector('.sal-prod-select');
  const selectedOpt = select.options[select.selectedIndex];
  const qtyInput = tr.querySelector('.sal-qty-input');
  const stockElem = tr.querySelector('.sal-stock-disp');

  if (selectedOpt && selectedOpt.dataset.stock !== undefined) {
    const stock = parseFloat(selectedOpt.dataset.stock);
    const qty = parseFloat(qtyInput.value || 0);
    if (qty > stock || stock <= 0) {
      qtyInput.style.borderColor = '#dc2626';
      qtyInput.style.background = '#fef2f2';
      qtyInput.title = `BLOQUEO DE KARDEX: Stock físico (${stock} und) insuficiente para despachar ${qty} und.`;
      if (stockElem) stockElem.innerHTML = `<span style="color:#dc2626; font-weight:900;">⛔ ${stock} und (INSUFICIENTE)</span>`;
    } else {
      qtyInput.style.borderColor = '';
      qtyInput.style.background = '';
      qtyInput.title = '';
      if (stockElem) stockElem.innerHTML = `<span style="color:#059669; font-weight:800;">✅ ${stock} und</span>`;
    }
  }
  calculateExitTotals(true);
}

function calculateExitTotals(skipInputSync = false) {
  const tasa = parseFloat(document.getElementById('sal-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo();
  const fechaTasa = document.getElementById('sal-fecha-tasa')?.value || document.getElementById('sal-fecha')?.value || '';
  const modoMoneda = document.getElementById('sal-modo-moneda')?.value || 'BS';
  const fmtBsLocal = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const legendText = `🏛️ Tasa Oficial BCV Aplicable: Bs. ${fmtBsLocal(tasa)} por USD (Fecha: ${fechaTasa || 'Hoy'})`;
  const banner = document.getElementById('sal-bcv-legend-banner');
  if (banner) banner.textContent = legendText;
  const footLegend = document.getElementById('sal-footer-legend');
  if (footLegend) footLegend.textContent = `${legendText}:`;

  let totBaseUsd = 0, totBaseBs = 0, totTotalUsd = 0, totTotalBs = 0;
  const rows = document.querySelectorAll('#tbody-items-salida tr');

  rows.forEach(r => {
    const qty = parseFloat(r.querySelector('.sal-qty-input')?.value || 0);
    const priceUsdInput = r.querySelector('.sal-price-usd-input');
    const priceBsInput = r.querySelector('.sal-price-bs-input');

    let unitUsd = parseFloat(priceUsdInput?.value || 0);
    let unitBs = parseFloat(priceBsInput?.value || 0);

    if (!skipInputSync) {
      if (modoMoneda === 'BS' && unitBs > 0) {
        unitUsd = Number((tasa > 0 ? unitBs / tasa : 0).toFixed(2));
        if (priceUsdInput) priceUsdInput.value = unitUsd.toFixed(2);
      } else if (unitUsd > 0) {
        unitBs = Number((unitUsd * tasa).toFixed(2));
        if (priceBsInput) priceBsInput.value = unitBs.toFixed(2);
      }
    }

    const baseUsd = Number((qty * unitUsd).toFixed(2));
    const baseBs = Number((qty * unitBs).toFixed(2));
    const subtipoSal = String(document.getElementById('sal-subtipo')?.value || 'VENTA').toUpperCase();
    const pctIvaSal = (subtipoSal === 'VENTA' || subtipoSal.includes('RETIRO')) ? 0.16 : 0;
    const ivaUsd = Number((baseUsd * pctIvaSal).toFixed(2));
    const ivaBs = Number((baseBs * pctIvaSal).toFixed(2));
    const totalUsd = Number((baseUsd + ivaUsd).toFixed(2));
    const totalBs = Number((baseBs + ivaBs).toFixed(2));

    const baseCell = r.querySelector('.sal-base-cell');
    const totCell = r.querySelector('.sal-total-cell');
    if (baseCell) baseCell.innerHTML = `Bs. ${fmtBsLocal(baseBs)}<br><span style="color:#64748b;">$${baseUsd.toFixed(2)}</span>`;
    if (totCell) totCell.innerHTML = `Bs. ${fmtBsLocal(totalBs)}<br><span style="color:#be123c;">$${totalUsd.toFixed(2)}</span>`;

    totBaseUsd += baseUsd;
    totBaseBs += baseBs;
    totTotalUsd += totalUsd;
    totTotalBs += totalBs;
  });

  const elBase = document.getElementById('total-salida-base');
  const elTot = document.getElementById('total-salida-total');
  if (elBase) elBase.textContent = `Bs. ${fmtBsLocal(totBaseBs)} ($${totBaseUsd.toFixed(2)})`;
  if (elTot) elTot.textContent = `Bs. ${fmtBsLocal(totTotalBs)} ($${totTotalUsd.toFixed(2)})`;

  evaluarBloqueoCuadreSalida(totTotalBs, totTotalUsd);
}

function removeRow(rowId, callback) {
  const row = document.getElementById(rowId);
  if (row) row.remove();
  if (callback) callback();
}

// 8. Movement Submission Handler (with Real-Time Kardex Stock Lock & Dual-Currency PA SNAT/2026/00093)
async function handleMovementSubmit(event, tipo) {
  event.preventDefault();
  const isEntrada = tipo === 'ENTRADA_COMPRA';

  const fecha = document.getElementById(isEntrada ? 'ent-fecha' : 'sal-fecha').value;
  const fechaFactura = isEntrada ? (document.getElementById('ent-fecha-factura')?.value || fecha) : fecha;
  const doc = document.getElementById(isEntrada ? 'ent-factura' : 'sal-factura').value.trim();
  const nroControl = document.getElementById(isEntrada ? 'ent-control' : 'sal-control')?.value.trim() || '';
  const usuarioResp = document.getElementById(isEntrada ? 'ent-usuario' : 'sal-usuario')?.value.trim() || state.currentUser?.usuario || 'TIENDA_DG67';
  const subtipo = document.getElementById(isEntrada ? 'ent-subtipo' : 'sal-subtipo')?.value || (isEntrada ? 'COMPRA_NACIONAL' : 'VENTA');
  const tasaFactura = parseFloat(document.getElementById(isEntrada ? 'ent-tasa' : 'sal-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo(fechaFactura);
  const tasaAlmacen = getTasaBcvPorFechaOPeriodo(fecha);
  const tasaBcv = isEntrada ? tasaFactura : (parseFloat(document.getElementById('sal-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo(fecha));
  const fechaTasaBcv = document.getElementById(isEntrada ? 'ent-fecha-tasa' : 'sal-fecha-tasa')?.value || fechaFactura;
  const metodoVal = !isEntrada
    ? (document.getElementById('sal-metodo-val')?.value || state.metodoValoracionKardex || 'CPP')
    : (state.metodoValoracionKardex || 'CPP');
  const obs = document.getElementById(isEntrada ? 'ent-obs' : 'sal-obs').value.trim();
  const provId = isEntrada ? document.getElementById('ent-proveedor').value : null;

  const subtipoUp = String(subtipo || '').toUpperCase();
  const esCompraFiscalUI = isEntrada && !subtipoUp.includes('AJUSTE');
  const esVentaFiscalUI = !isEntrada && ['VENTA', 'NORMAL', ''].includes(subtipoUp);

  // CAMPOS OBLIGATORIOS PARA OPERACIONES PRE-LIBRO (antes de llegar a Libro de Compras / Ventas)
  if (!fecha) {
    showToast('Campo obligatorio: seleccione la fecha del movimiento.', 'error');
    document.getElementById(isEntrada ? 'ent-fecha' : 'sal-fecha')?.focus();
    return;
  }
  if (!doc) {
    showToast('Campo obligatorio: ingrese el N° de Factura o Documento.', 'error');
    document.getElementById(isEntrada ? 'ent-factura' : 'sal-factura')?.focus();
    return;
  }
  if (!usuarioResp) {
    showToast('Campo obligatorio: indique el Responsable del registro.', 'error');
    document.getElementById(isEntrada ? 'ent-usuario' : 'sal-usuario')?.focus();
    return;
  }
  if (!(tasaBcv > 0) || !fechaTasaBcv) {
    showToast('Campo obligatorio: indique una Tasa BCV válida mayor a 0 y su fecha.', 'error');
    document.getElementById(isEntrada ? 'ent-tasa' : 'sal-tasa')?.focus();
    return;
  }
  if (esCompraFiscalUI) {
    if (!provId) {
      showToast('Campo obligatorio: seleccione el Proveedor Fiscal antes de registrar la entrada.', 'error');
      document.getElementById('ent-proveedor')?.focus();
      return;
    }
    if (!fechaFactura) {
      showToast('Campo obligatorio: seleccione la Fecha de Emisión de la Factura.', 'error');
      document.getElementById('ent-fecha-factura')?.focus();
      return;
    }
    if (subtipoUp === 'COMPRA_NACIONAL' && !isControlFiscalValidoUI(nroControl)) {
      showToast('Campo obligatorio: ingrese el N° de Control Fiscal SENIAT completo (no dejar vacío ni solo "00-").', 'error');
      document.getElementById('ent-control')?.focus();
      return;
    }
  }
  if (esVentaFiscalUI) {
    if (!nroControl || nroControl.length < 3) {
      showToast('Campo obligatorio: indique el Serial de Máquina Fiscal o N° de Control.', 'error');
      document.getElementById('sal-control')?.focus();
      return;
    }
    if (!obs || obs.length < 3) {
      showToast('Campo obligatorio: indique el Cliente o Motivo de Salida (mínimo 3 caracteres).', 'error');
      document.getElementById('sal-obs')?.focus();
      return;
    }
  }

  const esMovGravado = isEntrada
    ? !subtipoUp.includes('AJUSTE')
    : (subtipoUp === 'VENTA' || subtipoUp.includes('RETIRO'));
  const pctIva = esMovGravado ? 0.16 : 0;

  // Gather items & validate stock in real time for Salidas
  const items = [];
  const rows = document.querySelectorAll(isEntrada ? '#tbody-items-entrada tr' : '#tbody-items-salida tr');
  const stockAcumulado = {};
  let hayPrecioCero = false;

  let filaIdx = 0;
  for (const r of rows) {
    filaIdx++;
    const selEl = r.querySelector(isEntrada ? '.ent-prod-select' : '.sal-prod-select');
    const searchEl = r.querySelector('.prod-code-search');
    let prodId = selEl?.value;
    if (!prodId && searchEl && searchEl.value.trim()) {
      const qExact = searchEl.value.trim().toLowerCase();
      const matchExact = getCatalogoProductosRapido().find(p => String(p.codigo || '').toLowerCase() === qExact);
      if (matchExact) {
        seleccionarProductoEnFila(r.id, isEntrada ? 'ENTRADA' : 'SALIDA', matchExact.producto_id, { preserveValues: true });
        prodId = selEl?.value;
      } else {
        showToast(`Fila #${filaIdx}: seleccione el artículo del buscador predictivo (texto sin seleccionar: "${searchEl.value.trim()}").`, 'error');
        searchEl.focus();
        abrirBuscadorProductoFila(searchEl);
        return;
      }
    }
    const qty = parseFloat(r.querySelector(isEntrada ? '.ent-qty-input' : '.sal-qty-input')?.value || 0);

    if (!prodId || qty <= 0) continue;

    if (!isEntrada) {
      const opt = selEl.options[selEl.selectedIndex];
      const stockDisp = parseFloat(opt?.dataset?.stock || 0);
      const descProd = opt?.dataset?.desc || prodId;
      stockAcumulado[prodId] = (stockAcumulado[prodId] || 0) + qty;
      if (stockAcumulado[prodId] > stockDisp || stockDisp <= 0) {
        showToast(`Stock insuficiente para "${descProd}": disponible ${stockDisp} unds, solicitado ${stockAcumulado[prodId]} unds.`, 'error');
        return;
      }
    }

    const unitUsd = parseFloat(r.querySelector(isEntrada ? '.ent-cost-input' : '.sal-price-usd-input')?.value || 0);
    const unitBs = parseFloat(r.querySelector(isEntrada ? '.ent-cost-bs-input' : '.sal-price-bs-input')?.value || Number((unitUsd * tasaBcv).toFixed(2)));
    if (unitUsd <= 0 && unitBs <= 0) hayPrecioCero = true;

    const baseUsd = Number((qty * unitUsd).toFixed(2));
    const baseBs = Number((qty * unitBs).toFixed(2));
    const ivaUsd = Number((baseUsd * pctIva).toFixed(2));
    const ivaBs = Number((baseBs * pctIva).toFixed(2));

    items.push({
      producto_id: parseInt(prodId, 10),
      cantidad: qty,
      costo_unitario_usd: unitUsd,
      costo_unitario_ves: unitBs,
      costo_unitario_divisa: unitUsd,
      tasa_bcv_operacion: tasaBcv,
      costo_unitario_bs: unitBs,
      precio_unitario_divisa: unitUsd,
      precio_unitario_bs: unitBs,
      base_imponible_divisa: baseUsd,
      base_imponible_bs: baseBs,
      monto_iva_divisa: ivaUsd,
      monto_iva_bs: ivaBs,
      total_linea_divisa: Number((baseUsd + ivaUsd).toFixed(2)),
      total_linea_bs: Number((baseBs + ivaBs).toFixed(2))
    });
  }

  if (items.length === 0) {
    showToast('Debe agregar al menos un artículo válido con cantidad mayor a 0.', 'error');
    return;
  }

  if ((esCompraFiscalUI && subtipoUp !== 'NOTA_RECEPCION' && hayPrecioCero) || (esVentaFiscalUI && hayPrecioCero)) {
    showToast('Campo obligatorio: todos los artículos de una factura fiscal deben tener costo/precio unitario mayor a 0,00.', 'error');
    return;
  }

  // BLOQUEO ESTRICTO DE CONTINUACIÓN CONTRA LIBRO DE COMPRAS / LIBRO DE VENTAS (tolerancia <= Bs. 0,99)
  const sumaTotalBsMov = Number(items.reduce((acc, it) => acc + Number(it.total_linea_bs || 0), 0).toFixed(2));
  const sumaTotalUsdMov = Number(items.reduce((acc, it) => acc + Number(it.total_linea_divisa || 0), 0).toFixed(2));
  const sumaBaseBsMov = Number(items.reduce((acc, it) => acc + Number(it.base_imponible_bs || 0), 0).toFixed(2));
  if (isEntrada && compraFiscalVinculada) {
    const checkEnt = evaluarBloqueoCuadreEntrada(sumaTotalBsMov, sumaTotalUsdMov, sumaBaseBsMov);
    if (checkEnt.bloqueado) {
      document.getElementById('cuadre-fiscal-entrada-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(`⛔ Bloqueado por descuadre contra Libro de Compras (Diferencia: ${checkEnt.diffBs > 0 ? '+' : '-'}Bs. ${Math.abs(checkEnt.diffBs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}). Debe cuadrar dentro de ±Bs. 0,99.`, 'error');
      return;
    }
  }
  if (!isEntrada && esVentaFiscalUI && ventaFiscalVinculada) {
    const checkSal = evaluarBloqueoCuadreSalida(sumaTotalBsMov, sumaTotalUsdMov);
    if (checkSal.bloqueado) {
      document.getElementById('cuadre-fiscal-salida-box')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      showToast(`⛔ Bloqueado por descuadre contra Libro de Ventas (Diferencia: ${checkSal.diffBs > 0 ? '+' : '-'}Bs. ${Math.abs(checkSal.diffBs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}). Cuadre dentro de ±Bs. 0,99.`, 'error');
      return;
    }
  }

  const tipoFinal = (subtipo.includes('AJUSTE')) ? 'AJUSTE' : tipo;
  const libroComprasId = isEntrada ? (document.getElementById('ent-libro-compra-id')?.value || null) : null;
  const libroVentasId = !isEntrada ? (document.getElementById('sal-libro-ventas-id')?.value || null) : null;
  const borradorIdActivo = document.getElementById(isEntrada ? 'ent-borrador-id' : 'sal-borrador-id')?.value || null;

  const payload = {
    tipo: tipoFinal,
    subtipo,
    fecha,
    fecha_factura: fechaFactura,
    tasa_bcv: isEntrada ? tasaFactura : tasaBcv,
    tasa_bcv_factura: tasaFactura,
    fecha_tasa_bcv: fechaTasaBcv,
    numero_documento: doc,
    nro_control: nroControl,
    usuario_responsable: usuarioResp,
    moneda_operacion: (document.getElementById(isEntrada ? 'ent-modo-moneda' : 'sal-modo-moneda')?.value === 'BS' ? 'BS' : 'USD'),
    metodo_valoracion: metodoVal,
    proveedor_id: provId ? parseInt(provId, 10) : null,
    libro_compras_id: libroComprasId ? parseInt(libroComprasId, 10) : null,
    libro_ventas_id: libroVentasId ? parseInt(libroVentasId, 10) : null,
    borrador_id: borradorIdActivo ? parseInt(borradorIdActivo, 10) : null,
    observaciones: obs,
    items
  };

  const submitBtn = document.getElementById(isEntrada ? 'btn-submit-entrada' : 'btn-submit-salida');
  const submitOriginalHtml = submitBtn ? submitBtn.innerHTML : '';
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Guardando...';
  }

  try {
    const res = await fetch('/api/movimientos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al guardar');

    if (data.conciliacion) {
      if (data.conciliacion.estatus === 'CONCILIADO') {
        showToast('Movimiento registrado y conciliado exitosamente.', 'success');
      } else if (data.conciliacion.faltantes_cant > 0) {
        showToast(`Factura registrada. Faltan ${data.conciliacion.faltantes_cant} facturas para cerrar el Reporte Z (${data.conciliacion.faltantes_lista.join(', ')}).`, 'info');
      } else {
        showToast(data.message || 'Movimiento registrado con éxito.', 'success');
      }
    } else {
      showToast(data.message || 'Movimiento registrado con éxito.', 'success');
    }

    // Refresh Live Data en segundo plano (incluyendo catálogo completo actualizado)
    await ensureCatalogProducts(true);

    // Reset Form para permitir carga continua en tienda (1 sola fila limpia)
    resetForm(isEntrada ? 'form-entrada' : 'form-salida', true);

    await Promise.all([
      loadDashboard(),
      loadProducts(),
      (!isOperadorTiendaRol() && typeof loadCruceDobleVia === 'function') ? loadCruceDobleVia(cruceActivoPeriodo) : Promise.resolve(),
      cargarBorradoresMovimiento(isEntrada ? 'ENTRADA_COMPRA' : 'SALIDA_VENTA').then(() => (isEntrada ? cargarPanelCruceEntradas() : cargarPanelCruceSalidas()))
    ]);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (submitBtn) {
      submitBtn.innerHTML = submitOriginalHtml || (isEntrada ? 'Registrar Entrada en Almacén' : 'Registrar Venta / Salida');
      if (isEntrada) calculateEntryTotals(true);
      else calculateExitTotals(true);
    }
  }
}

function resetForm(formId, addInitialRow = true) {
  const form = document.getElementById(formId);
  if (!form) return;
  form.reset();
  const today = getHoyLocalISO();
  form.querySelectorAll('input[type="date"]').forEach(di => {
    di.value = today;
  });

  const currentRateStr = (getTasaBcvPorFechaOPeriodo() || 889.58).toFixed(4);
  const respUsuario = state.currentUser?.usuario || 'TIENDA_DG67';

  if (formId === 'form-entrada') {
    const hiddenLc = document.getElementById('ent-libro-compra-id');
    if (hiddenLc) hiddenLc.value = '';
    const hiddenBorEnt = document.getElementById('ent-borrador-id');
    if (hiddenBorEnt) hiddenBorEnt.value = '';
    const bannerBorEnt = document.getElementById('banner-borrador-entrada-activo');
    if (bannerBorEnt) bannerBorEnt.style.display = 'none';
    compraFiscalVinculada = null;
    const bannerLc = document.getElementById('banner-entrada-vinculada-lc');
    if (bannerLc) bannerLc.style.display = 'none';
    const selProv = document.getElementById('ent-proveedor');
    if (selProv) selProv.required = true;

    document.getElementById('tbody-items-entrada').innerHTML = '';
    const alertEnt = document.getElementById('alerta-duplicado-entrada');
    if (alertEnt) alertEnt.style.display = 'none';
    const inputDoc = document.getElementById('ent-factura');
    if (inputDoc) {
      inputDoc.style.borderColor = '';
      inputDoc.style.backgroundColor = '';
    }
    const submitBtn = document.getElementById('btn-submit-entrada');
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.style.opacity = '1';
      submitBtn.style.cursor = 'pointer';
    }
    if (document.getElementById('ent-control')) document.getElementById('ent-control').value = '00-';
    if (document.getElementById('ent-fecha-factura')) document.getElementById('ent-fecha-factura').value = today;
    if (document.getElementById('ent-fecha')) document.getElementById('ent-fecha').value = today;
    if (document.getElementById('ent-fecha-tasa')) document.getElementById('ent-fecha-tasa').value = today;
    if (document.getElementById('ent-tasa')) document.getElementById('ent-tasa').value = currentRateStr;
    if (document.getElementById('ent-modo-moneda')) document.getElementById('ent-modo-moneda').value = 'BS';
    if (document.getElementById('ent-usuario')) document.getElementById('ent-usuario').value = respUsuario;
    if (addInitialRow) addEntryRow();
    else calculateEntryTotals();
    renderPanelBorradores('ENTRADA_COMPRA');
  } else if (formId === 'form-salida') {
    const hiddenZ = document.getElementById('sal-libro-ventas-id');
    if (hiddenZ) hiddenZ.value = '';
    const hiddenBorSal = document.getElementById('sal-borrador-id');
    if (hiddenBorSal) hiddenBorSal.value = '';
    const bannerBorSal = document.getElementById('banner-borrador-salida-activo');
    if (bannerBorSal) bannerBorSal.style.display = 'none';
    ventaFiscalVinculada = null;
    const bannerZ = document.getElementById('banner-salida-vinculada-z');
    if (bannerZ) bannerZ.style.display = 'none';

    document.getElementById('tbody-items-salida').innerHTML = '';
    if (document.getElementById('sal-control')) document.getElementById('sal-control').value = 'Z0A0000176';
    if (document.getElementById('sal-fecha')) document.getElementById('sal-fecha').value = today;
    if (document.getElementById('sal-fecha-tasa')) document.getElementById('sal-fecha-tasa').value = today;
    if (document.getElementById('sal-tasa')) document.getElementById('sal-tasa').value = currentRateStr;
    if (document.getElementById('sal-modo-moneda')) document.getElementById('sal-modo-moneda').value = 'BS';
    if (document.getElementById('sal-usuario')) document.getElementById('sal-usuario').value = respUsuario;
    if (addInitialRow) addExitRow();
    else calculateExitTotals();
    renderPanelBorradores('SALIDA_VENTA');
  }
}

// 9. Kardex Ledger Viewer (Costo Promedio Ponderado / PEPS Art. 177 RISLR)
async function viewKardex(codigo) {
  switchTab('tab-kardex');
  document.getElementById('kardex-search-input').value = codigo;
  executeKardexSearch(codigo);
}

let currentKardexData = null;

function formatSubtipoBadge(tipo, subtipo) {
  const sub = String(subtipo || tipo || '').toUpperCase();
  if (sub === 'INVENTARIO_INICIAL') return `<span class="badge-status badge-suficiente">🏁 Inv. Inicial</span>`;
  if (sub.includes('COMPRA') || sub.includes('RECEPCION') || sub.includes('DEVOLUCION')) return `<span class="badge-status badge-suficiente">📥 ${sub.replace(/_/g, ' ')}</span>`;
  if (sub.includes('POSITIVO')) return `<span class="badge-status badge-suficiente">⚖️ Ajuste Sobrante</span>`;
  if (sub === 'VENTA') return `<span class="badge-status badge-solicitar">📤 Venta Fiscal</span>`;
  if (sub.includes('AUTOCONSUMO')) return `<span class="badge-status" style="background:#fef3c7;color:#92400e;">🔧 Autoconsumo</span>`;
  if (sub.includes('RETIRO')) return `<span class="badge-status" style="background:#f1f5f9;color:#0f172a;border:1px solid #cbd5e1;">👤 Retiro Socios</span>`;
  if (sub.includes('MUESTRA')) return `<span class="badge-status" style="background:#e0f2fe;color:#0369a1;">🎁 Muestra</span>`;
  if (sub.includes('MERMA') || sub.includes('DANO')) return `<span class="badge-status badge-solicitar">⚠️ Merma / Daño</span>`;
  return `<span class="badge-status badge-solicitar">⚖️ ${sub.replace(/_/g, ' ')}</span>`;
}

async function executeKardexSearch(codeOverride) {
  let rawQuery = (codeOverride || document.getElementById('kardex-search-input')?.value || '').trim();
  if (!rawQuery) return;

  // Búsqueda inteligente sobre catálogo completo: si no coincide exacto por código, buscar por coincidencia en código o descripción
  const catKardex = (Array.isArray(state.catalogProducts) && state.catalogProducts.length > 0) ? state.catalogProducts : state.products;
  if (Array.isArray(catKardex) && catKardex.length > 0) {
    const exactMatch = catKardex.find(p => String(p.codigo || '').toUpperCase() === rawQuery.toUpperCase());
    if (!exactMatch) {
      const qLow = rawQuery.toLowerCase();
      const byDesc = catKardex.find(p =>
        String(p.codigo || '').toLowerCase().includes(qLow) ||
        String(p.descripcion || '').toLowerCase().includes(qLow)
      );
      if (byDesc) {
        rawQuery = byDesc.codigo;
        const inputEl = document.getElementById('kardex-search-input');
        if (inputEl) inputEl.value = byDesc.codigo;
      }
    }
  }

  const metodo = document.getElementById('kardex-metodo-select')?.value || state.metodoValoracionKardex || 'CPP';

  try {
    const res = await fetch(`/api/kardex/${encodeURIComponent(rawQuery)}?metodo=${encodeURIComponent(metodo)}`);
    const data = await res.json();

    if (!res.ok) throw new Error(data.error || 'Producto no encontrado');
    currentKardexData = data;

    // Header Card
    document.getElementById('kardex-product-info').style.display = 'flex';
    document.getElementById('kardex-table-container').style.display = 'block';

    const cppVes = Number(data.producto.cpp_actual_ves || (data.producto.costo_referencial_usd * 68.50));
    const cppUsd = Number(data.producto.cpp_actual_usd || data.producto.costo_referencial_usd || 0);

    document.getElementById('kardex-code').textContent = data.producto.codigo;
    document.getElementById('kardex-desc').textContent = data.producto.descripcion;
    document.getElementById('kardex-cat').textContent = `Categoría: ${data.producto.categoria}`;
    document.getElementById('kardex-alm').textContent = `Almacén: ${data.producto.almacen}`;
    document.getElementById('kardex-und').textContent = `Unidad: ${data.producto.unidad_medida}`;
    const metodoBadge = document.getElementById('kardex-metodo-badge');
    if (metodoBadge) {
      metodoBadge.textContent = data.producto.metodo_valoracion === 'PEPS' ? 'Método: PEPS / FIFO' : 'Método: Costo Promedio Ponderado (CPP)';
    }
    document.getElementById('kardex-stock').textContent = `${data.producto.stock_actual} ${data.producto.unidad_medida}`;
    document.getElementById('kardex-cost').textContent = `Bs. ${cppVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })} ($${cppUsd.toFixed(2)})`;

    const isLow = data.producto.estado_stock === 'SOLICITAR MATERIAL';
    const statusElem = document.getElementById('kardex-status');
    statusElem.textContent = isLow ? '⚠️ Solicitar Material' : '✅ Hay Suficiente';
    statusElem.style.color = isLow ? '#fb7185' : '#34d399';

    // Ledger Table (12 Columns including Costo Divisa, Tasa BCV Operacion, Costo Unit Bs, Valor Saldo Bs/$)
    const tbody = document.getElementById('tbody-kardex');
    if (data.historial.length === 0) {
      tbody.innerHTML = `<tr><td colspan="12" class="text-center">Sin movimientos registrados</td></tr>`;
      return;
    }

    tbody.innerHTML = data.historial.map(h => {
      const typeBadge = formatSubtipoBadge(h.tipo, h.subtipo);
      const costoDiv = Number(h.costo_unitario_divisa || h.costo_unitario_usd || 0);
      const tasaOp = Number(h.tasa_bcv_operacion || h.tasa_bcv || 68.50);
      const costoUnitBs = Number(h.costo_unitario_bs || h.cpp_resultante_ves || 0);
      const valSaldoVes = Number(h.valor_saldo_ves || 0);
      const valSaldoUsd = Number(h.valor_saldo_usd || 0);

      return `
        <tr>
          <td class="font-mono">${h.fecha}</td>
          <td>${typeBadge}</td>
          <td class="font-mono font-bold" style="color:var(--ucg-navy);">${h.numero_documento}</td>
          <td class="font-mono" style="font-size:0.76rem;">${h.nro_control || '-'}</td>
          <td>
            <div style="font-weight:600;">${h.tercero}</div>
            <div style="font-size:0.7rem; color:#64748b;">👤 ${h.usuario_responsable || 'ADMIN'}</div>
          </td>
          <td class="text-right font-mono font-bold" style="color: ${h.entrada > 0 ? '#059669' : ''}">${h.entrada > 0 ? '+' + h.entrada : '-'}</td>
          <td class="text-right font-mono font-bold" style="color: ${h.salida > 0 ? '#e11d48' : ''}">${h.salida > 0 ? '-' + h.salida : '-'}</td>
          <td class="text-right font-mono font-bold" style="color: var(--ucg-navy);">${h.saldo}</td>
          <td class="text-right font-mono font-bold">Bs. ${costoUnitBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
          <td class="text-right font-mono" style="font-size:0.76rem; color:#475569;">Bs. ${tasaOp.toFixed(2)}</td>
          <td class="text-right font-mono" style="color:#0369a1; font-weight:700;">$${costoDiv.toFixed(2)}</td>
          <td class="text-right font-mono font-bold" style="color: var(--ucg-navy);">
            <div>Bs. ${valSaldoVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.72rem; color:#059669;">($${valSaldoUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>
          </td>
        </tr>
      `;
    }).join('');

  } catch (err) {
    showToast(err.message, 'error');
  }
}

function imprimirKardexProducto() {
  if (!currentKardexData || !currentKardexData.producto) {
    showToast('Primero consulta un repuesto por su código para imprimir su Ficha Kardex.', 'error');
    return;
  }

  const p = currentKardexData.producto;
  const hist = currentKardexData.historial || [];
  const tasaActual = Number(getTasaBcvPorFechaOPeriodo() || 889.58);
  const cppUsd = Number(p.cpp_actual_usd || p.costo_referencial_usd || 0);
  const cppVes = Number(p.cpp_actual_ves || (cppUsd * tasaActual));
  const valorTotalVes = Number(p.valor_total_ves ?? p.valor_total_bs ?? (Number(p.stock_actual || 0) * cppVes));
  const valorTotalUsd = Number(p.valor_total_usd ?? (Number(p.stock_actual || 0) * cppUsd));
  const metodoLabel = p.metodo_valoracion === 'PEPS' ? 'PEPS / FIFO (PRIMERAS ENTRADAS, PRIMERAS SALIDAS)' : 'COSTO PROMEDIO PONDERADO (CPP)';

  const fmtBs = (v) => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const rowsHtml = hist.map((h, i) => {
    const isEnt = h.entrada > 0;
    const isSal = h.salida > 0;
    const costoDiv = Number(h.costo_unitario_divisa || h.costo_unitario_usd || 0);
    const tasaOp = Number(h.tasa_bcv_operacion || h.tasa_bcv || tasaActual);
    return `
      <tr>
        <td style="text-align:center;">${i + 1}</td>
        <td style="text-align:center; font-family:monospace;">${h.fecha}</td>
        <td style="font-weight:700; font-size:7.5px;">${(h.subtipo || h.tipo || '').replace(/_/g, ' ')}</td>
        <td style="font-family:monospace; font-weight:700;">${h.numero_documento || '-'}</td>
        <td style="font-family:monospace; font-size:7.5px;">${h.nro_control || '-'}</td>
        <td>${h.tercero || '-'}</td>
        <td style="text-align:right; font-family:monospace;">$${costoDiv.toFixed(2)}</td>
        <td style="text-align:right; font-family:monospace;">${fmtBs(tasaOp)}</td>
        <!-- Entradas -->
        <td style="text-align:right; font-family:monospace; font-weight:700; color:#065f46;">${isEnt ? '+' + h.entrada : '0'}</td>
        <td style="text-align:right; font-family:monospace;">${isEnt ? fmtBs(h.monto_operacion_ves) : '0,00'}</td>
        <!-- Salidas -->
        <td style="text-align:right; font-family:monospace; font-weight:700; color:#9f1239;">${isSal ? '-' + h.salida : '0'}</td>
        <td style="text-align:right; font-family:monospace;">${isSal ? fmtBs(h.monto_operacion_ves) : '0,00'}</td>
        <!-- Saldo -->
        <td style="text-align:right; font-family:monospace; font-weight:800; color:#000080;">${h.saldo}</td>
        <td style="text-align:right; font-family:monospace;">${fmtBs(h.cpp_resultante_ves)}</td>
        <td style="text-align:right; font-family:monospace; font-weight:800; color:#000080;">${fmtBs(h.valor_saldo_ves)} ($${Number(h.valor_saldo_usd || 0).toFixed(2)})</td>
      </tr>
    `;
  }).join('');

  const printHtml = `
    <div class="print-preview-container seniat-official-doc">
      <div class="print-preview-header seniat-official-header">
        <div style="border-right: 1px solid #cbd5e1; padding-right: 10px; font-size: 8.5px;">
          <div style="font-weight:900; color:#000080;">INVERSIONES DG 67, C.A.</div>
          <div style="font-family:monospace; color:#334155;">RIF: J-50700865-7</div>
          <div style="color:#64748b;">Control Auxiliar de Almacén</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 9px; font-weight: 800; color: #334155;">REPÚBLICA BOLIVARIANA DE VENEZUELA • SENIAT • PA SNAT/2026/00093</div>
          <div style="font-size: 13px; font-weight: 900; color: #000080; margin: 2px 0;">TARJETA MAYOR AUXILIAR DE INVENTARIO BIMONETARIA (KARDEX ART. 177 RISLR)</div>
          <div style="font-size: 9px; font-weight: 800;">CONTRIBUYENTE: INVERSIONES DG 67, C.A. • RIF: J-50700865-7 • MÉTODO: ${metodoLabel}</div>
        </div>
        <div style="text-align: right; font-size: 8.5px; border-left: 1px solid #cbd5e1; padding-left: 10px;">
          <div style="font-weight:900; color:#000080;">CÓDIGO: ${p.codigo}</div>
          <div>Almacén: <strong>${p.almacen}</strong></div>
          <div>Fecha: ${new Date().toLocaleDateString('es-VE')}</div>
        </div>
      </div>

      <table class="seniat-f30-header-grid">
        <tr>
          <td><strong>CÓDIGO REPUESTO:</strong> <span style="font-family:monospace; color:#000080; font-weight:900;">${p.codigo}</span></td>
          <td colspan="2"><strong>DESCRIPCIÓN DE LA MERCANCÍA:</strong> ${p.descripcion}</td>
          <td><strong>CATEGORÍA:</strong> ${p.categoria}</td>
        </tr>
        <tr>
          <td><strong>UNIDAD DE MEDIDA:</strong> ${p.unidad_medida}</td>
          <td><strong>COSTO UNITARIO ACTUAL:</strong> Bs. ${fmtBs(cppVes)} ($${cppUsd.toFixed(2)})</td>
          <td><strong>EXISTENCIA ACTUAL:</strong> <strong style="color:#0f172a;">${p.stock_actual} ${p.unidad_medida}</strong></td>
          <td><strong>VALOR TOTAL EN LIBROS:</strong> <strong style="color:#0f172a;">Bs. ${fmtBs(valorTotalVes)} ($${valorTotalUsd.toFixed(2)})</strong></td>
        </tr>
      </table>

      <table class="print-preview-table seniat-grid-table">
        <thead>
          <tr class="seniat-group-header">
            <th colspan="6">TRAZABILIDAD DEL DOCUMENTO FUENTE (ART. 177 RISLR)</th>
            <th colspan="2" style="background:#0B2447 !important; color:#fff;">DOBLE EXPRESIÓN BCV</th>
            <th colspan="2" style="background:#065f46 !important;">ENTRADAS (COMPRAS)</th>
            <th colspan="2" style="background:#9f1239 !important;">SALIDAS TIPIFICADAS</th>
            <th colspan="3" style="background:#000080 !important;">SALDO VALORADO (${p.metodo_valoracion || 'CPP'})</th>
          </tr>
          <tr>
            <th>#</th>
            <th>FECHA</th>
            <th>TIPIFICACIÓN</th>
            <th>DOC. FUENTE</th>
            <th>N° CONTROL</th>
            <th>PROVEEDOR / TERCERO</th>
            <th>COSTO ($)</th>
            <th>TASA BCV</th>
            <th>CANT.</th>
            <th>COSTO (BS)</th>
            <th>CANT.</th>
            <th>COSTO (BS)</th>
            <th>SALDO UND</th>
            <th>COSTO UNIT. (BS)</th>
            <th>VALOR SALDO (BS / $)</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
      </table>

      <div class="print-footer-signatures seniat-3-signatures">
        <div>
          <div class="sig-line">RESPONSABLE DE ALMACÉN</div>
          <div style="font-size: 8px; color:#475569;">Control Físico y Soportes</div>
        </div>
        <div>
          <div class="sig-line">CONTADOR PÚBLICO COLEGIADO</div>
          <div style="font-size: 8px; color:#475569;">Revisión Contable • C.P.C. N° ____________</div>
        </div>
        <div>
          <div class="sig-line">INVERSIONES DG 67, C.A.</div>
          <div style="font-size: 8px; color:#475569;">Representante Legal • RIF J-50700865-7</div>
        </div>
      </div>
    </div>
  `;

  abrirModalImpresionFiscal(`Ficha Kardex Oficial Bimonetaria Art. 177 RISLR - Repuesto ${p.codigo}`, printHtml);
}

// 10. Historical Movements Table (Zero Orphan Movements - Full Traceability)
async function loadMovements() {
  try {
    const q = document.getElementById('mov-search')?.value.trim() || '';
    const tipo = document.getElementById('mov-filter-tipo')?.value || 'TODOS';
    const desde = document.getElementById('mov-filter-desde')?.value || '';
    const hasta = document.getElementById('mov-filter-hasta')?.value || '';

    const params = new URLSearchParams();
    if (q) params.append('q', q);
    if (tipo !== 'TODOS') params.append('tipo', tipo);
    if (desde) params.append('desde', desde);
    if (hasta) params.append('hasta', hasta);

    const res = await fetch(`/api/movimientos?${params.toString()}`);
    const movements = await res.json();

    const tbody = document.getElementById('tbody-movimientos');
    if (!tbody) return;

    if (movements.length === 0) {
      tbody.innerHTML = `<tr><td colspan="9" class="text-center">No se encontraron movimientos con los filtros seleccionados</td></tr>`;
      return;
    }

    tbody.innerHTML = movements.map(m => {
      const typeBadge = formatSubtipoBadge(m.tipo, m.subtipo);
      const totVes = Number(m.total_ves || 0);
      const totUsd = Number(m.total_usd || 0);

      return `
        <tr>
          <td class="font-mono">${m.fecha}</td>
          <td>${typeBadge}</td>
          <td class="font-mono font-bold" style="color:var(--ucg-navy);">${m.numero_documento}</td>
          <td class="font-mono" style="font-size:0.76rem;">${m.nro_control || '-'}</td>
          <td>${m.proveedor_nombre}</td>
          <td style="font-size:0.75rem; color:#334155; font-weight:600;">👤 ${m.usuario_responsable || 'ADMIN_SISTEMA'}</td>
          <td class="text-right font-mono font-bold">${m.total_unidades} (${m.total_items} ít.)</td>
          <td class="text-right font-mono font-bold" style="color:var(--ucg-navy);">
            <div>Bs. ${totVes.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.72rem; color:#059669;">($${totUsd.toFixed(2)} • Tasa ${Number(m.tasa_bcv || 68.50).toFixed(2)})</div>
          </td>
          <td class="text-center">
            <button class="btn btn-sm btn-secondary" onclick="viewMovementDetail(${m.id})">Ver Soporte</button>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading movements:', err);
  }
}

let currentMovDetailData = null;

// 11. Movement Detail Modal (with Full Traceability & Dual Currency PA SNAT/2026/00093)
async function viewMovementDetail(id) {
  const modal = document.getElementById('modal-mov-detail');
  const modalBody = document.getElementById('modal-mov-body');
  const modalTitle = document.getElementById('modal-mov-title');
  currentMovDetailData = null;

  modal.style.display = 'flex';
  modalBody.innerHTML = `<div class="loading-spinner">Cargando comprobante bimonetario y soportes...</div>`;

  try {
    const res = await fetch(`/api/movimientos/${id}`);
    const data = await res.json();
    currentMovDetailData = data;
    const h = data.header;

    modalTitle.textContent = `Comprobante Bimonetario #${h.id} • ${h.numero_documento} (${h.fecha})`;

    let sumBaseBs = 0, sumBaseDiv = 0, sumIvaBs = 0, sumIvaDiv = 0, sumTotBs = 0, sumTotDiv = 0;

    const itemsList = Array.isArray(data.items) ? data.items : (Array.isArray(data.detalles) ? data.detalles : []);
    const esGravadoDoc = h.tipo === 'ENTRADA_COMPRA' || h.tipo === 'SALIDA_VENTA';

    const rowsHtml = itemsList.map(it => {
      const pUnitBs = Number(it.precio_unitario_bs || it.costo_unitario_bs || it.costo_ves_efectivo || 0);
      const pUnitDiv = Number(it.precio_unitario_divisa || it.costo_unitario_divisa || it.costo_unitario_usd || 0);
      const baseBs = Number(it.base_imponible_bs || it.subtotal_ves || (Number(it.cantidad || 0) * pUnitBs) || 0);
      const baseDiv = Number(it.base_imponible_divisa || it.subtotal_usd || (Number(it.cantidad || 0) * pUnitDiv) || 0);
      const ivaBs = it.monto_iva_bs !== undefined && it.monto_iva_bs !== null ? Number(it.monto_iva_bs) : (esGravadoDoc ? Number((baseBs * 0.16).toFixed(2)) : 0);
      const ivaDiv = it.monto_iva_divisa !== undefined && it.monto_iva_divisa !== null ? Number(it.monto_iva_divisa) : (esGravadoDoc ? Number((baseDiv * 0.16).toFixed(2)) : 0);
      const totBs = Number(it.total_linea_bs || (baseBs + ivaBs));
      const totDiv = Number(it.total_linea_divisa || (baseDiv + ivaDiv));

      sumBaseBs += baseBs; sumBaseDiv += baseDiv;
      sumIvaBs += ivaBs; sumIvaDiv += ivaDiv;
      sumTotBs += totBs; sumTotDiv += totDiv;

      return `
        <tr>
          <td><span class="badge-code">${it.codigo}</span></td>
          <td>${it.descripcion}</td>
          <td class="text-right font-mono font-bold">${it.cantidad} ${it.unidad_medida}</td>
          <td class="text-right font-mono">
            <div>Bs. ${pUnitBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.72rem; color:#0369a1;">($${pUnitDiv.toFixed(2)})</div>
          </td>
          <td class="text-right font-mono">
            <div>Bs. ${baseBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.72rem; color:#0369a1;">($${baseDiv.toFixed(2)})</div>
          </td>
          <td class="text-right font-mono">
            <div>Bs. ${ivaBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.72rem; color:#64748b;">($${ivaDiv.toFixed(2)})</div>
          </td>
          <td class="text-right font-mono font-bold" style="color:var(--ucg-navy);">
            <div>Bs. ${totBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.72rem; color:#059669;">($${totDiv.toFixed(2)})</div>
          </td>
        </tr>
      `;
    }).join('');

    const leyendaBcv = h.leyenda_tasa_bcv || `Tasa Oficial BCV Aplicable: Bs. ${Number(h.tasa_bcv || 68.50).toLocaleString('es-VE', { minimumFractionDigits: 2 })} por ${h.moneda_operacion || 'USD'} (Fecha Tasa: ${h.fecha_tasa_bcv || h.fecha})`;

    modalBody.innerHTML = `
      <div style="margin-bottom: 12px; padding: 10px 14px; background: #0B2447; color: #FFFFFF; border-left: 4px solid #19A7CE; border-radius: 6px; font-size: 0.84rem; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
        <div><strong>💱 DOBLE EXPRESIÓN MONETARIA SENIAT:</strong> ${leyendaBcv}</div>
        <span class="badge" style="background:#19A7CE; color:#0B2447; font-weight:800;">Método: ${h.metodo_valoracion || 'CPP'}</span>
      </div>
      <div class="grid-3-auto" style="margin-bottom: 14px; padding: 10px 14px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; font-size: 0.82rem;">
        <div><strong>Tipificación Art. 177:</strong> ${(h.subtipo || h.tipo || '').replace(/_/g, ' ')}</div>
        <div><strong>Documento Fuente:</strong> <span class="font-mono font-bold" style="color:var(--ucg-navy);">${h.numero_documento}</span></div>
        <div><strong>N° Control Fiscal:</strong> <span class="font-mono">${h.nro_control || '-'}</span></div>
        <div><strong>Proveedor / Tercero:</strong> ${h.proveedor_nombre} (${h.proveedor_rif})</div>
        <div><strong>Usuario Responsable:</strong> 👤 ${h.usuario_responsable || 'ADMIN_SISTEMA'}</div>
        <div><strong>Tasa BCV Operación:</strong> Bs. ${Number(h.tasa_bcv || 68.50).toFixed(2)} / ${h.moneda_operacion || 'USD'}</div>
        <div class="grid-span-all"><strong>Observaciones / Soporte Legal:</strong> ${h.observaciones || 'Registro auditado conforme al Art. 177 RISLR y PA SNAT/2026/00093'}</div>
      </div>
      <div class="table-responsive">
      <table class="data-table">
        <thead>
          <tr>
            <th>CÓDIGO</th>
            <th>DESCRIPCIÓN</th>
            <th class="text-right">CANTIDAD</th>
            <th class="text-right">PRECIO / COSTO UNIT. (BS / $)</th>
            <th class="text-right">BASE IMPONIBLE (BS / $)</th>
            <th class="text-right">IVA 16% (BS / $)</th>
            <th class="text-right">TOTAL LÍNEA (BS / $)</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:800; border-top:2px solid #0B2447;">
            <td colspan="4" class="text-right">TOTALES DEL DOCUMENTO (DOBLE EXPRESIÓN MONETARIA):</td>
            <td class="text-right font-mono">Bs. ${sumBaseBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })} ($${sumBaseDiv.toFixed(2)})</td>
            <td class="text-right font-mono">Bs. ${sumIvaBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })} ($${sumIvaDiv.toFixed(2)})</td>
            <td class="text-right font-mono" style="color:#0B2447;">Bs. ${sumTotBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })} ($${sumTotDiv.toFixed(2)})</td>
          </tr>
        </tfoot>
      </table>
      </div>
      <div style="margin-top: 10px; font-size: 0.78rem; color: #334155; text-align: right; font-weight: 700;">
        📌 ${leyendaBcv}
      </div>
    `;
  } catch (err) {
    modalBody.innerHTML = `<div style="color: #fb7185; padding: 20px;">Error al cargar detalles: ${err.message}</div>`;
  }
}

let modalLastFocusedEl = null;

function abrirModalImpresionFiscal(titulo, printHtml) {
  const titleEl = document.getElementById('modal-print-title');
  const bodyEl = document.getElementById('modal-print-body');
  if (titleEl && titulo) titleEl.textContent = titulo;
  if (bodyEl) bodyEl.innerHTML = printHtml || '';
  openModal('modal-impresion-fiscal');
}
window.abrirModalImpresionFiscal = abrirModalImpresionFiscal;

function openModal(modalId) {
  const modal = document.getElementById(modalId);
  if (!modal) return;
  modalLastFocusedEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  modal.style.display = 'flex';
  modal.classList.add('is-open');
  document.body.classList.add('modal-scroll-lock');
  if (modalId === 'modal-impresion-fiscal') {
    document.body.classList.add('print-modal-impresion');
    document.body.classList.remove('print-modal-acta');
  } else if (modalId === 'modal-acta-oficial') {
    document.body.classList.add('print-modal-acta');
    document.body.classList.remove('print-modal-impresion');
  }
}
window.openModal = openModal;

function closeModal(modalId) {
  const modal = document.getElementById(modalId);
  if (modal) {
    modal.style.display = 'none';
    modal.classList.remove('is-open');
  }

  if (modalId === 'modal-impresion-fiscal') {
    document.body.classList.remove('print-modal-impresion');
  } else if (modalId === 'modal-acta-oficial') {
    document.body.classList.remove('print-modal-acta');
  }

  const anyModalOpen = Array.from(document.querySelectorAll('.modal-overlay'))
    .some(m => window.getComputedStyle(m).display !== 'none');
  if (!anyModalOpen) {
    document.body.classList.remove('modal-scroll-lock');
  }

  if (modalLastFocusedEl && typeof modalLastFocusedEl.focus === 'function' && document.body.contains(modalLastFocusedEl)) {
    try { modalLastFocusedEl.focus({ preventScroll: true }); } catch (e) {}
    modalLastFocusedEl = null;
  }

  if (modalId === 'modal-tasa-bcv-dia') {
    state.modalBcvAbierto = false;
  }

  if (modalId === 'modal-nueva-compra') {
    const alertBox = document.getElementById('alerta-duplicado-compra');
    if (alertBox) alertBox.style.display = 'none';
    const inputFact = document.getElementById('m-comp-factura');
    if (inputFact) {
      inputFact.style.borderColor = '';
      inputFact.style.backgroundColor = '';
    }
    const btnSave = document.getElementById('btn-save-compra');
    if (btnSave) {
      btnSave.disabled = false;
      btnSave.textContent = 'Guardar en Libro de Compras';
      btnSave.style.opacity = '1';
      btnSave.style.cursor = 'pointer';
    }
  }
}

let currentMonthlyReportData = [];

// 11.1 Monthly Report Loader (with Closing BCV Rate & Bs. Valuation)
async function loadMonthlyReport() {
  const tbody = document.getElementById('tbody-mensual');
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="10" class="text-center">Cargando reconciliación mensual bimonetaria...</td></tr>`;

  try {
    const res = await fetch('/api/reportes/mes-a-mes');
    const data = await res.json();
    currentMonthlyReportData = Array.isArray(data) ? data : [];

    if (!Array.isArray(data) || data.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center">No hay datos mensuales registrados</td></tr>`;
      return;
    }

    tbody.innerHTML = data.map(m => {
      const isInitial = m.periodo === '2025-12';
      const nameBadge = isInitial
        ? `<strong style="color: #0284c7;">🏁 ${m.nombre}</strong>`
        : `<strong>📅 ${m.nombre}</strong>`;

      const comprasText = isInitial
        ? `<span class="badge-code" style="background: rgba(16, 185, 129, 0.15); color: #059669;">${m.entradasInicial} und (Inicial)</span>`
        : (m.compras > 0 ? `+${m.compras} und` : '-');

      const tasaCierre = Number(m.tasa_bcv_cierre || 68.50);
      const comprasUsdText = isInitial
        ? `$${Number(m.comprasUsd || m.inicialUsd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} (Inicial)`
        : (m.comprasUsd > 0 ? `$${Number(m.comprasUsd).toLocaleString('en-US', { minimumFractionDigits: 2 })}` : '-');
      const comprasBsText = isInitial
        ? `Bs. ${Number(m.comprasBs || m.inicialBs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} (Inicial)`
        : (m.comprasBs > 0 ? `Bs. ${Number(m.comprasBs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}` : '-');

      const ventasText = m.ventas > 0 ? `-${m.ventas} und` : '-';

      return `
        <tr>
          <td>${nameBadge}</td>
          <td class="text-right font-mono font-bold">${m.saldoInicial}</td>
          <td class="text-right font-mono font-bold" style="color: #059669;">${comprasText}</td>
          <td class="text-right font-mono" style="color: #0B2447; font-weight: 700;">Bs. ${tasaCierre.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
          <td class="text-right font-mono font-bold" style="color: #059669;">${comprasBsText}</td>
          <td class="text-right font-mono font-bold" style="color: #0369a1;">${comprasUsdText}</td>
          <td class="text-right font-mono font-bold" style="color: #e11d48;">${ventasText}</td>
          <td class="text-right font-mono font-bold" style="color: #000080; font-size: 0.95rem;">${m.saldoFinal}</td>
          <td class="text-center font-mono">${m.totalDocs}</td>
          <td class="text-center">
            <div style="display:flex; gap:4px; justify-content:center;">
              <button class="btn btn-sm btn-secondary" onclick="filtrarPorFechaCorte('${m.fechaCorte}')" title="Ver catálogo de productos a esta fecha">
                Ver al Corte
              </button>
              <a href="/reporte-seniat.html?periodo=${m.periodo}" target="_blank" class="btn btn-sm btn-outline-pdf" style="padding:3px 8px; font-size:11px;" title="Imprimir Libro Art. 177 de este mes">
                🖨️ PDF Mes
              </a>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    console.error('Error loading monthly report:', err);
    tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="color: #fb7185;">Error al cargar datos mensuales</td></tr>`;
  }
}

async function imprimirCierreMensualInventario() {
  if (!currentMonthlyReportData || currentMonthlyReportData.length === 0) {
    await loadMonthlyReport();
  }

  let totComprasUnd = 0;
  let totComprasBs = 0;
  let totComprasUsd = 0;
  let totVentasUnd = 0;
  let totDocs = 0;

  const rowsHtml = currentMonthlyReportData.map((m, idx) => {
    const isInitial = m.periodo === '2025-12';
    const valComprasBs = Number(m.comprasBs || m.inicialBs || 0);
    const valComprasUsd = Number(m.comprasUsd || m.inicialUsd || 0);
    if (!isInitial) {
      totComprasUnd += Number(m.compras || 0);
      totComprasBs += Number(m.comprasBs || 0);
      totComprasUsd += Number(m.comprasUsd || 0);
      totVentasUnd += Number(m.ventas || 0);
    }
    totDocs += Number(m.totalDocs || 0);

    return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="font-weight:800;">${m.nombre}</td>
        <td style="text-align:center; font-family:monospace;">${m.fechaCorte}</td>
        <td style="text-align:right; font-family:monospace; font-weight:700;">${Number(m.saldoInicial || 0).toLocaleString('es-VE')}</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; color:#065f46;">${isInitial ? Number(m.entradasInicial).toLocaleString('es-VE') + ' (Inicial)' : '+' + Number(m.compras || 0).toLocaleString('es-VE')}</td>
        <td style="text-align:right; font-family:monospace;">
          <div style="font-weight:700;">Bs. ${fmtBs(valComprasBs)}</div>
          <div style="font-size:8px; color:#475569;">$${fmtUsd(valComprasUsd)} USD</div>
        </td>
        <td style="text-align:right; font-family:monospace; font-weight:700; color:#9f1239;">-${Number(m.ventas || 0).toLocaleString('es-VE')}</td>
        <td style="text-align:right; font-family:monospace; font-weight:900; color:#000080;">${Number(m.saldoFinal || 0).toLocaleString('es-VE')}</td>
        <td style="text-align:center; font-family:monospace;">${m.totalDocs}</td>
      </tr>
    `;
  }).join('');

  const printHtml = `
    <div class="print-preview-container seniat-official-doc">
      <div class="print-preview-header seniat-official-header">
        <div style="border-right: 1px solid #cbd5e1; padding-right: 10px; font-size: 8.5px;">
          <div style="font-weight:900; color:#000080;">INVERSIONES DG 67, C.A.</div>
          <div style="font-family:monospace; color:#334155;">RIF: J-50700865-7</div>
          <div style="color:#64748b;">Control Auxiliar de Almacén</div>
        </div>
        <div style="text-align: center;">
          <div style="font-size: 9px; font-weight: 800; color: #334155;">REPÚBLICA BOLIVARIANA DE VENEZUELA • SENIAT</div>
          <div style="font-size: 13.5px; font-weight: 900; color: #000080; margin: 2px 0;">RESUMEN ANUAL DE CONCILIACIÓN Y CIERRE MENSUAL DE INVENTARIOS</div>
          <div style="font-size: 9.5px; font-weight: 800;">CONTRIBUYENTE: INVERSIONES DG 67, C.A. • RIF: J-50700865-7</div>
          <div style="font-size: 8px; color: #475569;">Av. Sur 11 entre esquinas Bolívar y Miranda, Casa N° 112, Urb. San Agustín del Norte, Caracas</div>
        </div>
        <div style="text-align: right; font-size: 8.5px; border-left: 1px solid #cbd5e1; padding-left: 10px;">
          <div style="font-weight:900; color:#000080;">REGISTRO AUXILIAR</div>
          <div>Control Continuo Art. 177 ISLR</div>
          <div>Emisión: ${new Date().toLocaleDateString('es-VE')}</div>
        </div>
      </div>

      <table class="print-preview-table seniat-grid-table">
        <thead>
          <tr class="seniat-group-header">
            <th colspan="3">PERÍODO FISCAL AUDITADO</th>
            <th colspan="3">ENTRADAS DE ALMACÉN</th>
            <th colspan="1">SALIDAS</th>
            <th colspan="2">CIERRE DEL MES</th>
          </tr>
          <tr>
            <th>#</th>
            <th>PERÍODO / MES</th>
            <th>FECHA DE CORTE</th>
            <th>SALDO INICIAL (UND)</th>
            <th>ENTRADAS / COMPRAS (UND)</th>
            <th>VALOR COMPRAS (BS. / $ USD)</th>
            <th>SALIDAS / VENTAS (UND)</th>
            <th>EXISTENCIA FINAL (UND)</th>
            <th>N° DOCS</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml}
        </tbody>
        <tfoot>
          <tr style="background:#e2e8f0; font-weight:900;">
            <td colspan="4" style="text-align:right;">MOVIMIENTO ACUMULADO DEL EJERCICIO 2026:</td>
            <td style="text-align:right; font-family:monospace; color:#065f46;">+${totComprasUnd.toLocaleString('es-VE')} und</td>
            <td style="text-align:right; font-family:monospace;">
              <div>Bs. ${fmtBs(totComprasBs)}</div>
              <div style="font-size:8px; color:#475569;">$${fmtUsd(totComprasUsd)} USD</div>
            </td>
            <td style="text-align:right; font-family:monospace; color:#9f1239;">-${totVentasUnd.toLocaleString('es-VE')} und</td>
            <td style="text-align:right; font-family:monospace; color:#000080;">${currentMonthlyReportData.length > 0 ? Number(currentMonthlyReportData[currentMonthlyReportData.length - 1].saldoFinal).toLocaleString('es-VE') : 0} und</td>
            <td style="text-align:center; font-family:monospace;">${totDocs}</td>
          </tr>
        </tfoot>
      </table>

      <div class="print-footer-signatures seniat-3-signatures">
        <div>
          <div class="sig-line">RESPONSABLE DE ALMACÉN</div>
          <div style="font-size: 8px; color:#475569;">Control de Entradas y Salidas</div>
        </div>
        <div>
          <div class="sig-line">CONTADOR PÚBLICO COLEGIADO</div>
          <div style="font-size: 8px; color:#475569;">Revisión Contable • C.P.C. N° ____________</div>
        </div>
        <div>
          <div class="sig-line">INVERSIONES DG 67, C.A.</div>
          <div style="font-size: 8px; color:#475569;">Representante Legal • RIF J-50700865-7</div>
        </div>
      </div>
    </div>
  `;

  abrirModalImpresionFiscal(`Resumen Oficial de Cierre Mensual de Inventarios (Art. 177 ISLR)`, printHtml);
}

function filtrarPorFechaCorte(fechaCorte) {
  const select = document.getElementById('inv-periodo-corte');
  if (select) {
    select.value = fechaCorte;
  }
  switchTab('tab-inventario');
}

// 12. Setup Event Listeners
let eventListenersBound = false;
function setupEventListeners() {
  if (eventListenersBound) return;
  eventListenersBound = true;
  // Inventory Filters
  document.getElementById('inv-search')?.addEventListener('input', debounce(loadProducts, 250));
  document.getElementById('inv-periodo-corte')?.addEventListener('change', loadProducts);
  document.getElementById('inv-filter-cat')?.addEventListener('change', loadProducts);
  document.getElementById('inv-filter-alm')?.addEventListener('change', loadProducts);
  document.getElementById('inv-filter-estado')?.addEventListener('change', loadProducts);

  // Forms Row Buttons
  document.getElementById('btn-add-item-ent')?.addEventListener('click', addEntryRow);
  document.getElementById('btn-add-item-sal')?.addEventListener('click', addExitRow);

  // Form Submits
  document.getElementById('form-entrada')?.addEventListener('submit', e => handleMovementSubmit(e, 'ENTRADA_COMPRA'));
  document.getElementById('form-salida')?.addEventListener('submit', e => handleMovementSubmit(e, 'SALIDA_VENTA'));

  // Kardex Search Button
  document.getElementById('btn-search-kardex')?.addEventListener('click', () => executeKardexSearch());
  document.getElementById('kardex-search-input')?.addEventListener('keydown', e => {
    if (e.key === 'Enter') executeKardexSearch();
  });

  // Movements Filters
  document.getElementById('mov-search')?.addEventListener('input', debounce(loadMovements, 300));
  document.getElementById('mov-filter-tipo')?.addEventListener('change', loadMovements);
  document.getElementById('mov-filter-desde')?.addEventListener('change', loadMovements);
  document.getElementById('mov-filter-hasta')?.addEventListener('change', loadMovements);

  // Anti-Duplicados en Entrada de Almacén (Tiempo Real)
  document.getElementById('ent-factura')?.addEventListener('input', verificarEntradaAlmacenDuplicadaUI);
  document.getElementById('ent-factura')?.addEventListener('blur', verificarEntradaAlmacenDuplicadaUI);
  document.getElementById('ent-proveedor')?.addEventListener('change', verificarEntradaAlmacenDuplicadaUI);

  // Anti-Duplicados en Libro de Compras Modal (Tiempo Real)
  document.getElementById('m-comp-factura')?.addEventListener('input', verificarFacturaCompraDuplicadaUI);
  document.getElementById('m-comp-factura')?.addEventListener('blur', verificarFacturaCompraDuplicadaUI);
  document.getElementById('m-comp-rif')?.addEventListener('input', verificarFacturaCompraDuplicadaUI);
  document.getElementById('m-comp-rif')?.addEventListener('blur', verificarFacturaCompraDuplicadaUI);
  document.getElementById('m-comp-control')?.addEventListener('input', verificarFacturaCompraDuplicadaUI);
  document.getElementById('m-comp-control')?.addEventListener('blur', verificarFacturaCompraDuplicadaUI);

  // Cierre universal de modales/drawers con tecla Escape y clic fuera del cuadro
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const visor = document.getElementById('modal-visor-pdf-factura');
    if (visor && window.getComputedStyle(visor).display !== 'none') {
      if (typeof cerrarVisorPDF === 'function') cerrarVisorPDF();
      else closeModal('modal-visor-pdf-factura');
      return;
    }
    const openOverlays = Array.from(document.querySelectorAll('.modal-overlay'))
      .filter(m => m.id !== 'modal-advertencia-inactividad' && window.getComputedStyle(m).display !== 'none');
    if (openOverlays.length > 0) {
      const topOverlay = openOverlays[openOverlays.length - 1];
      closeModal(topOverlay.id);
      return;
    }
    const pzeroDrawer = document.getElementById('pzero-drawer');
    if (pzeroDrawer?.classList.contains('open')) {
      if (typeof cerrarDrawerAuditoria === 'function') cerrarDrawerAuditoria();
      return;
    }
    const sidebar = document.getElementById('app-sidebar');
    if (sidebar?.classList.contains('sidebar-open')) {
      sidebar.classList.remove('sidebar-open');
      document.getElementById('sidebar-backdrop')?.classList.remove('active');
    }
  });

  document.addEventListener('click', (e) => {
    const overlay = e.target;
    if (
      overlay &&
      overlay.classList &&
      overlay.classList.contains('modal-overlay') &&
      overlay.id &&
      overlay.id !== 'modal-advertencia-inactividad'
    ) {
      if (overlay.id === 'modal-visor-pdf-factura' && typeof cerrarVisorPDF === 'function') {
        cerrarVisorPDF();
      } else {
        closeModal(overlay.id);
      }
    }
  });

  // Garantiza compatibilidad de impresión en navegadores antiguos sin :has()
  window.addEventListener('beforeprint', () => {
    const imp = document.getElementById('modal-impresion-fiscal');
    const acta = document.getElementById('modal-acta-oficial');
    if (imp && window.getComputedStyle(imp).display !== 'none') {
      document.body.classList.add('print-modal-impresion');
    }
    if (acta && window.getComputedStyle(acta).display !== 'none') {
      document.body.classList.add('print-modal-acta');
    }
  });
}

// Helper: Toast Notifications
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const icons = { success: '✅', warning: '⚠️', info: 'ℹ️', error: '❌' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `
    <span>${icons[type] || 'ℹ️'}</span>
    <div>${message}</div>
  `;

  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateX(20px)';
    setTimeout(() => toast.remove(), 300);
  }, 4000);
}

// ==========================================================================
// 11. MÓDULO DE CRUCE FISCAL & CLASIFICACIÓN DE PROVEEDORES
// ==========================================================================

let fiscalState = {
  proveedores: [],
  compras: [],
  ventas: [],
  resumen: null
};

async function loadFiscalReconciliation() {
  await Promise.all([
    loadCruceDobleVia(cruceActivoPeriodo),
    loadComprasFiscal(),
    loadProveedoresFiscal()
  ]);
}

async function loadFiscalKPIs() {
  try {
    const res = await fetch('/api/fiscal/resumen-cruce');
    const data = await res.json();
    fiscalState.resumen = data;

    let totFacturas = 0;
    let totCuadradas = 0;
    let totPendientes = 0;
    let totGastos = 0;

    if (data.compras) {
      data.compras.forEach(m => {
        totFacturas += m.total_facturas_compras || 0;
        totCuadradas += m.facturas_cuadradas || 0;
        totPendientes += m.facturas_pendientes_inventario || 0;
        totGastos += m.facturas_gastos || 0;
      });
    }

    const elTot = document.getElementById('kpi-fiscal-total-facturas');
    const elCuad = document.getElementById('kpi-fiscal-cuadradas');
    const elPend = document.getElementById('kpi-fiscal-pendientes');
    const elGast = document.getElementById('kpi-fiscal-gastos');

    if (elTot) elTot.textContent = totFacturas;
    if (elCuad) elCuad.textContent = totCuadradas;
    if (elPend) elPend.textContent = totPendientes;
    if (elGast) elGast.textContent = totGastos;
  } catch (err) {
    console.error('Error cargando KPIs fiscales:', err);
  }
}

function switchFiscalSubtab(subtabId) {
  document.querySelectorAll('.fiscal-subtab').forEach(b => {
    const btnTarget = b.getAttribute('onclick') || '';
    b.classList.toggle('active', btnTarget.includes(subtabId));
  });
  document.querySelectorAll('.fiscal-subpane').forEach(p => {
    p.style.display = p.id === subtabId ? 'block' : 'none';
  });
  if (subtabId === 'subtab-ventas') loadCruceDobleVia(cruceActivoPeriodo);
  else if (subtabId === 'subtab-compras') loadComprasFiscal();
  else if (subtabId === 'subtab-proveedores') loadProveedoresFiscal();
}

// SUBTAB 1: Proveedores & Clasificación
async function loadProveedoresFiscal() {
  const tbody = document.getElementById('tbody-proveedores-fiscal');
  if (!tbody) return;

  try {
    const res = await fetch('/api/proveedores');
    const provs = await res.json();
    fiscalState.proveedores = provs;
    renderProveedoresFiscal(provs);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-center" style="color: #dc2626;">Error al cargar proveedores</td></tr>`;
  }
}

const SERVICIO_A_CONCEPTOS_CLIENT = {
  HONORARIOS_NO_MERCANTILES:       { 'PN-R': '002', 'PN-NR': '003', 'PJ-D': '004', 'PJ-ND': '005' },
  COMISIONES_MERCANTILES:          { 'PN-R': '018', 'PN-NR': '020', 'PJ-D': '019', 'PJ-ND': '021' },
  CONTRATISTAS_OBRAS_SERVICIOS:    { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  SERVICIOS_CONTABLES_Y_LEGALES:   { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  SERVICIOS_TECNICOS_Y_SISTEMAS:   { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  GASTOS_MANTENIMIENTO_FERRETERIA: { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  GASTOS_OPERATIVOS_VARIOS:        { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  ARRENDAMIENTO_INMUEBLES:         { 'PN-R': '057', 'PN-NR': '059', 'PJ-D': '058', 'PJ-ND': '060' },
  ARRENDAMIENTO_MUEBLES:           { 'PN-R': '061', 'PN-NR': '063', 'PJ-D': '062', 'PJ-ND': '064' },
  FLETES_Y_TRANSPORTE:             { 'PN-R': '071', 'PN-NR': '071', 'PJ-D': '072', 'PJ-ND': '072' },
  PUBLICIDAD_Y_PROPAGANDA:         { 'PN-R': '083', 'PN-NR': '083', 'PJ-D': '084', 'PJ-ND': '085' },
  PUBLICIDAD_RADIO:                { 'PN-R': '083', 'PN-NR': '083', 'PJ-D': '086', 'PJ-ND': '085' },
  MERCANCIA_REPUESTOS:             { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  ACTIVO_FIJO_EQUIPOS:             { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' },
  GASTOS_CONSUMO_ALIMENTOS:        { 'PN-R': '053', 'PN-NR': '054', 'PJ-D': '055', 'PJ-ND': '056' }
};

const CATALOGO_CONCEPTOS_FALLBACK_ISLR = [
  { codigo: '002', descripcion: 'Honorarios Profesionales No Mercantiles (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 1 },
  { codigo: '003', descripcion: 'Honorarios Profesionales No Mercantiles (PN-NR)', tipo_persona: 'PN-NR', pct_base: 90, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '004', descripcion: 'Honorarios Profesionales No Mercantiles (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '005', descripcion: 'Honorarios Profesionales No Mercantiles (PJ-ND)', tipo_persona: 'PJ-ND', pct_base: 90, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '018', descripcion: 'Comisiones Mercantiles y Otras Comisiones (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 1 },
  { codigo: '019', descripcion: 'Comisiones Mercantiles y Otras Comisiones (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '020', descripcion: 'Comisiones Mercantiles y Otras Comisiones (PN-NR)', tipo_persona: 'PN-NR', pct_base: 100, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '021', descripcion: 'Comisiones Mercantiles y Otras Comisiones (PJ-ND)', tipo_persona: 'PJ-ND', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '053', descripcion: 'Ejecución de Obras y Prestación de Servicios (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 1, aplica_sustraendo: 1 },
  { codigo: '054', descripcion: 'Ejecución de Obras y Prestación de Servicios (PN-NR)', tipo_persona: 'PN-NR', pct_base: 100, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '055', descripcion: 'Contratistas, Servicios y Asesoría Empresarial (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 2, aplica_sustraendo: 0 },
  { codigo: '056', descripcion: 'Ejecución de Obras y Prestación de Servicios (PJ-ND)', tipo_persona: 'PJ-ND', pct_base: 100, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '057', descripcion: 'Arrendamiento de Bienes Inmuebles (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 1 },
  { codigo: '058', descripcion: 'Arrendamiento de Bienes Inmuebles (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '059', descripcion: 'Arrendamiento de Bienes Inmuebles (PN-NR)', tipo_persona: 'PN-NR', pct_base: 100, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '060', descripcion: 'Arrendamiento de Bienes Inmuebles (PJ-ND)', tipo_persona: 'PJ-ND', pct_base: 100, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '061', descripcion: 'Arrendamiento de Bienes Muebles (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 1 },
  { codigo: '062', descripcion: 'Arrendamiento de Bienes Muebles (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '063', descripcion: 'Arrendamiento de Bienes Muebles (PN-NR)', tipo_persona: 'PN-NR', pct_base: 100, pct_tarifa: 34, aplica_sustraendo: 0 },
  { codigo: '064', descripcion: 'Arrendamiento de Bienes Muebles (PJ-ND)', tipo_persona: 'PJ-ND', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '071', descripcion: 'Gastos de Transporte / Fletes Nacionales (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 1, aplica_sustraendo: 1 },
  { codigo: '072', descripcion: 'Gastos de Transporte / Fletes Nacionales (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 0 },
  { codigo: '083', descripcion: 'Publicidad y Propaganda Comercial (PN-R)', tipo_persona: 'PN-R', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 1 },
  { codigo: '084', descripcion: 'Publicidad y Propaganda Comercial (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '085', descripcion: 'Publicidad y Propaganda Comercial (PJ-ND)', tipo_persona: 'PJ-ND', pct_base: 100, pct_tarifa: 5, aplica_sustraendo: 0 },
  { codigo: '086', descripcion: 'Publicidad en Emisoras de Radio (PJ-D)', tipo_persona: 'PJ-D', pct_base: 100, pct_tarifa: 3, aplica_sustraendo: 0 }
];

const LEGACY_CODIGO_ISLR_MAP = {
  '001': '002',
  '016': '019',
  '027': '057',
  '029': '058',
  '031': '061',
  '033': '062',
  '039': '071',
  '041': '072',
  '047': '083',
  '049': '084'
};

const SERVICIOS_CATALOGO_OPTIONS = [
  ['MERCANCIA_REPUESTOS', '📦 Repuestos / Mercancía (Inventario)'],
  ['SERVICIOS_CONTABLES_Y_LEGALES', '⚖️ Servicios Contables y Asesoría (053/055)'],
  ['HONORARIOS_NO_MERCANTILES', '🎓 Honorarios No Mercantiles (002/004)'],
  ['CONTRATISTAS_OBRAS_SERVICIOS', '🛠️ Contratistas / Obras y Servicios (053/055)'],
  ['SERVICIOS_TECNICOS_Y_SISTEMAS', '💻 Servicios Técnicos y Sistemas (053/055)'],
  ['FLETES_Y_TRANSPORTE', '🚚 Fletes y Transporte Nacional (071/072)'],
  ['ARRENDAMIENTO_INMUEBLES', '🏢 Arrendamiento de Inmuebles (057/058)'],
  ['ARRENDAMIENTO_MUEBLES', '🔩 Arrendamiento Bienes Muebles (061/062)'],
  ['COMISIONES_MERCANTILES', '🤝 Comisiones Mercantiles (018/019)'],
  ['PUBLICIDAD_Y_PROPAGANDA', '📣 Publicidad y Propaganda (083/084)'],
  ['PUBLICIDAD_RADIO', '📻 Publicidad en Radio (086)'],
  ['GASTOS_MANTENIMIENTO_FERRETERIA', '🔧 Ferretería y Mantenimiento'],
  ['GASTOS_CONSUMO_ALIMENTOS', '☕ Consumo y Alimentación'],
  ['ACTIVO_FIJO_EQUIPOS', '🏭 Activo Fijo y Mobiliario'],
  ['GASTOS_OPERATIVOS_VARIOS', '📑 Otros Gastos Operativos']
];

function renderOpcionesServicioHtml(selectedValue) {
  const val = selectedValue || 'MERCANCIA_REPUESTOS';
  return SERVICIOS_CATALOGO_OPTIONS.map(([code, label]) =>
    `<option value="${code}" ${val === code ? 'selected' : ''}>${label}</option>`
  ).join('');
}

function getConceptosIslrDisponibles() {
  return (typeof islrState !== 'undefined' && Array.isArray(islrState.conceptos) && islrState.conceptos.length > 0)
    ? islrState.conceptos
    : CATALOGO_CONCEPTOS_FALLBACK_ISLR;
}

function normalizarTipoContribuyenteClient(rif, explicitTipo) {
  const cleanRif = String(rif || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const explicit = String(explicitTipo || '').trim().toUpperCase();
  if (cleanRif.startsWith('V') || cleanRif.startsWith('E')) {
    return explicit === 'PN-NR' ? 'PN-NR' : 'PN-R';
  }
  if (cleanRif.startsWith('J') || cleanRif.startsWith('G') || cleanRif.startsWith('C')) {
    return explicit === 'PJ-ND' ? 'PJ-ND' : 'PJ-D';
  }
  if (['PN-R', 'PN-NR', 'PJ-D', 'PJ-ND'].includes(explicit)) return explicit;
  return 'PJ-D';
}

function resolverConceptoIslrClient(tipoServicio, rif, tipoPersonaExplicito) {
  const tipoContribuyente = normalizarTipoContribuyenteClient(rif, tipoPersonaExplicito);
  const cleanSrv = String(tipoServicio || 'CONTRATISTAS_OBRAS_SERVICIOS').trim().toUpperCase();
  const mapSrv = SERVICIO_A_CONCEPTOS_CLIENT[cleanSrv] || SERVICIO_A_CONCEPTOS_CLIENT.CONTRATISTAS_OBRAS_SERVICIOS;
  const codigoSugerido = mapSrv[tipoContribuyente] || (tipoContribuyente === 'PN-R' ? '053' : '055');
  const catalogo = getConceptosIslrDisponibles();
  const concepto = catalogo.find(c => c.codigo === codigoSugerido) || CATALOGO_CONCEPTOS_FALLBACK_ISLR[0];
  return { tipoContribuyente, tipoServicio: cleanSrv, codigoSugerido, concepto };
}

function renderProveedoresFiscal(provs) {
  const tbody = document.getElementById('tbody-proveedores-fiscal');
  if (!tbody) return;

  if (!provs || provs.length === 0) {
    tbody.innerHTML = `<tr><td colspan="4" class="text-center">No se encontraron proveedores.</td></tr>`;
    return;
  }

  tbody.innerHTML = provs.map(p => {
    const tipo = p.tipo_servicio || 'MERCANCIA_REPUESTOS';
    const aplicaInv = p.aplica_inventario === 1;

    return `
      <tr id="row-prov-${p.id}">
        <td class="font-mono font-bold" style="color: var(--ucg-navy);">${p.rif || 'S/RIF'}</td>
        <td class="font-bold">${p.razon_social}</td>
        <td>
          <select class="prov-select-type" onchange="saveProveedorClasificacion(${p.id}, this)">
            ${renderOpcionesServicioHtml(tipo)}
          </select>
        </td>
        <td class="text-center" id="badge-inv-${p.id}">
          ${aplicaInv ? '<span class="badge-inv-si">● SÍ APLICA</span>' : '<span class="badge-inv-no">○ NO (GASTO)</span>'}
        </td>
      </tr>
    `;
  }).join('');
}

async function saveProveedorClasificacion(provId, selectElem) {
  const newTipo = selectElem.value;
  const aplicaInv = newTipo === 'MERCANCIA_REPUESTOS';

  // Optimistic UI update
  const badgeCell = document.getElementById(`badge-inv-${provId}`);
  if (badgeCell) {
    badgeCell.innerHTML = aplicaInv ? '<span class="badge-inv-si">● SÍ APLICA</span>' : '<span class="badge-inv-no">○ NO (GASTO)</span>';
  }

  try {
    const res = await fetch(`/api/proveedores/${provId}/clasificacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tipo_servicio: newTipo, aplica_inventario: aplicaInv })
    });
    const result = await res.json();
    if (result.success) {
      showToast('Clasificación guardada con éxito en Turso Cloud');
      loadFiscalKPIs();
      loadComprasFiscal();
    } else {
      showToast(result.error || 'Error al guardar clasificación', 'error');
    }
  } catch (err) {
    showToast('Error de red al clasificar proveedor', 'error');
  }
}

function filterProveedoresFiscalTable() {
  const search = document.getElementById('prov-fiscal-search')?.value.toLowerCase().trim() || '';
  const filterTipo = document.getElementById('prov-filter-tipo')?.value || 'TODOS';

  const filtered = fiscalState.proveedores.filter(p => {
    const matchText = (p.razon_social || '').toLowerCase().includes(search) || (p.rif || '').toLowerCase().includes(search);
    const matchTipo = filterTipo === 'TODOS' || (p.tipo_servicio || 'MERCANCIA_REPUESTOS') === filterTipo;
    return matchText && matchTipo;
  });

  renderProveedoresFiscal(filtered);
}

// SUBTAB 2: Libro de Compras & Cruce con Inventario
async function loadComprasFiscal() {
  const tbody = document.getElementById('tbody-compras-fiscal');
  if (!tbody) return;

  const periodo = document.getElementById('compras-periodo-select')?.value || 'TODOS';
  const estatus = document.getElementById('compras-filter-estatus')?.value || 'TODOS';

  try {
    let url = `/api/fiscal/libro-compras?`;
    if (periodo !== 'TODOS') url += `periodo=${periodo}&`;
    if (estatus !== 'TODOS') url += `estatus=${estatus}&`;

    const res = await fetch(url);
    const compras = await res.json();
    if (!res.ok || !Array.isArray(compras)) {
      throw new Error(compras?.error || 'Error al cargar libro de compras');
    }
    fiscalState.compras = compras;
    renderComprasFiscal(compras);
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center" style="color: #dc2626;">Error al cargar libro de compras: ${err.message}</td></tr>`;
  }
}

function renderComprasFiscal(compras) {
  const tbody = document.getElementById('tbody-compras-fiscal');
  if (!tbody) return;

  if (!Array.isArray(compras) || compras.length === 0) {
    tbody.innerHTML = `<tr><td colspan="9" class="text-center">No se encontraron facturas con los filtros seleccionados.</td></tr>`;
    return;
  }

  tbody.innerHTML = compras.map(c => {
    let statusBadge = '';
    if (c.estatus_conciliacion === 'CONCILIADO') {
      statusBadge = `<span class="badge-status in-stock">✅ Cuadrado con Inventario</span>`;
    } else if (c.estatus_conciliacion === 'NO_APLICA_GASTO') {
      statusBadge = `<span class="badge-status" style="background: #f1f5f9; color: #475569; border-color: #cbd5e1;">📑 Gasto / Servicio</span>`;
    } else {
      statusBadge = `<span class="badge-status low-stock">❌ No Registrado en Entradas</span>`;
    }

    return `
      <tr>
        <td class="font-bold">${c.periodo}</td>
        <td>${c.fecha || '-'}</td>
        <td class="font-mono font-bold" style="color: var(--ucg-navy);">${c.nro_factura || 'S/N'}</td>
        <td>
          <div class="font-bold">${c.razon_social}</div>
          <div style="font-size: 0.72rem; color: var(--text-muted);">${c.rif || ''}</div>
        </td>
        <td><span style="font-size: 0.73rem; background: #eff6ff; color: #1e40af; padding: 2px 6px; border-radius: 4px; font-weight: 700;">${String(c.tipo_servicio || '').replace(/_/g, ' ')}</span></td>
        <td class="text-right font-mono font-bold">Bs. ${Number(c.base_imponible_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono" style="color: var(--text-secondary);">Bs. ${Number(c.iva_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-center">${statusBadge}</td>
        <td style="font-size: 0.75rem; color: var(--text-secondary); max-width: 200px;">${c.observaciones_cruce || '-'}</td>
      </tr>
    `;
  }).join('');
}

function filterComprasFiscalTable() {
  const search = document.getElementById('compras-fiscal-search')?.value.toLowerCase().trim() || '';
  if (!search) {
    renderComprasFiscal(fiscalState.compras);
    return;
  }

  const filtered = fiscalState.compras.filter(c => {
    return (c.razon_social || '').toLowerCase().includes(search) ||
      (c.rif || '').toLowerCase().includes(search) ||
      (c.nro_factura || '').toLowerCase().includes(search);
  });
  renderComprasFiscal(filtered);
}

// ==========================================================================
// SUBTAB 1 (CRUCE VENTAS): SISTEMA DE CONCILIACIÓN DE DOBLE VÍA (DG67 ↔ UCG)
// ==========================================================================

let cruceActivoPeriodo = getPeriodoActivoFiscal();

async function loadCruceDobleVia(periodo = cruceActivoPeriodo) {
  cruceActivoPeriodo = periodo;
  syncMonthPills('pills-cruce-bar', periodo);

  try {
    const res = await fetch(`/api/cruce/doble-via?periodo=${periodo}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al cargar cruce de información');

    renderCruceVentas(data.ventas, data.periodo);
    renderCruceCompras(data.compras, data.periodo);
    actualizarBannerSalidaPendientes(data.ventas?.facturas_pendientes_dg67 || []);
  } catch (err) {
    console.error('Error en cruce doble vía:', err);
    showToast(err.message, 'error');
  }
}

function renderCruceVentas(ventas, periodo) {
  if (!ventas) return;
  const kpis = ventas.kpis || {};

  // 1. KPIs de Ventas
  const elZTotal = document.getElementById('kpi-cruce-z-total');
  if (elZTotal) elZTotal.textContent = kpis.total_reportes_z || 0;

  const elZSub = document.getElementById('kpi-cruce-z-sub');
  if (elZSub) elZSub.textContent = `${kpis.reportes_conciliados || 0} Conciliados (${kpis.porcentaje_conciliado || 0}%)`;

  const elFactCarg = document.getElementById('kpi-cruce-fact-cargadas');
  if (elFactCarg) elFactCarg.textContent = kpis.total_facturas_cargadas || 0;

  const elFactEsp = document.getElementById('kpi-cruce-fact-esperadas');
  if (elFactEsp) elFactEsp.textContent = `De ${kpis.total_facturas_esperadas || 0} esperadas en Reportes Z`;

  const elFactFalt = document.getElementById('kpi-cruce-fact-faltantes');
  if (elFactFalt) {
    elFactFalt.textContent = kpis.total_facturas_faltantes || 0;
    elFactFalt.style.color = (kpis.total_facturas_faltantes > 0) ? '#ea580c' : '#166534';
  }

  const elMontoZ = document.getElementById('kpi-cruce-monto-z');
  if (elMontoZ) {
    elMontoZ.innerHTML = `<div>Bs. ${(kpis.total_monto_z_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.75rem; color:#0369a1;">($${(kpis.total_monto_z_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} USD)</div>`;
  }

  const elDiffSub = document.getElementById('kpi-cruce-diferencia-sub');
  if (elDiffSub) {
    const diff = kpis.diferencia_total_bs || 0;
    elDiffSub.innerHTML = `Detallado: Bs. ${(kpis.total_monto_detallado_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })} • Dif: <strong style="color:${Math.abs(diff) > 2 ? '#dc2626' : '#166534'}">Bs. ${diff.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</strong>`;
  }

  // 2. Tabla de Reportes Z de UCG
  const tbodyZ = document.getElementById('tbody-cruce-reportes-z');
  if (tbodyZ) {
    const zList = ventas.reportes_z || [];
    if (zList.length === 0) {
      tbodyZ.innerHTML = `<tr><td colspan="7" class="text-center" style="padding:14px; color:var(--text-muted);">No hay Reportes Z registrados por UCG en este período. Haz clic en <strong>+ Cargar Reporte Z</strong> para comenzar.</td></tr>`;
    } else {
      tbodyZ.innerHTML = zList.map(z => {
        let badgeHtml = '';
        if (z.estatus_conciliacion === 'CONCILIADO') {
          badgeHtml = '<span class="badge" style="background:#dcfce7; color:#15803d; font-weight:800;">✅ Conciliado</span>';
        } else if (z.estatus_conciliacion === 'DISCREPANCIA') {
          badgeHtml = `<span class="badge" style="background:#fee2e2; color:#b91c1c; font-weight:800;" title="${z.observaciones_cruce || ''}">⚠️ Dif: Bs. ${Number(z.diferencia_bs || 0).toLocaleString('es-VE')}</span>`;
        } else {
          const faltCount = (Number(z.cantidad_comprobantes) || 0) - (Number(z.cantidad_facturas_cargadas) || 0);
          badgeHtml = `<span class="badge" style="background:#fef3c7; color:#b45309; font-weight:800;" title="${z.facturas_faltantes || ''}">⏳ Faltan ${faltCount > 0 ? faltCount : 'ítems'}</span>`;
        }

        const totalBs = Number(z.total_bs) || 0;
        const totalUsd = Number(z.total_divisa) || (z.tasa_bcv ? Number((totalBs / z.tasa_bcv).toFixed(2)) : 0);

        return `
          <tr>
            <td class="font-bold">${z.fecha}</td>
            <td>
              <span class="font-mono font-bold" style="color:var(--ucg-navy);">${z.numero_reporte_z || 'Z-' + z.id}</span>
              <div style="font-size:0.68rem; color:#64748b;">${z.serial_impresora || 'Z0A0000176'}</div>
            </td>
            <td>
              <span class="font-mono font-bold">${z.factura_desde || '-'} ➔ ${z.factura_hasta || '-'}</span>
            </td>
            <td class="text-center font-bold">
              ${z.cantidad_comprobantes}
              ${z.cantidad_anuladas > 0 ? `<span style="font-size:0.68rem; color:#dc2626; display:block;">(${z.cantidad_anuladas} anul)</span>` : ''}
            </td>
            <td class="text-right font-mono font-bold">
              <div>Bs. ${totalBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
              <div style="font-size:0.7rem; color:#0369a1;">($${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })} USD)</div>
            </td>
            <td class="text-center font-bold" style="color:${z.cantidad_facturas_cargadas >= z.cantidad_comprobantes ? '#166534' : '#b45309'};">
              ${z.cantidad_facturas_cargadas} / ${z.cantidad_comprobantes}
            </td>
            <td class="text-center">${badgeHtml}</td>
          </tr>
        `;
      }).join('');
    }
  }

  // 3. Tabla de Facturas Faltantes por Detallar (DG67)
  const tbodyPend = document.getElementById('tbody-cruce-facturas-pendientes');
  const badgePend = document.getElementById('badge-total-pendientes-dg67');
  const factPendientes = ventas.facturas_pendientes_dg67 || [];

  if (badgePend) badgePend.textContent = `${factPendientes.length} pendientes`;

  if (tbodyPend) {
    if (factPendientes.length === 0) {
      tbodyPend.innerHTML = `<tr><td colspan="4" class="text-center" style="padding:14px; color:#166534; font-weight:700;">🎉 ¡Excelente! No hay facturas pendientes. Todos los Reportes Z de este período están detallados por DG67.</td></tr>`;
    } else {
      tbodyPend.innerHTML = factPendientes.map(fp => `
        <tr>
          <td class="font-mono font-bold" style="color:#b91c1c; font-size:0.86rem;">
            📄 ${fp.factura_numero}
          </td>
          <td>${fp.fecha}</td>
          <td>
            <span class="font-mono" style="font-size:0.75rem;">Z: ${fp.numero_reporte_z}</span>
          </td>
          <td class="text-center">
            <button type="button" class="btn btn-sm btn-emerald" style="padding:3px 8px; font-size:0.72rem; font-weight:800;"
              onclick="detallarFacturaPendiente('${fp.factura_numero}', '${fp.fecha}', '${fp.serial_impresora}', ${fp.tasa_bcv})">
              ➕ Detallar Ítems
            </button>
          </td>
        </tr>
      `).join('');
    }
  }

  // 4. Tabla de Salidas Cargadas en Tienda esperando Reporte Z (UCG)
  const tbodyHuerf = document.getElementById('tbody-cruce-salidas-huerfanas');
  const badgeHuerf = document.getElementById('badge-total-salidas-huerfanas');
  const salidasHuerf = ventas.salidas_pendientes_ucg || [];

  if (badgeHuerf) badgeHuerf.textContent = `${salidasHuerf.length} salidas`;

  if (tbodyHuerf) {
    if (salidasHuerf.length === 0) {
      tbodyHuerf.innerHTML = `<tr><td colspan="4" class="text-center" style="padding:10px; color:#166534;">Todas las salidas cargadas en tienda ya tienen su Reporte Z conciliado.</td></tr>`;
    } else {
      tbodyHuerf.innerHTML = salidasHuerf.slice(0, 50).map(s => `
        <tr>
          <td>${s.fecha}</td>
          <td class="font-mono font-bold">${s.numero_documento}</td>
          <td class="text-right font-mono font-bold">Bs. ${Number(s.total_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
          <td class="text-right font-mono" style="color:#0369a1;">$${Number(s.total_usd || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</td>
        </tr>
      `).join('');
    }
  }
}

function renderCruceCompras(compras, periodo) {
  if (!compras) return;
  const kpis = compras.kpis || {};

  const elTotal = document.getElementById('kpi-compras-total-declaradas');
  if (elTotal) elTotal.textContent = kpis.total_compras_fiscales || 0;

  const elCuad = document.getElementById('kpi-compras-cuadradas');
  if (elCuad) elCuad.textContent = kpis.compras_conciliadas || 0;

  const elPend = document.getElementById('kpi-compras-pendientes-almacen');
  if (elPend) elPend.textContent = kpis.compras_pendientes_almacen || 0;

  const elSinFac = document.getElementById('kpi-entradas-sin-factura');
  if (elSinFac) elSinFac.textContent = kpis.entradas_pendientes_fiscal || 0;
}

function seleccionarMesCruce(periodo) {
  loadCruceDobleVia(periodo);
}

async function ejecutarCruceDobleVia() {
  try {
    showToast('Ejecutando motor de conciliación de doble vía...', 'info');
    const res = await fetch('/api/cruce/ejecutar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodo: cruceActivoPeriodo })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al ejecutar conciliación');
    showToast('Conciliación actualizada con éxito en tiempo real', 'success');
    await loadCruceDobleVia(cruceActivoPeriodo);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function detallarFacturaPendiente(numFactura, fecha, serial, tasaBcv) {
  switchTab('tab-salida');

  const fechaEl = document.getElementById('sal-fecha');
  if (fechaEl && fecha) {
    fechaEl.value = fecha;
    onCambioFechaMovimiento('sal');
  }

  const factEl = document.getElementById('sal-factura');
  if (factEl && numFactura) factEl.value = numFactura;

  const ctrlEl = document.getElementById('sal-control');
  if (ctrlEl && serial) ctrlEl.value = serial;

  const subEl = document.getElementById('sal-subtipo');
  if (subEl) subEl.value = 'VENTA';

  const tasaEl = document.getElementById('sal-tasa');
  if (tasaEl && tasaBcv) {
    tasaEl.value = Number(tasaBcv).toFixed(2);
    calculateExitTotals();
  }

  const obsEl = document.getElementById('sal-obs');
  if (obsEl && (!obsEl.value || obsEl.value.trim() === '')) {
    obsEl.value = `Factura fiscal ${numFactura} emitida en fecha ${fecha}`;
  }

  showToast(`Formulario precargado para Factura #${numFactura}. Agrega los repuestos y valida la salida.`, 'info');
}

function actualizarBannerSalidaPendientes(facturasPendientes) {
  const banner = document.getElementById('banner-salida-pendientes');
  const container = document.getElementById('pills-facturas-pendientes-salida');
  if (!banner || !container) return;

  if (!facturasPendientes || facturasPendientes.length === 0) {
    banner.style.display = 'none';
    return;
  }

  banner.style.display = 'block';
  container.innerHTML = facturasPendientes.map(fp => `
    <button type="button" class="btn btn-sm" 
      style="background:#c2410c; color:#fff; font-family:monospace; font-weight:800; border-radius:6px; padding:4px 10px; font-size:0.75rem;"
      onclick="detallarFacturaPendiente('${fp.factura_numero}', '${fp.fecha}', '${fp.serial_impresora}', ${fp.tasa_bcv})">
      ⚡ Factura #${fp.factura_numero} (${fp.fecha})
    </button>
  `).join('');
}

// ==========================================================================
// SUBMÓDULOS DE CONTROL FISCAL SENIAT (LIBRO COMPRAS, VENTAS, FORMA 30 Y PROV)
// ==========================================================================

let cacheDeclaracionesIva = [];

function isPeriodoFiscalDeclarado(periodo) {
  if (!periodo || periodo === 'TODOS') return false;
  const match = cacheDeclaracionesIva.find(d => d.periodo === periodo);
  if (match) return match.estatus === 'DECLARADO';
  return periodo <= '2026-09';
}

const fiscalStateNew = {
  compras: [],
  ventas: [],
  proveedores: [],
  declaraciones: []
};

function syncMonthPills(barId, activePeriodo) {
  const bar = document.getElementById(barId);
  if (!bar) return;
  bar.querySelectorAll('.month-pill-btn').forEach(btn => {
    const isAct = btn.dataset.periodo === activePeriodo;
    btn.classList.toggle('active', isAct);
    btn.style.background = isAct ? '#0B2447' : '#ffffff';
    btn.style.color = isAct ? '#ffffff' : '#0B2447';
    btn.style.boxShadow = isAct ? '0 2px 6px rgba(11,36,71,0.28)' : 'none';
  });
  if (window.CalendarioFiscal && typeof window.CalendarioFiscal.actualizarBadgeMesBar === 'function') {
    window.CalendarioFiscal.actualizarBadgeMesBar(barId, activePeriodo);
  }
}

function seleccionarMesRapido(modulo, periodo) {
  if (modulo === 'compras') {
    const sel = document.getElementById('compras-periodo-select');
    if (sel) { sel.value = periodo; sel.dataset.userSelected = '1'; }
    loadLibroCompras();
  } else if (modulo === 'ventas') {
    const sel = document.getElementById('ventas-periodo-select');
    if (sel) { sel.value = periodo; sel.dataset.userSelected = '1'; }
    loadLibroVentas();
  } else if (modulo === 'decl') {
    const sel = document.getElementById('decl-periodo-select');
    if (sel) { sel.value = periodo; sel.dataset.userSelected = '1'; }
    loadDeclaracionDetalle();
  }
}

// 1. SUBMÓDULO: LIBRO DE COMPRAS SENIAT
// --------------------------------------------------------------------------
async function loadLibroCompras() {
  const tbody = document.getElementById('tbody-libro-compras');
  if (!tbody) return;

  const periodo = document.getElementById('compras-periodo-select')?.value || '2026-09';
  const tipo = document.getElementById('compras-tipo-select')?.value || 'TODOS';
  syncMonthPills('pills-compras-bar', periodo);

  const isCerrado = isPeriodoFiscalDeclarado(periodo);
  const bannerComprasDeclarado = document.getElementById('banner-compras-declarado');
  if (bannerComprasDeclarado) bannerComprasDeclarado.style.display = isCerrado ? 'flex' : 'none';

  // Inyección y control dinámico del botón de Carga Masiva PDF en la cabecera
  const headerBtns = document.querySelector('#tab-libro-compras .header-buttons');
  let btnCargaMasiva = document.getElementById('btn-carga-masiva-pdf');
  if (headerBtns && !btnCargaMasiva) {
    btnCargaMasiva = document.createElement('button');
    btnCargaMasiva.id = 'btn-carga-masiva-pdf';
    btnCargaMasiva.className = 'btn';
    btnCargaMasiva.style.background = 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)';
    btnCargaMasiva.style.color = '#fff';
    btnCargaMasiva.style.fontWeight = '700';
    btnCargaMasiva.style.boxShadow = '0 2px 8px rgba(3,105,161,0.25)';
    btnCargaMasiva.style.display = 'inline-flex';
    btnCargaMasiva.style.alignItems = 'center';
    btnCargaMasiva.style.gap = '6px';
    btnCargaMasiva.title = 'Cargar lote de facturas PDF con extracción automática de datos SENIAT y visto bueno';
    btnCargaMasiva.innerHTML = '<span style="font-size: 1.1rem;">📂</span><span>Carga Masiva PDF (Extractor)</span>';
    btnCargaMasiva.onclick = () => { if (typeof abrirModalCargaMasivaPDF === 'function') abrirModalCargaMasivaPDF(); };
    headerBtns.insertBefore(btnCargaMasiva, headerBtns.firstChild);
  }

  const bannerCargaMasiva = document.getElementById('banner-carga-masiva-pdf');
  if (btnCargaMasiva) btnCargaMasiva.style.display = isCerrado ? 'none' : 'inline-flex';
  if (bannerCargaMasiva) bannerCargaMasiva.style.display = isCerrado ? 'none' : 'flex';

  const btnNuevaCompra = document.querySelector('#tab-libro-compras .btn-navy');
  const btnFacturaManual = document.querySelector('#tab-libro-compras button[onclick*="openModalNuevaCompra(\'MERCANCIA\')"]');
  const btnLlamarMerc = document.querySelector('#tab-libro-compras button[onclick*="openModalImportarEntradaTienda"]');
  if (btnNuevaCompra) btnNuevaCompra.style.display = isCerrado ? 'none' : 'inline-flex';
  if (btnFacturaManual) btnFacturaManual.style.display = isCerrado ? 'none' : 'inline-flex';
  if (btnLlamarMerc) btnLlamarMerc.style.display = isCerrado ? 'none' : 'inline-flex';

  document.getElementById('kpi-compras-periodo-sub').textContent = periodo === 'TODOS' ? 'Histórico Consolidado 2026' : `Período Fiscal: ${periodo}`;

  try {
    let url = `/api/fiscal/libro-compras?`;
    if (periodo !== 'TODOS') url += `periodo=${periodo}&`;
    if (tipo !== 'TODOS') url += `tipo_servicio=${tipo}&`;

    const res = await fetch(url);
    const data = await res.json();
    if (!res.ok || !Array.isArray(data)) {
      throw new Error(data?.error || 'Error obteniendo Libro de Compras');
    }
    // Ordenamiento estricto por fecha de emisión de factura (SENIAT Art. 75-76 RLIVA) y correlativo de operación
    data.sort((a, b) => {
      const fA = String(a.fecha || '').slice(0, 10);
      const fB = String(b.fecha || '').slice(0, 10);
      if (fA !== fB) return fA.localeCompare(fB);
      return (Number(a.nro_operacion || a.id) || 0) - (Number(b.nro_operacion || b.id) || 0);
    });
    fiscalStateNew.compras = data;
    renderLibroCompras(data);
  } catch (err) {
    console.error('Error cargando libro de compras:', err);
    tbody.innerHTML = `<tr><td colspan="13" class="text-center" style="color: #dc2626;">Error cargando libro de compras: ${err.message}</td></tr>`;
  }
}

function renderLibroCompras(compras) {
  const tbody = document.getElementById('tbody-libro-compras');
  if (!tbody) return;

  if (!Array.isArray(compras) || compras.length === 0) {
    tbody.innerHTML = `<tr><td colspan="13" class="text-center" style="padding: 28px 16px; color: var(--text-muted);">
      <div style="font-size: 1.05rem; font-weight: 600; color: #475569; margin-bottom: 6px;">No hay facturas registradas para el período y filtro seleccionados.</div>
      <div style="font-size: 0.82rem; margin-bottom: 14px;">Puedes cargar facturas en lote (.PDF) con extracción automática o asentar manualmente:</div>
      <div style="display: flex; gap: 8px; flex-wrap: wrap; justify-content: center; align-items: center;">
        <button type="button" class="btn btn-sm" onclick="abrirModalCargaMasivaPDF()" style="background: linear-gradient(135deg, #0284c7 0%, #0369a1 100%); color: #fff; font-weight: 700; border-radius: 6px; padding: 6px 14px; border: none; cursor: pointer; box-shadow: 0 2px 4px rgba(2,132,199,0.3);">
          📂 Cargar Lote Facturas PDF (Extractor)
        </button>
        <button type="button" class="btn btn-sm" onclick="openModalImportarEntradaTienda()" style="background: #166534; color: #fff; font-weight: 700; border-radius: 6px; padding: 6px 14px; border: none; cursor: pointer;">
          🔗 1. Llamar Entrada (Tienda)
        </button>
        <button type="button" class="btn btn-sm" onclick="openModalNuevaCompra('GASTO')" style="background: #000080; color: #fff; font-weight: 700; border-radius: 6px; padding: 6px 14px; border: none; cursor: pointer;">
          ⚖️ 2. Cargar Gasto / Activo
        </button>
        <button type="button" class="btn btn-sm" onclick="openModalNuevaCompra('MERCANCIA')" style="background: #f1f5f9; color: #334155; font-weight: 700; border-radius: 6px; padding: 6px 14px; border: 1px solid #cbd5e1; cursor: pointer;">
          + Factura Manual
        </button>
      </div>
    </td></tr>`;
    document.getElementById('kpi-compras-count').textContent = '0';
    document.getElementById('kpi-compras-base').textContent = '0,00 Bs. ($0.00)';
    document.getElementById('kpi-compras-iva').textContent = '0,00 Bs. ($0.00)';
    if (document.getElementById('kpi-compras-total')) document.getElementById('kpi-compras-total').textContent = '0,00 Bs. ($0.00)';
    if (document.getElementById('kpi-compras-ret')) document.getElementById('kpi-compras-ret').textContent = '0,00 Bs. ($0.00)';
    document.getElementById('tot-compras-base').textContent = '0,00';
    document.getElementById('tot-compras-iva').textContent = '0,00';
    document.getElementById('tot-compras-total').textContent = '0,00';
    if (document.getElementById('tot-compras-islr')) document.getElementById('tot-compras-islr').textContent = '0,00';
    if (document.getElementById('tot-compras-ret')) document.getElementById('tot-compras-ret').textContent = '0,00';
    return;
  }

  let totBase = 0, totBaseUsd = 0;
  let totIva = 0, totIvaUsd = 0;
  let totTotal = 0, totTotalUsd = 0;
  let totIslr = 0, totIslrUsd = 0;

  tbody.innerHTML = compras.map((c, index) => {
    const baseBs = Number(c.base_imponible_bs || 0);
    const ivaBs = Number(c.iva_bs || 0);
    const totalBs = Number(c.total_bs || (baseBs + ivaBs));
    const islrBs = Number(c.islr_retenido_bs || 0);
    const tasa = Number(c.tasa_bcv || c.tasa_bcv_cierre || 68.50);

    const baseUsd = Number(c.base_imponible_divisa || (tasa > 0 ? baseBs / tasa : 0));
    const ivaUsd = Number(c.monto_iva_divisa || (tasa > 0 ? ivaBs / tasa : 0));
    const totalUsd = Number(c.total_divisa || (tasa > 0 ? totalBs / tasa : 0));
    const islrUsd = Number(c.islr_retenido_divisa || (tasa > 0 ? islrBs / tasa : 0));

    totBase += baseBs; totBaseUsd += baseUsd;
    totIva += ivaBs; totIvaUsd += ivaUsd;
    totTotal += totalBs; totTotalUsd += totalUsd;
    totIslr += islrBs; totIslrUsd += islrUsd;

    const isGastos = c.aplica_inventario === 0;
    const isConciliado = c.estatus_conciliacion === 'CONCILIADO' || Boolean(c.movimiento_id);
    const tipoStr = String(c.tipo_servicio || 'MERCANCIA_REPUESTOS').replace(/_/g, ' ');
    const tipoBadge = isGastos
      ? `<span class="badge" style="background:#fef3c7; color:#92400e; font-size:10px;">📑 ${tipoStr}</span>`
      : (isConciliado
        ? `<span class="badge" style="background:#dcfce7; color:#166534; font-size:10px;">✅ INV. CRUZADO (TIENDA)</span>`
        : `<span class="badge" style="background:#e0f2fe; color:#0369a1; font-size:10px;">📦 REPUESTOS / MERCANCÍA</span>`);

    const isRowCerrada = isPeriodoFiscalDeclarado(c.periodo);
    const actionsCol = isRowCerrada
      ? `<span class="badge" style="background:#f1f5f9; color:#475569; font-size:10.5px; padding:3px 7px; border:1px solid #cbd5e1; font-weight:700;">🔒 Declarado</span>`
      : `<button class="btn btn-sm btn-secondary" title="Editar Factura de Compra" onclick="editarCompra(${c.id})" style="padding: 3px 8px; font-size: 11px; font-weight:600; margin-right:3px;">
           ✏️ Editar
         </button>
         <button class="btn btn-sm" title="Emitir Comprobante de Retención ISLR (PA SNAT/2026/00093) a esta factura" onclick="emitirISLRDesdeFacturaCompra(${c.id})" style="padding: 3px 8px; font-size: 11px; background:#1e3a8a; color:#ffffff; font-weight:700; border-radius:4px; border:none; margin-right:3px;">
           🧾 Ret. ISLR
         </button>
         <button class="btn btn-sm btn-secondary" title="Eliminar Factura" onclick="eliminarFacturaCompra(${c.id})" style="padding: 3px 7px; font-size: 11px; color:#dc2626;">
           ✕
         </button>`;

    return `
      <tr>
        <td class="text-center font-bold">${c.nro_operacion || (index + 1)}</td>
        <td>
          <div style="font-weight:600;">${c.fecha || '-'}</div>
          <div style="font-size:0.68rem; color:#64748b;">BCV: Bs. ${tasa.toFixed(2)}</div>
        </td>
        <td class="font-mono font-bold" style="color: #0f172a;">${c.rif}</td>
        <td><strong>${c.razon_social}</strong></td>
        <td class="font-mono font-bold">${c.nro_factura || '-'}</td>
        <td class="font-mono text-muted">${c.nro_control || '-'}</td>
        <td class="text-right font-mono font-bold">
          <div>Bs. ${baseBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:0.70rem; color:#64748b; font-weight:500;">($${baseUsd.toFixed(2)})</div>
        </td>
        <td class="text-center font-mono">${((c.alicuota !== undefined && c.alicuota !== null ? Number(c.alicuota) : 0.16) * 100).toFixed(0)}%</td>
        <td class="text-right font-mono font-bold">
          <div>Bs. ${ivaBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:0.70rem; color:#64748b; font-weight:500;">($${ivaUsd.toFixed(2)})</div>
        </td>
        <td class="text-right font-mono font-bold">
          <div>Bs. ${totalBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:0.70rem; color:#059669; font-weight:600;">($${totalUsd.toFixed(2)})</div>
        </td>
        <td class="text-right font-mono font-bold">
          ${islrBs > 0 ? `
            <div style="color:#1e3a8a;">Bs. ${islrBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
            <div style="font-size:0.68rem; color:#1e40af; font-weight:700;">🧾 ISLR Dto. 1.808 ($${islrUsd.toFixed(2)})</div>
          ` : `
            <div style="color:#64748b;">0,00 Bs.</div>
            <div style="font-size:0.68rem; color:#94a3b8; font-weight:500;">No Aplica</div>
          `}
        </td>
        <td>${tipoBadge}</td>
        <td class="text-center" style="white-space:nowrap;">
          ${actionsCol}
        </td>
      </tr>
    `;
  }).join('');

  document.getElementById('kpi-compras-count').textContent = compras.length.toString();
  document.getElementById('kpi-compras-base').innerHTML = `Bs. ${totBase.toLocaleString('es-VE', { minimumFractionDigits: 2 })} <span style="font-size:0.78rem; color:#0369a1;">($${totBaseUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</span>`;
  document.getElementById('kpi-compras-iva').innerHTML = `Bs. ${totIva.toLocaleString('es-VE', { minimumFractionDigits: 2 })} <span style="font-size:0.78rem; color:#166534;">($${totIvaUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</span>`;
  
  const elTotKpi = document.getElementById('kpi-compras-total') || document.getElementById('kpi-compras-ret');
  if (elTotKpi) {
    elTotKpi.innerHTML = `Bs. ${totTotal.toLocaleString('es-VE', { minimumFractionDigits: 2 })} <span style="font-size:0.78rem; color:#0f766e;">($${totTotalUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</span>`;
  }

  document.getElementById('tot-compras-base').innerHTML = `<div>Bs. ${totBase.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#0369a1;">($${totBaseUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
  document.getElementById('tot-compras-iva').innerHTML = `<div>Bs. ${totIva.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#166534;">($${totIvaUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
  document.getElementById('tot-compras-total').innerHTML = `<div>Bs. ${totTotal.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#059669;">($${totTotalUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
  
  const elTotIslr = document.getElementById('tot-compras-islr') || document.getElementById('tot-compras-ret');
  if (elTotIslr) {
    elTotIslr.innerHTML = `<div>Bs. ${totIslr.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#1e3a8a;">($${totIslrUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
  }
}

function filterLibroComprasLocal() {
  const search = (document.getElementById('compras-search')?.value || '').toLowerCase();
  if (!search) {
    renderLibroCompras(fiscalStateNew.compras);
    return;
  }
  const filtered = fiscalStateNew.compras.filter(c => {
    return (c.razon_social || '').toLowerCase().includes(search) ||
      (c.rif || '').toLowerCase().includes(search) ||
      (c.nro_factura || '').toLowerCase().includes(search);
  });
  renderLibroCompras(filtered);
}

let entradasTiendaCache = [];
let salidasTiendaCache = [];
let entradasTiendaPendientesCache = [];
let entradasTiendaPendientesFiltradas = [];

function openModalNuevaCompra(modo = 'MERCANCIA') {
  document.getElementById('form-nueva-compra').reset();
  const idInput = document.getElementById('m-comp-id');
  if (idInput) idInput.value = '';
  document.getElementById('m-comp-movimiento-id').value = '';

  const titleEl = document.getElementById('modal-compra-title');
  if (titleEl) {
    titleEl.textContent = 'Registrar Factura en Libro de Compras Fiscal';
  }
  const btnSave = document.getElementById('btn-save-compra');
  if (btnSave) {
    btnSave.textContent = '💾 Guardar Factura en Libro de Compras';
    btnSave.disabled = false;
  }
  const bannerModo = document.getElementById('modal-compra-modo-banner');
  if (bannerModo) bannerModo.style.display = 'none';

  const badge = document.getElementById('badge-entrada-vinculada');
  if (badge) badge.style.display = 'none';

  const periodoActivo = document.getElementById('compras-periodo-select')?.value;
  const targetPeriodo = (periodoActivo && periodoActivo !== 'TODOS') ? periodoActivo : getPeriodoActivoFiscal();
  document.getElementById('m-comp-periodo').value = targetPeriodo;

  const today = getHoyLocalISO();
  const targetFecha = (targetPeriodo === getPeriodoActivoFiscal()) ? getFechaActivaFiscal() : (targetPeriodo ? `${targetPeriodo}-15` : today);

  document.getElementById('m-comp-fecha').value = targetFecha;
  if (document.getElementById('m-comp-fecha-recepcion')) {
    document.getElementById('m-comp-fecha-recepcion').value = targetFecha;
  }
  if (document.getElementById('m-comp-fecha-tasa')) {
    document.getElementById('m-comp-fecha-tasa').value = targetFecha;
  }

  // Tasa BCV Oficial por defecto: usa la configurada o la oficial del período/fecha
  const tasaVal = getTasaBcvPorFechaOPeriodo(targetFecha);
  if (document.getElementById('m-comp-tasa-bcv')) {
    document.getElementById('m-comp-tasa-bcv').value = Number(tasaVal).toFixed(4);
  }

  if (document.getElementById('m-comp-modo-moneda')) {
    document.getElementById('m-comp-modo-moneda').value = 'BS';
  }

  setModoModalCompra(modo);
  calcularIvaCompra('BS');
  cargarEntradasPendientesTienda();
  document.getElementById('modal-nueva-compra').style.display = 'flex';
}

function onCambioPeriodoModalCompra() {
  const per = document.getElementById('m-comp-periodo')?.value;
  if (!per) return;
  const targetFecha = `${per}-15`;
  const fFac = document.getElementById('m-comp-fecha');
  const fRec = document.getElementById('m-comp-fecha-recepcion');
  const fTasa = document.getElementById('m-comp-fecha-tasa');
  const tasaInput = document.getElementById('m-comp-tasa-bcv');

  if (fFac && !fFac.value.startsWith(per)) fFac.value = targetFecha;
  if (fRec && !fRec.value.startsWith(per)) fRec.value = targetFecha;
  if (fTasa) fTasa.value = fFac ? fFac.value : targetFecha;

  const tasaVal = getTasaBcvPorFechaOPeriodo(fFac ? fFac.value : targetFecha);
  if (tasaInput) tasaInput.value = Number(tasaVal).toFixed(4);

  calcularIvaCompra();
  cargarEntradasPendientesTienda();
}

function onCambioFechaFacturaCompra() {
  const fFac = document.getElementById('m-comp-fecha')?.value;
  if (!fFac) return;
  const fTasa = document.getElementById('m-comp-fecha-tasa');
  const tasaInput = document.getElementById('m-comp-tasa-bcv');
  const fRec = document.getElementById('m-comp-fecha-recepcion');

  if (fTasa) fTasa.value = fFac;
  if (fRec && !fRec.value) fRec.value = fFac;

  const tasaVal = getTasaBcvPorFechaOPeriodo(fFac);
  if (tasaInput) tasaInput.value = Number(tasaVal).toFixed(4);

  const per = fFac.slice(0, 7);
  const selPer = document.getElementById('m-comp-periodo');
  if (selPer && Array.from(selPer.options).some(o => o.value === per)) {
    selPer.value = per;
  }

  calcularIvaCompra();
}

function onCambioFechaRecepcionCompra() {
  calcularIvaCompra();
}

function onCambioModoMonedaCompra() {
  const modo = document.getElementById('m-comp-modo-moneda')?.value || 'BS';
  const baseBsEl = document.getElementById('m-comp-base');
  const baseDivEl = document.getElementById('m-comp-base-divisa');
  const tasa = parseFloat(document.getElementById('m-comp-tasa-bcv')?.value) || getTasaBcvPorFechaOPeriodo();
  if (modo === 'DIVISA') {
    if (baseDivEl && (!baseDivEl.value || Number(baseDivEl.value) === 0) && Number(baseBsEl?.value || 0) > 0 && tasa > 0) {
      baseDivEl.value = (Number(baseBsEl.value) / tasa).toFixed(2);
    }
    baseDivEl?.focus();
    calcularIvaCompra('USD');
  } else {
    if (baseBsEl && (!baseBsEl.value || Number(baseBsEl.value) === 0) && Number(baseDivEl?.value || 0) > 0 && tasa > 0) {
      baseBsEl.value = (Number(baseDivEl.value) * tasa).toFixed(2);
    }
    baseBsEl?.focus();
    calcularIvaCompra('BS');
  }
}

function setModoModalCompra(modo) {
  const boxBuscador = document.getElementById('box-buscador-entrada-tienda');
  const btnMerc = document.getElementById('btn-modo-mercancia');
  const btnGasto = document.getElementById('btn-modo-gasto');
  const btnActivo = document.getElementById('btn-modo-activo');
  const chkInv = document.getElementById('m-comp-aplica-inv');
  const chkIslr = document.getElementById('m-comp-ir-islr');
  const selTipo = document.getElementById('m-comp-tipo');

  [btnMerc, btnGasto, btnActivo].forEach(b => {
    if (b) {
      b.style.background = '#f8fafc';
      b.style.borderColor = '#cbd5e1';
      b.style.color = '#1e293b';
      b.classList.remove('active');
    }
  });

  if (modo === 'GASTO') {
    if (boxBuscador) boxBuscador.style.display = 'none';
    if (btnGasto) {
      btnGasto.style.background = 'var(--ucg-navy)';
      btnGasto.style.borderColor = 'var(--ucg-navy)';
      btnGasto.style.color = '#ffffff';
      btnGasto.classList.add('active');
    }
    if (chkInv) chkInv.checked = false;
    if (chkIslr) chkIslr.checked = true;
    if (selTipo) selTipo.value = 'SERVICIOS_CONTABLES_Y_LEGALES';
    desvincularEntradaTienda();
  } else if (modo === 'ACTIVO') {
    if (boxBuscador) boxBuscador.style.display = 'none';
    if (btnActivo) {
      btnActivo.style.background = 'var(--ucg-navy)';
      btnActivo.style.borderColor = 'var(--ucg-navy)';
      btnActivo.style.color = '#ffffff';
      btnActivo.classList.add('active');
    }
    if (chkInv) chkInv.checked = false;
    if (chkIslr) chkIslr.checked = false;
    if (selTipo) selTipo.value = 'ACTIVO_FIJO_EQUIPOS';
    desvincularEntradaTienda();
  } else {
    if (boxBuscador) boxBuscador.style.display = 'block';
    if (btnMerc) {
      btnMerc.style.background = 'var(--ucg-navy)';
      btnMerc.style.borderColor = 'var(--ucg-navy)';
      btnMerc.style.color = '#ffffff';
      btnMerc.classList.add('active');
    }
    if (chkInv) chkInv.checked = true;
    if (chkIslr) chkIslr.checked = false;
    if (selTipo) selTipo.value = 'MERCANCIA_REPUESTOS';
  }
}

async function cargarEntradasPendientesTienda() {
  const tbody = document.getElementById('tbody-entradas-pendientes-tienda');
  const badgeContador = document.getElementById('badge-contador-pendientes');
  const perFiltro = document.getElementById('m-comp-filtro-periodo')?.value || 'TODOS';

  if (!tbody) return;
  tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 12px; color: #64748b;">Consultando entradas pendientes...</td></tr>`;

  try {
    const url = `/api/fiscal/entradas-tienda?soloPendientes=true&periodo=${encodeURIComponent(perFiltro)}`;
    const res = await fetch(url);
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || `Error ${res.status}`);
    }
    const rows = await res.json();
    entradasTiendaPendientesCache = Array.isArray(rows) ? rows : [];
    entradasTiendaPendientesFiltradas = [...entradasTiendaPendientesCache];

    if (badgeContador) {
      badgeContador.textContent = `${entradasTiendaPendientesCache.length} pendientes`;
    }

    renderTablaEntradasPendientesModal();
  } catch (err) {
    console.error('Error al cargar entradas pendientes:', err);
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 12px; color: #dc2626;">Error al cargar lista de entradas de almacén</td></tr>`;
  }
}

function filtrarEntradasPendientesTienda(query = '') {
  const q = query.trim().toLowerCase();
  if (!q) {
    entradasTiendaPendientesFiltradas = [...entradasTiendaPendientesCache];
  } else {
    entradasTiendaPendientesFiltradas = entradasTiendaPendientesCache.filter(r => {
      const matchDoc = (r.nro_factura_tienda || r.numero_documento || '').toLowerCase().includes(q);
      const matchRif = (r.rif || '').toLowerCase().includes(q);
      const matchProv = (r.razon_social || '').toLowerCase().includes(q);
      const matchProds = (r.resumen_productos || '').toLowerCase().includes(q);
      return matchDoc || matchRif || matchProv || matchProds;
    });
  }
  renderTablaEntradasPendientesModal();
}

function renderTablaEntradasPendientesModal() {
  const tbody = document.getElementById('tbody-entradas-pendientes-tienda');
  if (!tbody) return;

  if (entradasTiendaPendientesFiltradas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="padding: 14px; color: #64748b;">No hay entradas pendientes en este período o filtro.</td></tr>`;
    return;
  }

  tbody.innerHTML = entradasTiendaPendientesFiltradas.map((r, idx) => {
    const baseBs = Number(r.base_imponible_bs || (r.base_imponible_divisa * r.tasa_bcv) || 0);
    const baseUsd = Number(r.base_imponible_divisa || r.total_usd || 0);
    const tasa = Number(r.tasa_bcv_factura || r.tasa_bcv || 0);

    return `
      <tr style="cursor: pointer; border-bottom: 1px solid #e2e8f0;" onmouseover="this.style.background='#f0fdf4'" onmouseout="this.style.background='#ffffff'">
        <td class="font-mono" style="padding: 6px 10px; font-weight: 600;">${r.fecha_recepcion || r.fecha}</td>
        <td class="font-mono font-bold" style="padding: 6px 10px; color: #0B2447;">${r.nro_factura_tienda || r.numero_documento}</td>
        <td style="padding: 6px 10px;">
          <strong style="color: #1e293b;">${r.razon_social}</strong>
          <div style="font-size: 0.7rem; color: #64748b; font-family: monospace;">${r.rif}</div>
        </td>
        <td class="text-center" style="padding: 6px 10px;">
          <span class="badge" style="background: #e0f2fe; color: #0369a1; font-size: 10px; font-weight: 700;">${r.total_unidades} unds</span>
          <div style="font-size: 0.68rem; color: #64748b; max-width: 140px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${r.resumen_productos || ''}">${r.resumen_productos || ''}</div>
        </td>
        <td style="padding: 6px 10px; text-align: right;">
          <div style="font-family: monospace; font-weight: 700; color: #0B2447;">Bs. ${fmtBs(baseBs)}</div>
          <div style="font-size: 0.7rem; color: #166534; font-family: monospace;">$${baseUsd.toFixed(2)} USD (BCV: ${tasa.toFixed(2)})</div>
        </td>
        <td class="text-center" style="padding: 6px 10px;">
          <button type="button" class="btn btn-sm btn-emerald" onclick="seleccionarEntradaPendienteTienda(${idx})" style="padding: 4px 10px; font-size: 11px; font-weight: 700; white-space: nowrap;">
            📥 Incorporar
          </button>
        </td>
      </tr>
    `;
  }).join('');
}

function seleccionarEntradaPendienteTienda(idx) {
  const item = entradasTiendaPendientesFiltradas[idx];
  if (!item) return;

  document.getElementById('m-comp-movimiento-id').value = item.movimiento_id || '';
  if (item.periodo) {
    const selPer = document.getElementById('m-comp-periodo');
    if (selPer && Array.from(selPer.options).some(o => o.value === item.periodo)) {
      selPer.value = item.periodo;
    }
  }

  const fFac = item.fecha_factura || item.fecha;
  const fRec = item.fecha_recepcion || item.fecha;
  document.getElementById('m-comp-fecha').value = fFac;
  if (document.getElementById('m-comp-fecha-recepcion')) {
    document.getElementById('m-comp-fecha-recepcion').value = fRec;
  }
  if (document.getElementById('m-comp-fecha-tasa')) {
    document.getElementById('m-comp-fecha-tasa').value = item.fecha_tasa_bcv || fFac;
  }

  if (item.rif && item.rif !== 'S/RIF') document.getElementById('m-comp-rif').value = item.rif;
  if (item.razon_social) document.getElementById('m-comp-razon').value = item.razon_social;

  const numFac = (item.nro_factura_tienda || item.numero_documento || '').replace(/^FACT\s*/i, '').trim();
  document.getElementById('m-comp-factura').value = numFac;
  if (document.getElementById('m-comp-control')) {
    document.getElementById('m-comp-control').value = item.nro_control || '00-';
  }

  // Tasa BCV Oficial
  const tasaAplicar = Number(item.tasa_bcv_factura || item.tasa_bcv || getTasaBcvPorFechaOPeriodo(fFac));
  if (document.getElementById('m-comp-tasa-bcv')) {
    document.getElementById('m-comp-tasa-bcv').value = tasaAplicar.toFixed(4);
  }

  // Base Imponible
  const baseBs = Number(item.base_imponible_bs || (item.base_imponible_divisa * tasaAplicar) || 0);
  const baseUsd = Number(item.base_imponible_divisa || (tasaAplicar > 0 ? baseBs / tasaAplicar : 0));

  if (document.getElementById('m-comp-base')) {
    document.getElementById('m-comp-base').value = baseBs > 0 ? baseBs.toFixed(2) : '';
  }
  if (document.getElementById('m-comp-base-divisa')) {
    document.getElementById('m-comp-base-divisa').value = baseUsd > 0 ? baseUsd.toFixed(2) : '';
  }

  document.getElementById('m-comp-tipo').value = item.tipo_servicio || 'MERCANCIA_REPUESTOS';
  document.getElementById('m-comp-aplica-inv').checked = true;
  document.getElementById('m-comp-obs').value = `Cruzado con Entrada de Almacén #${item.movimiento_id} (${item.total_unidades} repuestos ingresados en tienda)`;

  calcularIvaCompra('BS');

  // Mostrar Banner de vinculación
  const badge = document.getElementById('badge-entrada-vinculada');
  const texto = document.getElementById('texto-entrada-vinculada');
  if (badge && texto) {
    texto.innerHTML = `<strong>✅ Entrada #${item.movimiento_id} vinculada:</strong> Doc. <strong>${item.nro_factura_tienda || item.numero_documento}</strong> • Proveedor: <strong>${item.razon_social}</strong> (${item.total_unidades} repuestos). Base: Bs. ${fmtBs(baseBs)} ($${baseUsd.toFixed(2)} USD).`;
    badge.style.display = 'flex';
  }

  // Minimizar lista de pendientes para que el usuario vea el formulario listo
  const wrapper = document.getElementById('wrapper-lista-entradas-pendientes');
  if (wrapper) wrapper.style.display = 'none';
  const btnToggle = document.getElementById('btn-toggle-pendientes');
  if (btnToggle) btnToggle.textContent = '👁️ Mostrar Lista de Pendientes';

  document.getElementById('m-comp-base')?.focus();
  verificarFacturaCompraDuplicadaUI();
}

function desvincularEntradaTienda() {
  document.getElementById('m-comp-movimiento-id').value = '';
  const badge = document.getElementById('badge-entrada-vinculada');
  if (badge) badge.style.display = 'none';

  const alertBox = document.getElementById('alerta-duplicado-compra');
  if (alertBox) alertBox.style.display = 'none';
  const inputFact = document.getElementById('m-comp-factura');
  if (inputFact) {
    inputFact.style.borderColor = '';
    inputFact.style.backgroundColor = '';
  }
  const btnSave = document.getElementById('btn-save-compra');
  if (btnSave) {
    btnSave.disabled = false;
    btnSave.textContent = 'Guardar en Libro de Compras';
    btnSave.style.opacity = '1';
    btnSave.style.cursor = 'pointer';
  }

  const wrapper = document.getElementById('wrapper-lista-entradas-pendientes');
  if (wrapper) wrapper.style.display = 'block';
  const btnToggle = document.getElementById('btn-toggle-pendientes');
  if (btnToggle) btnToggle.textContent = '👁️ Ocultar Lista';
}

function toggleVistaEntradasPendientes() {
  const wrapper = document.getElementById('wrapper-lista-entradas-pendientes');
  const btnToggle = document.getElementById('btn-toggle-pendientes');
  if (!wrapper) return;
  const isHidden = wrapper.style.display === 'none';
  wrapper.style.display = isHidden ? 'block' : 'none';
  if (btnToggle) {
    btnToggle.textContent = isHidden ? '👁️ Ocultar Lista' : '👁️ Mostrar Lista';
  }
}

async function buscarEntradasTiendaParaCompra(query = '') {
  filtrarEntradasPendientesTienda(query);
}

function seleccionarEntradaTiendaEnCompra(idx, fromFullModal = false) {
  const item = entradasTiendaCache[idx];
  if (!item) return;

  if (item.libro_compra_id) {
    if (fromFullModal) closeModal('modal-cruce-entradas-tienda');
    editarCompra(item.libro_compra_id);
    return;
  }

  if (fromFullModal) {
    closeModal('modal-cruce-entradas-tienda');
    openModalNuevaCompra('MERCANCIA');
  }

  document.getElementById('m-comp-movimiento-id').value = item.movimiento_id || '';
  if (item.periodo) {
    const selPer = document.getElementById('m-comp-periodo');
    if (selPer && Array.from(selPer.options).some(o => o.value === item.periodo)) {
      selPer.value = item.periodo;
    }
  }

  const fFac = item.fecha_factura || item.fecha;
  const fRec = item.fecha_recepcion || item.fecha;
  document.getElementById('m-comp-fecha').value = fFac;
  if (document.getElementById('m-comp-fecha-recepcion')) {
    document.getElementById('m-comp-fecha-recepcion').value = fRec;
  }
  if (document.getElementById('m-comp-fecha-tasa')) {
    document.getElementById('m-comp-fecha-tasa').value = item.fecha_tasa_bcv || fFac;
  }

  if (item.rif && item.rif !== 'S/RIF') document.getElementById('m-comp-rif').value = item.rif;
  if (item.razon_social) document.getElementById('m-comp-razon').value = item.razon_social;

  const numFac = (item.nro_factura_tienda || item.numero_documento || '').replace(/^FACT\s*/i, '').trim();
  document.getElementById('m-comp-factura').value = numFac;
  if (document.getElementById('m-comp-control')) {
    document.getElementById('m-comp-control').value = item.nro_control || '00-';
  }

  const tasaAplicar = Number(item.tasa_bcv_factura || item.tasa_bcv || getTasaBcvPorFechaOPeriodo(fFac));
  if (document.getElementById('m-comp-tasa-bcv')) {
    document.getElementById('m-comp-tasa-bcv').value = tasaAplicar.toFixed(4);
  }

  const baseBs = Number(item.base_imponible_bs || (item.base_imponible_divisa * tasaAplicar) || 0);
  const baseUsd = Number(item.base_imponible_divisa || (tasaAplicar > 0 ? baseBs / tasaAplicar : 0));

  if (document.getElementById('m-comp-base')) {
    document.getElementById('m-comp-base').value = baseBs > 0 ? baseBs.toFixed(2) : '';
  }
  if (document.getElementById('m-comp-base-divisa')) {
    document.getElementById('m-comp-base-divisa').value = baseUsd > 0 ? baseUsd.toFixed(2) : '';
  }

  document.getElementById('m-comp-tipo').value = item.tipo_servicio || 'MERCANCIA_REPUESTOS';
  document.getElementById('m-comp-aplica-inv').checked = true;
  document.getElementById('m-comp-obs').value = `Cruzado con Entrada de Tienda #${item.movimiento_id} (${item.total_unidades} unds ingresadas por asistente)`;

  calcularIvaCompra('BS');

  const badge = document.getElementById('badge-entrada-vinculada');
  const texto = document.getElementById('texto-entrada-vinculada');
  if (badge && texto) {
    texto.innerHTML = `<strong>✅ Entrada #${item.movimiento_id} vinculada:</strong> Doc. <strong>${item.nro_factura_tienda || item.numero_documento}</strong> • Proveedor: <strong>${item.razon_social}</strong> (${item.total_unidades} repuestos). Base: Bs. ${fmtBs(baseBs)} ($${baseUsd.toFixed(2)} USD).`;
    badge.style.display = 'flex';
  }

  document.getElementById('m-comp-base')?.focus();
}

async function openModalImportarEntradaTienda() {
  const periodoActivo = document.getElementById('compras-periodo-select')?.value || 'TODOS';
  const selPeriodo = document.getElementById('filtro-tienda-ent-periodo');
  if (selPeriodo) {
    selPeriodo.value = (periodoActivo && periodoActivo !== 'TODOS') ? periodoActivo : 'TODOS';
  }
  const qInput = document.getElementById('filtro-tienda-ent-q');
  if (qInput) qInput.value = '';
  document.getElementById('modal-cruce-entradas-tienda').style.display = 'flex';
  await cargarTablaEntradasTiendaModal();
}

async function cargarTablaEntradasTiendaModal() {
  const tbody = document.getElementById('tbody-modal-entradas-tienda');
  if (!tbody) return;

  const periodo = document.getElementById('filtro-tienda-ent-periodo')?.value || 'TODOS';
  const q = document.getElementById('filtro-tienda-ent-q')?.value || '';

  try {
    let url = `/api/fiscal/entradas-tienda?periodo=${encodeURIComponent(periodo)}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    let rows = await res.json();

    if ((!rows || rows.length === 0) && periodo !== 'TODOS' && !q) {
      const resAll = await fetch(`/api/fiscal/entradas-tienda?periodo=TODOS`);
      rows = await resAll.json();
    }

    entradasTiendaCache = rows || [];

    if (entradasTiendaCache.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center">No se encontraron entradas de almacén con ese filtro.</td></tr>`;
      return;
    }

    tbody.innerHTML = entradasTiendaCache.map((r, idx) => {
      const yaConciliada = Boolean(r.libro_compra_id);
      const statusBadge = yaConciliada
        ? `<span class="badge" style="background:#dcfce7; color:#166534;">✅ En Libro Compras</span>`
        : `<span class="badge" style="background:#fef3c7; color:#92400e;">⏳ Pendiente en Libro</span>`;

      return `
        <tr>
          <td class="font-mono">${r.fecha_recepcion || r.fecha}</td>
          <td class="font-mono font-bold" style="color: var(--ucg-navy);">${r.nro_factura_tienda || r.numero_documento}</td>
          <td>
            <strong>${r.razon_social}</strong>
            <div style="font-size: 0.72rem; color: var(--text-muted);">${r.rif}</div>
          </td>
          <td class="text-center">
            <span class="badge" style="background:#e0f2fe; color:#0369a1;">${r.total_unidades} unds (${r.total_items} ítems)</span>
            <div style="font-size: 0.7rem; color: var(--text-muted); max-width: 220px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;" title="${r.resumen_productos || ''}">${r.resumen_productos || ''}</div>
          </td>
          <td class="text-center">${statusBadge}</td>
          <td class="text-center">
            ${yaConciliada ? `
              <button class="btn btn-sm btn-navy" onclick="seleccionarEntradaTiendaEnCompra(${idx}, true)" style="padding: 4px 10px; font-size: 11px; font-weight:700;">
                🔍 Verificar / Editar Compra
              </button>
            ` : `
              <button class="btn btn-sm btn-emerald" onclick="seleccionarEntradaTiendaEnCompra(${idx}, true)" style="padding: 4px 10px; font-size: 11px; font-weight:700;">
                📥 Llamar a Libro Compras
              </button>
            `}
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="color:#dc2626;">Error cargando entradas de tienda</td></tr>`;
  }
}

function calcularIvaCompra(editedField = 'BS') {
  const fFac = document.getElementById('m-comp-fecha')?.value || '';
  const tasa = parseFloat(document.getElementById('m-comp-tasa-bcv')?.value) || getTasaBcvPorFechaOPeriodo(fFac);
  const fechaTasa = document.getElementById('m-comp-fecha-tasa')?.value || fFac;
  const rawAli = document.getElementById('m-comp-alicuota')?.value;
  const ali = (rawAli !== undefined && rawAli !== null && rawAli !== '' && !isNaN(Number(rawAli))) ? Number(rawAli) : 0.16;
  const retPct = parseFloat(document.getElementById('m-comp-ret-pct')?.value) || 0.00;

  const baseBsInput = document.getElementById('m-comp-base');
  const baseDivInput = document.getElementById('m-comp-base-divisa');

  let baseBs = parseFloat(baseBsInput?.value) || 0;
  let baseDiv = parseFloat(baseDivInput?.value) || 0;

  if (editedField === 'USD') {
    baseBs = Number((baseDiv * tasa).toFixed(2));
    if (baseBsInput) baseBsInput.value = baseBs > 0 ? baseBs.toFixed(2) : '';
  } else {
    baseDiv = tasa > 0 ? Number((baseBs / tasa).toFixed(2)) : 0;
    if (baseDivInput && document.activeElement !== baseDivInput) {
      baseDivInput.value = baseDiv > 0 ? baseDiv.toFixed(2) : '';
    }
  }

  const iva = Number((baseBs * ali).toFixed(2));
  const total = Number((baseBs + iva).toFixed(2));
  const ret = Number((iva * retPct).toFixed(2));

  if (document.getElementById('m-comp-iva')) document.getElementById('m-comp-iva').value = iva.toFixed(2);
  if (document.getElementById('m-comp-total')) document.getElementById('m-comp-total').value = total.toFixed(2);
  if (document.getElementById('m-comp-ret')) document.getElementById('m-comp-ret').value = ret.toFixed(2);

  const ivaDiv = tasa > 0 ? (iva / tasa) : 0;
  const totDiv = tasa > 0 ? (total / tasa) : 0;
  const retDiv = tasa > 0 ? (ret / tasa) : 0;

  const lblIvaDiv = document.getElementById('m-comp-iva-divisa-lbl');
  if (lblIvaDiv) lblIvaDiv.textContent = `Ref: $${ivaDiv.toFixed(2)} USD`;

  const lblTotDiv = document.getElementById('m-comp-total-divisa-lbl');
  if (lblTotDiv) lblTotDiv.textContent = `Equivalente: $${totDiv.toFixed(2)} USD`;

  const lblRetDiv = document.getElementById('m-comp-ret-divisa-lbl');
  if (lblRetDiv) lblRetDiv.textContent = `Ref. Retenido: $${retDiv.toFixed(2)} USD`;

  const legend = document.getElementById('m-comp-bcv-legend');
  if (legend) {
    legend.textContent = `🏛️ Tasa BCV Factura: Bs. ${fmtBs(tasa)} por USD (Fecha: ${fechaTasa || 'Hoy'}) • Equiv: Base $${baseDiv.toFixed(2)} + IVA $${ivaDiv.toFixed(2)} = Total $${totDiv.toFixed(2)}`;
  }
}

function autoCompletarProveedorPorRif(rif) {
  if (!rif) return;
  const clean = rif.trim().toUpperCase();
  const prov = state.suppliers.find(s => (s.rif || '').toUpperCase() === clean);
  if (prov) {
    document.getElementById('m-comp-razon').value = prov.razon_social || '';
    if (prov.tipo_servicio) document.getElementById('m-comp-tipo').value = prov.tipo_servicio;
    document.getElementById('m-comp-aplica-inv').checked = (prov.aplica_inventario === 1);
  }
  verificarFacturaCompraDuplicadaUI();
}

let debounceTimerCheckCompra = null;
async function verificarFacturaCompraDuplicadaUI() {
  clearTimeout(debounceTimerCheckCompra);
  debounceTimerCheckCompra = setTimeout(async () => {
    const editId = document.getElementById('m-comp-id')?.value || '';
    const rif = document.getElementById('m-comp-rif')?.value.trim();
    const fact = document.getElementById('m-comp-factura')?.value.trim();
    const ctrl = document.getElementById('m-comp-control')?.value.trim() || '';
    const alertBox = document.getElementById('alerta-duplicado-compra');
    const alertText = document.getElementById('texto-alerta-duplicado-compra');
    const btnSave = document.getElementById('btn-save-compra');
    const inputFact = document.getElementById('m-comp-factura');

    const defaultBtnText = editId ? '💾 Actualizar Factura en Libro de Compras' : '💾 Guardar Factura en Libro de Compras';

    if (!rif || !fact) {
      if (alertBox) alertBox.style.display = 'none';
      if (inputFact) {
        inputFact.style.borderColor = '';
        inputFact.style.backgroundColor = '';
      }
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.textContent = defaultBtnText;
        btnSave.style.opacity = '1';
        btnSave.style.cursor = 'pointer';
      }
      return;
    }

    try {
      const urlCheck = `/api/fiscal/verificar-duplicado-compra?rif=${encodeURIComponent(rif)}&nro_factura=${encodeURIComponent(fact)}&nro_control=${encodeURIComponent(ctrl)}${editId ? `&exclude_id=${editId}` : ''}`;
      const res = await fetch(urlCheck);
      const data = await res.json();

      if (data.duplicado) {
        if (alertBox) {
          alertBox.style.display = 'block';
          if (alertText) alertText.textContent = data.mensaje;
        }
        if (inputFact) {
          inputFact.style.borderColor = '#ef4444';
          inputFact.style.backgroundColor = '#fef2f2';
        }
        if (btnSave) {
          btnSave.disabled = true;
          btnSave.textContent = '⛔ Factura Duplicada - Bloqueada';
          btnSave.style.opacity = '0.55';
          btnSave.style.cursor = 'not-allowed';
        }
        showToast('⚠️ Factura Duplicada: Ya existe en el Libro de Compras', 'error');
      } else {
        if (alertBox) alertBox.style.display = 'none';
        if (inputFact) {
          inputFact.style.borderColor = '#10b981';
          inputFact.style.backgroundColor = '#f0fdf4';
        }
        if (btnSave) {
          btnSave.disabled = false;
          btnSave.textContent = defaultBtnText;
          btnSave.style.opacity = '1';
          btnSave.style.cursor = 'pointer';
        }
      }
    } catch (e) {
      console.warn('Error verificando duplicado compra:', e);
    }
  }, 300);
}

let debounceTimerCheckEntrada = null;
async function verificarEntradaAlmacenDuplicadaUI() {
  clearTimeout(debounceTimerCheckEntrada);
  debounceTimerCheckEntrada = setTimeout(async () => {
    const provId = document.getElementById('ent-proveedor')?.value;
    const doc = document.getElementById('ent-factura')?.value.trim();
    const alertBox = document.getElementById('alerta-duplicado-entrada');
    const alertText = document.getElementById('texto-alerta-duplicado-entrada');
    const submitBtn = document.getElementById('btn-submit-entrada');
    const inputDoc = document.getElementById('ent-factura');

    if (!provId || !doc) {
      if (alertBox) alertBox.style.display = 'none';
      if (inputDoc) {
        inputDoc.style.borderColor = '';
        inputDoc.style.backgroundColor = '';
      }
      if (submitBtn && submitBtn.dataset.bloqueoCuadre !== '1') {
        submitBtn.disabled = false;
        submitBtn.style.opacity = '1';
        submitBtn.style.cursor = 'pointer';
      }
      return;
    }

    // Auto-vincular si el N° de Factura digitado corresponde a una factura pendiente en Libro de Compras
    if (!compraFiscalVinculada && cruceComprasCache && Array.isArray(cruceComprasCache.facturas_pendientes_almacen)) {
      const normNum = s => { const m = String(s || '').match(/(\d+)(?!.*\d)/); return m ? parseInt(m[1], 10) : null; };
      const docNumTyped = normNum(doc);
      const selProvObj = (state.suppliers || []).find(s => String(s.id) === String(provId));
      const provRifClean = String(selProvObj?.rif || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const pendMatch = cruceComprasCache.facturas_pendientes_almacen.find(c => {
        const sameNum = (docNumTyped && normNum(c.nro_factura) === docNumTyped) || (String(c.nro_factura || '').trim().toUpperCase() === doc.toUpperCase());
        if (!sameNum) return false;
        if (!provRifClean || !c.rif) return true;
        return String(c.rif).toLowerCase().replace(/[^a-z0-9]/g, '') === provRifClean;
      });
      if (pendMatch) {
        seleccionarFacturaCompraParaDetallar(pendMatch.libro_compra_id);
        return;
      }
    }

    try {
      const res = await fetch(`/api/movimientos/verificar-duplicado-entrada?proveedor_id=${encodeURIComponent(provId)}&numero_documento=${encodeURIComponent(doc)}`);
      const data = await res.json();

      if (data.duplicado) {
        if (alertBox) {
          alertBox.style.display = 'block';
          if (alertText) alertText.textContent = data.mensaje;
        }
        if (inputDoc) {
          inputDoc.style.borderColor = '#ef4444';
          inputDoc.style.backgroundColor = '#fef2f2';
        }
        if (submitBtn) {
          submitBtn.disabled = true;
          submitBtn.textContent = '⛔ Entrada Duplicada - Bloqueada';
          submitBtn.style.opacity = '0.55';
          submitBtn.style.cursor = 'not-allowed';
        }
        showToast('⚠️ Entrada Duplicada: Esta factura ya tiene ingreso físico en Almacén', 'error');
      } else {
        if (alertBox) alertBox.style.display = 'none';
        if (inputDoc) {
          inputDoc.style.borderColor = '#10b981';
          inputDoc.style.backgroundColor = '#f0fdf4';
        }
        if (submitBtn && submitBtn.textContent.includes('Duplicada')) {
          submitBtn.innerHTML = `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"></polyline></svg> Registrar Entrada en Almacén`;
        }
        calculateEntryTotals(true);
      }
    } catch (e) {
      console.warn('Error verificando duplicado entrada:', e);
    }
  }, 300);
}

async function guardarNuevaCompra(e) {
  e.preventDefault();
  const editId = document.getElementById('m-comp-id')?.value || '';
  const btn = document.getElementById('btn-save-compra');
  btn.disabled = true;
  btn.textContent = editId ? 'Actualizando...' : 'Guardando...';

  const fFac = document.getElementById('m-comp-fecha').value;
  const fRec = document.getElementById('m-comp-fecha-recepcion')?.value || fFac;
  const tasa = parseFloat(document.getElementById('m-comp-tasa-bcv')?.value) || getTasaBcvPorFechaOPeriodo(fFac);
  const baseBs = parseFloat(document.getElementById('m-comp-base').value) || 0;
  const baseDiv = parseFloat(document.getElementById('m-comp-base-divisa')?.value) || (tasa > 0 ? Number((baseBs / tasa).toFixed(2)) : 0);
  const ivaBs = parseFloat(document.getElementById('m-comp-iva').value) || 0;
  const totalBs = parseFloat(document.getElementById('m-comp-total').value) || 0;
  const retBs = parseFloat(document.getElementById('m-comp-ret').value) || 0;

  const rawAliCompra = document.getElementById('m-comp-alicuota')?.value;
  const aliCompra = (rawAliCompra !== undefined && rawAliCompra !== null && rawAliCompra !== '' && !isNaN(Number(rawAliCompra))) ? Number(rawAliCompra) : 0.16;

  const data = {
    periodo: document.getElementById('m-comp-periodo').value,
    fecha: fFac,
    fecha_recepcion: fRec,
    rif: document.getElementById('m-comp-rif').value.trim().toUpperCase(),
    razon_social: document.getElementById('m-comp-razon').value.trim(),
    nro_factura: document.getElementById('m-comp-factura').value.trim(),
    nro_control: document.getElementById('m-comp-control')?.value.trim() || null,
    tipo_transaccion: '01-reg',
    tasa_bcv: tasa,
    fecha_tasa_bcv: document.getElementById('m-comp-fecha-tasa')?.value || fFac,
    moneda_operacion: document.getElementById('m-comp-modo-moneda')?.value === 'DIVISA' ? 'USD' : 'BS',
    base_imponible_bs: baseBs,
    base_imponible_divisa: baseDiv,
    alicuota: aliCompra,
    iva_bs: ivaBs,
    monto_iva_divisa: tasa > 0 ? Number((ivaBs / tasa).toFixed(2)) : 0,
    total_bs: totalBs,
    total_divisa: tasa > 0 ? Number((totalBs / tasa).toFixed(2)) : 0,
    iva_retenido_bs: retBs,
    iva_retenido_divisa: tasa > 0 ? Number((retBs / tasa).toFixed(2)) : 0,
    tipo_servicio: document.getElementById('m-comp-tipo').value,
    aplica_inventario: document.getElementById('m-comp-aplica-inv').checked ? 1 : 0,
    movimiento_id: document.getElementById('m-comp-movimiento-id')?.value || null,
    observaciones_cruce: document.getElementById('m-comp-obs').value.trim()
  };

  try {
    const url = editId ? `/api/fiscal/libro-compras/${editId}` : '/api/fiscal/libro-compras';
    const method = editId ? 'PUT' : 'POST';
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Error al guardar factura');

    showToast(editId ? 'Factura actualizada con éxito en el Libro de Compras' : 'Factura registrada con éxito en el Libro de Compras', 'success');
    const irAIslr = document.getElementById('m-comp-ir-islr')?.checked;
    const newCompraId = editId ? Number(editId) : result.id;
    closeModal('modal-nueva-compra');
    await loadCatalogs(); // refresh supplier list
    await loadLibroCompras();
    if (irAIslr && newCompraId && !editId) {
      await emitirISLRDesdeFacturaCompra(newCompraId);
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = editId ? '💾 Actualizar Factura en Libro de Compras' : '💾 Guardar Factura en Libro de Compras';
  }
}

async function editarCompra(id) {
  let compra = (fiscalStateNew.compras || []).find(c => Number(c.id) === Number(id));
  if (!compra) {
    try {
      const res = await fetch(`/api/fiscal/libro-compras?id=${id}`);
      if (res.ok) {
        const rows = await res.json();
        compra = Array.isArray(rows) ? rows.find(x => Number(x.id) === Number(id)) : rows;
      }
    } catch (e) {
      console.error('Error buscando compra por id:', e);
    }
  }

  if (!compra) {
    showToast('No se encontró el registro de compra a editar', 'error');
    return;
  }

  document.getElementById('form-nueva-compra').reset();
  const idInput = document.getElementById('m-comp-id');
  if (idInput) idInput.value = compra.id;
  const movIdInput = document.getElementById('m-comp-movimiento-id');
  if (movIdInput) movIdInput.value = compra.movimiento_id || '';

  const titleEl = document.getElementById('modal-compra-title');
  if (titleEl) {
    titleEl.innerHTML = `✏️ Editar Factura de Compra <span class="badge badge-navy" style="font-size:0.7rem;">ID: #${compra.id}</span>`;
  }
  const btnSave = document.getElementById('btn-save-compra');
  if (btnSave) {
    btnSave.textContent = '💾 Actualizar Factura en Libro de Compras';
    btnSave.disabled = false;
  }

  const modeBanner = document.getElementById('modal-compra-modo-banner');
  if (modeBanner) {
    modeBanner.style.display = 'block';
    modeBanner.innerHTML = `✏️ <strong>Modo Edición / Conciliación:</strong> Modifique o complete los datos requeridos (N° Factura, N° Control, Proveedor, Fechas o Montos). Al guardar, se recalcula el Crédito Fiscal y la Conciliación con las entradas de tienda.`;
  }

  const selPer = document.getElementById('m-comp-periodo');
  if (selPer && compra.periodo) selPer.value = compra.periodo;

  if (document.getElementById('m-comp-fecha')) document.getElementById('m-comp-fecha').value = compra.fecha || '';
  if (document.getElementById('m-comp-fecha-recepcion')) {
    document.getElementById('m-comp-fecha-recepcion').value = compra.fecha_recepcion || compra.fecha || '';
  }
  if (document.getElementById('m-comp-fecha-tasa')) {
    document.getElementById('m-comp-fecha-tasa').value = compra.fecha_tasa_bcv || compra.fecha || '';
  }

  if (document.getElementById('m-comp-factura')) document.getElementById('m-comp-factura').value = compra.nro_factura || '';
  if (document.getElementById('m-comp-control')) document.getElementById('m-comp-control').value = compra.nro_control || '';
  if (document.getElementById('m-comp-rif')) document.getElementById('m-comp-rif').value = compra.rif || '';
  if (document.getElementById('m-comp-razon')) document.getElementById('m-comp-razon').value = compra.razon_social || '';

  const tasaVal = Number(compra.tasa_bcv) || 889.58;
  if (document.getElementById('m-comp-tasa-bcv')) document.getElementById('m-comp-tasa-bcv').value = tasaVal.toFixed(4);

  if (document.getElementById('m-comp-base')) document.getElementById('m-comp-base').value = (Number(compra.base_imponible_bs) || 0).toFixed(2);
  if (document.getElementById('m-comp-base-divisa')) document.getElementById('m-comp-base-divisa').value = (Number(compra.base_imponible_divisa) || 0).toFixed(2);
  if (document.getElementById('m-comp-alicuota')) document.getElementById('m-comp-alicuota').value = compra.alicuota || 0.16;
  if (document.getElementById('m-comp-tipo')) document.getElementById('m-comp-tipo').value = compra.tipo_servicio || 'MERCANCIA_REPUESTOS';
  if (document.getElementById('m-comp-aplica-inv')) document.getElementById('m-comp-aplica-inv').checked = (compra.aplica_inventario === 1);
  if (document.getElementById('m-comp-obs')) document.getElementById('m-comp-obs').value = compra.observaciones_cruce || '';

  calcularIvaCompra('BS');

  const badge = document.getElementById('badge-entrada-vinculada');
  const texto = document.getElementById('texto-entrada-vinculada');
  if (badge && texto) {
    if (compra.movimiento_id) {
      badge.style.display = 'flex';
      if (compra.estatus_conciliacion === 'CONCILIADO') {
        badge.style.background = '#dcfce7';
        badge.style.color = '#166534';
        badge.style.borderColor = '#86efac';
        texto.innerHTML = `<strong>✅ 100% CONCILIADA:</strong> Vinculada a Entrada de Almacén <strong>#${compra.movimiento_id}</strong> (Doc. ${compra.nro_factura}).`;
      } else {
        badge.style.background = '#fef3c7';
        badge.style.color = '#92400e';
        badge.style.borderColor = '#fcd34d';
        texto.innerHTML = `<strong>⏳ Entrada #${compra.movimiento_id} vinculada:</strong> Estatus: <strong>${compra.estatus_conciliacion || 'PENDIENTE'}</strong>. Al actualizar se re-verificará el cruce.`;
      }
    } else {
      badge.style.display = 'none';
    }
  }

  document.getElementById('modal-nueva-compra').style.display = 'flex';
}
window.editarCompra = editarCompra;

async function eliminarFacturaCompra(id) {
  if (!confirm('¿Estás seguro de que deseas eliminar esta factura del Libro de Compras? Los totales se recalcularán automáticamente.')) {
    return;
  }
  try {
    const res = await fetch(`/api/fiscal/libro-compras/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Error al eliminar factura');
    showToast('Factura eliminada del libro de compras', 'success');
    await loadLibroCompras();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function exportarLibroComprasExcel() {
  const periodo = document.getElementById('compras-periodo-select')?.value || getPeriodoActivoFiscal();
  showToast('Generando Libro de Compras en Excel (Formato Oficial SENIAT)...', 'info');

  try {
    let url = `/api/fiscal/libro-compras?`;
    if (periodo !== 'TODOS') url += `periodo=${periodo}&`;
    const res = await fetch(url);
    const compras = await res.json();
    if (!res.ok || !Array.isArray(compras) || compras.length === 0) {
      showToast('No hay datos en el Libro de Compras para exportar.', 'warning');
      return;
    }

    if (typeof XLSX === 'undefined') {
      descargarDesdeUrlDirecta(`/api/export/libro-compras?periodo=${encodeURIComponent(periodo)}`);
      return;
    }

    const rows = compras.map((c, idx) => ({
      "N° OP": c.nro_operacion || (idx + 1),
      "FECHA": c.fecha || '',
      "RIF": c.rif || '',
      "PROVEEDOR / RAZÓN SOCIAL": c.razon_social || '',
      "N° FACTURA": c.nro_factura || '',
      "N° CONTROL": c.nro_control || '',
      "TIPO TRANS.": c.tipo_transaccion || '01-REG',
      "TOTAL FACTURA (BS)": Number(c.total_bs || 0),
      "TOTAL REF ($ USD)": Number(c.total_divisa || (c.tasa_bcv > 0 ? c.total_bs / c.tasa_bcv : 0)),
      "EXENTO (BS)": Number(c.exento_bs || (Number(c.alicuota) === 0 ? c.base_imponible_bs : 0) || 0),
      "BASE IMPONIBLE (BS)": Number(c.base_imponible_bs || 0),
      "BASE REF ($ USD)": Number(c.base_imponible_divisa || 0),
      "ALÍCUOTA": `${(((c.alicuota !== undefined && c.alicuota !== null ? Number(c.alicuota) : 0.16)) * 100).toFixed(0)}%`,
      "IVA CRÉDITO (BS)": Number(c.iva_bs || 0),
      "RET. ISLR (BS)": Number(c.islr_retenido_bs || 0),
      "TASA BCV": Number(c.tasa_bcv || 889.58),
      "CLASIFICACIÓN": c.tipo_servicio || 'MERCANCIA_REPUESTOS'
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    const sheetName = periodo ? `COMPRAS_${periodo}` : 'LIBRO_COMPRAS';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    const fileName = `LIBRO_COMPRAS_DG67_${periodo || 'HISTORICO'}.xlsx`;
    exportarWorkbookSeguro(wb, fileName);
    showToast(`✅ Libro de Compras descargado exitosamente (${rows.length} comprobantes).`, 'success');
  } catch (err) {
    console.error('Error exportando Libro de Compras:', err);
    descargarDesdeUrlDirecta(`/api/export/libro-compras?periodo=${encodeURIComponent(periodo)}`);
  }
}

function getNombrePeriodoFormal(periodo) {
  if (periodo === 'TODOS') {
    const activo = getPeriodoActivoFiscal();
    const nombreActivo = window.CalendarioFiscal ? window.CalendarioFiscal.formatearPeriodo(activo, 'nombre').toUpperCase() : activo;
    return `ACUMULADO FISCAL HISTÓRICO (ENERO 2026 A ${nombreActivo})`;
  }
  if (window.CalendarioFiscal && window.CalendarioFiscal.esPeriodoValido(periodo)) {
    const nombre = window.CalendarioFiscal.formatearPeriodo(periodo, 'nombre').toUpperCase();
    const ultimo = window.CalendarioFiscal.getUltimoDiaMes(periodo);
    const [y, m, d] = ultimo.split('-');
    return `${nombre} (DESDE EL 01/${m}/${y} AL ${d}/${m}/${y})`;
  }
  return `PERÍODO IMPOSITIVO ${periodo}`;
}

function imprimirLibroCompras() {
  const periodo = document.getElementById('compras-periodo-select')?.value || getPeriodoActivoFiscal();
  const compras = fiscalStateNew.compras || [];
  const decl = (fiscalStateNew.declaraciones || []).find(d => d.periodo === periodo) || {};

  let rowsHtml = '';
  let totExento = 0, totBaseGravada = 0, totBase = 0, totIva = 0, totTotal = 0, totRet = 0;

  compras.forEach((c, idx) => {
    const base = Number(c.base_imponible_bs || 0);
    const iva = Number(c.iva_bs || 0);
    const total = Number(c.total_bs || (base + iva));
    const ret = Number(c.iva_retenido_bs || 0);
    const aliNum = c.alicuota !== undefined && c.alicuota !== null ? Number(c.alicuota) : 0.16;

    if (aliNum === 0) {
      totExento += base;
    } else {
      totBaseGravada += base;
    }
    totBase += base;
    totIva += iva;
    totTotal += total;
    totRet += ret;

    rowsHtml += `
      <tr>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${c.nro_operacion || (idx + 1)}</td>
        <td style="text-align:center; font-family:monospace; white-space:nowrap;">${c.fecha || '-'}</td>
        <td style="text-align:center; font-family:monospace; font-weight:700; white-space:nowrap;">${c.rif || 'S/RIF'}</td>
        <td style="font-weight:600;">${c.razon_social || '-'}</td>
        <td style="text-align:center; white-space:nowrap;">P / Domiciliado</td>
        <td style="text-align:center; font-family:monospace; font-weight:700; white-space:nowrap;">${c.nro_factura || '-'}</td>
        <td style="text-align:center; font-family:monospace; white-space:nowrap;">${c.nro_control || '-'}</td>
        <td style="text-align:center; white-space:nowrap;">-</td>
        <td style="text-align:center; white-space:nowrap;">-</td>
        <td style="text-align:center; font-family:monospace; white-space:nowrap;">${c.tipo_transaccion || '01-reg'}</td>
        <td style="text-align:center; white-space:nowrap;">-</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; white-space:nowrap;">${fmtBs(total)}</td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">${aliNum === 0 ? fmtBs(base) : '0,00'}</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; white-space:nowrap;">${aliNum === 0 ? '0,00' : fmtBs(base)}</td>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${(aliNum * 100).toFixed(0)}%</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; color:#000080; white-space:nowrap;">${fmtBs(iva)}</td>
      </tr>
    `;
  });

  const excAnt = Number(decl.excedente_anterior_bs || 0);
  const totCreditosConExcedente = totIva + excAnt;

  const printHtml = `
    <div class="print-preview-container seniat-landscape">
      <!-- Encabezado Formal SENIAT (Titularidad Exclusiva INVERSIONES DG 67, C.A.) -->
      <div class="seniat-official-header">
        <div class="seniat-header-left">
          <div class="seniat-company-title" style="font-size: 13.5px; font-weight: 900; color: #000080; letter-spacing: 0.02em; white-space: nowrap;">INVERSIONES DG 67, C.A.</div>
          <div class="seniat-company-rif" style="font-size: 10.5px; font-weight: 800; color: #0f172a; margin-top: 2px; white-space: nowrap;">RIF: J-50700865-7</div>
          <div class="seniat-company-address" style="font-size: 8.5px; color: #475569; max-width: 320px; line-height: 1.25; margin-top: 3px;">
            Domicilio Fiscal: Av. Sur 11 entre Esq. Bolívar y Miranda, Casa N° 112, Local S/N, San Agustín del Norte, Caracas D.C.
          </div>
        </div>

        <div class="seniat-header-center">
          <div style="font-size: 8.5px; font-weight: 800; letter-spacing: 0.08em; color: #475569; text-transform: uppercase;">
            REPÚBLICA BOLIVARIANA DE VENEZUELA • SENIAT • REGIÓN CAPITAL
          </div>
          <h2 style="font-size: 14px; font-weight: 900; color: #000080; margin: 3px 0; text-transform: uppercase; letter-spacing: 0.02em;">
            LIBRO ESPECIAL DE COMPRAS DEL IMPUESTO AL VALOR AGREGADO (IVA)
          </h2>
          <div style="font-size: 9px; font-weight: 700; color: #1e293b;">
            Cumplimiento Artículos 75 y 76 del Reglamento General de la Ley que establece el Impuesto al Valor Agregado
          </div>
          <div style="margin-top: 5px; display: inline-block; padding: 3px 12px; background: #eff6ff; border: 1px solid #93c5fd; border-radius: 4px; font-size: 9.5px; font-weight: 900; color: #000080;">
            PERÍODO IMPOSITIVO: ${getNombrePeriodoFormal(periodo)}
          </div>
        </div>

        <div class="seniat-header-right">
          <div style="font-weight: 800; color: #0f172a;">CONTRIBUYENTE ORDINARIO</div>
          <div>Fecha Emisión: ${new Date().toLocaleDateString('es-VE')}</div>
          <div>Total Operaciones: ${compras.length}</div>
        </div>
      </div>

      <!-- Tabla Formal Libro de Compras SENIAT (16 Columnas) -->
      <table class="print-preview-table seniat-grid-table">
        <thead>
          <tr class="seniat-group-header">
            <th colspan="7" style="text-align:center; background:#e2e8f0; color:#0f172a;">IDENTIFICACIÓN DE LA OPERACIÓN Y DEL PROVEEDOR</th>
            <th colspan="4" style="text-align:center; background:#e2e8f0; color:#0f172a;">DOCUMENTOS Y NOTAS</th>
            <th colspan="2" style="text-align:center; background:#dbeafe; color:#000080;">COMPRAS TOTALES E INTERNAS NO GRAVADAS</th>
            <th colspan="3" style="text-align:center; background:#dcfce7; color:#14532d;">COMPRAS INTERNAS GRAVADAS (DERECHO A CRÉDITO FISCAL)</th>
          </tr>
          <tr>
            <th style="width: 26px; text-align:center; white-space:nowrap;">N° OP</th>
            <th style="width: 78px; text-align:center; white-space:nowrap;">FECHA FACTURA</th>
            <th style="width: 82px; text-align:center; white-space:nowrap;">RIF PROVEEDOR</th>
            <th style="white-space:nowrap;">NOMBRE O RAZÓN SOCIAL DEL PROVEEDOR</th>
            <th style="width: 64px; text-align:center; white-space:nowrap;">TIPO PROV.</th>
            <th style="width: 76px; text-align:center; white-space:nowrap;">N° FACTURA</th>
            <th style="width: 76px; text-align:center; white-space:nowrap;">N° CONTROL</th>
            <th style="width: 38px; text-align:center; white-space:nowrap;">N. DÉB.</th>
            <th style="width: 38px; text-align:center; white-space:nowrap;">N. CRÉD.</th>
            <th style="width: 44px; text-align:center; white-space:nowrap;">TIPO TRANS.</th>
            <th style="width: 48px; text-align:center; white-space:nowrap;">FACT. AFECT.</th>
            <th style="width: 95px; text-align:right; white-space:nowrap;">TOTAL COMPRAS INCL. IVA (BS)</th>
            <th style="width: 70px; text-align:right; white-space:nowrap;">SIN DERECHO CRÉD. / EXENTO</th>
            <th style="width: 95px; text-align:right; white-space:nowrap;">BASE IMPONIBLE INTERNA (BS)</th>
            <th style="width: 38px; text-align:center; white-space:nowrap;">% ALÍC.</th>
            <th style="width: 90px; text-align:right; white-space:nowrap;">CRÉDITO FISCAL IVA (BS)</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="16" style="text-align:center; padding: 14px;">Sin operaciones de compra registradas para este período impositivo.</td></tr>'}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:900; border-top: 2px solid #0f172a;">
            <td colspan="11" style="text-align:right; font-size: 9px; color:#0f172a; white-space:nowrap;">TOTALES LIBRO DE COMPRAS DEL PERÍODO (${periodo}):</td>
            <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(totTotal)}</td>
            <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(totExento)}</td>
            <td style="text-align:right; font-family:monospace; color:#0f172a; white-space:nowrap;">Bs. ${fmtBs(totBaseGravada)}</td>
            <td style="text-align:center; white-space:nowrap;">16%</td>
            <td style="text-align:right; font-family:monospace; color:#0f172a; white-space:nowrap;">Bs. ${fmtBs(totIva)}</td>
          </tr>
        </tfoot>
      </table>

      <!-- Cuadro Oficial de Resumen del Libro de Compras (Cruce Forma 30 SENIAT) -->
      <div class="seniat-summary-boxes">
        <div class="seniat-summary-box">
          <div class="seniat-box-title">RESUMEN DEL LIBRO DE COMPRAS (BASE PARA AUTOLIQUIDACIÓN FORMA 30 SENIAT)</div>
          <table class="print-preview-table" style="margin-bottom:0; font-size: 8.5px;">
            <thead>
              <tr>
                <th style="width: 40px; text-align:center;">ÍTEM F-30</th>
                <th>CONCEPTO TRIBUTARIO (COMPRAS INTERNAS E IMPORTACIONES)</th>
                <th style="width: 130px; text-align:right;">BASE IMPONIBLE (BS)</th>
                <th style="width: 130px; text-align:right;">CRÉDITO FISCAL IVA (BS)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="text-align:center; font-weight:700;">30</td>
                <td>Compras No Gravadas y/o Sin Derecho a Crédito Fiscal</td>
                <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(totExento)}</td>
                <td style="text-align:right; font-family:monospace;">0,00</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:700;">31 / 32</td>
                <td>Importaciones Gravadas por Alícuota General / Reducida</td>
                <td style="text-align:right; font-family:monospace;">0,00</td>
                <td style="text-align:right; font-family:monospace;">0,00</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:700;">33</td>
                <td><strong>Compras Internas Gravadas sólo por Alícuota General (16%)</strong></td>
                <td style="text-align:right; font-family:monospace; font-weight:800;">Bs. ${fmtBs(totBaseGravada)}</td>
                <td style="text-align:right; font-family:monospace; font-weight:800; color:#0f172a;">Bs. ${fmtBs(totIva)}</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:700;">34 / 342</td>
                <td>Compras Internas Gravadas por Alícuota Adicional (31%) / Reducida (8%)</td>
                <td style="text-align:right; font-family:monospace;">0,00</td>
                <td style="text-align:right; font-family:monospace;">0,00</td>
              </tr>
              <tr style="background:#f8fafc; font-weight:800;">
                <td style="text-align:center;">35 / 36</td>
                <td>TOTAL COMPRAS Y CRÉDITOS FISCALES DEL PERÍODO</td>
                <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(totBase)}</td>
                <td style="text-align:right; font-family:monospace; color:#0f172a;">Bs. ${fmtBs(totIva)}</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:700;">38</td>
                <td>Excedente de Créditos Fiscales del Período Anterior (Arrastre Forma 30)</td>
                <td style="text-align:right; font-family:monospace;">-</td>
                <td style="text-align:right; font-family:monospace; font-weight:700;">Bs. ${fmtBs(excAnt)}</td>
              </tr>
              <tr style="background:#eff6ff; font-weight:900; color:#000080;">
                <td style="text-align:center;">37</td>
                <td>TOTAL CRÉDITOS FISCALES DEDUCIBLES DEL PERÍODO</td>
                <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(totBase)}</td>
                <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(totCreditosConExcedente)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Firmas y Certificación -->
      <div class="print-footer-signatures seniat-3-signatures">
        <div>
          <div class="sig-line">ELABORADO POR ADMINISTRACIÓN</div>
          <div style="font-size: 8.5px; color:#475569; margin-top:2px;">Control Interno & Conciliación Tributaria</div>
        </div>
        <div>
          <div class="sig-line">REVISADO POR CONTADOR PÚBLICO</div>
          <div style="font-size: 8.5px; color:#475569; margin-top:2px;">C.P.C. Colegiado N° ____________</div>
        </div>
        <div>
          <div class="sig-line">REPRESENTANTE LEGAL / SELLO HÚMEDO</div>
          <div style="font-size: 8.5px; color:#475569; margin-top:2px;">INVERSIONES DG 67, C.A. • RIF: J-50700865-7</div>
        </div>
      </div>
    </div>
  `;

  abrirModalImpresionFiscal(`Libro Oficial de Compras SENIAT (Art. 75 Reglamento IVA) - ${periodo}`, printHtml);
}


// 2. SUBMÓDULO: LIBRO DE VENTAS SENIAT
// --------------------------------------------------------------------------
async function loadLibroVentas() {
  const tbody = document.getElementById('tbody-libro-ventas');
  if (!tbody) return;

  const periodo = document.getElementById('ventas-periodo-select')?.value || '2026-09';
  syncMonthPills('pills-ventas-bar', periodo);

  const isCerrado = isPeriodoFiscalDeclarado(periodo);
  const bannerVentasDeclarado = document.getElementById('banner-ventas-declarado');
  if (bannerVentasDeclarado) bannerVentasDeclarado.style.display = isCerrado ? 'flex' : 'none';
  const btnNuevaVenta = document.querySelector('#tab-libro-ventas .btn-navy');
  if (btnNuevaVenta) btnNuevaVenta.style.display = isCerrado ? 'none' : 'inline-flex';
  const btnLlamarSalida = document.querySelector('#tab-libro-ventas button[onclick*="openModalImportarSalidaTienda"]');
  if (btnLlamarSalida) btnLlamarSalida.style.display = isCerrado ? 'none' : 'inline-flex';

  document.getElementById('kpi-ventas-periodo-sub').textContent = periodo === 'TODOS' ? 'Histórico Consolidado 2026' : `Período Fiscal: ${periodo}`;

  try {
    let url = `/api/fiscal/libro-ventas?`;
    if (periodo !== 'TODOS') url += `periodo=${periodo}&`;

    const res = await fetch(url);
    const ventas = await res.json();
    if (!res.ok || !Array.isArray(ventas)) {
      throw new Error(ventas?.error || 'Error obteniendo Libro de Ventas');
    }
    fiscalStateNew.ventas = ventas;
    renderLibroVentas(ventas);
  } catch (err) {
    console.error('Error cargando libro de ventas:', err);
    tbody.innerHTML = `<tr><td colspan="11" class="text-center" style="color: #dc2626;">Error cargando libro de ventas: ${err.message}</td></tr>`;
  }
}

function renderLibroVentas(ventas) {
  const tbody = document.getElementById('tbody-libro-ventas');
  if (!tbody) return;

  if (!Array.isArray(ventas) || ventas.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" class="text-center" style="padding: 24px; color: var(--text-muted);">No hay ventas registradas para este período. Usa <strong>"+ Registrar Venta / Reporte Z"</strong> para registrar.</td></tr>`;
    document.getElementById('kpi-ventas-count').textContent = '0';
    document.getElementById('kpi-ventas-comprobantes').textContent = '0';
    document.getElementById('kpi-ventas-base').textContent = '0,00 Bs. ($0.00)';
    document.getElementById('kpi-ventas-iva').textContent = '0,00 Bs. ($0.00)';
    document.getElementById('tot-ventas-cant').textContent = '0';
    document.getElementById('tot-ventas-exento').textContent = '0,00';
    document.getElementById('tot-ventas-base').textContent = '0,00';
    document.getElementById('tot-ventas-iva').textContent = '0,00';
    document.getElementById('tot-ventas-total').textContent = '0,00';
    return;
  }

  let totCant = 0;
  let totExento = 0;
  let totBase = 0, totBaseUsd = 0;
  let totIva = 0, totIvaUsd = 0;
  let totTotal = 0, totTotalUsd = 0;

  tbody.innerHTML = ventas.map((v, index) => {
    const baseBs = Number(v.base_imponible_bs || 0);
    const ivaBs = Number(v.iva_bs || 0);
    const totalBs = Number(v.total_bs || 0);
    const tasa = Number(v.tasa_bcv || v.tasa_bcv_cierre || 68.50);

    const baseUsd = Number(v.base_imponible_divisa || (tasa > 0 ? baseBs / tasa : 0));
    const ivaUsd = Number(v.monto_iva_divisa || (tasa > 0 ? ivaBs / tasa : 0));
    const totalUsd = Number(v.total_divisa || (tasa > 0 ? totalBs / tasa : 0));

    totCant += Number(v.cantidad_comprobantes || 1);
    totExento += Number(v.exento_bs || 0);
    totBase += baseBs; totBaseUsd += baseUsd;
    totIva += ivaBs; totIvaUsd += ivaUsd;
    totTotal += totalBs; totTotalUsd += totalUsd;

    const isRowCerrada = isPeriodoFiscalDeclarado(v.periodo);
    const actionsCol = isRowCerrada
      ? `<span class="badge" style="background:#f1f5f9; color:#475569; font-size:10.5px; padding:3px 7px; border:1px solid #cbd5e1; font-weight:700;">🔒 Declarado</span>`
      : `<button class="btn btn-sm btn-secondary" title="Editar / Completar Reporte Z" onclick="editarVenta(${v.id})" style="padding: 3px 8px; font-size: 11px; margin-right: 4px; font-weight:600;">
           ✏️ Editar
         </button>
         <button class="btn btn-sm btn-secondary" title="Eliminar Registro" onclick="eliminarVenta(${v.id})" style="padding: 3px 8px; font-size: 11px; color:#dc2626;">
           ✕
         </button>`;

    return `
      <tr>
        <td class="text-center font-bold">${index + 1}</td>
        <td>
          <div style="font-weight:600;">${v.fecha || '-'}</div>
          <div style="font-size:0.70rem; font-family:var(--font-mono); color:#1e40af; font-weight:600; margin-top:2px;">
            ${v.numero_reporte_z ? `Z: ${v.numero_reporte_z} • ${v.serial_impresora || 'Z0A0000176'}` : `<span style="color:#dc2626; background:#fee2e2; padding:1px 5px; border-radius:4px; font-weight:700;">⚠️ S/Z</span>`}
          </div>
          <div style="font-size:0.68rem; color:#64748b;">BCV: Bs. ${tasa.toFixed(2)}</div>
        </td>
        <td class="font-mono font-bold" style="color: #0f172a;">${v.factura_desde || '00000001'}</td>
        <td class="font-mono font-bold" style="color: #0f172a;">${v.factura_hasta || '00000001'}</td>
        <td class="text-center font-bold">${v.cantidad_comprobantes || 1}</td>
        <td class="text-right font-mono">Bs. ${Number(v.exento_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono font-bold">
          <div>Bs. ${baseBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:0.70rem; color:#64748b; font-weight:500;">($${baseUsd.toFixed(2)})</div>
        </td>
        <td class="text-center font-mono">${((v.alicuota !== undefined && v.alicuota !== null ? Number(v.alicuota) : 0.16) * 100).toFixed(0)}%</td>
        <td class="text-right font-mono font-bold">
          <div>Bs. ${ivaBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:0.70rem; color:#64748b; font-weight:500;">($${ivaUsd.toFixed(2)})</div>
        </td>
        <td class="text-right font-mono font-bold">
          <div>Bs. ${totalBs.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div>
          <div style="font-size:0.70rem; color:#64748b; font-weight:500;">($${totalUsd.toFixed(2)})</div>
        </td>
        <td class="text-center" style="white-space:nowrap;">
          ${actionsCol}
        </td>
      </tr>
    `;
  }).join('');

  document.getElementById('kpi-ventas-count').textContent = ventas.length.toString();
  document.getElementById('kpi-ventas-comprobantes').textContent = totCant.toString();
  document.getElementById('kpi-ventas-base').innerHTML = `Bs. ${totBase.toLocaleString('es-VE', { minimumFractionDigits: 2 })} <span style="font-size:0.78rem; color:#0369a1;">($${totBaseUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</span>`;
  document.getElementById('kpi-ventas-iva').innerHTML = `Bs. ${totIva.toLocaleString('es-VE', { minimumFractionDigits: 2 })} <span style="font-size:0.78rem; color:#0A5CF5;">($${totIvaUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</span>`;

  document.getElementById('tot-ventas-cant').textContent = totCant.toString();
  document.getElementById('tot-ventas-exento').textContent = `Bs. ${totExento.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
  document.getElementById('tot-ventas-base').innerHTML = `<div>Bs. ${totBase.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#0369a1;">($${totBaseUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
  document.getElementById('tot-ventas-iva').innerHTML = `<div>Bs. ${totIva.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#0A5CF5;">($${totIvaUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
  document.getElementById('tot-ventas-total').innerHTML = `<div>Bs. ${totTotal.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</div><div style="font-size:0.72rem; color:#059669;">($${totTotalUsd.toLocaleString('en-US', { minimumFractionDigits: 2 })})</div>`;
}

// ---------------------------------------------------------------------
// LLENADO AUTOMATIZADO DE REPORTES Z (PROXIMO CORRELATIVO Y CONTEO DINÁMICO)
// ---------------------------------------------------------------------
let ultimaSugerenciaSalidasZ = null;

async function onCambioFechaVentaZ() {
  const perInput = document.getElementById('m-vent-periodo');
  const fecInput = document.getElementById('m-vent-fecha');
  const desdeInput = document.getElementById('m-vent-desde');
  const hastaInput = document.getElementById('m-vent-hasta');
  const cantInput = document.getElementById('m-vent-cant');
  const bannerSug = document.getElementById('banner-sugerencia-salidas-z');
  const titleSug = document.getElementById('banner-sugerencia-z-title');
  const subSug = document.getElementById('banner-sugerencia-z-sub');
  const badgeSugg = document.getElementById('m-vent-correlativo-sugerido');

  const fecha = fecInput?.value;
  const periodo = perInput?.value || (fecha ? fecha.slice(0, 7) : getPeriodoActivoFiscal());

  if (!fecha) return;

  // Actualizar fecha y tasa oficial BCV
  if (document.getElementById('m-vent-fecha-tasa')) {
    document.getElementById('m-vent-fecha-tasa').value = fecha;
  }
  const tasaVal = getTasaBcvPorFechaOPeriodo(fecha);
  if (document.getElementById('m-vent-tasa-bcv') && tasaVal) {
    document.getElementById('m-vent-tasa-bcv').value = Number(tasaVal).toFixed(2);
  }

  try {
    const res = await fetch(`/api/fiscal/proxima-factura-z?periodo=${encodeURIComponent(periodo)}&fecha=${encodeURIComponent(fecha)}`);
    if (!res.ok) return;
    const data = await res.json();

    if (badgeSugg) {
      if (data.proxima_factura) {
        badgeSugg.textContent = `✨ Sugerido: ${data.proxima_factura} (Última previa: ${data.ultima_factura_anterior || '-'})`;
      } else {
        badgeSugg.textContent = '';
      }
    }

    // Si DG67 ya registró salidas en esa fecha, sugerir el rango exacto de comprobantes de tienda
    if (data.sugerencia_salidas && data.sugerencia_salidas.tiene_salidas) {
      ultimaSugerenciaSalidasZ = data.sugerencia_salidas;
      if (bannerSug) {
        bannerSug.style.display = 'block';
        if (titleSug) {
          titleSug.innerHTML = `💡 Se detectaron <strong>${data.sugerencia_salidas.cantidad_facturas} facturas emitidas por DG67</strong> (${data.sugerencia_salidas.factura_desde} ➔ ${data.sugerencia_salidas.factura_hasta}) por <strong>Bs. ${fmtBs(data.sugerencia_salidas.total_bs)}</strong>`;
        }
        if (subSug) {
          subSug.textContent = `Despachos en tienda: ${data.sugerencia_salidas.total_repuestos} repuestos. Base: Bs. ${fmtBs(data.sugerencia_salidas.base_imponible_bs)} | IVA: Bs. ${fmtBs(data.sugerencia_salidas.iva_bs)}`;
        }
      }
      if (desdeInput && (!desdeInput.value || desdeInput.dataset.autoSugerido === 'true')) {
        desdeInput.value = data.sugerencia_salidas.factura_desde;
        desdeInput.dataset.autoSugerido = 'true';
      }
      if (hastaInput && (!hastaInput.value || hastaInput.dataset.autoSugerido === 'true')) {
        hastaInput.value = data.sugerencia_salidas.factura_hasta;
        hastaInput.dataset.autoSugerido = 'true';
      }
      if (cantInput && (!cantInput.value || cantInput.dataset.autoSugerido === 'true')) {
        cantInput.value = data.sugerencia_salidas.cantidad_facturas;
        cantInput.dataset.autoSugerido = 'true';
      }
    } else {
      ultimaSugerenciaSalidasZ = null;
      if (bannerSug) bannerSug.style.display = 'none';
      if (desdeInput && (!desdeInput.value || desdeInput.dataset.autoSugerido === 'true')) {
        desdeInput.value = data.proxima_factura || '00000001';
        desdeInput.dataset.autoSugerido = 'true';
      }
    }

    calcularCantidadFacturasZ();
  } catch (err) {
    console.error('Error al obtener sugerencia de correlativo Z:', err);
  }
}

function onCambioPeriodoVentaZ() {
  const per = document.getElementById('m-vent-periodo')?.value;
  if (!per) return;
  const f = document.getElementById('m-vent-fecha');
  if (f) {
    if (!f.value.startsWith(per)) {
      f.value = `${per}-01`;
    }
  }
  onCambioFechaVentaZ();
}

function onInputFacturasAnuladasNumeros(val) {
  const nums = String(val).match(/\d+/g) || [];
  const cant = nums.length;
  const inputCant = document.getElementById('m-vent-anuladas');
  if (inputCant) {
    inputCant.value = cant;
  }
  calcularCantidadFacturasZ();
}

function calcularCantidadFacturasZ() {
  const desdeVal = document.getElementById('m-vent-desde')?.value || '';
  const hastaVal = document.getElementById('m-vent-hasta')?.value || '';
  const cantInput = document.getElementById('m-vent-cant');
  const anuladasVal = Number(document.getElementById('m-vent-anuladas')?.value) || 0;
  const badgeCant = document.getElementById('m-vent-cant-badge');

  const matchD = desdeVal.match(/(\d+)/);
  const matchH = hastaVal.match(/(\d+)/);

  if (matchD && matchH) {
    const numD = parseInt(matchD[1], 10);
    const numH = parseInt(matchH[1], 10);
    if (numH >= numD) {
      const emitidas = (numH - numD + 1);
      const efectivas = Math.max(0, emitidas - anuladasVal);
      if (cantInput && document.activeElement !== cantInput) {
        cantInput.value = efectivas;
      }
      if (badgeCant) {
        badgeCant.textContent = `(${emitidas} emitidas${anuladasVal > 0 ? ` - ${anuladasVal} anuladas = ${efectivas} efectivas` : ''})`;
      }
      return;
    }
  }
  if (badgeCant) badgeCant.textContent = '';
}

function aplicarSugerenciaSalidasZ() {
  if (!ultimaSugerenciaSalidasZ) return;
  const sug = ultimaSugerenciaSalidasZ;
  if (document.getElementById('m-vent-desde')) document.getElementById('m-vent-desde').value = sug.factura_desde;
  if (document.getElementById('m-vent-hasta')) document.getElementById('m-vent-hasta').value = sug.factura_hasta;
  if (document.getElementById('m-vent-cant')) document.getElementById('m-vent-cant').value = sug.cantidad_facturas;
  if (document.getElementById('m-vent-base')) document.getElementById('m-vent-base').value = sug.base_imponible_bs;
  if (document.getElementById('m-vent-iva')) document.getElementById('m-vent-iva').value = sug.iva_bs;
  if (document.getElementById('m-vent-total')) document.getElementById('m-vent-total').value = sug.total_bs;

  calcularIvaVenta('BS');
  calcularCantidadFacturasZ();

  showToast(`Autocompletado con ${sug.cantidad_facturas} facturas emitidas por DG67 (Bs. ${fmtBs(sug.total_bs)})`);
}

function openModalNuevaVenta() {
  document.getElementById('form-nueva-venta').reset();
  const idInput = document.getElementById('m-vent-id');
  if (idInput) idInput.value = '';

  const titleEl = document.getElementById('modal-venta-title');
  if (titleEl) {
    titleEl.innerHTML = `📤 Registrar Venta Diaria / Reporte Z <span class="badge badge-navy" style="font-size:0.7rem;">SENIAT PA SNAT/2026/00093</span>`;
  }
  const btnSave = document.getElementById('btn-save-venta');
  if (btnSave) {
    btnSave.textContent = '💾 Guardar en Libro de Ventas';
    btnSave.disabled = false;
  }
  const modeBanner = document.getElementById('modal-venta-modo-banner');
  if (modeBanner) modeBanner.style.display = 'none';

  // Quitar bordes de error si quedaron marcados
  const inputZ = document.getElementById('m-vent-numero-z');
  if (inputZ) inputZ.style.borderColor = '';
  const inputSerial = document.getElementById('m-vent-serial');
  if (inputSerial) inputSerial.style.borderColor = '';

  const badge = document.getElementById('badge-salida-vinculada');
  if (badge) badge.style.display = 'none';
  const list = document.getElementById('lista-resultados-salida-tienda');
  if (list) list.style.display = 'none';
  const bannerSug = document.getElementById('banner-sugerencia-salidas-z');
  if (bannerSug) bannerSug.style.display = 'none';
  if (document.getElementById('m-vent-anuladas-numeros')) {
    document.getElementById('m-vent-anuladas-numeros').value = '';
  }

  const periodoActivo = document.getElementById('ventas-periodo-select')?.value;
  const hoyLocal = getHoyLocalISO();
  const mesActual = hoyLocal.slice(0, 7);
  const targetPeriodo = (periodoActivo && periodoActivo !== 'TODOS') ? periodoActivo : mesActual;
  document.getElementById('m-vent-periodo').value = targetPeriodo;
  const targetFecha = targetPeriodo === mesActual ? hoyLocal : `${targetPeriodo}-01`;
  document.getElementById('m-vent-fecha').value = targetFecha;
  if (document.getElementById('m-vent-fecha-tasa')) document.getElementById('m-vent-fecha-tasa').value = targetFecha;

  const rateVal = getTasaBcvPorFechaOPeriodo(targetFecha);
  if (document.getElementById('m-vent-tasa-bcv')) {
    document.getElementById('m-vent-tasa-bcv').value = rateVal.toFixed(2);
  }
  calcularIvaVenta('BS');
  document.getElementById('modal-nueva-venta').style.display = 'flex';

  // Autoconsultar próximo correlativo consecutivo esperado y sugerencias de tienda
  onCambioFechaVentaZ();
}

async function editarVenta(id) {
  let venta = (fiscalStateNew.ventas || []).find(v => Number(v.id) === Number(id));
  if (!venta) {
    try {
      const res = await fetch(`/api/fiscal/libro-ventas?id=${id}`);
      if (res.ok) {
        const rows = await res.json();
        venta = Array.isArray(rows) ? rows.find(x => Number(x.id) === Number(id)) : rows;
      }
    } catch (e) {
      console.error('Error buscando venta por id:', e);
    }
  }

  if (!venta) {
    showToast('No se encontró el registro de venta a editar', 'error');
    return;
  }

  document.getElementById('form-nueva-venta').reset();
  const idInput = document.getElementById('m-vent-id');
  if (idInput) idInput.value = venta.id;

  const titleEl = document.getElementById('modal-venta-title');
  if (titleEl) {
    titleEl.innerHTML = `✏️ Editar Venta Diaria / Reporte Z <span class="badge badge-navy" style="font-size:0.7rem;">ID: #${venta.id}</span>`;
  }
  const btnSave = document.getElementById('btn-save-venta');
  if (btnSave) {
    btnSave.textContent = '💾 Actualizar Reporte Z';
    btnSave.disabled = false;
  }

  const modeBanner = document.getElementById('modal-venta-modo-banner');
  if (modeBanner) {
    modeBanner.style.display = 'block';
    modeBanner.innerHTML = `✏️ <strong>Modo Edición / Conciliación:</strong> Modifique o complete los datos requeridos (N° Reporte Z, Serial de Máquina Fiscal, Rango Correlativo o Montos). Al guardar, se recalcula el Débito Fiscal y la Conciliación con las salidas de tienda.`;
  }

  const listEl = document.getElementById('lista-resultados-salida-tienda');
  if (listEl) listEl.style.display = 'none';
  const bannerSug = document.getElementById('banner-sugerencia-salidas-z');
  if (bannerSug) bannerSug.style.display = 'none';

  const selPer = document.getElementById('m-vent-periodo');
  if (selPer && venta.periodo) selPer.value = venta.periodo;

  if (document.getElementById('m-vent-fecha')) document.getElementById('m-vent-fecha').value = venta.fecha || '';
  if (document.getElementById('m-vent-fecha-tasa')) document.getElementById('m-vent-fecha-tasa').value = venta.fecha_tasa_bcv || venta.fecha || '';
  if (document.getElementById('m-vent-numero-z')) document.getElementById('m-vent-numero-z').value = venta.numero_reporte_z || '';
  if (document.getElementById('m-vent-serial')) document.getElementById('m-vent-serial').value = venta.serial_impresora || 'Z0A0000176';

  const padFactura = (val) => {
    if (!val) return '';
    const digits = String(val).replace(/\D/g, '');
    return digits ? digits.padStart(8, '0') : String(val).trim();
  };

  const inpDesde = document.getElementById('m-vent-desde');
  const inpHasta = document.getElementById('m-vent-hasta');
  if (inpDesde) {
    inpDesde.value = padFactura(venta.factura_desde);
    delete inpDesde.dataset.autoSugerido;
  }
  if (inpHasta) {
    inpHasta.value = padFactura(venta.factura_hasta);
    delete inpHasta.dataset.autoSugerido;
  }
  if (document.getElementById('m-vent-cant')) {
    document.getElementById('m-vent-cant').value = venta.cantidad_comprobantes || 1;
  }

  if (document.getElementById('m-vent-anuladas')) document.getElementById('m-vent-anuladas').value = venta.cantidad_anuladas || 0;
  if (document.getElementById('m-vent-anulaciones-monto')) document.getElementById('m-vent-anulaciones-monto').value = (Number(venta.total_anulaciones_bs) || 0).toFixed(2);
  if (document.getElementById('m-vent-anuladas-numeros')) document.getElementById('m-vent-anuladas-numeros').value = venta.facturas_anuladas_lista || '';

  const tasaVal = Number(venta.tasa_bcv) || 889.58;
  if (document.getElementById('m-vent-tasa-bcv')) document.getElementById('m-vent-tasa-bcv').value = tasaVal.toFixed(2);

  if (document.getElementById('m-vent-base')) document.getElementById('m-vent-base').value = (Number(venta.base_imponible_bs) || 0).toFixed(2);
  if (document.getElementById('m-vent-base-divisa')) document.getElementById('m-vent-base-divisa').value = (Number(venta.base_imponible_divisa) || 0).toFixed(2);
  if (document.getElementById('m-vent-exento')) document.getElementById('m-vent-exento').value = (Number(venta.exento_bs) || 0).toFixed(2);

  calcularIvaVenta('BS');
  calcularCantidadFacturasZ();

  const badgeVinculada = document.getElementById('badge-salida-vinculada');
  if (badgeVinculada) {
    badgeVinculada.style.display = 'block';
    if (venta.estatus_conciliacion === 'CONCILIADO') {
      badgeVinculada.style.background = '#dcfce7';
      badgeVinculada.style.color = '#166534';
      badgeVinculada.style.border = '1px solid #86efac';
      badgeVinculada.innerHTML = `✅ Este Reporte Z está <strong>100% CONCILIADO</strong> con las salidas despachadas en tienda por DG67.`;
    } else {
      badgeVinculada.style.background = '#fef3c7';
      badgeVinculada.style.color = '#92400e';
      badgeVinculada.style.border = '1px solid #fcd34d';
      badgeVinculada.innerHTML = `⏳ Estatus de Conciliación: <strong>${venta.estatus_conciliacion || 'PENDIENTE_DG67'}</strong>. Verifique los datos y presione Actualizar para re-conciliar con los movimientos de almacén.`;
    }
  }

  document.getElementById('modal-nueva-venta').style.display = 'flex';
  if (!venta.numero_reporte_z) {
    const inputZ = document.getElementById('m-vent-numero-z');
    if (inputZ) {
      inputZ.style.borderColor = '#dc2626';
      inputZ.focus();
    }
  }
}

function toggleDetalleSubgrupoSalidas(idx) {
  const el = document.getElementById(`subgrupo-facturas-${idx}`);
  if (!el) return;
  el.style.display = el.style.display === 'none' ? 'block' : 'none';
}

function seleccionarFacturaIndividualEnVenta(diaIdx, factIdx) {
  const dia = salidasTiendaCache[diaIdx];
  if (!dia || !dia.facturas || !dia.facturas[factIdx]) return;
  const f = dia.facturas[factIdx];

  const selPer = document.getElementById('m-vent-periodo');
  if (selPer && dia.periodo && Array.from(selPer.options).some(o => o.value === dia.periodo)) {
    selPer.value = dia.periodo;
  }
  if (dia.fecha) document.getElementById('m-vent-fecha').value = dia.fecha;

  const numPad = f.numero_factura || '00000001';
  document.getElementById('m-vent-desde').value = numPad;
  document.getElementById('m-vent-hasta').value = numPad;
  document.getElementById('m-vent-cant').value = 1;

  if (Number(f.total_bs) > 0) {
    const baseBs = Number((f.total_bs / 1.16).toFixed(2));
    document.getElementById('m-vent-base').value = baseBs;
    calcularIvaVenta('BS');
  }

  const listEl = document.getElementById('lista-resultados-salida-tienda');
  if (listEl) listEl.style.display = 'none';

  const badge = document.getElementById('badge-salida-vinculada');
  if (badge) {
    badge.style.display = 'block';
    badge.innerHTML = `✅ Vinculado con Factura Individual <strong>#${numPad}</strong> del <strong>${dia.fecha}</strong> (${f.unidades_cant || 1} unds despachadas). Monto estimado: <strong>Bs. ${fmtBs(f.total_bs || 0)}</strong> ($${fmtUsd(f.total_usd)} USD).`;
  }

  calcularCantidadFacturasZ();
  document.getElementById('m-vent-base')?.focus();
}

async function buscarSalidasTiendaParaVenta(query = '') {
  const listEl = document.getElementById('lista-resultados-salida-tienda');
  if (!listEl) return;

  try {
    const res = await fetch(`/api/fiscal/salidas-tienda?q=${encodeURIComponent(query.trim())}`);
    const rows = await res.json();
    salidasTiendaCache = rows || [];

    if (salidasTiendaCache.length === 0) {
      listEl.style.display = 'block';
      listEl.innerHTML = `<div style="padding: 10px 14px; font-size: 0.8rem; color: #64748b;">No se encontraron despachos de venta con ese criterio de búsqueda.</div>`;
      return;
    }

    listEl.style.display = 'block';
    listEl.innerHTML = salidasTiendaCache.slice(0, 15).map((r, idx) => {
      const facturas = r.facturas || [];
      return `
        <div class="salida-subgrupo-dia" style="margin-bottom: 8px; border: 1.5px solid #e2e8f0; border-radius: 8px; overflow: hidden; background: #ffffff;">
          <!-- Header del Subgrupo por Día -->
          <div style="padding: 8px 12px; background: #f8fafc; border-bottom: 1px solid #e2e8f0; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
            <div>
              <strong style="color: var(--ucg-navy); font-size: 0.84rem;">📅 ${r.fecha}</strong>
              <span style="margin-left: 8px; font-family: monospace; font-weight: 700; color: #0284c7;">Correlativo: ${r.factura_desde} ➔ ${r.factura_hasta}</span>
              <div style="font-size: 0.72rem; color: #475569;">
                ${r.cantidad_comprobantes} facturas • ${r.total_unidades_despachadas} repuestos • <strong>Bs. ${fmtBs(r.total_bs)}</strong> (Ref: $${fmtUsd(r.total_usd)} USD)
              </div>
            </div>
            <div style="display: flex; gap: 6px; align-items: center;">
              <button type="button" class="btn btn-sm btn-emerald" onclick="seleccionarSalidaTiendaEnVenta(${idx})" style="font-size: 0.74rem; font-weight: 700; padding: 4px 10px;">
                ⚡ Seleccionar Día
              </button>
              <button type="button" class="btn btn-sm btn-secondary" onclick="toggleDetalleSubgrupoSalidas(${idx})" style="font-size: 0.74rem; padding: 4px 8px;">
                👁️ Facturas (${facturas.length})
              </button>
            </div>
          </div>
          <!-- Desglose de Facturas Individuales (Subgrupo Desplegable) -->
          <div id="subgrupo-facturas-${idx}" style="display: none; padding: 8px 12px; background: #ffffff; border-top: 1px dashed #cbd5e1;">
            <div style="font-size: 0.72rem; font-weight: 700; color: #64748b; margin-bottom: 6px;">COMPROBANTES INDIVIDUALES DESPACHADOS EL ${r.fecha}:</div>
            <div style="display: flex; flex-direction: column; gap: 6px;">
              ${facturas.map((f, fIdx) => `
                <div style="display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; font-size: 0.76rem;">
                  <div>
                    <span class="font-mono font-bold" style="color: #0B2447; margin-right: 8px;">Factura #${f.numero_factura}</span>
                    <span style="color: #475569; font-size: 0.72rem;">${f.resumen_productos || (f.unidades_cant + ' repuestos')}</span>
                  </div>
                  <div style="display: flex; align-items: center; gap: 10px;">
                    <div style="font-family: monospace; font-weight: 700; color: #0f172a;">Bs. ${fmtBs(f.total_bs)} <span style="color: #0369a1; font-size: 0.7rem;">($${fmtUsd(f.total_usd)})</span></div>
                    <button type="button" class="btn btn-sm btn-secondary" onclick="seleccionarFacturaIndividualEnVenta(${idx}, ${fIdx})" style="font-size: 0.7rem; padding: 2px 8px; font-weight: 700;">
                      Usar Esta Factura
                    </button>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      `;
    }).join('');
  } catch (err) {
    console.error('Error buscando salidas de tienda:', err);
  }
}

function seleccionarSalidaTiendaEnVenta(idx, fromFullModal = false) {
  const item = salidasTiendaCache[idx];
  if (!item) return;

  if (item.libro_venta_id) {
    if (fromFullModal) closeModal('modal-cruce-salidas-tienda');
    editarVenta(item.libro_venta_id);
    return;
  }

  if (fromFullModal) {
    closeModal('modal-cruce-salidas-tienda');
  }
  openModalNuevaVenta();

  if (item.periodo) {
    const selPer = document.getElementById('m-vent-periodo');
    if (selPer && Array.from(selPer.options).some(o => o.value === item.periodo)) {
      selPer.value = item.periodo;
    }
  }
  if (item.fecha) {
    document.getElementById('m-vent-fecha').value = item.fecha;
    if (document.getElementById('m-vent-fecha-tasa')) document.getElementById('m-vent-fecha-tasa').value = item.fecha;
    const tBcv = getTasaBcvPorFechaOPeriodo(item.fecha);
    if (tBcv && document.getElementById('m-vent-tasa-bcv')) {
      document.getElementById('m-vent-tasa-bcv').value = Number(tBcv).toFixed(2);
    }
  }

  const padFactura = (val) => {
    if (!val) return '';
    const digits = String(val).replace(/\D/g, '');
    return digits ? digits.padStart(8, '0') : String(val).trim();
  };

  const fDesde = padFactura(item.factura_desde);
  const fHasta = padFactura(item.factura_hasta);

  const inpDesde = document.getElementById('m-vent-desde');
  const inpHasta = document.getElementById('m-vent-hasta');
  if (inpDesde) {
    inpDesde.value = fDesde;
    delete inpDesde.dataset.autoSugerido;
  }
  if (inpHasta) {
    inpHasta.value = fHasta;
    delete inpHasta.dataset.autoSugerido;
  }
  if (document.getElementById('m-vent-cant')) {
    document.getElementById('m-vent-cant').value = item.cantidad_comprobantes || 1;
  }

  if (Number(item.base_imponible_bs) > 0) {
    document.getElementById('m-vent-base').value = item.base_imponible_bs;
  }
  calcularIvaVenta('BS');

  const listEl = document.getElementById('lista-resultados-salida-tienda');
  if (listEl) listEl.style.display = 'none';

  const badge = document.getElementById('badge-salida-vinculada');
  if (badge) {
    badge.style.display = 'block';
    badge.style.background = '#dcfce7';
    badge.style.color = '#166534';
    badge.style.border = '1px solid #86efac';
    badge.innerHTML = `✅ Vinculado con Salidas de Tienda del <strong>${item.fecha}</strong>: Correlativo <strong>${fDesde} ➔ ${fHasta}</strong> (${item.cantidad_comprobantes} facturas / ${item.total_unidades_despachadas} unds despachadas). Total estimado: <strong>Bs. ${fmtBs(item.total_bs)}</strong> ($${fmtUsd(item.total_usd)} USD). Complete el N° de Reporte Z reglamentario.`;
  }

  calcularCantidadFacturasZ();
  const inputZ = document.getElementById('m-vent-numero-z');
  if (inputZ) {
    inputZ.focus();
  }
}

async function openModalImportarSalidaTienda() {
  const periodoActivo = document.getElementById('ventas-periodo-select')?.value || 'TODOS';
  const selPeriodo = document.getElementById('filtro-tienda-sal-periodo');
  if (selPeriodo) {
    selPeriodo.value = (periodoActivo && periodoActivo !== 'TODOS') ? periodoActivo : 'TODOS';
  }
  document.getElementById('filtro-tienda-sal-q').value = '';
  document.getElementById('modal-cruce-salidas-tienda').style.display = 'flex';
  await cargarTablaSalidasTiendaModal();
}

async function cargarTablaSalidasTiendaModal() {
  const tbody = document.getElementById('tbody-modal-salidas-tienda');
  if (!tbody) return;

  const periodo = document.getElementById('filtro-tienda-sal-periodo')?.value || 'TODOS';
  const q = document.getElementById('filtro-tienda-sal-q')?.value || '';

  try {
    let url = `/api/fiscal/salidas-tienda?periodo=${encodeURIComponent(periodo)}&q=${encodeURIComponent(q)}`;
    const res = await fetch(url);
    let rows = await res.json();

    if ((!rows || rows.length === 0) && periodo !== 'TODOS' && !q) {
      const resAll = await fetch(`/api/fiscal/salidas-tienda?periodo=TODOS`);
      rows = await resAll.json();
    }

    salidasTiendaCache = rows || [];

    if (salidasTiendaCache.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center">No se encontraron salidas de venta en tienda con ese filtro.</td></tr>`;
      return;
    }

    tbody.innerHTML = salidasTiendaCache.map((r, idx) => {
      const yaEnLibro = Boolean(r.libro_venta_id);
      const statusBadge = yaEnLibro
        ? `<span class="badge" style="background:#dcfce7; color:#166534;">✅ En Libro Ventas ${r.numero_reporte_z ? `(Z: ${r.numero_reporte_z})` : ''}</span>`
        : `<span class="badge" style="background:#fef3c7; color:#92400e;">⏳ Pendiente en Libro</span>`;

      return `
        <tr>
          <td class="font-mono font-bold">${r.fecha}</td>
          <td class="font-mono font-bold" style="color: var(--ucg-navy);">${r.factura_desde || '-'} ➔ ${r.factura_hasta || '-'}</td>
          <td class="text-center font-bold">${r.cantidad_comprobantes} facturas</td>
          <td class="text-center">
            <span class="badge" style="background:#ffe4e6; color:#be123c;">-${r.total_unidades_despachadas} repuestos</span>
          </td>
          <td class="text-center">${statusBadge}</td>
          <td class="text-center">
            ${yaEnLibro ? `
              <button class="btn btn-sm btn-navy" onclick="seleccionarSalidaTiendaEnVenta(${idx}, true)" style="padding: 4px 10px; font-size: 11px; font-weight:700;">
                🔍 Verificar / Editar Z
              </button>
            ` : `
              <button class="btn btn-sm btn-emerald" onclick="seleccionarSalidaTiendaEnVenta(${idx}, true)" style="padding: 4px 10px; font-size: 11px; font-weight:700;">
                📥 Llamar a Libro Ventas
              </button>
            `}
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="color:#dc2626;">Error cargando salidas de tienda</td></tr>`;
  }
}

function calcularIvaVenta(editedField = 'BS') {
  const tasa = parseFloat(document.getElementById('m-vent-tasa-bcv')?.value) || 889.58;
  const fechaTasa = document.getElementById('m-vent-fecha-tasa')?.value || document.getElementById('m-vent-fecha')?.value || '';
  const baseBsInput = document.getElementById('m-vent-base');
  const baseDivInput = document.getElementById('m-vent-base-divisa');

  let base = parseFloat(baseBsInput?.value) || 0;
  let baseDiv = parseFloat(baseDivInput?.value) || 0;

  if (editedField === 'USD' || editedField === 'DIVISA') {
    base = Number((baseDiv * tasa).toFixed(2));
    if (baseBsInput) baseBsInput.value = base.toFixed(2);
  } else {
    baseDiv = tasa > 0 ? Number((base / tasa).toFixed(2)) : 0;
    if (baseDivInput && document.activeElement !== baseDivInput) {
      baseDivInput.value = baseDiv.toFixed(2);
    }
  }

  const ex = parseFloat(document.getElementById('m-vent-exento').value) || 0;
  const iva = Number((base * 0.16).toFixed(2));
  const total = Number((base + iva + ex).toFixed(2));
  const ivaDiv = tasa > 0 ? Number((iva / tasa).toFixed(2)) : 0;
  const totDiv = tasa > 0 ? Number((total / tasa).toFixed(2)) : 0;

  document.getElementById('m-vent-iva').value = iva.toFixed(2);
  document.getElementById('m-vent-total').value = total.toFixed(2);

  const lblIvaDiv = document.getElementById('m-vent-iva-divisa-lbl');
  if (lblIvaDiv) lblIvaDiv.textContent = `Ref: $${fmtUsd(ivaDiv)} USD`;

  const lblTotDiv = document.getElementById('m-vent-total-divisa-lbl');
  if (lblTotDiv) lblTotDiv.textContent = `$${fmtUsd(totDiv)} USD`;

  const legend = document.getElementById('m-vent-bcv-legend');
  if (legend) {
    legend.textContent = `🏛️ Tasa Oficial BCV: Bs. ${tasa.toLocaleString('es-VE', { minimumFractionDigits: 2 })} por USD (Fecha: ${fechaTasa || 'Del Día'})`;
  }
}

async function guardarNuevaVenta(e) {
  e.preventDefault();

  const editId = document.getElementById('m-vent-id')?.value;
  const inputZ = document.getElementById('m-vent-numero-z');
  const numZ = inputZ ? inputZ.value.trim() : '';
  const inputSerial = document.getElementById('m-vent-serial');
  const serial = inputSerial ? inputSerial.value.trim() : '';
  const inputDesde = document.getElementById('m-vent-desde');
  const fDesde = inputDesde ? inputDesde.value.trim() : '';
  const inputHasta = document.getElementById('m-vent-hasta');
  const fHasta = inputHasta ? inputHasta.value.trim() : '';

  // Validación reglamentaria estricta (SENIAT PA SNAT/2026/00093 / Providencia 00071)
  if (!numZ) {
    showToast('⚠️ OBLIGATORIO: Debe ingresar el N° de Reporte Z según normativa fiscal SENIAT.', 'warning');
    if (inputZ) {
      inputZ.style.borderColor = '#dc2626';
      inputZ.focus();
    }
    return;
  } else if (inputZ) {
    inputZ.style.borderColor = '';
  }

  if (!serial) {
    showToast('⚠️ OBLIGATORIO: Ingrese el Serial de la Máquina Fiscal.', 'warning');
    if (inputSerial) {
      inputSerial.style.borderColor = '#dc2626';
      inputSerial.focus();
    }
    return;
  } else if (inputSerial) {
    inputSerial.style.borderColor = '';
  }

  if (!fDesde || !fHasta) {
    showToast('⚠️ OBLIGATORIO: Ingrese el rango correlativo de facturas (Desde / Hasta).', 'warning');
    if (!fDesde && inputDesde) { inputDesde.focus(); }
    else if (!fHasta && inputHasta) { inputHasta.focus(); }
    return;
  }

  const btn = document.getElementById('btn-save-venta');
  btn.disabled = true;
  btn.textContent = editId ? 'Actualizando...' : 'Guardando...';

  const tasa = parseFloat(document.getElementById('m-vent-tasa-bcv')?.value) || 889.58;
  const baseBs = parseFloat(document.getElementById('m-vent-base').value) || 0;
  const baseDiv = parseFloat(document.getElementById('m-vent-base-divisa')?.value) || (tasa > 0 ? Number((baseBs / tasa).toFixed(2)) : 0);
  const ivaBs = parseFloat(document.getElementById('m-vent-iva').value) || 0;
  const totalBs = parseFloat(document.getElementById('m-vent-total').value) || 0;
  const facturasAnuladasLista = document.getElementById('m-vent-anuladas-numeros')?.value.trim() || '';

  const data = {
    id: editId ? Number(editId) : undefined,
    periodo: document.getElementById('m-vent-periodo').value,
    fecha: document.getElementById('m-vent-fecha').value,
    numero_reporte_z: numZ,
    serial_impresora: serial,
    factura_desde: fDesde,
    factura_hasta: fHasta,
    cantidad_comprobantes: parseInt(document.getElementById('m-vent-cant').value, 10) || 1,
    cantidad_anuladas: parseInt(document.getElementById('m-vent-anuladas')?.value, 10) || 0,
    total_anulaciones_bs: parseFloat(document.getElementById('m-vent-anulaciones-monto')?.value) || 0,
    facturas_anuladas_lista: facturasAnuladasLista,
    tasa_bcv: tasa,
    fecha_tasa_bcv: document.getElementById('m-vent-fecha-tasa')?.value || document.getElementById('m-vent-fecha').value,
    moneda_divisa: 'USD',
    base_imponible_bs: baseBs,
    base_imponible_divisa: baseDiv,
    exento_bs: parseFloat(document.getElementById('m-vent-exento').value) || 0,
    alicuota: 0.16,
    iva_bs: ivaBs,
    monto_iva_divisa: tasa > 0 ? Number((ivaBs / tasa).toFixed(2)) : 0,
    total_bs: totalBs,
    total_divisa: tasa > 0 ? Number((totalBs / tasa).toFixed(2)) : 0
  };

  try {
    const url = editId ? `/api/fiscal/libro-ventas/${editId}` : '/api/fiscal/libro-ventas';
    const method = editId ? 'PUT' : 'POST';

    const res = await fetchConReintento(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await safeParseJson(res);
    if (!res.ok) throw new Error(result.error || 'Error al guardar venta');

    closeModal('modal-nueva-venta');

    if (result.conciliacion) {
      if (result.conciliacion.estatus === 'CONCILIADO') {
        showToast(editId ? '✅ Reporte Z actualizado y 100% CONCILIADO' : '✅ Reporte Z guardado y 100% CONCILIADO', 'success');
      } else if (result.conciliacion.faltantes_cant > 0) {
        showToast(`⏳ Reporte Z guardado. Faltan ${result.conciliacion.faltantes_cant} facturas por detallar en DG67: ${result.conciliacion.faltantes_lista.join(', ')}`, 'warning');
      } else {
        showToast(editId ? 'Reporte Z actualizado con éxito' : 'Reporte Z guardado en Libro de Ventas', 'success');
      }
    } else {
      showToast(editId ? 'Reporte Z actualizado con éxito' : 'Registro de venta agregado al Libro de Ventas', 'success');
    }

    // Recarga en segundo plano sin interrumpir la confirmación exitosa de guardado
    try {
      await loadLibroVentas();
      if (state.activeTab === 'tab-fiscal') {
        await loadCruceDobleVia();
      } else if (state.activeTab === 'tab-salida') {
        await cargarPanelCruceSalidas();
      }
    } catch (refreshErr) {
      console.warn('Advertencia no crítica al refrescar tablas tras guardar venta:', refreshErr.message);
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = editId ? '💾 Actualizar Reporte Z' : '💾 Guardar en Libro de Ventas';
  }
}

// ----------------------------------------------------
// PANEL DEDICADO DE CONCILIACIÓN DE SALIDAS (REPORTES Z VS ALMACÉN DG67)
// ----------------------------------------------------
let cruceSalidasDataCache = null;

async function cargarPanelCruceSalidas() {
  const selPeriodo = document.getElementById('cruce-salidas-filtro-periodo');
  const periodo = selPeriodo ? selPeriodo.value : getPeriodoActivoFiscal();

  const tbodyPend = document.getElementById('tbody-cruce-salidas-pendientes');
  const tbodyConc = document.getElementById('tbody-cruce-salidas-conciliados');
  const tbodyHuerf = document.getElementById('tbody-cruce-salidas-tienda-huerfanas') || document.getElementById('tbody-cruce-salidas-huerfanas');

  if (tbodyPend) {
    tbodyPend.innerHTML = `<tr><td colspan="8" class="text-center" style="padding: 16px; color: #64748b;">Consultando facturas pendientes de salida...</td></tr>`;
  }

  try {
    const res = await fetch(`/api/fiscal/cruce-ventas-salidas?periodo=${encodeURIComponent(periodo)}`, { cache: 'no-store' });
    if (!res.ok) throw new Error('Error al consultar conciliación de salidas');
    const data = await res.json();
    cruceSalidasDataCache = data;

    // Actualizar KPIs
    if (document.getElementById('cruce-salidas-kpi-total-z')) {
      document.getElementById('cruce-salidas-kpi-total-z').textContent = data.kpis.total_reportes_z;
    }
    if (document.getElementById('cruce-salidas-kpi-pendientes')) {
      document.getElementById('cruce-salidas-kpi-pendientes').textContent = data.kpis.pendientes_salida_cant;
    }
    if (document.getElementById('cruce-salidas-kpi-cerrados')) {
      document.getElementById('cruce-salidas-kpi-cerrados').textContent = data.kpis.reportes_z_cerrados;
    }
    if (document.getElementById('cruce-salidas-kpi-huerfanas')) {
      document.getElementById('cruce-salidas-kpi-huerfanas').textContent = data.kpis.salidas_huerfanas_cant;
    }

    // Badges en pestañas
    if (document.getElementById('cruce-salidas-badge-pendientes')) {
      document.getElementById('cruce-salidas-badge-pendientes').textContent = data.kpis.pendientes_salida_cant;
    }
    if (document.getElementById('cruce-salidas-badge-conciliados')) {
      document.getElementById('cruce-salidas-badge-conciliados').textContent = data.kpis.reportes_z_cerrados;
    }
    if (document.getElementById('cruce-salidas-badge-huerfanas')) {
      document.getElementById('cruce-salidas-badge-huerfanas').textContent = data.kpis.salidas_huerfanas_cant;
    }

    // Render Tab 1: Facturas Pendientes (delegado a función con filtro instantáneo + detección de borradores)
    renderTablaCruceSalidasPendientes();

    // Render Tab 2: Reportes Z Conciliados
    const conciliados = data.reportes_z_conciliados || [];
    if (tbodyConc) {
      if (conciliados.length === 0) {
        tbodyConc.innerHTML = `<tr><td colspan="7" class="text-center" style="padding: 16px; color: #64748b;">No hay reportes Z conciliados en este período.</td></tr>`;
      } else {
        tbodyConc.innerHTML = conciliados.map(z => `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td class="font-mono" style="padding: 10px; font-weight: 600;">${z.fecha}</td>
            <td class="font-mono font-bold" style="padding: 10px; color: var(--ucg-navy);">${z.numero_reporte_z || ('Z-' + z.id)}</td>
            <td class="font-mono" style="padding: 10px; font-weight: 700;">${z.factura_desde || '-'} ➔ ${z.factura_hasta || '-'}</td>
            <td class="font-mono text-center" style="padding: 10px;">${z.cantidad_anuladas || 0}</td>
            <td class="font-mono font-bold" style="padding: 10px; text-align: right; color: var(--ucg-navy);">Bs. ${fmtBs(z.total_bs)}</td>
            <td class="font-mono" style="padding: 10px; text-align: right; color: #0284c7;">$${fmtUsd(z.total_divisa)} USD</td>
            <td style="padding: 10px; text-align: center;">
              <span class="badge badge-success" style="font-weight: 800;">✅ 100% CONCILIADO</span>
            </td>
          </tr>
        `).join('');
      }
    }

    // Render Tab 3: Salidas Huérfanas
    const huerfanas = data.salidas_sin_reporte_z || [];
    if (tbodyHuerf) {
      if (huerfanas.length === 0) {
        tbodyHuerf.innerHTML = `<tr><td colspan="7" class="text-center" style="padding: 16px; color: #16a34a; font-weight: 700;">✅ Todas las salidas registradas están amparadas por un comprobante fiscal.</td></tr>`;
      } else {
        tbodyHuerf.innerHTML = huerfanas.map(m => `
          <tr style="border-bottom: 1px solid #f1f5f9;">
            <td class="font-mono" style="padding: 10px;">${m.fecha}</td>
            <td class="font-mono font-bold" style="padding: 10px;">${m.numero_documento}</td>
            <td class="text-center font-mono" style="padding: 10px;">${m.total_items} ítems</td>
            <td class="font-mono" style="padding: 10px; text-align: right;">Bs. ${fmtBs(m.total_bs)}</td>
            <td class="font-mono" style="padding: 10px; text-align: right; color: #0284c7;">$${fmtUsd(m.total_usd)} USD</td>
            <td style="padding: 10px; font-size: 0.75rem; color: #64748b;">${m.observaciones || '-'}</td>
            <td style="padding: 10px; text-align: center;">
              <div style="display:flex;flex-direction:column;align-items:center;gap:5px;">
                <span class="badge badge-warning" style="font-size: 0.72rem;">⚠️ Sin Reporte Z</span>
                <button type="button"
                  onclick="abrirModalCorregirSalidaHuerfana(${Number(m.id)}, '${escapeHtml(m.numero_documento || '').replace(/'/g, "\\'")}', '${escapeHtml(m.fecha || '')}')"
                  style="background:#0B2447;color:#fff;border:none;border-radius:6px;padding:3px 8px;font-size:0.7rem;font-weight:700;cursor:pointer;"
                  title="Corregir error de tipeo en el N° de factura o fecha y re-vincular automáticamente con su Reporte Z">
                  ✏️ Editar N° / Re-vincular Z
                </button>
              </div>
            </td>
          </tr>
        `).join('');
      }
    }
  } catch (err) {
    console.error('Error cargando panel de cruce de salidas:', err);
    if (tbodyPend) {
      tbodyPend.innerHTML = `<tr><td colspan="8" class="text-center" style="padding: 16px; color: #dc2626;">Error al cargar conciliación de salidas: ${err.message}</td></tr>`;
    }
  }
}

function cerrarModalCorregirSalidaHuerfana() {
  const m = document.getElementById('modal-corregir-salida-huerfana');
  if (m) m.style.display = 'none';
}

function abrirModalCorregirSalidaHuerfana(movId, docActual, fechaActual) {
  let modal = document.getElementById('modal-corregir-salida-huerfana');
  if (!modal) {
    modal = document.createElement('div');
    modal.id = 'modal-corregir-salida-huerfana';
    modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(11,36,71,0.58);display:flex;align-items:center;justify-content:center;padding:16px;';
    modal.addEventListener('click', (e) => { if (e.target === modal) cerrarModalCorregirSalidaHuerfana(); });
    document.body.appendChild(modal);
  }
  modal.style.display = 'flex';
  modal.innerHTML = `
    <div style="background:#fff;border-radius:14px;max-width:440px;width:100%;overflow:hidden;box-shadow:0 20px 45px rgba(11,36,71,0.28);border:1px solid #e2e8f0;">
      <div style="background:#0B2447;color:#fff;padding:13px 16px;display:flex;align-items:center;justify-content:space-between;">
        <div>
          <div style="font-size:0.92rem;font-weight:800;">✏️ Editar N° Factura / Re-vincular Z</div>
          <div style="font-size:0.72rem;color:#cbd5e1;">Movimiento #${movId} — Corrección sin anular ítems</div>
        </div>
        <button type="button" onclick="cerrarModalCorregirSalidaHuerfana()" style="background:transparent;border:none;color:#fff;font-size:1.1rem;cursor:pointer;">✕</button>
      </div>
      <div style="padding:16px;display:flex;flex-direction:column;gap:12px;">
        <div>
          <label style="display:block;font-size:0.76rem;font-weight:700;color:#0B2447;margin-bottom:4px;">N° Factura / Documento</label>
          <input type="text" id="corr-salida-doc" class="form-control font-mono" value="${escapeHtml(docActual)}" placeholder="Ej. 00002511" style="width:100%;font-weight:700;">
        </div>
        <div>
          <label style="display:block;font-size:0.76rem;font-weight:700;color:#0B2447;margin-bottom:4px;">Fecha Fiscal de Salida</label>
          <input type="date" id="corr-salida-fecha" class="form-control font-mono" value="${escapeHtml(fechaActual)}" style="width:100%;">
        </div>
        <div style="font-size:0.74rem;color:#5A6577;background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:8px 10px;">
          Al guardar, el sistema actualizará el correlativo, verificará que no exista duplicado y re-conciliará automáticamente contra el Reporte Z correspondiente.
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;padding-top:4px;">
          <button type="button" onclick="cerrarModalCorregirSalidaHuerfana()" style="background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:8px;padding:7px 12px;font-size:0.8rem;font-weight:700;cursor:pointer;">Cancelar</button>
          <button type="button" id="btn-guardar-corr-salida" onclick="guardarCorreccionSalidaHuerfana(${movId})" style="background:#1D5B9E;color:#fff;border:none;border-radius:8px;padding:7px 14px;font-size:0.8rem;font-weight:700;cursor:pointer;">💾 Guardar y Re-vincular Z</button>
        </div>
      </div>
    </div>
  `;
}

async function guardarCorreccionSalidaHuerfana(movId) {
  const doc = String(document.getElementById('corr-salida-doc')?.value || '').trim();
  const fecha = String(document.getElementById('corr-salida-fecha')?.value || '').trim();
  const btn = document.getElementById('btn-guardar-corr-salida');
  if (!doc) {
    showToast('Debe ingresar un número de factura válido.', 'error');
    return;
  }
  if (btn) { btn.disabled = true; btn.textContent = 'Guardando...'; }
  try {
    const res = await fetch(`/api/fiscal/salidas/${movId}/corregir-factura`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ numero_documento: doc, fecha })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo corregir la factura');

    cerrarModalCorregirSalidaHuerfana();
    const st = data.resultado_cruce?.estatus || '';
    if (st === 'CONCILIADO' || st === 'PENDIENTE_DG67' || st === 'DISCREPANCIA') {
      showToast(`✅ Factura actualizada a "${doc}" y vinculada al Reporte Z (${st}).`, 'success');
    } else {
      showToast(`✅ Factura actualizada a "${doc}". Queda en espera de su Reporte Z.`, 'info');
    }
    await cargarPanelCruceSalidas();
  } catch (err) {
    showToast(err.message || 'Error al corregir factura', 'error');
    if (btn) { btn.disabled = false; btn.textContent = '💾 Guardar y Re-vincular Z'; }
  }
}

function renderTablaCruceSalidasPendientes() {
  const tbodyPend = document.getElementById('tbody-cruce-salidas-pendientes');
  if (!tbodyPend || !cruceSalidasDataCache) return;

  const selPeriodo = document.getElementById('cruce-salidas-filtro-periodo');
  const periodo = selPeriodo ? selPeriodo.value : getPeriodoActivoFiscal();
  const qRaw = String(document.getElementById('cruce-salidas-filtro-buscar')?.value || '').trim().toLowerCase();
  const allPendientes = cruceSalidasDataCache.facturas_pendientes_salida || [];

  const pendientes = qRaw
    ? allPendientes.filter(p => {
        const hay = `${p.factura_numero || ''} ${p.fecha || ''} ${p.numero_reporte_z || ''} ${p.serial_impresora || ''}`.toLowerCase();
        return hay.includes(qRaw);
      })
    : allPendientes;

  if (allPendientes.length === 0) {
    tbodyPend.innerHTML = `<tr><td colspan="8" class="text-center" style="padding: 24px; color: #16a34a; font-weight: 700;">
      🎉 ¡Excelente! No hay facturas fiscales pendientes por dar salida en el almacén para el período ${periodo}.
    </td></tr>`;
    return;
  }

  if (pendientes.length === 0) {
    tbodyPend.innerHTML = `<tr><td colspan="8" class="text-center" style="padding: 18px; color: #64748b;">
      🔍 No se encontraron facturas pendientes que coincidan con "${escapeHtml(qRaw)}".
    </td></tr>`;
    return;
  }

  const borradoresSal = borradoresCache.SALIDA_VENTA || [];

  tbodyPend.innerHTML = pendientes.map(p => {
    const numClean = String(p.factura_numero || '').trim();
    const numPad = numClean.padStart(8, '0');
    const numNorm = numClean.replace(/^0+/, '');
    const numZ = p.numero_reporte_z || ('Z-' + p.reporte_z_id);
    const serial = p.serial_impresora || 'Z0A0000176';
    const tasa = Number(p.tasa_bcv || 889.58);
    const saldoBs = Number(p.saldo_restante_z_bs ?? p.total_z_bs ?? 0);
    const saldoUsd = tasa > 0 ? (saldoBs / tasa) : 0;
    const pendEnZ = Number(p.facturas_pendientes_en_z || 1);

    const borradorMatch = borradoresSal.find(b => {
      const bDocNorm = String(b.numero_documento || '').replace(/[^0-9]/g, '').replace(/^0+/, '');
      return Number(b.libro_ventas_id) === Number(p.reporte_z_id) && bDocNorm && bDocNorm === numNorm;
    });

    const badgeEstado = borradorMatch
      ? `<span class="badge" style="background: #e0f2fe; color: #0369a1; border: 1px solid #7dd3fc; font-size: 0.72rem; font-weight: 800; white-space: nowrap;">💾 Avance (${borradorMatch.total_items || 0} ítems)</span>`
      : `<span class="badge badge-warning" style="font-size: 0.72rem; white-space: nowrap;">⏳ Pendiente Salida</span>`;

    const btnAccion = borradorMatch
      ? `<button type="button" class="btn btn-sm"
            onclick="retomarBorradorMovimiento(${borradorMatch.id}, 'SALIDA_VENTA')"
            style="font-size: 0.75rem; font-weight: 800; padding: 5px 12px; background: linear-gradient(135deg, #059669 0%, #047857 100%); color: #fff; border: none; border-radius: 6px; white-space: nowrap;">
            ▶️ Retomar Avance
          </button>`
      : `<button type="button" class="btn btn-sm btn-navy"
            onclick="seleccionarFacturaZParaDetallarSalida(${p.reporte_z_id}, '${numPad}', '${p.fecha}', ${tasa}, '${serial}', '${numZ}')"
            style="font-size: 0.75rem; font-weight: 800; padding: 5px 12px; white-space: nowrap;">
            📤 Cargar Salida ➔
          </button>`;

    return `
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td class="font-mono" style="padding: 8px 10px; font-weight: 600; white-space: nowrap;">${p.fecha}</td>
        <td class="font-mono font-bold" style="padding: 8px 10px; color: var(--ucg-navy); white-space: nowrap;">${numZ}</td>
        <td class="font-mono" style="padding: 8px 10px; font-size: 0.75rem; color: #64748b; white-space: nowrap;">${serial}</td>
        <td style="padding: 8px 10px; white-space: nowrap;">
          <span class="badge" style="background: #fff7ed; color: #c2410c; border: 1.5px solid #fdba74; font-size: 0.80rem; font-family: monospace; font-weight: 800; padding: 3px 9px;">
            Factura #${numPad}
          </span>
        </td>
        <td class="font-mono" style="padding: 8px 10px; text-align: right; white-space: nowrap;">
          <div style="font-weight: 800; color: #0f172a;">Bs. ${fmtBs(saldoBs)}</div>
          <div style="font-size: 0.71rem; color: #0284c7; font-weight: 700;">$${saldoUsd.toFixed(2)} USD • ${pendEnZ} pend. en Z</div>
        </td>
        <td class="font-mono" style="padding: 8px 10px; font-size: 0.76rem; white-space: nowrap;">Bs. ${fmtBs(tasa)}</td>
        <td style="padding: 8px 10px; white-space: nowrap;">${badgeEstado}</td>
        <td style="padding: 8px 10px; text-align: center; white-space: nowrap;">${btnAccion}</td>
      </tr>
    `;
  }).join('');
}

function filtrarTablaCruceSalidas() {
  renderTablaCruceSalidasPendientes();
}

function toggleVisibilidadPanelCruceSalidas() {
  const content = document.getElementById('cruce-salidas-content');
  const btn = document.getElementById('btn-toggle-panel-cruce-sal');
  if (!content) return;
  const isOculto = content.style.display === 'none';
  content.style.display = isOculto ? 'block' : 'none';
  if (btn) btn.textContent = isOculto ? '👁️ Ocultar / Mostrar' : '👁️ Mostrar Panel';
}

window.filtrarTablaCruceSalidas = filtrarTablaCruceSalidas;
window.toggleVisibilidadPanelCruceSalidas = toggleVisibilidadPanelCruceSalidas;

function cambiarTabCruceSalidas(tab) {
  const tabs = ['pendientes', 'conciliados', 'huerfanas'];
  tabs.forEach(t => {
    const btn = document.getElementById(`tab-btn-cruce-sal-${t}`) || document.getElementById(`tab-btn-cruce-${t}`);
    const vista = document.getElementById(`cruce-salidas-vista-${t}`);
    if (btn && vista) {
      if (t === tab) {
        btn.classList.add('active');
        btn.style.borderBottom = '3px solid var(--ucg-navy)';
        btn.style.color = 'var(--ucg-navy)';
        vista.style.display = 'block';
      } else {
        btn.classList.remove('active');
        btn.style.borderBottom = 'none';
        btn.style.color = '#64748b';
        vista.style.display = 'none';
      }
    }
  });
}

function seleccionarFacturaZParaDetallarSalida(reporteZId, numeroFactura, fecha, tasaBcv, serialImpresora, numReporteZ) {
  const fFecha = document.getElementById('sal-fecha');
  const fFechaTasa = document.getElementById('sal-fecha-tasa');
  const fFact = document.getElementById('sal-factura');
  const fCtrl = document.getElementById('sal-control');
  const fTasa = document.getElementById('sal-tasa');
  const fZId = document.getElementById('sal-libro-ventas-id');

  const pendList = cruceSalidasDataCache?.facturas_pendientes_salida || [];
  const pendMatch = pendList.find(p => Number(p.reporte_z_id) === Number(reporteZId) && String(p.factura_numero).replace(/^0+/, '') === String(numeroFactura).replace(/^0+/, ''))
    || pendList.find(p => Number(p.reporte_z_id) === Number(reporteZId));
  ventaFiscalVinculada = pendMatch ? {
    reporte_z_id: Number(reporteZId),
    numero_reporte_z: numReporteZ || pendMatch.numero_reporte_z || ('Z-' + reporteZId),
    factura_numero: numeroFactura,
    total_z_bs: Number(pendMatch.total_z_bs || 0),
    total_cargado_bs: Number(pendMatch.total_cargado_bs || 0),
    saldo_restante_z_bs: Number(pendMatch.saldo_restante_z_bs ?? pendMatch.total_z_bs ?? 0),
    facturas_pendientes_en_z: Number(pendMatch.facturas_pendientes_en_z || 1),
    tasa_bcv: Number(tasaBcv || pendMatch.tasa_bcv || 889.58)
  } : null;

  if (fFecha) fFecha.value = fecha;
  if (fFechaTasa) fFechaTasa.value = fecha;
  if (fFact) fFact.value = `FACT ${numeroFactura}`;
  if (fCtrl) fCtrl.value = serialImpresora || 'Z0A0000176';
  if (fTasa) fTasa.value = Number(tasaBcv || 889.58).toFixed(4);
  if (fZId) fZId.value = reporteZId;
  calculateExitTotals();

  const banner = document.getElementById('banner-salida-vinculada-z');
  const txt = document.getElementById('banner-salida-vinculada-texto');
  if (banner && txt) {
    banner.style.display = 'flex';
    const metaZ = ventaFiscalVinculada && ventaFiscalVinculada.total_z_bs > 0
      ? ` • Saldo Libro Ventas: Bs. ${fmtBs(ventaFiscalVinculada.saldo_restante_z_bs)}`
      : '';
    txt.innerHTML = `Factura Fiscal <strong>#${numeroFactura}</strong> vinculada al Reporte Z <strong>${numReporteZ}</strong> (${fecha})${metaZ}`;
  }

  document.getElementById('form-salida')?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const primerProd = document.querySelector('#tbody-items-salida .prod-code-search');
  if (primerProd) primerProd.focus();

  showToast(`Factura #${numeroFactura} vinculada. Cuadre el monto contra el Libro de Ventas (±Bs. 0,99) para registrar.`, 'info');
}

// =====================================================================
// GESTIÓN DE BORRADORES / GUARDAR AVANCE (ENTRADAS Y SALIDAS EN LA NUBE)
// =====================================================================
async function cargarBorradoresMovimiento(tipo) {
  try {
    const res = await fetch(`/api/movimientos/borradores?tipo=${encodeURIComponent(tipo)}`);
    if (!res.ok) return [];
    const data = await res.json();
    borradoresCache[tipo] = Array.isArray(data.borradores) ? data.borradores : [];
    renderPanelBorradores(tipo);
    return borradoresCache[tipo];
  } catch (err) {
    console.warn('Error cargando borradores:', err);
    return [];
  }
}

function renderPanelBorradores(tipo) {
  const isEntrada = tipo === 'ENTRADA_COMPRA';
  const container = document.getElementById(isEntrada ? 'panel-borradores-entrada' : 'panel-borradores-salida');
  if (!container) return;

  const lista = borradoresCache[tipo] || [];
  if (lista.length === 0) {
    container.style.display = 'none';
    container.innerHTML = '';
    return;
  }

  const activeId = Number(document.getElementById(isEntrada ? 'ent-borrador-id' : 'sal-borrador-id')?.value || 0);
  const fmtBsL = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  container.style.display = 'block';
  container.innerHTML = `
    <div class="borradores-panel-header">
      <h4 class="borradores-panel-title">
        📝 Avances / Borradores Guardados (${lista.length})
      </h4>
      <span style="font-size: 0.74rem; color: #64748b;">
        Facturas en proceso guardadas en la nube (no afectan el inventario hasta su registro final).
      </span>
    </div>
    <div class="borradores-grid">
      ${lista.map(b => {
        const isEditing = activeId && Number(b.id) === activeId;
        const docLabel = b.numero_documento ? escapeHtml(b.numero_documento) : `Borrador #${b.id}`;
        const provLabel = b.proveedor_nombre ? escapeHtml(b.proveedor_nombre) : (isEntrada ? 'Proveedor sin asignar' : 'Cliente sin indicar');
        const itemsTxt = `${Number(b.total_items || 0)} ítems • ${Number(b.total_unidades || 0)} unds`;
        const fechaAct = b.actualizado_en ? String(b.actualizado_en).slice(0, 16) : '';
        return `
          <div class="borrador-card${isEditing ? ' active-editing' : ''}">
            <div class="borrador-card-top">
              <div>
                <div class="borrador-doc-badge">${isEntrada ? '📥' : '📤'} ${docLabel}</div>
                <div class="borrador-meta"><strong>${provLabel}</strong></div>
              </div>
              ${isEditing ? '<span class="badge" style="background:#0284c7;color:#fff;font-size:0.68rem;">En edición</span>' : ''}
            </div>
            <div class="borrador-meta">
              ${itemsTxt} &nbsp;|&nbsp; Fecha doc: <span class="font-mono">${escapeHtml(b.fecha_factura || b.fecha || '-')}</span><br>
              Guardado: <span class="font-mono">${escapeHtml(fechaAct)}</span> por <strong>${escapeHtml(b.usuario_responsable || '-')}</strong>
            </div>
            <div class="borrador-amounts">
              <span>Bs. ${fmtBsL(b.total_bs)}</span>
              <span style="color:#0284c7;">$${Number(b.total_usd || 0).toFixed(2)} USD</span>
            </div>
            <div class="borrador-actions">
              <button type="button" class="btn btn-sm btn-emerald" style="flex:1; font-weight:800; font-size:0.75rem;"
                      onclick="retomarBorradorMovimiento(${b.id}, '${tipo}')">
                ▶️ Retomar Avance
              </button>
              <button type="button" class="btn btn-sm btn-secondary" style="font-size:0.75rem; color:#be123c;"
                      title="Eliminar avance guardado"
                      onclick="eliminarBorradorMovimiento(${b.id}, '${tipo}')">
                🗑️
              </button>
            </div>
          </div>
        `;
      }).join('')}
    </div>
  `;
}

async function guardarBorradorMovimiento(tipo) {
  const isEntrada = tipo === 'ENTRADA_COMPRA';
  const btn = document.getElementById(isEntrada ? 'btn-guardar-borrador-entrada' : 'btn-guardar-borrador-salida');

  const borradorId = document.getElementById(isEntrada ? 'ent-borrador-id' : 'sal-borrador-id')?.value || null;
  const subtipo = document.getElementById(isEntrada ? 'ent-subtipo' : 'sal-subtipo')?.value || (isEntrada ? 'COMPRA_NACIONAL' : 'VENTA');
  const fecha = document.getElementById(isEntrada ? 'ent-fecha' : 'sal-fecha')?.value || '';
  const fechaFactura = isEntrada ? (document.getElementById('ent-fecha-factura')?.value || fecha) : fecha;
  const doc = document.getElementById(isEntrada ? 'ent-factura' : 'sal-factura')?.value.trim() || '';
  const nroControl = document.getElementById(isEntrada ? 'ent-control' : 'sal-control')?.value.trim() || '';
  const tasa = parseFloat(document.getElementById(isEntrada ? 'ent-tasa' : 'sal-tasa')?.value || '') || getTasaBcvPorFechaOPeriodo(fechaFactura);
  const fechaTasa = document.getElementById(isEntrada ? 'ent-fecha-tasa' : 'sal-fecha-tasa')?.value || fechaFactura;
  const modoMoneda = document.getElementById(isEntrada ? 'ent-modo-moneda' : 'sal-modo-moneda')?.value || 'BS';
  const metodoVal = !isEntrada ? (document.getElementById('sal-metodo-val')?.value || 'CPP') : 'CPP';
  const usuarioResp = document.getElementById(isEntrada ? 'ent-usuario' : 'sal-usuario')?.value.trim() || state.currentUser?.usuario || 'TIENDA_DG67';
  const obs = document.getElementById(isEntrada ? 'ent-obs' : 'sal-obs')?.value.trim() || '';

  const provSel = isEntrada ? document.getElementById('ent-proveedor') : null;
  const provId = provSel && provSel.value ? parseInt(provSel.value, 10) : null;
  const provNombre = isEntrada
    ? (provSel && provSel.selectedIndex > 0 ? provSel.options[provSel.selectedIndex].textContent.trim() : '')
    : (obs || 'Venta Tienda');

  const lcId = isEntrada ? (document.getElementById('ent-libro-compra-id')?.value || null) : null;
  const lvId = !isEntrada ? (document.getElementById('sal-libro-ventas-id')?.value || null) : null;

  const subUp = String(subtipo).toUpperCase();
  const pctIva = isEntrada
    ? (subUp.includes('AJUSTE') ? 0 : 0.16)
    : ((subUp === 'VENTA' || subUp.includes('RETIRO')) ? 0.16 : 0);

  const rows = document.querySelectorAll(isEntrada ? '#tbody-items-entrada tr' : '#tbody-items-salida tr');
  const items = [];
  let totalUnidades = 0;
  let totalBs = 0;
  let totalUsd = 0;

  rows.forEach(r => {
    const selEl = r.querySelector(isEntrada ? '.ent-prod-select' : '.sal-prod-select');
    const searchEl = r.querySelector('.prod-code-search');
    const prodId = selEl?.value ? parseInt(selEl.value, 10) : null;
    const opt = selEl && selEl.selectedIndex >= 0 ? selEl.options[selEl.selectedIndex] : null;
    const searchText = (searchEl?.value || '').trim();
    const qty = parseFloat(r.querySelector(isEntrada ? '.ent-qty-input' : '.sal-qty-input')?.value || 0);
    const unitBs = parseFloat(r.querySelector(isEntrada ? '.ent-cost-bs-input' : '.sal-price-bs-input')?.value || 0);
    const unitUsd = parseFloat(r.querySelector(isEntrada ? '.ent-cost-input' : '.sal-price-usd-input')?.value || 0);

    if (!prodId && !searchText && unitBs <= 0 && unitUsd <= 0) return;

    items.push({
      producto_id: prodId,
      codigo: opt?.dataset?.codigo || '',
      descripcion: opt?.dataset?.desc || '',
      search_text: searchText,
      cantidad: Number.isFinite(qty) && qty > 0 ? qty : 1,
      unit_bs: Number.isFinite(unitBs) ? Number(unitBs.toFixed(2)) : 0,
      unit_usd: Number.isFinite(unitUsd) ? Number(unitUsd.toFixed(2)) : 0
    });

    if (prodId && qty > 0) {
      totalUnidades += qty;
      const baseBs = qty * unitBs;
      const baseUsd = qty * unitUsd;
      totalBs += baseBs * (1 + pctIva);
      totalUsd += baseUsd * (1 + pctIva);
    }
  });

  if (!doc && !provId && !lcId && !lvId && items.length === 0) {
    showToast('Ingrese al menos el N° de factura o un artículo antes de guardar un avance.', 'warning');
    return;
  }

  const body = {
    id: borradorId ? parseInt(borradorId, 10) : null,
    tipo,
    subtipo,
    numero_documento: doc,
    nro_control: nroControl,
    proveedor_id: provId,
    proveedor_nombre: provNombre,
    libro_compras_id: lcId ? parseInt(lcId, 10) : null,
    libro_ventas_id: lvId ? parseInt(lvId, 10) : null,
    fecha,
    fecha_factura: fechaFactura,
    tasa_bcv: tasa,
    moneda_operacion: modoMoneda,
    total_items: items.filter(i => i.producto_id).length,
    total_unidades: Number(totalUnidades.toFixed(2)),
    total_bs: Number(totalBs.toFixed(2)),
    total_usd: Number(totalUsd.toFixed(2)),
    usuario_responsable: usuarioResp,
    payload: {
      header: {
        subtipo, fecha, fecha_factura: fechaFactura, numero_documento: doc, nro_control: nroControl,
        tasa_bcv: tasa, fecha_tasa_bcv: fechaTasa, modo_moneda: modoMoneda, metodo_val: metodoVal,
        usuario_responsable: usuarioResp, observaciones: obs, proveedor_id: provId,
        libro_compras_id: lcId ? parseInt(lcId, 10) : null,
        libro_ventas_id: lvId ? parseInt(lvId, 10) : null
      },
      compraFiscalVinculada: isEntrada ? compraFiscalVinculada : null,
      ventaFiscalVinculada: !isEntrada ? ventaFiscalVinculada : null,
      items
    }
  };

  const originalHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Guardando avance...';
  }

  try {
    const res = await fetch('/api/movimientos/borradores', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo guardar el avance');

    const hiddenBor = document.getElementById(isEntrada ? 'ent-borrador-id' : 'sal-borrador-id');
    if (hiddenBor && data.id) hiddenBor.value = String(data.id);

    const banner = document.getElementById(isEntrada ? 'banner-borrador-entrada-activo' : 'banner-borrador-salida-activo');
    const bTitle = document.getElementById(isEntrada ? 'banner-borrador-entrada-title' : 'banner-borrador-salida-title');
    const bSub = document.getElementById(isEntrada ? 'banner-borrador-entrada-sub' : 'banner-borrador-salida-sub');
    const hora = new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' });
    if (banner) banner.style.display = 'flex';
    if (bTitle) bTitle.textContent = `📝 Avance guardado (${doc || ('Borrador #' + data.id)}) — ${hora}`;
    if (bSub) bSub.textContent = `${body.total_items} artículo(s) respaldados en la nube. Puede continuar ahora o retomarlo más tarde sin afectar el stock.`;

    await cargarBorradoresMovimiento(tipo);
    if (isEntrada) renderTablasCruceEntradas();
    else renderTablaCruceSalidasPendientes();

    showToast(`💾 ${data.message || 'Avance guardado correctamente en la nube.'}`, 'success');
  } catch (err) {
    showToast(err.message || 'Error guardando avance.', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = originalHtml;
    }
  }
}

async function retomarBorradorMovimiento(borradorId, tipo) {
  const isEntrada = tipo === 'ENTRADA_COMPRA';
  let borrador = (borradoresCache[tipo] || []).find(b => Number(b.id) === Number(borradorId));
  if (!borrador) {
    await cargarBorradoresMovimiento(tipo);
    borrador = (borradoresCache[tipo] || []).find(b => Number(b.id) === Number(borradorId));
  }
  if (!borrador) {
    showToast('No se encontró el avance guardado.', 'error');
    return;
  }

  if (!state.catalogProducts || state.catalogProducts.length === 0) {
    await ensureCatalogProducts();
  }

  let parsed = {};
  try {
    parsed = JSON.parse(borrador.payload_json || '{}');
  } catch (_e) {
    parsed = {};
  }
  const h = parsed.header || {};
  const items = Array.isArray(parsed.items) ? parsed.items : [];

  resetForm(isEntrada ? 'form-entrada' : 'form-salida', false);

  if (isEntrada) {
    if (document.getElementById('ent-borrador-id')) document.getElementById('ent-borrador-id').value = String(borrador.id);
    if (document.getElementById('ent-subtipo') && h.subtipo) document.getElementById('ent-subtipo').value = h.subtipo;
    if (document.getElementById('ent-proveedor') && h.proveedor_id) document.getElementById('ent-proveedor').value = String(h.proveedor_id);
    if (document.getElementById('ent-factura')) document.getElementById('ent-factura').value = h.numero_documento || borrador.numero_documento || '';
    if (document.getElementById('ent-control')) document.getElementById('ent-control').value = h.nro_control || borrador.nro_control || '00-';
    if (document.getElementById('ent-fecha-factura') && h.fecha_factura) document.getElementById('ent-fecha-factura').value = h.fecha_factura;
    if (document.getElementById('ent-fecha') && h.fecha) document.getElementById('ent-fecha').value = h.fecha;
    if (document.getElementById('ent-tasa') && h.tasa_bcv) document.getElementById('ent-tasa').value = Number(h.tasa_bcv).toFixed(4);
    if (document.getElementById('ent-fecha-tasa') && h.fecha_tasa_bcv) document.getElementById('ent-fecha-tasa').value = h.fecha_tasa_bcv;
    if (document.getElementById('ent-modo-moneda') && h.modo_moneda) document.getElementById('ent-modo-moneda').value = h.modo_moneda;
    if (document.getElementById('ent-usuario') && h.usuario_responsable) document.getElementById('ent-usuario').value = h.usuario_responsable;
    if (document.getElementById('ent-obs')) document.getElementById('ent-obs').value = h.observaciones || '';

    if (parsed.compraFiscalVinculada && parsed.compraFiscalVinculada.libro_compra_id) {
      compraFiscalVinculada = parsed.compraFiscalVinculada;
      if (document.getElementById('ent-libro-compra-id')) {
        document.getElementById('ent-libro-compra-id').value = String(compraFiscalVinculada.libro_compra_id);
      }
      const bannerLc = document.getElementById('banner-entrada-vinculada-lc');
      const titleLc = document.getElementById('banner-entrada-vinculada-title');
      const subLc = document.getElementById('banner-entrada-vinculada-sub');
      if (bannerLc) bannerLc.style.display = 'block';
      if (titleLc) titleLc.innerHTML = `🔗 Vinculando Entrada con Factura #${escapeHtml(compraFiscalVinculada.nro_factura || '')} de ${escapeHtml(compraFiscalVinculada.razon_social || '')}`;
      if (subLc) subLc.innerHTML = `Monto Fiscal a Cuadrar al Espejo: <strong>Bs. ${fmtBs(compraFiscalVinculada.total_bs || 0)} ($${Number(compraFiscalVinculada.total_usd || 0).toFixed(2)} USD)</strong> • Base: Bs. ${fmtBs(compraFiscalVinculada.base_bs || 0)} • IVA: Bs. ${fmtBs(compraFiscalVinculada.iva_bs || 0)}.`;
    }

    if (items.length > 0) {
      items.forEach(it => addEntryRow(it));
    } else {
      addEntryRow();
    }

    const banner = document.getElementById('banner-borrador-entrada-activo');
    const bTitle = document.getElementById('banner-borrador-entrada-title');
    const bSub = document.getElementById('banner-borrador-entrada-sub');
    if (banner) banner.style.display = 'flex';
    if (bTitle) bTitle.textContent = `📝 Retomando Avance: ${borrador.numero_documento || ('Borrador #' + borrador.id)}`;
    if (bSub) bSub.textContent = `${items.length} línea(s) cargadas desde la nube. Complete los artículos restantes y presione "Registrar Entrada en Almacén" o vuelva a "Guardar Avance".`;

    calculateEntryTotals(true);
    renderPanelBorradores('ENTRADA_COMPRA');
    document.getElementById('form-entrada')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } else {
    if (document.getElementById('sal-borrador-id')) document.getElementById('sal-borrador-id').value = String(borrador.id);
    if (document.getElementById('sal-subtipo') && h.subtipo) document.getElementById('sal-subtipo').value = h.subtipo;
    if (document.getElementById('sal-metodo-val') && h.metodo_val) document.getElementById('sal-metodo-val').value = h.metodo_val;
    if (document.getElementById('sal-fecha') && h.fecha) document.getElementById('sal-fecha').value = h.fecha;
    if (document.getElementById('sal-factura')) document.getElementById('sal-factura').value = h.numero_documento || borrador.numero_documento || '';
    if (document.getElementById('sal-control')) document.getElementById('sal-control').value = h.nro_control || borrador.nro_control || 'Z0A0000176';
    if (document.getElementById('sal-modo-moneda') && h.modo_moneda) document.getElementById('sal-modo-moneda').value = h.modo_moneda;
    if (document.getElementById('sal-tasa') && h.tasa_bcv) document.getElementById('sal-tasa').value = Number(h.tasa_bcv).toFixed(4);
    if (document.getElementById('sal-fecha-tasa') && h.fecha_tasa_bcv) document.getElementById('sal-fecha-tasa').value = h.fecha_tasa_bcv;
    if (document.getElementById('sal-usuario') && h.usuario_responsable) document.getElementById('sal-usuario').value = h.usuario_responsable;
    if (document.getElementById('sal-obs')) document.getElementById('sal-obs').value = h.observaciones || '';

    if (parsed.ventaFiscalVinculada && parsed.ventaFiscalVinculada.reporte_z_id) {
      ventaFiscalVinculada = parsed.ventaFiscalVinculada;
      if (document.getElementById('sal-libro-ventas-id')) {
        document.getElementById('sal-libro-ventas-id').value = String(ventaFiscalVinculada.reporte_z_id);
      }
      const bannerZ = document.getElementById('banner-salida-vinculada-z');
      const txtZ = document.getElementById('banner-salida-vinculada-texto');
      if (bannerZ && txtZ) {
        bannerZ.style.display = 'flex';
        const metaZ = ventaFiscalVinculada.total_z_bs > 0
          ? ` • Saldo Libro Ventas: Bs. ${fmtBs(ventaFiscalVinculada.saldo_restante_z_bs)}`
          : '';
        txtZ.innerHTML = `Factura Fiscal <strong>#${escapeHtml(ventaFiscalVinculada.factura_numero || '')}</strong> vinculada al Reporte Z <strong>${escapeHtml(ventaFiscalVinculada.numero_reporte_z || '')}</strong>${metaZ}`;
      }
    }

    if (items.length > 0) {
      items.forEach(it => addExitRow(it));
    } else {
      addExitRow();
    }

    const banner = document.getElementById('banner-borrador-salida-activo');
    const bTitle = document.getElementById('banner-borrador-salida-title');
    const bSub = document.getElementById('banner-borrador-salida-sub');
    if (banner) banner.style.display = 'flex';
    if (bTitle) bTitle.textContent = `📝 Retomando Avance: ${borrador.numero_documento || ('Borrador #' + borrador.id)}`;
    if (bSub) bSub.textContent = `${items.length} línea(s) cargadas desde la nube. Complete los repuestos restantes y presione "Registrar Venta / Salida" o vuelva a "Guardar Avance".`;

    calculateExitTotals(true);
    renderPanelBorradores('SALIDA_VENTA');
    document.getElementById('form-salida')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  showToast(`▶️ Avance "${borrador.numero_documento || ('#' + borrador.id)}" restaurado con ${items.length} línea(s).`, 'info');
}

async function eliminarBorradorMovimiento(borradorId, tipo) {
  if (!confirm('¿Eliminar este avance guardado? Esta acción no afecta el inventario ni los libros fiscales.')) return;
  try {
    const res = await fetch(`/api/movimientos/borradores/${borradorId}`, { method: 'DELETE' });
    if (!res.ok) throw new Error('Error eliminando borrador');
    const isEntrada = tipo === 'ENTRADA_COMPRA';
    const hiddenEl = document.getElementById(isEntrada ? 'ent-borrador-id' : 'sal-borrador-id');
    if (hiddenEl && Number(hiddenEl.value) === Number(borradorId)) {
      hiddenEl.value = '';
      const banner = document.getElementById(isEntrada ? 'banner-borrador-entrada-activo' : 'banner-borrador-salida-activo');
      if (banner) banner.style.display = 'none';
    }
    await cargarBorradoresMovimiento(tipo);
    if (isEntrada) renderTablasCruceEntradas();
    else renderTablaCruceSalidasPendientes();
    showToast('🗑️ Avance guardado eliminado.', 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

window.cargarBorradoresMovimiento = cargarBorradoresMovimiento;
window.guardarBorradorMovimiento = guardarBorradorMovimiento;
window.retomarBorradorMovimiento = retomarBorradorMovimiento;
window.eliminarBorradorMovimiento = eliminarBorradorMovimiento;

function desvincularSalidaLibroVentas() {
  const fZId = document.getElementById('sal-libro-ventas-id');
  if (fZId) fZId.value = '';
  ventaFiscalVinculada = null;
  const banner = document.getElementById('banner-salida-vinculada-z');
  if (banner) banner.style.display = 'none';
  calculateExitTotals(true);
  showToast('Desvinculado del Reporte Z', 'info');
}

async function eliminarVenta(id) {
  if (!confirm('¿Deseas eliminar este registro del Libro de Ventas?')) return;
  try {
    const res = await fetch(`/api/fiscal/libro-ventas/${id}`, { method: 'DELETE' });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Error al eliminar');
    showToast('Registro de venta eliminado', 'success');
    await loadLibroVentas();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function exportarLibroVentasExcel() {
  const periodo = document.getElementById('ventas-periodo-select')?.value || getPeriodoActivoFiscal();
  showToast('Generando Libro de Ventas en Excel (Formato Oficial SENIAT)...', 'info');

  try {
    let url = `/api/fiscal/libro-ventas?`;
    if (periodo !== 'TODOS') url += `periodo=${periodo}&`;
    const res = await fetch(url);
    const ventas = await res.json();
    if (!res.ok || !Array.isArray(ventas) || ventas.length === 0) {
      showToast('No hay datos en el Libro de Ventas para exportar.', 'warning');
      return;
    }

    if (typeof XLSX === 'undefined') {
      descargarDesdeUrlDirecta(`/api/export/libro-ventas?periodo=${encodeURIComponent(periodo)}`);
      return;
    }

    const rows = ventas.map((v, idx) => ({
      "N° OP": idx + 1,
      "FECHA REPORTE": v.fecha || '',
      "N° REPORTE Z": v.numero_reporte_z || '',
      "SERIAL MÁQUINA": v.serial_impresora || 'Z0A0000176',
      "DESDE FACTURA": v.factura_desde || '',
      "HASTA FACTURA": v.factura_hasta || '',
      "CANT. COMPROBANTES": Number(v.cantidad_comprobantes || 1),
      "TOTAL VENTAS (BS)": Number(v.total_bs || 0),
      "TOTAL REF ($ USD)": Number(v.total_divisa || 0),
      "EXENTO (BS)": Number(v.exento_bs || 0),
      "BASE IMPONIBLE (BS)": Number(v.base_imponible_bs || 0),
      "BASE REF ($ USD)": Number(v.base_imponible_divisa || 0),
      "ALÍCUOTA": `${((v.alicuota || 0.16) * 100).toFixed(0)}%`,
      "DÉBITO FISCAL (BS)": Number(v.iva_bs || 0),
      "DÉBITO REF ($ USD)": Number(v.monto_iva_divisa || 0),
      "TASA BCV": Number(v.tasa_bcv || 889.58)
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    const sheetName = periodo ? `VENTAS_${periodo}` : 'LIBRO_VENTAS';
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
    const fileName = `LIBRO_VENTAS_DG67_${periodo || 'HISTORICO'}.xlsx`;
    exportarWorkbookSeguro(wb, fileName);
    showToast(`✅ Libro de Ventas descargado exitosamente (${rows.length} comprobantes).`, 'success');
  } catch (err) {
    console.error('Error exportando Libro de Ventas:', err);
    descargarDesdeUrlDirecta(`/api/export/libro-ventas?periodo=${encodeURIComponent(periodo)}`);
  }
}

function imprimirLibroVentas() {
  const periodo = document.getElementById('ventas-periodo-select')?.value || getPeriodoActivoFiscal();
  const ventas = fiscalStateNew.ventas || [];
  const decl = (fiscalStateNew.declaraciones || []).find(d => d.periodo === periodo) || {};

  let rowsHtml = '';
  let totCant = 0, totAnul = 0, totExento = 0, totBase = 0, totIva = 0, totTotal = 0;

  ventas.forEach((v, idx) => {
    const cant = Number(v.cantidad_comprobantes || 1);
    const cantAnul = Number(v.cantidad_anuladas || 0);
    const ex = Number(v.exento_bs || 0);
    const base = Number(v.base_imponible_bs || 0);
    const iva = Number(v.iva_bs || 0);
    const total = Number(v.total_bs || (base + iva + ex));

    totCant += cant;
    totAnul += cantAnul;
    totExento += ex;
    totBase += base;
    totIva += iva;
    totTotal += total;

    const listaAnuladas = v.facturas_anuladas_lista 
      ? v.facturas_anuladas_lista 
      : (cantAnul > 0 ? `${cantAnul} anul.` : '0');

    rowsHtml += `
      <tr>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${idx + 1}</td>
        <td style="text-align:center; font-family:monospace; white-space:nowrap;">${v.fecha || '-'}</td>
        <td style="text-align:center; font-family:monospace; font-weight:700; color:#000080; white-space:nowrap;">${v.serial_impresora || 'Z0A0000176'}</td>
        <td style="text-align:center; font-family:monospace; white-space:nowrap;">${String(v.numero_reporte_z || (idx + 1)).padStart(4, '0')}</td>
        <td style="text-align:center; white-space:nowrap;">CONSUMIDOR FINAL (RESUMEN DIARIO Z)</td>
        <td style="text-align:center; font-family:monospace; font-weight:700; white-space:nowrap;">${v.factura_desde || '-'}</td>
        <td style="text-align:center; font-family:monospace; font-weight:700; white-space:nowrap;">${v.factura_hasta || '-'}</td>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${cant}</td>
        <td style="text-align:center; font-family:monospace; font-size:8px; white-space:nowrap; color:${cantAnul > 0 ? '#b91c1c' : '#64748b'}; font-weight:${cantAnul > 0 ? '700' : '500'};">${listaAnuladas}</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; white-space:nowrap;">${fmtBs(total)}</td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">${fmtBs(ex)}</td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; white-space:nowrap;">${fmtBs(base)}</td>
        <td style="text-align:center; font-weight:700; white-space:nowrap;">${((v.alicuota !== undefined && v.alicuota !== null ? Number(v.alicuota) : 0.16) * 100).toFixed(0)}%</td>
        <td style="text-align:right; font-family:monospace; font-weight:700; color:#0A5CF5; white-space:nowrap;">${fmtBs(iva)}</td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
      </tr>
    `;
  });

  const retPeriodo = Number(decl.iva_retenido_bs || 0);

  const printHtml = `
    <div class="print-preview-container seniat-landscape">
      <!-- Encabezado Formal SENIAT (Titularidad Exclusiva INVERSIONES DG 67, C.A.) -->
      <div class="seniat-official-header">
        <div class="seniat-header-left">
          <div class="seniat-company-title" style="font-size: 13.5px; font-weight: 900; color: #000080; letter-spacing: 0.02em; white-space: nowrap;">INVERSIONES DG 67, C.A.</div>
          <div class="seniat-company-rif" style="font-size: 10.5px; font-weight: 800; color: #0f172a; margin-top: 2px; white-space: nowrap;">RIF: J-50700865-7</div>
          <div class="seniat-company-address" style="font-size: 8.5px; color: #475569; max-width: 320px; line-height: 1.25; margin-top: 3px;">
            Domicilio Fiscal: Av. Sur 11 entre Esq. Bolívar y Miranda, Casa N° 112, Local S/N, San Agustín del Norte, Caracas D.C.
          </div>
        </div>

        <div class="seniat-header-center">
          <div style="font-size: 8.5px; font-weight: 800; letter-spacing: 0.08em; color: #475569; text-transform: uppercase;">
            REPÚBLICA BOLIVARIANA DE VENEZUELA • SENIAT • REGIÓN CAPITAL
          </div>
          <h2 style="font-size: 14px; font-weight: 900; color: #000080; margin: 3px 0; text-transform: uppercase; letter-spacing: 0.02em;">
            LIBRO ESPECIAL DE VENTAS DEL IMPUESTO AL VALOR AGREGADO (IVA)
          </h2>
          <div style="font-size: 9px; font-weight: 700; color: #1e293b;">
            Artículos 77 y 78 del Reglamento General de la Ley del IVA • Registro Fiscal de Máquina Fiscal <strong>Z0A0000176</strong>
          </div>
          <div style="margin-top: 5px; display: inline-block; padding: 3px 12px; background: #eff6ff; border: 1px solid #93c5fd; border-radius: 4px; font-size: 9.5px; font-weight: 900; color: #000080;">
            PERÍODO IMPOSITIVO: ${getNombrePeriodoFormal(periodo)}
          </div>
        </div>

        <div class="seniat-header-right">
          <div style="font-weight: 800; color: #0f172a;">MÁQUINA FISCAL: Z0A0000176</div>
          <div>Días Reportados: ${ventas.length}</div>
          <div>Comprobantes Emitidos: ${totCant}</div>
          <div>Fecha Emisión: ${new Date().toLocaleDateString('es-VE')}</div>
        </div>
      </div>

      <!-- Tabla Formal Libro de Ventas SENIAT (16 Columnas Oficiales con Facturas Anuladas) -->
      <table class="print-preview-table seniat-grid-table">
        <thead>
          <tr class="seniat-group-header">
            <th colspan="9" style="text-align:center; background:#e2e8f0; color:#0f172a;">IDENTIFICACIÓN DEL REPORTE DIARIO "Z" Y NUMERACIÓN FISCAL</th>
            <th colspan="3" style="text-align:center; background:#dbeafe; color:#000080;">VENTAS TOTALES, EXENTAS Y EXPORTACIONES</th>
            <th colspan="4" style="text-align:center; background:#dcfce7; color:#14532d;">VENTAS INTERNAS GRAVADAS (ALÍCUOTA GENERAL 16%)</th>
          </tr>
          <tr>
            <th style="width: 28px; text-align:center; white-space:nowrap;">N° OP</th>
            <th style="width: 85px; text-align:center; white-space:nowrap;">FECHA REPORTE Z</th>
            <th style="width: 82px; text-align:center; white-space:nowrap;">SERIAL MÁQ. FISCAL</th>
            <th style="width: 55px; text-align:center; white-space:nowrap;">N° REP. Z</th>
            <th style="white-space:nowrap;">CONCEPTO / ADQUIRIENTE</th>
            <th style="width: 78px; text-align:center; white-space:nowrap;">DESDE FACTURA N°</th>
            <th style="width: 78px; text-align:center; white-space:nowrap;">HASTA FACTURA N°</th>
            <th style="width: 48px; text-align:center; white-space:nowrap;">CANT. COMP.</th>
            <th style="width: 90px; text-align:center; white-space:nowrap;" title="Relación de comprobantes anulados (Providencia 00071)">FACTURAS ANULADAS</th>
            <th style="width: 95px; text-align:right; white-space:nowrap;">TOTAL VENTAS INCL. IVA (BS)</th>
            <th style="width: 75px; text-align:right; white-space:nowrap;">VENTAS EXENTAS / NO GRAV.</th>
            <th style="width: 66px; text-align:right; white-space:nowrap;">EXPORTACIONES (0%)</th>
            <th style="width: 95px; text-align:right; white-space:nowrap;">BASE IMPONIBLE INTERNA (BS)</th>
            <th style="width: 38px; text-align:center; white-space:nowrap;">% ALÍC.</th>
            <th style="width: 88px; text-align:right; white-space:nowrap;">DÉBITO FISCAL IVA (BS)</th>
            <th style="width: 72px; text-align:right; white-space:nowrap;">IVA RETENIDO POR CLIENTE</th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="16" style="text-align:center; padding: 14px;">Sin operaciones de venta registradas para este período impositivo.</td></tr>'}
        </tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:900; border-top: 2px solid #000080;">
            <td colspan="7" style="text-align:right; font-size: 9px; color:#000080; white-space:nowrap;">TOTALES MÁQUINA FISCAL Z0A0000176 (${periodo}):</td>
            <td style="text-align:center; white-space:nowrap;">${totCant}</td>
            <td style="text-align:center; font-family:monospace; font-size:8.5px; white-space:nowrap; color:${totAnul > 0 ? '#b91c1c' : '#64748b'};">${totAnul > 0 ? `${totAnul} anul.` : '0'}</td>
            <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(totTotal)}</td>
            <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(totExento)}</td>
            <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
            <td style="text-align:right; font-family:monospace; color:#000080; white-space:nowrap;">Bs. ${fmtBs(totBase)}</td>
            <td style="text-align:center; white-space:nowrap;">16%</td>
            <td style="text-align:right; font-family:monospace; color:#0A5CF5; white-space:nowrap;">Bs. ${fmtBs(totIva)}</td>
            <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(retPeriodo)}</td>
          </tr>
        </tfoot>
      </table>

      <!-- Cuadro Oficial de Resumen del Libro de Ventas (Cruce Forma 30 SENIAT) -->
      <div class="seniat-summary-boxes">
        <div class="seniat-summary-box">
          <div class="seniat-box-title">RESUMEN DEL LIBRO DE VENTAS (BASE PARA AUTOLIQUIDACIÓN FORMA 30 SENIAT)</div>
          <table class="print-preview-table" style="margin-bottom:0; font-size: 8.5px;">
            <thead>
              <tr>
                <th style="width: 75px; text-align:center; white-space:nowrap;">ÍTEM F-30</th>
                <th>CONCEPTO TRIBUTARIO (VENTAS INTERNAS Y EXPORTACIONES)</th>
                <th style="width: 140px; text-align:right; white-space:nowrap;">BASE IMPONIBLE (BS)</th>
                <th style="width: 140px; text-align:right; white-space:nowrap;">DÉBITO FISCAL IVA (BS)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td style="text-align:center; font-weight:800; white-space:nowrap;">40</td>
                <td>Ventas Internas No Gravadas / Exentas</td>
                <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(totExento)}</td>
                <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:800; white-space:nowrap;">41</td>
                <td>Ventas de Exportación (Alícuota 0%)</td>
                <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
                <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:800; white-space:nowrap;">42</td>
                <td><strong>Ventas Internas Gravadas por Alícuota General (16%) — Contribuyentes y No Contribuyentes</strong></td>
                <td style="text-align:right; font-family:monospace; font-weight:800; white-space:nowrap;">Bs. ${fmtBs(totBase)}</td>
                <td style="text-align:right; font-family:monospace; font-weight:800; color:#0A5CF5; white-space:nowrap;">Bs. ${fmtBs(totIva)}</td>
              </tr>
              <tr>
                <td style="text-align:center; font-weight:800; white-space:nowrap;">442 / 443</td>
                <td>Ventas Internas Gravadas por Alícuota Adicional (31%) / Reducida (8%)</td>
                <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
                <td style="text-align:right; font-family:monospace; white-space:nowrap;">0,00</td>
              </tr>
              <tr style="background:#eff6ff; font-weight:900; color:#000080;">
                <td style="text-align:center; font-weight:900; white-space:nowrap;">46 / 47</td>
                <td>TOTAL VENTAS Y DÉBITOS FISCALES DEL PERÍODO IMPOSITIVO</td>
                <td style="text-align:right; font-family:monospace; font-weight:900; white-space:nowrap;">Bs. ${fmtBs(totBase + totExento)}</td>
                <td style="text-align:right; font-family:monospace; font-weight:900; color:#0A5CF5; white-space:nowrap;">Bs. ${fmtBs(totIva)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- Firmas y Certificación -->
      <div class="print-footer-signatures seniat-3-signatures">
        <div>
          <div class="sig-line">ELABORADO POR ADMINISTRACIÓN</div>
          <div style="font-size: 8.5px; color:#475569; margin-top:2px;">Control Interno & Máquina Fiscal Z0A0000176</div>
        </div>
        <div>
          <div class="sig-line">REVISADO POR CONTADOR PÚBLICO</div>
          <div style="font-size: 8.5px; color:#475569; margin-top:2px;">C.P.C. Colegiado N° ____________</div>
        </div>
        <div>
          <div class="sig-line">REPRESENTANTE LEGAL / SELLO HÚMEDO</div>
          <div style="font-size: 8.5px; color:#475569; margin-top:2px;">INVERSIONES DG 67, C.A. • RIF: J-50700865-7</div>
        </div>
      </div>
    </div>
  `;

  abrirModalImpresionFiscal(`Libro Oficial de Ventas SENIAT (Art. 77 Reglamento IVA) - ${periodo}`, printHtml);
}


// 3. SUBMÓDULO: DECLARACIONES Y RESUMEN IVA FORMA 30
// --------------------------------------------------------------------------
async function loadDeclaracionDetalle() {
  const periodo = document.getElementById('decl-periodo-select')?.value || getPeriodoActivoFiscal();
  syncMonthPills('pills-decl-bar', periodo);

  try {
    const [detailRes, historyRes] = await Promise.all([
      fetch(`/api/fiscal/declaracion/${periodo}`),
      fetch('/api/fiscal/declaraciones-iva')
    ]);

    const detailData = await detailRes.json();
    const historyData = await historyRes.json();

    fiscalStateNew.declaraciones = historyData;

    // Render Cards
    const d = detailData.declaracion || {};
    const c = detailData.compras || {};
    const v = detailData.ventas || {};

    const vBase = Number(d.ventas_base_bs !== undefined && d.ventas_base_bs > 0 ? d.ventas_base_bs : (v.total_base || 0));
    const vDeb = Number(d.debito_fiscal_bs !== undefined && d.debito_fiscal_bs > 0 ? d.debito_fiscal_bs : (v.total_iva || 0));
    const vExento = Number(v.total_exento || 0);
    const vDias = Number(d.total_ventas_dias !== undefined && d.total_ventas_dias > 0 ? d.total_ventas_dias : (v.count_lotes || 0));

    const cBase = Number(d.compras_base_bs !== undefined && d.compras_base_bs > 0 ? d.compras_base_bs : (c.total_base || 0));
    const cCred = Number(d.credito_fiscal_bs !== undefined && d.credito_fiscal_bs > 0 ? d.credito_fiscal_bs : (c.total_iva || 0));
    const cFacs = Number(d.total_compras_facturas !== undefined && d.total_compras_facturas > 0 ? d.total_compras_facturas : (c.count_facturas || 0));
    const excAnt = Number(d.excedente_anterior_bs !== undefined ? d.excedente_anterior_bs : 0);
    const excSig = Number(d.excedente_siguiente_bs !== undefined ? d.excedente_siguiente_bs : 0);
    const aPagar = Number(d.total_a_pagar_bs !== undefined ? d.total_a_pagar_bs : 0);
    const cRet = Number(d.iva_retenido_bs !== undefined ? d.iva_retenido_bs : 0);

    const totCredDeducible = cCred + excAnt;
    const tasaRefF30 = Number(typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(periodo) : 889.58) || 889.58;
    const fmtBsDual = (bsVal) => {
      const n = Number(bsVal || 0);
      const usd = tasaRefF30 > 0 ? (n / tasaRefF30) : 0;
      return `Bs. ${fmtBs(n)} <small style="font-size:0.74em; color:#0284c7; font-weight:600;">($${fmtUsd(usd)})</small>`;
    };

    fiscalStateNew.vExentoActual = vExento;

    // Débitos
    document.getElementById('f30-ventas-base').innerHTML = fmtBsDual(vBase);
    document.getElementById('f30-ventas-debito').innerHTML = fmtBsDual(vDeb);
    document.getElementById('f30-ventas-exento').innerHTML = fmtBsDual(vExento);
    document.getElementById('f30-ventas-dias').textContent = `${vDias} días facturados`;
    document.getElementById('f30-total-debitos').innerHTML = fmtBsDual(vDeb);

    // Créditos
    document.getElementById('f30-compras-base').innerHTML = fmtBsDual(cBase);
    document.getElementById('f30-compras-credito').innerHTML = fmtBsDual(cCred);
    document.getElementById('f30-excedente-anterior').innerHTML = fmtBsDual(excAnt);
    document.getElementById('f30-compras-facs').textContent = `${cFacs} facturas`;
    document.getElementById('f30-total-creditos').innerHTML = fmtBsDual(totCredDeducible);

    // Resultado
    document.getElementById('f30-res-debitos').innerHTML = fmtBsDual(vDeb);
    document.getElementById('f30-res-creditos').innerHTML = `- ${fmtBsDual(totCredDeducible)}`;
    document.getElementById('f30-res-retenciones').innerHTML = `- ${fmtBsDual(cRet)}`;

    const badge = document.getElementById('decl-status-badge');
    const resBox = document.getElementById('f30-box-resultado');
    const resLbl = document.getElementById('f30-lbl-resultado');
    const resVal = document.getElementById('f30-val-resultado');

    // Sincronizar el registro del período en el arreglo de histórico para que todas las vistas coincidan
    const histIdx = Array.isArray(historyData) ? historyData.findIndex(item => item.periodo === periodo) : -1;
    if (histIdx >= 0) {
      historyData[histIdx] = {
        ...historyData[histIdx],
        ventas_base_bs: vBase,
        debito_fiscal_bs: vDeb,
        exento_ventas_bs: vExento,
        compras_base_bs: cBase,
        credito_fiscal_bs: cCred,
        excedente_anterior_bs: excAnt,
        excedente_siguiente_bs: excSig,
        total_a_pagar_bs: aPagar,
        total_ventas_dias: vDias,
        total_compras_facturas: cFacs,
        estatus: d.estatus || historyData[histIdx].estatus
      };
    }

    cacheDeclaracionesIva = historyData;
    fiscalStateNew.declaraciones = historyData;

    const isDeclarado = isPeriodoFiscalDeclarado(periodo);

    if (isDeclarado) {
      badge.textContent = 'DECLARADO ANTE SENIAT (CERRADO)';
      badge.style.background = '#dcfce7';
      badge.style.color = '#15803d';
    } else {
      badge.textContent = 'MES ACTUAL EN PREPARACIÓN';
      badge.style.background = '#dbeafe';
      badge.style.color = '#1e40af';
    }

    const accionCierreContainer = document.getElementById('f30-accion-cierre-container');
    if (accionCierreContainer) {
      if (!isDeclarado) {
        accionCierreContainer.innerHTML = `
          <button type="button" class="btn btn-navy" onclick="cerrarDeclaracionPeriodo('${periodo}')" 
            style="background:#0B2447; color:#fff; font-weight:800; padding:6px 14px; font-size:0.78rem; box-shadow:0 2px 6px rgba(11,36,71,0.25);">
            🔒 Finalizar y Cerrar Declaración ${periodo} (SENIAT)
          </button>
        `;
      } else {
        accionCierreContainer.innerHTML = `
          <div style="display:flex; align-items:center; gap:6px;">
            <span class="badge" style="background:#dcfce7; color:#15803d; font-weight:800; font-size:0.75rem; padding:6px 12px; border:1px solid #86efac;">
              ✅ PERÍODO CERRADO (LIBROS BLOQUEADOS)
            </span>
            <button type="button" class="btn btn-sm btn-secondary" onclick="reabrirDeclaracionPeriodo('${periodo}')" 
              style="font-size:0.72rem; padding:4px 8px;" title="Reapertura excepcional para rectificativa fiscal">
              🔓 Reabrir
            </button>
          </div>
        `;
      }
    }

    if (aPagar > 0) {
      resBox.className = 'highlight-box-pagar';
      resLbl.textContent = 'TOTAL IMPUESTO A PAGAR AL SENIAT:';
      resVal.textContent = `Bs. ${aPagar.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
    } else {
      resBox.className = 'highlight-box-favor';
      resLbl.textContent = 'EXCEDENTE DE CRÉDITO PARA EL MES SIGUIENTE:';
      resVal.textContent = `Bs. ${excSig.toLocaleString('es-VE', { minimumFractionDigits: 2 })}`;
    }

    // Render Historical Table
    renderDeclaracionesHistorico(historyData);
  } catch (err) {
    console.error('Error cargando detalle de declaración:', err);
  }
}

function seleccionarPeriodoDeclaracion(periodo) {
  const sel = document.getElementById('decl-periodo-select');
  if (sel) {
    sel.value = periodo;
    loadDeclaracionDetalle();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function irALibroDesdeForma30(tipoLibro, periodoParam) {
  const periodo = periodoParam || document.getElementById('decl-periodo-select')?.value || getPeriodoActivoFiscal();
  if (tipoLibro === 'compras') {
    const sel = document.getElementById('compras-periodo-select');
    if (sel) sel.value = periodo;
    switchTab('tab-libro-compras');
  } else if (tipoLibro === 'ventas') {
    const sel = document.getElementById('ventas-periodo-select');
    if (sel) sel.value = periodo;
    switchTab('tab-libro-ventas');
  }
}

function renderDeclaracionesHistorico(declaraciones) {
  const tbody = document.getElementById('tbody-declaraciones-historico');
  if (!tbody) return;

  if (!declaraciones || declaraciones.length === 0) {
    tbody.innerHTML = `<tr><td colspan="10" class="text-center">No hay declaraciones registradas.</td></tr>`;
    return;
  }

  const currentSelected = document.getElementById('decl-periodo-select')?.value || getPeriodoActivoFiscal();
  const nombresMes = new Proxy({}, {
    get: (_, prop) => (window.CalendarioFiscal ? window.CalendarioFiscal.formatearPeriodo(String(prop), 'largo') : String(prop))
  });

  tbody.innerHTML = declaraciones.map(d => {
    const isEnProceso = d.estatus === 'EN_PROCESO';
    const isSelected = d.periodo === currentSelected;
    const statusPill = isEnProceso
      ? `<span class="badge" style="background:#dbeafe; color:#1e40af;">EN PREPARACIÓN</span>`
      : `<span class="badge" style="background:#dcfce7; color:#15803d;">DECLARADO</span>`;

    const aPagarNum = Number(d.total_a_pagar_bs || 0);
    const excSigNum = Number(d.excedente_siguiente_bs || 0);

    return `
      <tr style="cursor: pointer; ${isSelected ? 'background: #eff6ff; border-left: 3px solid #2563eb;' : ''}" onclick="seleccionarPeriodoDeclaracion('${d.periodo}')" title="Haz clic para ver el detalle de Forma 30 de ${d.periodo}">
        <td class="font-bold" style="color: #0f172a; white-space: nowrap;">${nombresMes[d.periodo] || d.periodo}</td>
        <td class="text-right font-mono" style="color: #334155;">Bs. ${Number(d.ventas_base_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono font-bold" style="color: #0f172a;">Bs. ${Number(d.debito_fiscal_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono" style="color: #334155;">Bs. ${Number(d.compras_base_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono font-bold" style="color: #0f172a;">Bs. ${Number(d.credito_fiscal_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono" style="color: #64748b;">Bs. ${Number(d.excedente_anterior_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono font-bold" style="color: #059669;">Bs. ${excSigNum.toLocaleString('es-VE', { minimumFractionDigits: 2 })}</td>
        <td class="text-right font-mono font-bold" style="color: ${aPagarNum > 0 ? '#dc2626' : '#64748b'};">
          ${aPagarNum > 0 ? `Bs. ${aPagarNum.toLocaleString('es-VE', { minimumFractionDigits: 2 })}` : '0,00 Bs.'}
        </td>
        <td class="text-center">${statusPill}</td>
        <td class="text-center" style="white-space: nowrap;" onclick="event.stopPropagation();">
          <button class="btn btn-sm btn-secondary" style="padding: 3px 8px; font-size: 11px;" onclick="irALibroDesdeForma30('compras', '${d.periodo}')" title="Ver Libro de Compras de ${d.periodo}">📥 Compras (${d.total_compras_facturas || 0})</button>
          <button class="btn btn-sm btn-secondary" style="padding: 3px 8px; font-size: 11px;" onclick="irALibroDesdeForma30('ventas', '${d.periodo}')" title="Ver Libro de Ventas de ${d.periodo}">📤 Ventas (${d.total_ventas_dias || 0})</button>
        </td>
      </tr>
    `;
  }).join('');
}

function imprimirDeclaracionForma30() {
  const periodo = document.getElementById('decl-periodo-select')?.value || '2026-09';
  const d = fiscalStateNew.declaraciones.find(x => x.periodo === periodo) || {};
  const [yr, mo] = periodo.split('-');

  const vBase = Number(d.ventas_base_bs || 0);
  const vDeb = Number(d.debito_fiscal_bs || 0);
  const vExento = Number(d.exento_ventas_bs ?? fiscalStateNew.vExentoActual ?? 0);
  const cBase = Number(d.compras_base_bs || 0);
  const cCred = Number(d.credito_fiscal_bs || 0);
  const excAnt = Number(d.excedente_anterior_bs || 0);
  const excSig = Number(d.excedente_siguiente_bs || 0);
  const retPer = Number(d.iva_retenido_bs || 0);
  const aPagar = Number(d.total_a_pagar_bs || 0);
  const totCred = cCred + excAnt;
  const cuotaTributaria = vDeb > totCred ? Number((vDeb - totCred).toFixed(2)) : 0.0;
  const excedenteCredito = totCred > vDeb ? Number((totCred - vDeb).toFixed(2)) : 0.0;
  const isF30Declarada = d.estatus ? d.estatus === 'DECLARADO' : isPeriodoFiscalDeclarado(periodo);

  const printHtml = `
    <div class="print-preview-container seniat-portrait-f30">
      <!-- Encabezado Oficial Forma 30 SENIAT (3 columnas: Logo | Títulos | Caja Forma 30) -->
      <div class="seniat-f30-top-banner">
        <div class="seniat-f30-banner-logo" style="display:flex; flex-direction:column; align-items:center; justify-content:center; border:2px solid #000080; border-radius:4px; padding:4px 8px; background:#f8fafc; min-width:85px;">
          <span style="font-size:14px; font-weight:900; color:#000080; letter-spacing:1px; line-height:1;">SENIAT</span>
          <span style="font-size:6.5px; font-weight:800; color:#475569; letter-spacing:0.5px; margin-top:2px;">FORMA OFICIAL</span>
        </div>
        <div class="seniat-f30-banner-center">
          <div style="font-size: 8.5px; font-weight: 800; color: #334155; letter-spacing: 0.04em; text-transform: uppercase;">
            REPÚBLICA BOLIVARIANA DE VENEZUELA • MINISTERIO DEL PODER POPULAR DE ECONOMÍA Y FINANZAS
          </div>
          <div style="font-size: 11.5px; font-weight: 900; color: #000080; margin: 2px 0; line-height: 1.2;">
            SERVICIO NACIONAL INTEGRADO DE ADMINISTRACIÓN ADUANERA Y TRIBUTARIA (SENIAT)
          </div>
          <div style="font-size: 10px; font-weight: 800; color: #0f172a;">
            DECLARACIÓN Y PAGO DEL IMPUESTO AL VALOR AGREGADO (IVA)
          </div>
        </div>
        <div class="seniat-f30-banner-box">
          <div style="font-size: 14px; font-weight: 900; color: #000080; line-height: 1.1;">FORMA 30</div>
          <div style="font-size: 8.5px; font-weight: 800; color: #1e293b; margin-top: 2px;">PERÍODO: ${mo || '09'} / ${yr || '2026'}</div>
          <div style="font-size: 7.5px; font-weight: 700; color: #475569;">N° PLANILLA INTERNA: F30-${yr || '2026'}${mo || '09'}</div>
        </div>
      </div>

      <!-- Sección A: Datos de Identificación del Contribuyente -->
      <table class="print-preview-table seniat-f30-id-table" style="margin-bottom: 8px; font-size: 9px;">
        <tbody>
          <tr>
            <td style="width: 22%; background:#f1f5f9; font-weight:800;">1. N° DE RIF:</td>
            <td style="width: 28%; font-family:monospace; font-weight:900; font-size:10.5px; color:#000080;">J-50700865-7</td>
            <td style="width: 22%; background:#f1f5f9; font-weight:800;">2. PERÍODO IMPOSITIVO:</td>
            <td style="width: 28%; font-family:monospace; font-weight:900;">MES: ${mo || '09'} &nbsp;|&nbsp; AÑO: ${yr || '2026'}</td>
          </tr>
          <tr>
            <td style="background:#f1f5f9; font-weight:800;">3. RAZÓN SOCIAL:</td>
            <td style="font-weight:900; color:#0f172a;">INVERSIONES DG 67, C.A.</td>
            <td style="background:#f1f5f9; font-weight:800;">4. TIPO CONTRIBUYENTE:</td>
            <td style="font-weight:800;">CONTRIBUYENTE ORDINARIO (NO RETENEDOR DE IVA)</td>
          </tr>
          <tr>
            <td style="background:#f1f5f9; font-weight:800;">5. DOMICILIO FISCAL:</td>
            <td colspan="2" style="font-size: 8.2px;">AV. SUR 11 ENTRE ESQUINAS BOLÍVAR Y MIRANDA, CASA N° 112, LOCAL S/N, URB. SAN AGUSTÍN DEL NORTE, CARACAS (ZONA POSTAL 1010)</td>
            <td style="font-weight:800; text-align:center; background:${isF30Declarada ? '#f0fdf4' : '#eff6ff'}; color:${isF30Declarada ? '#15803d' : '#1e40af'};">
              ${isF30Declarada ? 'DECLARADA ANTE SENIAT' : 'BORRADOR / EN PROCESO'}
            </td>
          </tr>
        </tbody>
      </table>

      <!-- SECCIÓN I: DÉBITOS FISCALES -->
      <table class="print-preview-table seniat-f30-main-table" style="font-size: 9px; margin-bottom: 8px;">
        <thead>
          <tr>
            <th colspan="2" style="background:#000080; color:#fff; text-align:left; padding-left:8px;">A. DÉBITOS FISCALES (VENTAS E INGRESOS DEL PERÍODO)</th>
            <th style="width: 58px; background:#000080; color:#fff; text-align:center;">ÍTEM BASE</th>
            <th style="width: 120px; background:#000080; color:#fff; text-align:right;">BASE IMPONIBLE (BS)</th>
            <th style="width: 58px; background:#000080; color:#fff; text-align:center;">ÍTEM DÉB.</th>
            <th style="width: 120px; background:#000080; color:#fff; text-align:right;">DÉBITO FISCAL (BS)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="width: 24px; text-align:center; font-weight:700;">1</td>
            <td>Ventas Internas No Gravadas (Exentas / Exoneradas / No Sujetas)</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[40]</td>
            <td style="text-align:right; font-family:monospace;">${fmtBs(vExento)}</td>
            <td style="text-align:center; background:#f8fafc;">-</td>
            <td style="text-align:right; font-family:monospace;">-</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">2</td>
            <td>Ventas de Exportación (Alícuota 0%)</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[41]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
            <td style="text-align:center; background:#f8fafc;">-</td>
            <td style="text-align:right; font-family:monospace;">-</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">3</td>
            <td><strong>Ventas Internas Gravadas por Alícuota General (16%)</strong></td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[42]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800;">Bs. ${fmtBs(vBase)}</td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[43]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800; color:#000080;">Bs. ${fmtBs(vDeb)}</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">4</td>
            <td>Ventas Internas Gravadas por Alícuota General más Adicional (31%)</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[442]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[452]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">5</td>
            <td>Ventas Internas Gravadas por Alícuota Reducida (8%)</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[443]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[453]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
          </tr>
          <tr style="background:#eff6ff; font-weight:900;">
            <td style="text-align:center;">6</td>
            <td>TOTAL VENTAS Y DÉBITOS FISCALES PARA EFECTOS DE DETERMINACIÓN</td>
            <td style="text-align:center; font-family:monospace;">[46]</td>
            <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(vBase)}</td>
            <td style="text-align:center; font-family:monospace;">[47]</td>
            <td style="text-align:right; font-family:monospace; color:#000080;">Bs. ${fmtBs(vDeb)}</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">7</td>
            <td>Ajustes a los Débitos Fiscales de Períodos Anteriores</td>
            <td style="text-align:center; background:#f8fafc;">-</td>
            <td style="text-align:right;">-</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[48]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
          </tr>
          <tr style="background:#dbeafe; font-weight:900; color:#000080;">
            <td style="text-align:center;">8</td>
            <td colspan="3">TOTAL DÉBITOS FISCALES DEL PERÍODO (Ítem 47 + Ítem 48)</td>
            <td style="text-align:center; font-family:monospace;">[49]</td>
            <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(vDeb)}</td>
          </tr>
        </tbody>
      </table>

      <!-- SECCIÓN II: CRÉDITOS FISCALES -->
      <table class="print-preview-table seniat-f30-main-table" style="font-size: 9px; margin-bottom: 8px;">
        <thead>
          <tr>
            <th colspan="2" style="background:#14532d; color:#fff; text-align:left; padding-left:8px;">B. CRÉDITOS FISCALES (COMPRAS DEL PERÍODO Y EXCEDENTES)</th>
            <th style="width: 58px; background:#14532d; color:#fff; text-align:center;">ÍTEM BASE</th>
            <th style="width: 120px; background:#14532d; color:#fff; text-align:right;">BASE IMPONIBLE (BS)</th>
            <th style="width: 58px; background:#14532d; color:#fff; text-align:center;">ÍTEM CRÉD.</th>
            <th style="width: 120px; background:#14532d; color:#fff; text-align:right;">CRÉDITO FISCAL (BS)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="width: 24px; text-align:center; font-weight:700;">9</td>
            <td>Compras No Gravadas y/o Sin Derecho a Crédito Fiscal</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[30]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
            <td style="text-align:center; background:#f8fafc;">-</td>
            <td style="text-align:right; font-family:monospace;">-</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">10</td>
            <td>Importaciones Gravadas por Alícuota General (16%)</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[31]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
            <td style="text-align:center; font-family:monospace; background:#f8fafc; font-weight:700;">[32]</td>
            <td style="text-align:right; font-family:monospace;">0,00</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">11</td>
            <td><strong>Compras Internas Gravadas por Alícuota General (16%)</strong></td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[33]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800;">Bs. ${fmtBs(cBase)}</td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[34]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800; color:#14532d;">Bs. ${fmtBs(cCred)}</td>
          </tr>
          <tr style="background:#f0fdf4; font-weight:900;">
            <td style="text-align:center;">12</td>
            <td>TOTAL COMPRAS Y CRÉDITOS FISCALES DEL PERÍODO</td>
            <td style="text-align:center; font-family:monospace;">[35]</td>
            <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(cBase)}</td>
            <td style="text-align:center; font-family:monospace;">[36]</td>
            <td style="text-align:right; font-family:monospace; color:#14532d;">Bs. ${fmtBs(cCred)}</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">13</td>
            <td><strong>Excedente de Créditos Fiscales del Mes Anterior (Ítem 60 de declaración previa)</strong></td>
            <td style="text-align:center; background:#f8fafc;">-</td>
            <td style="text-align:right;">-</td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[38]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800; color:#0284c7;">Bs. ${fmtBs(excAnt)}</td>
          </tr>
          <tr style="background:#dcfce7; font-weight:900; color:#14532d;">
            <td style="text-align:center;">14</td>
            <td colspan="3">TOTAL CRÉDITOS FISCALES DEDUCIBLES (Ítem 36 + Ítem 38)</td>
            <td style="text-align:center; font-family:monospace;">[37]</td>
            <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(totCred)}</td>
          </tr>
        </tbody>
      </table>

      <!-- SECCIÓN III: AUTOLIQUIDACIÓN Y DETERMINACIÓN DE CUOTA TRIBUTARIA -->
      <table class="print-preview-table seniat-f30-main-table" style="font-size: 9px; margin-bottom: 10px;">
        <thead>
          <tr>
            <th colspan="2" style="background:#1e293b; color:#fff; text-align:left; padding-left:8px;">C. AUTOLIQUIDACIÓN DEL IMPUESTO DEL PERÍODO</th>
            <th style="width: 65px; background:#1e293b; color:#fff; text-align:center;">ÍTEM</th>
            <th style="width: 155px; background:#1e293b; color:#fff; text-align:right;">MONTO EN BOLÍVARES (BS)</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td style="width: 24px; text-align:center; font-weight:700;">15</td>
            <td>Total Cuota Tributaria del Período (Si Débitos Ítem 49 &gt; Créditos Ítem 37)</td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[50]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800;">Bs. ${fmtBs(cuotaTributaria)}</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">16</td>
            <td>Excedente de Crédito Fiscal para el Mes Siguiente (Si Créditos Ítem 37 &gt; Débitos Ítem 49)</td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[51 / 60]</td>
            <td style="text-align:right; font-family:monospace; font-weight:800; color:#15803d;">Bs. ${fmtBs(excSig > 0 ? excSig : excedenteCredito)}</td>
          </tr>
          <tr>
            <td style="text-align:center; font-weight:700;">17</td>
            <td>Menos: Retenciones de IVA Descontables del Período (Soportadas de Clientes)</td>
            <td style="text-align:center; font-family:monospace; font-weight:700; background:#f8fafc;">[54 / 66]</td>
            <td style="text-align:right; font-family:monospace; font-weight:700;">Bs. ${fmtBs(retPer)}</td>
          </tr>
          <tr style="background:${aPagar > 0 ? '#fef2f2' : '#f0fdf4'}; font-weight:900; font-size:10px;">
            <td style="text-align:center;">18</td>
            <td>${aPagar > 0 ? 'TOTAL IMPUESTO A PAGAR AL TESORO NACIONAL (SENIAT)' : 'TOTAL A PAGAR (SALDO A FAVOR DEL CONTRIBUYENTE PARA EL MES SIGUIENTE)'}</td>
            <td style="text-align:center; font-family:monospace;">[90]</td>
            <td style="text-align:right; font-family:monospace; color:${aPagar > 0 ? '#be123c' : '#15803d'};">
              Bs. ${fmtBs(aPagar)}
            </td>
          </tr>
        </tbody>
      </table>

      <!-- Declaración Jurada y Firmas -->
      <div style="border: 1px solid #94a3b8; background: #f8fafc; padding: 6px 10px; border-radius: 4px; font-size: 8px; color: #334155; margin-bottom: 18px; text-align: justify; line-height: 1.35;">
        <strong>DECLARACIÓN JURADA:</strong> Juro que los datos contenidos en este Resumen de Declaración Forma 30 han sido extraídos fielmente de los Libros Especiales de Compras y Ventas llevados conforme a la Ley que establece el Impuesto al Valor Agregado y su Reglamento General para el período impositivo <strong>${periodo}</strong>.
      </div>

      <div class="print-footer-signatures seniat-3-signatures" style="margin-top: 22px;">
        <div>
          <div class="sig-line">ELABORADO POR ADMINISTRACIÓN</div>
          <div style="font-size: 8px; color:#475569; margin-top:2px;">Control Interno & Impuestos</div>
        </div>
        <div>
          <div class="sig-line">REVISADO POR CONTADOR PÚBLICO</div>
          <div style="font-size: 8px; color:#475569; margin-top:2px;">CONTADOR PÚBLICO COLEGIADO • CPC N°</div>
        </div>
        <div>
          <div class="sig-line">REPRESENTANTE LEGAL / SELLO HÚMEDO</div>
          <div style="font-size: 8px; color:#475569; margin-top:2px;">INVERSIONES DG 67, C.A. • RIF: J-50700865-7</div>
        </div>
      </div>
    </div>
  `;

  abrirModalImpresionFiscal(`Planilla Oficial Forma 30 SENIAT - Período ${periodo}`, printHtml);
}


// 4. SUBMÓDULO: PANEL DE DIRECTORIO DE PROVEEDORES
// --------------------------------------------------------------------------
async function loadProveedoresDirectorio() {
  const tbody = document.getElementById('tbody-proveedores-panel');
  if (!tbody) return;

  try {
    const res = await fetch('/api/proveedores');
    const proveedores = await res.json();
    fiscalStateNew.proveedores = proveedores;
    state.suppliers = proveedores; // update global
    renderProveedoresDirectorio(proveedores);
  } catch (err) {
    console.error('Error cargando proveedores:', err);
    tbody.innerHTML = `<tr><td colspan="6" class="text-center" style="color: #dc2626;">Error al cargar proveedores</td></tr>`;
  }
}

function renderProveedoresDirectorio(proveedores) {
  const tbody = document.getElementById('tbody-proveedores-panel');
  if (!tbody) return;

  if (!proveedores || proveedores.length === 0) {
    tbody.innerHTML = `<tr><td colspan="6" class="text-center">No se encontraron proveedores.</td></tr>`;
    return;
  }

  tbody.innerHTML = proveedores.map(p => {
    const isInv = p.aplica_inventario === 1;
    const invBadge = isInv
      ? `<span class="badge" style="background:#e0f2fe; color:#0369a1; cursor:pointer;" onclick="toggleAplicaInventarioDirecto(${p.id}, 1)">✅ SÍ (Afecta Almacén)</span>`
      : `<span class="badge" style="background:#fef3c7; color:#92400e; cursor:pointer;" onclick="toggleAplicaInventarioDirecto(${p.id}, 0)">❌ NO (Gasto/Servicio)</span>`;

    const tipoContrib = normalizarTipoContribuyenteClient(p.rif, p.tipo_persona);
    const codIslrProv = (!isInv && p.codigo_concepto_islr) ? (LEGACY_CODIGO_ISLR_MAP[p.codigo_concepto_islr] || p.codigo_concepto_islr) : '';

    return `
      <tr>
        <td class="font-mono font-bold" style="color: var(--ucg-navy);">
          <div>${p.rif || 'S/RIF'}</div>
          <div style="font-size: 10px; font-weight: 700; color: #3F5B8F; margin-top: 2px;">
            ${tipoContrib}${codIslrProv ? ` • XML Cód. ${codIslrProv}` : ''}
          </div>
        </td>
        <td>
          <strong>${p.razon_social}</strong>
          ${p.telefono ? `<div style="font-size: 11px; color: var(--text-muted);">📞 ${p.telefono}</div>` : ''}
        </td>
        <td>
          <select class="form-control" style="font-size: 11px; padding: 4px 8px;" onchange="cambiarTipoServicioDirecto(${p.id}, this.value, ${p.aplica_inventario})">
            ${renderOpcionesServicioHtml(p.tipo_servicio)}
          </select>
        </td>
        <td class="text-center">${invBadge}</td>
        <td class="text-center font-bold font-mono" style="color: var(--ucg-navy);">${Number(p.porcentaje_retencion || 0)}%</td>
        <td class="text-center" style="white-space:nowrap;">
          <button class="btn btn-sm btn-secondary" onclick="openModalNuevoProveedor(${p.id})" style="padding: 4px 10px; font-size: 11px;">
            ✏️ Editar
          </button>
          ${Number(p.total_facturas_asociadas || 0) === 0 ? `
            <button class="btn btn-sm btn-secondary" onclick="eliminarProveedorDirecto(${p.id})" style="padding: 4px 8px; font-size: 11px; color:#be123c; margin-left:4px;" title="Eliminar registro sin facturas ni movimientos">
              🗑️
            </button>
          ` : ''}
        </td>
      </tr>
    `;
  }).join('');
}

function filterProveedoresPanel() {
  const search = (document.getElementById('prov-panel-search')?.value || '').toLowerCase();
  const tipo = document.getElementById('prov-panel-tipo')?.value || 'TODOS';

  let filtered = fiscalStateNew.proveedores;

  if (tipo !== 'TODOS') {
    filtered = filtered.filter(p => p.tipo_servicio === tipo);
  }
  if (search) {
    filtered = filtered.filter(p => {
      return (p.razon_social || '').toLowerCase().includes(search) ||
        (p.rif || '').toLowerCase().includes(search);
    });
  }
  renderProveedoresDirectorio(filtered);
}

async function eliminarProveedorDirecto(id, razonSocial) {
  const nombre = razonSocial || fiscalStateNew.proveedores?.find(x => Number(x.id) === Number(id))?.razon_social || `ID ${id}`;
  if (!confirm(`¿Deseas eliminar definitivamente el registro del proveedor "${nombre}"?\n\nEsta acción solo está permitida para registros que no tengan facturas ni movimientos contables asociados.`)) {
    return;
  }
  try {
    const res = await fetch(`/api/proveedores/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al eliminar proveedor');
    showToast(`Proveedor "${razonSocial}" eliminado exitosamente.`, 'success');
    await loadProveedoresDirectorio();
  } catch (err) {
    showToast(err.message, 'error');
  }
}
window.eliminarProveedorDirecto = eliminarProveedorDirecto;

function actualizarSugerenciaIslrProveedor(autoSet = true, codigoExplicito = null) {
  const rifEl = document.getElementById('m-prov-rif');
  const tipoEl = document.getElementById('m-prov-tipo');
  const tpEl = document.getElementById('m-prov-tipo-persona');
  const codEl = document.getElementById('m-prov-codigo-islr');
  const prevEl = document.getElementById('m-prov-islr-preview');
  const chkInv = document.getElementById('m-prov-aplica-inv');
  if (!rifEl || !tipoEl || !tpEl || !codEl) return;

  const rifVal = rifEl.value.trim().toUpperCase();
  const tipoServicio = tipoEl.value || 'MERCANCIA_REPUESTOS';
  const tpNorm = normalizarTipoContribuyenteClient(rifVal, tpEl.value);
  tpEl.value = tpNorm;

  if (autoSet && chkInv) {
    chkInv.checked = (tipoServicio === 'MERCANCIA_REPUESTOS');
  }

  const conceptos = getConceptosIslrDisponibles();
  codEl.innerHTML = `<option value="">-- No Aplica / Mercancía --</option>` +
    conceptos.map(c => `<option value="${c.codigo}">[${c.codigo}] ${c.descripcion} (${c.pct_tarifa}%)</option>`).join('');

  const { codigoSugerido, concepto } = resolverConceptoIslrClient(tipoServicio, rifVal, tpNorm);
  const esMercancia = (tipoServicio === 'MERCANCIA_REPUESTOS');

  if (codigoExplicito) {
    const cleanExp = LEGACY_CODIGO_ISLR_MAP[codigoExplicito] || codigoExplicito;
    codEl.value = cleanExp;
  } else if (autoSet) {
    codEl.value = esMercancia ? '' : codigoSugerido;
  } else if (!esMercancia) {
    codEl.value = codigoSugerido;
  }

  if (prevEl) {
    if (esMercancia && !codEl.value) {
      prevEl.textContent = `📦 Mercancía de inventario (${tpNorm}) — Sin retención ISLR`;
      prevEl.style.color = '#475569';
    } else {
      const selC = conceptos.find(c => c.codigo === (codEl.value || codigoSugerido)) || concepto;
      const sustTxt = selC.aplica_sustraendo ? ' • Con Sustraendo' : '';
      prevEl.textContent = `✓ XML SENIAT: Cód. ${selC.codigo} (${selC.pct_tarifa}% ${tpNorm}${sustTxt})`;
      prevEl.style.color = '#0B2447';
    }
  }
}
window.actualizarSugerenciaIslrProveedor = actualizarSugerenciaIslrProveedor;

function openModalNuevoProveedor(id = null) {
  const form = document.getElementById('form-nuevo-proveedor');
  form.reset();

  if (id) {
    const prov = fiscalStateNew.proveedores.find(p => p.id === id);
    if (prov) {
      document.getElementById('modal-prov-title').textContent = '✏️ Editar Proveedor Fiscal';
      document.getElementById('m-prov-id').value = prov.id;
      document.getElementById('m-prov-rif').value = prov.rif || '';
      document.getElementById('m-prov-razon').value = prov.razon_social || '';
      document.getElementById('m-prov-tipo').value = prov.tipo_servicio || 'MERCANCIA_REPUESTOS';
      document.getElementById('m-prov-ret-pct').value = String(prov.porcentaje_retencion || '0.0');
      document.getElementById('m-prov-telefono').value = prov.telefono || '';
      document.getElementById('m-prov-email').value = prov.email || '';
      const tpEl = document.getElementById('m-prov-tipo-persona');
      if (tpEl) tpEl.value = normalizarTipoContribuyenteClient(prov.rif, prov.tipo_persona);
      const dirEl = document.getElementById('m-prov-direccion');
      if (dirEl) dirEl.value = prov.direccion_fiscal || '';
      document.getElementById('m-prov-aplica-inv').checked = (prov.aplica_inventario === 1);
      actualizarSugerenciaIslrProveedor(false, prov.codigo_concepto_islr || null);
    }
  } else {
    document.getElementById('modal-prov-title').textContent = '🏢 Registrar Nuevo Proveedor';
    document.getElementById('m-prov-id').value = '';
    document.getElementById('m-prov-aplica-inv').checked = true;
    actualizarSugerenciaIslrProveedor(true);
  }

  document.getElementById('modal-nuevo-proveedor').style.display = 'flex';
}

async function guardarProveedor(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-save-prov');
  btn.disabled = true;
  btn.textContent = 'Guardando...';

  const id = document.getElementById('m-prov-id').value;
  const rifVal = document.getElementById('m-prov-rif').value.trim().toUpperCase();
  const data = {
    rif: rifVal,
    razon_social: document.getElementById('m-prov-razon').value.trim(),
    tipo_servicio: document.getElementById('m-prov-tipo').value,
    aplica_inventario: document.getElementById('m-prov-aplica-inv').checked ? 1 : 0,
    porcentaje_retencion: parseFloat(document.getElementById('m-prov-ret-pct').value) || 0.0,
    telefono: document.getElementById('m-prov-telefono').value.trim() || null,
    email: document.getElementById('m-prov-email').value.trim() || null,
    tipo_persona: normalizarTipoContribuyenteClient(rifVal, document.getElementById('m-prov-tipo-persona')?.value),
    codigo_concepto_islr: document.getElementById('m-prov-codigo-islr')?.value || null,
    direccion_fiscal: document.getElementById('m-prov-direccion')?.value.trim() || ''
  };

  try {
    const url = id ? `/api/proveedores/${id}` : `/api/proveedores`;
    const method = id ? 'PUT' : 'POST';

    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Error al guardar proveedor');

    showToast('Proveedor guardado correctamente', 'success');
    closeModal('modal-nuevo-proveedor');
    await loadProveedoresDirectorio();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Guardar Proveedor';
  }
}

async function toggleAplicaInventarioDirecto(id, actual) {
  const nuevoAplica = actual === 1 ? 0 : 1;
  const prov = fiscalStateNew.proveedores.find(p => p.id === id);
  if (!prov) return;

  try {
    const res = await fetch(`/api/proveedores/${id}/clasificacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo_servicio: prov.tipo_servicio || 'MERCANCIA_REPUESTOS',
        aplica_inventario: nuevoAplica
      })
    });
    if (!res.ok) throw new Error('Error al actualizar');
    showToast('Afectación de inventario actualizada', 'success');
    await loadProveedoresDirectorio();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function cambiarTipoServicioDirecto(id, tipo, aplica) {
  const nuevoAplica = (tipo === 'MERCANCIA_REPUESTOS') ? 1 : 0;
  try {
    const res = await fetch(`/api/proveedores/${id}/clasificacion`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tipo_servicio: tipo,
        aplica_inventario: nuevoAplica
      })
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Error al actualizar');
    showToast(data.message || 'Clasificación de servicio actualizada', 'success');
    await loadProveedoresDirectorio();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================================================
// 5. SUBMÓDULO: COMPROBANTES DE RETENCIÓN DE ISLR (SENIAT PA SNAT/2026/00093)
//    Unión Contable Global, Asesores Contables ("Unimos números, contamos éxitos")
//    Paleta Oficial: #0B2447, #3F5B8F, #19A7CE, #FFFFFF, #F3F4F6, #6B7280
// ==========================================================================

const islrState = {
  comprobantes: [],
  conceptos: [],
  facturasDisponibles: [],
  config: {
    agente_razon_social: 'INVERSIONES DG 67, C.A.',
    agente_rif: 'J-50700865-7',
    agente_direccion: 'AV. SUR 11 ENTRE LAS ESQUINAS BOLÍVAR Y MIRANDA, CASA NRO. 112, LOCAL S/N, URB. SAN AGUSTÍN DEL NORTE, CARACAS',
    agente_telefono: '0212-5771122',
    agente_email: 'dg67contable@gmail.com',
    valor_ut_bs: 43.00,
    factor_sustraendo: 83.3334,
    aplica_imprenta_digital: 0,
    imprenta_razon_social: '',
    imprenta_rif: '',
    imprenta_providencia: '',
    imprenta_fecha_asignacion: ''
  }
};

async function loadModuloRetencionesISLR() {
  try {
    const [cfgRes, concRes] = await Promise.all([
      fetch('/api/islr/config'),
      fetch('/api/islr/conceptos')
    ]);
    if (cfgRes.ok) {
      const cfgPayload = await cfgRes.json();
      islrState.config = cfgPayload?.config ? { ...cfgPayload, ...cfgPayload.config } : cfgPayload;
      const utLbl = document.getElementById('lbl-ut-vigente');
      if (utLbl) utLbl.textContent = Number(islrState.config.valor_ut_bs || 43).toLocaleString('es-VE', { minimumFractionDigits: 2 });
    }
    if (concRes.ok) {
      islrState.conceptos = await concRes.json();
    }
  } catch (err) {
    console.error('Error inicializando catálogos ISLR:', err);
  }
  await loadComprobantesISLR();
}

function seleccionarMesRapidoISLR(periodo) {
  const sel = document.getElementById('islr-periodo-select');
  if (sel) sel.value = periodo;
  loadComprobantesISLR();
}

async function loadComprobantesISLR() {
  const tbody = document.getElementById('tbody-retenciones-islr');
  if (!tbody) return;

  const periodo = document.getElementById('islr-periodo-select')?.value || '2026-09';
  const q = document.getElementById('islr-search-input')?.value?.trim() || '';
  syncMonthPills('pills-islr-bar', periodo);

  const subEl = document.getElementById('kpi-islr-periodo-sub');
  if (subEl) subEl.textContent = periodo === 'TODOS' ? 'Histórico Consolidado 2026' : `Período Fiscal: ${periodo.replace('-', ' - ')}`;

  const isCerrado = isPeriodoFiscalDeclarado(periodo);
  const bannerIslrDeclarado = document.getElementById('banner-islr-declarado');
  if (bannerIslrDeclarado) bannerIslrDeclarado.style.display = isCerrado ? 'flex' : 'none';

  const btnNuevoComp = document.getElementById('btn-nuevo-comprobante-islr');
  if (btnNuevoComp) btnNuevoComp.style.display = isCerrado ? 'none' : 'inline-flex';

  try {
    const params = new URLSearchParams();
    if (periodo) params.append('periodo', periodo);
    if (q) params.append('q', q);

    const res = await fetch(`/api/islr/comprobantes?${params.toString()}`);
    const rows = await res.json();
    if (!res.ok || !Array.isArray(rows)) {
      throw new Error(rows?.error || 'Error cargando comprobantes ISLR');
    }

    islrState.comprobantes = rows;
    renderComprobantesISLR(rows);
  } catch (err) {
    console.error('Error cargando comprobantes ISLR:', err);
    tbody.innerHTML = `<tr><td colspan="11" class="text-center" style="color:#dc2626;">Error cargando comprobantes ISLR: ${err.message}</td></tr>`;
  }
}

function renderComprobantesISLR(rows) {
  const tbody = document.getElementById('tbody-retenciones-islr');
  if (!tbody) return;

  if (!Array.isArray(rows) || rows.length === 0) {
    tbody.innerHTML = `<tr><td colspan="11" class="text-center" style="padding: 24px; color: #6B7280;">No hay comprobantes de retención ISLR emitidos para este período. Haz clic en <strong>"+ Emitir Comprobante ISLR"</strong> para generar uno con numeración de 14 caracteres.</td></tr>`;
    document.getElementById('kpi-islr-count').textContent = '0';
    document.getElementById('kpi-islr-doc-total').textContent = 'Bs. 0,00';
    document.getElementById('kpi-islr-base-total').textContent = 'Bs. 0,00';
    document.getElementById('kpi-islr-retenido-total').textContent = 'Bs. 0,00';
    document.getElementById('tot-islr-doc').textContent = 'Bs. 0,00';
    document.getElementById('tot-islr-base').textContent = 'Bs. 0,00';
    document.getElementById('tot-islr-sust').textContent = 'Bs. 0,00';
    document.getElementById('tot-islr-ret').textContent = 'Bs. 0,00';
    return;
  }

  let totDoc = 0;
  let totBase = 0;
  let totSust = 0;
  let totRet = 0;

  tbody.innerHTML = rows.map((r, idx) => {
    const docBs = Number(r.total_documento_bs || 0);
    const baseBs = Number(r.total_base_imponible_bs || 0);
    const sustBs = Number(r.total_sustraendo_bs || 0);
    const retBs = Number(r.total_islr_retenido_bs || 0);

    totDoc += docBs;
    totBase += baseBs;
    totSust += sustBs;
    totRet += retBs;

    const bgRow = idx % 2 === 1 ? 'background:#F3F4F6;' : 'background:#FFFFFF;';
    const divisaBadge = r.es_multimoneda
      ? `<span class="badge" style="background:#e0f2fe; color:#0B2447; border:1px solid #19A7CE; font-size:9.5px; margin-left:4px;">💱 ${r.moneda_divisa || 'USD'} @ ${Number(r.tasa_bcv || 68.5).toFixed(2)}</span>`
      : '';

    return `
      <tr style="${bgRow}">
        <td class="font-mono font-bold" style="color: #0B2447; font-size: 0.82rem;">
          <span style="border-bottom: 2px solid #19A7CE; padding-bottom: 1px;">${r.nro_comprobante}</span>
        </td>
        <td class="font-mono" style="font-size: 0.76rem; color: #3F5B8F;">
          <strong>${r.fecha_emision}</strong>
          <div style="font-size: 0.68rem; color: #6B7280;">🕒 ${r.hora_emision || '12:00:00'}</div>
        </td>
        <td class="font-mono font-bold" style="color: #0B2447;">${String(r.periodo || '').replace('-', ' - ')}</td>
        <td>
          <div style="font-weight: 800; color: #0B2447;">${r.sujeto_razon_social}</div>
          <div style="font-size: 0.72rem; color: #6B7280; font-family: monospace;">RIF: ${r.sujeto_rif} • ${r.concepto_general || ''} ${divisaBadge}</div>
        </td>
        <td style="font-size: 0.74rem; color: #3F5B8F; font-weight: 600;">
          📧 ${r.sujeto_email || '<span style="color:#dc2626;">Falta Correo</span>'}
        </td>
        <td class="text-center">
          <span class="badge" style="background:#0B2447; color:#FFFFFF; font-size: 10px;">${r.sujeto_tipo_persona || 'PJ-D'}</span>
          <span class="badge" style="background:#e0f2fe; color:#0B2447; border:1px solid #19A7CE; font-size: 10px;">Cód. ${r.codigo_concepto_principal || '055'}</span>
        </td>
        <td class="text-right font-mono">Bs. ${fmtBs(docBs)}</td>
        <td class="text-right font-mono font-bold" style="color: #3F5B8F;">Bs. ${fmtBs(baseBs)}</td>
        <td class="text-right font-mono" style="color: #6B7280;">Bs. ${fmtBs(sustBs)}</td>
        <td class="text-right font-mono font-bold" style="color: #0B2447; font-size: 0.85rem;">Bs. ${fmtBs(retBs)}</td>
        <td class="text-center" style="white-space: nowrap;">
          <button class="btn btn-sm" style="background: #0B2447; color: #FFFFFF; border: 1px solid #19A7CE; padding: 4px 9px; font-size: 11px; font-weight: 700; margin-right: 3px;" onclick="verComprobanteISLRPDF(${r.id})" title="Ver e Imprimir Comprobante Oficial PA SNAT/2026/00093">
            🖨️ PDF Oficial
          </button>
          ${isPeriodoFiscalDeclarado(r.periodo)
            ? `<span class="badge" style="background:#f1f5f9; color:#475569; font-size:10px; padding:3px 7px; border:1px solid #cbd5e1; font-weight:700;" title="Período fiscal declarado ante el SENIAT. Retención protegida contra modificaciones o eliminación.">🔒 Cerrado</span>`
            : `<button class="btn btn-sm btn-secondary" style="padding: 4px 7px; font-size: 11px; color: #be123c;" onclick="eliminarComprobanteISLR(${r.id})" title="Eliminar Comprobante">✕</button>`
          }
        </td>
      </tr>
    `;
  }).join('');

  document.getElementById('kpi-islr-count').textContent = rows.length.toString();
  document.getElementById('kpi-islr-doc-total').textContent = `Bs. ${fmtBs(totDoc)}`;
  document.getElementById('kpi-islr-base-total').textContent = `Bs. ${fmtBs(totBase)}`;
  document.getElementById('kpi-islr-retenido-total').textContent = `Bs. ${fmtBs(totRet)}`;

  document.getElementById('tot-islr-doc').textContent = `Bs. ${fmtBs(totDoc)}`;
  document.getElementById('tot-islr-base').textContent = `Bs. ${fmtBs(totBase)}`;
  document.getElementById('tot-islr-sust').textContent = `Bs. ${fmtBs(totSust)}`;
  document.getElementById('tot-islr-ret').textContent = `Bs. ${fmtBs(totRet)}`;
}

async function emitirISLRDesdeFacturaCompra(libroCompraId) {
  // 1. Localizar la factura seleccionada del Libro de Compras en memoria
  let factura = (fiscalStateNew.compras || []).find(c => Number(c.id) === Number(libroCompraId));
  if (!factura) {
    factura = (islrState.facturasDisponibles || []).find(f => Number(f.id) === Number(libroCompraId));
  }
  if (!factura) {
    factura = (state.purchases || []).find(p => Number(p.id) === Number(libroCompraId));
  }

  // 2. Si no estuviera en memoria (p. ej. tras refrescar), consultar BD
  if (!factura && libroCompraId) {
    try {
      const res = await fetch(`/api/fiscal/libro-compras/${libroCompraId}`);
      if (res.ok) {
        factura = await res.json();
      }
    } catch (e) {
      console.warn('Error localizando factura por ID:', e);
    }
  }

  // 3. Abrir el modal de emisión
  await openModalEmitirRetencionISLR();

  // 4. Si tenemos la factura, precargarla de inmediato con todos sus datos y el cálculo fiscal
  if (factura) {
    await cargarFacturaDirectaEnModalISLR(factura);

    // Sincronizar índice en el desplegable de facturas disponibles si aplica
    const idx = (islrState.facturasDisponibles || []).findIndex(f => Number(f.id) === Number(libroCompraId));
    if (idx !== -1) {
      const sel = document.getElementById('islr-select-factura-compra');
      if (sel) sel.value = String(idx);
    }
  }
}

async function openModalEmitirRetencionISLR() {
  const form = document.getElementById('form-emitir-islr');
  if (form) form.reset();

  const modalEl = document.getElementById('modal-emitir-islr');
  if (modalEl) {
    modalEl.dataset.retencionId = '';
    modalEl.dataset.esExistente = 'false';
  }
  const compInput = document.getElementById('m-islr-nro-comprobante');
  if (compInput) compInput.readOnly = false;

  const btnEmitir = document.querySelector('#modal-emitir-islr button[type="submit"]');
  if (btnEmitir) btnEmitir.textContent = '✅ Emitir y Ver Comprobante Oficial (PA SNAT/2026/00093)';

  const periodoActivo = document.getElementById('islr-periodo-select')?.value;
  const targetPeriodo = (periodoActivo && periodoActivo !== 'TODOS') ? periodoActivo : getPeriodoActivoFiscal();
  document.getElementById('m-islr-periodo').value = targetPeriodo;

  const isCerrado = isPeriodoFiscalDeclarado(targetPeriodo);
  if (btnEmitir) {
    if (isCerrado) {
      btnEmitir.disabled = true;
      btnEmitir.style.background = '#94a3b8';
      btnEmitir.textContent = `🔒 Período ${targetPeriodo} Cerrado (Forma 30 Declarada)`;
    } else {
      btnEmitir.disabled = false;
      btnEmitir.style.background = '';
      btnEmitir.textContent = '✅ Emitir y Ver Comprobante Oficial (PA SNAT/2026/00093)';
    }
  }

  const tasaOficial = typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(targetPeriodo) : 880.12;
  const elTasa = document.getElementById('m-islr-tasa-bcv');
  if (elTasa) elTasa.value = tasaOficial.toFixed(2);

  // Sello de fecha y hora exacta con segundos (DD/MM/AAAA y HH:MM:SS)
  const now = new Date();
  const pad2 = n => String(n).padStart(2, '0');
  document.getElementById('m-islr-fecha-emision').value = `${pad2(now.getDate())}/${pad2(now.getMonth() + 1)}/${now.getFullYear()}`;
  document.getElementById('m-islr-hora-emision').value = `${pad2(now.getHours())}:${pad2(now.getMinutes())}:${pad2(now.getSeconds())}`;

  const utVal = Number(islrState.config?.valor_ut_bs || 43.00);
  const utLbl = document.getElementById('m-islr-ut-label');
  if (utLbl) utLbl.textContent = utVal.toLocaleString('es-VE', { minimumFractionDigits: 2 });

  document.getElementById('box-islr-multimoneda-fields').style.display = 'none';

  // Cargar catálogo Decreto 1.808, proveedores y facturas disponibles del Libro de Compras
  try {
    const [concRes, provRes, facRes] = await Promise.all([
      fetch('/api/islr/conceptos'),
      fetch('/api/proveedores'),
      fetch('/api/islr/facturas-disponibles')
    ]);
    const concs = await concRes.json();
    const provs = await provRes.json();
    const facs = await facRes.json();
    if (Array.isArray(concs) && concs.length > 0) {
      islrState.conceptos = concs;
    }
    state.suppliers = provs;
    islrState.facturasDisponibles = (Array.isArray(facs) && facs.length > 0) ? facs : (fiscalStateNew.compras || []);

    const selSrv = document.getElementById('m-islr-tipo-servicio');
    if (selSrv) selSrv.value = 'CONTRATISTAS_OBRAS_SERVICIOS';

    const selProv = document.getElementById('m-islr-select-proveedor');
    if (selProv && Array.isArray(provs)) {
      selProv.innerHTML = `<option value="">-- Autocompletar desde Directorio de Proveedores (${provs.length}) --</option>` +
        provs.map(p => `<option value="${p.id}">${p.razon_social} (${p.rif})</option>`).join('');
    }

    const selFac = document.getElementById('islr-select-factura-compra');
    if (selFac && Array.isArray(islrState.facturasDisponibles)) {
      selFac.innerHTML = `<option value="">-- Seleccionar factura del Libro de Compras (${islrState.facturasDisponibles.length} disponibles) --</option>` +
        islrState.facturasDisponibles.map((f, i) => {
          const tagTipo = f.aplica_inventario === 0 ? '⚖️ SERVICIO/GASTO' : '📦 COMPRA';
          const codTag = f.codigo_concepto_islr ? ` • Cód.${f.codigo_concepto_islr} (${f.pct_tarifa_sugerida || ''}%)` : '';
          const yaEmitido = f.comprobante_islr_emitido ? ` [Ya Retenido: ${f.comprobante_islr_emitido}]` : '';
          return `<option value="${i}">[${f.periodo}] ${tagTipo} • ${f.razon_social} • Fact: ${f.nro_factura || 'S/N'} • Base: Bs. ${fmtBs(f.base_imponible_bs)}${codTag}${yaEmitido}</option>`;
        }).join('');
    }
  } catch (err) {
    console.error('Error cargando listas para modal ISLR:', err);
  }

  await actualizarProximoNumeroISLR();

  const tbodyItems = document.getElementById('tbody-modal-islr-items');
  if (tbodyItems) tbodyItems.innerHTML = '';
  agregarFilaDetalleISLR();

  document.getElementById('modal-emitir-islr').style.display = 'flex';
}

async function actualizarProximoNumeroISLR() {
  const modalEl = document.getElementById('modal-emitir-islr');
  const periodo = document.getElementById('m-islr-periodo')?.value || getPeriodoActivoFiscal();
  const elTasa = document.getElementById('m-islr-tasa-bcv');
  if (elTasa) {
    const tasaOficial = typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(periodo) : 880.12;
    elTasa.value = tasaOficial.toFixed(2);
    recalcularLineasISLR();
  }

  const esExistente = modalEl?.dataset?.esExistente === 'true';
  const isCerrado = isPeriodoFiscalDeclarado(periodo);
  const btnEmitir = document.getElementById('btn-submit-islr') || document.querySelector('#modal-emitir-islr button[type="submit"]');
  if (btnEmitir) {
    if (isCerrado) {
      btnEmitir.disabled = true;
      btnEmitir.style.background = '#94a3b8';
      btnEmitir.textContent = `🔒 Período ${periodo} Cerrado (Forma 30 Declarada)`;
    } else {
      btnEmitir.disabled = false;
      btnEmitir.style.background = '';
      const compVal = document.getElementById('m-islr-nro-comprobante')?.value || '';
      btnEmitir.textContent = esExistente
        ? `💾 Guardar Corrección del Comprobante N° ${compVal}`
        : `✅ Emitir y Ver Comprobante Oficial (PA SNAT/2026/00093)`;
    }
  }

  // Si ya estamos corrigiendo un comprobante existente y anclado, NO cambiar el número
  if (esExistente) {
    return;
  }

  const yyyymm = String(periodo).replace('-', '').slice(0, 6);
  let asignado = false;
  try {
    const res = await fetch(`/api/islr/proximo-numero?periodo=${encodeURIComponent(periodo)}`);
    if (res.ok) {
      const data = await res.json();
      if (data && data.nro_comprobante) {
        document.getElementById('m-islr-nro-comprobante').value = data.nro_comprobante;
        asignado = true;
      }
    }
  } catch (err) {
    console.warn('Error obteniendo próximo número ISLR:', err);
  }
  if (!asignado) {
    document.getElementById('m-islr-nro-comprobante').value = `${yyyymm}00000001`;
  }
}

function detectarTipoPersonaPorRifISLR(rifVal) {
  const clean = String(rifVal || '').trim().toUpperCase();
  if (!clean) return;
  const selTipo = document.getElementById('m-islr-tipo-persona');
  if (selTipo) {
    selTipo.value = normalizarTipoContribuyenteClient(clean, selTipo.value);
  }
  aplicarServicioYContribuyenteEnModalISLR(true);
}

function aplicarServicioYContribuyenteEnModalISLR(actualizarFilas = true, codigoForzado = null) {
  const rifVal = document.getElementById('m-islr-rif')?.value || '';
  const selTipo = document.getElementById('m-islr-tipo-persona');
  const selSrv = document.getElementById('m-islr-tipo-servicio');
  if (!selTipo) return;

  const tpNorm = normalizarTipoContribuyenteClient(rifVal, selTipo.value);
  selTipo.value = tpNorm;

  const tipoServicio = selSrv?.value || 'CONTRATISTAS_OBRAS_SERVICIOS';
  const resolucion = resolverConceptoIslrClient(tipoServicio, rifVal, tpNorm);
  const catalogo = getConceptosIslrDisponibles();

  let targetCod = resolucion.codigoSugerido;
  if (codigoForzado) {
    const cleanForzado = LEGACY_CODIGO_ISLR_MAP[codigoForzado] || String(codigoForzado).padStart(3, '0');
    const cObj = catalogo.find(c => c.codigo === cleanForzado);
    if (cObj && cObj.tipo_persona === tpNorm) {
      targetCod = cObj.codigo;
    }
  }

  if (actualizarFilas) {
    const concGenEl = document.getElementById('m-islr-concepto-general');
    const mapConceptoGeneral = {
      SERVICIOS_CONTABLES_Y_LEGALES: 'ASESORIA ADMINISTRATIVA Y CONTABLE',
      HONORARIOS_NO_MERCANTILES: 'HONORARIOS PROFESIONALES NO MERCANTILES',
      FLETES_Y_TRANSPORTE: 'FLETES Y TRANSPORTE NACIONAL',
      ARRENDAMIENTO_INMUEBLES: 'ARRENDAMIENTO DE BIEN INMUEBLE',
      ARRENDAMIENTO_MUEBLES: 'ARRENDAMIENTO DE BIENES MUEBLES',
      COMISIONES_MERCANTILES: 'COMISIONES MERCANTILES',
      PUBLICIDAD_Y_PROPAGANDA: 'PUBLICIDAD Y PROPAGANDA COMERCIAL',
      PUBLICIDAD_RADIO: 'PUBLICIDAD EN EMISORA DE RADIO'
    };
    if (concGenEl && mapConceptoGeneral[tipoServicio]) {
      concGenEl.value = mapConceptoGeneral[tipoServicio];
    }

    document.querySelectorAll('#tbody-modal-islr-items tr.islr-item-row').forEach(tr => {
      const selConc = tr.querySelector('.islr-f-concepto');
      if (selConc) {
        selConc.value = targetCod;
        const opt = selConc.options[selConc.selectedIndex];
        if (opt) {
          const pctBase = parseFloat(opt.dataset.base);
          const pctTarifa = parseFloat(opt.dataset.tarifa);
          tr.querySelector('.islr-f-pct-base').value = Number.isFinite(pctBase) ? pctBase : (resolucion.concepto.pct_base || 100);
          tr.querySelector('.islr-f-pct-tarifa').value = Number.isFinite(pctTarifa) ? pctTarifa : (resolucion.concepto.pct_tarifa || 2);
          const descInp = tr.querySelector('.islr-f-desc');
          if (descInp) {
            descInp.value = opt.dataset.desc || resolucion.concepto.descripcion.toUpperCase();
          }
        }
      }
    });
  }

  recalcularLineasISLR();
}
window.aplicarServicioYContribuyenteEnModalISLR = aplicarServicioYContribuyenteEnModalISLR;

function seleccionarProveedorEnModalISLR(provId) {
  if (!provId) return;
  const p = (state.suppliers || []).find(x => String(x.id) === String(provId));
  if (!p) return;

  document.getElementById('m-islr-rif').value = p.rif || '';
  document.getElementById('m-islr-razon').value = p.razon_social || '';
  document.getElementById('m-islr-tipo-persona').value = normalizarTipoContribuyenteClient(p.rif, p.tipo_persona);
  document.getElementById('m-islr-direccion').value = p.direccion_fiscal || 'CARACAS, DISTRITO CAPITAL';
  document.getElementById('m-islr-email').value = p.email || '';

  const selSrv = document.getElementById('m-islr-tipo-servicio');
  if (selSrv) {
    const srvOptExists = Array.from(selSrv.options).some(o => o.value === p.tipo_servicio);
    selSrv.value = srvOptExists ? p.tipo_servicio : 'CONTRATISTAS_OBRAS_SERVICIOS';
  }
  const codProv = (p.aplica_inventario === 0 && p.codigo_concepto_islr) ? p.codigo_concepto_islr : null;
  aplicarServicioYContribuyenteEnModalISLR(true, codProv);
}

// Cargar Factura Directa con Autocalculo de Retenciones (Decreto 1808 • PA SNAT/2026/00093)
async function cargarFacturaDirectaEnModalISLR(f) {
  if (!f) return;

  const modalEl = document.getElementById('modal-emitir-islr');
  const periodo = f.periodo || getPeriodoActivoFiscal();
  const perEl = document.getElementById('m-islr-periodo');
  if (perEl) perEl.value = periodo;

  // 1. ANCLAJE LEGAL: Verificar si esta factura YA TIENE un número de comprobante asignado
  let nroCompAsignado = f.comprobante_islr_emitido || null;
  let retIdAsignado = f.retencion_islr_id || null;
  let esExistente = Boolean(nroCompAsignado);

  try {
    const qUrl = `/api/islr/proximo-numero?periodo=${encodeURIComponent(periodo)}&libro_compra_id=${encodeURIComponent(f.id || '')}&nro_factura=${encodeURIComponent(f.nro_factura || '')}&rif=${encodeURIComponent(f.rif || '')}`;
    const checkRes = await fetch(qUrl);
    if (checkRes.ok) {
      const checkData = await checkRes.json();
      if (checkData.es_existente) {
        nroCompAsignado = checkData.nro_comprobante;
        retIdAsignado = checkData.retencion_id;
        esExistente = true;
      } else if (!nroCompAsignado && checkData.nro_comprobante) {
        nroCompAsignado = checkData.nro_comprobante;
      }
    }
  } catch (err) {
    console.warn('Error verificando correlativo legal ISLR:', err);
  }

  const compInput = document.getElementById('m-islr-nro-comprobante');
  if (compInput && nroCompAsignado) {
    compInput.value = nroCompAsignado;
    compInput.readOnly = esExistente; // Inmutable para proteger el correlativo legal en correcciones
  }

  if (modalEl) {
    modalEl.dataset.retencionId = retIdAsignado || '';
    modalEl.dataset.esExistente = esExistente ? 'true' : 'false';
  }

  const isCerrado = isPeriodoFiscalDeclarado(periodo);
  const btnEmitir = document.querySelector('#modal-emitir-islr button[type="submit"]');
  if (btnEmitir) {
    if (isCerrado) {
      btnEmitir.disabled = true;
      btnEmitir.style.background = '#94a3b8';
      btnEmitir.textContent = `🔒 Período ${periodo} Cerrado (Forma 30 Declarada)`;
    } else {
      btnEmitir.disabled = false;
      btnEmitir.style.background = '';
      btnEmitir.textContent = esExistente
        ? `💾 Guardar Corrección del Comprobante N° ${nroCompAsignado}`
        : `✅ Emitir y Ver Comprobante Oficial (PA SNAT/2026/00093)`;
    }
  }

  // Sincronizar Tasa BCV Oficial: tomar tasa_bcv de la factura (ej. 880.12) o la del período
  const tasaDoc = Number(f.tasa_bcv || (typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(f.fecha || f.periodo) : 880.12));
  const elTasa = document.getElementById('m-islr-tasa-bcv');
  if (elTasa && tasaDoc > 0) {
    elTasa.value = tasaDoc.toFixed(2);
  }

  // 2. Formatear fecha a DD/MM/AAAA
  let fechaDoc = f.fecha || (typeof getHoyLocalISO === 'function' ? getHoyLocalISO() : new Date().toLocaleDateString('en-CA'));
  if (/^\d{4}-\d{2}-\d{2}$/.test(fechaDoc)) {
    const [y, m, d] = fechaDoc.split('-');
    fechaDoc = `${d}/${m}/${y}`;
  }

  // 3. Fecha oficial de emisión del comprobante (debe coincidir con la fecha de la factura en el período)
  const fecEmisionEl = document.getElementById('m-islr-fecha-emision');
  if (fecEmisionEl && fechaDoc) {
    fecEmisionEl.value = fechaDoc;
  }

  // 4. Datos del Sujeto Retenido (Proveedor) y Clasificación Automática Decreto 1.808
  const cleanRif = String(f.rif || '').trim().toUpperCase();
  document.getElementById('m-islr-rif').value = cleanRif;
  document.getElementById('m-islr-razon').value = f.razon_social || '';

  const prov = (state.suppliers || []).find(p =>
    String(p.rif || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase() === cleanRif.replace(/[^A-Za-z0-9]/g, '') ||
    (f.proveedor_id && p.id === f.proveedor_id)
  );
  const isGenericSrv = s => !s || ['MERCANCIA_REPUESTOS', 'ACTIVO_FIJO_EQUIPOS', 'GASTOS_OPERATIVOS_VARIOS'].includes(s);
  const tipoServicioEfectivo = f.tipo_servicio_efectivo || (!isGenericSrv(f.tipo_servicio) ? f.tipo_servicio : (!isGenericSrv(prov?.tipo_servicio) ? prov.tipo_servicio : (f.tipo_servicio || 'CONTRATISTAS_OBRAS_SERVICIOS')));

  const resolucion = resolverConceptoIslrClient(tipoServicioEfectivo, cleanRif, f.tipo_persona || prov?.tipo_persona);
  const tipoPers = resolucion.tipoContribuyente;
  document.getElementById('m-islr-tipo-persona').value = tipoPers;

  const selSrv = document.getElementById('m-islr-tipo-servicio');
  if (selSrv) {
    const srvOptExists = Array.from(selSrv.options).some(o => o.value === tipoServicioEfectivo);
    selSrv.value = srvOptExists ? tipoServicioEfectivo : 'CONTRATISTAS_OBRAS_SERVICIOS';
  }

  const dirFiscal = f.direccion_fiscal || prov?.direccion_fiscal || (cleanRif.includes('50714716') ? 'ESQ. QUESERA A NIQUITAO, EDIF. PARQUE CARABOBO PLAZA, TORRE A PISO 15, CARACAS' : 'CARACAS, DISTRITO CAPITAL');
  const emailProv = f.email || prov?.email || (cleanRif.includes('50714716') ? 'facturacion@unioncontableglobal.com' : '');

  document.getElementById('m-islr-direccion').value = dirFiscal;
  document.getElementById('m-islr-email').value = emailProv;

  const mapConceptoGeneral = {
    SERVICIOS_CONTABLES_Y_LEGALES: 'ASESORIA ADMINISTRATIVA',
    HONORARIOS_NO_MERCANTILES: 'HONORARIOS PROFESIONALES NO MERCANTILES',
    FLETES_Y_TRANSPORTE: 'FLETES Y TRANSPORTE NACIONAL',
    ARRENDAMIENTO_INMUEBLES: 'ARRENDAMIENTO DE BIEN INMUEBLE',
    ARRENDAMIENTO_MUEBLES: 'ARRENDAMIENTO DE BIENES MUEBLES',
    COMISIONES_MERCANTILES: 'COMISIONES MERCANTILES',
    PUBLICIDAD_Y_PROPAGANDA: 'PUBLICIDAD Y PROPAGANDA COMERCIAL',
    PUBLICIDAD_RADIO: 'PUBLICIDAD EN EMISORA DE RADIO'
  };
  document.getElementById('m-islr-concepto-general').value =
    cleanRif.includes('50714716')
      ? 'ASESORIA ADMINISTRATIVA'
      : (mapConceptoGeneral[tipoServicioEfectivo] || 'EJECUCIÓN DE OBRAS Y PRESTACIÓN DE SERVICIOS');

  // 5. Configurar concepto según Decreto 1808 (Servicio x Contribuyente)
  const rawCodFac = LEGACY_CODIGO_ISLR_MAP[f.codigo_concepto_islr] || f.codigo_concepto_islr;
  const concFac = getConceptosIslrDisponibles().find(c => c.codigo === rawCodFac);
  const codConcepto = (concFac && concFac.tipo_persona === tipoPers) ? concFac.codigo : resolucion.codigoSugerido;
  const concFinal = getConceptosIslrDisponibles().find(c => c.codigo === codConcepto) || resolucion.concepto;

  const descConcepto = cleanRif.includes('50714716')
    ? 'ASESORIA 360 GLOBAL - CFT'
    : (f.observaciones_cruce || concFinal.descripcion.toUpperCase());

  // 6. Base y Total con soporte para total_bs / monto_total_bs
  const totBs = Number(f.total_bs !== undefined && f.total_bs !== null && f.total_bs !== '' ? f.total_bs : (f.monto_total_bs || 0));
  const baseBs = Number(f.base_imponible_bs !== undefined && f.base_imponible_bs !== null && f.base_imponible_bs !== '' ? f.base_imponible_bs : (totBs > 0 ? (totBs / 1.16) : 0));

  // 7. Si ya existe comprobante emitido con detalles en BD, conservar sus líneas guardadas
  const tbodyItems = document.getElementById('tbody-modal-islr-items');
  if (tbodyItems) tbodyItems.innerHTML = '';

  let cargadoDesdeComp = false;
  if (esExistente && retIdAsignado) {
    try {
      const compRes = await fetch(`/api/islr/comprobantes/${retIdAsignado}`);
      if (compRes.ok) {
        const compData = await compRes.json();
        if (compData.direccion_sujeto) document.getElementById('m-islr-direccion').value = compData.direccion_sujeto;
        if (compData.email_sujeto) document.getElementById('m-islr-email').value = compData.email_sujeto;
        if (compData.concepto_general) document.getElementById('m-islr-concepto-general').value = compData.concepto_general;
        if (Array.isArray(compData.detalles) && compData.detalles.length > 0) {
          compData.detalles.forEach(det => {
            agregarFilaDetalleISLR({
              libro_compra_id: det.libro_compra_id || f.id,
              fecha_factura: det.fecha_factura || fechaDoc,
              nro_factura: det.nro_factura || f.nro_factura || '',
              nro_control: det.nro_control || f.nro_control || '',
              nro_nota_credito: det.nro_nota_credito || '',
              codigo_concepto: det.codigo_concepto || codConcepto,
              descripcion_concepto: det.descripcion_concepto || descConcepto,
              monto_total_bs: det.monto_total_bs,
              base_imponible_bs: det.base_imponible_bs
            });
          });
          cargadoDesdeComp = true;
        }
      }
    } catch (e) {
      console.warn('No se pudieron cargar líneas existentes ISLR:', e.message);
    }
  }

  if (!cargadoDesdeComp) {
    agregarFilaDetalleISLR({
      libro_compra_id: f.id,
      fecha_factura: fechaDoc,
      nro_factura: f.nro_factura || '',
      nro_control: f.nro_control || '',
      codigo_concepto: codConcepto,
      descripcion_concepto: descConcepto,
      monto_total_bs: totBs,
      base_imponible_bs: baseBs
    });
  }

  // 8. Forzar recálculo inmediato de retenciones y totales
  recalcularLineasISLR();

  if (typeof showToast === 'function') {
    const avisoComp = esExistente ? ` (Comprobante N° ${nroCompAsignado})` : '';
    showToast(`🧾 Datos de ${f.razon_social} (Factura N° ${f.nro_factura})${avisoComp} cargados con retención calculada.`, 'success');
  }
}

async function cargarFacturaCompraEnModalISLR(idxStr) {
  if (idxStr === '' || idxStr === null || idxStr === undefined) return;
  const f = islrState.facturasDisponibles[Number(idxStr)];
  if (!f) return;
  await cargarFacturaDirectaEnModalISLR(f);
}

// Emisión Oficial de Retención Directa desde Ficha de Factura (Unión Global / Proveedores)
async function emitirRetencionDirectaDesdeFactura(f) {
  if (!f) return;
  await openModalEmitirRetencionISLR();
  await cargarFacturaDirectaEnModalISLR(f);
}
window.emitirRetencionDirectaDesdeFactura = emitirRetencionDirectaDesdeFactura;
window.cargarFacturaDirectaEnModalISLR = cargarFacturaDirectaEnModalISLR;

function toggleBloqueMultimonedaISLR() {
  const checked = document.getElementById('m-islr-multimoneda')?.checked;
  const box = document.getElementById('box-islr-multimoneda-fields');
  if (box) box.style.display = checked ? 'flex' : 'none';
  recalcularLineasISLR();
}

function agregarFilaDetalleISLR(prefill = null) {
  const tbody = document.getElementById('tbody-modal-islr-items');
  if (!tbody) return;

  const rowCount = tbody.querySelectorAll('tr').length + 1;
  const fechaEmision = document.getElementById('m-islr-fecha-emision')?.value || '30/10/2026';
  const rifActual = document.getElementById('m-islr-rif')?.value || '';
  const tipoSrvActual = document.getElementById('m-islr-tipo-servicio')?.value || 'CONTRATISTAS_OBRAS_SERVICIOS';
  const resolucionActual = resolverConceptoIslrClient(
    tipoSrvActual,
    rifActual,
    document.getElementById('m-islr-tipo-persona')?.value || 'PJ-D'
  );

  const rawPrefCod = prefill?.codigo_concepto ? (LEGACY_CODIGO_ISLR_MAP[prefill.codigo_concepto] || prefill.codigo_concepto) : null;
  const defaultCod = rawPrefCod || resolucionActual.codigoSugerido;
  const conceptosList = getConceptosIslrDisponibles();

  const foundConcept = conceptosList.find(c => c.codigo === defaultCod) || resolucionActual.concepto || conceptosList[0];

  const tr = document.createElement('tr');
  tr.className = 'islr-item-row';
  tr.dataset.libroCompraId = prefill?.libro_compra_id || '';

  tr.innerHTML = `
    <td class="text-center font-bold row-op-num">${rowCount}</td>
    <td><input type="text" class="form-control font-mono islr-f-fecha" value="${prefill?.fecha_factura || fechaEmision}" style="padding:4px 6px; font-size:0.75rem;" required></td>
    <td><input type="text" class="form-control font-mono font-bold islr-f-factura" value="${prefill?.nro_factura || ''}" placeholder="000013" style="padding:4px 6px; font-size:0.75rem;" required></td>
    <td><input type="text" class="form-control font-mono islr-f-control" value="${prefill?.nro_control || ''}" placeholder="00-00000014" style="padding:4px 6px; font-size:0.75rem;" required></td>
    <td><input type="text" class="form-control font-mono islr-f-ndnc" value="${prefill?.nro_nota_credito || ''}" placeholder="01-REG" style="padding:4px 6px; font-size:0.73rem;"></td>
    <td>
      <select class="form-control islr-f-concepto" style="padding:3px 6px; font-size:0.73rem; margin-bottom:3px; font-weight:700;" onchange="onCambioConceptoFilaISLR(this)">
        ${conceptosList.map(c => `<option value="${c.codigo}" data-base="${c.pct_base}" data-tarifa="${c.pct_tarifa}" data-sust="${c.aplica_sustraendo}" data-desc="${escapeHtml(String(c.descripcion || '').toUpperCase())}" ${c.codigo === defaultCod ? 'selected' : ''}>[${c.codigo}] ${c.descripcion} (${c.pct_tarifa}%)</option>`).join('')}
      </select>
      <input type="text" class="form-control islr-f-desc" value="${escapeHtml(prefill?.descripcion_concepto || foundConcept.descripcion.toUpperCase())}" placeholder="Descripción en comprobante" style="padding:3px 6px; font-size:0.72rem;">
    </td>
    <td><input type="number" step="0.01" class="form-control font-mono text-right islr-f-total" value="${prefill?.monto_total_bs !== undefined ? prefill.monto_total_bs : ''}" placeholder="0.00" style="padding:4px 6px; font-size:0.76rem;" oninput="recalcularLineasISLR()" required></td>
    <td><input type="number" step="0.01" class="form-control font-mono font-bold text-right islr-f-base" value="${prefill?.base_imponible_bs !== undefined ? prefill.base_imponible_bs : ''}" placeholder="0.00" style="padding:4px 6px; font-size:0.76rem; color:#0B2447;" oninput="recalcularLineasISLR()" required></td>
    <td><input type="number" step="0.01" class="form-control font-mono text-center islr-f-pct-base" value="${foundConcept.pct_base || 100}" style="padding:4px 4px; font-size:0.75rem;" oninput="recalcularLineasISLR()"></td>
    <td><input type="number" step="0.01" class="form-control font-mono font-bold text-center islr-f-pct-tarifa" value="${foundConcept.pct_tarifa || 2}" style="padding:4px 4px; font-size:0.75rem; color:#0B2447;" oninput="recalcularLineasISLR()"></td>
    <td><input type="number" step="0.01" class="form-control font-mono text-right islr-f-sustraendo" value="0.00" style="padding:4px 6px; font-size:0.75rem; background:#f8fafc;" readonly></td>
    <td><input type="number" step="0.01" class="form-control font-mono font-bold text-right islr-f-retenido" value="0.00" style="padding:4px 6px; font-size:0.78rem; background:#f0f9ff; color:#0B2447; border-color:#19A7CE;" readonly></td>
    <td class="text-center">
      <button type="button" class="btn btn-sm btn-secondary" style="padding:2px 6px; color:#be123c;" onclick="eliminarFilaDetalleISLR(this)">✕</button>
    </td>
  `;

  tbody.appendChild(tr);
  recalcularLineasISLR();
}

function eliminarFilaDetalleISLR(btn) {
  const tbody = document.getElementById('tbody-modal-islr-items');
  if (!tbody || tbody.querySelectorAll('tr').length <= 1) return;
  btn.closest('tr').remove();
  tbody.querySelectorAll('tr').forEach((r, i) => {
    const cell = r.querySelector('.row-op-num');
    if (cell) cell.textContent = i + 1;
  });
  recalcularLineasISLR();
}

function onCambioConceptoFilaISLR(selectEl) {
  const tr = selectEl.closest('tr');
  const opt = selectEl.options[selectEl.selectedIndex];
  if (!tr || !opt) return;

  const pctBase = parseFloat(opt.dataset.base);
  const pctTarifa = parseFloat(opt.dataset.tarifa);
  tr.querySelector('.islr-f-pct-base').value = Number.isFinite(pctBase) ? pctBase : 100;
  tr.querySelector('.islr-f-pct-tarifa').value = Number.isFinite(pctTarifa) ? pctTarifa : 2;
  const descInp = tr.querySelector('.islr-f-desc');
  if (descInp && opt.dataset.desc) {
    descInp.value = opt.dataset.desc;
  }
  recalcularLineasISLR();
}

function recalcularLineasISLR() {
  const tbody = document.getElementById('tbody-modal-islr-items');
  if (!tbody) return;

  const tipoPers = document.getElementById('m-islr-tipo-persona')?.value || 'PJ-D';
  const utBs = Number(islrState.config?.valor_ut_bs || 43.00);
  const factorSust = Number(islrState.config?.factor_sustraendo || 83.3334);
  const umbralSust = utBs * factorSust;

  let totDoc = 0;
  let totBase = 0;
  let totSust = 0;
  let totRet = 0;

  tbody.querySelectorAll('tr.islr-item-row').forEach(tr => {
    const docBs = parseFloat(tr.querySelector('.islr-f-total')?.value) || 0;
    const baseBs = parseFloat(tr.querySelector('.islr-f-base')?.value) || 0;
    const pctBase = parseFloat(tr.querySelector('.islr-f-pct-base')?.value) || 100;
    const pctTarifa = parseFloat(tr.querySelector('.islr-f-pct-tarifa')?.value) || 0;

    // Sustraendo legal Decreto 1.808: solo PN-R con tarifa 1% o 3% cuando base > umbral UT * 83.3334
    let sustraendo = 0.0;
    if (tipoPers === 'PN-R' && (pctTarifa === 1 || pctTarifa === 3) && baseBs > umbralSust) {
      sustraendo = Number((umbralSust * (pctTarifa / 100)).toFixed(2));
    }

    const baseObjeto = baseBs * (pctBase / 100);
    const retBruta = baseObjeto * (pctTarifa / 100);
    const retNeta = baseBs > 0 ? Math.max(0, Number((retBruta - sustraendo).toFixed(2))) : 0.0;

    tr.querySelector('.islr-f-sustraendo').value = sustraendo.toFixed(2);
    tr.querySelector('.islr-f-retenido').value = retNeta.toFixed(2);

    totDoc += docBs;
    totBase += baseBs;
    totSust += sustraendo;
    totRet += retNeta;
  });

  document.getElementById('m-islr-tot-doc').textContent = `Bs. ${fmtBs(totDoc)}`;
  document.getElementById('m-islr-tot-base').textContent = `Bs. ${fmtBs(totBase)}`;
  document.getElementById('m-islr-tot-sust').textContent = `Bs. ${fmtBs(totSust)}`;
  document.getElementById('m-islr-tot-ret').textContent = `Bs. ${fmtBs(totRet)}`;

  const esMulti = document.getElementById('m-islr-multimoneda')?.checked;
  const divisaLbl = document.getElementById('m-islr-resumen-divisa');
  if (divisaLbl) {
    if (esMulti) {
      const mon = document.getElementById('m-islr-moneda')?.value || 'USD';
      const tasa = parseFloat(document.getElementById('m-islr-tasa-bcv')?.value) || 68.50;
      const eqDoc = tasa > 0 ? (totDoc / tasa) : 0;
      const eqBase = tasa > 0 ? (totBase / tasa) : 0;
      const eqRet = tasa > 0 ? (totRet / tasa) : 0;
      divisaLbl.innerHTML = `💱 <strong>Equivalente en ${mon} (Tasa BCV Bs. ${fmtBs(tasa)}):</strong> Total Doc: <strong>${mon} ${fmtBs(eqDoc)}</strong> • Base Imp.: <strong>${mon} ${fmtBs(eqBase)}</strong> • ISLR Retenido: <strong>${mon} ${fmtBs(eqRet)}</strong>`;
    } else {
      divisaLbl.innerHTML = `Valor Unidad Tributaria (UT) aplicado: <strong>Bs. ${fmtBs(utBs)}</strong> • Factor Sustraendo PN-R: <strong>83,3334 UT</strong>`;
    }
  }
}

async function guardarComprobanteISLR(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-submit-islr');
  btn.disabled = true;

  const nroComprobante = document.getElementById('m-islr-nro-comprobante').value.trim();
  if (!/^\d{14}$/.test(nroComprobante)) {
    showToast('El N° de Comprobante debe tener exactamente 14 dígitos numéricos (AAAAMM + 8 dígitos).', 'error');
    btn.disabled = false;
    return;
  }

  const email = document.getElementById('m-islr-email').value.trim();
  if (!email) {
    showToast('El Correo Electrónico del Proveedor es obligatorio según la PA SNAT/2026/00093.', 'error');
    btn.disabled = false;
    return;
  }

  const detalles = [];
  document.querySelectorAll('#tbody-modal-islr-items tr.islr-item-row').forEach((tr, idx) => {
    const ndncVal = tr.querySelector('.islr-f-ndnc')?.value?.trim() || '';
    detalles.push({
      libro_compra_id: tr.dataset.libroCompraId ? Number(tr.dataset.libroCompraId) : null,
      nro_operacion: idx + 1,
      fecha_factura: tr.querySelector('.islr-f-fecha').value.trim(),
      nro_factura: tr.querySelector('.islr-f-factura').value.trim(),
      nro_control: tr.querySelector('.islr-f-control').value.trim(),
      nro_nota_debito: ndncVal.startsWith('ND') ? ndncVal : '',
      nro_nota_credito: ndncVal.startsWith('NC') ? ndncVal : '',
      tipo_transaccion: ndncVal || '01-REG',
      codigo_concepto: tr.querySelector('.islr-f-concepto').value,
      descripcion_concepto: tr.querySelector('.islr-f-desc').value.trim(),
      monto_total_bs: parseFloat(tr.querySelector('.islr-f-total').value) || 0,
      base_imponible_bs: parseFloat(tr.querySelector('.islr-f-base').value) || 0,
      pct_base: parseFloat(tr.querySelector('.islr-f-pct-base').value) || 100,
      pct_tarifa: parseFloat(tr.querySelector('.islr-f-pct-tarifa').value) || 2,
      sustraendo_bs: parseFloat(tr.querySelector('.islr-f-sustraendo').value) || 0,
      impuesto_retenido_bs: parseFloat(tr.querySelector('.islr-f-retenido').value) || 0
    });
  });

  const modalEl = document.getElementById('modal-emitir-islr');
  const retencionId = modalEl?.dataset?.retencionId;

  const payload = {
    id: retencionId ? Number(retencionId) : undefined,
    nro_comprobante: nroComprobante,
    periodo: document.getElementById('m-islr-periodo').value,
    fecha_emision: document.getElementById('m-islr-fecha-emision').value.trim(),
    hora_emision: document.getElementById('m-islr-hora-emision').value.trim(),
    proveedor_id: document.getElementById('m-islr-select-proveedor').value || null,
    sujeto_rif: document.getElementById('m-islr-rif').value.trim().toUpperCase(),
    sujeto_razon_social: document.getElementById('m-islr-razon').value.trim(),
    sujeto_tipo_persona: normalizarTipoContribuyenteClient(
      document.getElementById('m-islr-rif').value.trim(),
      document.getElementById('m-islr-tipo-persona').value
    ),
    sujeto_tipo_servicio: document.getElementById('m-islr-tipo-servicio')?.value || 'CONTRATISTAS_OBRAS_SERVICIOS',
    sujeto_direccion: document.getElementById('m-islr-direccion').value.trim(),
    sujeto_email: email,
    concepto_general: document.getElementById('m-islr-concepto-general').value.trim(),
    es_multimoneda: document.getElementById('m-islr-multimoneda').checked ? 1 : 0,
    moneda_divisa: document.getElementById('m-islr-moneda').value,
    tasa_bcv: parseFloat(document.getElementById('m-islr-tasa-bcv').value) || (typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(document.getElementById('m-islr-periodo').value) : 880.12),
    valor_ut_aplicado: Number(islrState.config?.valor_ut_bs || 43.00),
    detalles
  };

  const periodoVal = document.getElementById('m-islr-periodo')?.value || getPeriodoActivoFiscal();
  if (isPeriodoFiscalDeclarado(periodoVal)) {
    showToast(`🔒 El período fiscal ${periodoVal} se encuentra DECLARADO y CERRADO formalmente ante el SENIAT (Forma 30). Las retenciones de este mes no admiten modificaciones.`, 'error');
    btn.disabled = false;
    return;
  }

  try {
    const res = await fetch('/api/islr/comprobantes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Error al emitir comprobante ISLR');

    showToast(result.message || 'Comprobante ISLR emitido con éxito', 'success');
    closeModal('modal-emitir-islr');

    // Cambiar filtro al período recién emitido y refrescar vistas
    const selPer = document.getElementById('islr-periodo-select');
    if (selPer) selPer.value = payload.periodo;
    await Promise.all([
      loadComprobantesISLR(),
      loadLibroCompras()
    ]);

    if (result.id) {
      await verComprobanteISLRPDF(result.id);
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function eliminarComprobanteISLR(id) {
  const comp = (islrState.comprobantes || []).find(x => Number(x.id) === Number(id));
  if (comp && isPeriodoFiscalDeclarado(comp.periodo)) {
    showToast(`🔒 El período fiscal ${comp.periodo} está DECLARADO y CERRADO formalmente ante el SENIAT. No se permite eliminar retenciones de un período cerrado.`, 'error');
    return;
  }
  if (!confirm('¿Estás seguro de eliminar este Comprobante de Retención de ISLR?')) return;
  try {
    const res = await fetch(`/api/islr/comprobantes/${id}`, { method: 'DELETE' });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error eliminando comprobante');
    showToast('Comprobante ISLR eliminado', 'success');
    await Promise.all([
      loadComprobantesISLR(),
      typeof loadLibroCompras === 'function' ? loadLibroCompras() : Promise.resolve()
    ]);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function openModalConfigISLR() {
  const c = islrState.config || {};
  document.getElementById('cfg-islr-razon').value = c.agente_razon_social || 'INVERSIONES DG 67, C.A.';
  document.getElementById('cfg-islr-rif').value = c.agente_rif || 'J-50700865-7';
  document.getElementById('cfg-islr-dir').value = c.agente_direccion || 'AV. SUR 11 ENTRE LAS ESQUINAS BOLÍVAR Y MIRANDA, CASA NRO. 112, LOCAL S/N, URB. SAN AGUSTÍN DEL NORTE, CARACAS';
  document.getElementById('cfg-islr-tel').value = c.agente_telefono || '0212-5771122';
  document.getElementById('cfg-islr-email').value = c.agente_email || 'dg67contable@gmail.com';
  document.getElementById('cfg-islr-ut').value = Number(c.valor_ut_bs || 43.00).toFixed(2);
  document.getElementById('cfg-islr-factor').value = Number(c.factor_sustraendo || 83.3334).toFixed(4);
  document.getElementById('cfg-islr-aplica-imprenta').checked = Boolean(c.aplica_imprenta_digital);
  document.getElementById('cfg-islr-imp-razon').value = c.imprenta_razon_social || 'UNIÓN CONTABLE GLOBAL SISTEMAS DIGITALES, C.A.';
  document.getElementById('cfg-islr-imp-rif').value = c.imprenta_rif || 'J-50714716-9';
  document.getElementById('cfg-islr-imp-prov').value = c.imprenta_providencia || 'SNAT/2026/00093-AUT-00418';
  document.getElementById('cfg-islr-imp-fecha').value = c.imprenta_fecha_asignacion || '01/01/2026 08:00:00';

  document.getElementById('modal-config-islr').style.display = 'flex';
}

async function guardarConfigISLR(e) {
  e.preventDefault();
  const payload = {
    agente_razon_social: document.getElementById('cfg-islr-razon').value.trim(),
    agente_rif: document.getElementById('cfg-islr-rif').value.trim().toUpperCase(),
    agente_direccion: document.getElementById('cfg-islr-dir').value.trim(),
    agente_telefono: document.getElementById('cfg-islr-tel').value.trim(),
    agente_email: document.getElementById('cfg-islr-email').value.trim(),
    valor_ut_bs: parseFloat(document.getElementById('cfg-islr-ut').value) || 43.00,
    factor_sustraendo: parseFloat(document.getElementById('cfg-islr-factor').value) || 83.3334,
    aplica_imprenta_digital: document.getElementById('cfg-islr-aplica-imprenta').checked ? 1 : 0,
    imprenta_razon_social: document.getElementById('cfg-islr-imp-razon').value.trim(),
    imprenta_rif: document.getElementById('cfg-islr-imp-rif').value.trim().toUpperCase(),
    imprenta_providencia: document.getElementById('cfg-islr-imp-prov').value.trim(),
    imprenta_fecha_asignacion: document.getElementById('cfg-islr-imp-fecha').value.trim()
  };

  try {
    const res = await fetch('/api/islr/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error guardando configuración');
    islrState.config = { ...islrState.config, ...payload };
    const utLbl = document.getElementById('lbl-ut-vigente');
    if (utLbl) utLbl.textContent = Number(payload.valor_ut_bs).toLocaleString('es-VE', { minimumFractionDigits: 2 });
    showToast('Parámetros fiscales ISLR actualizados', 'success');
    closeModal('modal-config-islr');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function exportarXMLSeniatISLR() {
  const periodo = document.getElementById('islr-periodo-select')?.value || getPeriodoActivoFiscal();
  const targetPeriodo = periodo === 'TODOS' ? getPeriodoActivoFiscal() : periodo;
  abrirModalXMLSeniatISLR(targetPeriodo);
}
window.exportarXMLSeniatISLR = exportarXMLSeniatISLR;

async function abrirModalXMLSeniatISLR(periodoOverride = null) {
  const selMain = document.getElementById('islr-periodo-select');
  const selModal = document.getElementById('m-xml-periodo-select');

  const rawPeriodo = periodoOverride || (selMain?.value && selMain.value !== 'TODOS' ? selMain.value : getPeriodoActivoFiscal());
  const targetPeriodo = rawPeriodo === 'TODOS' ? getPeriodoActivoFiscal() : rawPeriodo;

  if (selModal) {
    const opts = selMain
      ? Array.from(selMain.options).filter(o => o.value && o.value !== 'TODOS').map(o => `<option value="${o.value}">${o.textContent}</option>`)
      : [];
    if (!opts.some(h => h.includes(`value="${targetPeriodo}"`))) {
      opts.push(`<option value="${targetPeriodo}">${targetPeriodo}</option>`);
    }
    selModal.innerHTML = opts.join('');
    selModal.value = targetPeriodo;
  }

  document.getElementById('modal-xml-seniat-islr').style.display = 'flex';
  const tbody = document.getElementById('tbody-xml-seniat-detalles');
  if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="padding:18px;">Auditando retenciones y generando XML oficial SENIAT...</td></tr>`;
  const preEl = document.getElementById('xml-seniat-code-preview');
  if (preEl) preEl.textContent = 'Generando estructura XML ISO-8859-1...';

  try {
    const res = await fetch(`/api/islr/xml-preview?periodo=${encodeURIComponent(targetPeriodo)}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error consultando vista previa XML');
    islrState.xmlPreview = data;
    renderModalXMLSeniatISLR(data);
  } catch (err) {
    if (tbody) tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="color:#dc2626;">${escapeHtml(err.message)}</td></tr>`;
    showToast(err.message, 'error');
  }
}
window.abrirModalXMLSeniatISLR = abrirModalXMLSeniatISLR;

function renderModalXMLSeniatISLR(data) {
  const tasaRef = typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(data.periodo) : 880.12;
  const fmtUsdSub = val => (tasaRef > 0 ? `$${(Number(val || 0) / tasaRef).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD` : '$0.00 USD');

  const elAgente = document.getElementById('xml-agente-info');
  if (elAgente) elAgente.textContent = `${data.agente_razon_social} • RIF XML: ${data.rif_agente}`;

  const elBadge = document.getElementById('xml-periodo-status-badge');
  if (elBadge) {
    elBadge.innerHTML = data.is_cerrado
      ? `<span class="badge" style="background:#e2e8f0; color:#334155; font-weight:800; padding:5px 10px;">🔒 DECLARADO / CERRADO (Solo Lectura)</span>`
      : `<span class="badge" style="background:#dcfce7; color:#166534; font-weight:800; padding:5px 10px;">🟢 PERÍODO ABIERTO</span>`;
  }

  document.getElementById('xml-kpi-lineas').textContent = String(data.total_lineas || 0);
  document.getElementById('xml-kpi-yyyymm').textContent = `Periodo XML: ${data.yyyymm}`;
  document.getElementById('xml-kpi-monto-op').textContent = `Bs. ${fmtBs(data.total_monto_operacion || 0)}`;
  document.getElementById('xml-kpi-monto-op-usd').textContent = fmtUsdSub(data.total_monto_operacion);
  document.getElementById('xml-kpi-retenido').textContent = `Bs. ${fmtBs(data.total_islr_retenido || 0)}`;
  document.getElementById('xml-kpi-retenido-usd').textContent = fmtUsdSub(data.total_islr_retenido);

  const xsdEl = document.getElementById('xml-kpi-xsd');
  const xsdSub = document.getElementById('xml-kpi-legal-sub');
  const errs = data.errores_validacion || [];
  const warns = data.advertencias || [];
  const pendientes = data.facturas_sin_retencion || [];

  if (xsdEl) {
    if (data.total_lineas === 0) {
      xsdEl.textContent = 'SIN OPERACIONES';
      xsdEl.style.color = '#64748b';
    } else if (errs.length > 0) {
      xsdEl.textContent = `⚠️ ${errs.length} ERROR(ES) XSD`;
      xsdEl.style.color = '#dc2626';
    } else if (warns.length > 0) {
      xsdEl.textContent = `⚠️ ${warns.length} DESAJUSTE LEGAL`;
      xsdEl.style.color = '#d97706';
    } else {
      xsdEl.textContent = '✅ APTO PARA SENIAT';
      xsdEl.style.color = '#059669';
    }
  }
  if (xsdSub) {
    xsdSub.textContent = warns.length > 0
      ? `${warns.length} diferencia(s) Servicio ↔ Contribuyente`
      : '100% alineado al Decreto N° 1.808';
  }

  const btnAdecuar = document.getElementById('btn-adecuar-codigos-xml');
  if (btnAdecuar) {
    btnAdecuar.style.display = data.is_cerrado ? 'none' : 'inline-flex';
    btnAdecuar.disabled = data.is_cerrado;
    btnAdecuar.textContent = warns.length > 0
      ? `🔧 Adecuar ${warns.length} Línea(s) al Servicio y Contribuyente`
      : `🔧 Validar / Adecuar Códigos al Servicio`;
  }

  // Alertas XSD, Advertencias Legales y Facturas de Servicio Pendientes
  const alertasEl = document.getElementById('xml-alertas-container');
  if (alertasEl) {
    const blocks = [];
    if (errs.length > 0) {
      blocks.push(`
        <div style="background:#fef2f2; border:1.5px solid #fca5a5; border-left:5px solid #dc2626; border-radius:6px; padding:10px 14px; margin-bottom:8px;">
          <div style="font-weight:800; color:#991b1b; font-size:0.8rem; margin-bottom:4px;">❌ Errores Críticos de Esquema XSD SENIAT:</div>
          <ul style="margin:0; padding-left:18px; font-size:0.76rem; color:#7f1d1d;">
            ${errs.map(e => `<li>${escapeHtml(e)}</li>`).join('')}
          </ul>
        </div>
      `);
    }
    if (warns.length > 0) {
      blocks.push(`
        <div style="background:#fffbeb; border:1.5px solid #fcd34d; border-left:5px solid #d97706; border-radius:6px; padding:10px 14px; margin-bottom:8px;">
          <div style="font-weight:800; color:#92400e; font-size:0.8rem; margin-bottom:4px;">⚠️ Diferencias Detectadas entre Tipo de Servicio, Contribuyente y Código ISLR (Decreto 1.808):</div>
          <ul style="margin:0; padding-left:18px; font-size:0.76rem; color:#78350f;">
            ${warns.map(w => `<li>${escapeHtml(w)}</li>`).join('')}
          </ul>
        </div>
      `);
    }
    if (pendientes.length > 0) {
      blocks.push(`
        <div style="background:#eff6ff; border:1.5px solid #93c5fd; border-left:5px solid #1d4ed8; border-radius:6px; padding:10px 14px;">
          <div style="font-weight:800; color:#1e3a8a; font-size:0.8rem; margin-bottom:6px;">
            🧾 ${pendientes.length} Factura(s) de Servicio / Gasto en el Libro de Compras (${data.periodo}) SIN Comprobante ISLR emitido:
          </div>
          <div style="display:flex; flex-direction:column; gap:6px;">
            ${pendientes.map((f, idx) => `
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; background:#ffffff; border:1px solid #bfdbfe; border-radius:6px; padding:6px 10px; font-size:0.76rem;">
                <div>
                  <span class="font-mono font-bold">${f.fecha}</span> •
                  <strong>${escapeHtml(f.razon_social)}</strong> (<span class="font-mono">${escapeHtml(f.rif)}</span>) •
                  Fact: <strong>${escapeHtml(f.nro_factura)}</strong> •
                  Base: <strong>Bs. ${fmtBs(f.base_imponible_bs)}</strong> •
                  <span style="color:#1e40af; font-weight:700;">Sugerido Decreto 1.808: ${f.tipo_contribuyente_sugerido} • Cód. ${f.codigo_sugerido} (${f.tarifa_sugerida}%)</span>
                </div>
                ${data.is_cerrado ? '' : `
                  <button type="button" class="btn btn-sm" style="background:#0B2447; color:#FFFFFF; font-weight:700; padding:3px 10px; font-size:0.72rem;"
                    onclick="emitirRetencionDesdeXmlPendiente(${idx})">
                    🧾 Emitir Retención
                  </button>
                `}
              </div>
            `).join('')}
          </div>
        </div>
      `);
    }
    alertasEl.innerHTML = blocks.join('');
  }

  // Resumen agrupado por Código de Concepto
  const resEl = document.getElementById('xml-resumen-conceptos');
  if (resEl) {
    const grps = data.resumen_conceptos || [];
    resEl.innerHTML = grps.length === 0
      ? `<span style="font-size:0.76rem; color:#64748b;">Sin líneas agrupadas para este período.</span>`
      : grps.map(g => `
          <span style="background:#f1f5f9; border:1px solid #cbd5e1; color:#0B2447; border-radius:6px; padding:4px 9px; font-size:0.73rem; font-weight:700;">
            Cód. ${g.codigo_concepto} (${g.tipo_contribuyente} • ${g.porcentaje}%): ${g.cantidad} op. • Ret. Bs. ${fmtBs(g.impuesto_retenido)}
          </span>
        `).join('');
  }

  // Tabla de Auditoría de Líneas XML
  const tbody = document.getElementById('tbody-xml-seniat-detalles');
  const detalles = data.detalles || [];
  if (tbody) {
    if (detalles.length === 0) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="padding:18px; color:#64748b;">No hay retenciones ISLR emitidas para el período ${data.periodo}.</td></tr>`;
    } else {
      tbody.innerHTML = detalles.map(d => {
        const estadoHtml = !d.xsd_valido
          ? `<span class="badge" style="background:#fee2e2; color:#991b1b;">❌ XSD Error</span>`
          : (!d.legal_consistente
              ? `<span class="badge" style="background:#fef3c7; color:#92400e;">⚠️ Cód. Sug: ${d.codigo_sugerido} (${d.pct_tarifa_sugerido}%)</span>`
              : `<span class="badge" style="background:#dcfce7; color:#166534;">✅ XSD + Legal OK</span>`);

        return `
          <tr>
            <td class="font-mono font-bold" style="white-space:nowrap; font-size:0.74rem;">${d.nro_comprobante}</td>
            <td>
              <div style="font-weight:700; font-size:0.77rem;">${escapeHtml(d.sujeto_razon_social)}</div>
              <div class="font-mono" style="font-size:0.71rem; color:#475569;">XML: <strong>${d.rif_xml}</strong></div>
            </td>
            <td class="text-center"><span class="badge" style="background:#e0f2fe; color:#0369a1; font-weight:800;">${d.tipo_contribuyente}</span></td>
            <td style="font-size:0.73rem;">${escapeHtml(d.tipo_servicio_label)}</td>
            <td class="text-center font-mono font-bold" style="color:#0B2447;">${d.codigo_concepto}</td>
            <td class="font-mono" style="font-size:0.74rem; white-space:nowrap;">Fact: <strong>${escapeHtml(d.nro_factura_xml)}</strong><br><span style="color:#64748b;">Ctrl: ${escapeHtml(d.nro_control_xml)}</span></td>
            <td class="text-center font-mono" style="white-space:nowrap; font-size:0.75rem;">${d.fecha_operacion}</td>
            <td class="text-right font-mono font-bold" style="white-space:nowrap;">Bs. ${fmtBs(d.monto_operacion)}<br><span style="font-size:0.68rem; color:#64748b;">XML: ${d.monto_operacion_xml}</span></td>
            <td class="text-center font-mono font-bold">${d.porcentaje_xml}%</td>
            <td class="text-center">${estadoHtml}</td>
          </tr>
        `;
      }).join('');
    }
  }

  document.getElementById('xml-filename-label').textContent = `XML_relacionRetencionesISLR_${data.yyyymm}.xml`;
  document.getElementById('xml-seniat-code-preview').textContent = data.xml || '';
}

async function adecuarCodigosXMLPeriodo() {
  const dataActual = islrState.xmlPreview;
  if (!dataActual) return;
  if (dataActual.is_cerrado) {
    showToast(`🔒 El período ${dataActual.periodo} está DECLARADO y cerrado (Forma 30). No admite modificaciones.`, 'error');
    return;
  }

  const btn = document.getElementById('btn-adecuar-codigos-xml');
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Adecuando códigos...';
  }

  try {
    const res = await fetch('/api/islr/adecuar-codigos', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ periodo: dataActual.periodo })
    });
    const result = await res.json();
    if (!res.ok) throw new Error(result.error || 'Error adecuando códigos ISLR');

    showToast(result.message, 'success');
    if (result.preview) {
      islrState.xmlPreview = result.preview;
      renderModalXMLSeniatISLR(result.preview);
    } else {
      await abrirModalXMLSeniatISLR(dataActual.periodo);
    }
    if (typeof loadComprobantesISLR === 'function') loadComprobantesISLR();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}
window.adecuarCodigosXMLPeriodo = adecuarCodigosXMLPeriodo;

function descargarArchivoXMLSeniat() {
  const dataActual = islrState.xmlPreview;
  const periodo = dataActual?.periodo || document.getElementById('m-xml-periodo-select')?.value || getPeriodoActivoFiscal();
  if (dataActual && (!dataActual.total_lineas || dataActual.total_lineas === 0)) {
    showToast(`No existen comprobantes de retención emitidos en ${periodo} para exportar el XML.`, 'error');
    return;
  }
  let forzarDescarga = false;
  if (dataActual && (dataActual.errores_validacion || []).length > 0) {
    if (!confirm('Existen advertencias de formato XSD SENIAT en el período. ¿Deseas descargar el archivo XML de todas formas?')) {
      return;
    }
    forzarDescarga = true;
  }
  const fileName = `XML_relacionRetencionesISLR_${String(periodo).replace('-', '')}.xml`;
  if (dataActual && dataActual.xml) {
    const blob = new Blob([dataActual.xml], { type: 'application/xml;charset=ISO-8859-1' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName;
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => { link.remove(); URL.revokeObjectURL(url); }, 10000);
    return;
  }
  const link = document.createElement('a');
  link.href = `/api/islr/export-xml?periodo=${encodeURIComponent(periodo)}${forzarDescarga ? '&forzar=1' : ''}`;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => link.remove(), 1000);
}
window.descargarArchivoXMLSeniat = descargarArchivoXMLSeniat;

async function copiarCodigoXMLSeniat() {
  const code = document.getElementById('xml-seniat-code-preview')?.textContent || '';
  if (!code) return;
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(code);
    } else {
      const ta = document.createElement('textarea');
      ta.value = code;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;left:-9999px;top:-9999px;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand('copy');
      ta.remove();
      if (!ok) throw new Error('execCommand copy failed');
    }
    showToast('Código XML SENIAT copiado al portapapeles.', 'success');
  } catch {
    showToast('No se pudo copiar automáticamente; selecciona el bloque XML manualmente.', 'error');
  }
}
window.copiarCodigoXMLSeniat = copiarCodigoXMLSeniat;

async function emitirRetencionDesdeXmlPendiente(idx) {
  const fac = islrState.xmlPreview?.facturas_sin_retencion?.[idx];
  if (!fac) return;
  closeModal('modal-xml-seniat-islr');
  await openModalEmitirRetencionISLR();
  await cargarFacturaDirectaEnModalISLR(fac);
}
window.emitirRetencionDesdeXmlPendiente = emitirRetencionDesdeXmlPendiente;

async function exportarExcelISLR() {
  const periodo = document.getElementById('islr-periodo-select')?.value || 'TODOS';
  try {
    if (typeof XLSX === 'undefined') {
      throw new Error('La librería Excel (SheetJS) no está disponible.');
    }
    const res = await fetch(`/api/islr/export-excel-data?periodo=${encodeURIComponent(periodo)}`);
    const rows = await res.json();
    if (!res.ok) throw new Error(rows.error || 'Error obteniendo relación ISLR');
    if (!Array.isArray(rows) || rows.length === 0) {
      showToast('No hay comprobantes ISLR para exportar en el período seleccionado.', 'error');
      return;
    }
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'RETENCIONES_ISLR');
    exportarWorkbookSeguro(wb, `RELACION_RETENCIONES_ISLR_${periodo || 'HISTORICO'}.xlsx`);
    showToast(`Excel generado (${rows.length} registros).`, 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}
window.exportarExcelISLR = exportarExcelISLR;

// ==========================================================================
// PLANTILLA OFICIAL DE IMPRESIÓN PDF: COMPROBANTE DE RETENCIÓN DE ISLR
// Providencia Administrativa SNAT/2026/00093 (G.O. N° 43.484) y Decreto 1.808
// Identidad Corporativa: Unión Contable Global (#0B2447, #3F5B8F, #19A7CE)
// ==========================================================================
async function verComprobanteISLRPDF(id) {
  try {
    const res = await fetch(`/api/islr/comprobantes/${id}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'No se pudo cargar el comprobante');

    const r = data.comprobante;
    const detalles = data.detalles || [];
    const cfg = data.config || islrState.config || {};

    const [yr, mo] = String(r.periodo || getPeriodoActivoFiscal()).split('-');
    let tasa = Number(r.tasa_bcv || 0);
    if (!tasa || tasa <= 100) {
      if (detalles.length > 0 && Number(detalles[0].tasa_bcv) > 100) {
        tasa = Number(detalles[0].tasa_bcv);
      } else {
        tasa = typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(r.fecha_emision || r.periodo) : 880.12;
      }
    }
    const moneda = r.moneda_divisa || 'USD';

    const labelsTipoPersona = {
      'PJ-D': 'PERSONA JURÍDICA DOMICILIADA (PJ-D)',
      'PN-R': 'PERSONA NATURAL RESIDENTE (PN-R)',
      'PN-NR': 'PERSONA NATURAL NO RESIDENTE (PN-NR)',
      'PJ-ND': 'PERSONA JURÍDICA NO DOMICILIADA (PJ-ND)'
    };

    let totDocBs = 0;
    let totBaseBs = 0;
    let totSustBs = 0;
    let totRetBs = 0;

    const rowsHtml = detalles.map((d, idx) => {
      const docBs = Number(d.monto_total_bs || 0);
      const baseBs = Number(d.base_imponible_bs || 0);
      const sustBs = Number(d.sustraendo_bs || 0);
      const retBs = Number(d.impuesto_retenido_bs || 0);

      totDocBs += docBs;
      totBaseBs += baseBs;
      totSustBs += sustBs;
      totRetBs += retBs;

      const bgRow = idx % 2 === 1 ? '#F3F4F6' : '#FFFFFF';
      const ndNcTrans = [d.nro_nota_debito, d.nro_nota_credito, d.tipo_transaccion || '01-REG'].filter(Boolean).join(' / ');

      return `
        <tr style="background: ${bgRow};">
          <td style="text-align:center; font-weight:800; color:#0B2447;">${d.nro_operacion || (idx + 1)}</td>
          <td style="text-align:center; font-family:monospace; font-weight:700;">${d.fecha_factura}</td>
          <td style="text-align:center; font-family:monospace; font-weight:800; color:#0B2447;">${d.nro_factura}</td>
          <td style="text-align:center; font-family:monospace;">${d.nro_control}</td>
          <td style="text-align:center; font-family:monospace; font-size:8px; color:#6B7280;">${ndNcTrans}</td>
          <td>
            <span style="display:inline-block; background:#0B2447; color:#FFFFFF; font-family:monospace; font-weight:800; font-size:8px; padding:1px 5px; border-radius:3px; margin-right:4px;">${d.codigo_concepto}</span>
            <span style="font-weight:700; color:#0f172a;">${d.descripcion_concepto}</span>
          </td>
          <td style="text-align:right; font-family:monospace; font-weight:700;">Bs. ${fmtBs(docBs)}</td>
          <td style="text-align:right; font-family:monospace; font-weight:800; color:#3F5B8F;">Bs. ${fmtBs(baseBs)}</td>
          <td style="text-align:center; font-family:monospace; font-weight:700;">${Number(d.pct_base || 100).toFixed(0)}%</td>
          <td style="text-align:center; font-family:monospace; font-weight:800; color:#0B2447;">${Number(d.pct_tarifa || 2).toFixed(2)}%</td>
          <td style="text-align:right; font-family:monospace; color:#6B7280;">Bs. ${fmtBs(sustBs)}</td>
          <td style="text-align:right; font-family:monospace; font-weight:900; color:#0B2447; background:#f0f9ff;">Bs. ${fmtBs(retBs)}</td>
        </tr>
      `;
    }).join('');

    const eqDocUsd = tasa > 0 ? (totDocBs / tasa) : 0;
    const eqBaseUsd = tasa > 0 ? (totBaseBs / tasa) : 0;
    const eqRetUsd = tasa > 0 ? (totRetBs / tasa) : 0;

    // Bloque Multimonedas (si aplica o referencial según Excel Retenciones ISLR.xlsx)
    const multimonedaHtml = `
      <div style="margin-top: 8px; margin-bottom: 10px; border: 1.5px solid #19A7CE; border-radius: 5px; background: #F3F4F6; padding: 7px 12px; display: flex; justify-content: space-between; align-items: center; font-size: 8.5px;">
        <div>
          <strong style="color: #0B2447; text-transform: uppercase;">💱 BLOQUE MULTIMONEDAS / REFERENCIA CAMBIARIA BCV (${r.es_multimoneda ? 'FACTURA EMITIDA EN DIVISAS' : ' EQUIVALENTE REFERENCIAL EN DIVISAS'}):</strong>
          <div style="color: #6B7280; margin-top: 1px;">Tasa de Cambio Oficial BCV Aplicada: <strong style="color:#0B2447; font-family:monospace;">Bs. ${fmtBs(tasa)} / ${moneda}</strong> • Unidad Tributaria Vigente: <strong style="color:#0B2447; font-family:monospace;">Bs. ${fmtBs(r.valor_ut_aplicado || 43)}</strong></div>
        </div>
        <div style="display: flex; gap: 16px; text-align: right; font-family: monospace;">
          <div>
            <div style="font-size: 7.5px; color: #6B7280; font-weight: 700;">MONTO TOTAL (${moneda})</div>
            <div style="font-weight: 800; color: #3F5B8F; font-size: 9.5px;">${moneda} ${fmtBs(eqDocUsd)}</div>
          </div>
          <div>
            <div style="font-size: 7.5px; color: #6B7280; font-weight: 700;">BASE IMPONIBLE (${moneda})</div>
            <div style="font-weight: 800; color: #3F5B8F; font-size: 9.5px;">${moneda} ${fmtBs(eqBaseUsd)}</div>
          </div>
          <div style="background: #0B2447; color: #FFFFFF; padding: 3px 9px; border-radius: 4px; border: 1px solid #19A7CE;">
            <div style="font-size: 7px; color: #19A7CE; font-weight: 800;">TOTAL ISLR RETENIDO (${moneda})</div>
            <div style="font-weight: 900; color: #FFFFFF; font-size: 9.5px;">${moneda} ${fmtBs(eqRetUsd)}</div>
          </div>
        </div>
      </div>
    `;

    const printHtml = `
      <div class="print-preview-container islr-official-sheet" style="max-width: 1040px; padding: 18px 22px; border-top: 5px solid #0B2447;">
        <!-- 1. ENCABEZADO FISCAL AGENTE DE RETENCIÓN & NUMERACIÓN PA SNAT/2026/00093 -->
        <div style="display: grid; grid-template-columns: 240px 1fr 240px; align-items: center; gap: 12px; border-bottom: 2.5px solid #0B2447; padding-bottom: 10px; margin-bottom: 10px;">
          <!-- Identidad Agente Emisor -->
          <div style="display: flex; align-items: center; gap: 9px;">
            <div>
              <div style="font-size: 11px; font-weight: 900; color: #0B2447; line-height: 1.15; letter-spacing: 0.01em;">${cfg.agente_razon_social || 'INVERSIONES DG 67, C.A.'}</div>
              <div style="font-size: 8.5px; font-weight: 800; color: #3F5B8F; margin-top: 2px;">RIF: ${cfg.agente_rif || 'J-50700865-7'}</div>
              <div style="font-size: 7.5px; color: #64748B; font-weight: 700; text-transform: uppercase;">AGENTE DE RETENCIÓN ISLR</div>
            </div>
          </div>

          <!-- Título Central Normativo -->
          <div style="text-align: center;">
            <div style="font-size: 8px; font-weight: 800; color: #6B7280; letter-spacing: 0.05em;">
              REPÚBLICA BOLIVARIANA DE VENEZUELA • SERVICIO NACIONAL INTEGRADO DE ADMINISTRACIÓN ADUANERA Y TRIBUTARIA (SENIAT)
            </div>
            <div style="font-size: 13px; font-weight: 900; color: #0B2447; margin: 2px 0; letter-spacing: 0.01em;">
              COMPROBANTE DE RETENCIÓN DE IMPUESTO SOBRE LA RENTA (I.S.L.R.)
            </div>
            <div style="font-size: 8px; font-weight: 700; color: #3F5B8F;">
              Providencia Administrativa SNAT/2026/00093 (Gaceta Oficial N° 43.484) • Decreto N° 1.808 de fecha 23/04/1997 (G.O. N° 36.203)
            </div>
          </div>

          <!-- Caja de Numeración 14 Dígitos y Sello de Tiempo Exacto -->
          <div style="border: 2px solid #0B2447; border-left: 5px solid #19A7CE; border-radius: 5px; background: #F3F4F6; padding: 6px 10px; text-align: right;">
            <div style="font-size: 7.5px; font-weight: 800; color: #3F5B8F; text-transform: uppercase;">N° DE COMPROBANTE (14 DÍGITOS)</div>
            <div style="font-size: 13.5px; font-weight: 900; font-family: monospace; color: #0B2447; letter-spacing: 0.04em;">${r.nro_comprobante}</div>
            <div style="display: flex; justify-content: space-between; font-size: 7.8px; color: #0f172a; border-top: 1px solid #cbd5e1; margin-top: 3px; padding-top: 3px;">
              <span><strong>PERÍODO:</strong> ${yr} - ${mo}</span>
              <span><strong>EMISIÓN:</strong> ${r.fecha_emision} ${r.hora_emision || '12:00:00'}</span>
            </div>
          </div>
        </div>

        <!-- 2. DATOS DEL AGENTE DE RETENCIÓN Y DEL SUJETO RETENIDO -->
        <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-bottom: 10px;">
          <!-- Agente de Retención (Cliente Emisor) -->
          <div style="border: 1px solid #3F5B8F; border-radius: 4px; overflow: hidden; background: #FFFFFF;">
            <div style="background: #0B2447; color: #FFFFFF; font-size: 8px; font-weight: 800; padding: 4px 8px; border-bottom: 2px solid #19A7CE; text-transform: uppercase;">
              1. DATOS DEL AGENTE DE RETENCIÓN (CONTRIBUYENTE EMISOR)
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 8.3px;">
              <tbody>
                <tr>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; width: 28%; color: #6B7280; font-weight: 700;">RAZÓN SOCIAL:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-weight: 900; color: #0B2447;" colspan="3">${cfg.agente_razon_social || 'INVERSIONES DG 67, C.A.'}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; color: #6B7280; font-weight: 700;">N° DE RIF:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 900; color: #0B2447;">${cfg.agente_rif || 'J-50700865-7'}</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; color: #6B7280; font-weight: 700;">TELÉFONO:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-family: monospace;">${cfg.agente_telefono || '0212-5771122'}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; color: #6B7280; font-weight: 700;">DIRECCIÓN FISCAL:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-size: 7.8px;" colspan="3">${cfg.agente_direccion || 'AV. SUR 11 ENTRE LAS ESQUINAS BOLÍVAR Y MIRANDA, CASA NRO. 112, LOCAL S/N, SAN AGUSTÍN DEL NORTE, CARACAS'}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 7px; color: #6B7280; font-weight: 700;">CORREO EMISOR:</td>
                  <td style="padding: 4px 7px; font-family: monospace; color: #3F5B8F; font-weight: 700;" colspan="3">${cfg.agente_email || 'dg67contable@gmail.com'}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Sujeto Retenido (Proveedor / Beneficiario) -->
          <div style="border: 1px solid #3F5B8F; border-radius: 4px; overflow: hidden; background: #FFFFFF;">
            <div style="background: #3F5B8F; color: #FFFFFF; font-size: 8px; font-weight: 800; padding: 4px 8px; border-bottom: 2px solid #19A7CE; text-transform: uppercase; display: flex; justify-content: space-between;">
              <span>2. DATOS DEL SUJETO RETENIDO (PROVEEDOR / BENEFICIARIO)</span>
              <span style="color: #19A7CE;">CÓD. RETENCIÓN: ${r.codigo_concepto_principal || '055'}</span>
            </div>
            <table style="width: 100%; border-collapse: collapse; font-size: 8.3px;">
              <tbody>
                <tr>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; width: 28%; color: #6B7280; font-weight: 700;">RAZÓN SOCIAL:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-weight: 900; color: #0B2447;" colspan="3">${r.sujeto_razon_social}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; color: #6B7280; font-weight: 700;">N° DE RIF:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-family: monospace; font-weight: 900; color: #0B2447;">${r.sujeto_rif}</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; color: #6B7280; font-weight: 700;">TIPO PERSONA:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-weight: 800; color: #3F5B8F; font-size: 7.8px;">${labelsTipoPersona[r.sujeto_tipo_persona] || r.sujeto_tipo_persona}</td>
                </tr>
                <tr>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; color: #6B7280; font-weight: 700;">DIRECCIÓN FISCAL:</td>
                  <td style="padding: 4px 7px; border-bottom: 1px solid #e2e8f0; font-size: 7.8px;" colspan="3">${r.sujeto_direccion}</td>
                </tr>
                <tr style="background: #f0f9ff;">
                  <td style="padding: 4px 7px; color: #0B2447; font-weight: 800;">CORREO (PA 00093):</td>
                  <td style="padding: 4px 7px; font-family: monospace; font-weight: 800; color: #0B2447;">${r.sujeto_email}</td>
                  <td style="padding: 4px 7px; color: #6B7280; font-weight: 700;">CONCEPTO:</td>
                  <td style="padding: 4px 7px; font-weight: 800; color: #0B2447; font-size: 7.8px;">${r.concepto_general || 'ASESORIA ADMINISTRATIVA'}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        <!-- 3. TABLA DE DETALLE DE LA OPERACIÓN (12 COLUMNAS REGLAMENTARIAS) -->
        <table class="print-preview-table" style="width: 100%; border-collapse: collapse; font-size: 8.3px; margin-bottom: 6px;">
          <thead>
            <tr>
              <th style="background:#0B2447; color:#FFFFFF; border-color:#3F5B8F; width:30px;">N° OP</th>
              <th style="background:#0B2447; color:#FFFFFF; border-color:#3F5B8F; width:64px;">FECHA DOC.</th>
              <th style="background:#0B2447; color:#FFFFFF; border-color:#3F5B8F; width:68px;">N° FACTURA</th>
              <th style="background:#0B2447; color:#FFFFFF; border-color:#3F5B8F; width:76px;">N° CONTROL</th>
              <th style="background:#0B2447; color:#FFFFFF; border-color:#3F5B8F; width:64px;">N.D. / N.C. / TRANS.</th>
              <th style="background:#0B2447; color:#FFFFFF; border-color:#3F5B8F; text-align:left; padding-left:6px;">CÓDIGO CONCEPTO SENIAT Y DESCRIPCIÓN DE LA OPERACIÓN</th>
              <th style="background:#3F5B8F; color:#FFFFFF; border-color:#3F5B8F; width:92px; text-align:right;">MONTO TOTAL DOC. (BS)</th>
              <th style="background:#3F5B8F; color:#FFFFFF; border-color:#3F5B8F; width:92px; text-align:right;">BASE IMPONIBLE OBJETO RET. (BS)</th>
              <th style="background:#3F5B8F; color:#FFFFFF; border-color:#3F5B8F; width:42px;">% BASE</th>
              <th style="background:#3F5B8F; color:#FFFFFF; border-color:#3F5B8F; width:46px;">% TARIFA</th>
              <th style="background:#3F5B8F; color:#FFFFFF; border-color:#3F5B8F; width:76px; text-align:right;">SUSTRAENDO (BS)</th>
              <th style="background:#0B2447; color:#19A7CE; border-color:#0B2447; width:96px; text-align:right;">IMPUESTO ISLR RETENIDO (BS)</th>
            </tr>
          </thead>
          <tbody>
            ${rowsHtml}
          </tbody>
          <tfoot>
            <tr style="background: #F3F4F6; font-weight: 900; border-top: 2px solid #0B2447;">
              <td colspan="6" style="text-align: right; color: #0B2447; font-size: 8.5px; padding: 5px 8px;">TOTALES DEL COMPROBANTE DE RETENCIÓN ISLR (EN BOLÍVARES):</td>
              <td style="text-align: right; font-family: monospace; color: #0B2447;">Bs. ${fmtBs(totDocBs)}</td>
              <td style="text-align: right; font-family: monospace; color: #3F5B8F;">Bs. ${fmtBs(totBaseBs)}</td>
              <td colspan="2" style="text-align: center; color: #6B7280;">-</td>
              <td style="text-align: right; font-family: monospace; color: #6B7280;">Bs. ${fmtBs(totSustBs)}</td>
              <td style="text-align: right; font-family: monospace; font-size: 9.5px; background: #0B2447; color: #FFFFFF;">Bs. ${fmtBs(totRetBs)}</td>
            </tr>
          </tfoot>
        </table>

        <!-- 4. BLOQUE MULTIMONEDAS (TASA BCV Y EQUIVALENTES EN DIVISAS) -->
        ${multimonedaHtml}

        <!-- 5. PIE DE PÁGINA LEGAL OBLIGATORIO -->
        <div style="border: 1px solid #cbd5e1; border-left: 4px solid #0B2447; background: #FFFFFF; padding: 6px 10px; border-radius: 4px; font-size: 8px; color: #0B2447; text-align: justify; line-height: 1.35;">
          <strong>LEYENDA LEGAL OBLIGATORIA:</strong> <em>"Comprobante emitido conforme a lo establecido en la Providencia Administrativa SNAT/2026/00093 (Gaceta Oficial N° 43.484) y el Decreto 1.808 en materia de Retenciones de ISLR."</em> El monto retenido será enterado oportunamente ante el Tesoro Nacional a nombre del Sujeto Retenido.
        </div>

        <!-- 6. FIRMAS Y SELLOS OFICIALES (AGENTE DE RETENCIÓN Y SUJETO RETENIDO) -->
        <div class="print-footer-signatures" style="margin-top: 28px; display: grid; grid-template-columns: 1fr 1fr; gap: 48px; text-align: center;">
          <div>
            <div class="sig-line" style="border-top-color: #0B2447; color: #0B2447;">FIRMA Y SELLO AGENTE DE RETENCIÓN</div>
            <div style="font-size: 8.5px; color: #0B2447; font-weight: 800; margin-top: 3px;">${cfg.agente_razon_social || 'INVERSIONES DG 67, C.A.'} • RIF: ${cfg.agente_rif || 'J-50700865-7'}</div>
            <div style="font-size: 7.5px; color: #64748B;">Fecha de Entrega: ${r.fecha_emision}</div>
          </div>
          <div>
            <div class="sig-line" style="border-top-color: #0B2447; color: #0B2447;">FIRMA Y SELLO SUJETO RETENIDO (RECIBÍ CONFORME)</div>
            <div style="font-size: 8.5px; color: #0B2447; font-weight: 800; margin-top: 3px;">${r.sujeto_razon_social} • RIF: ${r.sujeto_rif}</div>
            <div style="font-size: 7.5px; color: #64748B;">Notificado a: ${r.sujeto_email}</div>
          </div>
        </div>
      </div>
    `;

    abrirModalImpresionFiscal(`Comprobante Oficial de Retención ISLR N° ${r.nro_comprobante} (PA SNAT/2026/00093)`, printHtml);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============================================================================
// 15. MÓDULO DE TASAS OFICIALES BCV DE CIERRE MENSUAL Y REVALORIZACIÓN BIMONETARIA
// ============================================================================
const NOMBRES_MESES_CIERRE = new Proxy({}, {
  get: (_, prop) => getEtiquetaMesCierreDinamica(String(prop))
});

async function openModalTasasCierreBCV() {
  const modal = document.getElementById('modal-tasas-bcv');
  const tbody = document.getElementById('tbody-tasas-bcv-cierre');
  if (!modal || !tbody) return;

  modal.style.display = 'flex';
  tbody.innerHTML = `<tr><td colspan="5" class="text-center">Consultando tasas oficiales BCV de cierre mensual...</td></tr>`;

  try {
    const res = await fetch('/api/tasas-bcv');
    const data = await res.json();
    const tasas = Array.isArray(data.tasas) ? data.tasas : [];
    state.tasasBcvPeriodo = tasas;
    state.metodoKardex = data.metodo_valoracion_kardex || 'CPP';

    const selMetodo = document.getElementById('cfg-metodo-kardex-global');
    if (selMetodo) selMetodo.value = state.metodoKardex;

    tbody.innerHTML = tasas.map((t, idx) => {
      const label = getEtiquetaMesCierreDinamica(t.periodo);
      const isOct = t.periodo === getPeriodoActivoFiscal();
      const numTasa = Number(t.tasa_bcv || 0);
      return `
        <tr data-periodo="${t.periodo}" style="${isOct ? 'background:#eff6ff;' : ''}">
          <td class="font-mono font-bold" style="color:#0B2447;">${t.periodo}</td>
          <td style="font-weight:700;">${label}</td>
          <td>
            <input type="date" class="form-input tasa-cierre-fecha font-mono" value="${t.fecha_cierre || (t.periodo + '-28')}" style="padding:4px 8px; font-size:0.8rem;">
          </td>
          <td>
            <input type="number" step="any" min="0.0001" class="form-input tasa-cierre-valor font-mono font-bold text-right" value="${numTasa > 0 ? numTasa.toFixed(4) : ''}" style="padding:4px 8px; font-size:0.86rem; color:#0B2447; border-color:#19A7CE;" required placeholder="0.0000">
          </td>
          <td style="font-size:0.75rem; color:#047857; font-weight:700;">
            ✅ Multiplica USD×Tasa en Kardex y divide Bs÷Tasa en Libros IVA
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="color:#dc2626;">Error cargando tasas BCV: ${err.message}</td></tr>`;
  }
}

async function guardarYRevalorizarTasasBCV(e) {
  e.preventDefault();
  const btn = document.getElementById('btn-revalorizar-bcv');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Revalorizando Kardex y Libros Fiscales...';
  }

  try {
    const rows = Array.from(document.querySelectorAll('#tbody-tasas-bcv-cierre tr[data-periodo]'));
    const tasas = rows.map(tr => ({
      periodo: tr.dataset.periodo,
      fecha_cierre: tr.querySelector('.tasa-cierre-fecha')?.value || `${tr.dataset.periodo}-28`,
      tasa_bcv: parseFloat(tr.querySelector('.tasa-cierre-valor')?.value) || 0,
      moneda: 'USD'
    }));

    for (const t of tasas) {
      if (!t.tasa_bcv || t.tasa_bcv <= 0) {
        throw new Error(`Por favor ingrese una tasa válida mayor a cero para el período ${t.periodo}`);
      }
    }

    const metodoVal = document.getElementById('cfg-metodo-kardex-global')?.value || 'CPP';

    const res = await fetch('/api/tasas-bcv/revalorizar-cierre', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tasas,
        metodo_valoracion_kardex: metodoVal
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al revalorizar cierres mensuales');

    showToast(data.message || 'Cierres mensuales revalorizados exitosamente con tasa BCV!', 'success');
    closeModal('modal-tasas-bcv');

    await loadTasasBcvPeriodo();
    await Promise.all([
      loadDashboard(),
      loadProducts(),
      loadMonthlyReport(),
      loadLibroCompras(),
      loadLibroVentas()
    ]);
    if (currentKardexData?.producto?.codigo) {
      await executeKardexSearch(currentKardexData.producto.codigo);
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '💱 Guardar Tasas BCV y Revalorizar Todos los Cierres Mensuales (Bs. ↔ USD)';
    }
  }
}

// ============================================================================
// 16. MÓDULO DE CONFIGURACIÓN & ACTUALIZACIÓN DIARIA DE TASA OFICIAL BCV
// ============================================================================

async function loadConfiguracionTab() {
  const tbody = document.getElementById('tbody-config-tasas-bcv');
  if (!tbody) return;

  tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding: 24px;">Consultando tasas oficiales BCV de cierre mensual...</td></tr>`;

  try {
    const res = await fetch('/api/tasas-bcv');
    const data = await res.json();
    const tasas = Array.isArray(data.tasas) ? data.tasas : [];
    state.tasasBcv = tasas;
    state.metodoValoracionKardex = data.metodo_valoracion_kardex || 'CPP';

    const selMetodo = document.getElementById('cfg-metodo-kardex-tab');
    if (selMetodo) selMetodo.value = state.metodoValoracionKardex;

    if (tasas.length === 0) {
      tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="padding: 20px;">No hay tasas configuradas.</td></tr>`;
      return;
    }

    tbody.innerHTML = tasas.map(t => {
      const label = getEtiquetaMesCierreDinamica(t.periodo);
      const isOct = t.periodo === getPeriodoActivoFiscal();
      const numTasa = Number(t.tasa_bcv || 0);
      return `
        <tr data-periodo="${t.periodo}" style="${isOct ? 'background: #eff6ff; font-weight: 600;' : ''}">
          <td class="font-mono font-bold" style="color:#0B2447; padding: 10px 14px;">${t.periodo}</td>
          <td style="padding: 10px 14px;">
            <div style="font-weight: 700; color: #0B2447;">${label}</div>
            <div style="font-size: 0.72rem; color: #64748b;">${t.fuente || 'BCV Oficial Cierre Mensual'}</div>
          </td>
          <td style="padding: 10px 14px;">
            <input type="date" class="form-input config-tasa-fecha font-mono" value="${t.fecha_cierre || (t.periodo + '-28')}" style="padding: 5px 8px; font-size: 0.8rem; width: 100%;">
          </td>
          <td style="padding: 10px 14px;">
            <div style="display: flex; align-items: center; justify-content: flex-end; gap: 4px;">
              <span style="font-size: 0.76rem; font-weight: 800; color: #64748b;">Bs.</span>
              <input type="number" step="any" min="0.0001" class="form-input config-tasa-valor font-mono font-bold text-right" value="${numTasa > 0 ? numTasa.toFixed(4) : ''}" style="padding: 5px 8px; font-size: 0.88rem; color:#0B2447; border-color:#19A7CE; width: 135px;" required placeholder="0.0000">
            </div>
          </td>
          <td style="padding: 10px 14px; font-size: 0.75rem; color: #047857; font-weight: 700;">
            ✅ Kardex USD×Tasa | Libros IVA Bs÷Tasa
          </td>
        </tr>
      `;
    }).join('');
  } catch (err) {
    tbody.innerHTML = `<tr><td colspan="5" class="text-center" style="color: #dc2626; padding: 20px;">Error al cargar tasas de configuración: ${err.message}</td></tr>`;
  }
}

async function guardarTasasBcvConfig(e) {
  if (e && e.preventDefault) e.preventDefault();
  const btn = document.getElementById('btn-save-config-tasas');
  if (btn) {
    btn.disabled = true;
    btn.textContent = '⏳ Revalorizando Kardex y Libros Fiscales...';
  }

  try {
    const rows = Array.from(document.querySelectorAll('#tbody-config-tasas-bcv tr[data-periodo]'));
    const tasas = rows.map(tr => ({
      periodo: tr.dataset.periodo,
      fecha_cierre: tr.querySelector('.config-tasa-fecha')?.value || `${tr.dataset.periodo}-28`,
      tasa_bcv: parseFloat(tr.querySelector('.config-tasa-valor')?.value) || 0,
      moneda: 'USD'
    }));

    for (const t of tasas) {
      if (!t.tasa_bcv || t.tasa_bcv <= 0) {
        throw new Error(`Por favor ingrese una tasa válida mayor a 0 para el período ${t.periodo}`);
      }
    }

    const metodoVal = document.getElementById('cfg-metodo-kardex-tab')?.value || 'CPP';

    const res = await fetch('/api/tasas-bcv/revalorizar-cierre', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tasas,
        metodo_valoracion_kardex: metodoVal
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al revalorizar cierres mensuales');

    showToast(data.message || 'Tasas BCV guardadas y cierres mensuales revalorizados con éxito!', 'success');

    await loadTasasBcvPeriodo();
    await Promise.all([
      loadDashboard(),
      loadProducts(),
      loadMonthlyReport(),
      loadLibroCompras(),
      loadLibroVentas()
    ]);
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '💾 Guardar Tasas BCV y Revalorizar Inventario y Libros Fiscales (Bs. ↔ USD)';
    }
  }
}

async function sincronizarTasaBcvOficialUI(forzar = true) {
  const btn = document.getElementById('btn-sync-bcv-oficial');
  const prevHtml = btn ? btn.innerHTML : '';
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>⏳ Consultando BCV...</span>';
  }
  try {
    const res = await fetch('/api/tasas-bcv/sincronizar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ forzar: Boolean(forzar), usuario: 'ADMIN_DG67' })
    });
    const data = await res.json();
    if (!res.ok || !data.ok) {
      throw new Error(data.error || 'No se pudo obtener la tasa oficial BCV');
    }
    const inpTasa = document.getElementById('daily-bcv-input');
    const inpFecha = document.getElementById('daily-bcv-fecha-input');
    if (inpTasa && data.tasa_bcv) inpTasa.value = Number(data.tasa_bcv).toFixed(4);
    if (inpFecha && data.fecha) inpFecha.value = data.fecha;
    showToast(data.mensaje || `✅ Tasa BCV oficial aplicada: Bs. ${Number(data.tasa_bcv).toFixed(4)}`, 'success');
    if (typeof loadDashboard === 'function') await loadDashboard();
  } catch (err) {
    showToast(err.message || 'Error consultando tasa oficial BCV', 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = prevHtml || '<span>🔄 BCV Oficial</span>';
    }
  }
}

async function guardarTasaBcvDiaria(e) {
  if (e && e.preventDefault) e.preventDefault();
  const inputTasa = document.getElementById('daily-bcv-input');
  const inputFecha = document.getElementById('daily-bcv-fecha-input');
  const btn = document.getElementById('btn-save-daily-bcv');

  const tasaVal = parseFloat(inputTasa?.value);
  if (!tasaVal || tasaVal <= 0) {
    showToast('Por favor ingrese un monto válido para la Tasa Oficial BCV.', 'error');
    return;
  }

  const fechaVal = inputFecha?.value || getHoyLocalISO();

  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `<span>Guardando...</span>`;
  }

  try {
    const res = await fetch('/api/tasas-bcv/diaria', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tasa_bcv: tasaVal,
        fecha: fechaVal,
        moneda: 'USD'
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al guardar la tasa BCV diaria');

    showToast(data.mensaje || `Tasa BCV del día guardada: Bs. ${tasaVal.toFixed(4)}`, 'success');

    // Actualizar datos de tasa en el sistema
    await loadTasasBcvPeriodo();

    // Sincronizar campos de entrada o salida si coinciden con la fecha
    const entFecha = document.getElementById('ent-fecha')?.value;
    const salFecha = document.getElementById('sal-fecha')?.value;
    if (entFecha === fechaVal) {
      const entTasa = document.getElementById('ent-tasa');
      if (entTasa) {
        entTasa.value = tasaVal.toFixed(4);
        calculateEntryTotals();
      }
    }
    if (salFecha === fechaVal) {
      const salTasa = document.getElementById('sal-tasa');
      if (salTasa) {
        salTasa.value = tasaVal.toFixed(4);
        calculateExitTotals();
      }
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = `
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg>
        <span>Actualizar Tasa Hoy</span>
      `;
    }
  }
}

// ======================================================================
// MODAL FLOTANTE: TASA OFICIAL BCV DEL DÍA AL INGRESAR AL SISTEMA
// ======================================================================

async function verificarAperturaModalTasaBcvDia() {
  try {
    if (sessionStorage.getItem('dg67_bcv_modal_shown') === '1') return;
    sessionStorage.setItem('dg67_bcv_modal_shown', '1');
  } catch (e) {}

  // Modo Inteligente: intentar sincronización automática con Tasa Oficial BCV antes de interrumpir con modal
  try {
    const res = await fetch('/api/tasas-bcv/sincronizar?auto=1', { cache: 'no-store' });
    const data = await res.json().catch(() => null);
    if (res.ok && data && data.ok && Number(data.tasa_bcv) > 0) {
      const tasaNum = Number(data.tasa_bcv);
      const fechaVig = data.fecha || getFechaActivaFiscal();
      state.tasaActiva = { ...(state.tasaActiva || {}), tasa_bcv: tasaNum, fecha: fechaVig, origen: data.fuente || 'AUTO_BCV_DIARIO' };
      try {
        localStorage.setItem('dg67_tasa_bcv_activa', JSON.stringify({ tasa_bcv: tasaNum, fecha: fechaVig }));
      } catch (_) {}

      const inpTasa = document.getElementById('daily-bcv-input');
      const inpFecha = document.getElementById('daily-bcv-fecha-input');
      if (inpTasa) inpTasa.value = tasaNum.toFixed(4);
      if (inpFecha) inpFecha.value = fechaVig;

      const [yy, mm, dd] = String(fechaVig).split('-');
      const fechaFmt = (yy && mm && dd) ? `${dd}/${mm}/${yy}` : fechaVig;
      showToast(`✅ Tasa Oficial BCV vigente hoy (${fechaFmt}): Bs. ${tasaNum.toFixed(4)}`, 'success');

      if (data.actualizada && typeof loadDashboard === 'function') {
        loadDashboard();
      }
      return; // Tasa oficial al día: no interrumpir con modal
    }
  } catch (_) {
    // Si falla la conexión al BCV, abrir el modal como respaldo manual
  }

  abrirModalTasaBcvDia();
}

function abrirModalTasaBcvDia() {
  state.modalBcvAbierto = true;
  const hoy = typeof getFechaActivaFiscal === 'function' ? getFechaActivaFiscal() : getHoyLocalISO();
  const fInput = document.getElementById('popup-tasa-fecha');
  const tInput = document.getElementById('popup-tasa-valor');
  if (fInput) fInput.value = hoy;

  // 1. Priorizar tasa activa oficial en vivo (BD / BCV sincronizada), luego localStorage
  let tasaActual = null;
  if (state.tasaActiva && Number(state.tasaActiva.tasa_bcv) > 0) {
    tasaActual = Number(state.tasaActiva.tasa_bcv);
  }
  if (!tasaActual) {
    try {
      const rawCache = localStorage.getItem('dg67_tasa_bcv_activa');
      if (rawCache) {
        const parsed = JSON.parse(rawCache);
        if (parsed && Number(parsed.tasa_bcv) > 0) {
          tasaActual = Number(parsed.tasa_bcv);
        }
      }
    } catch (e) {}
  }
  if (!tasaActual && state.tasasBcv && state.tasasBcv.length > 0) {
    tasaActual = Number(state.tasasBcv[state.tasasBcv.length - 1].tasa_bcv);
  }
  if (!tasaActual) tasaActual = 936.9604;

  if (tInput) tInput.value = Number(tasaActual).toFixed(4);
  actualizarPreviewTasaModal(tInput?.value || tasaActual);

  const m = document.getElementById('modal-tasa-bcv-dia');
  if (m) m.style.display = 'flex';

  cargarHistoricoTasasModal(fInput?.value || hoy);
}

function actualizarPreviewTasaModal(val) {
  const v = parseFloat(val) || 0;
  const p = document.getElementById('popup-tasa-preview-text');
  if (p) {
    p.textContent = `1.00 USD = Bs. ${Number(v).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`;
  }
}

async function cargarHistoricoTasasModal(fecha) {
  const container = document.getElementById('popup-tasa-historial-lista');
  const countBadge = document.getElementById('popup-tasa-historial-count');
  if (!container) return;

  try {
    const res = await fetch(`/api/tasas-bcv/historico?fecha=${encodeURIComponent(fecha)}`);
    const data = await res.json();
    renderHistoricoTasasModal(data.historico || []);
  } catch (e) {
    console.warn('Error cargando historial de tasas:', e);
  }
}

function renderHistoricoTasasModal(historico) {
  const container = document.getElementById('popup-tasa-historial-lista');
  const countBadge = document.getElementById('popup-tasa-historial-count');
  if (!container) return;

  if (!Array.isArray(historico) || historico.length === 0) {
    container.innerHTML = '<span style="color: #94a3b8; font-style: italic;">Sin actualizaciones registradas para esta fecha aún.</span>';
    if (countBadge) countBadge.textContent = '0 registros';
    return;
  }

  if (countBadge) countBadge.textContent = `${historico.length} registro${historico.length === 1 ? '' : 's'}`;

  container.innerHTML = historico.map((h, i) => {
    const tasaNum = Number(h.tasa_bcv || 0);
    const esUltima = i === 0;
    return `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 4px 0; border-bottom: ${i < historico.length - 1 ? '1px dashed #e2e8f0' : 'none'};">
        <div>
          <span style="font-weight: 800; color: #0B2447; font-family: monospace;">Bs. ${tasaNum.toFixed(4)}</span>
          <span style="color: #64748b; font-size: 0.7rem; margin-left: 6px;">(${h.hora || ''})</span>
          ${esUltima ? '<span class="badge" style="background: #dcfce7; color: #15803d; font-size: 0.65rem; padding: 1px 5px; margin-left: 4px; font-weight: 700;">ACTIVA</span>' : ''}
        </div>
        <div style="font-size: 0.7rem; color: #475569;">
          👤 <span style="font-weight: 700;">${h.usuario || 'ADMIN'}</span>
        </div>
      </div>
    `;
  }).join('');
}

async function confirmarTasaBcvModalDia(e) {
  if (e && e.preventDefault) e.preventDefault();
  const fInput = document.getElementById('popup-tasa-fecha');
  const tInput = document.getElementById('popup-tasa-valor');
  const btn = document.getElementById('btn-popup-confirmar-tasa');

  const numTasa = parseFloat(tInput?.value);
  const fecha = fInput?.value || new Date().toLocaleDateString('en-CA');
  const usuario = state.currentUser?.usuario || 'ADMIN_DG67';

  if (!numTasa || numTasa <= 0) {
    showToast('Ingrese una tasa oficial BCV válida mayor a cero.', 'error');
    return;
  }

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Guardando tasa...';
  }

  try {
    const res = await fetch('/api/tasas-bcv/diaria', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ tasa_bcv: numTasa, fecha, moneda: 'USD', usuario })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al guardar tasa oficial BCV diaria');

    try {
      localStorage.setItem('dg67_tasa_bcv_activa', JSON.stringify({
        tasa_bcv: numTasa,
        fecha,
        usuario,
        timestamp: Date.now()
      }));
    } catch (e) {}

    state.tasaActiva = {
      tasa_bcv: numTasa,
      fecha,
      periodo: fecha.slice(0, 7),
      moneda: 'USD',
      origen: 'DIARIA_ACTIVA'
    };

    if (Array.isArray(data.historico_hoy)) {
      renderHistoricoTasasModal(data.historico_hoy);
    }

    sessionStorage.setItem('dg67_bcv_verified_session', fecha);
    showToast(`✅ Tasa Oficial BCV confirmada para hoy: Bs. ${numTasa.toFixed(4)} / USD`, 'success');
    closeModal('modal-tasa-bcv-dia');

    await loadTasasBcvPeriodo();

    // Sincronizar inputs si coinciden
    const entFecha = document.getElementById('ent-fecha')?.value;
    const salFecha = document.getElementById('sal-fecha')?.value;
    if (entFecha === fecha) {
      const entTasa = document.getElementById('ent-tasa');
      if (entTasa) {
        entTasa.value = numTasa.toFixed(4);
        calculateEntryTotals();
      }
    }
    if (salFecha === fecha) {
      const salTasa = document.getElementById('sal-tasa');
      if (salTasa) {
        salTasa.value = numTasa.toFixed(4);
        calculateExitTotals();
      }
    }
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '💾 Confirmar Tasa Oficial del Día';
    }
  }
}

// ============================================================================
// SUB-MÓDULO DE AUDITORÍA INTERACTIVA EN TIEMPO REAL (PUNTO CERO OCTUBRE 2026)
// ============================================================================

let pzeroProductos = [];
let pzeroFiltrados = [];
let pzeroFiltroPill = 'TODOS';
let pzeroFiltroTexto = '';
let pzeroFiltroCat = 'TODAS';
let pzeroFiltroAlm = 'TODOS';
let pzeroProductoActualIndex = -1;
let pzeroTasaBcv = 889.58;

// Cargar listado en vivo desde el servidor
async function cargarAuditoriaEnVivo() {
  const tbody = document.getElementById('tbody-auditoria-en-vivo');
  if (tbody) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center" style="padding:28px; color:#64748b;">
          <div class="loading-spinner" style="margin:0 auto 10px auto;"></div>
          Cargando catálogo maestro para auditoría en tiempo real...
        </td>
      </tr>
    `;
  }

  // Tasa Oficial BCV de Cierre Fiscal para Octubre 2026 (Fija al 31/10/2026)
  const actaActiva = (typeof obtenerActaActiva === 'function') ? obtenerActaActiva() : null;
  pzeroTasaBcv = Number(actaActiva?.tasa_bcv || (typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo('2026-10') : 889.58) || 889.58);

  const tasaBadge = document.getElementById('pzero-kpi-tasa');
  if (tasaBadge) tasaBadge.textContent = `Bs. ${pzeroTasaBcv.toFixed(2)}`;
  const bannerTasa = document.getElementById('banner-acta-tasa-cierre');
  if (bannerTasa) bannerTasa.textContent = `Bs. ${pzeroTasaBcv.toFixed(2)} / USD (Fija 31/10/2026)`;

  try {
    const res = await fetch('/api/auditoria/listado-en-vivo');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Error al obtener el listado de auditoría');
    }

    const data = await res.json();
    pzeroProductos = Array.isArray(data.productos) ? data.productos : [];

    // Poblar dropdowns de categorías y almacenes
    poblarFiltrosAuditoria();

    // Actualizar métricas y barra de progreso
    actualizarMetricasAuditoria(data.estadisticas);

    // Renderizar tabla
    filtrarAuditoriaEnVivo();
  } catch (error) {
    console.error('Error cargando auditoría en vivo:', error);
    if (tbody) {
      tbody.innerHTML = `<tr><td colspan="10" class="text-center" style="padding:20px; color:#dc2626;">❌ ${error.message}</td></tr>`;
    }
    showToast(error.message, 'error');
  }
}

// Poblar selects de categoría y almacén
function poblarFiltrosAuditoria() {
  const catSelect = document.getElementById('pzero-filter-cat');
  const almSelect = document.getElementById('pzero-filter-alm');
  const dlDrawer = document.getElementById('dl-categorias-drawer');
  const dlModal = document.getElementById('dl-categorias-modal');

  const categorias = new Set();
  const almacenes = new Set();

  pzeroProductos.forEach(p => {
    if (p.categoria) categorias.add(p.categoria);
    if (p.almacen) almacenes.add(p.almacen);
  });

  if (catSelect) {
    catSelect.innerHTML = `<option value="TODAS">Todas las Categorías</option>` +
      Array.from(categorias).sort().map(c => `<option value="${c}">${c}</option>`).join('');
  }

  if (almSelect) {
    almSelect.innerHTML = `<option value="TODOS">Todos los Almacenes</option>` +
      Array.from(almacenes).sort().map(a => `<option value="${a}">${a}</option>`).join('');
  }

  const optsHtml = Array.from(categorias).sort().map(c => `<option value="${c}">`).join('');
  if (dlDrawer) dlDrawer.innerHTML = optsHtml;
  if (dlModal) dlModal.innerHTML = optsHtml;
}

// Actualizar barra de progreso y chips de estadísticas
function actualizarMetricasAuditoria(stats) {
  if (!stats) {
    const total = pzeroProductos.length;
    const auditados = pzeroProductos.filter(p => p.auditado === 1).length;
    const pendientes = Math.max(0, total - auditados);
    const inactivos = pzeroProductos.filter(p => p.inactivo === 1).length;
    const diferencias = pzeroProductos.filter(p => p.diferencia !== 0 && p.auditado === 1).length;
    const pct = total > 0 ? Number(((auditados / total) * 100).toFixed(1)) : 0;
    stats = {
      total_productos: total,
      auditados,
      pendientes,
      porcentaje_auditado: pct,
      inactivos,
      con_diferencia_stock: diferencias
    };
  }

  const elProgresoTexto = document.getElementById('pzero-progreso-texto');
  const elBarra = document.getElementById('pzero-barra-progreso');

  if (elProgresoTexto) {
    elProgresoTexto.textContent = `${stats.auditados} / ${stats.total_productos} (${stats.porcentaje_auditado}%)`;
  }
  if (elBarra) {
    elBarra.style.width = `${Math.min(100, Math.max(0, stats.porcentaje_auditado))}%`;
  }

  // Chips
  const elTot = document.getElementById('pzero-kpi-total');
  const elAud = document.getElementById('pzero-kpi-auditados');
  const elPen = document.getElementById('pzero-kpi-pendientes');
  const elDif = document.getElementById('pzero-kpi-diferencias');
  const elIna = document.getElementById('pzero-kpi-inactivos');

  if (elTot) elTot.textContent = stats.total_productos;
  if (elAud) elAud.textContent = stats.auditados;
  if (elPen) elPen.textContent = stats.pendientes;
  if (elDif) elDif.textContent = stats.con_diferencia_stock;
  if (elIna) elIna.textContent = stats.inactivos;

  // Pills counters
  const cTodos = document.getElementById('count-pill-todos');
  const cPen = document.getElementById('count-pill-pendientes');
  const cAud = document.getElementById('count-pill-auditados');
  const cDif = document.getElementById('count-pill-diferencias');
  const cIna = document.getElementById('count-pill-inactivos');

  if (cTodos) cTodos.textContent = stats.total_productos;
  if (cPen) cPen.textContent = stats.pendientes;
  if (cAud) cAud.textContent = stats.auditados;
  if (cDif) cDif.textContent = stats.con_diferencia_stock;
  if (cIna) cIna.textContent = stats.inactivos;

  actualizarChecklistFasesTomaFisica();
}

// Cambiar filtro por Pills
function cambiarFiltroPills(tipo) {
  pzeroFiltroPill = tipo;

  const pills = ['todos', 'pendientes', 'auditados', 'diferencias', 'inactivos'];
  pills.forEach(p => {
    const el = document.getElementById(`pzero-pill-${p}`);
    if (el) el.classList.toggle('active', p.toUpperCase() === tipo.toUpperCase());
  });

  filtrarAuditoriaEnVivo();
}

// Filtrar la lista en vivo
let pzeroLimiteRender = 80;

function pzeroMostrarMas() {
  pzeroLimiteRender += 80;
  renderizarTablaAuditoriaEnVivo();
}
window.pzeroMostrarMas = pzeroMostrarMas;

function filtrarAuditoriaEnVivo() {
  pzeroLimiteRender = 80;
  const searchInput = document.getElementById('pzero-search-input');
  const catSelect = document.getElementById('pzero-filter-cat');
  const almSelect = document.getElementById('pzero-filter-alm');

  pzeroFiltroTexto = String(searchInput?.value || '').trim().toLowerCase();
  pzeroFiltroCat = catSelect?.value || 'TODAS';
  pzeroFiltroAlm = almSelect?.value || 'TODOS';

  pzeroFiltrados = pzeroProductos.filter(p => {
    // 1. Filtro Pill
    if (pzeroFiltroPill === 'PENDIENTES' && p.auditado === 1) return false;
    if (pzeroFiltroPill === 'AUDITADOS' && p.auditado !== 1) return false;
    if (pzeroFiltroPill === 'DIFERENCIAS' && p.diferencia === 0) return false;
    if (pzeroFiltroPill === 'INACTIVOS' && p.inactivo !== 1) return false;

    // 2. Filtro Categoría
    if (pzeroFiltroCat !== 'TODAS' && p.categoria !== pzeroFiltroCat) return false;

    // 3. Filtro Almacén
    if (pzeroFiltroAlm !== 'TODOS' && p.almacen !== pzeroFiltroAlm) return false;

    // 4. Búsqueda de texto
    if (pzeroFiltroTexto) {
      const matchCod = String(p.codigo || '').toLowerCase().includes(pzeroFiltroTexto);
      const matchDesc = String(p.descripcion || '').toLowerCase().includes(pzeroFiltroTexto);
      const matchCat = String(p.categoria || '').toLowerCase().includes(pzeroFiltroTexto);
      const matchAlm = String(p.almacen || '').toLowerCase().includes(pzeroFiltroTexto);
      if (!matchCod && !matchDesc && !matchCat && !matchAlm) return false;
    }

    return true;
  });

  renderizarTablaAuditoriaEnVivo();
}

// Renderizar filas de la tabla con paginación/chunking para máxima fluidez de CPU
function renderizarTablaAuditoriaEnVivo() {
  const tbody = document.getElementById('tbody-auditoria-en-vivo');
  const conteoEl = document.getElementById('pzero-tabla-conteo');
  if (!tbody) return;

  if (conteoEl) {
    conteoEl.textContent = `Mostrando ${Math.min(pzeroLimiteRender, pzeroFiltrados.length)} de ${pzeroFiltrados.length} productos coincidentes (Total Maestro: ${pzeroProductos.length})`;
  }

  if (pzeroFiltrados.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" class="text-center" style="padding:24px; color:#64748b;">
          No se encontraron productos con los filtros seleccionados.
        </td>
      </tr>
    `;
    return;
  }

  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const canEdit = puedeEditarTomaFisica() && state.tomaFisicaEstatus !== 'CERRADA';
  const actionBtnText = canEdit ? '✏️ Auditar' : '👁️ Ver Ficha';
  const actionBtnClass = canEdit ? 'btn-navy' : 'btn-secondary';

  const listaRender = pzeroFiltrados.slice(0, pzeroLimiteRender);
  const rowsHtml = listaRender.map((p, index) => {
    const isAuditado = p.auditado === 1;
    const isInactive = p.inactivo === 1;

    let trClass = '';
    if (isAuditado) trClass = 'fila-auditada';
    if (isInactive) trClass = 'fila-inactiva';

    // Badge de ajuste aplicado (clarifica que el stock ya fue conciliado al conteo físico real)
    let diffBadge = `<span style="color:#64748b; font-size:0.75rem;">0.00 (Sin Ajuste)</span>`;
    if (p.diferencia > 0) {
      diffBadge = `<span style="background:#dcfce7; color:#15803d; font-weight:800; font-size:0.71rem; padding:2px 7px; border-radius:4px; white-space:nowrap;" title="Ajuste positivo ya aplicado en Kardex">✓ +${p.diferencia} (Sobrante)</span>`;
    } else if (p.diferencia < 0) {
      diffBadge = `<span style="background:#fef3c7; color:#92400e; border:1px solid #fde68a; font-weight:800; font-size:0.71rem; padding:2px 7px; border-radius:4px; white-space:nowrap;" title="Ajuste negativo ya aplicado en Kardex; el Stock Actual ya refleja el conteo físico real">✓ ${p.diferencia} (Faltante)</span>`;
    }

    const stockTeoricoMostrar = (p.stock_teorico_pre_ajuste !== undefined && p.stock_teorico_pre_ajuste !== null)
      ? Number(p.stock_teorico_pre_ajuste)
      : Number(p.stock_actual || 0);

    const checkClass = isAuditado ? 'checked' : '';
    const checkIcon = isAuditado ? '✓' : '';

    const costoBs = p.costo_s_iva_usd * pzeroTasaBcv;
    const precioBs = p.precio_venta_s_iva_usd * pzeroTasaBcv;

    return `
      <tr class="${trClass}" style="cursor:pointer;" onclick="if (!event.target.closest('button, input')) abrirDrawerAuditoriaPorId(${p.producto_id})">
        <td style="text-align:center;">
          <button type="button" class="pzero-check-btn ${checkClass}" style="${canEdit ? '' : 'cursor:default; opacity:0.85;'}" title="${canEdit ? (isAuditado ? 'Auditado' : 'Marcar como Auditado') : (isAuditado ? 'Auditado por Almacén' : 'Pendiente de Toma Física')}" onclick="event.stopPropagation(); ${canEdit ? `toggleAuditadoDirecto(${p.producto_id}, event)` : ''}">
            ${checkIcon}
          </button>
        </td>
        <td style="font-family:monospace; font-weight:800; color:#0B2447;">
          ${p.codigo}
          ${isInactive ? '<br><span style="font-size:0.65rem; color:#be123c; font-weight:700;">INACTIVO</span>' : ''}
        </td>
        <td style="max-width:240px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${p.descripcion}">
          <div style="font-weight:600; color:#0f172a;">${p.descripcion}</div>
          <div style="font-size:0.7rem; color:#64748b;">${p.unidad_medida} • Ref: Bs. ${fmtBs(costoBs)} ($${fmtUsd(p.costo_s_iva_usd)} USD)</div>
        </td>
        <td style="font-size:0.74rem;">
          <div style="color:#0B2447; font-weight:700;">${p.almacen}</div>
          <div style="color:#64748b;">${p.categoria}</div>
        </td>
        <td style="text-align:right; font-family:monospace; font-weight:600; color:#64748b;" title="Existencia teórica antes de la Toma Física">
          ${stockTeoricoMostrar.toFixed(2)}
        </td>
        <td style="text-align:right; font-family:monospace; font-weight:800; color:#0369a1;" title="Existencia actual real en sistema (igual al conteo físico)">
          ${Number(p.stock_actual).toFixed(2)}
        </td>
        <td style="text-align:center;">
          ${diffBadge}
        </td>
        <td style="text-align:right;">
          <div style="font-weight:700; color:#0B2447;">Bs. ${fmtBs(costoBs)}</div>
          <div class="pzero-sub-ref">Ref: $${fmtUsd(p.costo_s_iva_usd)} USD</div>
        </td>
        <td style="text-align:right;">
          <div style="font-weight:800; color:#0284c7;">Bs. ${fmtBs(precioBs)}</div>
          <div class="pzero-sub-ref">Ref: $${fmtUsd(p.precio_venta_s_iva_usd)} USD</div>
        </td>
        <td style="text-align:center;">
          <button type="button" class="btn btn-sm ${actionBtnClass}" style="padding:4px 8px; font-size:0.75rem; font-weight:700;" onclick="event.stopPropagation(); abrirDrawerAuditoriaPorId(${p.producto_id})">
            ${actionBtnText}
          </button>
        </td>
      </tr>
    `;
  }).join('');

  const masHtml = pzeroFiltrados.length > pzeroLimiteRender ? `
    <tr>
      <td colspan="10" class="text-center" style="padding:14px; background:#f8fafc; border-top:1px solid #cbd5e1;">
        <button type="button" class="btn btn-navy" onclick="pzeroMostrarMas()" style="font-weight:700; font-size:0.8rem; padding:6px 18px;">
          ⬇️ Cargar 80 productos más (Mostrando ${pzeroLimiteRender} de ${pzeroFiltrados.length})
        </button>
      </td>
    </tr>
  ` : '';

  tbody.innerHTML = rowsHtml + masHtml;
}

// ============================================================================
// GESTIÓN DE APERTURA PREVIA DE ACTA DE TOMA FÍSICA (ART. 177 RISLR)
// ============================================================================

let aperturaActaCallback = null;

function obtenerActaActiva() {
  if (state.actaActiva) return state.actaActiva;
  if (state.tomaFisicaInfo?.numero_acta) {
    return {
      numero: state.tomaFisicaInfo.numero_acta,
      periodo: state.tomaFisicaInfo.periodo || '2026-10',
      estatus: state.tomaFisicaInfo.estatus || 'ABIERTA',
      tasa_bcv: state.tomaFisicaInfo.tasa_bcv || 889.58,
      auditor_tienda: state.tomaFisicaInfo.auditor_tienda || 'Personal de Almacén / Auditor DG 67',
      gerente_dg67: state.tomaFisicaInfo.gerente_dg67 || 'Gerencia General Inversiones DG 67, C.A.'
    };
  }
  try {
    const raw = localStorage.getItem('dg67_acta_iniciada_202610');
    if (raw) return JSON.parse(raw);
  } catch (e) { }

  // Expediente activo oficial en curso para la Toma Física Octubre 2026 (En ejecución)
  return {
    numero: 'ACTA-INV-202610-01',
    periodo: '2026-10',
    estatus: 'ABIERTA',
    tasa_bcv: 889.58,
    auditor_tienda: 'Personal de Almacén / Auditor DG 67',
    gerente_dg67: 'Gerencia General Inversiones DG 67, C.A.'
  };
}

function verificarActaAperturada() {
  const acta = obtenerActaActiva();
  return Boolean(acta && acta.numero && acta.estatus !== 'CERRADA');
}

function abrirModalAperturaActa(callback) {
  if (!puedeGestionarActaFormalTomaFisica()) {
    if (typeof callback === 'function') callback();
    return;
  }
  aperturaActaCallback = typeof callback === 'function' ? callback : null;
  const acta = obtenerActaActiva();

  const numInput = document.getElementById('apertura-acta-numero');
  const perSelect = document.getElementById('apertura-acta-periodo');
  const fecInput = document.getElementById('apertura-acta-fecha');
  const almInput = document.getElementById('apertura-acta-almacen');
  const audInput = document.getElementById('apertura-acta-auditor-tienda');
  const gerInput = document.getElementById('apertura-acta-gerente-dg67');
  const tasaInput = document.getElementById('apertura-acta-tasa-bcv');

  const tasaCierreSugerida = Number(acta?.tasa_bcv || (typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo('2026-10') : 889.58) || 889.58);

  if (acta) {
    if (numInput) numInput.value = acta.numero || 'ACTA-INV-202610-01';
    if (perSelect) perSelect.value = acta.periodo || '2026-10';
    if (fecInput) fecInput.value = acta.fecha || '2026-10-31';
    if (almInput) almInput.value = acta.almacen || 'Almacén Principal DG 67 (Tienda y Depósito)';
    if (audInput) audInput.value = acta.auditor_tienda || 'Personal de Almacén / Auditor DG 67';
    if (gerInput) gerInput.value = acta.gerente_dg67 || 'Gerencia General Inversiones DG 67, C.A.';
    if (tasaInput) tasaInput.value = tasaCierreSugerida.toFixed(4);
  } else {
    if (numInput && !numInput.value) numInput.value = 'ACTA-INV-202610-01';
    if (fecInput && !fecInput.value) fecInput.value = '2026-10-31';
    if (almInput && !almInput.value) almInput.value = 'Almacén Principal DG 67 (Tienda y Depósito)';
    if (audInput && !audInput.value) audInput.value = 'Personal de Almacén / Auditor DG 67';
    if (gerInput && !gerInput.value) gerInput.value = 'Gerencia General Inversiones DG 67, C.A.';
    if (tasaInput) tasaInput.value = tasaCierreSugerida.toFixed(4);
  }

  const modal = document.getElementById('modal-apertura-acta-inventario');
  if (modal) modal.style.display = 'flex';
}

function guardarAperturaActa(e) {
  if (e && e.preventDefault) e.preventDefault();
  const numInput = document.getElementById('apertura-acta-numero');
  const perSelect = document.getElementById('apertura-acta-periodo');
  const fecInput = document.getElementById('apertura-acta-fecha');
  const almInput = document.getElementById('apertura-acta-almacen');
  const audInput = document.getElementById('apertura-acta-auditor-tienda');
  const gerInput = document.getElementById('apertura-acta-gerente-dg67');
  const tasaInput = document.getElementById('apertura-acta-tasa-bcv');

  const numero = numInput?.value?.trim() || 'ACTA-INV-202610-01';
  const periodo = perSelect?.value || '2026-10';
  const fecha = fecInput?.value || '2026-10-31';
  const almacen = almInput?.value?.trim() || 'Almacén Principal DG 67 (Tienda y Depósito)';
  const auditor_tienda = audInput?.value?.trim() || 'Personal de Almacén / Auditor DG 67';
  const gerente_dg67 = gerInput?.value?.trim() || 'Gerencia General Inversiones DG 67, C.A.';
  const tasa_bcv = parseFloat(tasaInput?.value) || 889.58;

  const actaData = {
    numero,
    periodo,
    fecha,
    almacen,
    tasa_bcv,
    auditor_tienda,
    gerente_dg67,
    contador_ucg: 'Contador Público Colegiado (C.P.C.)',
    estatus: 'ABIERTA',
    fecha_apertura_registro: new Date().toISOString()
  };

  pzeroTasaBcv = tasa_bcv;
  localStorage.setItem('dg67_acta_iniciada_202610', JSON.stringify(actaData));
  state.actaActiva = actaData;
  state.actaAperturada = true;
  state.tomaFisicaEstatus = 'ABIERTA';

  try {
    fetch('/api/auditoria/toma-fisica/apertura', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(actaData)
    }).catch(() => {});
  } catch (e) { }

  actualizarBannerActaActiva();
  actualizarOpcionesDrawerActa(numero);
  closeModal('modal-apertura-acta-inventario');

  showToast(`✅ Acta Oficial [${numero}] aperturada. Tasa de Cierre fijada en Bs. ${tasa_bcv.toFixed(2)} / USD (${fecha}).`, 'success');

  if (aperturaActaCallback) {
    const cb = aperturaActaCallback;
    aperturaActaCallback = null;
    cb();
  }
}

function actualizarBannerActaActiva() {
  const acta = obtenerActaActiva() || {
    numero: 'ACTA-INV-202610-01',
    periodo: '2026-10',
    tasa_bcv: 889.58,
    auditor_tienda: 'Personal de Almacén / Auditor DG 67',
    gerente_dg67: 'Gerencia General DG 67'
  };

  const bNro = document.getElementById('banner-acta-nro');
  const bPer = document.getElementById('banner-acta-periodo-texto');
  const bDg67 = document.getElementById('banner-acta-dg67');
  const bBadge = document.getElementById('banner-acta-badge');
  const bCont = document.getElementById('pzero-banner-acta-activa');
  const bTasa = document.getElementById('banner-acta-tasa-cierre');
  const tasaBadge = document.getElementById('pzero-kpi-tasa');

  const tasaCierreNum = Number(acta.tasa_bcv || pzeroTasaBcv || 889.58);
  pzeroTasaBcv = tasaCierreNum;

  if (bNro) bNro.textContent = acta.numero;
  if (bPer) bPer.textContent = `(Toma Física ${acta.periodo === '2026-10' ? 'Octubre 2026' : acta.periodo})`;
  if (bDg67) bDg67.textContent = `Inversiones DG 67, C.A. (${acta.auditor_tienda})`;
  if (bTasa) bTasa.textContent = `Bs. ${tasaCierreNum.toFixed(2)} / USD (${acta.fecha || acta.periodo || 'Cierre'})`;
  if (tasaBadge) tasaBadge.textContent = `Bs. ${tasaCierreNum.toFixed(2)}`;

  if (state.tomaFisicaEstatus === 'CERRADA') {
    if (bBadge) {
      bBadge.style.background = '#b45309';
      bBadge.textContent = '🔒 EXPEDIENTE OFICIAL SELLADO Y CERRADO';
    }
    if (bCont) {
      bCont.style.background = '#fffbeb';
      bCont.style.borderColor = '#fde68a';
    }
  } else {
    if (bBadge) {
      bBadge.style.background = '#0284c7';
      bBadge.textContent = 'EXPEDIENTE OFICIAL ACTIVO';
    }
    if (bCont) {
      bCont.style.background = '#f0f9ff';
      bCont.style.borderColor = '#bae6fd';
    }
  }

  const canManageActa = puedeGestionarActaFormalTomaFisica();
  const btnConfig = document.getElementById('btn-configurar-acta-banner');
  const btnVerActaBanner = document.getElementById('btn-ver-acta-banner');
  if (btnConfig) btnConfig.style.display = canManageActa ? 'inline-block' : 'none';
  if (btnVerActaBanner) btnVerActaBanner.style.display = canManageActa ? 'inline-block' : 'none';

  actualizarChecklistFasesTomaFisica();
}

function actualizarChecklistFasesTomaFisica() {
  const acta = (typeof obtenerActaActiva === 'function') ? obtenerActaActiva() : null;
  const isCerrada = (state.tomaFisicaEstatus === 'CERRADA');

  const total = Array.isArray(pzeroProductos) && pzeroProductos.length > 0 ? pzeroProductos.length : 733;
  const auditados = Array.isArray(pzeroProductos) ? pzeroProductos.filter(p => p.auditado === 1).length : 0;
  const pct = total > 0 ? Number(((auditados / total) * 100).toFixed(1)) : 0;

  // 1. PASO 1: Apertura Legal (Acta Oficial SENIAT)
  // Se detecta como LISTO si hay un acta con número, o se guardó en localStorage, o ya hay conteo en curso, o el expediente está cerrado
  const actaAperturada = Boolean((acta && acta.numero) || state.actaAperturada || isCerrada || auditados > 0 || localStorage.getItem('dg67_acta_iniciada_202610'));

  const b1 = document.getElementById('fase-badge-1');
  const s1 = document.getElementById('fase-sub-1');
  const t1 = document.getElementById('fase-title-1');
  const st1 = document.getElementById('fase-status-1');
  const ic1 = document.getElementById('fase-icon-1');

  if (actaAperturada) {
    if (b1) { b1.textContent = '✓'; b1.className = 'fase-badge-num step-done'; }
    if (s1) s1.textContent = 'PASO 1 • ✓ LISTO';
    if (t1) t1.textContent = acta?.numero || 'Acta Aperturada';
    if (st1) { st1.className = 'fase-checklist-status status-done'; st1.innerHTML = '✓ LISTO: APERTURADA'; }
    if (ic1) ic1.textContent = '✅';
  } else {
    if (b1) { b1.textContent = '1'; b1.className = 'fase-badge-num'; }
    if (s1) s1.textContent = 'PASO 1 • APERTURA LEGAL';
    if (t1) t1.textContent = 'Aperturar Acta';
    if (st1) { st1.className = 'fase-checklist-status status-pending'; st1.innerHTML = '⚪ POR APERTURAR'; }
    if (ic1) ic1.textContent = '📋';
  }

  // 2. PASO 2: Conteo en Tienda (Modo Ajuste Rápido)
  // Se detecta como LISTO si se auditaron todos los productos, o el expediente está cerrado, o se marcó como listo manualmente
  const conteoListo = Boolean((auditados === total && total > 0) || isCerrada || (localStorage.getItem('dg67_conteo_listo_202610') === 'true'));

  const b2 = document.getElementById('fase-badge-2');
  const s2 = document.getElementById('fase-sub-2');
  const t2 = document.getElementById('fase-title-2');
  const st2 = document.getElementById('fase-status-2');
  const ic2 = document.getElementById('fase-icon-2');

  if (conteoListo) {
    if (b2) { b2.textContent = '✓'; b2.className = 'fase-badge-num step-done'; }
    if (s2) s2.textContent = 'PASO 2 • ✓ LISTO';
    if (t2) t2.textContent = `${total} / ${total} Concluido`;
    if (st2) { st2.className = 'fase-checklist-status status-done'; st2.innerHTML = `✓ LISTO (${auditados}/${total})`; }
    if (ic2) ic2.textContent = '✅';
  } else if (auditados > 0) {
    if (b2) { b2.textContent = '2'; b2.className = 'fase-badge-num step-progress'; }
    if (s2) s2.textContent = `PASO 2 • ⏳ EN AVANCE (${pct}%)`;
    if (t2) t2.textContent = `${auditados} de ${total} Auditados`;
    if (st2) { st2.className = 'fase-checklist-status status-progress'; st2.innerHTML = `⏳ ${auditados} / ${total} CONTEO`; }
    if (ic2) ic2.textContent = '⚡';
  } else {
    if (b2) { b2.textContent = '2'; b2.className = 'fase-badge-num'; }
    if (s2) s2.textContent = 'PASO 2 • CONTEO EN TIENDA';
    if (t2) t2.textContent = 'Modo Ajuste Rápido';
    if (st2) { st2.className = 'fase-checklist-status status-pending'; st2.innerHTML = `⚪ 0 / ${total} CONTEO`; }
    if (ic2) ic2.textContent = '⚡';
  }

  // 3. PASO 3: Acta SENIAT (Ver / Imprimir Acta)
  // Se detecta como LISTO si fue visualizada/impresa o si el expediente ya fue cerrado
  const actaRevisada = Boolean(state.actaRevisada || isCerrada || (localStorage.getItem('dg67_acta_revisada_202610') === 'true'));

  const b3 = document.getElementById('fase-badge-3');
  const s3 = document.getElementById('fase-sub-3');
  const t3 = document.getElementById('fase-title-3');
  const st3 = document.getElementById('fase-status-3');
  const ic3 = document.getElementById('fase-icon-3');

  if (actaRevisada) {
    if (b3) { b3.textContent = '✓'; b3.className = 'fase-badge-num step-done'; }
    if (s3) s3.textContent = 'PASO 3 • ✓ LISTO';
    if (t3) t3.textContent = 'Ver / Imprimir Acta';
    if (st3) { st3.className = 'fase-checklist-status status-done'; st3.innerHTML = '✓ LISTO: GENERADA'; }
    if (ic3) ic3.textContent = '📑';
  } else {
    if (b3) { b3.textContent = '3'; b3.className = 'fase-badge-num'; }
    if (s3) s3.textContent = 'PASO 3 • ACTA SENIAT';
    if (t3) t3.textContent = 'Ver / Imprimir Acta';
    if (st3) { st3.className = 'fase-checklist-status status-pending'; st3.innerHTML = '⚪ POR REVISAR'; }
    if (ic3) ic3.textContent = '📄';
  }

  // 4. PASO 4: Sellado Formal (Cerrar Toma Física)
  // Se detecta como LISTO si el estatus oficial es CERRADA
  const b4 = document.getElementById('fase-badge-4');
  const s4 = document.getElementById('fase-sub-4');
  const t4 = document.getElementById('fase-title-4');
  const st4 = document.getElementById('fase-status-4');
  const ic4 = document.getElementById('fase-icon-4');

  if (isCerrada) {
    if (b4) { b4.textContent = '✓'; b4.className = 'fase-badge-num step-done'; }
    if (s4) s4.textContent = 'PASO 4 • ✓ LISTO';
    if (t4) t4.textContent = 'Toma Física Sellada';
    if (st4) { st4.className = 'fase-checklist-status status-done'; st4.innerHTML = '✓ LISTO: SELLADA'; }
    if (ic4) ic4.textContent = '🔒';
  } else {
    if (b4) { b4.textContent = '4'; b4.className = 'fase-badge-num'; }
    if (s4) s4.textContent = 'PASO 4 • SELLADO FORMAL';
    if (t4) t4.textContent = 'Cerrar Toma Física';
    if (st4) { st4.className = 'fase-checklist-status status-pending'; st4.innerHTML = '⚪ PENDIENTE DE CIERRE'; }
    if (ic4) ic4.textContent = '🔒';
  }
}

function marcarConteoFisicoConcluido() {
  if (!puedeGestionarActaFormalTomaFisica()) {
    showToast('⚠️ Solo Supervisión o el Auditor de Tienda puede modificar el estado formal de cierre del conteo.', 'warning');
    return;
  }
  const yaListo = localStorage.getItem('dg67_conteo_listo_202610') === 'true';
  if (yaListo) {
    localStorage.removeItem('dg67_conteo_listo_202610');
    showToast('🔓 Modo Conteo reactivado para ajustes y revisiones continuas.', 'info');
  } else {
    localStorage.setItem('dg67_conteo_listo_202610', 'true');
    showToast('✅ Paso 2 marcado como LISTO (Conteo Físico en Tienda Concluido).', 'success');
  }
  actualizarChecklistFasesTomaFisica();
}
window.marcarConteoFisicoConcluido = marcarConteoFisicoConcluido;

async function cargarEstatusTomaFisica(periodo = '2026-10') {
  try {
    const res = await fetch(`/api/auditoria/toma-fisica/estatus?periodo=${periodo}`);
    if (!res.ok) return;
    const data = await res.json();
    state.tomaFisicaEstatus = data.estatus || 'ABIERTA';
    state.tomaFisicaInfo = data;

    const canManageActa = puedeGestionarActaFormalTomaFisica();
    const canEdit = puedeEditarTomaFisica();
    const btnCerrar = document.getElementById('btn-cerrar-toma-fisica');
    const btnReabrir = document.getElementById('btn-reabrir-toma-fisica');
    const btnRapida = document.getElementById('btn-modo-rapido-auditoria') || document.getElementById('btn-modo-auditoria-rapida');
    const btnCrearTop = document.getElementById('btn-crear-repuesto-top');

    if (state.tomaFisicaEstatus === 'CERRADA') {
      if (btnCerrar) btnCerrar.style.display = 'none';
      if (btnReabrir) btnReabrir.style.display = canManageActa ? 'flex' : 'none';
      if (btnRapida) btnRapida.style.display = 'none';
      if (btnCrearTop) btnCrearTop.style.display = 'none';
    } else {
      if (btnCerrar) btnCerrar.style.display = canManageActa ? 'flex' : 'none';
      if (btnReabrir) btnReabrir.style.display = 'none';
      if (btnRapida) btnRapida.style.display = canEdit ? 'flex' : 'none';
      if (btnCrearTop) btnCrearTop.style.display = canEdit ? 'flex' : 'none';
    }

    actualizarBannerActaActiva();
  } catch (e) {
    console.warn('Error cargando estatus de toma física:', e);
  }
}

function abrirModalCierreTomaFisica() {
  if (!puedeGestionarActaFormalTomaFisica()) {
    showToast('⚠️ Solo Supervisión o el Auditor de Tienda está autorizado para cerrar y sellar formalmente la Toma Física.', 'warning');
    return;
  }

  const acta = (typeof obtenerActaActiva === 'function' ? obtenerActaActiva() : null) || {
    numero: 'ACTA-INV-202610-01',
    periodo: '2026-10',
    auditor_tienda: 'Personal de Almacén / Auditor DG 67',
    gerente_dg67: 'Gerencia General DG 67'
  };

  const total = Array.isArray(pzeroProductos) ? pzeroProductos.length : 0;
  const auditados = Array.isArray(pzeroProductos) ? pzeroProductos.filter(p => p.auditado === 1).length : 0;
  const diferencias = Array.isArray(pzeroProductos) ? pzeroProductos.filter(p => p.auditado === 1 && Math.abs(Number(p.diferencia ?? p.diferencia_unidades ?? 0)) > 0.0001).length : 0;

  const resPer = document.getElementById('cierre-resumen-periodo');
  const resAud = document.getElementById('cierre-resumen-auditados');
  const resDif = document.getElementById('cierre-resumen-diferencias');
  const numActa = document.getElementById('cierre-acta-numero');
  const fecActa = document.getElementById('cierre-acta-fecha');
  const audInput = document.getElementById('cierre-acta-auditor-tienda');
  const gerInput = document.getElementById('cierre-acta-gerente-dg67');
  const chk = document.getElementById('cierre-declaracion-jurada');

  if (resPer) resPer.textContent = acta.periodo === '2026-10' ? 'Octubre 2026' : (acta.periodo || 'Período Activo');
  if (resAud) resAud.textContent = `${auditados} / ${total}`;
  if (resDif) resDif.textContent = `${diferencias} artículos`;
  if (numActa) numActa.value = acta.numero || 'ACTA-INV-202610-01';
  if (fecActa) fecActa.value = new Date().toLocaleString('es-VE');
  if (audInput) audInput.value = acta.auditor_tienda || 'Personal de Almacén / Auditor DG 67';
  if (gerInput) gerInput.value = acta.gerente_dg67 || 'Gerencia General Inversiones DG 67, C.A.';
  if (chk) chk.checked = false;

  const m = document.getElementById('modal-cierre-toma-fisica');
  if (m) m.style.display = 'flex';
}

async function confirmarCierreTomaFisica(e) {
  if (e && e.preventDefault) e.preventDefault();

  const numActa = document.getElementById('cierre-acta-numero')?.value || 'ACTA-INV-202610-01';
  const aud = document.getElementById('cierre-acta-auditor-tienda')?.value || 'Personal de Almacén DG 67';
  const ger = document.getElementById('cierre-acta-gerente-dg67')?.value || 'Gerencia General DG 67';
  const acta = (typeof obtenerActaActiva === 'function' ? obtenerActaActiva() : null) || {};
  const tasaCierre = Number(acta.tasa_bcv || pzeroTasaBcv || (typeof getTasaBcvPorFechaOPeriodo === 'function' ? getTasaBcvPorFechaOPeriodo(acta.periodo || '2026-10') : 889.58) || 889.58);
  const btn = document.getElementById('btn-confirmar-cierre-toma');

  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Sellando expediente...';
  }

  try {
    const res = await fetch('/api/auditoria/toma-fisica/cerrar', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        periodo: acta.periodo || '2026-10',
        numero_acta: numActa,
        tasa_bcv: tasaCierre,
        usuario: state.currentUser?.usuario || 'ADMIN_DG67',
        fecha_cierre: new Date().toISOString(),
        auditor_tienda: aud,
        gerente_dg67: ger,
        contador_ucg: 'Contador Público Colegiado (C.P.C.)'
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al sellar y cerrar la toma física');

    state.tomaFisicaEstatus = 'CERRADA';
    state.tomaFisicaInfo = data;
    closeModal('modal-cierre-toma-fisica');
    showToast('🔒 Toma Física de Inventario formalmente cerrada y sellada. Expediente en solo lectura.', 'success');
    await cargarEstatusTomaFisica('2026-10');
  } catch (err) {
    showToast('Error al cerrar toma física: ' + err.message, 'error');
  } finally {
    if (btn) {
      btn.disabled = false;
      btn.textContent = '🔒 Sellar y Cerrar Toma Física';
    }
  }
}

async function reabrirTomaFisicaPeriodo() {
  if (!puedeGestionarActaFormalTomaFisica()) {
    showToast('⚠️ Solo Supervisión o el Auditor de Tienda está autorizado para reabrir el expediente de Toma Física.', 'warning');
    return;
  }
  if (!confirm('¿Está seguro de reabrir la Toma Física del período para realizar ajustes o rectificaciones físicas?')) {
    return;
  }
  try {
    const res = await fetch('/api/auditoria/toma-fisica/reabrir', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        periodo: '2026-10',
        usuario: state.currentUser?.usuario || 'ADMIN_DG67'
      })
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al reabrir la toma física');

    state.tomaFisicaEstatus = 'ABIERTA';
    showToast('🔓 Toma Física de Inventario reabierta para ajustes y rectificaciones.', 'info');
    await cargarEstatusTomaFisica('2026-10');
  } catch (err) {
    showToast('Error al reabrir toma física: ' + err.message, 'error');
  }
}

function actualizarOpcionesDrawerActa(numeroActa) {
  const select = document.getElementById('drawer-acta-select');
  if (!select) return;
  const num = numeroActa || 'ACTA-INV-202610-01';
  select.innerHTML = `<option value="${escapeHtml(num)}" selected>${escapeHtml(num)} (Expediente Activo en Curso)</option>`;
}

// ----------------------------------------------------------------------------
// DRAWER / PANEL LATERAL: LAS 3 ZONAS DE EDICIÓN
// ----------------------------------------------------------------------------

function abrirDrawerAuditoriaPorId(productoId) {
  if (puedeGestionarActaFormalTomaFisica() && !verificarActaAperturada()) {
    abrirModalAperturaActa(() => {
      abrirDrawerAuditoriaPorIdDirecto(productoId);
    });
    return;
  }
  abrirDrawerAuditoriaPorIdDirecto(productoId);
}

function abrirDrawerAuditoriaPorIdDirecto(productoId) {
  const index = pzeroProductos.findIndex(p => p.producto_id === productoId);
  if (index !== -1) {
    abrirDrawerAuditoria(index);
  }
}

function abrirDrawerAuditoria(index) {
  if (index < 0 || index >= pzeroProductos.length) return;
  pzeroProductoActualIndex = index;

  const p = pzeroProductos[index];
  const drawer = document.getElementById('pzero-drawer');
  const backdrop = document.getElementById('pzero-drawer-backdrop');

  // 1. Header del Drawer
  const elIndex = document.getElementById('drawer-index-display');
  const elCod = document.getElementById('drawer-codigo');
  const elDesc = document.getElementById('drawer-descripcion');
  const elBadgeStatus = document.getElementById('drawer-badge-status');

  if (elIndex) elIndex.textContent = `Producto ${index + 1} de ${pzeroProductos.length}`;
  if (elCod) elCod.textContent = p.codigo;
  if (elDesc) elDesc.textContent = p.descripcion;

  if (elBadgeStatus) {
    if (p.auditado === 1) {
      elBadgeStatus.innerHTML = `<span style="color:#059669;">✅ Auditado y Actualizado</span>`;
    } else {
      elBadgeStatus.innerHTML = `<span style="color:#d97706;">⏳ Pendiente de Auditoría</span>`;
    }
  }

  // Ficha de Identificación y Datos Maestros ERP
  const elEditCod = document.getElementById('drawer-edit-codigo');
  const elEditDesc = document.getElementById('drawer-edit-descripcion');
  const elEditUnidad = document.getElementById('drawer-edit-unidad-medida');
  const elEditCat = document.getElementById('drawer-edit-categoria');
  const elEditAlm = document.getElementById('drawer-edit-almacen');

  if (elEditCod) elEditCod.value = p.codigo || '';
  if (elEditDesc) elEditDesc.value = p.descripcion || '';
  if (elEditUnidad) elEditUnidad.value = p.unidad_medida || 'UND';
  if (elEditCat) elEditCat.value = p.categoria || 'GENERAL';
  if (elEditAlm) elEditAlm.value = p.almacen || 'AUTOPERIQUITOS';

  // 2. Bloque A: Ajuste de Existencias Físicas (Cantidades & Estatus)
  const elStockTeorico = document.getElementById('drawer-stock-teorico');
  const elCantFisica = document.getElementById('drawer-cant-fisica');
  const elToggleInactivo = document.getElementById('drawer-toggle-inactivo');

  if (elStockTeorico) elStockTeorico.textContent = `${Number(p.stock_actual).toFixed(2)} und`;
  if (elCantFisica) {
    // Si ya tiene stock físico auditado colocarlo, de lo contrario sugerir el actual
    elCantFisica.value = (p.stock_fisico !== null && p.stock_fisico !== undefined) ? p.stock_fisico : p.stock_actual;
  }
  if (elToggleInactivo) {
    elToggleInactivo.checked = p.inactivo === 1;
  }
  const elActa = document.getElementById('drawer-acta-select');
  const actaActiva = obtenerActaActiva();
  const numActa = actaActiva?.numero || 'ACTA-INV-202610-01';
  if (elActa) {
    elActa.innerHTML = `<option value="${escapeHtml(numActa)}" selected>${escapeHtml(numActa)} (Expediente Activo en Curso)</option>`;
    elActa.value = numActa;
  }
  const elJust = document.getElementById('drawer-justificacion-detalle');
  if (elJust) elJust.value = '';
  calcularDiferenciaDrawer();

  // 3. Bloque B: Estructura de Costos (Moneda Principal: Bolívares Bs. / Fija al Cierre 31/10/2026)
  const costoBs = Number(((p.costo_s_iva_usd || 0) * pzeroTasaBcv).toFixed(2));
  const elCostoSIVABs = document.getElementById('drawer-costo-s-iva-bs');
  const drawerCostoTasa = document.getElementById('drawer-costo-tasa-bcv-val');
  if (drawerCostoTasa) drawerCostoTasa.textContent = pzeroTasaBcv.toFixed(2);
  if (elCostoSIVABs) {
    elCostoSIVABs.value = costoBs.toFixed(2);
  }
  calcularCostosDrawer('BS_S_IVA');

  // 4. Bloque C: Estructura de Precios de Venta (Moneda Principal: Bolívares Bs. / Fija al Cierre 31/10/2026)
  const precioBs = Number(((p.precio_venta_s_iva_usd || 0) * pzeroTasaBcv).toFixed(2));
  const elPrecioSIVABs = document.getElementById('drawer-precio-s-iva-bs');
  const drawerPrecioTasa = document.getElementById('drawer-precio-tasa-bcv-val');
  if (drawerPrecioTasa) drawerPrecioTasa.textContent = pzeroTasaBcv.toFixed(2);
  if (elPrecioSIVABs) {
    elPrecioSIVABs.value = precioBs.toFixed(2);
  }
  calcularPreciosDrawer('BS_S_IVA');

  // 5. Modo Solo Lectura únicamente si la Toma Física está Cerrada o el rol no tiene autorización de edición
  const canEdit = puedeEditarTomaFisica();
  const isCerrada = (state.tomaFisicaEstatus === 'CERRADA');
  const isReadOnly = isCerrada || !canEdit;

  const elAlertaCerrada = document.getElementById('drawer-alerta-toma-cerrada');
  const elAlertaConsulta = document.getElementById('drawer-alerta-modo-consulta');
  const btnGuardar = document.getElementById('btn-drawer-guardar');
  const btnGuardarSig = document.getElementById('btn-drawer-guardar-sig');

  if (elAlertaCerrada) elAlertaCerrada.style.display = isCerrada ? 'block' : 'none';
  if (elAlertaConsulta) elAlertaConsulta.style.display = (!canEdit && !isCerrada) ? 'block' : 'none';

  ['drawer-edit-codigo', 'drawer-edit-descripcion', 'drawer-edit-unidad-medida', 'drawer-edit-categoria', 'drawer-edit-almacen', 'drawer-cant-fisica', 'drawer-costo-s-iva-bs', 'drawer-precio-s-iva-bs', 'drawer-motivo-select', 'drawer-acta-select', 'drawer-justificacion-detalle'].forEach(id => {
    const el = document.getElementById(id);
    if (el) {
      if (isReadOnly) el.setAttribute('disabled', 'disabled');
      else el.removeAttribute('disabled');
    }
  });
  if (elToggleInactivo) {
    if (isReadOnly) elToggleInactivo.setAttribute('disabled', 'disabled');
    else elToggleInactivo.removeAttribute('disabled');
  }

  if (btnGuardar) {
    btnGuardar.disabled = isReadOnly;
    btnGuardar.style.display = isReadOnly ? 'none' : 'inline-block';
  }
  if (btnGuardarSig) {
    btnGuardarSig.disabled = isReadOnly;
    btnGuardarSig.style.display = isReadOnly ? 'none' : 'inline-block';
  }

  // Abrir Drawer
  if (drawer) drawer.classList.add('open');
  if (backdrop) backdrop.classList.add('active');

  // Focus en el input de cantidad física para agilidad
  setTimeout(() => {
    elCantFisica?.focus();
    elCantFisica?.select();
  }, 150);
}

function cerrarDrawerAuditoria() {
  const drawer = document.getElementById('pzero-drawer');
  const backdrop = document.getElementById('pzero-drawer-backdrop');
  if (drawer) drawer.classList.remove('open');
  if (backdrop) backdrop.classList.remove('active');
}

function navegarProductoAuditoria(delta) {
  const listaNav = (Array.isArray(pzeroFiltrados) && pzeroFiltrados.length > 0) ? pzeroFiltrados : pzeroProductos;
  const prodActual = pzeroProductos[pzeroProductoActualIndex];
  const posEnLista = prodActual ? listaNav.findIndex(item => item.producto_id === prodActual.producto_id) : -1;
  if (posEnLista !== -1) {
    const sigPos = posEnLista + delta;
    if (sigPos >= 0 && sigPos < listaNav.length) {
      const targetProd = listaNav[sigPos];
      const idxGlobal = pzeroProductos.findIndex(item => item.producto_id === targetProd.producto_id);
      if (idxGlobal !== -1) {
        abrirDrawerAuditoria(idxGlobal);
        return;
      }
    }
    showToast('Llegaste al límite de los productos filtrados.', 'info');
    return;
  }
  const nuevoIndex = pzeroProductoActualIndex + delta;
  if (nuevoIndex >= 0 && nuevoIndex < pzeroProductos.length) {
    abrirDrawerAuditoria(nuevoIndex);
  } else {
    showToast('Llegaste al límite del catálogo.', 'info');
  }
}

// Iniciar Modo Auditoría Rápida (busca el primer pendiente)
function iniciarModoAuditoriaRapida() {
  if (!puedeEditarTomaFisica()) {
    showToast('⚠️ Modo Consulta: Su perfil no tiene permisos de edición en Toma Física.', 'warning');
    return;
  }
  if (state.tomaFisicaEstatus === 'CERRADA') {
    showToast('🔒 La Toma Física está cerrada. Solicite reapertura para continuar.', 'warning');
    return;
  }
  if (puedeGestionarActaFormalTomaFisica() && !verificarActaAperturada()) {
    abrirModalAperturaActa(() => {
      iniciarModoAuditoriaRapidaDirecto();
    });
    return;
  }
  iniciarModoAuditoriaRapidaDirecto();
}

function iniciarModoAuditoriaRapidaDirecto() {
  const primerPendienteIndex = pzeroProductos.findIndex(p => p.auditado !== 1);
  if (primerPendienteIndex !== -1) {
    abrirDrawerAuditoria(primerPendienteIndex);
    showToast('⚡ Modo Auditoría Rápida activado. Edita el producto y haz clic en "Guardar y Siguiente ➔".', 'info');
  } else {
    showToast('🎉 ¡Todos los productos han sido auditados! No quedan pendientes.', 'success');
    abrirDrawerAuditoria(0);
  }
}

// Cálculos automáticos Bloque A
function calcularDiferenciaDrawer() {
  if (pzeroProductoActualIndex < 0) return;
  const p = pzeroProductos[pzeroProductoActualIndex];
  const stockTeorico = Number(p.stock_actual) || 0;
  const cantFisicaInput = document.getElementById('drawer-cant-fisica');
  const rawVal = cantFisicaInput ? parseFloat(cantFisicaInput.value) : NaN;
  const cantFisica = isNaN(rawVal) ? stockTeorico : rawVal;

  const diff = Number((cantFisica - stockTeorico).toFixed(2));
  const elDiff = document.getElementById('drawer-diff-display');
  const elInfo = document.getElementById('drawer-diff-asiento-info');
  const banner = document.getElementById('drawer-diff-banner');

  const motivoContainer = document.getElementById('drawer-motivo-container');
  const motivoIcon = document.getElementById('drawer-motivo-icon');
  const motivoTitle = document.getElementById('drawer-motivo-title');
  const motivoSelect = document.getElementById('drawer-motivo-select');
  const motivoTag = document.getElementById('drawer-motivo-tag');

  if (diff > 0) {
    if (elDiff) elDiff.innerHTML = `<span style="color:#15803d; font-weight:800;">+${diff.toFixed(2)} und (Sobrante Físico)</span>`;
    if (elInfo) elInfo.innerHTML = `<span style="color:#15803d;">Genera Asiento: <strong>Entrada por Ajuste de Inventario</strong> (Kardex Octubre)</span>`;
    if (banner) {
      banner.style.background = '#f0fdf4';
      banner.style.borderColor = '#bbf7d0';
    }
    if (motivoContainer) {
      motivoContainer.style.display = 'block';
      motivoContainer.style.background = '#f0fdf4';
      motivoContainer.style.borderColor = '#86efac';
      if (motivoIcon) motivoIcon.textContent = '📈';
      if (motivoTitle) motivoTitle.textContent = 'Causa Legal de Incorporación / Entrada (Art. 177 RISLR) *:';
      if (motivoTag) {
        motivoTag.style.background = '#dcfce7';
        motivoTag.style.color = '#15803d';
        motivoTag.textContent = 'ENTRADA REQUERIDA';
      }
      if (motivoSelect && !motivoSelect.dataset.tipo || motivoSelect.dataset.tipo !== 'POSITIVO') {
        motivoSelect.dataset.tipo = 'POSITIVO';
        motivoSelect.innerHTML = `
          <option value="SOBRANTE_AUDITORIA">🔍 Sobrante Físico en Almacén (Toma Física)</option>
          <option value="OMISION_COMPRA">📥 Omisión Histórica de Factura de Compra</option>
          <option value="ERROR_CONTEO_PREVIO">✏️ Corrección de Conteo Administrativo Anterior</option>
          <option value="DEVOLUCION_CLIENTE">🔄 Reingreso por Garantía / Devolución</option>
          <option value="RECLASIFICACION_CODIGO">🏷️ Corrección por Reclasificación de Código</option>
          <option value="OTRO">📋 Otro Motivo Justificado (Indicar en Detalle)</option>
        `;
      }
    }
  } else if (diff < 0) {
    if (elDiff) elDiff.innerHTML = `<span style="color:#b91c1c; font-weight:800;">${diff.toFixed(2)} und (Faltante / Merma)</span>`;
    if (elInfo) elInfo.innerHTML = `<span style="color:#b91c1c;">Genera Asiento: <strong>Salida por Ajuste de Inventario</strong> (Kardex Octubre)</span>`;
    if (banner) {
      banner.style.background = '#fef2f2';
      banner.style.borderColor = '#fecaca';
    }
    if (motivoContainer) {
      motivoContainer.style.display = 'block';
      motivoContainer.style.background = '#fffdfd';
      motivoContainer.style.borderColor = '#fca5a5';
      if (motivoIcon) motivoIcon.textContent = '📉';
      if (motivoTitle) motivoTitle.textContent = 'Causa Legal de Desincorporación / Salida (Art. 177 RISLR) *:';
      if (motivoTag) {
        motivoTag.style.background = '#fee2e2';
        motivoTag.style.color = '#991b1b';
        motivoTag.textContent = 'SALIDA REQUERIDA';
      }
      if (motivoSelect && !motivoSelect.dataset.tipo || motivoSelect.dataset.tipo !== 'NEGATIVO') {
        motivoSelect.dataset.tipo = 'NEGATIVO';
        motivoSelect.innerHTML = `
          <option value="MERCANCIA_DANADA">💥 Mercancía Dañada / Deterioro / Avería (Acta Interna)</option>
          <option value="MERMA_OPERATIVA">📉 Merma / Desgaste Operativo Normal</option>
          <option value="OBSOLESCENCIA">📦 Obsolescencia / Repuesto Descontinuado</option>
          <option value="EXTRAVIO_FALTANTE" selected>🔍 Faltante en Toma Física (Auditoría de Almacén)</option>
          <option value="ERROR_CONTEO_PREVIO">✏️ Corrección de Conteo Administrativo Anterior</option>
          <option value="RETIRO_AUTOCONSUMO">👤 Retiro de Socios / Autoconsumo (Art. 4 LIVA)</option>
          <option value="OTRO">📋 Otro Motivo Justificado (Indicar en Detalle)</option>
        `;
      }
    }
  } else {
    if (elDiff) elDiff.innerHTML = `<span style="color:#64748b;">0.00 und (Existencia Cuadrada)</span>`;
    if (elInfo) elInfo.innerHTML = `<span style="color:#64748b;">Sin ajuste de Kardex requerido</span>`;
    if (banner) {
      banner.style.background = '#f8fafc';
      banner.style.borderColor = '#e2e8f0';
    }
    if (motivoContainer) {
      motivoContainer.style.display = 'none';
    }
    if (motivoSelect) {
      delete motivoSelect.dataset.tipo;
    }
  }
}

// Cálculos automáticos Bloque B: Costos (Moneda Principal: Bolívares Bs.)
function calcularCostosDrawer(origen) {
  const elSIVABs = document.getElementById('drawer-costo-s-iva-bs');
  const elIVABs = document.getElementById('drawer-costo-iva-bs');
  const elTotalBs = document.getElementById('drawer-costo-total-bs');

  const refSIVAUsd = document.getElementById('drawer-costo-s-iva-usd-ref');
  const refIVAUsd = document.getElementById('drawer-costo-iva-usd-ref');
  const refTotalUsd = document.getElementById('drawer-costo-total-usd-ref');

  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;

  let sIVABs = parseFloat(elSIVABs?.value || 0);
  let totalBs = parseFloat(elTotalBs?.value || 0);

  if (origen === 'BS_TOTAL') {
    sIVABs = Number((totalBs / 1.16).toFixed(2));
    if (elSIVABs) elSIVABs.value = sIVABs.toFixed(2);
  }

  const ivaBs = Number((sIVABs * 0.16).toFixed(2));
  totalBs = Number((sIVABs + ivaBs).toFixed(2));

  if (elIVABs) elIVABs.value = ivaBs.toFixed(2);
  if (origen !== 'BS_TOTAL' && elTotalBs) elTotalBs.value = totalBs.toFixed(2);

  // Equivalencias en Dólares ($ USD) calculadas según Tasa BCV
  const sIVAUsd = Number((sIVABs / tasa).toFixed(2));
  const ivaUsd = Number((ivaBs / tasa).toFixed(2));
  const totalUsd = Number((totalBs / tasa).toFixed(2));

  if (refSIVAUsd) refSIVAUsd.textContent = `Ref: $${fmtUsd(sIVAUsd)} USD`;
  if (refIVAUsd) refIVAUsd.textContent = `Ref: $${fmtUsd(ivaUsd)} USD`;
  if (refTotalUsd) refTotalUsd.textContent = `Ref: $${fmtUsd(totalUsd)} USD`;

  calcularMargenDrawer();
}

// Cálculos automáticos Bloque C: Precios de Venta (Moneda Principal: Bolívares Bs.)
function calcularPreciosDrawer(origen) {
  const elSIVABs = document.getElementById('drawer-precio-s-iva-bs');
  const elIVABs = document.getElementById('drawer-precio-iva-bs');
  const elTotalBs = document.getElementById('drawer-precio-total-bs');

  const refSIVAUsd = document.getElementById('drawer-precio-s-iva-usd-ref');
  const refIVAUsd = document.getElementById('drawer-precio-iva-usd-ref');
  const refTotalUsd = document.getElementById('drawer-precio-total-usd-ref');

  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;

  let sIVABs = parseFloat(elSIVABs?.value || 0);
  let totalBs = parseFloat(elTotalBs?.value || 0);

  if (origen === 'BS_TOTAL') {
    sIVABs = Number((totalBs / 1.16).toFixed(2));
    if (elSIVABs) elSIVABs.value = sIVABs.toFixed(2);
  }

  const ivaBs = Number((sIVABs * 0.16).toFixed(2));
  totalBs = Number((sIVABs + ivaBs).toFixed(2));

  if (elIVABs) elIVABs.value = ivaBs.toFixed(2);
  if (origen !== 'BS_TOTAL' && elTotalBs) elTotalBs.value = totalBs.toFixed(2);

  // Equivalencias en Dólares ($ USD) calculadas según Tasa BCV
  const sIVAUsd = Number((sIVABs / tasa).toFixed(2));
  const ivaUsd = Number((ivaBs / tasa).toFixed(2));
  const totalUsd = Number((totalBs / tasa).toFixed(2));

  if (refSIVAUsd) refSIVAUsd.textContent = `Ref: $${fmtUsd(sIVAUsd)} USD`;
  if (refIVAUsd) refIVAUsd.textContent = `Ref: $${fmtUsd(ivaUsd)} USD`;
  if (refTotalUsd) refTotalUsd.textContent = `Ref: $${fmtUsd(totalUsd)} USD`;

  calcularMargenDrawer();
}

// Indicador de Margen Comercial de Ganancia (Doble Expresión Bs. + USD)
function calcularMargenDrawer() {
  const costoBs = parseFloat(document.getElementById('drawer-costo-s-iva-bs')?.value || 0);
  const precioBs = parseFloat(document.getElementById('drawer-precio-s-iva-bs')?.value || 0);
  const elMargen = document.getElementById('drawer-margen-display');
  if (!elMargen) return;

  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;

  if (precioBs > 0) {
    const utilidadBs = Number((precioBs - costoBs).toFixed(2));
    const utilidadUsd = Number((utilidadBs / tasa).toFixed(2));
    const margenPct = Number(((utilidadBs / precioBs) * 100).toFixed(1));

    const color = margenPct >= 20 ? '#15803d' : (margenPct > 0 ? '#b45309' : '#b91c1c');
    elMargen.style.color = color;
    elMargen.textContent = `Margen: ${margenPct > 0 ? '+' : ''}${margenPct}% (Utilidad: Bs. ${fmtBs(utilidadBs)} • Ref: $${fmtUsd(utilidadUsd)} USD)`;
  } else {
    elMargen.textContent = `Margen: 0.0% (Sin precio de venta definido)`;
    elMargen.style.color = '#64748b';
  }
}

function onToggleInactivoDrawer(el) {
  if (el.checked) {
    showToast('El producto será marcado como INACTIVO en el catálogo (se conserva su historial de movimientos).', 'info');
  }
}

// Guardar producto auditado (Bloques A, B y C)
async function guardarProductoAuditoria(avanzarSiguiente = false) {
  if (!puedeEditarTomaFisica()) {
    showToast('⚠️ Modo Consulta: Su perfil no está autorizado para asentar ajustes físicos de stock.', 'warning');
    return;
  }
  if (state.tomaFisicaEstatus === 'CERRADA') {
    showToast('🔒 La Toma Física del período está CERRADA. Reabra el expediente con autorización para modificar cantidades.', 'warning');
    return;
  }
  if (pzeroProductoActualIndex < 0) return;
  const p = pzeroProductos[pzeroProductoActualIndex];

  const nuevoCodigo = document.getElementById('drawer-edit-codigo')?.value?.trim().toUpperCase();
  const nuevaDesc = document.getElementById('drawer-edit-descripcion')?.value?.trim();
  const nuevaUnidad = document.getElementById('drawer-edit-unidad-medida')?.value?.trim();
  const nuevaCat = document.getElementById('drawer-edit-categoria')?.value?.trim();
  const nuevoAlm = document.getElementById('drawer-edit-almacen')?.value?.trim();

  if (!nuevoCodigo) {
    showToast('El Código del repuesto es obligatorio.', 'warning');
    document.getElementById('drawer-edit-codigo')?.focus();
    return;
  }
  const codDuplicado = pzeroProductos.some(other => other.producto_id !== p.producto_id && String(other.codigo || '').toUpperCase() === nuevoCodigo);
  if (codDuplicado) {
    showToast(`El código "${nuevoCodigo}" ya pertenece a otro artículo del catálogo.`, 'error');
    document.getElementById('drawer-edit-codigo')?.focus();
    return;
  }
  if (!nuevaDesc) {
    showToast('El Nombre / Descripción del repuesto no puede estar vacío.', 'warning');
    document.getElementById('drawer-edit-descripcion')?.focus();
    return;
  }

  const cantFisica = parseFloat(document.getElementById('drawer-cant-fisica')?.value);
  const costoSIVABs = parseFloat(document.getElementById('drawer-costo-s-iva-bs')?.value);
  const precioSIVABs = parseFloat(document.getElementById('drawer-precio-s-iva-bs')?.value);
  const inactivo = document.getElementById('drawer-toggle-inactivo')?.checked ? 1 : 0;
  const fecha = document.getElementById('drawer-fecha-asiento')?.value || '2026-10-31';

  const motivoAjuste = document.getElementById('drawer-motivo-select')?.value || '';
  const actaVinculada = document.getElementById('drawer-acta-select')?.value || 'ACTA-INV-202610-01';
  const justificacionDetalle = document.getElementById('drawer-justificacion-detalle')?.value?.trim() || '';

  if (isNaN(cantFisica) || cantFisica < 0) {
    showToast('Por favor introduce una Cantidad Física Real válida.', 'warning');
    document.getElementById('drawer-cant-fisica')?.focus();
    return;
  }
  const diffLocal = Number((cantFisica - Number(p.stock_actual || 0)).toFixed(2));
  if (diffLocal !== 0 && motivoAjuste === 'OTRO' && !justificacionDetalle) {
    showToast('Especifique la justificación física del ajuste cuando selecciona "Otro Motivo".', 'warning');
    document.getElementById('drawer-justificacion-detalle')?.focus();
    return;
  }

  const btnGuardar = document.getElementById('btn-drawer-guardar');
  const btnGuardarSig = document.getElementById('btn-drawer-guardar-sig');
  if (btnGuardar) btnGuardar.disabled = true;
  if (btnGuardarSig) btnGuardarSig.disabled = true;

  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;
  const costoSIVAUsd = !isNaN(costoSIVABs) ? Number((costoSIVABs / tasa).toFixed(2)) : p.costo_s_iva_usd;
  const precioSIVAUsd = !isNaN(precioSIVABs) ? Number((precioSIVABs / tasa).toFixed(2)) : p.precio_venta_s_iva_usd;

  try {
    const res = await fetchConReintento(`/api/auditoria/actualizar-producto/${p.producto_id}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        codigo: nuevoCodigo || p.codigo,
        descripcion: nuevaDesc || p.descripcion,
        unidad_medida: nuevaUnidad || p.unidad_medida || 'UND',
        categoria: nuevaCat || p.categoria,
        almacen: nuevoAlm || p.almacen,
        cantidad_fisica_real: cantFisica,
        costo_s_iva_bs: isNaN(costoSIVABs) ? null : costoSIVABs,
        precio_venta_s_iva_bs: isNaN(precioSIVABs) ? null : precioSIVABs,
        costo_s_iva_usd: costoSIVAUsd,
        precio_venta_s_iva_usd: precioSIVAUsd,
        inactivo,
        auditado: 1,
        fecha,
        tasa_bcv: tasa,
        usuario: state.currentUser?.usuario || 'ADMIN_DG67',
        observaciones: `Toma física código [${nuevoCodigo || p.codigo}] - Octubre 2026 (${actaVinculada})`,
        motivo_ajuste: motivoAjuste,
        justificacion_detalle: justificacionDetalle,
        acta_vinculada: actaVinculada
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al guardar la auditoría');

    const codActualizado = data.producto_actualizado?.codigo || nuevoCodigo || p.codigo;
    showToast(`✅ [${codActualizado}] auditado y actualizado con éxito.`, 'success');

    // Actualizar producto en el estado local de Toma Física
    p.codigo = codActualizado;
    p.descripcion = data.producto_actualizado?.descripcion ?? (nuevaDesc || p.descripcion);
    p.unidad_medida = data.producto_actualizado?.unidad_medida ?? (nuevaUnidad || p.unidad_medida);
    p.categoria = data.producto_actualizado?.categoria ?? (nuevaCat || p.categoria);
    p.almacen = data.producto_actualizado?.almacen ?? (nuevoAlm || p.almacen);
    p.stock_actual = data.producto_actualizado?.stock_actual ?? cantFisica;
    p.stock_fisico = cantFisica;
    p.diferencia = data.producto_actualizado?.diferencia ?? 0;
    p.costo_s_iva_usd = data.producto_actualizado?.costo_s_iva_usd ?? costoSIVAUsd;
    p.precio_venta_s_iva_usd = data.producto_actualizado?.precio_venta_s_iva_usd ?? precioSIVAUsd;
    p.auditado = 1;
    p.inactivo = inactivo;
    ensureCatalogProducts(true);

    // Actualizar header del drawer
    const elCod = document.getElementById('drawer-codigo');
    const elDesc = document.getElementById('drawer-descripcion');
    if (elCod) elCod.textContent = p.codigo;
    if (elDesc) elDesc.textContent = p.descripcion;

    // Actualizar métricas globales de auditoría
    actualizarMetricasAuditoria(data.estadisticas);
    poblarFiltrosAuditoria();

    // Refrescar fila en la tabla de auditoría en vivo
    filtrarAuditoriaEnVivo();

    if (avanzarSiguiente) {
      navegarProductoAuditoria(1);
    } else {
      cerrarDrawerAuditoria();
    }
  } catch (error) {
    console.error('Error guardando producto:', error);
    showToast(error.message, 'error');
  } finally {
    if (btnGuardar) btnGuardar.disabled = false;
    if (btnGuardarSig) btnGuardarSig.disabled = false;
  }
}

// Toggle directo de checkbox en la tabla
async function toggleAuditadoDirecto(productoId, event) {
  if (!puedeEditarTomaFisica()) {
    showToast('⚠️ Modo Consulta: Su perfil no está autorizado para modificar el estado de Toma Física.', 'warning');
    return;
  }
  if (state.tomaFisicaEstatus === 'CERRADA') {
    showToast('🔒 La Toma Física del período está CERRADA y sellada formalmente.', 'warning');
    return;
  }
  const p = pzeroProductos.find(item => item.producto_id === productoId);
  if (!p) return;

  const nuevoEstado = p.auditado === 1 ? 0 : 1;
  const btn = event?.currentTarget;
  if (btn) btn.disabled = true;

  try {
    const res = await fetch(`/api/auditoria/toggle-auditado/${productoId}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auditado: nuevoEstado })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al cambiar estado');

    p.auditado = nuevoEstado;
    actualizarMetricasAuditoria(data.estadisticas);
    filtrarAuditoriaEnVivo();

    showToast(`[${p.codigo}] marcado como ${nuevoEstado === 1 ? 'Auditado ✅' : 'Pendiente ⏳'}`, 'info');
  } catch (err) {
    console.error('Error toggling auditado:', err);
    showToast(err.message, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// Fase 1: Descargar Matriz Oficial de 15 Columnas (.XLSX) como respaldo
async function descargarMatrizAuditoria() {
  try {
    showToast('Generando matriz de productos para auditoría física...', 'info');
    const res = await fetch('/api/auditoria/matriz');
    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      throw new Error(errData.error || 'Error al obtener matriz de auditoría del servidor');
    }
    const matriz = await res.json();
    if (!Array.isArray(matriz) || matriz.length === 0) {
      throw new Error('No se encontraron productos en el maestro de inventario.');
    }

    if (typeof XLSX === 'undefined') {
      throw new Error('La librería SheetJS (XLSX) no está disponible en este momento.');
    }

    const headers = [
      'Código de Producto', 'Descripción', 'Unidad de Medida', 'Almacén', 'Categoría',
      'Stock Actual', 'Costo Histórico S/IVA', 'IVA', 'Total Costo',
      'Precio de Venta S/IVA', 'IVA Venta', 'Precio Total',
      'CANTIDAD FÍSICA REAL', 'COSTO ACTUALIZADO S/IVA', 'ESTATUS'
    ];

    const dataRows = matriz.map(r => [
      r.codigo, r.descripcion, r.unidad_medida, r.almacen, r.categoria,
      r.stock_actual, r.costo_historico_s_iva, r.iva_costo, r.total_costo,
      r.precio_venta_s_iva, r.iva_venta, r.precio_total,
      '', '', r.estatus
    ]);

    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!cols'] = [
      { wch: 16 }, { wch: 45 }, { wch: 12 }, { wch: 18 }, { wch: 20 },
      { wch: 14 }, { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 18 },
      { wch: 12 }, { wch: 14 }, { wch: 24 }, { wch: 26 }, { wch: 16 }
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'TOMA_FISICA_DG67');

    const fileName = `TOMA_FISICA_INVENTARIO_DG67_${getHoyLocalISO()}.xlsx`;
    exportarWorkbookSeguro(wb, fileName);
    showToast(`Matriz exportada exitosamente (${matriz.length} productos).`, 'success');
  } catch (err) {
    console.error('Error en descargarMatrizAuditoria:', err);
    showToast(err.message, 'error');
  }
}

// ==========================================================================
// CIERRE Y BLOQUEO DE DECLARACIÓN FORMA 30 Y LIBROS FISCALES
// ==========================================================================

async function cerrarDeclaracionPeriodo(periodoParam) {
  const periodo = periodoParam || document.getElementById('decl-periodo-select')?.value || getPeriodoActivoFiscal();

  const confirmMsg = `¿Está seguro de finalizar y cerrar formalmente la Declaración Forma 30 de ${periodo} ante el SENIAT?\n\nAl marcar como DECLARADO:\n1. Los Libros de Compras y Ventas de ${periodo} quedarán cerrados y bloqueados en modo de sólo lectura.\n2. Los montos de la Forma 30 quedarán consolidados permanentemente.`;

  if (!confirm(confirmMsg)) return;

  try {
    showToast(`Finalizando y cerrando período fiscal ${periodo}...`, 'info');
    const res = await fetch(`/api/fiscal/declaraciones/${periodo}/estatus`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estatus: 'DECLARADO' })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al cerrar declaración');

    showToast(`✅ Período fiscal ${periodo} cerrado formalmente. Libros protegidos contra modificaciones.`, 'success');

    // Actualizar cache y recargar vistas
    await Promise.all([
      window.CalendarioFiscal ? window.CalendarioFiscal.cargarDesdeAPI() : Promise.resolve(),
      loadDeclaracionDetalle(),
      loadLibroCompras(),
      loadLibroVentas()
    ]);
  } catch (err) {
    console.error('Error cerrando declaración:', err);
    showToast(err.message, 'error');
  }
}

async function reabrirDeclaracionPeriodo(periodoParam) {
  const periodo = periodoParam || document.getElementById('decl-periodo-select')?.value || getPeriodoActivoFiscal();

  const confirmMsg = `¿Desea reabrir excepcionalmente el período fiscal ${periodo} para aplicar una rectificativa fiscal o corrección de comprobantes?`;
  if (!confirm(confirmMsg)) return;

  try {
    showToast(`Reabriendo período fiscal ${periodo}...`, 'info');
    const res = await fetch(`/api/fiscal/declaraciones/${periodo}/estatus`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estatus: 'EN_PROCESO' })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al reabrir declaración');

    showToast(`🔓 Período fiscal ${periodo} reabierto en estado EN PROCESO.`, 'info');

    await Promise.all([
      window.CalendarioFiscal ? window.CalendarioFiscal.cargarDesdeAPI() : Promise.resolve(),
      loadDeclaracionDetalle(),
      loadLibroCompras(),
      loadLibroVentas()
    ]);
  } catch (err) {
    console.error('Error reabriendo declaración:', err);
    showToast(err.message, 'error');
  }
}

window.cerrarDeclaracionPeriodo = cerrarDeclaracionPeriodo;
window.reabrirDeclaracionPeriodo = reabrirDeclaracionPeriodo;

// ==========================================================================
// ACTA OFICIAL DE CONSTATACIÓN FÍSICA Y AJUSTE DE INVENTARIO (Art. 177 RISLR)
// ==========================================================================

async function abrirModalActaOficial() {
  state.actaRevisada = true;
  try { localStorage.setItem('dg67_acta_revisada_202610', 'true'); } catch (e) {}
  if (typeof actualizarChecklistFasesTomaFisica === 'function') actualizarChecklistFasesTomaFisica();

  openModal('modal-acta-oficial');

  const tbody = document.getElementById('acta-tbody-items');
  if (tbody) tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:20px; color:#64748b;">Generando Acta Oficial y calculando diferencias de inventario...</td></tr>`;

  try {
    const res = await fetch('/api/auditoria/acta-oficial?periodo=2026-10');
    const data = await res.json();
    if (!res.ok || !data.success) {
      throw new Error(data.error || 'Error al obtener datos del Acta Oficial');
    }

    const { empresa, resumen, items, acta_numero, fecha_acta, tasa_bcv } = data;
    const actaActiva = (typeof obtenerActaActiva === 'function') ? obtenerActaActiva() : null;
    const actaNumFinal = actaActiva?.numero || acta_numero;
    const actaFechaFinal = actaActiva?.fecha || fecha_acta || getHoyLocalISO();
    const actaAlmacenFinal = actaActiva?.almacen || `Almacén Principal DG 67 (Tienda y Depósito)`;

    // Formateo local del texto de fecha sin hardcoding de mes/año
    let textoFechaActa = actaFechaFinal;
    const mFec = String(actaFechaFinal).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (mFec) {
      const mesesNom = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
      const nomMes = mesesNom[Math.max(0, Math.min(11, parseInt(mFec[2], 10) - 1))];
      textoFechaActa = `${parseInt(mFec[3], 10)} días del mes de ${nomMes} de ${mFec[1]}`;
    }

    // Poblar Encabezado
    if (document.getElementById('acta-numero')) document.getElementById('acta-numero').textContent = actaNumFinal;
    if (document.getElementById('acta-fecha')) document.getElementById('acta-fecha').textContent = actaFechaFinal;
    if (document.getElementById('acta-fecha-texto')) document.getElementById('acta-fecha-texto').textContent = textoFechaActa;
    if (document.getElementById('acta-almacen')) document.getElementById('acta-almacen').textContent = actaAlmacenFinal;
    if (document.getElementById('acta-tasa-bcv')) document.getElementById('acta-tasa-bcv').textContent = `Bs. ${fmtBs(tasa_bcv)} / USD`;

    const selloCierre = document.getElementById('acta-sello-cierre-oficial');
    if (selloCierre) {
      if (state.tomaFisicaEstatus === 'CERRADA') {
        selloCierre.style.display = 'block';
        selloCierre.innerHTML = `
          <div style="font-size: 1.05rem; font-weight: 900; letter-spacing: 0.04em;">🔒 EXPEDIENTE OFICIAL SELLADO Y CONCILIADO</div>
          <div style="font-size: 0.75rem; font-weight: 700; margin-top: 2px;">TOMA FÍSICA CERTIFICADA • ART. 177 RISLR • SENIAT</div>
          <div style="font-size: 0.70rem; color: #78350f; margin-top: 3px;">
            Fecha de Cierre: <strong>${(parseFechaLocalSegura(state.tomaFisicaInfo?.fecha_cierre) || new Date()).toLocaleString('es-VE')}</strong> • 
            Responsable Cierre: <strong>${state.tomaFisicaInfo?.usuario_cierre || 'ADMIN_DG67'}</strong>
          </div>
        `;
      } else {
        selloCierre.style.display = 'none';
      }
    }

    if (empresa) {
      if (document.getElementById('acta-empresa-nombre')) document.getElementById('acta-empresa-nombre').textContent = empresa.razon_social || 'INVERSIONES DG 67, C.A.';
      if (document.getElementById('acta-empresa-rif')) document.getElementById('acta-empresa-rif').textContent = `RIF: ${empresa.rif || 'J-50700865-7'}`;
      if (document.getElementById('acta-empresa-dir')) document.getElementById('acta-empresa-dir').textContent = empresa.direccion_fiscal || 'San Agustín del Norte, Caracas D.C.';
    }

    // Poblar Resumen Cuantitativo Bimonetario
    if (document.getElementById('acta-res-auditados')) document.getElementById('acta-res-auditados').textContent = resumen.total_productos_auditados;
    if (document.getElementById('acta-res-con-dif')) document.getElementById('acta-res-con-dif').textContent = `${resumen.total_items_ajustados} con diferencias`;

    if (document.getElementById('acta-res-bajas-qty')) document.getElementById('acta-res-bajas-qty').textContent = `${Number(resumen.total_bajas_unidades).toFixed(2)} und`;
    if (document.getElementById('acta-res-bajas-bs')) document.getElementById('acta-res-bajas-bs').textContent = `Bs. ${fmtBs(resumen.total_bajas_bs)} ($${fmtUsd(resumen.total_bajas_usd)} USD)`;

    if (document.getElementById('acta-res-altas-qty')) document.getElementById('acta-res-altas-qty').textContent = `${Number(resumen.total_altas_unidades).toFixed(2)} und`;
    if (document.getElementById('acta-res-altas-bs')) document.getElementById('acta-res-altas-bs').textContent = `Bs. ${fmtBs(resumen.total_altas_bs)} ($${fmtUsd(resumen.total_altas_usd)} USD)`;

    if (document.getElementById('acta-res-neto-bs')) document.getElementById('acta-res-neto-bs').textContent = `Bs. ${fmtBs(resumen.impacto_neto_bs)}`;
    if (document.getElementById('acta-res-neto-usd')) document.getElementById('acta-res-neto-usd').textContent = `$${fmtUsd(resumen.impacto_neto_usd)} USD`;

    if (document.getElementById('acta-tabla-total-items')) {
      document.getElementById('acta-tabla-total-items').textContent = `${items.length} ítems con ajuste de stock`;
    }

    // Nombres legibles de causas legales
    const causasLegalesDict = {
      'MERCANCIA_DANADA': '💥 Mercancía Dañada / Deterioro / Avería',
      'MERMA_OPERATIVA': '📉 Merma / Desgaste Operativo Normal',
      'OBSOLESCENCIA': '📦 Obsolescencia / Repuesto Descontinuado',
      'EXTRAVIO_FALTANTE': '🔍 Faltante en Toma Física (Auditoría)',
      'SOBRANTE_AUDITORIA': '🔍 Sobrante Físico en Almacén',
      'OMISION_COMPRA': '📥 Omisión Histórica de Factura Compra',
      'ERROR_CONTEO_PREVIO': '✏️ Corrección de Conteo Administrativo',
      'RETIRO_AUTOCONSUMO': '👤 Retiro / Autoconsumo (Art. 4 LIVA)',
      'DEVOLUCION_CLIENTE': '🔄 Reingreso por Garantía / Devolución'
    };

    // Renderizar Tabla
    if (!items || items.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:18px; color:#166534; font-weight:700;">✅ No existen diferencias de inventario pendientes de ajuste. Existencias teóricas y físicas cuadradas al 100%.</td></tr>`;
    } else {
      tbody.innerHTML = items.map((it, idx) => {
        const isBaja = it.diferencia < 0;
        const diffColor = isBaja ? '#b91c1c' : '#15803d';
        const diffSign = it.diferencia > 0 ? `+${it.diferencia.toFixed(2)}` : `${it.diferencia.toFixed(2)}`;
        const causaLabel = causasLegalesDict[it.causa_legal] || it.causa_legal || 'Ajuste de Existencias';

        return `
          <tr style="border-bottom: 1px solid #e2e8f0; ${idx % 2 === 0 ? 'background:#fcfcfc;' : 'background:#ffffff;'}">
            <td style="padding: 6px 8px; font-family: monospace; font-weight: 700; color: #0B2447;">${it.codigo}</td>
            <td style="padding: 6px 8px;">
              <strong style="color: #1e293b;">${it.descripcion}</strong>
              ${it.observaciones ? `<div style="font-size: 0.68rem; color: #64748b;">${it.observaciones}</div>` : ''}
            </td>
            <td style="padding: 6px 8px; text-align: center; font-weight: 800; font-family: monospace; color: ${diffColor};">
              ${diffSign}
            </td>
            <td style="padding: 6px 8px; font-size: 0.72rem; color: #475569;">
              ${causaLabel}
            </td>
            <td style="padding: 6px 8px; text-align: right; font-family: monospace;">
              <div>Bs. ${fmtBs(it.costo_unitario_bs)}</div>
              <div style="font-size: 0.65rem; color: #64748b;">($${fmtUsd(it.costo_unitario_usd)})</div>
            </td>
            <td style="padding: 6px 8px; text-align: right; font-family: monospace; font-weight: 700; color: ${diffColor};">
              <div>Bs. ${fmtBs(it.total_bs)}</div>
              <div style="font-size: 0.68rem; color: #0369a1;">($${fmtUsd(it.total_usd)} USD)</div>
            </td>
          </tr>
        `;
      }).join('');
    }

  } catch (error) {
    console.error('Error cargando acta:', error);
    tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:16px; color:#b91c1c;">Error generando el Acta Oficial: ${error.message}</td></tr>`;
    showToast(error.message, 'error');
  }
}

function imprimirActaOficial() {
  state.actaRevisada = true;
  try { localStorage.setItem('dg67_acta_revisada_202610', 'true'); } catch (e) {}
  if (typeof actualizarChecklistFasesTomaFisica === 'function') actualizarChecklistFasesTomaFisica();

  const printArea = document.getElementById('print-area-acta-oficial');
  if (!printArea) return;

  const printWindow = window.open('', '_blank');
  if (!printWindow) {
    if (typeof showToast === 'function') {
      showToast('Permita las ventanas emergentes en su navegador para imprimir el Acta Oficial.', 'warning');
    }
    return;
  }
  printWindow.document.write(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <title>Acta Oficial de Constatación Física y Ajuste de Inventario - DG67</title>
      <style>
        @page { size: letter portrait; margin: 10mm; }
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; margin: 20px; font-size: 11px; color: #1e293b; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        table { width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
        th { background: #0B2447; color: #ffffff; }
        .text-right { text-align: right; }
        .text-center { text-align: center; }
        @media print {
          body { margin: 0; padding: 4px; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
          .no-print { display: none !important; }
        }
      </style>
    </head>
    <body>
      ${printArea.innerHTML}
      <script>
        window.addEventListener('load', function() {
          setTimeout(function() { window.focus(); window.print(); }, 180);
        });
      <\/script>
    </body>
    </html>
  `);
  printWindow.document.close();
}

window.abrirModalActaOficial = abrirModalActaOficial;
window.imprimirActaOficial = imprimirActaOficial;
window.abrirModalCierreTomaFisica = abrirModalCierreTomaFisica;
window.confirmarCierreTomaFisica = confirmarCierreTomaFisica;
window.reabrirTomaFisicaPeriodo = reabrirTomaFisicaPeriodo;
window.cargarEstatusTomaFisica = cargarEstatusTomaFisica;
window.continuarSesionInactividad = continuarSesionInactividad;
window.cerrarSesionPorInactividad = cerrarSesionPorInactividad;
window.cargarHistoricoTasasModal = cargarHistoricoTasasModal;
window.renderHistoricoTasasModal = renderHistoricoTasasModal;

// ----------------------------------------------------------------------------
// MODAL: CREAR NUEVO PRODUCTO EN TOMA FÍSICA (ALTA DE ARTÍCULO)
// ----------------------------------------------------------------------------

function abrirModalCrearProductoTomaFisica() {
  if (!puedeEditarTomaFisica()) {
    showToast('⚠️ Modo Consulta: Su perfil no está autorizado para incorporar nuevos artículos al catálogo.', 'warning');
    return;
  }
  if (state.tomaFisicaEstatus === 'CERRADA') {
    showToast('🔒 La Toma Física está formalmente CERRADA y sellada. Reabra el expediente para incorporar nuevos ítems.', 'warning');
    return;
  }

  // Reset form
  const form = document.getElementById('form-crear-producto-toma-fisica');
  if (form) form.reset();

  const tasaSpan = document.getElementById('modal-nuevo-prod-tasa-bcv');
  if (tasaSpan) tasaSpan.textContent = pzeroTasaBcv.toFixed(2);

  const elStock = document.getElementById('nuevo-prod-stock-fisico');
  if (elStock) elStock.value = '1';

  const elUnidad = document.getElementById('nuevo-prod-unidad');
  if (elUnidad) elUnidad.value = 'UND';

  const elAlm = document.getElementById('nuevo-prod-almacen');
  if (elAlm) elAlm.value = 'AUTOPERIQUITOS';

  const elCat = document.getElementById('nuevo-prod-categoria');
  if (elCat) elCat.value = '';

  const elError = document.getElementById('nuevo-prod-codigo-error');
  if (elError) elError.style.display = 'none';

  // Recalcular costos y precios a 0 inicialmente
  calcularCostosNuevoProd('BS');
  calcularPreciosNuevoProd('BS');

  const modal = document.getElementById('modal-crear-producto-toma-fisica');
  if (modal) {
    modal.style.display = 'flex';
  }

  setTimeout(() => {
    document.getElementById('nuevo-prod-codigo')?.focus();
  }, 150);
}

function calcularCostosNuevoProd(origen = 'BS') {
  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;
  const costoBsInput = document.getElementById('nuevo-prod-costo-bs');
  const refUsd = document.getElementById('nuevo-prod-costo-usd-ref');
  const totalDisplay = document.getElementById('nuevo-prod-costo-total-bs-display');

  const costoBs = parseFloat(costoBsInput?.value || 0);
  const costoUsd = Number((costoBs / tasa).toFixed(2));
  const totalBs = Number((costoBs * 1.16).toFixed(2));

  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (refUsd) refUsd.textContent = `Ref: $${fmtUsd(costoUsd)} USD`;
  if (totalDisplay) totalDisplay.textContent = `Bs. ${fmtBs(totalBs)}`;

  // Sugerir precio de venta con +30% si el precio actual está en 0
  const precioInput = document.getElementById('nuevo-prod-precio-bs');
  if (precioInput && (!precioInput.value || parseFloat(precioInput.value) === 0) && costoBs > 0) {
    const precioSugerido = Number((costoBs * 1.30).toFixed(2));
    precioInput.value = precioSugerido.toFixed(2);
    calcularPreciosNuevoProd('BS');
  }

  calcularMargenNuevoProd();
}

function calcularPreciosNuevoProd(origen = 'BS') {
  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;
  const precioBsInput = document.getElementById('nuevo-prod-precio-bs');
  const refUsd = document.getElementById('nuevo-prod-precio-usd-ref');
  const totalDisplay = document.getElementById('nuevo-prod-precio-total-bs-display');

  const precioBs = parseFloat(precioBsInput?.value || 0);
  const precioUsd = Number((precioBs / tasa).toFixed(2));
  const totalBs = Number((precioBs * 1.16).toFixed(2));

  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (refUsd) refUsd.textContent = `Ref: $${fmtUsd(precioUsd)} USD`;
  if (totalDisplay) totalDisplay.textContent = `Bs. ${fmtBs(totalBs)}`;

  calcularMargenNuevoProd();
}

function calcularMargenNuevoProd() {
  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;
  const costoBs = parseFloat(document.getElementById('nuevo-prod-costo-bs')?.value || 0);
  const precioBs = parseFloat(document.getElementById('nuevo-prod-precio-bs')?.value || 0);
  const elMargen = document.getElementById('nuevo-prod-margen-display');
  if (!elMargen) return;

  const fmtUsd = v => Number(v || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const fmtBs = v => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  if (precioBs > 0) {
    const utilidadBs = Number((precioBs - costoBs).toFixed(2));
    const utilidadUsd = Number((utilidadBs / tasa).toFixed(2));
    const margenPct = Number(((utilidadBs / precioBs) * 100).toFixed(1));

    const color = margenPct >= 20 ? '#15803d' : (margenPct > 0 ? '#b45309' : '#b91c1c');
    elMargen.style.color = color;
    elMargen.textContent = `Margen: ${margenPct > 0 ? '+' : ''}${margenPct}% (Utilidad: Bs. ${fmtBs(utilidadBs)} • Ref: $${fmtUsd(utilidadUsd)} USD)`;
  } else {
    elMargen.textContent = `Margen: 0.0% (Sin precio de venta definido)`;
    elMargen.style.color = '#64748b';
  }
}

async function guardarNuevoProductoTomaFisica(event) {
  if (event) event.preventDefault();

  if (!puedeEditarTomaFisica()) {
    showToast('⚠️ Modo Consulta: Su perfil no está autorizado para crear artículos.', 'warning');
    return;
  }
  if (state.tomaFisicaEstatus === 'CERRADA') {
    showToast('🔒 La Toma Física del período está CERRADA y sellada formalmente.', 'warning');
    return;
  }

  const codInput = document.getElementById('nuevo-prod-codigo');
  const descInput = document.getElementById('nuevo-prod-descripcion');
  const unidadSelect = document.getElementById('nuevo-prod-unidad');
  const catInput = document.getElementById('nuevo-prod-categoria');
  const almSelect = document.getElementById('nuevo-prod-almacen');
  const stockInput = document.getElementById('nuevo-prod-stock-fisico');
  const motivoSelect = document.getElementById('nuevo-prod-motivo');
  const obsInput = document.getElementById('nuevo-prod-observacion');
  const costoBsInput = document.getElementById('nuevo-prod-costo-bs');
  const precioBsInput = document.getElementById('nuevo-prod-precio-bs');
  const btnGuardar = document.getElementById('btn-guardar-nuevo-producto');

  const codigo = String(codInput?.value || '').trim().toUpperCase();
  const descripcion = String(descInput?.value || '').trim();
  const unidad = String(unidadSelect?.value || 'UND').trim().toUpperCase();
  const categoria = String(catInput?.value || 'GENERAL').trim().toUpperCase();
  const almacen = String(almSelect?.value || 'AUTOPERIQUITOS').trim().toUpperCase();
  const stockFisico = parseFloat(stockInput?.value || 0);
  const motivo = motivoSelect?.value || 'SOBRANTE_AUDITORIA';
  const observacion = String(obsInput?.value || '').trim();
  const costoBs = parseFloat(costoBsInput?.value || 0);
  const precioBs = parseFloat(precioBsInput?.value || 0);

  if (!codigo) {
    showToast('El Código del repuesto es obligatorio.', 'warning');
    codInput?.focus();
    return;
  }
  if (!descripcion) {
    showToast('El Nombre / Descripción del repuesto es obligatorio.', 'warning');
    descInput?.focus();
    return;
  }

  // Comprobar que no exista localmente
  const existeLocal = pzeroProductos.some(p => String(p.codigo).toUpperCase() === codigo);
  if (existeLocal) {
    showToast(`El código "${codigo}" ya se encuentra registrado en el inventario.`, 'error');
    codInput?.focus();
    return;
  }

  const tasa = pzeroTasaBcv > 0 ? pzeroTasaBcv : 889.58;
  const costoUsd = Number((costoBs / tasa).toFixed(2));
  const precioUsd = Number((precioBs / tasa).toFixed(2));

  if (btnGuardar) btnGuardar.disabled = true;

  try {
    const res = await fetch('/api/auditoria/crear-producto', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        codigo,
        descripcion,
        unidad_medida: unidad,
        categoria,
        almacen,
        cantidad_fisica_real: stockFisico,
        costo_s_iva_bs: costoBs,
        precio_venta_s_iva_bs: precioBs,
        costo_s_iva_usd: costoUsd,
        precio_venta_s_iva_usd: precioUsd,
        fecha: '2026-10-31',
        tasa_bcv: tasa,
        usuario: state.currentUser?.usuario || 'ADMIN_DG67',
        motivo_ajuste: motivo,
        justificacion_detalle: observacion,
        acta_vinculada: (typeof obtenerActaActiva === 'function' ? obtenerActaActiva()?.numero : 'ACTA-INV-202610-01') || 'ACTA-INV-202610-01'
      })
    });

    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Error al registrar el nuevo producto');

    showToast(`✅ Repuesto [${codigo}] creado y registrado en la Toma Física.`, 'success');

    // Agregar el producto al inicio de la lista
    if (data.producto_creado) {
      pzeroProductos.unshift(data.producto_creado);
    }

    // Actualizar métricas y filtros
    if (data.estadisticas) {
      actualizarMetricasAuditoria(data.estadisticas);
    } else {
      actualizarMetricasAuditoria();
    }
    poblarFiltrosAuditoria();

    // Cerrar modal
    closeModal('modal-crear-producto-toma-fisica');

    // Filtrar y renderizar datagrid y refrescar catálogo global
    filtrarAuditoriaEnVivo();
    ensureCatalogProducts(true);
    if (state.activeTab === 'tab-inventario') loadProducts();

  } catch (err) {
    console.error('Error creando nuevo producto en toma física:', err);
    showToast(err.message, 'error');
  } finally {
    if (btnGuardar) btnGuardar.disabled = false;
  }
}

window.abrirModalCrearProductoTomaFisica = abrirModalCrearProductoTomaFisica;
window.guardarNuevoProductoTomaFisica = guardarNuevoProductoTomaFisica;
window.calcularCostosNuevoProd = calcularCostosNuevoProd;
window.calcularPreciosNuevoProd = calcularPreciosNuevoProd;
window.calcularMargenNuevoProd = calcularMargenNuevoProd;

// ==========================================================================
// 26. CENTRO DE REPORTES MENSUALES Y CONSOLIDADO ANUAL DE INVENTARIO (ART. 177)
// ==========================================================================
let invReporteMensualData = null;
let invReporteVistaActiva = 'CONSOLIDADO';

function _escHtmlInv(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const debouncedRenderReporteMensual = debounce(() => renderReporteMensualInventario(), 200);

function _sincronizarFiltrosAlmacenModalInv() {
  const sel = document.getElementById('inv-rep-almacen');
  if (!sel) return;
  const current = sel.value || 'TODOS';
  const almSet = new Set();
  (state.warehouses || []).forEach(w => { if (w) almSet.add(String(w)); });
  (state.products || []).forEach(p => { if (p.almacen) almSet.add(String(p.almacen)); });
  const list = Array.from(almSet).sort();
  sel.innerHTML = `<option value="TODOS">Todos los Almacenes</option>` +
    list.map(a => `<option value="${_escHtmlInv(a)}">${_escHtmlInv(a)}</option>`).join('');
  if (Array.from(sel.options).some(o => o.value === current)) sel.value = current;
}

function abrirModalReporteMensualInventario(periodoInicial) {
  const modal = document.getElementById('modal-reporte-mensual-inventario');
  if (!modal) return;
  modal.style.display = 'flex';
  _sincronizarFiltrosAlmacenModalInv();

  const selPeriodo = document.getElementById('inv-rep-periodo');
  const corteMain = document.getElementById('inv-periodo-corte')?.value || '';
  let targetPeriodo = periodoInicial || '';
  if (!targetPeriodo) {
    if (corteMain === '2025-12-31') targetPeriodo = '2025-12';
    else if (/^\d{4}-\d{2}-\d{2}$/.test(corteMain)) targetPeriodo = corteMain.slice(0, 7);
    else targetPeriodo = 'ANUAL_2026';
  }
  if (selPeriodo) selPeriodo.value = targetPeriodo;

  const rangoBox = document.getElementById('inv-rep-rango-box');
  if (rangoBox) rangoBox.style.display = targetPeriodo === 'RANGO' ? 'flex' : 'none';

  invReporteVistaActiva = targetPeriodo === 'ANUAL_2026' ? 'CONSOLIDADO' : 'DETALLE';
  cargarReporteMensualInventario();
}

function onChangePeriodoModalInv() {
  const per = document.getElementById('inv-rep-periodo')?.value || 'ANUAL_2026';
  const rangoBox = document.getElementById('inv-rep-rango-box');
  if (rangoBox) rangoBox.style.display = per === 'RANGO' ? 'flex' : 'none';
  if (per === 'ANUAL_2026') {
    invReporteVistaActiva = 'CONSOLIDADO';
  } else {
    invReporteVistaActiva = 'DETALLE';
  }
  cargarReporteMensualInventario();
}

function cambiarVistaModalInvReporte(vista) {
  invReporteVistaActiva = vista === 'DETALLE' ? 'DETALLE' : 'CONSOLIDADO';
  renderReporteMensualInventario();
}

function seleccionarMesDesdeConsolidadoInv(periodo) {
  const selPeriodo = document.getElementById('inv-rep-periodo');
  if (selPeriodo) selPeriodo.value = periodo;
  const rangoBox = document.getElementById('inv-rep-rango-box');
  if (rangoBox) rangoBox.style.display = 'none';
  invReporteVistaActiva = 'DETALLE';
  cargarReporteMensualInventario();
}

async function cargarReporteMensualInventario() {
  const per = document.getElementById('inv-rep-periodo')?.value || 'ANUAL_2026';
  const alm = document.getElementById('inv-rep-almacen')?.value || 'TODOS';
  const desde = document.getElementById('inv-rep-desde')?.value || '2026-01-01';
  const hasta = document.getElementById('inv-rep-hasta')?.value || '2026-12-31';

  const params = new URLSearchParams({ periodo: per });
  if (alm !== 'TODOS') params.set('almacen', alm);
  if (per === 'RANGO') {
    params.set('desde', desde);
    params.set('hasta', hasta);
  }

  const metaEl = document.getElementById('inv-rep-meta');
  const tbodyCons = document.getElementById('tbody-inv-rep-consolidado');
  const tbodyDet = document.getElementById('tbody-inv-rep-detalle');
  if (metaEl) metaEl.innerHTML = '<span>⏳ Calculando cortes mensuales e inventarios según Art. 177 RISLR...</span>';
  if (tbodyCons) tbodyCons.innerHTML = '<tr><td colspan="8" class="text-center">Cargando consolidado mes a mes...</td></tr>';
  if (tbodyDet) tbodyDet.innerHTML = '<tr><td colspan="9" class="text-center">Calculando detalle por artículo...</td></tr>';

  try {
    const res = await fetch(`/api/reportes/libro-inventario-seniat?${params.toString()}`);
    const data = await res.json();
    if (!res.ok) throw new Error(data?.error || 'Error al cargar el reporte mensual de inventario');
    invReporteMensualData = data;
    renderReporteMensualInventario();
  } catch (err) {
    console.error('Error cargando reporte mensual:', err);
    if (metaEl) metaEl.innerHTML = `<span style="color:#be123c; font-weight:700;">❌ ${_escHtmlInv(err.message)}</span>`;
    if (tbodyCons) tbodyCons.innerHTML = `<tr><td colspan="8" class="text-center" style="color:#be123c;">${_escHtmlInv(err.message)}</td></tr>`;
    if (tbodyDet) tbodyDet.innerHTML = `<tr><td colspan="9" class="text-center" style="color:#be123c;">${_escHtmlInv(err.message)}</td></tr>`;
    showToast(err.message, 'error');
  }
}

function renderReporteMensualInventario() {
  const data = invReporteMensualData;
  if (!data) return;

  // 1. Toggle vistas y botones
  const vCons = document.getElementById('inv-rep-vista-consolidado');
  const vDet = document.getElementById('inv-rep-vista-detalle');
  const btnCons = document.getElementById('btn-inv-rep-tab-consolidado');
  const btnDet = document.getElementById('btn-inv-rep-tab-detalle');

  const esDet = invReporteVistaActiva === 'DETALLE';
  if (vCons) vCons.style.display = esDet ? 'none' : 'block';
  if (vDet) vDet.style.display = esDet ? 'block' : 'none';
  if (btnCons) {
    btnCons.style.background = esDet ? '' : '#0f172a';
    btnCons.style.color = esDet ? '' : '#ffffff';
    btnCons.style.border = esDet ? '' : '1.5px solid #0284c7';
    btnCons.className = esDet ? 'btn btn-secondary' : 'btn';
  }
  if (btnDet) {
    btnDet.style.background = esDet ? '#0f172a' : '';
    btnDet.style.color = esDet ? '#ffffff' : '';
    btnDet.style.border = esDet ? '1.5px solid #0284c7' : '';
    btnDet.className = esDet ? 'btn' : 'btn btn-secondary';
  }

  // 2. Meta bar
  const metaEl = document.getElementById('inv-rep-meta');
  if (metaEl) {
    metaEl.innerHTML = `
      <div><strong>Período Consultado:</strong> ${_escHtmlInv(data.etiquetaPeriodo)} <span class="font-mono" style="color:#475569;">(${_escHtmlInv(data.fechaInicio)} al ${_escHtmlInv(data.fechaFin)})</span></div>
      <div><strong>Tasa Oficial BCV de Corte:</strong> <span class="font-mono" style="color:#0284c7; font-weight:800;">Bs. ${fmtBs(data.tasaBcvCorte)} / USD</span></div>
      <div><strong>Método:</strong> <span style="color:#0f172a; font-weight:700;">${_escHtmlInv(data.metodoValoracion || 'COSTO PROMEDIO PONDERADO MÓVIL')}</span></div>
    `;
  }

  // 3. 4 KPIs Bimonetarios (paleta sobria institucional)
  const t = data.totales || {};
  const kpisEl = document.getElementById('inv-rep-kpis');
  if (kpisEl) {
    const cardStyle = 'background:#ffffff; border:1px solid #e2e8f0; border-radius:10px; padding:12px 14px;';
    kpisEl.innerHTML = `
      <div style="${cardStyle} border-left:4px solid #0f172a;">
        <div style="font-size:0.7rem; font-weight:800; color:#475569; text-transform:uppercase;">Inventario Inicial</div>
        <div style="font-size:1.05rem; font-weight:800; color:#0f172a; margin-top:4px;" class="font-mono">Bs. ${fmtBs(t.monto_inicial_ves)}</div>
        <div style="display:flex; justify-content:space-between; font-size:0.76rem; color:#64748b; margin-top:2px;" class="font-mono">
          <span>$${fmtUsd(t.monto_inicial_usd)} USD</span>
          <strong style="color:#0f172a;">${fmtBs(t.cant_inicial)} unds</strong>
        </div>
      </div>
      <div style="${cardStyle} border-left:4px solid #059669;">
        <div style="font-size:0.7rem; font-weight:800; color:#059669; text-transform:uppercase;">Entradas del Período</div>
        <div style="font-size:1.05rem; font-weight:800; color:#059669; margin-top:4px;" class="font-mono">Bs. ${fmtBs(t.monto_entradas_ves)}</div>
        <div style="display:flex; justify-content:space-between; font-size:0.76rem; color:#64748b; margin-top:2px;" class="font-mono">
          <span>$${fmtUsd(t.monto_entradas_usd)} USD</span>
          <strong style="color:#059669;">+${fmtBs(t.cant_entradas)} unds (Comp: ${t.ent_compras_und || 0})</strong>
        </div>
      </div>
      <div style="${cardStyle} border-left:4px solid #be123c;">
        <div style="font-size:0.7rem; font-weight:800; color:#be123c; text-transform:uppercase;">Salidas del Período</div>
        <div style="font-size:1.05rem; font-weight:800; color:#be123c; margin-top:4px;" class="font-mono">Bs. ${fmtBs(t.monto_salidas_ves)}</div>
        <div style="display:flex; justify-content:space-between; font-size:0.76rem; color:#64748b; margin-top:2px;" class="font-mono">
          <span>$${fmtUsd(t.monto_salidas_usd)} USD</span>
          <strong style="color:#be123c;">-${fmtBs(t.cant_salidas)} unds (Vta: ${t.sal_venta_und || 0})</strong>
        </div>
      </div>
      <div style="${cardStyle} border-left:4px solid #0284c7;">
        <div style="font-size:0.7rem; font-weight:800; color:#0284c7; text-transform:uppercase;">Inventario Final (Corte)</div>
        <div style="font-size:1.05rem; font-weight:800; color:#0284c7; margin-top:4px;" class="font-mono">Bs. ${fmtBs(t.monto_final_ves)}</div>
        <div style="display:flex; justify-content:space-between; font-size:0.76rem; color:#64748b; margin-top:2px;" class="font-mono">
          <span>$${fmtUsd(t.monto_final_usd)} USD</span>
          <strong style="color:#0f172a;">${fmtBs(t.cant_final)} unds</strong>
        </div>
      </div>
    `;
  }

  // 4. Tabla Consolidada Mes a Mes (2025-12 + 2026-01..2026-12)
  const resumen = Array.isArray(data.resumen_mensual) ? data.resumen_mensual : [];
  const tbodyCons = document.getElementById('tbody-inv-rep-consolidado');
  const tfootCons = document.getElementById('tfoot-inv-rep-consolidado');
  const perSel = document.getElementById('inv-rep-periodo')?.value || 'ANUAL_2026';

  if (tbodyCons) {
    if (resumen.length === 0) {
      tbodyCons.innerHTML = '<tr><td colspan="8" class="text-center">Sin períodos disponibles.</td></tr>';
    } else {
      tbodyCons.innerHTML = resumen.map(m => {
        const activeRow = perSel === m.periodo ? 'background:#eff6ff;' : '';
        return `
          <tr style="${activeRow}">
            <td style="white-space:nowrap;">
              <span class="font-mono" style="font-weight:800; color:#0f172a;">${_escHtmlInv(m.periodo)}</span>
              <div style="font-size:0.72rem; color:#475569; font-weight:600;">${_escHtmlInv(m.nombre)}</div>
            </td>
            <td class="text-right font-mono" style="white-space:nowrap;">Bs. ${fmtBs(m.tasa_bcv)}</td>
            <td class="text-right font-mono">
              <strong>${fmtBs(m.saldo_inicial_und)} und</strong>
              <div style="font-size:0.72rem; color:#0f172a;">Bs. ${fmtBs(m.saldo_inicial_ves)}</div>
              <div style="font-size:0.68rem; color:#64748b;">$${fmtUsd(m.saldo_inicial_usd)}</div>
            </td>
            <td class="text-right font-mono">
              <strong style="color:#059669;">+${fmtBs(m.entradas_und)} und</strong>
              <div style="font-size:0.68rem; color:#475569;">Comp: ${m.ent_compras_und} | Aj: ${m.ent_ajustes_und}</div>
              <div style="font-size:0.72rem; color:#059669;">Bs. ${fmtBs(m.entradas_ves)}</div>
              <div style="font-size:0.68rem; color:#64748b;">$${fmtUsd(m.entradas_usd)}</div>
            </td>
            <td class="text-right font-mono">
              <strong style="color:#be123c;">-${fmtBs(m.salidas_und)} und</strong>
              <div style="font-size:0.68rem; color:#475569;">Vta: ${m.sal_ventas_und} | Ot: ${m.sal_otros_und}</div>
              <div style="font-size:0.72rem; color:#be123c;">Bs. ${fmtBs(m.salidas_ves)}</div>
              <div style="font-size:0.68rem; color:#64748b;">$${fmtUsd(m.salidas_usd)}</div>
            </td>
            <td class="text-right font-mono">
              <strong style="color:#0284c7;">${fmtBs(m.saldo_final_und)} und</strong>
              <div style="font-size:0.72rem; color:#0f172a; font-weight:700;">Bs. ${fmtBs(m.saldo_final_ves)}</div>
              <div style="font-size:0.68rem; color:#64748b;">$${fmtUsd(m.saldo_final_usd)}</div>
            </td>
            <td class="text-center font-mono" style="white-space:nowrap; font-size:0.72rem;">
              <span style="color:#059669;">E:${m.docs_entradas}</span> / <span style="color:#be123c;">S:${m.docs_salidas}</span>
              <div style="color:#64748b;">Tot: ${m.total_docs}</div>
            </td>
            <td class="text-center" style="white-space:nowrap;">
              <button type="button" class="btn btn-secondary" style="padding:4px 8px; font-size:0.72rem;" onclick="seleccionarMesDesdeConsolidadoInv('${_escHtmlInv(m.periodo)}')">🔍 Ver Mes</button>
              <a href="/reporte-seniat.html?periodo=${encodeURIComponent(m.periodo)}" target="_blank" class="btn btn-outline-pdf" style="padding:4px 8px; font-size:0.72rem;">PDF</a>
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  if (tfootCons && resumen.length > 0) {
    const meses2026 = resumen.filter(m => String(m.periodo).startsWith('2026-'));
    const primero2026 = meses2026[0] || resumen[0];
    const ultimo2026 = meses2026[meses2026.length - 1] || resumen[resumen.length - 1];
    const sumEntUnd = meses2026.reduce((s, m) => s + Number(m.entradas_und || 0), 0);
    const sumEntVes = meses2026.reduce((s, m) => s + Number(m.entradas_ves || 0), 0);
    const sumEntUsd = meses2026.reduce((s, m) => s + Number(m.entradas_usd || 0), 0);
    const sumSalUnd = meses2026.reduce((s, m) => s + Number(m.salidas_und || 0), 0);
    const sumSalVes = meses2026.reduce((s, m) => s + Number(m.salidas_ves || 0), 0);
    const sumSalUsd = meses2026.reduce((s, m) => s + Number(m.salidas_usd || 0), 0);
    const sumDocs = meses2026.reduce((s, m) => s + Number(m.total_docs || 0), 0);
    tfootCons.innerHTML = `
      <tr style="background:#f1f5f9; font-weight:800; border-top:2px solid #0f172a;">
        <td colspan="2">TOTAL EJERCICIO 2026 (ENE – DIC)</td>
        <td class="text-right font-mono">${fmtBs(primero2026.saldo_inicial_und)} und<br><span style="font-size:0.72rem;">Bs. ${fmtBs(primero2026.saldo_inicial_ves)}</span><br><span style="font-size:0.68rem; color:#64748b;">$${fmtUsd(primero2026.saldo_inicial_usd)}</span></td>
        <td class="text-right font-mono" style="color:#059669;">+${fmtBs(sumEntUnd)} und<br><span style="font-size:0.72rem;">Bs. ${fmtBs(sumEntVes)}</span><br><span style="font-size:0.68rem; color:#64748b;">$${fmtUsd(sumEntUsd)}</span></td>
        <td class="text-right font-mono" style="color:#be123c;">-${fmtBs(sumSalUnd)} und<br><span style="font-size:0.72rem;">Bs. ${fmtBs(sumSalVes)}</span><br><span style="font-size:0.68rem; color:#64748b;">$${fmtUsd(sumSalUsd)}</span></td>
        <td class="text-right font-mono" style="color:#0284c7;">${fmtBs(ultimo2026.saldo_final_und)} und<br><span style="font-size:0.72rem; color:#0f172a;">Bs. ${fmtBs(ultimo2026.saldo_final_ves)}</span><br><span style="font-size:0.68rem; color:#64748b;">$${fmtUsd(ultimo2026.saldo_final_usd)}</span></td>
        <td class="text-center font-mono">${sumDocs}</td>
        <td class="text-center"><button type="button" class="btn btn-emerald" style="padding:4px 8px; font-size:0.72rem;" onclick="exportarReporteMensualInventarioExcel()">📥 .xlsx</button></td>
      </tr>
    `;
  }

  // 5. Tabla Detalle por Artículo filtrada
  const allItems = Array.isArray(data.items) ? data.items : [];
  const filtroMov = document.getElementById('inv-rep-filtro-mov')?.value || 'TODOS';
  const q = (document.getElementById('inv-rep-search')?.value || '').trim().toLowerCase();

  const filtered = allItems.filter(it => {
    if (filtroMov === 'CON_MOVIMIENTO' && Number(it.cant_entradas || 0) === 0 && Number(it.cant_salidas || 0) === 0) return false;
    if (filtroMov === 'CON_EXISTENCIA' && Number(it.cant_inicial || 0) === 0 && Number(it.cant_final || 0) === 0) return false;
    if (filtroMov === 'STOCK_NEGATIVO' && Number(it.cant_final || 0) >= 0 && Number(it.cant_inicial || 0) >= 0) return false;
    if (q) {
      const hay = `${it.codigo || ''} ${it.descripcion || ''} ${it.categoria || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const countInfoEl = document.getElementById('inv-rep-count-info');
  if (countInfoEl) {
    countInfoEl.textContent = esDet
      ? `Mostrando ${filtered.length} de ${allItems.length} artículos`
      : `Serie completa: ${resumen.length} períodos (Inicial Dic-2025 + Ene–Dic 2026)`;
  }

  const tbodyDet = document.getElementById('tbody-inv-rep-detalle');
  const tfootDet = document.getElementById('tfoot-inv-rep-detalle');
  if (tbodyDet) {
    if (filtered.length === 0) {
      tbodyDet.innerHTML = '<tr><td colspan="9" class="text-center">No hay artículos que coincidan con el filtro seleccionado en este período.</td></tr>';
    } else {
      tbodyDet.innerHTML = filtered.map(it => {
        const negStyle = Number(it.cant_final) < 0 ? 'color:#be123c; font-weight:800;' : 'color:#0f172a; font-weight:800;';
        return `
          <tr>
            <td class="font-mono" style="white-space:nowrap; font-weight:700;">${_escHtmlInv(it.codigo)}</td>
            <td>
              <div style="font-weight:700; color:#0f172a;">${_escHtmlInv(it.descripcion)}</div>
              <div style="font-size:0.68rem; color:#64748b;">${_escHtmlInv(it.categoria || 'GENERAL')} • ${_escHtmlInv(it.unidad_medida || 'UND')}</div>
            </td>
            <td style="white-space:nowrap;">${_escHtmlInv(it.almacen || 'PRINCIPAL')}</td>
            <td class="text-right font-mono">
              <strong>${fmtBs(it.cant_inicial)}</strong>
              <div style="font-size:0.7rem;">Bs. ${fmtBs(it.monto_inicial_ves)}</div>
              <div style="font-size:0.66rem; color:#64748b;">$${fmtUsd(it.monto_inicial_usd)}</div>
            </td>
            <td class="text-right font-mono">
              <strong style="color:#059669;">+${fmtBs(it.cant_entradas)}</strong>
              <div style="font-size:0.7rem; color:#059669;">Bs. ${fmtBs(it.monto_entradas_ves)}</div>
              <div style="font-size:0.66rem; color:#64748b;">$${fmtUsd(it.monto_entradas_usd)}</div>
            </td>
            <td class="text-right font-mono">
              <strong style="color:#be123c;">-${fmtBs(it.cant_salidas)}</strong>
              <div style="font-size:0.7rem; color:#be123c;">Bs. ${fmtBs(it.monto_salidas_ves)}</div>
              <div style="font-size:0.66rem; color:#64748b;">$${fmtUsd(it.monto_salidas_usd)}</div>
            </td>
            <td class="text-right font-mono" style="${negStyle}">${fmtBs(it.cant_final)}</td>
            <td class="text-right font-mono">
              <div>Bs. ${fmtBs(it.costo_promedio_ves)}</div>
              <div style="font-size:0.66rem; color:#64748b;">$${fmtUsd(it.costo_unitario_usd)}</div>
            </td>
            <td class="text-right font-mono">
              <strong style="color:#0284c7;">Bs. ${fmtBs(it.monto_final_ves)}</strong>
              <div style="font-size:0.68rem; color:#64748b;">$${fmtUsd(it.monto_final_usd)}</div>
            </td>
          </tr>
        `;
      }).join('');
    }
  }

  if (tfootDet) {
    const subIniU = filtered.reduce((s, r) => s + Number(r.cant_inicial || 0), 0);
    const subIniV = filtered.reduce((s, r) => s + Number(r.monto_inicial_ves || 0), 0);
    const subIniD = filtered.reduce((s, r) => s + Number(r.monto_inicial_usd || 0), 0);
    const subEntU = filtered.reduce((s, r) => s + Number(r.cant_entradas || 0), 0);
    const subEntV = filtered.reduce((s, r) => s + Number(r.monto_entradas_ves || 0), 0);
    const subEntD = filtered.reduce((s, r) => s + Number(r.monto_entradas_usd || 0), 0);
    const subSalU = filtered.reduce((s, r) => s + Number(r.cant_salidas || 0), 0);
    const subSalV = filtered.reduce((s, r) => s + Number(r.monto_salidas_ves || 0), 0);
    const subSalD = filtered.reduce((s, r) => s + Number(r.monto_salidas_usd || 0), 0);
    const subFinU = filtered.reduce((s, r) => s + Number(r.cant_final || 0), 0);
    const subFinV = filtered.reduce((s, r) => s + Number(r.monto_final_ves || 0), 0);
    const subFinD = filtered.reduce((s, r) => s + Number(r.monto_final_usd || 0), 0);

    tfootDet.innerHTML = `
      <tr style="background:#f1f5f9; font-weight:800; border-top:2px solid #0f172a;">
        <td colspan="3">SUBTOTAL FILTRADO (${filtered.length} artículos)</td>
        <td class="text-right font-mono">${fmtBs(subIniU)}<br><span style="font-size:0.7rem;">Bs. ${fmtBs(subIniV)}</span><br><span style="font-size:0.66rem; color:#64748b;">$${fmtUsd(subIniD)}</span></td>
        <td class="text-right font-mono" style="color:#059669;">+${fmtBs(subEntU)}<br><span style="font-size:0.7rem;">Bs. ${fmtBs(subEntV)}</span><br><span style="font-size:0.66rem; color:#64748b;">$${fmtUsd(subEntD)}</span></td>
        <td class="text-right font-mono" style="color:#be123c;">-${fmtBs(subSalU)}<br><span style="font-size:0.7rem;">Bs. ${fmtBs(subSalV)}</span><br><span style="font-size:0.66rem; color:#64748b;">$${fmtUsd(subSalD)}</span></td>
        <td class="text-right font-mono">${fmtBs(subFinU)}</td>
        <td class="text-right font-mono">—</td>
        <td class="text-right font-mono" style="color:#0284c7;">Bs. ${fmtBs(subFinV)}<br><span style="font-size:0.68rem; color:#64748b;">$${fmtUsd(subFinD)}</span></td>
      </tr>
    `;
  }
}

async function exportarReporteMensualInventarioExcel() {
  if (!invReporteMensualData) {
    await cargarReporteMensualInventario();
  }
  const data = invReporteMensualData;
  if (!data) return;

  const per = document.getElementById('inv-rep-periodo')?.value || 'ANUAL_2026';
  const alm = document.getElementById('inv-rep-almacen')?.value || 'TODOS';
  if (typeof XLSX === 'undefined') {
    const url = `/api/export/libro-art177?periodo=${encodeURIComponent(per)}&almacen=${encodeURIComponent(alm)}&formato=csv`;
    descargarDesdeUrlDirecta(url);
    return;
  }

  showToast('Generando Libro Excel Art. 177 + Consolidado Ene–Dic 2026...', 'info');
  const items = Array.isArray(data.items) ? data.items : [];
  const detalleRows = items.map((it, idx) => ({
    'N°': idx + 1,
    'CÓDIGO': it.codigo || '',
    'DESCRIPCIÓN': it.descripcion || '',
    'UND': it.unidad_medida || 'UND',
    'CATEGORÍA': it.categoria || 'GENERAL',
    'ALMACÉN': it.almacen || 'PRINCIPAL',
    'INV. INICIAL (UND)': Number(it.cant_inicial || 0),
    'INV. INICIAL (BS)': Number(it.monto_inicial_ves || 0),
    'INV. INICIAL ($ USD)': Number(it.monto_inicial_usd || 0),
    'ENTRADAS (UND)': Number(it.cant_entradas || 0),
    'COMPRAS (UND)': Number(it.ent_compras_und || 0),
    'AJUSTES ENT. (UND)': Number(it.ent_ajustes_und || 0),
    'ENTRADAS (BS)': Number(it.monto_entradas_ves || 0),
    'ENTRADAS ($ USD)': Number(it.monto_entradas_usd || 0),
    'SALIDAS (UND)': Number(it.cant_salidas || 0),
    'VENTAS (UND)': Number(it.sal_venta_und || 0),
    'AUTOCONSUMO (UND)': Number(it.sal_autoconsumo_und || 0),
    'RETIROS (UND)': Number(it.sal_retiro_und || 0),
    'MUESTRAS (UND)': Number(it.sal_muestra_und || 0),
    'MERMAS (UND)': Number(it.sal_merma_und || 0),
    'AJUSTES SAL. (UND)': Number(it.sal_ajuste_und || 0),
    'SALIDAS (BS)': Number(it.monto_salidas_ves || 0),
    'SALIDAS ($ USD)': Number(it.monto_salidas_usd || 0),
    'INV. FINAL CORTE (UND)': Number(it.cant_final || 0),
    'COSTO PROM. (BS)': Number(it.costo_promedio_ves || 0),
    'COSTO PROM. ($ USD)': Number(it.costo_unitario_usd || 0),
    'INV. FINAL CORTE (BS)': Number(it.monto_final_ves || 0),
    'INV. FINAL CORTE ($ USD)': Number(it.monto_final_usd || 0),
    'CONTEO FÍSICO (UND)': Number(it.conteo_fisico ?? it.cant_final ?? 0),
    'DIFERENCIA (UND)': Number(it.diferencia_unidades || 0)
  }));

  const consolidadoRows = (data.resumen_mensual || []).map(m => ({
    'PERÍODO': m.periodo,
    'MES': m.nombre,
    'FECHA INICIO': m.fecha_inicio,
    'FECHA CORTE': m.fecha_corte,
    'TASA BCV CIERRE': Number(m.tasa_bcv || 0),
    'SALDO INICIAL (UND)': Number(m.saldo_inicial_und || 0),
    'SALDO INICIAL (BS)': Number(m.saldo_inicial_ves || 0),
    'SALDO INICIAL ($ USD)': Number(m.saldo_inicial_usd || 0),
    'ENTRADAS (UND)': Number(m.entradas_und || 0),
    'COMPRAS (UND)': Number(m.ent_compras_und || 0),
    'AJUSTES ENT. (UND)': Number(m.ent_ajustes_und || 0),
    'ENTRADAS (BS)': Number(m.entradas_ves || 0),
    'ENTRADAS ($ USD)': Number(m.entradas_usd || 0),
    'SALIDAS (UND)': Number(m.salidas_und || 0),
    'VENTAS (UND)': Number(m.sal_ventas_und || 0),
    'OTRAS SAL. (UND)': Number(m.sal_otros_und || 0),
    'SALIDAS (BS)': Number(m.salidas_ves || 0),
    'SALIDAS ($ USD)': Number(m.salidas_usd || 0),
    'INV. FINAL CORTE (UND)': Number(m.saldo_final_und || 0),
    'INV. FINAL CORTE (BS)': Number(m.saldo_final_ves || 0),
    'INV. FINAL CORTE ($ USD)': Number(m.saldo_final_usd || 0),
    'DOCUMENTOS': Number(m.total_docs || 0)
  }));

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(detalleRows), 'DETALLE_ART_177');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(consolidadoRows), 'CONSOLIDADO_ENE_DIC');
  const fileName = `DG67_LIBRO_INVENTARIO_${per}_${alm}.xlsx`;
  exportarWorkbookSeguro(wb, fileName);
  showToast(`✅ Excel descargado: ${fileName}`, 'success');
}

function abrirPdfArt177DesdeModal() {
  const per = document.getElementById('inv-rep-periodo')?.value || 'ANUAL_2026';
  const alm = document.getElementById('inv-rep-almacen')?.value || 'TODOS';
  const desde = document.getElementById('inv-rep-desde')?.value || '';
  const hasta = document.getElementById('inv-rep-hasta')?.value || '';
  const vista = invReporteVistaActiva === 'CONSOLIDADO' ? 'CONSOLIDADO_MENSUAL' : 'ART_177';

  const params = new URLSearchParams({ periodo: per, vista });
  if (alm !== 'TODOS') params.set('almacen', alm);
  if (per === 'RANGO' && desde && hasta) {
    params.set('desde', desde);
    params.set('hasta', hasta);
  }
  window.open(`/reporte-seniat.html?${params.toString()}`, '_blank');
}

window.abrirModalReporteMensualInventario = abrirModalReporteMensualInventario;
window.onChangePeriodoModalInv = onChangePeriodoModalInv;
window.cambiarVistaModalInvReporte = cambiarVistaModalInvReporte;
window.seleccionarMesDesdeConsolidadoInv = seleccionarMesDesdeConsolidadoInv;
window.cargarReporteMensualInventario = cargarReporteMensualInventario;
window.renderReporteMensualInventario = renderReporteMensualInventario;
window.debouncedRenderReporteMensual = debouncedRenderReporteMensual;
window.exportarReporteMensualInventarioExcel = exportarReporteMensualInventarioExcel;
window.abrirPdfArt177DesdeModal = abrirPdfArt177DesdeModal;

// ==========================================================================
// 27. MOTOR DE EMISIÓN DE ARCHIVOS PLANOS (.TXT) Y COMPROBANTE PDF DE MOVIMIENTO
// Titularidad Exclusiva: INVERSIONES DG 67, C.A. (RIF: J-50700865-7)
// ==========================================================================

function _encabezadoTxtDG67(titulo, subtitulo) {
  const sep = '='.repeat(118);
  const fechaEmision = new Date().toLocaleString('es-VE');
  return [
    sep,
    'INVERSIONES DG 67, C.A.  |  RIF: J-50700865-7',
    'Av. Sur 11 entre Esq. Bolivar y Miranda, Casa N° 112, Local S/N, San Agustin del Norte, Caracas D.C.',
    sep,
    titulo,
    subtitulo ? `${subtitulo}  |  Emision: ${fechaEmision}` : `Fecha de Emision: ${fechaEmision}`,
    '-'.repeat(118)
  ];
}

function exportarInventarioTxt() {
  const lista = Array.isArray(state.products) ? state.products : [];
  if (lista.length === 0) {
    showToast('No hay artículos visibles para exportar en formato TXT.', 'warning');
    return;
  }
  const fechaCorte = document.getElementById('inv-periodo-corte')?.value || 'AL_DIA';
  const tasa = Number(lista[0]?.tasa_bcv_aplicada || getTasaBcvPorFechaOPeriodo() || 889.58);
  const lines = _encabezadoTxtDG67(
    'REPORTE TABULAR DE EXISTENCIAS Y VALORACION DE INVENTARIO (ART. 177 RISLR)',
    `Corte: ${fechaCorte}  |  Tasa Oficial BCV: Bs. ${fmtBs(tasa)} / USD  |  Articulos: ${lista.length}`
  );
  lines.push(
    [_padR('CODIGO', 14), _padR('DESCRIPCION', 36), _padR('UND', 5), _padR('ALMACEN', 14), _padL('STOCK', 9), _padL('COSTO BS', 14), _padL('COSTO $', 10), _padL('VALOR BS', 16), _padL('VALOR $', 11)].join(' | ')
  );
  lines.push('-'.repeat(118));

  let sumStock = 0, sumBs = 0, sumUsd = 0;
  for (const p of lista) {
    const stk = Number(p.stock_actual || 0);
    const cUsd = Number(p.costo_referencial_usd || 0);
    const cBs = Number(p.costo_unitario_bs !== undefined ? p.costo_unitario_bs : (cUsd * tasa));
    const vUsd = Number(p.valor_total_usd || (stk * cUsd));
    const vBs = Number(p.valor_total_bs !== undefined ? p.valor_total_bs : (vUsd * tasa));
    if (stk > 0) {
      sumStock += stk;
      sumBs += vBs;
      sumUsd += vUsd;
    }
    lines.push([
      _padR(p.codigo, 14),
      _padR(p.descripcion, 36),
      _padR(p.unidad_medida || 'UND', 5),
      _padR(p.almacen || 'PRINCIPAL', 14),
      _padL(stk.toFixed(2), 9),
      _padL(fmtBs(cBs), 14),
      _padL(cUsd.toFixed(2), 10),
      _padL(fmtBs(vBs), 16),
      _padL(vUsd.toFixed(2), 11)
    ].join(' | '));
  }
  lines.push('-'.repeat(118));
  lines.push(`TOTAL EXISTENCIAS POSITIVAS: ${sumStock.toFixed(2)} unds  |  VALOR TOTAL: Bs. ${fmtBs(sumBs)}  (Ref: $${fmtUsd(sumUsd)} USD)`);
  lines.push('='.repeat(118));

  const fileName = `INVENTARIO_DG67_${fechaCorte}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Archivo TXT descargado: ${fileName}`, 'success');
}
window.exportarInventarioTxt = exportarInventarioTxt;

function exportarKardexTxt() {
  if (!currentKardexData || !currentKardexData.producto) {
    showToast('Primero consulta un repuesto para exportar su Kardex en formato TXT.', 'warning');
    return;
  }
  const p = currentKardexData.producto;
  const hist = currentKardexData.historial || [];
  const tasa = Number(getTasaBcvPorFechaOPeriodo() || 889.58);
  const cppUsd = Number(p.cpp_actual_usd || p.costo_referencial_usd || 0);
  const cppVes = Number(p.cpp_actual_ves || (cppUsd * tasa));
  const valVes = Number(p.valor_total_ves ?? p.valor_total_bs ?? (Number(p.stock_actual || 0) * cppVes));
  const valUsd = Number(p.valor_total_usd ?? (Number(p.stock_actual || 0) * cppUsd));

  const lines = _encabezadoTxtDG67(
    `TARJETA KARDEX AUXILIAR BIMONETARIA — [${p.codigo}] ${p.descripcion}`,
    `Almacen: ${p.almacen || 'PRINCIPAL'}  |  Metodo: ${p.metodo_valoracion || 'CPP'}  |  Existencia: ${p.stock_actual} ${p.unidad_medida || 'UND'}  |  Valor: Bs. ${fmtBs(valVes)} ($${fmtUsd(valUsd)} USD)`
  );
  lines.push([
    _padR('FECHA', 10), _padR('TIPIFICACION', 22), _padR('DOCUMENTO', 18), _padR('TERCERO', 20),
    _padL('ENT.', 8), _padL('SAL.', 8), _padL('SALDO', 9), _padL('CPP BS', 13), _padL('VALOR SALDO BS', 16)
  ].join(' | '));
  lines.push('-'.repeat(118));
  for (const h of hist) {
    lines.push([
      _padR(h.fecha, 10),
      _padR((h.subtipo || h.tipo || '').replace(/_/g, ' '), 22),
      _padR(h.numero_documento || '-', 18),
      _padR(h.tercero || '-', 20),
      _padL(h.entrada > 0 ? `+${h.entrada}` : '0', 8),
      _padL(h.salida > 0 ? `-${h.salida}` : '0', 8),
      _padL(Number(h.saldo || 0).toFixed(2), 9),
      _padL(fmtBs(h.cpp_resultante_ves), 13),
      _padL(fmtBs(h.valor_saldo_ves), 16)
    ].join(' | '));
  }
  lines.push('='.repeat(118));
  const fileName = `KARDEX_DG67_${String(p.codigo || 'ITEM').replace(/[^A-Za-z0-9_-]/g, '')}_${getHoyLocalISO()}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Kardex exportado en TXT: ${fileName}`, 'success');
}
window.exportarKardexTxt = exportarKardexTxt;

function exportarTomaFisicaTxt() {
  const lista = (Array.isArray(pzeroFiltrados) && pzeroFiltrados.length > 0) ? pzeroFiltrados : pzeroProductos;
  if (!Array.isArray(lista) || lista.length === 0) {
    showToast('No hay artículos cargados en Toma Física para exportar en TXT.', 'warning');
    return;
  }
  const acta = obtenerActaActiva();
  const tasa = Number(pzeroTasaBcv || 889.58);
  const lines = _encabezadoTxtDG67(
    `HOJA DE CONTROL DE TOMA FISICA DE INVENTARIO (${acta?.numero || 'ACTA-INV-202610-01'})`,
    `Estatus: ${state.tomaFisicaEstatus || 'ABIERTA'}  |  Tasa BCV: Bs. ${fmtBs(tasa)} / USD  |  Articulos: ${lista.length}`
  );
  lines.push([
    _padR('EST', 4), _padR('CODIGO', 14), _padR('DESCRIPCION', 34), _padR('ALMACEN', 14),
    _padL('SISTEMA', 9), _padL('FISICO', 9), _padL('DIF.', 8), _padL('COSTO BS', 13), _padL('PRECIO BS', 13)
  ].join(' | '));
  lines.push('-'.repeat(118));
  for (const p of lista) {
    lines.push([
      _padR(p.auditado === 1 ? 'OK' : 'PND', 4),
      _padR(p.codigo, 14),
      _padR(p.descripcion, 34),
      _padR(p.almacen || 'PRINCIPAL', 14),
      _padL(Number(p.stock_actual || 0).toFixed(2), 9),
      _padL(Number(p.stock_fisico ?? p.stock_actual ?? 0).toFixed(2), 9),
      _padL(Number(p.diferencia || 0).toFixed(2), 8),
      _padL(fmtBs(Number(p.costo_s_iva_usd || 0) * tasa), 13),
      _padL(fmtBs(Number(p.precio_venta_s_iva_usd || 0) * tasa), 13)
    ].join(' | '));
  }
  lines.push('='.repeat(118));
  const fileName = `TOMA_FISICA_DG67_${getHoyLocalISO()}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Toma Física exportada en TXT: ${fileName}`, 'success');
}
window.exportarTomaFisicaTxt = exportarTomaFisicaTxt;

function exportarMovimientoComprobanteTxt() {
  if (!currentMovDetailData || !currentMovDetailData.header) {
    showToast('No hay comprobante cargado para exportar.', 'warning');
    return;
  }
  const h = currentMovDetailData.header;
  const items = Array.isArray(currentMovDetailData.items) ? currentMovDetailData.items : (currentMovDetailData.detalles || []);
  const lines = _encabezadoTxtDG67(
    `COMPROBANTE DE MOVIMIENTO DE ALMACEN #${h.id} — ${(h.subtipo || h.tipo || '').replace(/_/g, ' ')}`,
    `Doc: ${h.numero_documento}  |  Control: ${h.nro_control || '-'}  |  Fecha: ${h.fecha}  |  Tasa BCV: Bs. ${fmtBs(h.tasa_bcv)}`
  );
  lines.push(`Tercero: ${h.proveedor_nombre || 'CLIENTE / GENERAL'} (${h.proveedor_rif || '-'})  |  Responsable: ${h.usuario_responsable || '-'}`);
  lines.push(`Observaciones: ${h.observaciones || '-'}`);
  lines.push('-'.repeat(118));
  lines.push([_padR('CODIGO', 14), _padR('DESCRIPCION', 36), _padL('CANT.', 10), _padL('UNIT. BS', 14), _padL('BASE BS', 15), _padL('IVA BS', 13), _padL('TOTAL BS', 16)].join(' | '));
  lines.push('-'.repeat(118));
  let sBase = 0, sIva = 0, sTot = 0, sTotDiv = 0;
  for (const it of items) {
    const pBs = Number(it.precio_unitario_bs || it.costo_unitario_bs || it.costo_ves_efectivo || 0);
    const bBs = Number(it.base_imponible_bs || it.subtotal_ves || (Number(it.cantidad || 0) * pBs));
    const iBs = Number(it.monto_iva_bs || 0);
    const tBs = Number(it.total_linea_bs || (bBs + iBs));
    const tDiv = Number(it.total_linea_divisa || 0);
    sBase += bBs; sIva += iBs; sTot += tBs; sTotDiv += tDiv;
    lines.push([
      _padR(it.codigo, 14), _padR(it.descripcion, 36),
      _padL(`${it.cantidad} ${it.unidad_medida || ''}`.trim(), 10),
      _padL(fmtBs(pBs), 14), _padL(fmtBs(bBs), 15), _padL(fmtBs(iBs), 13), _padL(fmtBs(tBs), 16)
    ].join(' | '));
  }
  lines.push('-'.repeat(118));
  lines.push(`TOTALES  |  BASE: Bs. ${fmtBs(sBase)}  |  IVA: Bs. ${fmtBs(sIva)}  |  TOTAL: Bs. ${fmtBs(sTot)}  (Ref: $${fmtUsd(sTotDiv)} USD)`);
  lines.push('='.repeat(118));
  const fileName = `COMPROBANTE_MOV_${h.id}_${String(h.numero_documento || '').replace(/[^A-Za-z0-9_-]/g, '')}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Comprobante TXT descargado: ${fileName}`, 'success');
}
window.exportarMovimientoComprobanteTxt = exportarMovimientoComprobanteTxt;

function imprimirMovimientoComprobantePdf() {
  if (!currentMovDetailData || !currentMovDetailData.header) {
    showToast('No hay comprobante cargado para imprimir.', 'warning');
    return;
  }
  const h = currentMovDetailData.header;
  const items = Array.isArray(currentMovDetailData.items) ? currentMovDetailData.items : (currentMovDetailData.detalles || []);
  let sBaseBs = 0, sBaseDiv = 0, sIvaBs = 0, sIvaDiv = 0, sTotBs = 0, sTotDiv = 0;
  const rowsHtml = items.map((it, idx) => {
    const pBs = Number(it.precio_unitario_bs || it.costo_unitario_bs || it.costo_ves_efectivo || 0);
    const pDiv = Number(it.precio_unitario_divisa || it.costo_unitario_divisa || it.costo_unitario_usd || 0);
    const bBs = Number(it.base_imponible_bs || it.subtotal_ves || (Number(it.cantidad || 0) * pBs));
    const bDiv = Number(it.base_imponible_divisa || it.subtotal_usd || (Number(it.cantidad || 0) * pDiv));
    const iBs = Number(it.monto_iva_bs || 0);
    const iDiv = Number(it.monto_iva_divisa || 0);
    const tBs = Number(it.total_linea_bs || (bBs + iBs));
    const tDiv = Number(it.total_linea_divisa || (bDiv + iDiv));
    sBaseBs += bBs; sBaseDiv += bDiv; sIvaBs += iBs; sIvaDiv += iDiv; sTotBs += tBs; sTotDiv += tDiv;
    return `
      <tr>
        <td style="text-align:center;">${idx + 1}</td>
        <td style="font-family:monospace; font-weight:700; white-space:nowrap;">${escapeHtml(it.codigo)}</td>
        <td>${escapeHtml(it.descripcion)}</td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">${it.cantidad} ${escapeHtml(it.unidad_medida || 'UND')}</td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(pBs)}<br><span style="font-size:8px;color:#475569;">$${pDiv.toFixed(2)}</span></td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(bBs)}<br><span style="font-size:8px;color:#475569;">$${bDiv.toFixed(2)}</span></td>
        <td style="text-align:right; font-family:monospace; white-space:nowrap;">Bs. ${fmtBs(iBs)}<br><span style="font-size:8px;color:#475569;">$${iDiv.toFixed(2)}</span></td>
        <td style="text-align:right; font-family:monospace; font-weight:800; white-space:nowrap;">Bs. ${fmtBs(tBs)}<br><span style="font-size:8px;color:#059669;">$${tDiv.toFixed(2)}</span></td>
      </tr>`;
  }).join('');

  const printHtml = `
    <div class="print-preview-container seniat-official-doc">
      <div class="print-preview-header seniat-official-header">
        <div style="border-right:1px solid #cbd5e1; padding-right:10px; font-size:8.5px;">
          <div style="font-weight:900; color:#0f172a; white-space:nowrap;">INVERSIONES DG 67, C.A.</div>
          <div style="font-family:monospace; color:#334155;">RIF: J-50700865-7</div>
          <div style="color:#64748b;">Comprobante Auxiliar de Almacén</div>
        </div>
        <div style="text-align:center;">
          <div style="font-size:13px; font-weight:900; color:#0f172a;">COMPROBANTE DE MOVIMIENTO DE INVENTARIO #${h.id}</div>
          <div style="font-size:9px; font-weight:700; color:#334155;">${escapeHtml((h.subtipo || h.tipo || '').replace(/_/g, ' '))} • DOBLE EXPRESIÓN MONETARIA (ART. 177 RISLR)</div>
        </div>
        <div style="text-align:right; font-size:8.5px; border-left:1px solid #cbd5e1; padding-left:10px;">
          <div style="font-weight:800; color:#0f172a;">DOC: ${escapeHtml(h.numero_documento)}</div>
          <div>Control: ${escapeHtml(h.nro_control || '-')}</div>
          <div>Fecha: ${escapeHtml(h.fecha)}</div>
        </div>
      </div>
      <table class="seniat-f30-header-grid">
        <tr>
          <td><strong>TERCERO:</strong> ${escapeHtml(h.proveedor_nombre || 'CLIENTE / GENERAL')} (${escapeHtml(h.proveedor_rif || '-')})</td>
          <td><strong>RESPONSABLE:</strong> ${escapeHtml(h.usuario_responsable || '-')}</td>
          <td><strong>TASA BCV:</strong> Bs. ${fmtBs(h.tasa_bcv)} / ${escapeHtml(h.moneda_operacion || 'USD')}</td>
          <td><strong>MÉTODO:</strong> ${escapeHtml(h.metodo_valoracion || 'CPP')}</td>
        </tr>
        <tr><td colspan="4"><strong>OBSERVACIONES:</strong> ${escapeHtml(h.observaciones || 'Registro verificado en almacén')}</td></tr>
      </table>
      <table class="print-preview-table seniat-grid-table">
        <thead>
          <tr><th>#</th><th>CÓDIGO</th><th>DESCRIPCIÓN</th><th>CANTIDAD</th><th>UNIT. (BS/$)</th><th>BASE (BS/$)</th><th>IVA (BS/$)</th><th>TOTAL (BS/$)</th></tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr style="background:#f1f5f9; font-weight:900;">
            <td colspan="5" style="text-align:right;">TOTALES DEL COMPROBANTE:</td>
            <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(sBaseBs)}<br>($${sBaseDiv.toFixed(2)})</td>
            <td style="text-align:right; font-family:monospace;">Bs. ${fmtBs(sIvaBs)}<br>($${sIvaDiv.toFixed(2)})</td>
            <td style="text-align:right; font-family:monospace; color:#0f172a;">Bs. ${fmtBs(sTotBs)}<br>($${sTotDiv.toFixed(2)})</td>
          </tr>
        </tfoot>
      </table>
      <div class="print-footer-signatures seniat-3-signatures">
        <div><div class="sig-line">ENTREGADO / RECIBIDO POR</div><div style="font-size:8px; color:#475569;">Departamento de Almacén</div></div>
        <div><div class="sig-line">VERIFICADO POR</div><div style="font-size:8px; color:#475569;">Administración / Control Interno</div></div>
        <div><div class="sig-line">INVERSIONES DG 67, C.A.</div><div style="font-size:8px; color:#475569;">RIF: J-50700865-7</div></div>
      </div>
    </div>`;
  closeModal('modal-mov-detail');
  abrirModalImpresionFiscal(`Comprobante de Inventario #${h.id} — ${h.numero_documento}`, printHtml);
}
window.imprimirMovimientoComprobantePdf = imprimirMovimientoComprobantePdf;

async function exportarReporteMensualInventarioTxt() {
  if (!invReporteMensualData) await cargarReporteMensualInventario();
  const data = invReporteMensualData;
  if (!data) return;
  const per = document.getElementById('inv-rep-periodo')?.value || 'ANUAL_2026';
  const alm = document.getElementById('inv-rep-almacen')?.value || 'TODOS';
  const lines = _encabezadoTxtDG67(
    `REPORTE MENSUAL Y CONSOLIDADO DE INVENTARIO (ART. 177 RISLR) — ${data.etiquetaPeriodo || per}`,
    `Almacen: ${alm}  |  Rango: ${data.fechaInicio} al ${data.fechaFin}  |  Tasa BCV Corte: Bs. ${fmtBs(data.tasaBcvCorte)}`
  );
  if (invReporteVistaActiva === 'CONSOLIDADO') {
    lines.push([_padR('PERIODO', 8), _padR('MES', 18), _padL('TASA BCV', 10), _padL('INI. BS', 16), _padL('ENT. BS', 16), _padL('SAL. BS', 16), _padL('FINAL UND', 10), _padL('FINAL BS', 16)].join(' | '));
    lines.push('-'.repeat(118));
    for (const m of (data.resumen_mensual || [])) {
      lines.push([
        _padR(m.periodo, 8), _padR(m.nombre, 18), _padL(fmtBs(m.tasa_bcv), 10),
        _padL(fmtBs(m.saldo_inicial_ves), 16), _padL(fmtBs(m.entradas_ves), 16),
        _padL(fmtBs(m.salidas_ves), 16), _padL(Number(m.saldo_final_und || 0).toFixed(2), 10),
        _padL(fmtBs(m.saldo_final_ves), 16)
      ].join(' | '));
    }
  } else {
    lines.push([_padR('CODIGO', 13), _padR('DESCRIPCION', 32), _padL('INI.UND', 8), _padL('ENT.UND', 8), _padL('SAL.UND', 8), _padL('FIN.UND', 8), _padL('CPP BS', 13), _padL('FINAL BS', 16)].join(' | '));
    lines.push('-'.repeat(118));
    for (const it of (data.items || [])) {
      lines.push([
        _padR(it.codigo, 13), _padR(it.descripcion, 32),
        _padL(Number(it.cant_inicial || 0).toFixed(2), 8), _padL(Number(it.cant_entradas || 0).toFixed(2), 8),
        _padL(Number(it.cant_salidas || 0).toFixed(2), 8), _padL(Number(it.cant_final || 0).toFixed(2), 8),
        _padL(fmtBs(it.costo_promedio_ves), 13), _padL(fmtBs(it.monto_final_ves), 16)
      ].join(' | '));
    }
  }
  lines.push('='.repeat(118));
  const fileName = `DG67_LIBRO_INVENTARIO_${per}_${alm}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Archivo TXT descargado: ${fileName}`, 'success');
}
window.exportarReporteMensualInventarioTxt = exportarReporteMensualInventarioTxt;

function exportarLibroComprasTxt() {
  const periodo = document.getElementById('compras-periodo-select')?.value || getPeriodoActivoFiscal();
  const compras = fiscalStateNew.compras || [];
  if (compras.length === 0) {
    showToast('No hay compras registradas en el período para exportar en TXT.', 'warning');
    return;
  }
  const lines = _encabezadoTxtDG67(
    `LIBRO ESPECIAL DE COMPRAS IVA (ART. 75-76 RLIVA) — PERIODO ${periodo}`,
    `Total Operaciones: ${compras.length}`
  );
  lines.push([_padR('OP', 4), _padR('FECHA', 10), _padR('RIF', 13), _padR('PROVEEDOR', 28), _padR('FACTURA', 14), _padR('CONTROL', 12), _padL('BASE BS', 14), _padL('IVA BS', 12), _padL('TOTAL BS', 14)].join(' | '));
  lines.push('-'.repeat(118));
  let sBase = 0, sIva = 0, sTot = 0;
  compras.forEach((c, i) => {
    const b = Number(c.base_imponible_bs || 0), iv = Number(c.iva_bs || 0), t = Number(c.total_bs || (b + iv));
    sBase += b; sIva += iv; sTot += t;
    lines.push([
      _padR(c.nro_operacion || (i + 1), 4), _padR(c.fecha, 10), _padR(c.rif, 13), _padR(c.razon_social, 28),
      _padR(c.nro_factura, 14), _padR(c.nro_control || '-', 12), _padL(fmtBs(b), 14), _padL(fmtBs(iv), 12), _padL(fmtBs(t), 14)
    ].join(' | '));
  });
  lines.push('-'.repeat(118));
  lines.push(`TOTALES  |  BASE: Bs. ${fmtBs(sBase)}  |  CREDITO FISCAL IVA: Bs. ${fmtBs(sIva)}  |  TOTAL: Bs. ${fmtBs(sTot)}`);
  lines.push('='.repeat(118));
  const fileName = `LIBRO_COMPRAS_DG67_${periodo}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Libro de Compras TXT descargado: ${fileName}`, 'success');
}
window.exportarLibroComprasTxt = exportarLibroComprasTxt;

function exportarLibroVentasTxt() {
  const periodo = document.getElementById('ventas-periodo-select')?.value || getPeriodoActivoFiscal();
  const ventas = fiscalStateNew.ventas || [];
  if (ventas.length === 0) {
    showToast('No hay ventas registradas en el período para exportar en TXT.', 'warning');
    return;
  }
  const lines = _encabezadoTxtDG67(
    `LIBRO ESPECIAL DE VENTAS IVA (ART. 77-78 RLIVA) — PERIODO ${periodo}`,
    `Maquina Fiscal: Z0A0000176  |  Reportes Z: ${ventas.length}`
  );
  lines.push([_padR('FECHA', 10), _padR('REP. Z', 8), _padR('DESDE', 12), _padR('HASTA', 12), _padL('CANT', 5), _padR('ANULADAS', 16), _padL('EXENTO BS', 13), _padL('BASE BS', 14), _padL('DEBITO BS', 13), _padL('TOTAL BS', 15)].join(' | '));
  lines.push('-'.repeat(118));
  let sEx = 0, sBase = 0, sIva = 0, sTot = 0;
  for (const v of ventas) {
    const ex = Number(v.exento_bs || 0), b = Number(v.base_imponible_bs || 0), iv = Number(v.iva_bs || 0), t = Number(v.total_bs || (ex + b + iv));
    sEx += ex; sBase += b; sIva += iv; sTot += t;
    lines.push([
      _padR(v.fecha, 10), _padR(v.numero_reporte_z || '-', 8), _padR(v.factura_desde || '-', 12), _padR(v.factura_hasta || '-', 12),
      _padL(v.cantidad_comprobantes || 1, 5), _padR(v.facturas_anuladas_lista || '0', 16),
      _padL(fmtBs(ex), 13), _padL(fmtBs(b), 14), _padL(fmtBs(iv), 13), _padL(fmtBs(t), 15)
    ].join(' | '));
  }
  lines.push('-'.repeat(118));
  lines.push(`TOTALES  |  EXENTO: Bs. ${fmtBs(sEx)}  |  BASE: Bs. ${fmtBs(sBase)}  |  DEBITO IVA: Bs. ${fmtBs(sIva)}  |  TOTAL: Bs. ${fmtBs(sTot)}`);
  lines.push('='.repeat(118));
  const fileName = `LIBRO_VENTAS_DG67_${periodo}.txt`;
  descargarTxtOficialDG67(fileName, lines);
  showToast(`✅ Libro de Ventas TXT descargado: ${fileName}`, 'success');
}
window.exportarLibroVentasTxt = exportarLibroVentasTxt;

async function exportarRetencionesIslrTxt() {
  const periodo = document.getElementById('islr-periodo-select')?.value || getPeriodoActivoFiscal();
  try {
    const res = await fetch(`/api/islr/export-excel-data?periodo=${encodeURIComponent(periodo)}`);
    const rows = await res.json();
    if (!Array.isArray(rows) || rows.length === 0) {
      showToast('No hay comprobantes de retención ISLR para exportar en TXT.', 'warning');
      return;
    }
    const lines = _encabezadoTxtDG67(
      `RELACION DE COMPROBANTES DE RETENCION DE ISLR (DECRETO 1.808 / PA SNAT/2026/00093) — PERIODO ${periodo}`,
      `Total Renglones: ${rows.length}`
    );
    lines.push([_padR('COMPROBANTE', 15), _padR('RIF RETENIDO', 13), _padR('PROVEEDOR', 26), _padR('FACTURA', 13), _padR('COD', 4), _padL('BASE BS', 14), _padL('%', 5), _padL('RETENIDO BS', 14)].join(' | '));
    lines.push('-'.repeat(118));
    let sBase = 0, sRet = 0;
    for (const r of rows) {
      const b = Number(r['BASE IMPONIBLE (BS)'] || 0);
      const ret = Number(r['ISLR RETENIDO (BS)'] || 0);
      sBase += b; sRet += ret;
      lines.push([
        _padR(r['N° COMPROBANTE (14 DÍGITOS)'], 15), _padR(r['RIF SUJETO RETENIDO'], 13),
        _padR(r['RAZÓN SOCIAL PROVEEDOR'], 26), _padR(r['N° FACTURA'], 13),
        _padR(r['CÓD. CONCEPTO'], 4), _padL(fmtBs(b), 14),
        _padL(Number(r['% TARIFA ISLR'] || 0).toFixed(1), 5), _padL(fmtBs(ret), 14)
      ].join(' | '));
    }
    lines.push('-'.repeat(118));
    lines.push(`TOTALES  |  BASE OBJETO: Bs. ${fmtBs(sBase)}  |  TOTAL ISLR RETENIDO: Bs. ${fmtBs(sRet)}`);
    lines.push('='.repeat(118));
    const fileName = `RETENCIONES_ISLR_DG67_${periodo}.txt`;
    descargarTxtOficialDG67(fileName, lines);
    showToast(`✅ Retenciones ISLR TXT descargado: ${fileName}`, 'success');
  } catch (err) {
    showToast('Error generando TXT ISLR: ' + err.message, 'error');
  }
}
window.exportarRetencionesIslrTxt = exportarRetencionesIslrTxt;







