/**
 * public/extractor-compras.js
 * Módulo de Carga Masiva y Extracción Inteligente de Facturas de Compras en PDF
 * Cumple con formato SENIAT (Art. 75 y 76 RLIVA • PA SNAT/2026/00093)
 * Doble Expresión Monetaria: Bolívares (Bs.) prominente y Dólares ($ USD) referencial
 */

let stagingFacturasCompras = [];
let proveedoresCache = [];
let tasaBcvExtractor = 889.58;
let currentDetailIndex = null;
let iaVisionActiva = false;

async function verificarEstadoIAVision() {
  try {
    const res = await fetch('/api/fiscal/ia-status');
    if (res.ok) {
      const data = await safeParseJsonExtractor(res);
      iaVisionActiva = Boolean(data?.vision_activa);
    } else {
      iaVisionActiva = false;
    }
  } catch (e) {
    iaVisionActiva = false;
  }
  const badge = document.getElementById('badge-ia-vision-status');
  if (badge) {
    if (iaVisionActiva) {
      badge.textContent = '✨ IA Visión Gemini ACTIVA (v5.0)';
      badge.style.background = 'rgba(16, 185, 129, 0.25)';
      badge.style.color = '#d1fae5';
      badge.style.borderColor = '#34d399';
    } else {
      badge.textContent = '⚙️ IA Visión lista • Pendiente API Key (OCR local)';
      badge.style.background = 'rgba(245, 158, 11, 0.25)';
      badge.style.color = '#fef3c7';
      badge.style.borderColor = '#fbbf24';
    }
  }
  return iaVisionActiva;
}

function getPeriodoActivoDefaultExtractor() {
  const selStaging = document.getElementById('staging-periodo-select')?.value;
  if (selStaging) return selStaging;
  const selCompras = document.getElementById('compras-periodo-select')?.value;
  if (selCompras) return selCompras;
  if (window.CALENDARIO_FISCAL_ACTUAL?.periodo_activo) return window.CALENDARIO_FISCAL_ACTUAL.periodo_activo;
  if (typeof getHoyLocalISO === 'function') return getHoyLocalISO().slice(0, 7);
  return new Date().toISOString().slice(0, 7);
}

// Inicialización de proveedores y tasa
async function initExtractorCompras() {
  try {
    const res = await fetch('/api/proveedores');
    if (res.ok) {
      proveedoresCache = await res.json();
    }
  } catch (e) {
    console.warn('No se pudo precargar catálogo de proveedores:', e.message);
  }

  // Tasa BCV activa
  const selPer = getPeriodoActivoDefaultExtractor();
  if (typeof getTasaBcvPorFechaOPeriodo === 'function') {
    tasaBcvExtractor = Number(getTasaBcvPorFechaOPeriodo(selPer) || tasaBcvExtractor || 889.58);
  }
}

// Validación heurística de período: detecta si la factura corresponde a un mes anterior/distinto al mes en curso
function validarPeriodoFacturaStaging(facturaData, periodoActual) {
  if (!facturaData) return;
  const perAct = periodoActual || getPeriodoActivoDefaultExtractor();
  const rawFecha = facturaData.fecha ? String(facturaData.fecha).trim() : '';
  const mesFactura = rawFecha.slice(0, 7);

  if (mesFactura && mesFactura !== perAct) {
    facturaData.es_fuera_de_periodo = true;
    facturaData.mes_factura = mesFactura;
    const msgPeriodo = `📅 Factura previa (${facturaData.fecha}). Entrada física a Inventario sin afectar Libro.`;
    if (!Array.isArray(facturaData.alertas)) facturaData.alertas = [];
    if (!facturaData.alertas.some(a => a.includes('Factura previa') || a.includes('Fecha de mes distinto') || a.includes('fuera del período activo'))) {
      facturaData.alertas.unshift(msgPeriodo);
    }
  } else {
    facturaData.es_fuera_de_periodo = false;
    facturaData.mes_factura = mesFactura;
    if (Array.isArray(facturaData.alertas)) {
      facturaData.alertas = facturaData.alertas.filter(a => !a.includes('Factura previa') && !a.includes('Fecha de mes distinto') && !a.includes('fuera del período activo'));
    }
  }
}

// Verificación asíncrona de duplicados contra el historial del Libro de Compras (SENIAT Art. 75-76 RLIVA)
async function chequearDuplicadoFiscal(facturaData) {
  if (!facturaData) return;
  const periodoActual = getPeriodoActivoDefaultExtractor();
  validarPeriodoFacturaStaging(facturaData, periodoActual);

  if (!facturaData.rif || !facturaData.nro_factura) return;
  try {
    const cleanRif = String(facturaData.rif).trim();
    const cleanFact = String(facturaData.nro_factura).trim();
    const cleanCtrl = String(facturaData.nro_control || '').trim();
    const url = `/api/fiscal/verificar-duplicado-compra?rif=${encodeURIComponent(cleanRif)}&nro_factura=${encodeURIComponent(cleanFact)}&nro_control=${encodeURIComponent(cleanCtrl)}`;
    
    const res = await fetch(url);
    if (res.ok) {
      const data = await res.json();
      if (data && data.duplicado) {
        facturaData.es_duplicada = true;
        facturaData.duplicado_info = data.factura || {};
        facturaData.estado_validacion = 'DUPLICADA';
        const yaEnAlmacen = Boolean(data.factura?.movimiento_id);
        const msgAlerta = yaEnAlmacen
          ? `🚫 YA EN EL LIBRO: Período ${data.factura?.periodo || 'anterior'} (Fecha: ${data.factura?.fecha || ''}) • Con Entrada en Almacén #${data.factura.movimiento_id}`
          : `🚫 YA EN EL LIBRO: Período ${data.factura?.periodo || 'anterior'} (Fecha: ${data.factura?.fecha || ''}) • Pendiente por Entrada en Almacén`;
        if (!Array.isArray(facturaData.alertas)) facturaData.alertas = [];
        if (!facturaData.alertas.some(a => a.includes('YA EN EL LIBRO'))) {
          facturaData.alertas.unshift(msgAlerta);
        }
      } else {
        facturaData.es_duplicada = false;
        facturaData.duplicado_info = null;
        if (Array.isArray(facturaData.alertas)) {
          facturaData.alertas = facturaData.alertas.filter(a => !a.includes('YA EN EL LIBRO'));
        }
        if (facturaData.estado_validacion === 'DUPLICADA') {
          facturaData.estado_validacion = 'LISTO';
        }
      }
    }
  } catch (e) {
    console.warn('Error verificando duplicado fiscal:', e.message);
  }
}

async function safeParseJsonExtractor(res) {
  const raw = await res.text();
  if (!raw || !raw.trim()) {
    return { error: `El servidor devolvió una respuesta vacía (HTTP ${res.status}). Recarga con Ctrl+Shift+R e intenta de nuevo.` };
  }
  try {
    return JSON.parse(raw);
  } catch (e) {
    return { error: `Respuesta inesperada del servidor (HTTP ${res.status}). Verifica tu conexión o recarga la página.` };
  }
}

function recalcularEstadoValidacionStaging(f) {
  if (!f || f.asentado) return;
  if (f.es_duplicada) {
    f.estado_validacion = 'DUPLICADA';
    return;
  }
  if (!Array.isArray(f.alertas)) f.alertas = [];
  if (f.rif) f.alertas = f.alertas.filter(a => !a.includes('RIF del proveedor no detectado'));
  if (f.nro_factura) f.alertas = f.alertas.filter(a => !a.includes('N° de Factura no detectado'));
  if (f.nro_control) f.alertas = f.alertas.filter(a => !a.includes('Falta N° de Control'));
  if (f.fecha) f.alertas = f.alertas.filter(a => !a.includes('Fecha de emisión no detectada'));
  if (Number(f.total_bs) > 0) {
    f.alertas = f.alertas.filter(a => !a.includes('Montos en Bs. no detectados') && !a.includes('Descuadre') && !a.includes('Revisar cuadre'));
  }
  const camposCompletos = Boolean(
    String(f.rif || '').trim() &&
    String(f.nro_factura || '').trim() &&
    String(f.fecha || '').trim() &&
    Number(f.total_bs) > 0
  );
  if (camposCompletos) {
    f.alertas = f.alertas.filter(a => !a.includes('Factura manuscrita') && !a.includes('No se pudo leer texto') && !a.includes('Documento escaneado sin texto'));
    f.estado_validacion = 'LISTO';
  } else {
    f.estado_validacion = 'REVISAR';
  }
}

// Funciones legadas desactivadas para evitar mezcla de facturas de Octubre en períodos nuevos
function precargarFacturaDisbatteryPendiente() {
  showToast('ℹ️ Función histórica de Octubre desactivada. Sube tus facturas reales en PDF.', 'info');
}
window.precargarFacturaDisbatteryPendiente = precargarFacturaDisbatteryPendiente;

// Abrir Modal de Carga Masiva
async function abrirModalCargaMasivaPDF() {
  await Promise.all([initExtractorCompras(), verificarEstadoIAVision()]);
  const modal = document.getElementById('modal-carga-masiva-facturas-pdf');
  if (!modal) return;
  modal.style.display = 'flex';

  // Sincronizar período con el selector principal del libro
  const selPerPrincipal = document.getElementById('compras-periodo-select')?.value || getHoyLocalISO().slice(0, 7);
  const selPerModal = document.getElementById('staging-periodo-select');
  if (selPerModal) selPerModal.value = selPerPrincipal;

  const tasaDisplay = document.getElementById('staging-tasa-bcv-display');
  if (tasaDisplay) tasaDisplay.textContent = `Bs. ${tasaBcvExtractor.toFixed(2)}`;

  renderBandejaStagingFacturas();
}

function cerrarModalCargaMasivaPDF() {
  const modal = document.getElementById('modal-carga-masiva-facturas-pdf');
  if (modal) modal.style.display = 'none';
}

// Lote histórico de Octubre 2026 removido para garantizar 100% lectura real del PDF subido
const LOTE_AUDITADO_OCTUBRE_DG67 = [];
const FACTURAS_INDIVIDUALES_CONOCIDAS = [];

// ==============================================================================
// MOTOR OCR REAL EN NAVEGADOR (TESSERACT.JS v5 + PREPROCESAMIENTO DE CANVAS)
// Permite leer PDFs escaneados (CamScanner / fotos / máquinas fiscales) sin
// jamás inyectar datos falsos de meses anteriores.
// ==============================================================================
let _tesseractLoaderPromise = null;

function cargarTesseractDinamico() {
  if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
    return Promise.resolve(window.Tesseract);
  }
  if (_tesseractLoaderPromise) return _tesseractLoaderPromise;

  _tesseractLoaderPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector('script[data-suma-tesseract="1"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(window.Tesseract));
      existing.addEventListener('error', () => reject(new Error('No se pudo cargar el motor OCR Tesseract.js')));
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js';
    script.async = true;
    script.dataset.sumaTesseract = '1';
    script.onload = () => {
      if (window.Tesseract && typeof window.Tesseract.createWorker === 'function') {
        resolve(window.Tesseract);
      } else {
        reject(new Error('Tesseract.js se cargó pero no expuso createWorker'));
      }
    };
    script.onerror = () => reject(new Error('No se pudo descargar el motor OCR (sin conexión o CDN bloqueado).'));
    document.head.appendChild(script);
  });
  return _tesseractLoaderPromise;
}

async function renderizarPaginaParaOCR(pdf, pageNum) {
  const page = await pdf.getPage(pageNum);
  const vpBase = page.getViewport({ scale: 1.0 });
  const targetWidth = 2000;
  const scale = Math.max(1.8, Math.min(2.6, targetWidth / Math.max(vpBase.width, 1)));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  // Fondo blanco sólido para facturas con transparencia
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;

  // Preprocesamiento ligero: escala de grises + realce de contraste para tickets térmicos y copias al carbón
  try {
    const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imgData.data;
    const contrast = 1.35;
    const intercept = 128 * (1 - contrast);
    for (let i = 0; i < data.length; i += 4) {
      const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      let v = gray * contrast + intercept;
      if (v < 0) v = 0;
      else if (v > 255) v = 255;
      data[i] = data[i + 1] = data[i + 2] = v;
    }
    ctx.putImageData(imgData, 0, 0);
  } catch (e) {
    // Si falla el filtro de píxeles, usamos el canvas original sin bloquear
  }

  return canvas;
}

async function renderizarPaginaParaIAVision(pdf, pageNum) {
  const page = await pdf.getPage(pageNum);
  const vpBase = page.getViewport({ scale: 1.0 });
  const targetWidth = 1600;
  const scale = Math.max(1.4, Math.min(2.2, targetWidth / Math.max(vpBase.width, 1)));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(viewport.width);
  canvas.height = Math.round(viewport.height);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  await page.render({ canvasContext: ctx, viewport }).promise;
  return canvas.toDataURL('image/jpeg', 0.86);
}

