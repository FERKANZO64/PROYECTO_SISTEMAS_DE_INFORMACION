const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');
const { fechaLocalISO } = require('../utils/helpers');

exports.index = (req, res) => {
    const hoy = fechaLocalISO();
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas

    const sql = `
        SELECT n.id, n.nombre, a.nombre AS aula_nombre,
               TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses,
               c.comio, c.observaciones, c.id AS comedor_id
        FROM ninos n
        LEFT JOIN aulas a ON a.id = n.aula_id
        LEFT JOIN comedor c ON c.nino_id = n.id AND c.fecha = ?
        WHERE n.estado = 'activo' ${fa.sql}
        ORDER BY a.nombre, n.nombre
    `;

    conexion.query(sql, [hoy, ...fa.params], (err, ninos) => {
        if (err) { console.error('[comedor] Error en consulta:', err.message); ninos = []; }
        res.render('comedor/index', {
            ninos, hoy,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.registrar = (req, res) => {
    const ninoId = req.params.id;
    const { comio, observaciones } = req.body;
    const hoy = fechaLocalISO();

    if (!comio) {
        return res.redirect('/comedor?error=' + encodeURIComponent('Debes indicar si comió o no'));
    }

    conexion.query('SELECT id FROM comedor WHERE nino_id = ? AND fecha = ?', [ninoId, hoy], (err, results) => {
        if (err) return res.redirect('/comedor?error=' + encodeURIComponent('Error'));

        if (results.length > 0) {
            conexion.query(
                'UPDATE comedor SET comio = ?, observaciones = ?, registrado_por = ? WHERE id = ?',
                [comio, observaciones || null, req.session.usuario.id, results[0].id],
                (err2) => {
                    if (err2) return res.redirect('/comedor?error=' + encodeURIComponent('Error al actualizar'));
                    res.redirect('/comedor?exito=' + encodeURIComponent('Registro actualizado'));
                }
            );
        } else {
            conexion.query(
                'INSERT INTO comedor (nino_id, fecha, comio, observaciones, registrado_por) VALUES (?, ?, ?, ?, ?)',
                [ninoId, hoy, comio, observaciones || null, req.session.usuario.id],
                (err2) => {
                    if (err2) return res.redirect('/comedor?error=' + encodeURIComponent('Error al guardar'));
                    res.redirect('/comedor?exito=' + encodeURIComponent('Comida registrada'));
                }
            );
        }
    });
};

exports.historial = (req, res) => {
    const ninoId = req.params.id;

    conexion.query('SELECT nombre FROM ninos WHERE id = ?', [ninoId], (err, ninos) => {
        if (err || ninos.length === 0) {
            return res.redirect('/comedor?error=' + encodeURIComponent('Niño no encontrado'));
        }

        conexion.query(`
            SELECT c.*, u.name AS registrado_nombre
            FROM comedor c
            INNER JOIN usuarios u ON u.id = c.registrado_por
            WHERE c.nino_id = ?
            ORDER BY c.fecha DESC
            LIMIT 60
        `, [ninoId], (err2, registros) => {
            res.render('comedor/historial', {
                ninoId,
                ninoNombre: ninos[0].nombre,
                registros: err2 ? [] : registros,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
        });
    });
};