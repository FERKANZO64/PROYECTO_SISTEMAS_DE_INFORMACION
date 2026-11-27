// Un ENCARGADO solo puede ver/modificar niños de las aulas de las que es responsable.
// El admin (y el resto del personal: registro, enfermero) no tiene esta restricción.
const conexion = require('../database/db');

function esEncargado(usuario) {
    return usuario && usuario.rol === 'encargado';
}

/**
 * Filtro SQL para listados. Uso:
 *   const f = filtroAula(req.session.usuario, 'n.aula_id');
 *   sql += f.sql; params.push(...f.params);
 * (El SQL comienza con " AND ", así que la consulta debe tener ya un WHERE.)
 */
function filtroAula(usuario, columnaAula = 'n.aula_id') {
    if (!esEncargado(usuario)) return { sql: '', params: [] };
    return {
        sql: ` AND ${columnaAula} IN (SELECT id FROM aulas WHERE encargado_id = ?)`,
        params: [usuario.id]
    };
}

/** cb(true/false): ¿el usuario puede acceder a este niño? */
function puedeAccederNino(usuario, ninoId, cb) {
    if (!esEncargado(usuario)) return cb(true);
    conexion.query(
        'SELECT a.encargado_id FROM ninos n INNER JOIN aulas a ON a.id = n.aula_id WHERE n.id = ?',
        [ninoId],
        (err, r) => cb(!err && r.length > 0 && Number(r[0].encargado_id) === Number(usuario.id))
    );
}

/**
 * Middleware. `obtenerId(req)` devuelve el ID del niño (por defecto req.params.id).
 * Si el encargado no es responsable del aula del niño, se le regresa con error.
 */
function accesoNino(obtenerId = (req) => req.params.id) {
    return (req, res, next) => {
        const id = obtenerId(req);
        if (!id) return next(); // el controlador valida que venga el niño
        puedeAccederNino(req.session.usuario, id, (ok) => {
            if (ok) return next();
            let volver = (req.get('Referer') || '/ninos').split('?')[0];
            // Evitar redirigir a la misma página prohibida (bucle)
            try { if (new URL(volver, 'http://x').pathname === req.path) volver = '/ninos'; } catch (e) { volver = '/ninos'; }
            res.redirect(volver + '?error=' + encodeURIComponent('Solo puedes ver o modificar niños de las aulas de las que eres responsable'));
        });
    };
}

module.exports = { accesoNino, filtroAula, puedeAccederNino };