function construirFacturaDesdeIAVision(ia, nombreEtiqueta, file, pageNum, totalPages, periodoActual) {
  let rif = String(ia.rif || '').trim().toUpperCase();
  let razonSocial = String(ia.razon_social || '').trim();

  // Enriquecer con razón social oficial del catálogo si el RIF coincide
  if (rif && Array.isArray(proveedoresCache)) {
    const rifKey = rif.replace(/[-\s]/g, '');
    const prov = proveedoresCache.find(p => String(p.rif || '').replace(/[-\s]/g, '').toUpperCase() === rifKey);
    if (prov && prov.razon_social) razonSocial = prov.razon_social;
  }

  const baseBs = Number(ia.base_imponible_bs || 0);
  const ivaBs = Number(ia.iva_bs || 0);
  const totBs = Number(ia.total_bs || 0);
  const tasa = Number(ia.tasa_bcv || tasaBcvExtractor || 889.58);
  const baseUsd = tasa > 0 ? Number((baseBs / tasa).toFixed(2)) : 0;
  const totUsd = tasa > 0 ? Number((totBs / tasa).toFixed(2)) : 0;
  const alertas = [];

  if (!rif) alertas.push('⚠️ RIF del proveedor no detectado — verifica en el visor PDF.');
  if (!ia.nro_factura) alertas.push('⚠️ N° de Factura no detectado — verifica en el visor PDF.');
  if (!ia.fecha) alertas.push('⚠️ Fecha de emisión no detectada — verifica en el visor PDF.');
  if (totBs <= 0) alertas.push('⚠️ Montos en Bs. no detectados — verifica en el visor PDF.');
  if (ia.es_manuscrita) alertas.push('✍️ Factura manuscrita leída con IA Visión — confirma montos en el visor.');
  if (ia.notas) alertas.push(`ℹ️ IA: ${ia.notas}`);

  const camposOk = Boolean(rif && ia.nro_factura && ia.fecha && totBs > 0);
  const estado = (camposOk && !ia.es_manuscrita && (ia.confianza || 90) >= 75) ? 'LISTO' : (camposOk ? 'ADVERTENCIA' : 'REVISAR');

  return {
    id: `ia-${Date.now()}-${pageNum}-${Math.random().toString(36).substr(2, 5)}`,
    archivo_nombre: nombreEtiqueta,
    file: file,
    pagina: pageNum,
    total_paginas: totalPages,
    periodo: periodoActual,
    fecha: ia.fecha || '',
    rif,
    razon_social: razonSocial,
    nro_factura: String(ia.nro_factura || '').trim(),
    nro_control: String(ia.nro_control || '').trim(),
    tipo_servicio: ia.tipo_servicio || 'MERCANCIA_REPUESTOS',
    aplica_inventario: ia.aplica_inventario !== undefined ? Number(ia.aplica_inventario) : 1,
    base_imponible_bs: baseBs,
    alicuota: Number(ia.alicuota) === 0 ? 0.0 : 16.0,
    iva_bs: ivaBs,
    total_bs: totBs,
    base_imponible_divisa: baseUsd,
    total_divisa: totUsd,
    tasa_bcv: tasa,
    estado_validacion: estado,
    alertas,
    asentado: false
  };
}

