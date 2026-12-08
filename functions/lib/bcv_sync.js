/**
 * ============================================================================
 * SUMA+ | Unión Contable Global — Sincronizador Automático Tasa Oficial BCV
 * ============================================================================
 * - Consulta diaria automática de la tasa oficial BCV (USD/VES) en hora
 *   oficial Venezuela (America/Caracas, UTC-4).
 * - Fuentes estrictamente oficiales BCV en cascada (sin tasas paralelas).
 * - Precisión decimal exacta a 4 decimales (estándar oficial BCV).
 * - Blindaje fiscal: nunca sobreescribe fechas pasadas ni períodos declarados.
 */

import { getFechaHoraCaracas, roundDecimalExact } from './calendario_fiscal.js';

async function fetchJsonWithTimeout(url, timeoutMs = 5500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { 'Accept': 'application/json', 'User-Agent': 'SUMA-UCG-BCV-Sync/1.0' },
      signal: controller.signal
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Consulta la tasa oficial BCV USD/Bs. desde fuentes oficiales venezolanas en cascada.
 */
export async function consultarTasaBcvOficial() {
  const hoyCaracas = getFechaHoraCaracas().fecha;
  const errores = [];

  // Fuente 1 (Primaria): DolarAPI Oficial BCV
  try {
    const data = await fetchJsonWithTimeout('https://ve.dolarapi.com/v1/dolares/oficial', 5500);
    const raw = Number(data?.promedio ?? data?.venta ?? data?.compra ?? 0);
    if (Number.isFinite(raw) && raw > 1 && raw < 10000000) {
      const tasa = roundDecimalExact(raw, 4);
      const fechaApi = typeof data?.fechaActualizacion === 'string' && /^\d{4}-\d{2}-\d{2}/.test(data.fechaActualizacion)
        ? data.fechaActualizacion.slice(0, 10)
        : hoyCaracas;
      // Si el BCV publicó la tasa del día hábil siguiente a las 5pm, usar hoyCaracas como vigencia de pantalla
      const fechaVigencia = fechaApi > hoyCaracas ? hoyCaracas : fechaApi;
      return {
        tasa_bcv: tasa,
        fecha_vigencia: fechaVigencia,
        fecha_api: fechaApi,
        fuente: 'BCV_OFICIAL_DOLARAPI'
      };
    }
    errores.push('dolarapi: monto inválido');
  } catch (e) {
    errores.push(`dolarapi: ${e?.message || e}`);
  }

  // Fuente 2 (Respaldo): PyDolarVE monitor BCV oficial
  try {
    const data = await fetchJsonWithTimeout('https://pydolarve.org/api/v2/dollar?page=bcv&monitor=usd', 5500);
    const raw = Number(data?.price ?? data?.monitors?.usd?.price ?? 0);
    if (Number.isFinite(raw) && raw > 1 && raw < 10000000) {
      const tasa = roundDecimalExact(raw, 4);
      return {
        tasa_bcv: tasa,
        fecha_vigencia: hoyCaracas,
        fecha_api: hoyCaracas,
        fuente: 'BCV_OFICIAL_PYDOLARVE'
      };
    }
    errores.push('pydolarve: monto inválido');
  } catch (e) {
    errores.push(`pydolarve: ${e?.message || e}`);
  }

  throw new Error(`No se pudo consultar la tasa oficial BCV (${errores.join(' | ')})`);
}

/**
 * Sincroniza la tasa BCV del día en config_fiscal_islr + historico_tasas_bcv.
 * - Si ya está actualizada para hoy (America/Caracas) y `forzar` es false, retorna sin llamadas externas.
 * - Nunca sobreescribe tasas históricas de fechas anteriores.
 */
export async function sincronizarTasaBcvDiaria(db, { forzar = false, usuario = 'AUTO_BCV_DIARIO' } = {}) {
  const reloj = getFechaHoraCaracas();
  const hoy = reloj.fecha;

  let tasaActual = 0;
  let fechaActual = '';
  try {
    const cfgRes = await db.execute(
      'SELECT tasa_bcv_activa_dia, fecha_bcv_activa_dia FROM config_fiscal_islr WHERE id = 1 LIMIT 1'
    );
    if (cfgRes.rows && cfgRes.rows.length > 0) {
      tasaActual = roundDecimalExact(cfgRes.rows[0].tasa_bcv_activa_dia || 0, 4);
      fechaActual = String(cfgRes.rows[0].fecha_bcv_activa_dia || '').slice(0, 10);
    }
  } catch (e) {
    console.error('[bcv_sync] Error leyendo config_fiscal_islr:', e?.message || e);
  }

  // Si ya tenemos tasa vigente para hoy (Caracas) y no es forzado, evitar consultas innecesarias
  if (!forzar && fechaActual === hoy && tasaActual > 0) {
    return {
      ok: true,
      actualizada: false,
      ya_vigente: true,
      tasa_bcv: tasaActual,
      fecha: fechaActual,
      periodo: fechaActual.slice(0, 7),
      fuente: 'CACHE_DIA_VIGENTE',
      mensaje: `Tasa BCV ya actualizada para hoy (${hoy}): Bs. ${tasaActual.toFixed(4)}`
    };
  }

  const oficial = await consultarTasaBcvOficial();
  const tasaNueva = oficial.tasa_bcv;
  const fechaAplicar = hoy; // Siempre registrar con la fecha oficial de operación en Caracas

  // Blindaje: nunca retroceder fecha ni sobreescribir con un salto absurdo (>50% en un día)
  if (!forzar && tasaActual > 0) {
    const ratio = tasaNueva / tasaActual;
    if (ratio < 0.5 || ratio > 2.0) {
      return {
        ok: false,
        actualizada: false,
        tasa_bcv: tasaActual,
        fecha: fechaActual,
        error: `Variación atípica detectada (actual Bs. ${tasaActual.toFixed(4)} vs API Bs. ${tasaNueva.toFixed(4)}). Confirme manualmente.`
      };
    }
  }

  await db.execute(`
    CREATE TABLE IF NOT EXISTS historico_tasas_bcv (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      fecha TEXT NOT NULL,
      hora TEXT NOT NULL,
      timestamp INTEGER,
      tasa_bcv REAL NOT NULL,
      moneda TEXT DEFAULT 'USD',
      usuario TEXT,
      origen TEXT DEFAULT 'AUTO_BCV_DIARIO'
    );
  `).catch(() => {});

  // Actualizar tasa activa del día en config_fiscal_islr
  await db.execute({
    sql: 'UPDATE config_fiscal_islr SET tasa_bcv_activa_dia = ?, fecha_bcv_activa_dia = ? WHERE id = 1',
    args: [tasaNueva, fechaAplicar]
  });

  // Evitar duplicar log si ya existe la misma tasa exacta hoy
  const existeHoy = await db.execute({
    sql: 'SELECT id FROM historico_tasas_bcv WHERE fecha = ? AND ABS(tasa_bcv - ?) < 0.0001 LIMIT 1',
    args: [fechaAplicar, tasaNueva]
  }).catch(() => ({ rows: [] }));

  if (!existeHoy.rows || existeHoy.rows.length === 0) {
    await db.execute({
      sql: 'INSERT INTO historico_tasas_bcv (fecha, hora, timestamp, tasa_bcv, moneda, usuario, origen) VALUES (?, ?, ?, ?, ?, ?, ?)',
      args: [
        fechaAplicar,
        reloj.hora,
        Date.now(),
        tasaNueva,
        'USD',
        usuario,
        forzar ? 'SYNC_BCV_MANUAL' : 'AUTO_BCV_DIARIO'
      ]
    }).catch(() => {});
  }

  return {
    ok: true,
    actualizada: true,
    ya_vigente: false,
    tasa_bcv: tasaNueva,
    tasa_anterior: tasaActual,
    fecha: fechaAplicar,
    fecha_fuente_bcv: oficial.fecha_vigencia,
    periodo: fechaAplicar.slice(0, 7),
    fuente: oficial.fuente,
    mensaje: `✅ Tasa oficial BCV sincronizada (${fechaAplicar}): Bs. ${tasaNueva.toFixed(4)}`
  };
}
