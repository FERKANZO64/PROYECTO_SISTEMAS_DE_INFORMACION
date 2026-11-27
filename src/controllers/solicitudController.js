const conexion = require('../database/db');

exports.listar = (req, res) => {
    const rol = req.session.usuario.rol;
    const userId = req.session.usuario.id;

    let sql = `
        SELECT s.*, n.nombre AS nino_nombre, n.aula_id AS nino_aula_id,
               a.nombre AS nino_aula_nombre,
               sol.name AS solicitante_nombre, sol.rol AS solicitante_rol,
               des.name AS destinatario_nombre, des.rol AS destinatario_rol
        FROM solicitudes s
        INNER JOIN ninos n ON n.id = s.nino_id
        LEFT JOIN aulas a ON a.id = n.aula_id
        INNER JOIN usuarios sol ON sol.id = s.solicitante_id
        INNER JOIN usuarios des ON des.id = s.destinatario_id
    `;
    const params = [];
    if (rol === 'encargado') { sql += ' WHERE s.solicitante_id = ?'; params.push(userId); }
    else if (rol === 'enfermero') { sql += ' WHERE s.destinatario_id = ?'; params.push(userId); }
    sql += ' ORDER BY s.estado ASC, s.creada_en DESC';

    conexion.query(sql, params, (err, solicitudes) => {
        if (err) {
            console.error(err);
            solicitudes = [];
        }

        // Cargar aulas para el select de "aula destino" al aprobar
        conexion.query('SELECT id, nombre, edad_min_meses, edad_max_meses FROM aulas ORDER BY edad_min_meses', (err2, aulas) => {
            res.render('solicitudes/lista', {
                solicitudes,
                aulas: err2 ? [] : aulas,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
        });
    });
};

exports.mostrarCrear = (req, res) => {
    const userId = req.session.usuario.id;
    const rol = req.session.usuario.rol;

    let sqlNinos;
    let paramsNinos = [];
    if (rol === 'encargado') {
        sqlNinos = `
            SELECT n.id, n.nombre FROM ninos n
            INNER JOIN aulas a ON a.id = n.aula_id
            WHERE n.estado = 'activo' AND a.encargado_id = ?
            ORDER BY n.nombre
        `;
        paramsNinos.push(userId);
    } else {
        sqlNinos = "SELECT id, nombre FROM ninos WHERE estado = 'activo' ORDER BY nombre";
    }

    conexion.query(sqlNinos, paramsNinos, (err, ninos) => {
        conexion.query(
            "SELECT id, name, rol FROM usuarios WHERE activo = 1 AND rol IN ('admin','enfermero') ORDER BY rol, name",
            (err2, destinatarios) => {
                res.render('solicitudes/form', {
                    ninos: err ? [] : ninos,
                    destinatarios: err2 ? [] : destinatarios,
                    error: req.query.error || null
                });
            }
        );
    });
};

// Crear solicitud desde el menú de solicitudes
exports.crear = (req, res) => {
    const { tipo, nino_id, destinatario_id, motivo } = req.body;
    if (!tipo || !nino_id || !destinatario_id || !motivo) {
        return res.redirect('/solicitudes/crear?error=' + encodeURIComponent('Todos los campos son obligatorios'));
    }
    conexion.query(
        'INSERT INTO solicitudes (tipo, nino_id, solicitante_id, destinatario_id, motivo) VALUES (?, ?, ?, ?, ?)',
        [tipo, nino_id, req.session.usuario.id, destinatario_id, motivo],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect('/solicitudes/crear?error=' + encodeURIComponent('Error al guardar'));
            }
            res.redirect('/solicitudes?exito=' + encodeURIComponent('Solicitud enviada'));
        }
    );
};

