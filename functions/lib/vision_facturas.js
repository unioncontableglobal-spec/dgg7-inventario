/**
 * ============================================================================
 * SUMA+ | Unión Contable Global — Motor IA Visión para Facturas SENIAT (VE)
 * ============================================================================
 * Extrae datos fiscales exactos de facturas venezolanas (impresas, tickets
 * térmicos Bematech, copias al carbón y facturas manuscritas) mediante
 * Gemini Vision (REST nativo compatible con Cloudflare Pages y Node.js).
 */

const GEMINI_MODELS = ['gemini-3.5-flash', 'gemini-3.5-flash-lite', 'gemini-flash-latest'];

const PROMPT_FACTURA_SENIAT = `Eres un auditor contable y fiscal venezolano experto en normativa SENIAT (RLIVA Art. 75-76, Providencia 00071).
Analiza la imagen de esta factura de compra en Venezuela y extrae los datos fiscales EXACTOS en formato JSON.

REGLAS ESTRICTAS:
1. El comprador es INVERSIONES DG 67, C.A. (RIF J-50700865-7). NUNCA devuelvas ese RIF ni ese nombre como proveedor. Extrae SIEMPRE el RIF y Razón Social del EMISOR (vendedor/proveedor).
2. Normaliza el RIF del proveedor al formato venezolano con guiones: J-12345678-9 o V-12345678-9 (ejemplo: si dice "J-500385188" o "J500385188", devuélvelo como "J-50038518-8").
3. N° de Factura: conserva ceros a la izquierda y prefijos (ej. "006734", "006872", "000070", "00078092", "F0033897", "00231", "00004593").
4. N° de Control: conserva el formato (ej. "00-099896", "00-282797", "00-000070"). En tickets de máquina fiscal (ej. Grupo Matute / Bematech), usa el número de "COO" (ej. "013125", "013365").
5. Fecha de emisión: devuelve en formato YYYY-MM-DD (ej. "2026-11-12"). IGNORA fechas de vencimiento, imprenta autorizada o providencias SENIAT.
6. MONTOS SIEMPRE EN BOLÍVARES (Bs.) — FORMATO NUMÉRICO VENEZOLANO ESTRICTO:
   - En Venezuela el PUNTO (.) es separador de MILES y la COMA (,) es separador DECIMAL. Ejemplo: "201.366,82" es 201366.82 (DOSCIENTOS UN MIL), JAMÁS 201.37. "154.208,98" es 154208.98.
   - Si la factura tiene montos en USD y en Bs. (facturas duales como SamyMotors), extrae EXCLUSIVAMENTE los montos en BOLÍVARES (Bs.) para base_imponible_bs, exento_bs, iva_bs y total_bs.
   - CHEQUEO DE ESCALA OBLIGATORIO: si la factura muestra Tasa BCV (ej. 918,77) y Total USD (ej. 254,24), el Total en Bs. DEBE estar cerca de USD × Tasa BCV (ej. ~233.588 Bs., NUNCA 233.58!). Si un monto en Bs. parece 1000 veces menor, corrige los miles.
   - Usa punto decimal estándar JSON (ej. 201366.82, sin separador de miles).
   - Verifica mentalmente que base_imponible_bs + exento_bs + iva_bs ≈ total_bs y que iva_bs ≈ base_imponible_bs * 0.16.
7. Clasificación contable:
   - Si son repuestos, autopartes, lubricantes, aceites, bombillos, switches, filtros, mercancía para reventa -> tipo_servicio = "MERCANCIA_REPUESTOS" y aplica_inventario = 1.
   - Si son equipos/mobiliario -> "ACTIVO_FIJO_EQUIPOS", aplica_inventario = 0.
   - Si son honorarios, servicios, fletes, papelería o gastos operativos -> "SERVICIOS_CONTABLES_Y_LEGALES" o "GASTOS_OPERATIVOS_VARIOS", aplica_inventario = 0.
8. Si un campo es genuinamente ilegible o no aparece en la imagen, devuelve "" para texto o 0 para números. JAMÁS inventes números.

Devuelve ÚNICAMENTE un objeto JSON válido con esta estructura exacta:
{
  "rif": "J-00000000-0",
  "razon_social": "NOMBRE DEL PROVEEDOR",
  "nro_factura": "000000",
  "nro_control": "00-000000",
  "fecha": "YYYY-MM-DD",
  "base_imponible_bs": 0.00,
  "exento_bs": 0.00,
  "alicuota": 16,
  "iva_bs": 0.00,
  "total_bs": 0.00,
  "tasa_bcv": null,
  "tipo_servicio": "MERCANCIA_REPUESTOS",
  "aplica_inventario": 1,
  "es_manuscrita": false,
  "confianza": 95,
  "notas": ""
}`;