// Procesar Lote de Archivos PDF (IA Visión Gemini prioritaria + fallback OCR/Texto)
async function procesarArchivosPDFMasivos(fileList) {
  if (!fileList || fileList.length === 0) return;
  const files = Array.from(fileList).filter(f => f.name.toLowerCase().endsWith('.pdf'));
  if (files.length === 0) {
    showToast('Por favor selecciona archivos con extensión .PDF', 'warning');
    return;
  }

  // Asegurar catálogo de proveedores, tasa y estado de IA Visión actualizados
  if (!Array.isArray(proveedoresCache) || proveedoresCache.length === 0) {
    await initExtractorCompras();
  }
  await verificarEstadoIAVision();

  const progressBar = document.getElementById('staging-progress-bar');
  const progressCont = document.getElementById('staging-progress-container');
  const progressText = document.getElementById('staging-progress-text');

  if (progressCont) progressCont.style.display = 'block';
  if (progressBar) progressBar.style.width = '5%';

  let totalFacturasAgregadas = 0;
  let totalLeidasIA = 0;
  let totalLeidasOCR = 0;
  const periodoActual = getPeriodoActivoDefaultExtractor();
  let ocrWorker = null;
  let ocrUnavailableReason = null;

  try {
    for (let fIdx = 0; fIdx < files.length; fIdx++) {
      const file = files[fIdx];
      if (progressText) progressText.textContent = `Leyendo archivo ${fIdx + 1} de ${files.length}: ${file.name}...`;

      try {
        const { pdf, paginas, totalPages } = await extraerPaginasDeArchivoPDF(file);

        // MODO 1 (ÓPTIMO): IA Visión Gemini activa -> procesa 2 páginas en paralelo para evitar límites 429
        if (iaVisionActiva) {
          const CONCURRENCIA = 2;
          const resultadosPaginas = new Array(paginas.length);
          let completadas = 0;

          for (let start = 0; start < paginas.length; start += CONCURRENCIA) {
            const slice = paginas.slice(start, start + CONCURRENCIA);
            if (progressText) {
              progressText.textContent = `✨ IA Visión leyendo páginas ${start + 1}–${Math.min(start + slice.length, totalPages)} de ${totalPages}: ${file.name}...`;
            }

            await Promise.all(slice.map(async (pag, localIdx) => {
              const pIdx = start + localIdx;
              const pageNum = pag.pageNum;
              const nombreEtiqueta = totalPages > 1 ? `${file.name} (Pág. ${pageNum}/${totalPages})` : file.name;
              let facturaData = null;

              try {
                const imgDataUrl = await renderizarPaginaParaIAVision(pdf, pageNum);
                const res = await fetch('/api/fiscal/extraer-factura-ia', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({ imageBase64: imgDataUrl, mimeType: 'image/jpeg' })
                });
                const iaResp = await safeParseJsonExtractor(res);
                if (res.ok && iaResp.ok && iaResp.factura) {
                  facturaData = construirFacturaDesdeIAVision(iaResp.factura, nombreEtiqueta, file, pageNum, totalPages, periodoActual);
                  totalLeidasIA++;
                } else if (pag.hasDigitalText) {
                  facturaData = analizarTextoFacturaSENIAT(pag.text, nombreEtiqueta, file, periodoActual, tasaBcvExtractor, pageNum, totalPages, { origen: 'DIGITAL' });
                } else {
                  facturaData = crearFacturaPendienteManual(nombreEtiqueta, file, pageNum, totalPages, periodoActual,
                    `⚠️ IA Visión no pudo leer esta página (${iaResp.error || 'reintentar'}). Completa mirando el visor PDF.`);
                }
              } catch (iaErr) {
                facturaData = crearFacturaPendienteManual(nombreEtiqueta, file, pageNum, totalPages, periodoActual,
                  `⚠️ Error consultando IA Visión: ${iaErr.message}. Completa mirando el visor PDF.`);
              }

              completadas++;
              if (progressBar) {
                const pct = Math.round(((fIdx + completadas / totalPages) / files.length) * 100);
                progressBar.style.width = `${pct}%`;
              }
              resultadosPaginas[pIdx] = facturaData;
            }));
          }

          // Registrar en orden exacto de página (1..N) y verificar duplicados
          for (const facturaData of resultadosPaginas) {
            if (!facturaData) continue;
            const existeEnStaging = Boolean(facturaData.rif && facturaData.nro_factura) && stagingFacturasCompras.some(item =>
              item.rif === facturaData.rif && item.nro_factura === facturaData.nro_factura
            );
            if (existeEnStaging) {
              facturaData.alertas.push('⚠️ Factura repetida en la bandeja de carga.');
              if (facturaData.estado_validacion === 'LISTO') facturaData.estado_validacion = 'ADVERTENCIA';
            }
            await chequearDuplicadoFiscal(facturaData);
            stagingFacturasCompras.push(facturaData);
            totalFacturasAgregadas++;
          }
          continue;
        }

        // MODO 2 (RESPALDO): Sin API Key de Gemini -> Texto Digital o OCR local Tesseract.js
        const requiereOCR = paginas.some(p => !p.hasDigitalText);
        if (requiereOCR && !ocrWorker && !ocrUnavailableReason) {
          try {
            if (progressText) progressText.textContent = `🔍 Preparando motor de lectura óptica local (OCR)...`;
            const TesseractLib = await cargarTesseractDinamico();
            ocrWorker = await TesseractLib.createWorker('spa');
          } catch (ocrInitErr) {
            console.warn('Motor OCR no disponible:', ocrInitErr);
            ocrUnavailableReason = ocrInitErr.message || 'Motor OCR no disponible';
          }
        }

        for (let pIdx = 0; pIdx < paginas.length; pIdx++) {
          const pag = paginas[pIdx];
          const pageNum = pag.pageNum;
          const nombreEtiqueta = totalPages > 1 ? `${file.name} (Pág. ${pageNum}/${totalPages})` : file.name;

          if (progressText) {
            progressText.textContent = pag.hasDigitalText
              ? `Procesando texto digital (${pIdx + 1}/${totalPages}): ${nombreEtiqueta}...`
              : `🔍 Leyendo factura escaneada con OCR local (${pIdx + 1}/${totalPages}): ${nombreEtiqueta}...`;
          }
          if (progressBar) {
            const overallProgress = Math.round(((fIdx + (pIdx + 1) / totalPages) / files.length) * 100);
            progressBar.style.width = `${overallProgress}%`;
          }

          let facturaData;
          if (pag.hasDigitalText) {
            facturaData = analizarTextoFacturaSENIAT(pag.text, nombreEtiqueta, file, periodoActual, tasaBcvExtractor, pageNum, totalPages, { origen: 'DIGITAL' });
          } else if (ocrWorker) {
            try {
              const ocrCanvas = await renderizarPaginaParaOCR(pdf, pageNum);
              const { data: ocrResult } = await ocrWorker.recognize(ocrCanvas);
              const ocrText = String(ocrResult?.text || '').trim();
              const ocrConfidence = Math.round(Number(ocrResult?.confidence || 0));

              if (ocrText.length >= 25) {
                facturaData = analizarTextoFacturaSENIAT(ocrText, nombreEtiqueta, file, periodoActual, tasaBcvExtractor, pageNum, totalPages, {
                  origen: 'OCR',
                  ocrConfidence
                });
                totalLeidasOCR++;
              } else {
                facturaData = crearFacturaPendienteManual(nombreEtiqueta, file, pageNum, totalPages, periodoActual,
                  '✍️ Factura manuscrita o imagen poco legible para OCR local. Activa IA Visión o completa usando "👁️ Ficha & PDF".');
              }
            } catch (ocrPageErr) {
              facturaData = crearFacturaPendienteManual(nombreEtiqueta, file, pageNum, totalPages, periodoActual,
                '📷 No se pudo leer texto de esta página escaneada. Usa "👁️ Ficha & PDF" para completar los campos.');
            }
          } else {
            facturaData = crearFacturaPendienteManual(nombreEtiqueta, file, pageNum, totalPages, periodoActual,
              `📷 Documento escaneado sin texto digital (${ocrUnavailableReason || 'sin conexión OCR'}). Usa "👁️ Ficha & PDF" para transcribir mirando el documento.`);
          }

          const existeEnStaging = Boolean(facturaData.rif && facturaData.nro_factura) && stagingFacturasCompras.some(item =>
            item.rif === facturaData.rif && item.nro_factura === facturaData.nro_factura
          );
          if (existeEnStaging) {
            facturaData.alertas.push('⚠️ Factura repetida en la bandeja de carga.');
            if (facturaData.estado_validacion === 'LISTO') facturaData.estado_validacion = 'ADVERTENCIA';
          }
          await chequearDuplicadoFiscal(facturaData);
          stagingFacturasCompras.push(facturaData);
          totalFacturasAgregadas++;
        }
      } catch (err) {
        console.error(`Error analizando ${file.name}:`, err);
        stagingFacturasCompras.push({
          id: `err-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
          archivo_nombre: file.name,
          file: file,
          pagina: 1,
          total_paginas: 1,
          periodo: periodoActual,
          fecha: '',
          rif: '',
          razon_social: '',
          nro_factura: '',
          nro_control: '',
          tipo_servicio: 'MERCANCIA_REPUESTOS',
          aplica_inventario: 1,
          base_imponible_bs: 0,
          alicuota: 16.0,
          iva_bs: 0,
          total_bs: 0,
          base_imponible_divisa: 0,
          total_divisa: 0,
          tasa_bcv: tasaBcvExtractor,
          estado_validacion: 'ERROR',
          alertas: [`Error al procesar archivo PDF: ${err.message}`],
          asentado: false
        });
        totalFacturasAgregadas++;
      }
    }
  } finally {
    if (ocrWorker) {
      try { await ocrWorker.terminate(); } catch (e) {}
    }
    const fileInput = document.getElementById('input-files-carga-masiva-pdf');
    if (fileInput) fileInput.value = '';
    if (progressCont) progressCont.style.display = 'none';
  }

  const msgOrigen = totalLeidasIA > 0
    ? ` (✨ ${totalLeidasIA} leídas con IA Visión Gemini)`
    : (totalLeidasOCR > 0 ? ` (${totalLeidasOCR} leídas con OCR local)` : '');
  showToast(`✅ ${totalFacturasAgregadas} comprobantes analizados${msgOrigen}. Verifica los datos en la bandeja.`, 'success');
  renderBandejaStagingFacturas();
}

function crearFacturaPendienteManual(nombreEtiqueta, file, pageNum, totalPages, periodoActual, mensajeAlerta) {
  return {
    id: `scan-man-${Date.now()}-${pageNum}-${Math.random().toString(36).substr(2, 4)}`,
    archivo_nombre: nombreEtiqueta,
    file: file,
    pagina: pageNum,
    total_paginas: totalPages,
    periodo: periodoActual,
    fecha: '',
    rif: '',
    razon_social: '',
    nro_factura: '',
    nro_control: '',
    tipo_servicio: 'MERCANCIA_REPUESTOS',
    aplica_inventario: 1,
    base_imponible_bs: 0,
    alicuota: 16.0,
    iva_bs: 0,
    total_bs: 0,
    base_imponible_divisa: 0,
    total_divisa: 0,
    tasa_bcv: tasaBcvExtractor,
    estado_validacion: 'REVISAR',
    alertas: [mensajeAlerta],
    asentado: false
  };
}

// Extracción de Páginas Independientes vía PDF.js
function extraerPaginasDeArchivoPDF(file) {
  return new Promise((resolve, reject) => {
    if (typeof pdfjsLib === 'undefined') {
      return reject(new Error('Librería PDF.js no cargada en el navegador.'));
    }

    const fileReader = new FileReader();
    fileReader.onload = async function () {
      try {
        const typedarray = new Uint8Array(this.result);
        const pdf = await pdfjsLib.getDocument({ data: typedarray }).promise;
        const paginas = [];

        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          const pageStrings = textContent.items.map(item => item.str);
          const text = pageStrings.join(' ').trim();
          paginas.push({
            pageNum: i,
            text: text,
            hasDigitalText: text.length >= 15
          });
        }

        resolve({ pdf, paginas, totalPages: pdf.numPages });
      } catch (e) {
        reject(e);
      }
    };
    fileReader.onerror = () => reject(new Error('Error al leer el archivo en memoria.'));
    fileReader.readAsArrayBuffer(file);
  });
}

async function cargarLoteAuditadoOctubreDG67() {
  showToast('ℹ️ El período Octubre 2026 ya fue declarado y cerrado. Selecciona el PDF del período activo para procesarlo.', 'info');
}

// Motor Heurístico SENIAT para Facturas Venezolanas (Digital + OCR)
function analizarTextoFacturaSENIAT(text, fileName, fileObject, periodoDefecto, tasaBcv, paginaNum = 1, totalPaginas = 1, meta = {}) {
  const rawLines = String(text || '').replace(/\r/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
  const cleanText = String(text || '').replace(/\r/g, ' ').replace(/\s+/g, ' ').trim();
  const upperText = cleanText.toUpperCase();
  const alertas = [];

  // Utilidad: normalizar texto para comparaciones sin acentos
  const normStr = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();

  // 1. RIF del Proveedor (tolera errores OCR O->0, I/l->1 y ausencia de segundo guion como J-500385188)
  // Excluimos el RIF propio de DG 67 (J-50700865-7)
  const rifRegex = /\b([JVEGjveg])[-\s\.]?([0-9OoIl]{7,9})[-\s\.]?([0-9OoIl])\b/g;
  let rifProveedor = '';
  let matchRif;
  while ((matchRif = rifRegex.exec(cleanText)) !== null) {
    const letra = matchRif[1].toUpperCase();
    const digitsAll = (matchRif[2] + matchRif[3]).replace(/[Oo]/g, '0').replace(/[Il]/g, '1').replace(/\D/g, '');
    if (digitsAll.length < 8 || digitsAll.length > 9) continue;
    if (digitsAll.includes('507008657') || digitsAll.includes('50700865')) continue;
    const cuerpo = digitsAll.slice(0, -1).padStart(8, '0');
    const dv = digitsAll.slice(-1);
    rifProveedor = `${letra}-${cuerpo}-${dv}`;
    break;
  }

  // 2. Razón Social (cruce con catálogo de proveedores por RIF o por coincidencia de nombre OCR)
  let razonSocial = '';
  if (rifProveedor && Array.isArray(proveedoresCache)) {
    const rifKey = rifProveedor.replace(/[-\s]/g, '').toUpperCase();
    const provExistente = proveedoresCache.find(p =>
      String(p.rif || '').replace(/[-\s]/g, '').toUpperCase() === rifKey
    );
    if (provExistente) {
      razonSocial = provExistente.razon_social;
    }
  }

  // Fallback inteligente por nombre conocido en catálogo de proveedores (muy útil en OCR de logos/sellos)
  if ((!rifProveedor || !razonSocial) && Array.isArray(proveedoresCache) && proveedoresCache.length > 0) {
    const normDoc = normStr(cleanText);
    const stopWords = new Set(['CA', 'SA', 'FP', 'SRL', 'INVERSIONES', 'DISTRIBUIDORA', 'IMPORTADORA', 'COMERCIAL', 'GRUPO', 'DE', 'LA', 'EL', 'LOS', 'LAS', 'Y', 'EN', 'DEL', 'CON']);
    let bestProv = null;
    let bestScore = 0;

    for (const p of proveedoresCache) {
      const pNameNorm = normStr(p.razon_social);
      if (!pNameNorm) continue;
      const tokens = pNameNorm.split(' ').filter(t => t.length >= 4 && !stopWords.has(t));
      if (tokens.length === 0) continue;
      let hits = 0;
      for (const tok of tokens) {
        if (normDoc.includes(tok)) hits++;
      }
      // También probar nombre pegado (ej. "SAMYMOTORS" vs "SAMY MOTORS")
      const compactProv = pNameNorm.replace(/\s+/g, '');
      const compactDoc = normDoc.replace(/\s+/g, '');
      if (hits === 0 && compactProv.length >= 8 && compactDoc.includes(compactProv.slice(0, 10))) {
        hits = tokens.length;
      }
      const score = hits / tokens.length;
      if (hits >= 1 && score >= 0.5 && score > bestScore) {
        bestScore = score;
        bestProv = p;
      }
    }

    if (bestProv) {
      if (!rifProveedor && bestProv.rif) rifProveedor = bestProv.rif;
      if (!razonSocial && bestProv.razon_social) razonSocial = bestProv.razon_social;
    }
  }

  if (!razonSocial) {
    const matchRazon = cleanText.match(/(?:Raz[oó]n\s+Social|Empresa|Proveedor|Denominaci[oó]n\s+Comercial)[\s:]+([A-Z0-9\s.,&'-]{3,60}?)(?:RIF|R\.I\.F|Direcci[oó]n|Tel[eé]fono|Factura)/i);
    if (matchRazon && matchRazon[1]) {
      razonSocial = matchRazon[1].trim();
    } else {
      // Buscar primera línea de encabezado útil (descartando "SENIAT", RIF, fechas y números de factura)
      const headerLine = rawLines.find(l => l.length >= 5 && !/^SENIAT$/i.test(l) && !/^(?:RIF|R\.I\.F|FECHA|FACTURA)/i.test(l) && !/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}/.test(l));
      razonSocial = (headerLine || '')
        .replace(/^SENIAT\s+/i, '')
        .split(/\b(?:R\.?I\.?F\.?|FACTURA|N[°ºo\.]|FECHA|CONTROL)\b/i)[0]
        .replace(/[\s:,\-]+$/, '')
        .slice(0, 60)
        .trim();
    }
  }

  // 3. Número de Factura (soporta máquinas fiscales, facturas con prefijo F, preimpresas y OCR)
  let nroFactura = '';
  const palabrasInvalidasFact = /^(?:FISCAL|CREDITO|CONTADO|ORIGINAL|COPIA|FECHA|CONTROL|SENIAT|CLIENTE|NOMBRE|DIRECCION|TOTAL|BASE|IVA|FORMA|PAGO|NUMERO|NRO|DE|LA|EL)$/i;
  const facRegexes = [
    /\bFactura\s*[:#]\s*([A-Za-z]?\d{3,10})\b/i,
    /\bFACTURA\s*(?:N[°ºo\.]*|Nro\.?|N[uú]mero)\s*[:#]?\s*([A-Za-z]?\d{3,10})\b/i,
    /(?:N[°ºo\.]*|Nro\.?|N[uú]mero)\s*(?:de\s+)?Factura\s*[:#]?\s*([A-Za-z]?\d{3,10})\b/i,
    /\b(F\d{6,8})\b/, // Ej. Disbattery F0033897
    /\bFactura\s+([A-Za-z]?\d{4,10})\b/i
  ];

  for (const reg of facRegexes) {
    const m = cleanText.match(reg);
    if (m && m[1]) {
      const cand = m[1].replace(/[^A-Za-z0-9\-]/g, '').trim();
      if (cand.length >= 3 && /\d/.test(cand) && !palabrasInvalidasFact.test(cand)) {
        nroFactura = cand;
        break;
      }
    }
  }

  if (!nroFactura) {
    alertas.push('⚠️ N° de Factura no detectado con certeza (verificar en el visor PDF).');
  }

  // 4. Número de Control (COO en máquina fiscal o 00-XXXXXX en preimpresa)
  let nroControl = '';
  const ctrlRegexes = [
    /\b(?:COO|C\.O\.O|C00)\s*[:#]?\s*(\d{4,10})\b/i,
    /(?:N[°ºo\.]*|Nro\.?|N[uú]mero)?\s*(?:de\s+)?Control\s*[:#]?\s*(\d{2}[-\s]\d{4,8}|\d{6,8})\b/i,
    /\b(00-\d{5,8}|01-\d{5,8})\b/
  ];

  for (const reg of ctrlRegexes) {
    const m = cleanText.match(reg);
    if (m && m[1]) {
      nroControl = m[1].replace(/\s/g, '').trim();
      break;
    }
  }

  if (!nroControl) {
    alertas.push('⚠️ Falta N° de Control (verificar documento original).');
  }

  // 5. Fecha de Emisión (descarta fechas de imprenta/providencia/vencimiento y años inválidos)
  let fechaEmision = '';
  function formatearFechaStr(rawF) {
    const cleanF = String(rawF || '').trim().replace(/[\/\.\s]+/g, '-');
    const parts = cleanF.split('-').filter(Boolean);
    if (parts.length !== 3) return '';
    let d, m, y;
    if (parts[0].length === 4) {
      // YYYY-MM-DD
      y = parts[0]; m = parts[1].padStart(2, '0'); d = parts[2].padStart(2, '0');
    } else {
      // DD-MM-YYYY
      d = parts[0].padStart(2, '0'); m = parts[1].padStart(2, '0'); y = parts[2];
      if (y.length === 2) y = '20' + y;
    }
    const yNum = Number(y), mNum = Number(m), dNum = Number(d);
    if (isNaN(yNum) || isNaN(mNum) || isNaN(dNum)) return '';
    if (yNum < 2024 || yNum > 2030 || mNum < 1 || mNum > 12 || dNum < 1 || dNum > 31) return '';
    return `${y}-${m}-${d}`;
  }

  // A. Prioridad 1: 'FECHA (DE )?EMISION'
  const mEmision = cleanText.match(/FECHA\s*(?:DE\s+)?EMISI[OÓ]N\s*[:#]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/i);
  if (mEmision && mEmision[1]) {
    fechaEmision = formatearFechaStr(mEmision[1]);
  }
  // B. Prioridad 2: Formato máquina fiscal (ej. 28/10/2026 09:11:38 o 12/11/2026 08:35:41)
  if (!fechaEmision) {
    const mFiscal = cleanText.match(/\b(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})\s+\d{1,2}:\d{2}(?::\d{2})?\b/);
    if (mFiscal && mFiscal[1]) {
      fechaEmision = formatearFechaStr(mFiscal[1]);
    }
  }
  // C. Prioridad 3: 'FECHA FACTURA'
  if (!fechaEmision) {
    const mFacFecha = cleanText.match(/FECHA\s*(?:DE\s+(?:LA\s+)?)?FACTURA\s*[:#]?\s*(\d{1,2}[\/\-\.]\d{1,2}[\/\-\.]\d{2,4})/i);
    if (mFacFecha && mFacFecha[1]) {
      fechaEmision = formatearFechaStr(mFacFecha[1]);
    }
  }
  // D. Prioridad 4: Fecha general descartando imprenta, providencias y vencimiento
  if (!fechaEmision) {
    const regexGen = /\b(\d{1,2}[\/\-]\d{1,2}[\/\-]202[4-9])\b/g;
    let matchF;
    while ((matchF = regexGen.exec(cleanText)) !== null) {
      const idx = matchF.index;
      const context = cleanText.slice(Math.max(0, idx - 65), Math.min(cleanText.length, idx + 45)).toLowerCase();
      if (
        !context.includes('providencia') &&
        !context.includes('imprenta') &&
        !context.includes('g.o.') &&
        !context.includes('snat') &&
        !context.includes('autorizada') &&
        !context.includes('vencimiento') &&
        !context.includes('vence')
      ) {
        const parsed = formatearFechaStr(matchF[1]);
        if (parsed) {
          fechaEmision = parsed;
          break;
        }
      }
    }
  }

  if (!fechaEmision) {
    alertas.push('⚠️ Fecha de emisión no detectada — ingrésala mirando el visor PDF.');
  }

  // 6. Detección Inteligente de Moneda y Montos (Base Imponible, IVA 16%, Total Bs.)
  function parseMonto(str) {
    if (!str) return 0;
    let s = String(str).trim().replace(/[Oo]/g, '0').replace(/[^0-9.,]/g, '');
    if (!s) return 0;
    if (s.includes(',') && s.includes('.')) {
      if (s.lastIndexOf('.') < s.lastIndexOf(',')) {
        s = s.replace(/\./g, '').replace(',', '.'); // Latino: 154.208,98 -> 154208.98
      } else {
        s = s.replace(/,/g, ''); // Internacional: 154,208.98 -> 154208.98
      }
    } else if (s.includes(',')) {
      const parts = s.split(',');
      if (parts[parts.length - 1].length === 2) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if ((s.match(/\./g) || []).length > 1) {
      const lastDot = s.lastIndexOf('.');
      const decimals = s.slice(lastDot + 1);
      if (decimals.length === 2) {
        s = s.slice(0, lastDot).replace(/\./g, '') + '.' + decimals;
      } else {
        s = s.replace(/\./g, '');
      }
    }
    const val = parseFloat(s);
    return isNaN(val) ? 0 : val;
  }

  // Detectar si la factura incluye su propia Tasa BCV oficial
  let tasaBcvFactura = tasaBcv || 889.58;
  const mBcv = cleanText.match(/(?:Tipo\s+de\s+Cambio|Tasa(?:\s+de\s+Cambio)?)\s*(?:BCV)?\s*[:#]?\s*(?:Bs\.?\s*)?([0-9]{2,4}[.,][0-9]{2,4})/i);
  if (mBcv) {
    const t = parseMonto(mBcv[1]);
    if (t > 20 && t < 50000) tasaBcvFactura = t;
  }

  let baseBs = 0, ivaBs = 0, totBs = 0;
  let baseUsd = 0, totUsd = 0;

  const numPattern = '([0-9]{1,3}(?:[.,\\s]?[0-9]{3})*[.,][0-9]{2})';
  const cleanTextSinValorTotal = cleanText.replace(/\bValor\s+Total\b/gi, ' ');

  // A. Total en Bs.
  const totPatterns = [
    new RegExp(`Total\\s+A\\s+Pagar.{0,45}?(?:USD\\s*[0-9.,]+\\s*)?Bs\\.?\\s*${numPattern}`, 'i'),
    new RegExp(`TOTAL\\s+Bs\\.?\\s*[:=]?\\s*${numPattern}`, 'i'),
    new RegExp(`TOTAL\\s+(?:GENERAL|FACTURA|FACTURADO|A\\s+PAGAR)\\s*[:=]?\\s*(?:Bs\\.?\\s*)?${numPattern}`, 'i'),
    new RegExp(`\\bTotal\\s*[:=]?\\s*(?:USD\\s*[0-9.,]+\\s*)?Total\\s*[:=]?\\s*Bs\\.?\\s*${numPattern}`, 'i'),
    new RegExp(`\\bTotal\\s*(?:Factura|General|Facturado|Bs)?[^0-9a-zA-Z]{0,30}?Bs\\.?\\s*${numPattern}`, 'i'),
    new RegExp(`(?:TOTAL\\s+Bs|TOTAL\\s+VES|TOTAL\\s*[:=])\\s*${numPattern}`, 'i')
  ];
  for (const reg of totPatterns) {
    const m = cleanTextSinValorTotal.match(reg);
    if (m && m[1]) {
      const v = parseMonto(m[1]);
      if (v > 0) { totBs = v; break; }
    }
  }

  // B. Base Imponible en Bs. (incluye SUBTTL / SOBTTL de máquina fiscal Bematech/Matute)
  const basePatterns = [
    new RegExp(`BI\\s*G(?:16(?:,00)?)?%?\\s*[:=]?\\s*${numPattern}`, 'i'),
    new RegExp(`(?:SUBTTL|SOBTTL|SUSTTL|SUB\\s*TTL)\\s*(?:Bs\\.?)?\\s*[:=]?\\s*${numPattern}`, 'i'),
    new RegExp(`(?:Base\\s+Imponible|Sub[\\s-]?total|Total\\s+Neto).{0,45}?(?:USD\\s*[0-9.,]+\\s*)?Bs\\.?\\s*${numPattern}`, 'i'),
    new RegExp(`(?:Base\\s+Imponible|Sub[\\s-]?total)\\s*[:=]?\\s*${numPattern}`, 'i'),
    new RegExp(`Bs\\.?\\s*${numPattern}\\s*(?:Base\\s+Imponible|Subtotal)`, 'i')
  ];
  for (const reg of basePatterns) {
    const m = cleanText.match(reg);
    if (m && m[1]) {
      const v = parseMonto(m[1]);
      if (v > 0) { baseBs = v; break; }
    }
  }

  // C. IVA en Bs.
  const ivaPatterns = [
    new RegExp(`IVA\\s*G(?:16(?:,00)?)?%?\\s*[:=]?\\s*${numPattern}`, 'i'),
    new RegExp(`(?:Alicuota\\s+I\\.?V\\.?A|Monto\\s+Total\\s+del\\s+IVA|Total\\s+I\\.?V\\.?A|I\\.?V\\.?A\\.?\\s*(?:16(?:[.,]00)?%?)?).{0,60}?Bs\\.?\\s*${numPattern}`, 'i'),
    new RegExp(`\\bI\\.?V\\.?A\\.?\\s*(?:16(?:[.,]00)?%?)?\\s*[:=]?\\s*${numPattern}`, 'i')
  ];
  for (const reg of ivaPatterns) {
    const m = cleanText.match(reg);
    if (m && m[1]) {
      const v = parseMonto(m[1]);
      if (v > 0) { ivaBs = v; break; }
    }
  }

  // D. Validación matemática cruzada (evita tomar un monto de ítem o USD por error)
  if (baseBs > 0 && ivaBs > 0 && totBs > 0) {
    const suma = Number((baseBs + ivaBs).toFixed(2));
    if (Math.abs(suma - totBs) > 5.0) {
      // Si Base e IVA cuadran al 16% exacto, confiar en Base + IVA sobre un Total mal leído por OCR
      const ratioIva = ivaBs / baseBs;
      if (ratioIva >= 0.155 && ratioIva <= 0.165) {
        totBs = suma;
      } else if (totBs > baseBs && Math.abs((totBs - baseBs) / baseBs - 0.16) <= 0.01) {
        ivaBs = Number((totBs - baseBs).toFixed(2));
      }
    }
  } else if (totBs > 0 && baseBs === 0 && ivaBs === 0) {
    baseBs = Number((totBs / 1.16).toFixed(2));
    ivaBs = Number((totBs - baseBs).toFixed(2));
  } else if (totBs > 0 && baseBs > 0 && ivaBs === 0) {
    if (totBs > baseBs) ivaBs = Number((totBs - baseBs).toFixed(2));
  } else if (totBs > 0 && baseBs === 0 && ivaBs > 0) {
    if (totBs > ivaBs) baseBs = Number((totBs - ivaBs).toFixed(2));
  } else if (baseBs > 0 && totBs === 0) {
    if (ivaBs === 0) ivaBs = Number((baseBs * 0.16).toFixed(2));
    totBs = Number((baseBs + ivaBs).toFixed(2));
  }

  // Contravalor referencial en Dólares ($ USD)
  if (totUsd === 0 && tasaBcvFactura > 0) {
    baseUsd = Number((baseBs / tasaBcvFactura).toFixed(2));
    totUsd = Number((totBs / tasaBcvFactura).toFixed(2));
  }

  // Comprobar cuadre matemático
  if (totBs <= 0) {
    alertas.push('⚠️ Montos en Bs. no detectados automáticamente — verifica con el visor PDF.');
  } else {
    const delta = Math.abs((baseBs + ivaBs) - totBs);
    if (delta > 2.0) {
      alertas.push(`⚠️ Revisar cuadre de totales: Base Bs. ${baseBs.toFixed(2)} + IVA Bs. ${ivaBs.toFixed(2)} ≠ Total Bs. ${totBs.toFixed(2)}`);
    }
  }

  if (!rifProveedor) {
    alertas.push('⚠️ RIF del proveedor no detectado — verifica en el visor PDF.');
  }

  if (meta.origen === 'OCR') {
    const confLabel = typeof meta.ocrConfidence === 'number' && meta.ocrConfidence > 0 ? ` (${meta.ocrConfidence}% confianza)` : '';
    if (typeof meta.ocrConfidence === 'number' && meta.ocrConfidence < 65) {
      alertas.unshift(`🔍 Lectura OCR parcial${confLabel} — revisa y confirma los montos con el visor PDF.`);
    }
  }

  // 7. Clasificación Contable Sugerida
  let tipoServicio = 'MERCANCIA_REPUESTOS';
  let aplicaInventario = 1;

  const lowText = cleanText.toLowerCase();
  const esMercanciaKws = ['repuesto', 'filtro', 'correa', 'pastilla', 'bomba', 'amortiguador', 'bujia', 'aceite', 'lubricant', 'estopera', 'disco', 'rodamient', 'embrague', 'freno', 'relay', 'halog', 'socate', 'autopart', 'switch', 'motor'];
  const esActivoKws = ['computador', 'laptop', 'impresora', 'mueble', 'escritorio', 'silla', 'aire acondicionado', 'estanteria'];
  const esGastoKws = ['honorarios', 'asesoria', 'contable', 'legal', 'flete', 'transporte', 'alquiler', 'papeleria', 'encomienda'];

  if (esMercanciaKws.some(k => lowText.includes(k))) {
    tipoServicio = 'MERCANCIA_REPUESTOS';
    aplicaInventario = 1;
  } else if (esActivoKws.some(k => lowText.includes(k))) {
    tipoServicio = 'ACTIVO_FIJO_EQUIPOS';
    aplicaInventario = 0;
  } else if (esGastoKws.some(k => lowText.includes(k))) {
    tipoServicio = 'SERVICIOS_CONTABLES_Y_LEGALES';
    aplicaInventario = 0;
  }

  const camposCriticosOk = Boolean(rifProveedor && nroFactura && fechaEmision && totBs > 0);
  const estado = (camposCriticosOk && alertas.length === 0) ? 'LISTO' : (camposCriticosOk ? 'ADVERTENCIA' : 'REVISAR');

  return {
    id: `pdf-${Date.now()}-${paginaNum}-${Math.random().toString(36).substr(2, 6)}`,
    archivo_nombre: fileName,
    file: fileObject,
    pagina: paginaNum,
    total_paginas: totalPaginas,
    periodo: fechaEmision ? fechaEmision.slice(0, 7) : periodoDefecto,
    fecha: fechaEmision,
    rif: rifProveedor,
    razon_social: razonSocial,
    nro_factura: nroFactura,
    nro_control: nroControl,
    tipo_servicio: tipoServicio,
    aplica_inventario: aplicaInventario,
    base_imponible_bs: baseBs,
    alicuota: 16.0,
    iva_bs: ivaBs,
    total_bs: totBs,
    base_imponible_divisa: baseUsd,
    total_divisa: totUsd,
    tasa_bcv: tasaBcvFactura || tasaBcv,
    estado_validacion: estado,
    alertas: alertas,
    asentado: false
  };
}

// Renderizado de la Bandeja de Validación (Staging Grid)
function renderBandejaStagingFacturas() {
  const tbody = document.getElementById('tbody-staging-compras-pdf');
  if (!tbody) return;

  const totalComps = stagingFacturasCompras.length;
  const listos = stagingFacturasCompras.filter(f => f.estado_validacion === 'LISTO' && !f.asentado && !f.es_duplicada && !f.es_fuera_de_periodo).length;
  const duplicadas = stagingFacturasCompras.filter(f => f.es_duplicada && !f.asentado).length;
  const fueraPeriodo = stagingFacturasCompras.filter(f => f.es_fuera_de_periodo && !f.asentado && !f.es_duplicada).length;
  const alertas = stagingFacturasCompras.filter(f => f.estado_validacion !== 'LISTO' && !f.asentado && !f.es_duplicada && !f.es_fuera_de_periodo).length;
  const asentados = stagingFacturasCompras.filter(f => f.asentado).length;

  let sumBaseBs = 0;
  let sumIvaBs = 0;
  let sumTotBs = 0;
  let sumTotUsd = 0;

  stagingFacturasCompras.forEach(f => {
    if (!f.asentado) {
      sumBaseBs += Number(f.base_imponible_bs || 0);
      sumIvaBs += Number(f.iva_bs || 0);
      sumTotBs += Number(f.total_bs || 0);
      sumTotUsd += Number(f.total_divisa || 0);
    }
  });

  // KPIs
  if (document.getElementById('kpi-staging-total')) document.getElementById('kpi-staging-total').textContent = totalComps;
  if (document.getElementById('kpi-staging-listos')) document.getElementById('kpi-staging-listos').textContent = listos;
  if (document.getElementById('kpi-staging-alertas')) {
    const parts = [];
    if (alertas > 0) parts.push(`${alertas} alertas`);
    if (duplicadas > 0) parts.push(`${duplicadas} dup`);
    if (fueraPeriodo > 0) parts.push(`${fueraPeriodo} mes distinto`);
    document.getElementById('kpi-staging-alertas').textContent = parts.length > 0 ? parts.join(' • ') : '0';
  }
  if (document.getElementById('kpi-staging-tot-bs')) document.getElementById('kpi-staging-tot-bs').textContent = `Bs. ${Number(sumTotBs).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  if (document.getElementById('kpi-staging-tot-usd')) document.getElementById('kpi-staging-tot-usd').textContent = `$${Number(sumTotUsd).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;

  const btnAsentarTodo = document.getElementById('btn-asentar-todo-staging');
  if (btnAsentarTodo) {
    btnAsentarTodo.disabled = (listos === 0);
    btnAsentarTodo.innerHTML = `⚡ Asentar Todo el Lote Válido (${listos} comprobantes)`;
  }

  if (stagingFacturasCompras.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="10" style="text-align: center; padding: 36px 16px; color: #64748b;">
          <div style="font-size: 2.2rem; margin-bottom: 8px;">📂</div>
          <strong style="color: #1e293b; font-size: 0.95rem;">No hay facturas cargadas en la bandeja de previsualización</strong>
          <p style="font-size: 0.78rem; margin-top: 4px; color: #94a3b8;">Arrastra archivos en formato PDF o haz clic en "Seleccionar Facturas PDF" para comenzar la extracción automática.</p>
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = stagingFacturasCompras.map((f, idx) => {
    const isAsentado = Boolean(f.asentado);
    const isDup = Boolean(f.es_duplicada);
    const isFuera = Boolean(f.es_fuera_de_periodo && !isAsentado && !isDup);

    let badgeStatus;
    if (isAsentado) {
      if (f.asentado_modo === 'SOLO_INVENTARIO') {
        badgeStatus = `<span class="badge" style="background:#059669; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;" title="Mercancía con entrada en inventario sin afectación a libro fiscal">📦 EN INVENTARIO (SIN LIBRO)</span>`;
      } else {
        badgeStatus = `<span class="badge" style="background:#10b981; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;">✓ ASENTADA</span>`;
      }
    } else if (isDup) {
      const yaEnAlmacen = Boolean(f.duplicado_info?.movimiento_id || f.movimiento_id);
      if (yaEnAlmacen) {
        badgeStatus = `<span class="badge" style="background:#059669; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;" title="Esta factura ya está en el Libro de Compras (Período ${f.duplicado_info?.periodo || ''}) y cuenta con Entrada en Almacén #${f.duplicado_info?.movimiento_id || f.movimiento_id}">✓ YA EN LIBRO E INVENTARIO</span>`;
      } else {
        badgeStatus = `<span class="badge" style="background:#ef4444; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;" title="${(f.alertas || []).join(' • ')}">🚫 YA EN EL LIBRO</span>`;
      }
    } else if (f.es_fuera_de_periodo) {
      badgeStatus = `<span class="badge" style="background:#d97706; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;" title="${(f.alertas || []).join(' • ')}">📅 MES DISTINTO (${f.mes_factura || (f.fecha || '').slice(0, 7)})</span>`;
    } else if (f.estado_validacion === 'LISTO') {
      badgeStatus = `<span class="badge" style="background:#0284c7; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;">✅ LISTA</span>`;
    } else {
      badgeStatus = `<span class="badge" style="background:#f59e0b; color:#fff; font-weight:800; font-size:0.75rem; padding:4px 9px; border-radius:4px; white-space:nowrap; display:inline-block;" title="${(f.alertas || []).join(' • ')}">⚠️ REVISAR</span>`;
    }

    const rowBg = isAsentado ? '#f0fdf4' : (isDup ? '#fff1f2' : (isFuera ? '#fffbeb' : (idx % 2 === 0 ? '#ffffff' : '#f8fafc')));
    const borderStyle = isDup ? 'border-left: 4px solid #ef4444;' : (isAsentado ? 'border-left: 4px solid #10b981;' : (isFuera ? 'border-left: 4px solid #d97706;' : ''));

    return `
      <tr style="background: ${rowBg}; border-bottom: 1px solid #e2e8f0; font-size: 0.82rem; ${borderStyle}">
        <td style="padding: 10px 6px; font-weight: 700; color: #64748b; text-align: center; width: 40px; min-width: 40px;">${idx + 1}</td>
        
        <!-- Archivo y Visor -->
        <td style="padding: 10px 8px; width: 195px; min-width: 195px;">
          <div style="font-weight: 700; color: #0B2447; max-width: 185px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; cursor: pointer;" onclick="abrirVisorDetalleFacturaStaging(${idx})" title="${f.archivo_nombre} - Clic para ver ficha completa">
            📄 ${f.archivo_nombre}
          </div>
          <button type="button" class="btn-link" onclick="abrirVisorDetalleFacturaStaging(${idx})" style="font-size: 0.74rem; color: #0284c7; padding: 0; background: none; border: none; cursor: pointer; text-decoration: underline; margin-top: 3px; font-weight: 700; display: inline-flex; align-items: center; gap: 3px;">
            👁️ Ficha & PDF
          </button>
        </td>

        <!-- Fecha -->
        <td style="padding: 10px 8px; width: 145px; min-width: 145px;">
          <input type="date" value="${f.fecha}" class="form-control" style="font-size: 0.80rem; padding: 4px 6px; width: 130px; font-weight: 600;"
            ${isAsentado ? 'disabled' : ''} onchange="actualizarCampoStaging(${idx}, 'fecha', this.value)">
        </td>

        <!-- Proveedor (RIF y Nombre) -->
        <td style="padding: 10px 8px; width: 250px; min-width: 250px;">
          <input type="text" value="${f.rif}" placeholder="J-12345678-9" class="form-control" style="font-size: 0.78rem; padding: 4px 6px; width: 120px; font-family: monospace; font-weight: 700;"
            ${isAsentado ? 'disabled' : ''} onchange="actualizarCampoStaging(${idx}, 'rif', this.value)">
          <input type="text" value="${f.razon_social}" placeholder="Razón Social" class="form-control" style="font-size: 0.76rem; padding: 4px 6px; width: 235px; margin-top: 3px; font-weight: 600;"
            ${isAsentado ? 'disabled' : ''} onchange="actualizarCampoStaging(${idx}, 'razon_social', this.value)">
        </td>

        <!-- Factura y Control -->
        <td style="padding: 10px 8px; width: 140px; min-width: 140px;">
          <div style="display:flex; flex-direction:column; gap:3px;">
            <input type="text" value="${f.nro_factura}" placeholder="N° Factura" class="form-control" style="font-size: 0.78rem; padding: 4px 6px; width: 120px; font-weight: 700;"
              ${isAsentado ? 'disabled' : ''} onchange="actualizarCampoStaging(${idx}, 'nro_factura', this.value)">
            <input type="text" value="${f.nro_control}" placeholder="N° Control" class="form-control" style="font-size: 0.74rem; padding: 4px 6px; width: 120px; color: #475569;"
              ${isAsentado ? 'disabled' : ''} onchange="actualizarCampoStaging(${idx}, 'nro_control', this.value)">
          </div>
        </td>

        <!-- Clasificación Contable -->
        <td style="padding: 10px 8px; width: 210px; min-width: 210px;">
          <select class="form-control" style="font-size: 0.76rem; padding: 4px 6px; font-weight: 700; border-radius: 6px; width: 195px; ${getClasificacionColorStyle(f.tipo_servicio)}"
            ${isAsentado ? 'disabled' : ''} onchange="cambiarClasificacionStaging(${idx}, this.value)">
            <option value="MERCANCIA_REPUESTOS" ${f.tipo_servicio === 'MERCANCIA_REPUESTOS' ? 'selected' : ''}>📦 Mercancía (Inventario)</option>
            <option value="ACTIVO_FIJO_EQUIPOS" ${f.tipo_servicio === 'ACTIVO_FIJO_EQUIPOS' ? 'selected' : ''}>🏢 Activo Fijo / Equipos</option>
            <option value="SERVICIOS_CONTABLES_Y_LEGALES" ${f.tipo_servicio === 'SERVICIOS_CONTABLES_Y_LEGALES' ? 'selected' : ''}>⚖️ Asesoría Contable (053/055)</option>
            <option value="HONORARIOS_NO_MERCANTILES" ${f.tipo_servicio === 'HONORARIOS_NO_MERCANTILES' ? 'selected' : ''}>🎓 Honorarios Prof. (002/004)</option>
            <option value="CONTRATISTAS_OBRAS_SERVICIOS" ${f.tipo_servicio === 'CONTRATISTAS_OBRAS_SERVICIOS' ? 'selected' : ''}>🛠️ Contratistas / Obras (053/055)</option>
            <option value="SERVICIOS_TECNICOS_Y_SISTEMAS" ${f.tipo_servicio === 'SERVICIOS_TECNICOS_Y_SISTEMAS' ? 'selected' : ''}>💻 Sistemas / Técnicos (053/055)</option>
            <option value="FLETES_Y_TRANSPORTE" ${f.tipo_servicio === 'FLETES_Y_TRANSPORTE' ? 'selected' : ''}>🚚 Fletes / Transporte (071/072)</option>
            <option value="ARRENDAMIENTO_INMUEBLES" ${f.tipo_servicio === 'ARRENDAMIENTO_INMUEBLES' ? 'selected' : ''}>🏢 Arrend. Inmuebles (057/058)</option>
            <option value="ARRENDAMIENTO_MUEBLES" ${f.tipo_servicio === 'ARRENDAMIENTO_MUEBLES' ? 'selected' : ''}>🔩 Arrend. Muebles (061/062)</option>
            <option value="COMISIONES_MERCANTILES" ${f.tipo_servicio === 'COMISIONES_MERCANTILES' ? 'selected' : ''}>🤝 Comisiones Merc. (018/019)</option>
            <option value="PUBLICIDAD_Y_PROPAGANDA" ${f.tipo_servicio === 'PUBLICIDAD_Y_PROPAGANDA' ? 'selected' : ''}>📣 Publicidad (083/084)</option>
            <option value="PUBLICIDAD_RADIO" ${f.tipo_servicio === 'PUBLICIDAD_RADIO' ? 'selected' : ''}>📻 Publicidad Radio (086)</option>
            <option value="GASTOS_MANTENIMIENTO_FERRETERIA" ${f.tipo_servicio === 'GASTOS_MANTENIMIENTO_FERRETERIA' ? 'selected' : ''}>🔧 Mantenimiento (053/055)</option>
            <option value="GASTOS_OPERATIVOS_VARIOS" ${f.tipo_servicio === 'GASTOS_OPERATIVOS_VARIOS' ? 'selected' : ''}>📑 Otros Gastos / Servicios</option>
          </select>
          <div style="font-size: 0.70rem; color: #64748b; margin-top: 3px; font-weight: 600;">
            ${f.aplica_inventario === 1 ? '✓ Genera Entrada de Almacén' : '• Sin afectación de stock'}
          </div>
        </td>

        <!-- Base e IVA -->
        <td style="padding: 10px 8px; width: 150px; min-width: 150px; text-align: right; font-family: monospace;">
          <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 2px;">
            <div style="font-weight: 700; color: #1e293b; font-size: 0.82rem;">
              Bs. <input type="number" step="0.01" value="${f.base_imponible_bs}" style="font-size: 0.78rem; width: 95px; text-align: right; border: 1px solid #cbd5e1; border-radius: 4px; padding: 2px 4px; font-weight: 700;"
                ${isAsentado ? 'disabled' : ''} onchange="recalcularMontosStaging(${idx}, 'base', this.value)">
            </div>
            <div style="font-size: 0.72rem; color: #64748b; font-weight: 600;">
              IVA: Bs. ${Number(f.iva_bs).toFixed(2)}
            </div>
          </div>
        </td>

        <!-- Total Factura (Doble Expresión) -->
        <td style="padding: 10px 8px; width: 155px; min-width: 155px; text-align: right; font-family: monospace;">
          <div style="font-weight: 800; color: #0284c7; font-size: 0.90rem;">
            Bs. ${Number(f.total_bs).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div style="font-size: 0.74rem; color: #15803d; font-weight: 700;">
            Ref: $${Number(f.total_divisa).toFixed(2)} USD
          </div>
        </td>

        <!-- Estado y Alertas -->
        <td style="padding: 10px 8px; width: 235px; min-width: 235px; text-align: center;">
          <div style="display: flex; flex-direction: column; align-items: center; gap: 4px;">
            ${badgeStatus}
            ${f.alertas && f.alertas.length > 0 && !isAsentado ? `
              <div style="font-size: 0.70rem; color: #92400e; line-height: 1.35; max-width: 220px; text-align: center; background: #fef3c7; border: 1px solid #fde68a; border-radius: 4px; padding: 4px 6px;" title="${f.alertas.join(' \n ')}">
                ${f.es_fuera_de_periodo 
                  ? `Factura previa (${f.fecha}). Entrada física a Inventario sin Libro.` 
                  : f.alertas[0]}
              </div>
            ` : ''}
          </div>
        </td>

        <!-- Acciones: Ficha de Detalle y Asiento Directo -->
        <td style="padding: 10px 8px; width: 385px; min-width: 385px; text-align: center;">
          <div style="display: flex; gap: 6px; justify-content: center; align-items: center; flex-wrap: nowrap;">
            <button type="button" class="btn btn-sm" onclick="abrirVisorDetalleFacturaStaging(${idx})" style="background: #0284c7; color: #fff; border: 1px solid #0284c7; font-weight: 700; font-size: 0.76rem; padding: 6px 11px; border-radius: 6px; display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; white-space: nowrap; cursor: pointer;" title="Ver ficha contable completa y documento PDF con botón de asiento">
              🔍 Detalle
            </button>
            ${isAsentado ? `
              <span style="color: #10b981; font-weight: 800; font-size: 0.82rem; margin-left: 4px; display: inline-flex; align-items: center; gap: 4px; flex-shrink: 0; white-space: nowrap;">
                ✓ ${f.asentado_modo === 'SOLO_INVENTARIO' ? 'En Inventario' : 'Asentada'}
              </span>
            ` : (isDup ? `
              ${Boolean(f.duplicado_info?.movimiento_id || f.movimiento_id) ? `
                <span class="badge" style="background:#dcfce7; color:#166534; font-size:0.74rem; padding:5px 9px; font-weight:800; flex-shrink:0; white-space:nowrap;">✓ En Inventario #${f.duplicado_info?.movimiento_id || f.movimiento_id}</span>
              ` : `
                <span class="badge" style="background:#fee2e2; color:#b91c1c; font-size:0.72rem; padding:5px 8px; font-weight:800; flex-shrink:0; white-space:nowrap;" title="Esta factura ya existe en el Libro de Compras.">🚫 Ya en Libro</span>
                ${f.aplica_inventario === 1 ? `
                  <button type="button" class="btn btn-sm" onclick="asentarSoloInventarioStaging(${idx})" style="background:#059669; color:#fff; font-size:0.74rem; padding:5px 10px; font-weight:800; border:none; border-radius:6px; flex-shrink:0; white-space:nowrap; cursor:pointer;" title="Registrar entrada física a Almacén / Inventario sin duplicar en Libro de Compras">
                    📦 Solo Inv.
                  </button>
                ` : ''}
              `}
              <button type="button" class="btn btn-sm" onclick="quitarFacturaStaging(${idx})" style="background:#f1f5f9; color:#64748b; font-weight:700; font-size:0.76rem; padding:6px 9px; border-radius:6px; border:1px solid #cbd5e1; flex-shrink:0; cursor:pointer;" title="Quitar de la bandeja">✕</button>
            ` : (isFuera ? `
              <button type="button" class="btn btn-sm" onclick="asentarSoloInventarioStaging(${idx})" style="background: linear-gradient(135deg, #059669 0%, #047857 100%); color:#fff; font-weight:800; font-size:0.76rem; padding:6px 12px; border:none; border-radius:6px; display:inline-flex; align-items:center; gap:5px; box-shadow: 0 2px 5px rgba(5,150,105,0.35); flex-shrink:0; white-space:nowrap; cursor:pointer;" title="Dar entrada física solo a Inventario (Sin asentar en Libro de Compras para no alterar el período fiscal)">
                📦 Dar Entrada a Inventario
              </button>
              <button type="button" class="btn btn-sm" onclick="asentarFacturaStagingIndividual(${idx})" style="background:#3b82f6; color:#fff; font-size:0.76rem; padding:6px 11px; font-weight:700; border:none; border-radius:6px; display:inline-flex; align-items:center; gap:4px; flex-shrink:0; white-space:nowrap; cursor:pointer;" title="Asentar en Libro de Compras + Inventario">
                ✓ Libro + Inv.
              </button>
              <button type="button" class="btn btn-sm" onclick="quitarFacturaStaging(${idx})" style="background:#f1f5f9; color:#64748b; font-weight:700; font-size:0.76rem; padding:6px 9px; border-radius:6px; border:1px solid #cbd5e1; flex-shrink:0; cursor:pointer;" title="Quitar de la bandeja">
                ✕
              </button>
            ` : `
              <button type="button" class="btn btn-emerald btn-sm" onclick="asentarFacturaStagingIndividual(${idx})" style="font-weight:800; font-size:0.76rem; padding:6px 14px; border-radius:6px; flex-shrink:0; white-space:nowrap; cursor:pointer;" title="Dar visto bueno y asentar esta factura en el Libro de Compras">
                ✓ Asentar
              </button>
              <button type="button" class="btn btn-sm" onclick="quitarFacturaStaging(${idx})" style="background:#f1f5f9; color:#64748b; font-weight:700; font-size:0.76rem; padding:6px 9px; border-radius:6px; border:1px solid #cbd5e1; flex-shrink:0; cursor:pointer;" title="Quitar de la bandeja">
                ✕
              </button>
            `))}
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function getClasificacionColorStyle(tipo) {
  if (tipo === 'MERCANCIA_REPUESTOS') return 'background:#ecfdf5; color:#065f46; border-color:#a7f3d0;';
  if (tipo === 'ACTIVO_FIJO_EQUIPOS') return 'background:#eff6ff; color:#1e40af; border-color:#bfdbfe;';
  return 'background:#fefce8; color:#854d0e; border-color:#fde047;';
}

function cambiarClasificacionStaging(idx, nuevoTipo) {
  if (!stagingFacturasCompras[idx]) return;
  stagingFacturasCompras[idx].tipo_servicio = nuevoTipo;
  stagingFacturasCompras[idx].aplica_inventario = (nuevoTipo === 'MERCANCIA_REPUESTOS') ? 1 : 0;
  renderBandejaStagingFacturas();
}

async function actualizarCampoStaging(idx, campo, valor) {
  const f = stagingFacturasCompras[idx];
  if (!f) return;
  f[campo] = valor;
  if (campo === 'fecha') {
    const mesMatch = String(valor || '').trim().slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(mesMatch)) {
      f.mes_factura = mesMatch;
    }
    validarPeriodoFacturaStaging(f);
    recalcularEstadoValidacionStaging(f);
    renderBandejaStagingFacturas();
  } else if (campo === 'rif' || campo === 'nro_factura' || campo === 'nro_control') {
    await chequearDuplicadoFiscal(f);
    recalcularEstadoValidacionStaging(f);
    renderBandejaStagingFacturas();
  } else {
    recalcularEstadoValidacionStaging(f);
    renderBandejaStagingFacturas();
  }
}

function recalcularMontosStaging(idx, campo, nuevoValor) {
  const f = stagingFacturasCompras[idx];
  if (!f) return;
  const num = parseFloat(nuevoValor) || 0;
  const tasa = Number(f.tasa_bcv || tasaBcvExtractor || 889.58);
  const rawAlic = f.alicuota !== undefined && f.alicuota !== null ? Number(f.alicuota) : 0.16;
  const alicDec = rawAlic > 1 ? rawAlic / 100 : rawAlic;
  if (campo === 'base') {
    f.base_imponible_bs = num;
    f.iva_bs = Number((num * alicDec).toFixed(2));
    f.total_bs = Number((num + f.iva_bs).toFixed(2));
    f.base_imponible_divisa = tasa > 0 ? Number((f.base_imponible_bs / tasa).toFixed(2)) : 0;
    f.total_divisa = tasa > 0 ? Number((f.total_bs / tasa).toFixed(2)) : 0;
  }
  recalcularEstadoValidacionStaging(f);
  renderBandejaStagingFacturas();
}

function quitarFacturaStaging(idx) {
  stagingFacturasCompras.splice(idx, 1);
  renderBandejaStagingFacturas();
}

function limpiarBandejaStaging() {
  if (stagingFacturasCompras.length === 0) return;
  if (!confirm('¿Deseas vaciar la bandeja de previsualización de facturas?')) return;
  stagingFacturasCompras = [];
  renderBandejaStagingFacturas();
  showToast('Bandeja de facturas vaciada.', 'info');
}

// Asentar Compra Directamente Solo a Inventario (Factura fuera de período o sin afectación a Libro de Compras)
async function asentarSoloInventarioStaging(idx) {
  const f = stagingFacturasCompras[idx];
  if (!f || f.asentado) return;

  if (!f.rif || !f.nro_factura) {
    showToast('La factura debe tener RIF y N° de Factura antes de registrar en inventario.', 'warning');
    return;
  }

  const rawAlic = f.alicuota !== undefined && f.alicuota !== null ? Number(f.alicuota) : 0.16;
  const alicDec = rawAlic > 1 ? rawAlic / 100 : rawAlic;

  const payload = {
    fecha: f.fecha,
    rif: f.rif,
    razon_social: f.razon_social || 'PROVEEDOR GENERAL',
    nro_factura: f.nro_factura,
    nro_control: f.nro_control || '00-000000',
    base_imponible_bs: f.base_imponible_bs,
    alicuota: alicDec,
    iva_bs: f.iva_bs,
    total_bs: f.total_bs,
    tasa_bcv: f.tasa_bcv || tasaBcvExtractor || 889.58,
    observaciones: `Entrada física a inventario (Factura fuera de período fiscal ${f.fecha} - N° ${f.nro_factura} ${f.razon_social}) sin afectación al Libro de Compras`
  };

  try {
    const res = await fetch('/api/fiscal/compras/solo-inventario', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await safeParseJsonExtractor(res);
    if (!res.ok) {
      throw new Error(data.error || 'Error al registrar en inventario');
    }

    f.asentado = true;
    f.asentado_modo = 'SOLO_INVENTARIO';
    f.estado_validacion = 'ASENTADA_INVENTARIO';
    f.movimiento_id = data.movimientoId;
    showToast(`📦 Factura [${f.nro_factura}] registrada exitosamente en Almacén / Inventario (Sin afectación al Libro de Compras).`, 'success');

    if (typeof loadLibroCompras === 'function') loadLibroCompras();
    if (typeof loadProducts === 'function') loadProducts();
    if (typeof loadMovements === 'function') loadMovements();
    renderBandejaStagingFacturas();
  } catch (error) {
    console.error('Error asentando solo inventario:', error);
    showToast(`❌ Error al registrar en inventario [${f.nro_factura}]: ${error.message}`, 'error');
  }
}

// Asentar Factura Individual con Visto Bueno
async function asentarFacturaStagingIndividual(idx) {
  const f = stagingFacturasCompras[idx];
  if (!f || f.asentado) return;

  if (f.es_duplicada) {
    showToast(`⚠️ No se puede asentar la factura [${f.nro_factura}]: ya existe registrada en el Libro de Compras.`, 'error');
    return;
  }

  if (!f.rif || !f.nro_factura || !f.fecha || Number(f.total_bs) <= 0) {
    showToast('Completa RIF, N° de Factura, Fecha y Base Imponible antes de asentar.', 'warning');
    return;
  }

  const rawAlic = f.alicuota !== undefined && f.alicuota !== null ? Number(f.alicuota) : 0.16;
  const alicDec = rawAlic > 1 ? rawAlic / 100 : rawAlic;
  const periodoPayload = getPeriodoActivoDefaultExtractor();

  const payload = {
    periodo: periodoPayload,
    fecha: f.fecha,
    rif: f.rif,
    razon_social: f.razon_social || 'PROVEEDOR GENERAL',
    nro_factura: f.nro_factura,
    nro_control: f.nro_control || '00-000000',
    tipo_servicio: f.tipo_servicio,
    aplica_inventario: f.aplica_inventario,
    base_imponible_bs: f.base_imponible_bs,
    alicuota: alicDec,
    iva_bs: f.iva_bs,
    total_bs: f.total_bs,
    iva_retenido_bs: 0.0,
    porcentaje_retencion: 0.0,
    tasa_bcv: f.tasa_bcv,
    archivo_origen: f.archivo_nombre
  };

  try {
    const res = await fetch('/api/fiscal/libro-compras', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await safeParseJsonExtractor(res);
    if (!res.ok) {
      throw new Error(data.error || 'Error al asentar factura');
    }

    f.id = data.id || f.id;
    f.periodo = periodoPayload;
    f.asentado = true;
    f.estado_validacion = 'ASENTADA';
    showToast(`✅ Factura [${f.nro_factura}] asentada formalmente en el Libro de Compras (Op #${data.nro_operacion || ''}).`, 'success');

    // Recargar vista principal del libro y Forma 30 si están disponibles
    if (typeof loadLibroCompras === 'function') loadLibroCompras();
    if (typeof loadDeclaracionIva === 'function') loadDeclaracionIva();
    renderBandejaStagingFacturas();
  } catch (error) {
    console.error('Error asentando factura:', error);
    showToast(`❌ Error al asentar [${f.nro_factura}]: ${error.message}`, 'error');
  }
}

// Asentar Todo el Lote Válido del Período (Omitiendo duplicadas y reservando meses anteriores para decisión)
async function asentarTodasFacturasValidadas() {
  const periodoDestino = getPeriodoActivoDefaultExtractor();
  const pendientes = stagingFacturasCompras.filter(f =>
    !f.asentado && !f.es_duplicada && !f.es_fuera_de_periodo &&
    f.rif && f.nro_factura && f.fecha && Number(f.total_bs) > 0
  );
  const fueraPeriodoOmitidas = stagingFacturasCompras.filter(f => !f.asentado && !f.es_duplicada && f.es_fuera_de_periodo);
  const duplicadasOmitidas = stagingFacturasCompras.filter(f => !f.asentado && f.es_duplicada);

  if (pendientes.length === 0) {
    if (fueraPeriodoOmitidas.length > 0) {
      showToast(`Hay ${fueraPeriodoOmitidas.length} facturas de meses previos. Por normativa fiscal SENIAT, elija para cada una: "📦 Solo Inv." o "✓ Libro + Inv.".`, 'warning');
    } else if (duplicadasOmitidas.length > 0) {
      showToast('Las facturas en la bandeja ya existen en el Libro de Compras (Duplicadas). Omitidas por normativa fiscal.', 'warning');
    } else {
      showToast('No hay facturas pendientes y listas para asentar en el mes en curso.', 'warning');
    }
    return;
  }

  let noteExtra = [];
  if (duplicadasOmitidas.length > 0) noteExtra.push(`${duplicadasOmitidas.length} duplicadas omitidas`);
  if (fueraPeriodoOmitidas.length > 0) noteExtra.push(`${fueraPeriodoOmitidas.length} de meses previos reservadas para decisión individual`);

  const confirmMsg = noteExtra.length > 0
    ? `¿Estás seguro de asentar formalmente ${pendientes.length} facturas del mes al Libro de Compras fiscal? (${noteExtra.join(' • ')}).`
    : `¿Estás seguro de asentar formalmente ${pendientes.length} facturas al Libro de Compras fiscal?`;

  const confirmacion = confirm(confirmMsg);
  if (!confirmacion) return;

  const btn = document.getElementById('btn-asentar-todo-staging');
  if (btn) btn.disabled = true;

  const payload = {
    facturas: pendientes.map(f => {
      const rawA = f.alicuota !== undefined && f.alicuota !== null ? Number(f.alicuota) : 0.16;
      const alicD = rawA > 1 ? rawA / 100 : rawA;
      return {
        periodo: periodoDestino,
        fecha: f.fecha,
        rif: f.rif,
        razon_social: f.razon_social || 'PROVEEDOR GENERAL',
        nro_factura: f.nro_factura,
        nro_control: f.nro_control || '00-000000',
        tipo_servicio: f.tipo_servicio,
        aplica_inventario: f.aplica_inventario,
        base_imponible_bs: f.base_imponible_bs,
        alicuota: alicD,
        iva_bs: f.iva_bs,
        total_bs: f.total_bs,
        iva_retenido_bs: 0.0,
        porcentaje_retencion: 0.0,
        tasa_bcv: f.tasa_bcv || tasaBcvExtractor,
        archivo_origen: f.archivo_nombre
      };
    })
  };

  try {
    const res = await fetch('/api/fiscal/libro-compras/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await safeParseJsonExtractor(res);
    if (!res.ok) throw new Error(data.error || 'Error al asentar lote de compras');

    // Marcar resultados
    if (data.resultados && Array.isArray(data.resultados)) {
      data.resultados.forEach(r => {
        const item = stagingFacturasCompras.find(f => f.nro_factura === r.nro_factura && f.rif === r.rif);
        if (item && r.success) {
          item.asentado = true;
          item.estado_validacion = 'ASENTADA';
        } else if (item && !r.success) {
          item.alertas.push(`Error: ${r.error}`);
        }
      });
    }

    showToast(`⚡ Lote procesado: ${data.insertadas} facturas asentadas con éxito en el Libro de Compras.`, 'success');
    if (typeof loadLibroCompras === 'function') loadLibroCompras();
    if (typeof loadDeclaracionIva === 'function') loadDeclaracionIva();
    renderBandejaStagingFacturas();
  } catch (err) {
    console.error('Error asentando lote:', err);
    showToast(`Error: ${err.message}`, 'error');
  } finally {
    if (btn) btn.disabled = false;
  }
}

// ==============================================================================
// VISOR Y AUDITORÍA DETALLADA DE FACTURA (CANVAS PDF.JS DE ALTA FIDELIDAD)
// ==============================================================================
let pdfDocActual = null;
let pdfPaginaActual = 1;
let pdfTotalPaginas = 1;
let pdfZoomScale = 'auto';
let pdfSourceActual = null;

// Resolver origen del documento PDF (Archivo en memoria o Ruta Estática Servida)
function obtenerUrlOArchivoPDF(f) {
  if (!f) return null;
  if (f.file) return f.file;
  if (f.url_pdf) return f.url_pdf;

  const name = String(f.archivo_nombre || '').toLowerCase();
  const rif = String(f.rif || '').toUpperCase();
  const nroFact = String(f.nro_factura || '').trim();

  // Caso 1: Unión Global 333, C.A. (Factura 000014)
  if (name.includes('factura_000014') || rif.includes('50714716') || nroFact === '000014') {
    return '/docs/FACTURA_000014_20261031015557-1.pdf';
  }
  // Caso 2: Grupo Matute (Factura 006734)
  if (name.includes('oct26_2') || nroFact === '006734') {
    return '/docs/Compras_DG67_OCT26_2.pdf';
  }
  // Caso 3: Lote Escaneado Octubre 2026 (solo si el nombre corresponde explícitamente a OCT26, jamás por cantidad de páginas)
  if (name.includes('oct26')) {
    return '/docs/Compras_DG67_OCT26.pdf';
  }

  return null;
}

// Cargar y Renderizar Documento PDF en Canvas de Alta Resolución
async function cargarYRenderizarPDFEnVisor(pdfSource, initialPage = 1) {
  const canvas = document.getElementById('canvas-visor-pdf');
  const iframe = document.getElementById('iframe-visor-pdf-factura');
  const loading = document.getElementById('visor-pdf-loading-msg');
  const indicator = document.getElementById('visor-pdf-page-indicator');

  if (!pdfSource) {
    if (indicator) indicator.textContent = 'Sin comprobante';
    return;
  }

  let activeBlobUrlVisor = null;
  function revocarBlobUrlVisor() {
    if (activeBlobUrlVisor) {
      try { URL.revokeObjectURL(activeBlobUrlVisor); } catch (e) {}
      activeBlobUrlVisor = null;
    }
  }

  // Si PDF.js no está disponible en window, fallback a iframe
  if (typeof pdfjsLib === 'undefined') {
    console.warn('PDF.js no disponible en window, usando iframe de respaldo.');
    if (iframe) {
      iframe.style.display = 'block';
      if (canvas) canvas.style.display = 'none';
      if (typeof pdfSource === 'string') {
        iframe.src = pdfSource + `#page=${initialPage}`;
      } else if (pdfSource instanceof Blob) {
        revocarBlobUrlVisor();
        activeBlobUrlVisor = URL.createObjectURL(pdfSource);
        iframe.src = activeBlobUrlVisor + `#page=${initialPage}`;
      }
    }
    return;
  }

  try {
    if (loading) loading.style.display = 'block';
    if (canvas) canvas.style.display = 'block';
    if (iframe) iframe.style.display = 'none';

    // Cargar nuevo documento solo si cambió el origen
    if (pdfSource !== pdfSourceActual || !pdfDocActual) {
      let loadingTask;
      if (pdfSource instanceof Blob || pdfSource instanceof File) {
        const arrayBuffer = await pdfSource.arrayBuffer();
        loadingTask = pdfjsLib.getDocument({ data: arrayBuffer });
      } else {
        loadingTask = pdfjsLib.getDocument(pdfSource);
      }

      pdfDocActual = await loadingTask.promise;
      pdfSourceActual = pdfSource;
      pdfTotalPaginas = pdfDocActual.numPages || 1;
    }

    pdfPaginaActual = Math.max(1, Math.min(initialPage || 1, pdfTotalPaginas));
    await renderizarPaginaActualPDF();
  } catch (err) {
    console.error('Error cargando documento PDF con canvas:', err);
    // Fallback de contingencia a iframe
    if (iframe) {
      iframe.style.display = 'block';
      if (canvas) canvas.style.display = 'none';
      if (typeof pdfSource === 'string') {
        iframe.src = pdfSource + `#page=${initialPage}`;
      } else if (pdfSource instanceof Blob) {
        revocarBlobUrlVisor();
        activeBlobUrlVisor = URL.createObjectURL(pdfSource);
        iframe.src = activeBlobUrlVisor + `#page=${initialPage}`;
      }
    }
  } finally {
    if (loading) loading.style.display = 'none';
  }
}

// Renderizado de Página con Soporte Retina y Escalado Óptimo
async function renderizarPaginaActualPDF() {
  if (!pdfDocActual) return;
  const canvas = document.getElementById('canvas-visor-pdf');
  const indicator = document.getElementById('visor-pdf-page-indicator');
  const loading = document.getElementById('visor-pdf-loading-msg');
  const btnPrev = document.getElementById('btn-pdf-prev-page');
  const btnNext = document.getElementById('btn-pdf-next-page');

  if (!canvas) return;

  try {
    if (loading) loading.style.display = 'block';
    const page = await pdfDocActual.getPage(pdfPaginaActual);

    const container = document.getElementById('visor-pdf-canvas-container');
    const containerWidth = container ? Math.max(300, container.clientWidth - 32) : 520;

    const unscaledViewport = page.getViewport({ scale: 1.0 });
    let scale = pdfZoomScale;
    if (scale === 'auto' || !scale) {
      scale = Math.min(2.0, Math.max(0.75, containerWidth / unscaledViewport.width));
    }

    const viewport = page.getViewport({ scale: Number(scale) || 1.0 });
    const context = canvas.getContext('2d');

    const outputScale = window.devicePixelRatio || 1;
    canvas.width = Math.floor(viewport.width * outputScale);
    canvas.height = Math.floor(viewport.height * outputScale);
    canvas.style.width = Math.floor(viewport.width) + 'px';
    canvas.style.height = Math.floor(viewport.height) + 'px';

    const transform = outputScale !== 1 ? [outputScale, 0, 0, outputScale, 0, 0] : null;

    const renderContext = {
      canvasContext: context,
      transform: transform,
      viewport: viewport
    };

    await page.render(renderContext).promise;

    if (indicator) {
      indicator.textContent = `Pág. ${pdfPaginaActual} de ${pdfTotalPaginas}`;
    }

    if (btnPrev) btnPrev.disabled = (pdfPaginaActual <= 1);
    if (btnNext) btnNext.disabled = (pdfPaginaActual >= pdfTotalPaginas);
  } catch (err) {
    console.error('Error renderizando página en canvas:', err);
  } finally {
    if (loading) loading.style.display = 'none';
  }
}

// Controles de Navegación de Páginas en Lotes Multi-Factura
async function cambiarPaginaPDFVisor(delta) {
  if (!pdfDocActual) return;
  const targetPage = pdfPaginaActual + delta;
  if (targetPage >= 1 && targetPage <= pdfTotalPaginas) {
    pdfPaginaActual = targetPage;
    await renderizarPaginaActualPDF();

    // Sincronizar automáticamente formulario de detalle con la factura correspondiente en esta página
    const matchIdx = stagingFacturasCompras.findIndex(item => item.pagina === targetPage);
    if (matchIdx !== -1 && matchIdx !== currentDetailIndex) {
      cargarDatosFacturaEnFormularioDetalle(matchIdx);
    }
  }
}

// Controles de Zoom
function zoomPDFVisor(delta) {
  let cur = (typeof pdfZoomScale === 'number') ? pdfZoomScale : 1.0;
  pdfZoomScale = Math.min(2.5, Math.max(0.5, cur + delta));
  renderizarPaginaActualPDF();
}

function ajustarPDFVisorAncho() {
  pdfZoomScale = 'auto';
  renderizarPaginaActualPDF();
}

function abrirPDFEnNuevaPestana() {
  const f = currentDetailIndex !== null ? stagingFacturasCompras[currentDetailIndex] : null;
  const source = f ? obtenerUrlOArchivoPDF(f) : pdfSourceActual;
  if (!source) return;

  if (typeof source === 'string') {
    window.open(source, '_blank', 'noopener');
  } else if (source instanceof Blob || source instanceof File) {
    const url = URL.createObjectURL(source);
    window.open(url, '_blank', 'noopener');
    setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 60000);
  }
}

// Cargar Datos en los Campos del Formulario de la Ficha
function cargarDatosFacturaEnFormularioDetalle(idx) {
  currentDetailIndex = idx;
  const f = stagingFacturasCompras[idx];
  if (!f) return;

  const titulo = document.getElementById('visor-pdf-titulo');
  const subtitulo = document.getElementById('visor-pdf-subtitulo');
  const badgeStatus = document.getElementById('visor-pdf-badge-status');
  const pageIndicator = document.getElementById('visor-pdf-page-indicator');
  const indiceFactura = document.getElementById('detalle-factura-indice');

  const alertDuplicada = document.getElementById('detalle-alerta-duplicada');
  const alertDuplicadaMsg = document.getElementById('detalle-alerta-duplicada-msg');
  const alertPeriodo = document.getElementById('detalle-alerta-periodo');
  const alertPeriodoMsg = document.getElementById('detalle-alerta-periodo-msg');
  const btnAsentar = document.getElementById('btn-asentar-desde-detalle');
  const btnAsentarSoloInv = document.getElementById('btn-asentar-solo-inv-desde-detalle');

  // Actualizar Títulos e Indicadores
  if (titulo) {
    titulo.textContent = `Ficha y Visor de Factura: ${f.nro_factura || 'S/N'} (${f.razon_social || 'Proveedor por confirmar'})`;
  }
  if (subtitulo) {
    const pagTxt = f.pagina ? ` • Pág. ${f.pagina}/${f.total_paginas || 1}` : '';
    subtitulo.textContent = `${f.archivo_nombre}${pagTxt} • Período Fiscal: ${f.periodo || '2026-10'}`;
  }
  if (pageIndicator) {
    pageIndicator.textContent = `Pág. ${f.pagina || 1} de ${f.total_paginas || 1}`;
  }
  if (indiceFactura) {
    indiceFactura.textContent = `Comprobante #${idx + 1} de ${stagingFacturasCompras.length}`;
  }

  // Cargar datos en los campos del formulario derecho
  const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val !== undefined && val !== null ? val : ''; };
  setVal('det-modal-periodo', f.periodo || '2026-10');
  setVal('det-modal-fecha', f.fecha || '');
  setVal('det-modal-rif', f.rif || '');
  setVal('det-modal-razon', f.razon_social || '');
  setVal('det-modal-factura', f.nro_factura || '');
  setVal('det-modal-control', f.nro_control || '');
  setVal('det-modal-tipo-servicio', f.tipo_servicio || 'MERCANCIA_REPUESTOS');
  setVal('det-modal-base', f.base_imponible_bs !== undefined ? f.base_imponible_bs : 0);

  const tasa = Number(f.tasa_bcv || tasaBcvExtractor || 889.58);
  const tasaTag = document.getElementById('det-modal-tasa-tag');
  if (tasaTag) tasaTag.textContent = `Tasa BCV: Bs. ${tasa.toFixed(2)}`;

  // Actualizar displays monetarios
  const ivaDisplay = document.getElementById('det-modal-iva-display');
  if (ivaDisplay) ivaDisplay.textContent = `Bs. ${Number(f.iva_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const totBsDisplay = document.getElementById('det-modal-total-bs');
  if (totBsDisplay) totBsDisplay.textContent = `Bs. ${Number(f.total_bs || 0).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const totUsdDisplay = document.getElementById('det-modal-total-usd');
  if (totUsdDisplay) totUsdDisplay.textContent = `$${Number(f.total_divisa || 0).toFixed(2)} USD`;

  // Control de Período Distinto vs Activo
  const perAct = getPeriodoActivoDefaultExtractor();
  if (f.es_fuera_de_periodo && !f.asentado) {
    if (alertPeriodo) {
      alertPeriodo.style.display = 'block';
      if (alertPeriodoMsg) {
        alertPeriodoMsg.innerHTML = `Esta factura tiene fecha <strong>${f.fecha}</strong> (Mes <strong>${f.mes_factura || f.fecha.slice(0, 7)}</strong>), anterior al período activo <strong>${perAct}</strong>.<br>Como contador, puedes optar por dar <strong>Solo Entrada al Inventario</strong> (ingresa la mercancía a almacén/Kardex sin afectar la declaración de IVA / Forma 30 de este mes) o asentar en <strong>Libro de Compras + Inventario</strong>.`;
      }
    }
    if (btnAsentarSoloInv) {
      btnAsentarSoloInv.style.display = 'inline-flex';
      btnAsentarSoloInv.disabled = false;
      btnAsentarSoloInv.innerHTML = '<span>📦 Dar Solo Entrada al Inventario</span>';
    }
  } else {
    if (alertPeriodo) alertPeriodo.style.display = 'none';
    if (btnAsentarSoloInv) btnAsentarSoloInv.style.display = 'none';
  }

  // Control de Duplicidad y Estatus
  if (f.asentado) {
    if (badgeStatus) {
      if (f.asentado_modo === 'SOLO_INVENTARIO') {
        badgeStatus.textContent = '📦 EN INVENTARIO';
        badgeStatus.style.background = '#059669';
      } else {
        badgeStatus.textContent = '✓ ASENTADA';
        badgeStatus.style.background = '#10b981';
      }
    }
    if (alertDuplicada) alertDuplicada.style.display = 'none';
    if (btnAsentar) {
      btnAsentar.disabled = true;
      btnAsentar.style.background = f.asentado_modo === 'SOLO_INVENTARIO' ? '#059669' : '#10b981';
      btnAsentar.innerHTML = f.asentado_modo === 'SOLO_INVENTARIO' ? '<span>✓ Mercancía en Inventario (Sin Libro)</span>' : '<span>✓ Factura ya Asentada</span>';
    }
    if (btnAsentarSoloInv) btnAsentarSoloInv.style.display = 'none';
  } else if (f.es_duplicada) {
    if (badgeStatus) {
      badgeStatus.textContent = '🚫 DUPLICADA';
      badgeStatus.style.background = '#ef4444';
    }
    if (alertDuplicada) {
      alertDuplicada.style.display = 'block';
      const dupInfo = f.duplicado_info;
      if (dupInfo) {
        alertDuplicadaMsg.innerHTML = `⚠️ La factura <strong>N° ${f.nro_factura}</strong> del proveedor <strong>${f.razon_social}</strong> (${f.rif}) ya se encuentra registrada en el historial fiscal (<strong>Período: ${dupInfo.periodo || ''}</strong>, Fecha: ${dupInfo.fecha || ''}, Total: Bs. ${Number(dupInfo.total_bs || 0).toLocaleString('es-VE', {minimumFractionDigits:2})}). Por normativa SENIAT, no se permite registrar facturas duplicadas.`;
      } else {
        alertDuplicadaMsg.textContent = 'Esta factura ya se encuentra registrada en el historial del Libro de Compras.';
      }
    }
    if (btnAsentar) {
      btnAsentar.disabled = true;
      btnAsentar.style.background = '#94a3b8';
      btnAsentar.innerHTML = '<span>🚫 No se puede asentar (Duplicada)</span>';
    }
    // Si aplica a inventario y no está en almacén, permitir entrada física
    if (f.aplica_inventario === 1 && btnAsentarSoloInv) {
      btnAsentarSoloInv.style.display = 'inline-flex';
      btnAsentarSoloInv.disabled = false;
      btnAsentarSoloInv.innerHTML = '<span>📦 Dar Entrada Solo a Inventario</span>';
    }
  } else {
    if (badgeStatus) {
      if (f.es_fuera_de_periodo) {
        badgeStatus.textContent = `📅 MES PREVIO (${f.mes_factura || f.fecha.slice(0, 7)})`;
        badgeStatus.style.background = '#d97706';
      } else {
        badgeStatus.textContent = f.estado_validacion === 'LISTO' ? 'LISTA' : 'POR REVISAR';
        badgeStatus.style.background = f.estado_validacion === 'LISTO' ? '#0284c7' : '#f59e0b';
      }
    }
    if (alertDuplicada) alertDuplicada.style.display = 'none';
    if (btnAsentar) {
      btnAsentar.disabled = false;
      btnAsentar.style.background = 'linear-gradient(135deg, #059669 0%, #047857 100%)';
      btnAsentar.innerHTML = f.es_fuera_de_periodo ? '<span>✓ Asentar en Libro + Inv.</span>' : '<span>✓ Dar Visto Bueno y Asentar Factura</span>';
    }
  }
}

// Emisión Directa de Retención ISLR / IVA conforme a Ley (Decreto 1808 • PA SNAT/2026/00093)
async function emitirRetencionDesdeFichaDetalle() {
  if (currentDetailIndex === null || !stagingFacturasCompras[currentDetailIndex]) {
    showToast('Selecciona una factura válida para emitir retención.', 'warning');
    return;
  }
  const f = stagingFacturasCompras[currentDetailIndex];

  // Si la factura no ha sido asentada aún, la asentamos primero para que quede vinculada oficialmente
  if (!f.asentado && !f.es_duplicada) {
    showToast('Asentando factura en el Libro de Compras para vincular la retención...', 'info');
    await asentarFacturaStagingIndividual(currentDetailIndex);
  }

  // Cerrar modales de carga y visor
  cerrarVisorPDF();
  cerrarModalCargaMasivaPDF();

  // Cambiar a la vista de Retenciones ISLR
  if (typeof switchTab === 'function') {
    switchTab('tab-retenciones-islr');
  }

  // Cargar datos oficiales en el formulario de emisión
  if (typeof window.emitirRetencionDirectaDesdeFactura === 'function') {
    window.emitirRetencionDirectaDesdeFactura(f);
  }
}

// Apertura Principal del Visor de Detalle
function abrirVisorDetalleFacturaStaging(idx) {
  const f = stagingFacturasCompras[idx];
  if (!f) return;

  const modalVisor = document.getElementById('modal-visor-pdf-factura');
  if (!modalVisor) return;

  cargarDatosFacturaEnFormularioDetalle(idx);
  modalVisor.style.display = 'flex';

  const pdfSource = obtenerUrlOArchivoPDF(f);
  const targetPage = f.pagina || 1;
  cargarYRenderizarPDFEnVisor(pdfSource, targetPage);
}

// Sincronización bidireccional desde la Ficha de Detalle hacia el Staging
async function sincronizarDetalleHaciaStaging(campo, valor) {
  if (currentDetailIndex === null || !stagingFacturasCompras[currentDetailIndex]) return;
  const f = stagingFacturasCompras[currentDetailIndex];
  const rawAlic = f.alicuota !== undefined && f.alicuota !== null ? Number(f.alicuota) : 0.16;
  const alicDec = rawAlic > 1 ? rawAlic / 100 : rawAlic;

  if (campo === 'base') {
    const num = parseFloat(valor) || 0;
    f.base_imponible_bs = num;
    f.iva_bs = Number((num * alicDec).toFixed(2));
    f.total_bs = Number((num + f.iva_bs).toFixed(2));
    const tasa = Number(f.tasa_bcv || tasaBcvExtractor || 889.58);
    f.base_imponible_divisa = tasa > 0 ? Number((f.base_imponible_bs / tasa).toFixed(2)) : 0;
    f.total_divisa = tasa > 0 ? Number((f.total_bs / tasa).toFixed(2)) : 0;

    const ivaEl = document.getElementById('det-modal-iva-display');
    if (ivaEl) ivaEl.textContent = `Bs. ${f.iva_bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const totBsEl = document.getElementById('det-modal-total-bs');
    if (totBsEl) totBsEl.textContent = `Bs. ${f.total_bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

    const totUsdEl = document.getElementById('det-modal-total-usd');
    if (totUsdEl) totUsdEl.textContent = `$${f.total_divisa.toFixed(2)} USD`;
  } else if (campo === 'tipo_servicio') {
    f.tipo_servicio = valor;
    f.aplica_inventario = (valor === 'MERCANCIA_REPUESTOS') ? 1 : 0;
  } else {
    f[campo] = valor;
  }

  // Si cambia RIF o Número de factura, verificar duplicidad en tiempo real
  if (campo === 'rif' || campo === 'nro_factura' || campo === 'nro_control') {
    await chequearDuplicadoFiscal(f);
    const alertDup = document.getElementById('detalle-alerta-duplicada');
    const alertDupMsg = document.getElementById('detalle-alerta-duplicada-msg');
    const btnAsentar = document.getElementById('btn-asentar-desde-detalle');
    const badgeStatus = document.getElementById('visor-pdf-badge-status');

    if (f.es_duplicada) {
      if (alertDup) alertDup.style.display = 'block';
      if (alertDupMsg) alertDupMsg.innerHTML = `⚠️ Factura N° <strong>${f.nro_factura}</strong> del proveedor <strong>${f.rif}</strong> ya existe en el Libro de Compras.`;
      if (badgeStatus) {
        badgeStatus.textContent = '🚫 DUPLICADA';
        badgeStatus.style.background = '#ef4444';
      }
      if (btnAsentar) {
        btnAsentar.disabled = true;
        btnAsentar.style.background = '#94a3b8';
        btnAsentar.innerHTML = '<span>🚫 No se puede asentar (Duplicada)</span>';
      }
    } else if (!f.asentado) {
      if (alertDup) alertDup.style.display = 'none';
      if (badgeStatus) {
        badgeStatus.textContent = f.estado_validacion === 'LISTO' ? 'LISTA' : 'POR REVISAR';
        badgeStatus.style.background = f.estado_validacion === 'LISTO' ? '#0284c7' : '#f59e0b';
      }
      if (btnAsentar) {
        btnAsentar.disabled = false;
        btnAsentar.style.background = 'linear-gradient(135deg, #059669 0%, #047857 100%)';
        btnAsentar.innerHTML = '<span>✓ Dar Visto Bueno y Asentar Factura</span>';
      }
    }
  }

  if (campo === 'fecha') {
    const mesMatch = String(valor || '').trim().slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(mesMatch)) {
      f.mes_factura = mesMatch;
    }
    validarPeriodoFacturaStaging(f);
    const alertPeriodo = document.getElementById('detalle-alerta-periodo');
    const btnAsentarSoloInv = document.getElementById('btn-asentar-solo-inv-desde-detalle');
    if (f.es_fuera_de_periodo && !f.asentado) {
      if (alertPeriodo) alertPeriodo.style.display = 'block';
      if (btnAsentarSoloInv) btnAsentarSoloInv.style.display = 'inline-flex';
    } else {
      if (alertPeriodo) alertPeriodo.style.display = 'none';
      if (btnAsentarSoloInv) btnAsentarSoloInv.style.display = 'none';
    }
  }

  renderBandejaStagingFacturas();
}

function revalidarPeriodoStaging() {
  const periodoSel = document.getElementById('staging-periodo-select')?.value;
  if (!periodoSel) return;
  if (typeof getTasaBcvPorFechaOPeriodo === 'function') {
    tasaBcvExtractor = Number(getTasaBcvPorFechaOPeriodo(periodoSel) || tasaBcvExtractor || 889.58);
    const tasaDisplay = document.getElementById('staging-tasa-bcv-display');
    if (tasaDisplay) tasaDisplay.textContent = `Bs. ${tasaBcvExtractor.toFixed(2)}`;
  }
  stagingFacturasCompras.forEach(f => {
    if (!f.asentado) {
      f.periodo = periodoSel;
      validarPeriodoFacturaStaging(f, periodoSel);
    }
  });
  renderBandejaStagingFacturas();
}
window.revalidarPeriodoStaging = revalidarPeriodoStaging;

// Dar Solo Entrada al Inventario Directamente desde el Modal de Detalle
async function asentarSoloInventarioDesdeDetalleModal() {
  if (currentDetailIndex === null || !stagingFacturasCompras[currentDetailIndex]) return;
  const f = stagingFacturasCompras[currentDetailIndex];

  const btn = document.getElementById('btn-asentar-solo-inv-desde-detalle');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Registrando en Almacén / Inventario...</span>';
  }

  await asentarSoloInventarioStaging(currentDetailIndex);

  if (f.asentado) {
    if (btn) {
      btn.disabled = true;
      btn.style.background = '#059669';
      btn.innerHTML = '<span>✓ Mercancía en Inventario</span>';
    }
    const badge = document.getElementById('visor-pdf-badge-status');
    if (badge) {
      badge.textContent = '📦 EN INVENTARIO';
      badge.style.background = '#059669';
    }
    setTimeout(() => {
      cerrarVisorPDF();
    }, 800);
  } else {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span>📦 Dar Solo Entrada al Inventario</span>';
    }
  }
}

// Asentar Factura Directamente desde el Modal de Detalle
async function asentarDesdeDetalleModal() {
  if (currentDetailIndex === null || !stagingFacturasCompras[currentDetailIndex]) return;
  const f = stagingFacturasCompras[currentDetailIndex];

  if (f.es_duplicada) {
    showToast('Esta factura está identificada como duplicada en el historial fiscal. No se puede asentar.', 'error');
    return;
  }

  const btn = document.getElementById('btn-asentar-desde-detalle');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = '<span>Asentando en Libro de Compras...</span>';
  }

  await asentarFacturaStagingIndividual(currentDetailIndex);

  if (f.asentado) {
    if (btn) {
      btn.disabled = true;
      btn.style.background = '#10b981';
      btn.innerHTML = '<span>✓ Factura Asentada con Éxito</span>';
    }
    const badge = document.getElementById('visor-pdf-badge-status');
    if (badge) {
      badge.textContent = '✓ ASENTADA';
      badge.style.background = '#10b981';
    }
    setTimeout(() => {
      cerrarVisorPDF();
    }, 800);
  } else {
    if (btn) {
      btn.disabled = false;
      btn.innerHTML = '<span>✓ Dar Visto Bueno y Asentar Factura</span>';
    }
  }
}

// Compatibilidad con invocaciones del visor
function abrirVisorPDF(idx) {
  abrirVisorDetalleFacturaStaging(idx);
}

function cerrarVisorPDF() {
  const modalVisor = document.getElementById('modal-visor-pdf-factura');
  const iframe = document.getElementById('iframe-visor-pdf-factura');
  const canvas = document.getElementById('canvas-visor-pdf');
  if (modalVisor) {
    modalVisor.style.display = 'none';
    modalVisor.classList.remove('is-open');
  }
  const anyModalOpen = Array.from(document.querySelectorAll('.modal-overlay'))
    .some(m => window.getComputedStyle(m).display !== 'none');
  if (!anyModalOpen) {
    document.body.classList.remove('modal-scroll-lock');
  }
  if (canvas) {
    const ctx = canvas.getContext('2d');
    if (ctx) ctx.clearRect(0, 0, canvas.width, canvas.height);
  }
  if (iframe) {
    if (iframe.src && iframe.src.startsWith('blob:')) {
      try { URL.revokeObjectURL(iframe.src.split('#')[0]); } catch (e) {}
    }
    iframe.src = '';
    iframe.srcdoc = '';
    iframe.style.display = 'none';
  }
  currentDetailIndex = null;
}

// Exponer funciones globales
window.abrirModalCargaMasivaPDF = abrirModalCargaMasivaPDF;
window.cerrarModalCargaMasivaPDF = cerrarModalCargaMasivaPDF;
window.procesarArchivosPDFMasivos = procesarArchivosPDFMasivos;
window.cargarLoteAuditadoOctubreDG67 = cargarLoteAuditadoOctubreDG67;
window.actualizarCampoStaging = actualizarCampoStaging;
window.cambiarClasificacionStaging = cambiarClasificacionStaging;
window.recalcularMontosStaging = recalcularMontosStaging;
window.quitarFacturaStaging = quitarFacturaStaging;
window.limpiarBandejaStaging = limpiarBandejaStaging;
window.asentarFacturaStagingIndividual = asentarFacturaStagingIndividual;
window.asentarTodasFacturasValidadas = asentarTodasFacturasValidadas;
window.abrirVisorPDF = abrirVisorPDF;
window.cerrarVisorPDF = cerrarVisorPDF;
window.abrirVisorDetalleFacturaStaging = abrirVisorDetalleFacturaStaging;
window.sincronizarDetalleHaciaStaging = sincronizarDetalleHaciaStaging;
window.asentarDesdeDetalleModal = asentarDesdeDetalleModal;
window.chequearDuplicadoFiscal = chequearDuplicadoFiscal;
window.cambiarPaginaPDFVisor = cambiarPaginaPDFVisor;
window.zoomPDFVisor = zoomPDFVisor;
window.ajustarPDFVisorAncho = ajustarPDFVisorAncho;
window.abrirPDFEnNuevaPestana = abrirPDFEnNuevaPestana;
window.emitirRetencionDesdeFichaDetalle = emitirRetencionDesdeFichaDetalle;
window.asentarSoloInventarioStaging = asentarSoloInventarioStaging;
window.asentarSoloInventarioDesdeDetalleModal = asentarSoloInventarioDesdeDetalleModal;
window.precargarFacturaDisbatteryPendiente = precargarFacturaDisbatteryPendiente;


