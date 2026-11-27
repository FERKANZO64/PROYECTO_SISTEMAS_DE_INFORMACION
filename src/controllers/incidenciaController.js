const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');
const { rutaPublica } = require('../middlewares/upload');

exports.listar = (req, res) => {
    const filtroNino = req.query.nino_id ? parseInt(req.query.nino_id) : null;
    let sql = `
        SELECT i.*, n.nombre AS nino_nombre, u.name AS responsable_nombre
        FROM incidencias i
        INNER JOIN ninos n ON n.id = i.nino_id
        INNER JOIN usuarios u ON u.id = i.responsable_id
    `;
    const params = [];
    sql += ' WHERE 1 = 1';
    if (filtroNino) { sql += ' AND i.nino_id = ?'; params.push(filtroNino); }
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas
    sql += fa.sql; params.push(...fa.params);
    sql += ' ORDER BY i.fecha_hora DESC LIMIT 200';

    conexion.query(sql, params, (err, incidencias) => {
        if (err) {
            console.error(err);
            return res.render('incidencias/lista', {
                incidencias: [], filtroNino, error: 'Error', exito: null
            });
        }
        res.render('incidencias/lista', {
            incidencias, filtroNino,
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
            // HU-15: personal que puede quedar como responsable de turno
            conexion.query("SELECT id, name, rol FROM usuarios WHERE activo = 1 AND rol <> 'miembro' ORDER BY name", (err2, empleados) => {
                res.render('incidencias/form', {
                    ninos: err ? [] : ninos,
                    empleados: err2 ? [] : empleados,
                    usuarioActualId: req.session.usuario.id,
                    ninoIdPreseleccionado: req.query.nino_id || null,
                    error: req.query.error || null
                });
            });
        }
    );
};

exports.crear = (req, res) => {
    const { nino_id, tipo, descripcion, responsable_id } = req.body;
    const responsable = responsable_id || req.session.usuario.id;
    if (!nino_id || !tipo) {
        return res.redirect('/incidencias/crear?error=' + encodeURIComponent('Niño y tipo son obligatorios'));
    }
    conexion.query(
        'INSERT INTO incidencias (nino_id, tipo, descripcion, responsable_id, registrado_por, foto) VALUES (?, ?, ?, ?, ?, ?)',
        [nino_id, tipo, descripcion || null, responsable, req.session.usuario.id, rutaPublica(req.file)],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect('/incidencias/crear?error=' + encodeURIComponent('Error al guardar'));
            }
            res.redirect('/incidencias?exito=' + encodeURIComponent('Incidencia registrada'));
        }
    );
};

exports.eliminar = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/incidencias?error=' + encodeURIComponent('Solo admin'));
    }
    conexion.query('DELETE FROM incidencias WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.redirect('/incidencias?error=' + encodeURIComponent('Error'));
        res.redirect('/incidencias?exito=' + encodeURIComponent('Incidencia eliminada'));
    });
};