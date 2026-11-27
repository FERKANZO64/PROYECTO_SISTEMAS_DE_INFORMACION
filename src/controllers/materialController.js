const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');

exports.listarAsignacion = (req, res) => {
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas
    const sql = `
        SELECT n.id, n.nombre, a.nombre AS aula_nombre,
               (SELECT GROUP_CONCAT(m.nombre SEPARATOR ', ') 
                FROM material_nino mn 
                INNER JOIN materiales_catalogo m ON m.id = mn.material_id 
                WHERE mn.nino_id = n.id AND mn.solicitado = 1) AS materiales_solicitados
        FROM ninos n
        LEFT JOIN aulas a ON a.id = n.aula_id
        WHERE (n.estado = 'activo' OR n.estado IS NULL) ${fa.sql}
        ORDER BY a.nombre, n.nombre
    `;

    conexion.query(sql, fa.params, (err, ninos) => {
        if (err) {
            console.error("Error en materiales:", err);
            ninos = [];
        }
        res.render('material/asignacion', {
            ninos,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.mostrarAsignar = (req, res) => {
    const ninoId = req.params.id;

    conexion.query('SELECT nombre FROM ninos WHERE id = ?', [ninoId], (err, ninos) => {
        if (err || ninos.length === 0) return res.redirect('/material?error=' + encodeURIComponent('Niño no encontrado'));

        conexion.query('SELECT * FROM materiales_catalogo WHERE activo = 1 ORDER BY nombre', (err2, materiales) => {
            conexion.query('SELECT material_id, solicitado FROM material_nino WHERE nino_id = ?', [ninoId], (err3, seleccionados) => {
                const mapaSeleccionados = {};
                if (!err3) {
                    seleccionados.forEach(s => { mapaSeleccionados[s.material_id] = s.solicitado === 1; });
                }

                res.render('material/asignar', {
                    nino: ninos[0],
                    ninoId,
                    materiales: err2 ? [] : materiales,
                    mapaSeleccionados,
                    error: req.query.error || null
                });
            });
        });
    });
};

exports.guardarAsignacion = (req, res) => {
    const ninoId = req.params.id;
    const { materiales } = req.body;
    const seleccionados = materiales ? [].concat(materiales) : [];

    conexion.query('UPDATE material_nino SET solicitado = 0 WHERE nino_id = ?', [ninoId], (err) => {
        if (err) return res.redirect(`/material/asignar/${ninoId}?error=` + encodeURIComponent('Error al actualizar'));

        if (seleccionados.length === 0) {
            return res.redirect('/material?exito=' + encodeURIComponent('Materiales actualizados'));
        }

        let pendientes = seleccionados.length;
        seleccionados.forEach(matId => {
            conexion.query(
                'INSERT INTO material_nino (nino_id, material_id, solicitado) VALUES (?, ?, 1) ON DUPLICATE KEY UPDATE solicitado = 1',
                [ninoId, matId],
                (err2) => {
                    if (err2) console.error("Error al asignar material:", err2);
                    pendientes--;
                    if (pendientes === 0) {
                        res.redirect('/material?exito=' + encodeURIComponent('Materiales actualizados correctamente'));
                    }
                }
            );
        });
    });
};

exports.listar = (req, res) => {
    // Redirigimos a la vista principal
    res.redirect('/material');
};

exports.mostrarCrear = (req, res) => {
    res.redirect('/material');
};

exports.crear = (req, res) => {
    res.redirect('/material');
};

exports.marcarEntregado = (req, res) => {
    res.redirect('/material');
};

exports.eliminar = (req, res) => {
    res.redirect('/material');
};