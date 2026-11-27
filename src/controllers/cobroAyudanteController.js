const bcrypt = require('bcryptjs');
const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');
const { registrarTutor, revisarAccesoTutores } = require('../utils/historial');
const COSTO_CAMBIO = 250.00;

exports.listar = (req, res) => {
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas
    const sql = `
        SELECT c.*, n.nombre AS nino_nombre, u.name AS registrado_nombre
        FROM cobros_ayudante c
        INNER JOIN ninos n ON n.id = c.nino_id
        INNER JOIN usuarios u ON u.id = c.registrado_por
        WHERE 1 = 1 ${fa.sql}
        ORDER BY c.pagado ASC, c.fecha DESC
        LIMIT 200
    `;
    conexion.query(sql, fa.params, (err, cobros) => {
        if (err) { console.error('[cobroAyudante] Error en consulta:', err.message); cobros = []; }
        res.render('cobrosAyudante/lista', {
            cobros,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.mostrarCrear = (req, res) => {
    // Traemos los niños activos
    conexion.query(
        "SELECT n.id, n.nombre FROM ninos n WHERE n.estado = 'activo'" + filtroAula(req.session.usuario).sql + " ORDER BY n.nombre",
        filtroAula(req.session.usuario).params,
        (err, ninos) => {
            res.render('cobrosAyudante/form', {
                ninos: err ? [] : ninos,
                ninoPreseleccionado: req.query.nino_id || null,
                costoFijo: COSTO_CAMBIO,
                error: req.query.error || null
            });
        }
    );
};

// API para obtener los tutores/ayudantes de un niño
exports.obtenerTutoresNino = (req, res) => {
    const ninoId = req.params.id;
    conexion.query(`
        SELECT t.id, t.nombre, nt.rol
        FROM tutores t
        INNER JOIN ninos_tutores nt ON nt.tutor_id = t.id
        WHERE nt.nino_id = ?
        ORDER BY nt.rol, t.nombre
    `, [ninoId], (err, tutores) => {
        if (err) return res.json([]);
        res.json(tutores);
    });
};

exports.crear = (req, res) => {
    const { nino_id, tutor_id, motivo, reemplazar, nuevo_nombre, nuevo_telefono, nuevo_curp } = req.body;

    if (!nino_id || !tutor_id) {
        return res.redirect('/cobros-ayudante/crear?error=' + encodeURIComponent('Niño y ayudante son obligatorios'));
    }
    const uid = req.session.usuario.id;

    // El ayudante debe estar vinculado al niño; tomamos su parentesco real para el historial
    conexion.query('SELECT rol FROM ninos_tutores WHERE nino_id = ? AND tutor_id = ?', [nino_id, tutor_id], (errRol, vinculo) => {
        if (errRol || vinculo.length === 0) {
            return res.redirect('/cobros-ayudante/crear?error=' + encodeURIComponent('Ese ayudante no está vinculado al niño'));
        }
        const rolAnterior = vinculo[0].rol;

        // 1. Registrar el cobro
        conexion.query(
            'INSERT INTO cobros_ayudante (nino_id, monto, motivo, registrado_por) VALUES (?, ?, ?, ?)',
            [nino_id, COSTO_CAMBIO, motivo || 'Cambio de ayudante', uid],
            (errCobro) => {
                if (errCobro) {
                    console.error(errCobro);
                    return res.redirect('/cobros-ayudante/crear?error=' + encodeURIComponent('Error al registrar el cobro'));
                }

                // 2. Queda en el historial de tutores del niño como "baja"
                registrarTutor(nino_id, tutor_id, rolAnterior, 'baja', motivo || 'Baja por cambio de ayudante', uid);

                // 3. Eliminar el vínculo actual; si ya no tiene otros niños, pierde el acceso
                conexion.query('DELETE FROM ninos_tutores WHERE nino_id = ? AND tutor_id = ?', [nino_id, tutor_id], (errDelete) => {
                    if (errDelete) {
                        return res.redirect('/cobros-ayudante/crear?error=' + encodeURIComponent('Error al desvincular al tutor'));
                    }
                    revisarAccesoTutores([tutor_id]);

                    // 4. Si hay reemplazo, crearlo y vincularlo
                    if (reemplazar !== 'on' || !nuevo_nombre) {
                        return res.redirect('/cobros-ayudante?exito=' + encodeURIComponent('Cobro registrado y ayudante dado de baja (ya no tiene acceso)'));
                    }
                    const usuarioGenerado = nuevo_nombre.toLowerCase().replace(/ /g, '') + Math.floor(Math.random() * 1000);
                    const passTemporal = 'temporal123';
                    // La contraseña se guarda cifrada; si no, el login (bcrypt.compare) nunca funcionaría
                    const passHash = bcrypt.hashSync(passTemporal, 10);
                    conexion.query(
                        'INSERT INTO usuarios (name, usuario, password, rol) VALUES (?, ?, ?, ?)',
                        [nuevo_nombre, usuarioGenerado, passHash, 'miembro'],
                        (errUser, resUser) => {
                            if (errUser) return res.redirect('/cobros-ayudante?exito=' + encodeURIComponent('Cobro registrado, pero hubo error al crear usuario del nuevo ayudante'));
                            conexion.query(
                                'INSERT INTO tutores (usuario_id, nombre, telefono, curp) VALUES (?, ?, ?, ?)',
                                [resUser.insertId, nuevo_nombre, nuevo_telefono || null, nuevo_curp || null],
                                (errTutor, resTutor) => {
                                    if (errTutor) return res.redirect('/cobros-ayudante?exito=' + encodeURIComponent('Cobro registrado, error al crear tutor'));
                                    conexion.query(
                                        'INSERT INTO ninos_tutores (nino_id, tutor_id, rol, puede_recoger) VALUES (?, ?, "tutor", 1)',
                                        [nino_id, resTutor.insertId],
                                        (errLink) => {
                                            if (!errLink) registrarTutor(nino_id, resTutor.insertId, 'tutor', 'alta', 'Reemplazo por cambio de ayudante', uid);
                                            res.redirect('/cobros-ayudante?exito=' + encodeURIComponent(`Cobro registrado y ayudante reemplazado. Usuario: ${usuarioGenerado} / Contraseña: ${passTemporal}`));
                                        }
                                    );
                                }
                            );
                        }
                    );
                });
            }
        );
    });
};

exports.marcarPagado = (req, res) => {
    conexion.query(
        'UPDATE cobros_ayudante SET pagado = 1 WHERE id = ?',
        [req.params.id],
        (err) => {
            if (err) return res.redirect('/cobros-ayudante?error=' + encodeURIComponent('Error'));
            res.redirect('/cobros-ayudante?exito=' + encodeURIComponent('Marcado como pagado'));
        }
    );
};

exports.eliminar = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/cobros-ayudante?error=' + encodeURIComponent('Solo admin'));
    }
    conexion.query('DELETE FROM cobros_ayudante WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.redirect('/cobros-ayudante?error=' + encodeURIComponent('Error'));
        res.redirect('/cobros-ayudante?exito=' + encodeURIComponent('Eliminado'));
    });
};