function normalizarRifVE(raw) {
  const s = String(raw || '').toUpperCase().replace(/[^JVEG0-9]/g, '');
  if (s.length < 9 || s.length > 10) return String(raw || '').trim().toUpperCase();
  const letra = s[0];
  const digits = s.slice(1);
  if (digits.includes('507008657') || digits.includes('50700865')) return '';
  const cuerpo = digits.slice(0, -1).padStart(8, '0');
  const dv = digits.slice(-1);
  return `${letra}-${cuerpo}-${dv}`;
}

function round2(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round((v + Number.EPSILON) * 100) / 100;
}

function normalizarFechaISO(raw) {
  const s = String(raw || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const y = Number(s.slice(0, 4));
    const m = Number(s.slice(5, 7));
    const d = Number(s.slice(8, 10));
    if (y >= 2024 && y <= 2030 && m >= 1 && m <= 12 && d >= 1 && d <= 31) return s;
  }
  const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (m) {
    let y = m[3];
    if (y.length === 2) y = '20' + y;
    const yN = Number(y), mN = Number(m[2]), dN = Number(m[1]);
    if (yN >= 2024 && yN <= 2030 && mN >= 1 && mN <= 12 && dN >= 1 && dN <= 31) {
      return `${y}-${String(mN).padStart(2, '0')}-${String(dN).padStart(2, '0')}`;
    }
  }
  return '';
}

function limpiarYValidarResultadoIA(rawObj) {
  const obj = rawObj && typeof rawObj === 'object' ? rawObj : {};
  const rif = normalizarRifVE(obj.rif);
  const razon_social = String(obj.razon_social || '').trim().toUpperCase();
  const nro_factura = String(obj.nro_factura || '').trim();
  const nro_control = String(obj.nro_control || '').trim();
  const fecha = normalizarFechaISO(obj.fecha);

  let base_imponible_bs = round2(obj.base_imponible_bs);
  let exento_bs = round2(obj.exento_bs);
  let iva_bs = round2(obj.iva_bs);
  let total_bs = round2(obj.total_bs);
  const alicuota = Number(obj.alicuota) === 0 ? 0 : 16;

  // Completar/verificar coherencia aritmética sin alterar valores válidos
  if (total_bs > 0 && base_imponible_bs === 0 && iva_bs === 0 && exento_bs === 0 && alicuota === 16) {
    base_imponible_bs = round2(total_bs / 1.16);
    iva_bs = round2(total_bs - base_imponible_bs);
  } else if (base_imponible_bs > 0 && iva_bs === 0 && alicuota === 16) {
    iva_bs = round2(base_imponible_bs * 0.16);
    if (total_bs === 0) total_bs = round2(base_imponible_bs + exento_bs + iva_bs);
  } else if (base_imponible_bs > 0 && iva_bs > 0 && total_bs === 0) {
    total_bs = round2(base_imponible_bs + exento_bs + iva_bs);
  }

  const tasaNum = Number(obj.tasa_bcv);
  const tasa_bcv = Number.isFinite(tasaNum) && tasaNum > 20 && tasaNum < 50000 ? round2(tasaNum) : null;

  const tiposValidos = new Set([
    'MERCANCIA_REPUESTOS',
    'ACTIVO_FIJO_EQUIPOS',
    'SERVICIOS_CONTABLES_Y_LEGALES',
    'HONORARIOS_NO_MERCANTILES',
    'CONTRATISTAS_OBRAS_SERVICIOS',
    'SERVICIOS_TECNICOS_Y_SISTEMAS',
    'FLETES_Y_TRANSPORTE',
    'ARRENDAMIENTO_INMUEBLES',
    'ARRENDAMIENTO_MUEBLES',
    'COMISIONES_MERCANTILES',
    'PUBLICIDAD_Y_PROPAGANDA',
    'PUBLICIDAD_RADIO',
    'GASTOS_MANTENIMIENTO_FERRETERIA',
    'GASTOS_OPERATIVOS_VARIOS'
  ]);
  const tipo_servicio = tiposValidos.has(obj.tipo_servicio) ? obj.tipo_servicio : 'MERCANCIA_REPUESTOS';
  const aplica_inventario = tipo_servicio === 'MERCANCIA_REPUESTOS' ? 1 : (obj.aplica_inventario ? 1 : 0);
  const confianza = Math.max(0, Math.min(100, Math.round(Number(obj.confianza) || 85)));

  return {
    rif,
    razon_social,
    nro_factura,
    nro_control,
    fecha,
    base_imponible_bs,
    exento_bs,
    alicuota,
    iva_bs,
    total_bs,
    tasa_bcv,
    tipo_servicio,
    aplica_inventario,
    es_manuscrita: Boolean(obj.es_manuscrita),
    confianza,
    notas: String(obj.notas || '').trim()
  };
}

