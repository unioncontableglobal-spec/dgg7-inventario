/**
 * ============================================================================
 * SUMA+ | Unión Contable Global — Calendario Fiscal Corrido (Fuente Única)
 * ============================================================================
 * Rige de forma automática e infinita los períodos fiscales de DG67, C.A.
 * - Zona horaria oficial: America/Caracas (UTC-4, Venezuela).
 * - Sin límites fijos de año/mes (proyección continua 2026 -> 2027 -> ∞).
 * - Auto-apertura de mes calendario heredando parámetros fiscales y excedente.
 * - Detección de cierres pendientes (meses anteriores sin estatus DECLARADO/CERRADO)
 *   sin bloquear la operación diaria del mes en curso.
 * - Blindaje estricto de solo lectura para períodos DECLARADO / CERRADO.
 * - Aritmética decimal exacta (sin derivas binarias float).
 */

export const TZ_VENEZUELA = 'America/Caracas';
export const PERIODO_INICIO_SISTEMA = '2026-01';
export const PERIODO_HISTORICO_CERRADO_HASTA = '2026-09';

export const MESES_ES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

export const MESES_CORTO_ES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'
];

/**
 * Redondeo decimal exacto sin deriva de punto flotante binario.
 * Retorna número seguro a `decimales` posiciones (por defecto 2 para Bs./USD).
 */
export function roundDecimalExact(valor, decimales = 2) {
  if (valor === null || valor === undefined || valor === '') return 0;
  const num = Number(valor);
  if (!Number.isFinite(num)) return 0;
  const factor = Math.pow(10, decimales);
  // Desplazamiento vía notación exponencial evita errores clásicos como 1.005 -> 1.00
  const scaled = Number(`${Math.round(Number(`${num}e${decimales}`))}e-${decimales}`);
  return Number.isFinite(scaled) ? scaled : Math.round((num + Number.EPSILON) * factor) / factor;
}

/**
 * Obtiene fecha, hora y período activo oficial en zona horaria America/Caracas (UTC-4).
 */
export function getFechaHoraCaracas(now = new Date()) {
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

  const periodo = `${year}-${month}`;
  const fecha = `${year}-${month}-${day}`;
  const mesIdx = Math.max(0, Math.min(11, Number(month) - 1));

  return {
    tz: TZ_VENEZUELA,
    anio: Number(year),
    mes: Number(month),
    dia: Number(day),
    periodo,
    fecha,
    hora: `${hour}:${minute}:${second}`,
    fecha_ddmmyyyy: `${day}/${month}/${year}`,
    nombre_mes: MESES_ES[mesIdx],
    etiqueta_periodo: `${month} - ${MESES_ES[mesIdx]} ${year}`,
    nombre_periodo: `${MESES_ES[mesIdx]} ${year}`
  };
}

export function getPeriodoActivoCaracas(now = new Date()) {
  return getFechaHoraCaracas(now).periodo;
}

export function getFechaActivaCaracas(now = new Date()) {
  return getFechaHoraCaracas(now).fecha;
}

export function esPeriodoValido(periodo) {
  return typeof periodo === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(periodo.trim());
}

export function getUltimoDiaMes(periodo) {
  if (!esPeriodoValido(periodo)) return getFechaActivaCaracas();
  const [y, m] = periodo.split('-').map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
}

