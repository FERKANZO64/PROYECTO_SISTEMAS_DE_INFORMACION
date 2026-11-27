const conexion = require('../database/db');

exports.misNinos = (req, res) => {
    const userId = req.session.usuario.id;

    conexion.query('SELECT id FROM tutores WHERE usuario_id = ?', [userId], (err, results) => {
        if (err || results.length === 0) {
            return res.render('miembro/misNinos', {
                ninos: [],
                error: 'Tu cuenta no está vinculada a ningún niño todavía.',
                exito: null
            });
        }

        const tutorId = results[0].id;

        conexion.query(`
            SELECT n.*, a.nombre AS aula_nombre, nt.rol AS mi_rol,
                   TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses
            FROM ninos n
            INNER JOIN ninos_tutores nt ON nt.nino_id = n.id
            LEFT JOIN aulas a ON a.id = n.aula_id
            WHERE nt.tutor_id = ?
            ORDER BY n.nombre
        `, [tutorId], (err2, ninos) => {
            res.render('miembro/misNinos', {
                ninos: err2 ? [] : ninos,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
        });
    });
};