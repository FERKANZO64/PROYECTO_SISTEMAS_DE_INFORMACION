const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');

exports.listar = (req, res) => {
    const filtroNino = req.query.nino_id ? parseInt(req.query.nino_id) : null;
    let sql = `
        SELECT o.*, n.nombre AS nino_nombre, u.name AS encargado_nombre
        FROM observaciones o
        INNER JOIN ninos n ON n.id = o.nino_id
        INNER JOIN usuarios u ON u.id = o.encargado_id
    `;
    const params = [];
    sql += ' WHERE 1 = 1';
    if (filtroNino) { sql += ' AND o.nino_id = ?'; params.push(filtroNino); }
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas
    sql += fa.sql; params.push(...fa.params);
    sql += ' ORDER BY o.fecha DESC LIMIT 200';

    conexion.query(sql, params, (err, observaciones) => {
        if (err) { console.error('[observacion] Error en consulta:', err.message); observaciones = []; }
        res.render('observaciones/lista', {
            observaciones, filtroNino,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.mostrarCrear = (req, res) => {
    conexion.query(
        "SELECT n.id, n.nombre FROM ninos n WHERE n.estado = 'activo'" + filtroAula(req.session.usuario).sql + " ORDER BY n.nombre",
        filtroAula(req.session.usuario).params,
        (err, ninos) => {
            res.render('observaciones/form', {
                ninos: err ? [] : ninos,
                ninoIdPreseleccionado: req.query.nino_id || null,
                error: req.query.error || null
            });
        }
    );
};

exports.crear = (req, res) => {
    const { nino_id, texto } = req.body;
    if (!nino_id || !texto || texto.trim().length === 0) {
        return res.redirect('/observaciones/crear?error=' + encodeURIComponent('Niño y texto son obligatorios'));
    }
    conexion.query(
        'INSERT INTO observaciones (nino_id, encargado_id, texto) VALUES (?, ?, ?)',
        [nino_id, req.session.usuario.id, texto.trim()],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect('/observaciones/crear?error=' + encodeURIComponent('Error al guardar'));
            }
            res.redirect('/observaciones?exito=' + encodeURIComponent('Observación registrada'));
        }
    );
};

exports.eliminar = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/observaciones?error=' + encodeURIComponent('Solo admin'));
    }
    conexion.query('DELETE FROM observaciones WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.redirect('/observaciones?error=' + encodeURIComponent('Error'));
        res.redirect('/observaciones?exito=' + encodeURIComponent('Observación eliminada'));
    });
};