export function getPeriodoAnterior(periodo) {
  if (!esPeriodoValido(periodo)) return null;
  let [y, m] = periodo.split('-').map(Number);
  m -= 1;
  if (m < 1) {
    m = 12;
    y -= 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function getPeriodoSiguiente(periodo) {
  if (!esPeriodoValido(periodo)) return null;
  let [y, m] = periodo.split('-').map(Number);
  m += 1;
  if (m > 12) {
    m = 1;
    y += 1;
  }
  return `${String(y).padStart(4, '0')}-${String(m).padStart(2, '0')}`;
}

export function formatearPeriodo(periodo, estilo = 'largo') {
  if (!esPeriodoValido(periodo)) return String(periodo || '');
  const [yStr, mStr] = periodo.split('-');
  const mesIdx = Number(mStr) - 1;
  const mesNombre = MESES_ES[mesIdx] || mStr;
  const mesCorto = MESES_CORTO_ES[mesIdx] || mStr;

  if (estilo === 'nombre') return `${mesNombre} ${yStr}`;
  if (estilo === 'corto') return `${mesCorto} ${yStr}`;
  if (estilo === 'islr') return `${yStr} - ${mStr} (${mesNombre} ${yStr})`;
  if (estilo === 'corte') {
    const ultimo = getUltimoDiaMes(periodo);
    const [uy, um, ud] = ultimo.split('-');
    return `${mStr} - ${mesNombre} ${yStr} (Corte ${ud}/${um}/${uy})`;
  }
  return `${mStr} - ${mesNombre} ${yStr}`;
}

/**
 * Genera la secuencia continua e infinita de períodos YYYY-MM desde `desde` hasta `hasta`.
 */
export function generarRangoPeriodos(desde = PERIODO_INICIO_SISTEMA, hasta = getPeriodoActivoCaracas()) {
  const start = esPeriodoValido(desde) ? desde : PERIODO_INICIO_SISTEMA;
  const end = esPeriodoValido(hasta) ? hasta : getPeriodoActivoCaracas();
  if (start > end) return [end];

  const lista = [];
  let cur = start;
  let guard = 0;
  while (cur && cur <= end && guard < 1200) { // hasta 100 años continuos
    lista.push(cur);
    cur = getPeriodoSiguiente(cur);
    guard++;
  }
  return lista;
}

/**
 * Determina si un estatus fiscal implica bloqueo estricto de solo lectura.
 */
export function esEstatusBloqueado(estatus) {
  const st = String(estatus || '').toUpperCase().trim();
  return st === 'DECLARADO' || st === 'CERRADO';
}

/**
 * Guard centralizado de blindaje fiscal: verifica si un período está en solo lectura.
 */
export async function esPeriodoSoloLectura(periodo, db) {
  if (!periodo) return false;
  const p = String(periodo).trim().slice(0, 7);
  if (!esPeriodoValido(p)) return false;
  if (p <= PERIODO_HISTORICO_CERRADO_HASTA) return true;
  if (!db) return false;
  try {
    const res = await db.execute({
      sql: 'SELECT estatus FROM declaraciones_iva WHERE periodo = ? LIMIT 1',
      args: [p]
    });
    if (res.rows && res.rows.length > 0) {
      return esEstatusBloqueado(res.rows[0].estatus);
    }
  } catch (e) {
    console.error('[calendario_fiscal] Error verificando solo lectura:', e?.message || e);
  }
  return false;
}

/**
 * Lee la tasa BCV vigente más reciente desde BD (historico_tasas_bcv o configuracion).
 */
async function obtenerUltimaTasaBcv(db) {
  let tasa = null;
  let fecha = null;
  let origen = 'SISTEMA';

  try {
    const rHist = await db.execute(
      `SELECT tasa_bcv, fecha, origen FROM historico_tasas_bcv ORDER BY fecha DESC LIMIT 1`
    );
    if (rHist.rows && rHist.rows.length > 0) {
      tasa = roundDecimalExact(rHist.rows[0].tasa_bcv, 4);
      fecha = rHist.rows[0].fecha || null;
      origen = rHist.rows[0].origen || 'BCV_HISTORICO';
    }
  } catch (_) {
    // Tabla opcional si aún no se ha inicializado
  }

  if (!tasa) {
    try {
      const rCfg = await db.execute(
        `SELECT clave, valor FROM configuracion WHERE clave IN ('tasa_bcv_actual', 'tasa_bcv', 'fecha_bcv_activa_dia')`
      );
      const cfg = {};
      for (const row of (rCfg.rows || [])) cfg[row.clave] = row.valor;
      const val = Number(cfg.tasa_bcv_actual || cfg.tasa_bcv || 0);
      if (val > 0) {
        tasa = roundDecimalExact(val, 4);
        fecha = cfg.fecha_bcv_activa_dia || null;
        origen = 'CONFIGURACION';
      }
    } catch (_) {
      // Tabla configuracion opcional
    }
  }

  return { tasa_bcv: tasa, fecha_tasa: fecha, origen };
}

/**
 * Motor Maestro del Calendario Fiscal Corrido:
 * 1. Calcula el día y período oficial en America/Caracas.
 * 2. Garantiza apertura automática (INSERT OR IGNORE) de cada mes faltante hasta el mes actual,
 *    heredando el excedente de crédito fiscal del período anterior con precisión decimal exacta.
 *    NUNCA modifica ni sobreescribe períodos existentes (Oct/Nov/Declarados intactos).
 * 3. Detecta todos los meses anteriores sin cierre (no DECLARADO/CERRADO) para alerta persistente.
 * 4. Devuelve la Fuente Única de Verdad para toda la infraestructura.
 */
export async function asegurarCalendarioFiscal(db, now = new Date()) {
  const reloj = getFechaHoraCaracas(now);
  const periodoActivo = reloj.periodo;
  const periodosAbiertosAuto = [];

  // 1. Leer declaraciones existentes sin alterar ninguna
  let filasExistentes = [];
  if (db) {
    try {
      const r = await db.execute(
        `SELECT periodo, estatus, excedente_anterior_bs, excedente_siguiente_bs, total_a_pagar_bs,
                ventas_base_bs, debito_fiscal_bs, compras_base_bs, credito_fiscal_bs, iva_retenido_bs
         FROM declaraciones_iva
         ORDER BY periodo ASC`
      );
      filasExistentes = r.rows || [];
    } catch (e) {
      console.error('[calendario_fiscal] Error leyendo declaraciones_iva:', e?.message || e);
    }
  }

  const mapaExistentes = new Map();
  let minPeriodo = PERIODO_INICIO_SISTEMA;
  let maxPeriodo = periodoActivo;

  for (const row of filasExistentes) {
    const p = String(row.periodo || '').trim();
    if (!esPeriodoValido(p)) continue;
    mapaExistentes.set(p, row);
    if (p < minPeriodo) minPeriodo = p;
    if (p > maxPeriodo) maxPeriodo = p;
  }

  // 2. Generar rango continuo desde inicio del sistema hasta el máximo (al menos el mes actual)
  const rangoContinuo = generarRangoPeriodos(minPeriodo, maxPeriodo);

  // 3. Auto-apertura segura de meses calendario faltantes hasta el período activo
  if (db) {
    let excedentePrevio = 0;
    for (const p of rangoContinuo) {
      const existente = mapaExistentes.get(p);
      if (existente) {
        excedentePrevio = roundDecimalExact(existente.excedente_siguiente_bs || 0, 2);
        continue;
      }
      // Solo auto-abrir hasta el mes presente (no crear futuros)
      if (p <= periodoActivo) {
        const estatusInicial = p <= PERIODO_HISTORICO_CERRADO_HASTA ? 'DECLARADO' : 'EN_PROCESO';
        const excHeredado = roundDecimalExact(excedentePrevio, 2);
        try {
          await db.execute({
            sql: `INSERT OR IGNORE INTO declaraciones_iva
                  (periodo, archivo_origen, ventas_base_bs, debito_fiscal_bs, compras_base_bs, credito_fiscal_bs,
                   iva_retenido_bs, total_compras_facturas, total_ventas_dias, estatus,
                   excedente_anterior_bs, excedente_siguiente_bs, total_a_pagar_bs)
                  VALUES (?, 'APERTURA_AUTOMATICA_CALENDARIO', 0, 0, 0, 0, 0, 0, 0, ?, ?, ?, 0)`,
            args: [p, estatusInicial, excHeredado, excHeredado]
          });
          const nuevaFila = {
            periodo: p,
            estatus: estatusInicial,
            excedente_anterior_bs: excHeredado,
            excedente_siguiente_bs: excHeredado,
            total_a_pagar_bs: 0,
            ventas_base_bs: 0,
            debito_fiscal_bs: 0,
            compras_base_bs: 0,
            credito_fiscal_bs: 0,
            iva_retenido_bs: 0
          };
          mapaExistentes.set(p, nuevaFila);
          periodosAbiertosAuto.push(p);
        } catch (e) {
          console.error(`[calendario_fiscal] Error auto-abriendo período ${p}:`, e?.message || e);
        }
      }
    }
  }

  // 4. Construir catálogo unificado de períodos + detección de cierres pendientes
  const periodos = [];
  const cierresPendientes = [];

  for (const p of rangoContinuo) {
    const row = mapaExistentes.get(p);
    const estatus = row ? String(row.estatus || 'EN_PROCESO').toUpperCase() : 'EN_PROCESO';
    const soloLectura = p <= PERIODO_HISTORICO_CERRADO_HASTA || esEstatusBloqueado(estatus);
    const esActual = p === periodoActivo;
    const esPendienteCierre = p < periodoActivo && !soloLectura;

    const item = {
      periodo: p,
      etiqueta: formatearPeriodo(p, 'largo'),
      nombre: formatearPeriodo(p, 'nombre'),
      corto: formatearPeriodo(p, 'corto'),
      etiqueta_corte: formatearPeriodo(p, 'corte'),
      etiqueta_islr: formatearPeriodo(p, 'islr'),
      fecha_inicio: `${p}-01`,
      fecha_corte: getUltimoDiaMes(p),
      estatus,
      solo_lectura: soloLectura,
      es_actual: esActual,
      es_pendiente_cierre: esPendienteCierre,
      excedente_anterior_bs: roundDecimalExact(row?.excedente_anterior_bs || 0, 2),
      excedente_siguiente_bs: roundDecimalExact(row?.excedente_siguiente_bs || 0, 2),
      total_a_pagar_bs: roundDecimalExact(row?.total_a_pagar_bs || 0, 2)
    };

    periodos.push(item);
    if (esPendienteCierre) {
      cierresPendientes.push({
        periodo: p,
        nombre: item.nombre,
        etiqueta: item.etiqueta,
        estatus,
        fecha_corte: item.fecha_corte
      });
    }
  }

  // 5. Parámetros fiscales heredados (SENIAT / BCV)
  const bcv = db ? await obtenerUltimaTasaBcv(db) : { tasa_bcv: null, fecha_tasa: null, origen: 'SISTEMA' };

  const alertaCierre = cierresPendientes.length > 0
    ? `Tienes ${cierresPendientes.length} ${cierresPendientes.length === 1 ? 'período anterior pendiente' : 'períodos anteriores pendientes'} de cierre/declaración (${cierresPendientes.map(c => c.nombre).join(', ')}). La operación diaria de ${reloj.nombre_periodo} permanece habilitada.`
    : null;

  return {
    reloj_caracas: reloj,
    periodo_activo: periodoActivo,
    fecha_activa: reloj.fecha,
    periodo_inicio: minPeriodo,
    periodos,
    cierres_pendientes: cierresPendientes,
    tiene_cierres_pendientes: cierresPendientes.length > 0,
    alerta_cierre: alertaCierre,
    periodos_abiertos_auto: periodosAbiertosAuto,
    parametros_fiscales: {
      alicuota_iva_general: '16.00',
      alicuota_iva_reducida: '8.00',
      alicuota_igtf: '3.00',
      retencion_iva_spe_estandar: '75.00',
      retencion_iva_spe_maxima: '100.00',
      moneda_oficial: 'VES',
      moneda_referencia: 'USD',
      tasa_bcv_vigente: bcv.tasa_bcv,
      fecha_tasa_bcv: bcv.fecha_tasa,
      origen_tasa_bcv: bcv.origen,
      zona_horaria: TZ_VENEZUELA
    }
  };
}
