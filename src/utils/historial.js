// Registro de historial: movimientos de tutores y cambios de estado del niño,
// y control del acceso de los tutores (cuentas con rol 'miembro').
const conexion = require('../database/db');

function log(contexto) {
    return (err) => { if (err) console.error(`[historial] ${contexto}:`, err.message); };
}

/**
 * Guarda un movimiento de tutor en tutores_historial.
 * accion: 'alta' (se vinculó), 'baja' (se quitó), 'cambio' (cambió rol / permiso)
 */
function registrarTutor(ninoId, tutorId, rol, accion, motivo, usuarioId) {
    conexion.query(
        'INSERT INTO tutores_historial (nino_id, tutor_id, rol, accion, motivo, registrado_por) VALUES (?, ?, ?, ?, ?, ?)',
        [ninoId, tutorId, rol || 'tutor', accion, motivo || null, usuarioId],
        log('tutor')
    );
}

/**
 * Guarda un cambio de estado del niño en ninos_estados.
 * accion: 'alta' | 'baja' | 'expulsion' | 'reincorporacion'
 */
function registrarEstado(ninoId, accion, motivo, usuarioId) {
    conexion.query(
        'INSERT INTO ninos_estados (nino_id, accion, motivo, registrado_por) VALUES (?, ?, ?, ?)',
        [ninoId, accion, motivo || null, usuarioId || null],
        log('estado')
    );
}

/**
 * Un tutor (cuenta 'miembro') solo tiene acceso mientras esté vinculado al menos a un niño.
 * Si se le quitó de todos sus niños (cambio de ayudante, edición, baja de tutor) su cuenta
 * se desactiva; si se le vuelve a vincular, se reactiva.
 */
function revisarAccesoTutores(tutorIds, cb = () => {}) {
    const ids = [...new Set((tutorIds || []).map(Number).filter(Boolean))];
    if (ids.length === 0) return cb();
    conexion.query(
        `UPDATE usuarios u
         INNER JOIN tutores t ON t.usuario_id = u.id
         SET u.activo = IF(EXISTS (SELECT 1 FROM ninos_tutores nt WHERE nt.tutor_id = t.id), 1, 0)
         WHERE t.id IN (?) AND u.rol = 'miembro'`,
        [ids],
        (err) => { log('acceso tutores')(err); cb(); }
    );
}

module.exports = { registrarTutor, registrarEstado, revisarAccesoTutores };
