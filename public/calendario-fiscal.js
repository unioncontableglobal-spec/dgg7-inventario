/**
 * ============================================================================
 * SUMA+ | Unión Contable Global — Calendario Fiscal Corrido (Frontend)
 * ============================================================================
 * Fuente Única de Verdad en cliente sincronizada con GET /api/fiscal/calendario.
 * - Reloj oficial Venezuela (America/Caracas, UTC-4).
 * - Proyección infinita (2026-01 -> mes actual -> 2027+).
 * - Hidratación automática de todos los selectores de período de la app.
 * - Alerta persistente y no bloqueante de cierres fiscales pendientes.
 * - Vigilante diario automático ante cambio de día o mes calendario.
 */
(function (global) {
  'use strict';

  const TZ_VENEZUELA = 'America/Caracas';
  const PERIODO_INICIO_SISTEMA = '2026-01';
  const PERIODO_HISTORICO_CERRADO_HASTA = '2026-09';

  const MESES_ES = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
  ];

  const MESES_CORTO_ES = [
    'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
    'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
  ];

  function getRelojCaracas(now = new Date()) {
    const d = now instanceof Date ? now : new Date(now);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: TZ_VENEZUELA,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    }).formatToParts(d);

    const map = {};
    for (const p of parts) {
      if (p.type !== 'literal') map[p.type] = p.value;
    }

    const year = map.year || '2026';
    const month = map.month || '12';
    const day = map.day || '01';
    const hour = map.hour === '24' ? '00' : (map.hour || '00');
    const minute = map.minute || '00';
    const second = map.second || '00';
    const mesIdx = Math.max(0, Math.min(11, Number(month) - 1));

    return {
      tz: TZ_VENEZUELA,
      anio: Number(year),
      mes: Number(month),
      dia: Number(day),
      periodo: `${year}-${month}`,
      fecha: `${year}-${month}-${day}`,
      hora: `${hour}:${minute}:${second}`,
      fecha_ddmmyyyy: `${day}/${month}/${year}`,
      nombre_mes: MESES_ES[mesIdx],
      etiqueta_periodo: `${month} - ${MESES_ES[mesIdx]} ${year}`,
      nombre_periodo: `${MESES_ES[mesIdx]} ${year}`
    };
  }

  function esPeriodoValido(p) {
    return typeof p === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(p.trim());
  }

  function getUltimoDiaMes(periodo) {
    if (!esPeriodoValido(periodo)) return getRelojCaracas().fecha;
    const [y, m] = periodo.split('-').map(Number);
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  }

  function getPeriodoSiguiente(periodo) {
    if (!esPeriodoValido(periodo)) return null;
    let [y, m] = periodo.split('-').map(Number);
    m += 1;
    if (m > 12) { m = 1; y += 1; }
    return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
  }

  function formatearPeriodo(periodo, estilo = 'largo') {
    if (!esPeriodoValido(periodo)) return String(periodo || '');
    const [yStr, mStr] = periodo.split('-');
    const mesIdx = Number(mStr) - 1;
    const mesNombre = MESES_ES[mesIdx] || mStr;
    const mesCorto = MESES_CORTO_ES[mesIdx] || mStr;

    if (estilo === 'nombre') return `${mesNombre} ${yStr}`;
    if (estilo === 'corto') return `${mesCorto} ${yStr}`;
    if (estilo === 'islr') return `${yStr} - ${mStr} (${mesNombre} ${yStr})`;
    if (estilo === 'staging') return `${periodo} (${mesNombre} ${yStr})`;
    if (estilo === 'corte') {
      const ultimo = getUltimoDiaMes(periodo);
      const [uy, um, ud] = ultimo.split('-');
      return `${mStr} - ${mesNombre} ${yStr} (Corte ${ud}/${um}/${uy})`;
    }
    return `${mStr} - ${mesNombre} ${yStr}`;
  }

  function generarRango(desde = PERIODO_INICIO_SISTEMA, hasta = getRelojCaracas().periodo) {
    const start = esPeriodoValido(desde) ? desde : PERIODO_INICIO_SISTEMA;
    const end = esPeriodoValido(hasta) ? hasta : getRelojCaracas().periodo;
    if (start > end) return [end];
    const out = [];
    let cur = start;
    let guard = 0;
    while (cur && cur <= end && guard < 1200) {
      out.push(cur);
      cur = getPeriodoSiguiente(cur);
      guard++;
    }
    return out;
  }

  // Estado reactivo local (inicializado inmediatamente con reloj Caracas)
  const relojInit = getRelojCaracas();
  const state = {
    cargadoDesdeAPI: false,
    reloj_caracas: relojInit,
    periodo_activo: relojInit.periodo,
    fecha_activa: relojInit.fecha,
    periodo_inicio: PERIODO_INICIO_SISTEMA,
    periodos: generarRango(PERIODO_INICIO_SISTEMA, relojInit.periodo).map(p => ({
      periodo: p,
      etiqueta: formatearPeriodo(p, 'largo'),
      nombre: formatearPeriodo(p, 'nombre'),
      corto: formatearPeriodo(p, 'corto'),
      etiqueta_corte: formatearPeriodo(p, 'corte'),
      etiqueta_islr: formatearPeriodo(p, 'islr'),
      fecha_inicio: `${p}-01`,
      fecha_corte: getUltimoDiaMes(p),
      estatus: p <= PERIODO_HISTORICO_CERRADO_HASTA ? 'DECLARADO' : 'EN_PROCESO',
      solo_lectura: p <= PERIODO_HISTORICO_CERRADO_HASTA,
      es_actual: p === relojInit.periodo,
      es_pendiente_cierre: p < relojInit.periodo && p > PERIODO_HISTORICO_CERRADO_HASTA
    })),
    cierres_pendientes: [],
    alerta_cierre: null,
    parametros_fiscales: {
      alicuota_iva_general: '16.00',
      alicuota_iva_reducida: '8.00',
      alicuota_igtf: '3.00',
      zona_horaria: TZ_VENEZUELA
    },
    listeners: []
  };

  function getPeriodoActivo() {
    return state.periodo_activo || getRelojCaracas().periodo;
  }

  /**
   * Devuelve el período fiscal que corresponde declarar/trabajar por defecto:
   * si existe un mes anterior pendiente de cierre/declaración (ej. Noviembre 2026),
   * se posiciona automáticamente en ese mes pendiente; cuando todos los previos
   * están declarados, se posiciona en el mes calendario actual.
   */
  function getPeriodoDeclaracionActivo() {
    if (Array.isArray(state.cierres_pendientes) && state.cierres_pendientes.length > 0) {
      const p0 = state.cierres_pendientes[0]?.periodo;
      if (esPeriodoValido(p0)) return p0;
    }
    const pend = (state.periodos || []).find(p => p.es_pendiente_cierre && !p.solo_lectura);
    if (pend && esPeriodoValido(pend.periodo)) return pend.periodo;
    return getPeriodoActivo();
  }

  function getFechaActiva() {
    return state.fecha_activa || getRelojCaracas().fecha;
  }

  function getPeriodos() {
    return state.periodos.slice();
  }

  function getCierresPendientes() {
    return state.cierres_pendientes.slice();
  }

  function getPeriodoInfo(periodo) {
    return state.periodos.find(x => x.periodo === periodo) || null;
  }

  function esSoloLectura(periodo) {
    if (!esPeriodoValido(periodo)) return false;
    if (periodo <= PERIODO_HISTORICO_CERRADO_HASTA) return true;
    const info = getPeriodoInfo(periodo);
    return info ? Boolean(info.solo_lectura) : false;
  }

  function badgeTextoEstado(pInfo) {
    if (pInfo.solo_lectura) return ' (Declarado 🔒)';
    if (pInfo.es_actual) return ' (Mes Actual 🟢)';
    if (pInfo.es_pendiente_cierre) return ' (Pendiente Cierre ⚠️)';
    return ' (En Curso)';
  }

  /**
   * Hidrata un <select> individual preservando selección previa válida si `preservarSeleccion` es true.
   */
  function poblarSelect(selectId, cfg) {
    const el = document.getElementById(selectId);
    if (!el) return;

    const prevVal = el.dataset.userSelected === '1' ? el.value : null;
    const periodos = cfg.orden === 'asc'
      ? state.periodos.slice()
      : state.periodos.slice().reverse();

    const options = [];

    if (cfg.prependOptions) {
      for (const opt of cfg.prependOptions) {
        options.push(opt);
      }
    }

    for (const p of periodos) {
      let value = p.periodo;
      let label = p.etiqueta;

      if (cfg.tipo === 'fecha_corte') {
        value = p.fecha_corte;
        const sufijo = p.periodo.endsWith('-12') ? ' (Anual)' : '';
        label = `📅 Cierre ${p.nombre}${sufijo}`;
      } else if (cfg.tipo === 'con_estado') {
        label = `${p.es_actual ? '📅 ' : ''}${p.etiqueta}${badgeTextoEstado(p)}`;
      } else if (cfg.tipo === 'islr') {
        label = `${p.etiqueta_islr}${p.solo_lectura ? ' 🔒' : (p.es_actual ? ' 🟢' : ' ⚠️')}`;
      } else if (cfg.tipo === 'corte_reporte') {
        label = `${p.etiqueta_corte}${p.es_actual ? ' 🟢' : ''}`;
      } else if (cfg.tipo === 'staging') {
        label = `${formatearPeriodo(p.periodo, 'staging')}${p.es_actual ? ' 🟢' : ''}`;
      } else if (cfg.tipo === 'simple_estado') {
        label = `${p.etiqueta}${p.es_actual ? ' (Actual)' : (p.es_pendiente_cierre ? ' ⚠️' : '')}`;
      }

      options.push({ value, label });
    }

    if (cfg.appendOptions) {
      for (const opt of cfg.appendOptions) {
        options.push(opt);
      }
    }

    el.innerHTML = '';
    for (const opt of options) {
      const o = document.createElement('option');
      o.value = opt.value;
      o.textContent = opt.label;
      el.appendChild(o);
    }

    // Marcar cuando el usuario cambie manualmente el selector
    if (!el.dataset.calBound) {
      el.dataset.calBound = '1';
      el.addEventListener('change', () => {
        el.dataset.userSelected = '1';
      });
    }

    const defaultVal = typeof cfg.defaultValue === 'function'
      ? cfg.defaultValue(state)
      : cfg.defaultValue;

    const target = (prevVal && options.some(o => o.value === prevVal))
      ? prevVal
      : (defaultVal !== undefined && options.some(o => o.value === defaultVal) ? defaultVal : (options[0]?.value ?? ''));

    el.value = target;
  }

  /**
   * Hidrata TODOS los selectores de período del sistema desde la Fuente Única.
   */
  function hydratarTodosLosSelects() {
    const activo = getPeriodoActivo();
    const periodoDecl = getPeriodoDeclaracionActivo();
    const aniosUnicos = Array.from(new Set(state.periodos.map(p => p.periodo.slice(0, 4)))).sort().reverse();
    const opcionesAnuales = aniosUnicos.map(y => ({
      value: `ANUAL_${y}`,
      label: `📅 Consolidado Anual Ene – Dic ${y} (Mes a Mes)`
    }));

    const mapaSelects = {
      'inv-periodo-corte': {
        orden: 'asc',
        tipo: 'fecha_corte',
        prependOptions: [
          { value: '', label: '📌 Inventario al Día (Tiempo Real)' },
          { value: '2025-12-31', label: '🏁 Inventario Inicial (31/12/2025)' }
        ],
        defaultValue: ''
      },
      'filtro-cruce-entradas-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        appendOptions: [{ value: 'TODOS', label: 'Todos los Períodos' }],
        defaultValue: periodoDecl
      },
      'cruce-salidas-filtro-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        appendOptions: [{ value: 'TODOS', label: 'Todos los Períodos' }],
        defaultValue: periodoDecl
      },
      'compras-periodo-select': {
        orden: 'desc',
        tipo: 'con_estado',
        appendOptions: [{ value: 'TODOS', label: 'Todos los Períodos' }],
        defaultValue: periodoDecl
      },
      'ventas-periodo-select': {
        orden: 'desc',
        tipo: 'con_estado',
        appendOptions: [{ value: 'TODOS', label: 'Todos los Períodos' }],
        defaultValue: periodoDecl
      },
      'decl-periodo-select': {
        orden: 'desc',
        tipo: 'con_estado',
        defaultValue: periodoDecl
      },
      'islr-periodo-select': {
        orden: 'desc',
        tipo: 'con_estado',
        appendOptions: [{ value: 'TODOS', label: 'Todos los Períodos' }],
        defaultValue: periodoDecl
      },
      'm-comp-filtro-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        prependOptions: [{ value: 'TODOS', label: '📅 Todos los Meses (Pendientes)' }],
        defaultValue: 'TODOS'
      },
      'm-comp-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        defaultValue: periodoDecl
      },
      'm-vent-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        defaultValue: periodoDecl
      },
      'apertura-acta-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        defaultValue: activo
      },
      'filtro-tienda-ent-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        prependOptions: [{ value: 'TODOS', label: '📅 Todos los Meses' }],
        defaultValue: 'TODOS'
      },
      'filtro-tienda-sal-periodo': {
        orden: 'desc',
        tipo: 'simple_estado',
        prependOptions: [{ value: 'TODOS', label: '📅 Todos los Meses' }],
        defaultValue: 'TODOS'
      },
      'm-islr-periodo': {
        orden: 'desc',
        tipo: 'islr',
        defaultValue: periodoDecl
      },
      'inv-rep-periodo': {
        orden: 'asc',
        tipo: 'corte_reporte',
        prependOptions: [
          ...opcionesAnuales,
          { value: '2025-12', label: '🏁 Inventario Inicial (31/12/2025)' }
        ],
        defaultValue: activo
      },
      'staging-periodo-select': {
        orden: 'desc',
        tipo: 'staging',
        defaultValue: periodoDecl
      },
      'sel-periodo': {
        orden: 'asc',
        tipo: 'simple_estado',
        prependOptions: [
          ...aniosUnicos.map(y => ({ value: `ANUAL_${y}`, label: `📅 Ejercicio Fiscal ${y} (Acumulado Ene–Dic)` })),
          { value: 'HISTORICO', label: `🗂️ Histórico Completo (Dic 2025 – ${formatearPeriodo(activo, 'corto')})` },
          { value: '2025-12', label: '🏁 Inventario Inicial al 31/12/2025' }
        ],
        appendOptions: [
          { value: 'RANGO', label: '📆 Rango de Fechas Personalizado' }
        ],
        defaultValue: `ANUAL_${activo.slice(0, 4)}`
      }
    };

    for (const [id, cfg] of Object.entries(mapaSelects)) {
      poblarSelect(id, cfg);
    }
    hydratarBarrasMesesRapidos();

    const inpHasta = document.getElementById('inp-hasta');
    if (inpHasta && inpHasta.value === '2026-12-31') {
      inpHasta.value = getUltimoDiaMes(activo);
    }
    const lblEjercicioAnio = document.getElementById('topbar-ejercicio-anio');
    if (lblEjercicioAnio) {
      lblEjercicioAnio.textContent = activo.slice(0, 4);
    }

    // Actualizar etiqueta de resumen de cierre si existe
    const lblResumenCierre = document.getElementById('cierre-resumen-periodo');
    if (lblResumenCierre && lblResumenCierre.textContent.trim() === 'Octubre 2026') {
      lblResumenCierre.textContent = formatearPeriodo(periodoDecl, 'nombre');
    }
  }

  function actualizarBadgeMesBar(barId, activePeriodo) {
    const bar = document.getElementById(barId);
    if (!bar) return;
    const badge = bar.querySelector('[data-mes-activo-badge="1"]');
    if (!badge) return;

    if (!activePeriodo || activePeriodo === 'TODOS') {
      badge.textContent = '📚 VIENDO: TODOS LOS PERÍODOS';
      badge.style.background = '#0B2447';
      badge.style.color = '#FFFFFF';
      badge.style.borderColor = '#1D5B9E';
      return;
    }

    const meta = (state.periodos || []).find(p => p.periodo === activePeriodo);
    const nombreMes = (meta?.nombre || formatearPeriodo(activePeriodo, 'nombre')).toUpperCase();
    if (meta?.solo_lectura) {
      badge.textContent = `🔒 ${nombreMes} • DECLARADO`;
      badge.style.background = '#ecfdf5';
      badge.style.color = '#065f46';
      badge.style.borderColor = '#10b981';
    } else if (meta?.es_pendiente_cierre) {
      badge.textContent = `⚠️ ${nombreMes} • PENDIENTE DECLARACIÓN`;
      badge.style.background = '#fef3c7';
      badge.style.color = '#92400e';
      badge.style.borderColor = '#f59e0b';
    } else {
      badge.textContent = `🟢 ${nombreMes} • MES EN CURSO`;
      badge.style.background = '#e0f2fe';
      badge.style.color = '#0B2447';
      badge.style.borderColor = '#19A7CE';
    }
  }

  function hydratarBarrasMesesRapidos() {
    const periodoDecl = getPeriodoDeclaracionActivo();
    const barras = [
      { id: 'pills-compras-bar', selectId: 'compras-periodo-select', onClickFn: (p) => `seleccionarMesRapido('compras','${p}')`, incluyeTodos: true },
      { id: 'pills-ventas-bar', selectId: 'ventas-periodo-select', onClickFn: (p) => `seleccionarMesRapido('ventas','${p}')`, incluyeTodos: true },
      { id: 'pills-decl-bar', selectId: 'decl-periodo-select', onClickFn: (p) => `seleccionarMesRapido('decl','${p}')`, incluyeTodos: false },
      { id: 'pills-cruce-bar', selectId: 'cruce-periodo-select', onClickFn: (p) => `seleccionarMesCruce('${p}')`, incluyeTodos: false },
      { id: 'pills-islr-bar', selectId: 'islr-periodo-select', onClickFn: (p) => `seleccionarMesRapidoISLR('${p}')`, incluyeTodos: true }
    ];

    for (const cfg of barras) {
      const bar = document.getElementById(cfg.id);
      if (!bar) continue;

      const sel = document.getElementById(cfg.selectId);
      const activePer = (sel && sel.value) ? sel.value : periodoDecl;

      const botonesHtml = (state.periodos || []).map(p => {
        const [, mm] = p.periodo.split('-');
        const mesCorto = MESES_CORTO_ES[Number(mm) - 1] || mm;
        const icono = p.solo_lectura ? '🔒' : (p.es_pendiente_cierre ? '⚠️' : (p.es_actual ? '🟢' : ''));
        const isAct = p.periodo === activePer;
        const borderStyle = p.es_pendiente_cierre
          ? 'border:1.5px solid #f59e0b; font-weight:800;'
          : (p.es_actual ? 'border:1.5px solid #19A7CE; font-weight:800;' : 'border:1px solid #cbd5e1;');
        const activeStyle = isAct
          ? 'background:#0B2447; color:#ffffff; box-shadow:0 2px 6px rgba(11,36,71,0.28); font-weight:800;'
          : 'background:#ffffff; color:#0B2447;';
        return `<button type="button" class="btn btn-sm month-pill-btn${isAct ? ' active' : ''}" data-periodo="${p.periodo}" onclick="${cfg.onClickFn(p.periodo)}" style="${borderStyle} ${activeStyle}">${mm} ${mesCorto}${icono ? ' ' + icono : ''}</button>`;
      }).join('');

      const btnTodosHtml = cfg.incluyeTodos
        ? `<button type="button" class="btn btn-sm month-pill-btn${activePer === 'TODOS' ? ' active' : ''}" data-periodo="TODOS" onclick="${cfg.onClickFn('TODOS')}" style="${activePer === 'TODOS' ? 'background:#0B2447; color:#ffffff; font-weight:800;' : 'background:#ffffff; color:#0B2447; border:1px solid #cbd5e1;'}">📚 Todos</button>`
        : '';

      bar.innerHTML = `
        <span data-mes-activo-badge="1" style="display:inline-flex; align-items:center; gap:5px; font-size:0.78rem; font-weight:800; padding:5px 11px; border-radius:8px; border:1.5px solid #1D5B9E; margin-right:6px; letter-spacing:0.02em; white-space:nowrap;"></span>
        <div style="display:flex; flex-wrap:wrap; gap:5px; align-items:center;">
          ${botonesHtml}
          ${btnTodosHtml}
        </div>
      `;

      actualizarBadgeMesBar(cfg.id, activePer);
    }
  }

  /**
   * Navega directo a la vista de Declaración Forma 30 del período pendiente seleccionado.
   */
  function irACierrePendiente(periodo) {
    try {
      const navDecl = document.querySelector('[data-view="declaraciones"], [onclick*="declaraciones"]');
      if (navDecl) navDecl.click();
      else if (typeof global.switchView === 'function') global.switchView('declaraciones');

      setTimeout(() => {
        const sel = document.getElementById('decl-periodo-select');
        if (sel && periodo) {
          sel.value = periodo;
          sel.dataset.userSelected = '1';
          if (typeof global.loadDeclaracionDetalle === 'function') {
            global.loadDeclaracionDetalle(periodo);
          } else {
            sel.dispatchEvent(new Event('change'));
          }
        }
      }, 120);
    } catch (e) {
      console.warn('[CalendarioFiscal] No se pudo navegar a cierre pendiente:', e);
    }
  }

  /**
   * Renderiza reloj oficial America/Caracas y recordatorio persistente de cierres pendientes.
   */
  function renderizarBarraYAlertas() {
    const reloj = getRelojCaracas();

    // 1. Insignia de fecha/período Caracas en encabezado (si existe el contenedor)
    const clockSlot = document.getElementById('calendario-caracas-badge');
    if (clockSlot) {
      clockSlot.innerHTML = `<span style="display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;background:#eff6ff;border:1px solid #bfdbfe;color:#0B2447;font-size:0.75rem;font-weight:700;" title="Zona horaria oficial Venezuela (America/Caracas, UTC-4)">
        <span>🇻🇪</span>
        <span>${reloj.fecha_ddmmyyyy}</span>
        <span style="color:#1D5B9E;">| ${reloj.nombre_periodo}</span>
      </span>`;
    }

    // 2. Banner persistente (no bloqueante) de cierres fiscales pendientes
    let banner = document.getElementById('alerta-cierres-pendientes-bar');
    if (!banner) {
      const mainHost = document.querySelector('.main-content') || document.querySelector('main') || document.body;
      if (mainHost) {
        banner = document.createElement('div');
        banner.id = 'alerta-cierres-pendientes-bar';
        mainHost.insertBefore(banner, mainHost.firstChild);
      }
    }

    if (!banner) return;

    const pendientes = state.cierres_pendientes || [];
    if (pendientes.length === 0) {
      banner.style.display = 'none';
      banner.innerHTML = '';
      return;
    }

    const masAntiguo = pendientes[0];
    const botonesMeses = pendientes.map(p => (
      `<button type="button" onclick="window.CalendarioFiscal.irACierrePendiente('${p.periodo}')"
        style="background:#fff;color:#92400e;border:1px solid #f59e0b;border-radius:6px;padding:3px 9px;font-size:0.74rem;font-weight:800;cursor:pointer;">
        📋 Cerrar ${p.nombre}
      </button>`
    )).join(' ');

    banner.style.display = 'flex';
    banner.style.cssText = 'display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin:0 0 14px 0;padding:10px 14px;border-radius:10px;background:linear-gradient(90deg,#fffbeb,#fef3c7);border:1.5px solid #f59e0b;color:#78350f;font-size:0.8rem;box-shadow:0 2px 6px rgba(245,158,11,0.12);';
    banner.innerHTML = `
      <div style="display:flex;align-items:center;gap:8px;flex:1;min-width:260px;">
        <span style="font-size:1.1rem;">⚠️</span>
        <div>
          <strong style="color:#92400e;">Recordatorio de Cierre Fiscal Pendiente:</strong>
          <span>${pendientes.length === 1 ? 'El período' : 'Los períodos'} <strong>${pendientes.map(p => p.nombre).join(', ')}</strong> aún no ${pendientes.length === 1 ? 'está declarado/cerrado' : 'están declarados/cerrados'}.</span>
          <span style="color:#065f46;font-weight:700;margin-left:4px;">✔ Operación diaria de ${reloj.nombre_periodo} habilitada.</span>
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
        ${botonesMeses}
        <button type="button" onclick="window.CalendarioFiscal.ejecutarPreCierreRapido('${masAntiguo.periodo}')"
          style="background:#1D5B9E;color:#fff;border:none;border-radius:6px;padding:4px 10px;font-size:0.74rem;font-weight:700;cursor:pointer;"
          title="Ejecuta auditoría rápida de cruce Compras/Ventas antes de marcar DECLARADO en Forma 30">
          🔍 Pre-cierre rápido
        </button>
        <button type="button" onclick="window.CalendarioFiscal.irACierrePendiente('${masAntiguo.periodo}')"
          style="background:#0B2447;color:#fff;border:none;border-radius:6px;padding:4px 10px;font-size:0.74rem;font-weight:700;cursor:pointer;">
          Ir a Forma 30 →
        </button>
      </div>
    `;
  }

  function cerrarModalPreCierre() {
    const m = document.getElementById('modal-precierre-rapido-cal');
    if (m) m.style.display = 'none';
  }

  /**
   * Auditoría de Pre-cierre rápido: ejecuta GET /api/cruce/doble-via para un período
   * pendiente y presenta diagnóstico ejecutivo antes de declarar la Forma 30.
   */
  async function ejecutarPreCierreRapido(periodoParam) {
    const pendientes = state.cierres_pendientes || [];
    const periodo = periodoParam || pendientes[0]?.periodo || getPeriodoActivo();
    const nombre = formatearPeriodo(periodo, 'nombre');

    let modal = document.getElementById('modal-precierre-rapido-cal');
    if (!modal) {
      modal = document.createElement('div');
      modal.id = 'modal-precierre-rapido-cal';
      modal.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(11,36,71,0.58);display:flex;align-items:center;justify-content:center;padding:16px;';
      modal.addEventListener('click', (e) => { if (e.target === modal) cerrarModalPreCierre(); });
      document.body.appendChild(modal);
    }

    const selectorHtml = pendientes.length > 1
      ? `<select onchange="window.CalendarioFiscal.ejecutarPreCierreRapido(this.value)" style="padding:4px 8px;border-radius:6px;border:1px solid #cbd5e1;font-size:0.78rem;font-weight:700;color:#0B2447;">
          ${pendientes.map(p => `<option value="${p.periodo}" ${p.periodo === periodo ? 'selected' : ''}>${p.etiqueta}</option>`).join('')}
        </select>`
      : `<span style="font-size:0.78rem;font-weight:700;color:#19A7CE;">${formatearPeriodo(periodo, 'largo')}</span>`;

    modal.style.display = 'flex';
    modal.innerHTML = `
      <div style="background:#fff;border-radius:14px;max-width:620px;width:100%;overflow:hidden;box-shadow:0 20px 45px rgba(11,36,71,0.28);border:1px solid #e2e8f0;">
        <div style="background:#0B2447;color:#fff;padding:14px 18px;display:flex;align-items:center;justify-content:space-between;gap:10px;">
          <div>
            <div style="font-size:0.95rem;font-weight:800;">🔍 Pre-Cierre Rápido Fiscal — ${nombre}</div>
            <div style="font-size:0.72rem;color:#cbd5e1;">Auditoría automática de cruce Compras/Ventas vs. Inventario (SUMA+)</div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;">
            ${selectorHtml}
            <button type="button" onclick="window.CalendarioFiscal.cerrarModalPreCierre()" style="background:transparent;border:none;color:#fff;font-size:1.2rem;cursor:pointer;line-height:1;">✕</button>
          </div>
        </div>
        <div id="precierre-rapido-body" style="padding:18px;font-size:0.84rem;color:#334155;">
          <div style="text-align:center;padding:24px 0;color:#1D5B9E;font-weight:700;">⏳ Auditando cruce doble vía de ${nombre}...</div>
        </div>
      </div>
    `;

    const body = document.getElementById('precierre-rapido-body');
    try {
      const resp = await fetch(`/api/cruce/doble-via?periodo=${encodeURIComponent(periodo)}`, { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      const ck = data?.compras?.kpis || {};
      const vk = data?.ventas?.kpis || {};
      const comprasPend = Number(ck.compras_pendientes_almacen || 0);
      const entSinFac = Number(ck.entradas_pendientes_fiscal || data?.compras?.entradas_pendientes_fiscal?.length || 0);
      const facFaltantes = Number(vk.total_facturas_faltantes || 0);
      const salSinZ = Number(data?.ventas?.salidas_pendientes_ucg?.length || 0);
      const difBs = Number(vk.diferencia_total_bs || 0);
      const totalAlertas = comprasPend + entSinFac + facFaltantes + salSinZ + (Math.abs(difBs) > 0.05 ? 1 : 0);

      const okBanner = totalAlertas === 0
        ? `<div style="background:#ecfdf5;border:1.5px solid #10b981;color:#065f46;padding:10px 12px;border-radius:8px;font-weight:700;margin-bottom:14px;">✅ Auditoría limpia: Compras y Ventas conciliadas al 100%. Período listo para declarar Forma 30.</div>`
        : `<div style="background:#fffbeb;border:1.5px solid #f59e0b;color:#92400e;padding:10px 12px;border-radius:8px;font-weight:700;margin-bottom:14px;">⚠️ Se detectaron ${totalAlertas} punto(s) por conciliar antes de sellar ${nombre} como DECLARADO.</div>`;

      const fmtBs = (v) => Number(v || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

      body.innerHTML = `
        ${okBanner}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px;">
          <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#f8fafc;">
            <div style="font-size:0.74rem;font-weight:800;color:#0B2447;text-transform:uppercase;margin-bottom:8px;">📦 Compras vs. Entradas</div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Facturas Libro Compras:</span><strong>${Number(ck.total_compras_fiscales || 0)}</strong></div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Conciliadas con Almacén:</span><strong style="color:#059669;">${Number(ck.compras_conciliadas || 0)}</strong></div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Pendientes de ingreso:</span><strong style="color:${comprasPend > 0 ? '#dc2626' : '#059669'};">${comprasPend}</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Entradas sin factura fiscal:</span><strong style="color:${entSinFac > 0 ? '#d97706' : '#059669'};">${entSinFac}</strong></div>
          </div>
          <div style="border:1px solid #e2e8f0;border-radius:10px;padding:12px;background:#f8fafc;">
            <div style="font-size:0.74rem;font-weight:800;color:#0B2447;text-transform:uppercase;margin-bottom:8px;">🧾 Ventas Z vs. Salidas</div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Reportes Z conciliados:</span><strong>${Number(vk.reportes_conciliados || 0)} / ${Number(vk.total_reportes_z || 0)} (${Number(vk.porcentaje_conciliado || 0)}%)</strong></div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Facturas faltantes DG67:</span><strong style="color:${facFaltantes > 0 ? '#dc2626' : '#059669'};">${facFaltantes}</strong></div>
            <div style="display:flex;justify-content:space-between;margin-bottom:4px;"><span>Salidas sin Reporte Z:</span><strong style="color:${salSinZ > 0 ? '#d97706' : '#059669'};">${salSinZ}</strong></div>
            <div style="display:flex;justify-content:space-between;"><span>Diferencia montos (Bs.):</span><strong style="color:${Math.abs(difBs) > 0.05 ? '#dc2626' : '#059669'};">${fmtBs(difBs)}</strong></div>
          </div>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;border-top:1px solid #e2e8f0;padding-top:12px;">
          <button type="button" onclick="window.CalendarioFiscal.cerrarModalPreCierre()"
            style="background:#f1f5f9;color:#334155;border:1px solid #cbd5e1;border-radius:8px;padding:7px 14px;font-size:0.8rem;font-weight:700;cursor:pointer;">
            Cerrar
          </button>
          <button type="button" onclick="window.CalendarioFiscal.cerrarModalPreCierre(); window.CalendarioFiscal.irACierrePendiente('${periodo}');"
            style="background:#0B2447;color:#fff;border:none;border-radius:8px;padding:7px 14px;font-size:0.8rem;font-weight:700;cursor:pointer;">
            📋 Abrir Forma 30 (${nombre}) →
          </button>
        </div>
      `;
    } catch (err) {
      body.innerHTML = `<div style="background:#fef2f2;border:1px solid #ef4444;color:#991b1b;padding:12px;border-radius:8px;">No se pudo ejecutar el pre-cierre rápido: ${err?.message || err}</div>`;
    }
  }

  async function autoSincronizarBcvHoy() {
    try {
      const resp = await fetch('/api/tasas-bcv/sincronizar?auto=1', { cache: 'no-store' });
      if (!resp.ok) return;
      const data = await resp.json();
      if (data && data.ok && data.tasa_bcv) {
        state.parametros_fiscales.tasa_bcv_vigente = data.tasa_bcv;
        state.parametros_fiscales.fecha_tasa_bcv = data.fecha;
        try {
          localStorage.setItem('dg67_tasa_bcv_activa', JSON.stringify({ tasa_bcv: Number(data.tasa_bcv), fecha: data.fecha }));
        } catch (_) {}
        if (data.actualizada) {
          const inpTasa = document.getElementById('daily-bcv-input');
          const inpFecha = document.getElementById('daily-bcv-fecha-input');
          if (inpTasa) inpTasa.value = Number(data.tasa_bcv).toFixed(4);
          if (inpFecha && data.fecha) inpFecha.value = data.fecha;
          if (typeof global.loadDashboard === 'function') global.loadDashboard();
        }
      }
    } catch (_) {
      // Silencioso si no hay conexión externa; mantiene la última tasa vigente en BD
    }
  }

  /**
   * Sincroniza con GET /api/fiscal/calendario (auto-apertura + cierres pendientes + BCV).
   */
  async function cargarDesdeAPI() {
    try {
      const resp = await fetch('/api/fiscal/calendario', { cache: 'no-store' });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const data = await resp.json();

      if (data && data.periodo_activo) {
        state.cargadoDesdeAPI = true;
        state.reloj_caracas = data.reloj_caracas || getRelojCaracas();
        state.periodo_activo = data.periodo_activo;
        state.fecha_activa = data.fecha_activa || state.reloj_caracas.fecha;
        state.periodo_inicio = data.periodo_inicio || PERIODO_INICIO_SISTEMA;
        if (Array.isArray(data.periodos) && data.periodos.length > 0) {
          state.periodos = data.periodos;
        }
        state.cierres_pendientes = Array.isArray(data.cierres_pendientes) ? data.cierres_pendientes : [];
        state.alerta_cierre = data.alerta_cierre || null;
        if (data.parametros_fiscales) {
          state.parametros_fiscales = data.parametros_fiscales;
        }
      }
    } catch (e) {
      console.warn('[CalendarioFiscal] Usando reloj local America/Caracas (API no disponible aún):', e?.message || e);
      const r = getRelojCaracas();
      state.reloj_caracas = r;
      state.periodo_activo = r.periodo;
      state.fecha_activa = r.fecha;
    }

    hydratarTodosLosSelects();
    renderizarBarraYAlertas();
    autoSincronizarBcvHoy();

    for (const fn of state.listeners) {
      try { fn(state); } catch (_) {}
    }
    return state;
  }

  function onUpdate(fn) {
    if (typeof fn === 'function') state.listeners.push(fn);
  }

  // Vigilante automático de cambio de día / cambio de mes en America/Caracas
  let vigilanteTimer = null;
  function iniciarVigilanteDiario() {
    if (vigilanteTimer) return;
    let ultimaFecha = getRelojCaracas().fecha;
    let ultimoPeriodo = getRelojCaracas().periodo;

    vigilanteTimer = setInterval(() => {
      const ahora = getRelojCaracas();
      if (ahora.fecha !== ultimaFecha || ahora.periodo !== ultimoPeriodo) {
        ultimaFecha = ahora.fecha;
        ultimoPeriodo = ahora.periodo;
        cargarDesdeAPI();
      } else {
        renderizarBarraYAlertas();
      }
    }, 60000);
  }

  const api = {
    TZ_VENEZUELA,
    PERIODO_INICIO_SISTEMA,
    MESES_ES,
    MESES_CORTO_ES,
    getRelojCaracas,
    getPeriodoActivo,
    getPeriodoDeclaracionActivo,
    getFechaActiva,
    getPeriodos,
    getPeriodoInfo,
    getCierresPendientes,
    esSoloLectura,
    esPeriodoValido,
    getUltimoDiaMes,
    formatearPeriodo,
    generarRango,
    hydratarTodosLosSelects,
    hydratarBarrasMesesRapidos,
    actualizarBadgeMesBar,
    renderizarBarraYAlertas,
    irACierrePendiente,
    ejecutarPreCierreRapido,
    cerrarModalPreCierre,
    cargarDesdeAPI,
    onUpdate,
    iniciarVigilanteDiario,
    get state() { return state; }
  };

  global.CalendarioFiscal = api;

  if (typeof document !== 'undefined') {
    const boot = () => {
      hydratarTodosLosSelects();
      renderizarBarraYAlertas();
      cargarDesdeAPI();
      iniciarVigilanteDiario();
    };
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }
})(typeof window !== 'undefined' ? window : globalThis);
