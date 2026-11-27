// HU-31: un niño dado de baja o expulsado es SOLO DE CONSULTA.
// Este middleware bloquea cualquier registro/modificación (POST) sobre un niño
// cuyo estado no sea 'activo'. Usa req.params.id como ID del niño.
const conexion = require('../database/db');

module.exports = function ninoActivo(req, res, next) {
    const id = req.params.id;
    conexion.query('SELECT estado FROM ninos WHERE id = ?', [id], (err, r) => {
        const volver = (req.get('Referer') || '/dashboard').split('?')[0];
        if (err) {
            console.error('[ninoActivo]', err.message);
            return res.redirect(volver + '?error=' + encodeURIComponent('Error al validar el niño'));
        }
        if (r.length === 0) return res.redirect(volver + '?error=' + encodeURIComponent('Niño no encontrado'));
        if (r[0].estado !== 'activo') {
            return res.redirect(volver + '?error=' + encodeURIComponent('El niño está dado de baja/expulsado: solo consulta. Un admin debe reincorporarlo.'));
        }
        next();
    });
};