export async function extraerFacturaConGeminiVision({ imageBase64, mimeType = 'image/jpeg', apiKey }) {
  if (!apiKey || !String(apiKey).trim()) {
    return {
      ok: false,
      configured: false,
      error: 'GEMINI_API_KEY no configurada en el servidor.'
    };
  }
  if (!imageBase64 || String(imageBase64).length < 100) {
    return {
      ok: false,
      configured: true,
      error: 'Imagen base64 inválida o vacía.'
    };
  }

  // Limpiar posible prefijo data:image/...;base64,
  const cleanB64 = String(imageBase64).replace(/^data:[^;]+;base64,/, '');
  let lastError = 'Error desconocido consultando Gemini Vision.';

  for (const model of GEMINI_MODELS) {
    try {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(String(apiKey).trim())}`;
      const payload = {
        contents: [
          {
            role: 'user',
            parts: [
              { text: PROMPT_FACTURA_SENIAT },
              {
                inlineData: {
                  mimeType: mimeType || 'image/jpeg',
                  data: cleanB64
                }
              }
            ]
          }
        ],
        generationConfig: {
          temperature: 0.0,
          maxOutputTokens: 1024,
          responseMimeType: 'application/json'
        }
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      const bodyText = await res.text();
      if (!res.ok) {
        lastError = `Gemini (${model}) HTTP ${res.status}: ${bodyText.slice(0, 220)}`;
        // Si es 429 (límite de solicitudes por minuto), esperar breve pausa y probar siguiente modelo
        if (res.status === 429) {
          await new Promise(r => setTimeout(r, 1500));
          continue;
        }
        // Si es clave inválida (401/403), no reintentar otro modelo
        if (res.status === 401 || res.status === 403) break;
        continue;
      }

      const data = JSON.parse(bodyText);
      const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (!rawText) {
        lastError = `Gemini (${model}) devolvió respuesta vacía.`;
        continue;
      }

      const jsonClean = rawText.replace(/^```json\s*/i, '').replace(/```\s*$/i, '').trim();
      const parsed = JSON.parse(jsonClean);
      const factura = limpiarYValidarResultadoIA(parsed);

      return {
        ok: true,
        configured: true,
        modelo: model,
        factura
      };
    } catch (err) {
      lastError = `Error en Gemini (${model}): ${err.message}`;
    }
  }

  return {
    ok: false,
    configured: true,
    error: lastError
  };
}
