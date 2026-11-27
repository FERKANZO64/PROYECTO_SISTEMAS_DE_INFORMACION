const conexion = require('../database/db');

exports.listar = (req, res) => {
    const sql = `
        SELECT a.*, u.name AS encargado_nombre
        FROM aulas a
        LEFT JOIN usuarios u ON u.id = a.encargado_id
        ORDER BY a.edad_min_meses ASC
    `;
    conexion.query(sql, (err, aulas) => {
        if (err) {
            console.error(err);
            return res.render('aulas/lista', { aulas: [], error: 'Error al obtener aulas', exito: null });
        }
        res.render('aulas/lista', {
            aulas,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.mostrarCrear = (req, res) => {
    conexion.query(
        "SELECT id, name FROM usuarios WHERE rol = 'encargado' AND activo = 1 ORDER BY name",
        (err, encargados) => {
            if (err) encargados = [];
            res.render('aulas/form', {
                aula: null, encargados, error: req.query.error || null
            });
        }
    );
};

exports.crear = (req, res) => {
    const { nombre, edad_min_meses, edad_max_meses, encargado_id } = req.body;
    if (!nombre || !edad_min_meses || !edad_max_meses) {
        return res.redirect('/aulas/crear?error=' + encodeURIComponent('Nombre y edades son obligatorios'));
    }
    conexion.query(
        'INSERT INTO aulas (nombre, edad_min_meses, edad_max_meses, encargado_id) VALUES (?, ?, ?, ?)',
        [nombre, edad_min_meses, edad_max_meses, encargado_id || null],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect('/aulas/crear?error=' + encodeURIComponent('Error al crear aula'));
            }
            res.redirect('/aulas?exito=' + encodeURIComponent('Aula creada'));
        }
    );
};

exports.mostrarEditar = (req, res) => {
    const id = req.params.id;
    conexion.query('SELECT * FROM aulas WHERE id = ?', [id], (err, results) => {
        if (err || results.length === 0) {
            return res.redirect('/aulas?error=' + encodeURIComponent('Aula no encontrada'));
        }
        conexion.query(
            "SELECT id, name FROM usuarios WHERE rol = 'encargado' AND activo = 1 ORDER BY name",
            (err2, encargados) => {
                res.render('aulas/form', {
                    aula: results[0],
                    encargados: err2 ? [] : encargados,
                    error: req.query.error || null
                });
            }
        );
    });
};

exports.editar = (req, res) => {
    const id = req.params.id;
    const { nombre, edad_min_meses, edad_max_meses, encargado_id } = req.body;
    conexion.query(
        'UPDATE aulas SET nombre = ?, edad_min_meses = ?, edad_max_meses = ?, encargado_id = ? WHERE id = ?',
        [nombre, edad_min_meses, edad_max_meses, encargado_id || null, id],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect(`/aulas/editar/${id}?error=` + encodeURIComponent('Error al actualizar'));
            }
            res.redirect('/aulas?exito=' + encodeURIComponent('Aula actualizada'));
        }
    );
};

exports.eliminar = (req, res) => {
    const id = req.params.id;
    conexion.query('SELECT COUNT(*) AS total FROM ninos WHERE aula_id = ?', [id], (err, results) => {
        if (err) return res.redirect('/aulas?error=' + encodeURIComponent('Error'));
        if (results[0].total > 0) {
            return res.redirect('/aulas?error=' + encodeURIComponent('No puedes eliminar un aula con niños asignados'));
        }
        conexion.query('DELETE FROM aulas WHERE id = ?', [id], (err2) => {
            if (err2) {
                console.error(err2);
                return res.redirect('/aulas?error=' + encodeURIComponent('Error al eliminar'));
            }
            res.redirect('/aulas?exito=' + encodeURIComponent('Aula eliminada'));
        });
    });
};