// Crear solicitud de cambio de aula desde el menú de niños (encargado)
exports.crearCambioAula = (req, res) => {
    const { nino_id, motivo } = req.body;
    const solicitanteId = req.session.usuario.id;

    if (!nino_id || !motivo || motivo.trim() === '') {
        return res.redirect('/ninos?error=' + encodeURIComponent('Debes indicar el niño y el motivo'));
    }

    // Verificar que el niño esté en un aula del encargado
    conexion.query(`
        SELECT n.id, a.encargado_id
        FROM ninos n INNER JOIN aulas a ON a.id = n.aula_id
        WHERE n.id = ? AND n.estado = 'activo'
    `, [nino_id], (err, results) => {
        if (err || results.length === 0) {
            return res.redirect('/ninos?error=' + encodeURIComponent('Niño no encontrado o inactivo'));
        }
        if (results[0].encargado_id !== solicitanteId) {
            return res.redirect('/ninos?error=' + encodeURIComponent('Solo puedes solicitar cambios de niños de tus aulas'));
        }

        // Buscar un admin como destinatario
        conexion.query("SELECT id FROM usuarios WHERE rol = 'admin' AND activo = 1 ORDER BY id LIMIT 1", (err2, admins) => {
            if (err2 || admins.length === 0) {
                return res.redirect('/ninos?error=' + encodeURIComponent('No hay admin disponible para recibir la solicitud'));
            }
            const adminId = admins[0].id;

            conexion.query(
                'INSERT INTO solicitudes (tipo, nino_id, solicitante_id, destinatario_id, motivo) VALUES (?, ?, ?, ?, ?)',
                ['cambio_aula', nino_id, solicitanteId, adminId, motivo.trim()],
                (err3) => {
                    if (err3) {
                        console.error(err3);
                        return res.redirect('/ninos?error=' + encodeURIComponent('Error al crear la solicitud'));
                    }
                    res.redirect('/ninos?exito=' + encodeURIComponent('Solicitud de cambio de aula enviada al admin'));
                }
            );
        });
    });
};

// Resolver solicitud (aprobar/rechazar). Si es cambio_aula y se aprueba, requiere aula_destino_id
exports.resolver = (req, res) => {
    const id = req.params.id;
    const { accion, respuesta, aula_destino_id } = req.body;

    if (accion !== 'aprobada' && accion !== 'rechazada') {
        return res.redirect('/solicitudes?error=' + encodeURIComponent('Acción inválida'));
    }

    conexion.query('SELECT * FROM solicitudes WHERE id = ?', [id], (err, results) => {
        if (err || results.length === 0) {
            return res.redirect('/solicitudes?error=' + encodeURIComponent('Solicitud no encontrada'));
        }
        const sol = results[0];
        const esAdmin = req.session.usuario.rol === 'admin';
        const esDestinatario = sol.destinatario_id === req.session.usuario.id;

        if (!esAdmin && !esDestinatario) {
            return res.redirect('/solicitudes?error=' + encodeURIComponent('Sin permiso'));
        }
        if (sol.estado !== 'pendiente') {
            return res.redirect('/solicitudes?error=' + encodeURIComponent('Ya fue resuelta'));
        }

        // Si es cambio de aula y se aprueba, mover al niño al aula destino
        if (sol.tipo === 'cambio_aula' && accion === 'aprobada') {
            if (!aula_destino_id) {
                return res.redirect('/solicitudes?error=' + encodeURIComponent('Debes seleccionar el aula destino para aprobar'));
            }
            // Verificar capacidad del aula destino
            conexion.query(
                "SELECT COUNT(*) AS total FROM ninos WHERE aula_id = ? AND estado = 'activo'",
                [aula_destino_id],
                (err2, cap) => {
                    if (err2) return res.redirect('/solicitudes?error=' + encodeURIComponent('Error al validar aula destino'));
                    if (cap[0].total >= 15) {
                        return res.redirect('/solicitudes?error=' + encodeURIComponent('El aula destino está llena (15/15)'));
                    }
                    // Mover al niño
                    conexion.query('UPDATE ninos SET aula_id = ? WHERE id = ?', [aula_destino_id, sol.nino_id], (err3) => {
                        if (err3) return res.redirect('/solicitudes?error=' + encodeURIComponent('Error al mover al niño'));
                        // Marcar solicitud como aprobada
                        conexion.query(
                            'UPDATE solicitudes SET estado = ?, respuesta = ?, resuelta_en = NOW() WHERE id = ?',
                            ['aprobada', respuesta || 'Cambio de aula aprobado', id],
                            (err4) => {
                                if (err4) return res.redirect('/solicitudes?error=' + encodeURIComponent('Error al actualizar solicitud'));
                                res.redirect('/solicitudes?exito=' + encodeURIComponent('Solicitud aprobada y niño movido de aula'));
                            }
                        );
                    });
                }
            );
        } else {
            // Flujo normal (rechazada o tipos que no son cambio_aula)
            conexion.query(
                'UPDATE solicitudes SET estado = ?, respuesta = ?, resuelta_en = NOW() WHERE id = ?',
                [accion, respuesta || null, id],
                (err2) => {
                    if (err2) return res.redirect('/solicitudes?error=' + encodeURIComponent('Error al actualizar'));
                    res.redirect('/solicitudes?exito=' + encodeURIComponent('Solicitud ' + accion));
                }
            );
        }
    });
};