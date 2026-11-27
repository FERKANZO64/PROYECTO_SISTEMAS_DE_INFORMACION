const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');
const { primerDiaMesISO } = require('../utils/helpers');
const MONTO_MENSUAL = 5000.00;

exports.index = (req, res) => {
    const hoy = new Date();
    const mesActual = primerDiaMesISO(hoy);

    const diaActual = hoy.getDate();
    const alertaExpulsion = diaActual >= 5;

    const sql = `
        SELECT n.id, n.nombre, a.nombre AS aula_nombre,
               p.id AS pago_id, p.pagado, p.monto
        FROM ninos n
        LEFT JOIN aulas a ON a.id = n.aula_id
        LEFT JOIN pagos p ON p.nino_id = n.id AND p.mes = ?
        WHERE n.estado = 'activo' ${filtroAula(req.session.usuario).sql}
        ORDER BY a.nombre, n.nombre
    `;

    conexion.query(sql, [mesActual, ...filtroAula(req.session.usuario).params], (err, ninos) => {
        if (err) { console.error('[pago] Error en consulta:', err.message); ninos = []; }
        res.render('pagos/index', {
            ninos, mesActual, montoFijo: MONTO_MENSUAL, alertaExpulsion,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.togglePago = (req, res) => {
    const ninoId = req.params.id;
    const hoy = new Date();
    const mesActual = primerDiaMesISO(hoy);

    conexion.query('SELECT id, pagado FROM pagos WHERE nino_id = ? AND mes = ?', [ninoId, mesActual], (err, results) => {
        if (err) return res.redirect('/pagos?error=' + encodeURIComponent('Error al buscar pago'));

        if (results.length > 0) {
            if (results[0].pagado) {
                return res.redirect('/pagos?error=' + encodeURIComponent('Este mes ya está pagado. No se puede desmarcar.'));
            }
            conexion.query('UPDATE pagos SET pagado = 1, monto = ? WHERE id = ?', [MONTO_MENSUAL, results[0].id], (err2) => {
                if (err2) return res.redirect('/pagos?error=' + encodeURIComponent('Error al actualizar'));
                res.redirect('/pagos?exito=' + encodeURIComponent('Pago registrado como PAGADO'));
            });
        } else {
            conexion.query('INSERT INTO pagos (nino_id, mes, pagado, monto) VALUES (?, ?, 1, ?)', [ninoId, mesActual, MONTO_MENSUAL], (err2) => {
                if (err2) return res.redirect('/pagos?error=' + encodeURIComponent('Error al guardar pago'));
                res.redirect('/pagos?exito=' + encodeURIComponent('Pago registrado como PAGADO'));
            });
        }
    });
};

exports.historial = (req, res) => {
    const ninoId = req.params.id;
    conexion.query('SELECT nombre FROM ninos WHERE id = ?', [ninoId], (err, ninos) => {
        if (err || ninos.length === 0) {
            return res.redirect('/pagos?error=' + encodeURIComponent('Niño no encontrado'));
        }
        conexion.query('SELECT * FROM pagos WHERE nino_id = ? ORDER BY mes DESC', [ninoId], (err2, pagos) => {
            res.render('pagos/historial', {
                ninoId,
                ninoNombre: ninos[0].nombre,
                pagos: err2 ? [] : pagos,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
        });
    });
};