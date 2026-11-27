// Utilidades compartidas para evitar problemas de tipos (string vs número)
// y de zona horaria.

/**
 * Convierte cualquier valor de ID (número, string "5", " 5 ", 5n, "5.0")
 * a un entero positivo. Si no es un ID válido regresa null.
 */
function toId(valor) {
    if (valor === null || valor === undefined) return null;
    const n = Number(String(valor).trim());
    return Number.isInteger(n) && n > 0 ? n : null;
}

/** Convierte flags tipo TINYINT ("1", 1, true, Buffer) a 0/1. */
function toFlag(valor) {
    if (valor === null || valor === undefined) return 0;
    if (Buffer.isBuffer(valor)) return valor[0] ? 1 : 0;
    return Number(valor) ? 1 : 0;
}

/** Normaliza una fila de la tabla ninos para que los tipos sean consistentes. */
function normalizarNino(n) {
    return {
        ...n,
        id: toId(n.id),
        aula_id: toId(n.aula_id),
        es_no_nato: toFlag(n.es_no_nato),
        reservado: toFlag(n.reservado),
        en_enfermeria: toFlag(n.en_enfermeria),
        edad_meses: n.edad_meses === null || n.edad_meses === undefined ? null : Number(n.edad_meses),
        estado: n.estado ? String(n.estado).trim().toLowerCase() : 'activo'
    };
}

/**
 * Fecha local en formato YYYY-MM-DD.
 * (toISOString() usa UTC: en México, después de las 18:00 ya da el día siguiente.)
 */
function fechaLocalISO(fecha = new Date()) {
    const y = fecha.getFullYear();
    const m = String(fecha.getMonth() + 1).padStart(2, '0');
    const d = String(fecha.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
}

/** Primer día del mes actual en formato YYYY-MM-DD (hora local). */
function primerDiaMesISO(fecha = new Date()) {
    return fechaLocalISO(new Date(fecha.getFullYear(), fecha.getMonth(), 1));
}

module.exports = { toId, toFlag, normalizarNino, fechaLocalISO, primerDiaMesISO };
