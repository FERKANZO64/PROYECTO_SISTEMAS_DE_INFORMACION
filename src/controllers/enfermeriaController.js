const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');
const { fechaLocalISO } = require('../utils/helpers');

exports.index = (req, res) => {
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas
    const sql = `
        SELECT n.id, n.nombre, a.nombre AS aula_nombre,
               TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses,
               (SELECT peso_kg FROM mediciones WHERE nino_id = n.id ORDER BY fecha DESC LIMIT 1) AS ultimo_peso,
               (SELECT altura_cm FROM mediciones WHERE nino_id = n.id ORDER BY fecha DESC LIMIT 1) AS ultima_altura,
               (SELECT fecha FROM mediciones WHERE nino_id = n.id ORDER BY fecha DESC LIMIT 1) AS ultima_fecha
        FROM ninos n
        LEFT JOIN aulas a ON a.id = n.aula_id
        WHERE n.estado = 'activo' ${fa.sql}
        ORDER BY n.nombre
    `;
    conexion.query(sql, fa.params, (err, ninos) => {
        if (err) { console.error('[enfermeria] Error en consulta:', err.message); ninos = []; }

        const sqlEnfermeria = `
            SELECT ee.id AS estado_id, ee.nino_id, ee.entro_en, n.nombre AS nino_nombre, a.nombre AS aula_nombre,
                   ev.motivo
            FROM enfermeria_estado ee
            INNER JOIN ninos n ON n.id = ee.nino_id
            LEFT JOIN aulas a ON a.id = n.aula_id
            LEFT JOIN enfermeria_visitas ev ON ev.id = ee.visita_id
            WHERE ee.dentro = 1 ${fa.sql}
            ORDER BY ee.entro_en DESC
        `;
        conexion.query(sqlEnfermeria, fa.params, (err2, enEnfermeria) => {
            res.render('enfermeria/index', {
                ninos,
                enEnfermeria: err2 ? [] : enEnfermeria,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
        });
    });
};

exports.detalleNino = (req, res) => {
    const ninoId = req.params.id;
    conexion.query(`
        SELECT n.*, a.nombre AS aula_nombre,
               TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses
        FROM ninos n LEFT JOIN aulas a ON a.id = n.aula_id
        WHERE n.id = ?
    `, [ninoId], (err, ninos) => {
        if (err || ninos.length === 0) {
            return res.redirect('/enfermeria?error=' + encodeURIComponent('Niño no encontrado'));
        }
        const nino = ninos[0];

        conexion.query('SELECT * FROM historial_medico WHERE nino_id = ?', [ninoId], (err2, hm) => {
            const historialMedico = (!err2 && hm.length > 0) ? hm[0] : null;

            conexion.query('SELECT * FROM mediciones WHERE nino_id = ? ORDER BY fecha DESC', [ninoId], (err3, mediciones) => {
                conexion.query(`
                    SELECT v.*, u.name AS responsable_nombre
                    FROM enfermeria_visitas v
                    INNER JOIN usuarios u ON u.id = v.responsable_id
                    WHERE v.nino_id = ?
                    ORDER BY v.fecha_hora DESC
                `, [ninoId], (err4, visitas) => {
                    conexion.query(`SELECT ee.*, ev.motivo AS motivo_ingreso FROM enfermeria_estado ee
                                      LEFT JOIN enfermeria_visitas ev ON ev.id = ee.visita_id
                                      WHERE ee.nino_id = ? AND ee.dentro = 1`, [ninoId], (err5, estado) => {
                        if (err5) console.error('[enfermeria] Error estado:', err5.message);
                        const enEnfermeria = (!err5 && estado.length > 0) ? estado[0] : null;

                        // HU-19: incidencias previas del niño
                        conexion.query(`SELECT i.*, u.name AS responsable_nombre FROM incidencias i
                                          INNER JOIN usuarios u ON u.id = i.responsable_id
                                          WHERE i.nino_id = ? ORDER BY i.fecha_hora DESC`, [ninoId], (err6, incidencias) => {
                            // HU-18: teléfonos de los tutores para llamarles
                            conexion.query(`SELECT t.nombre, t.telefono, nt.rol FROM tutores t
                                              INNER JOIN ninos_tutores nt ON nt.tutor_id = t.id
                                              WHERE nt.nino_id = ? ORDER BY nt.rol`, [ninoId], (err7, tutores) => {
                                res.render('enfermeria/detalleNino', {
                                    nino, historialMedico,
                                    mediciones: err3 ? [] : mediciones,
                                    visitas: err4 ? [] : visitas,
                                    enEnfermeria,
                                    incidencias: err6 ? [] : incidencias,
                                    tutores: err7 ? [] : tutores,
                                    puedeLiberar: ['enfermero', 'admin'].includes(req.session.usuario.rol),
                                    error: req.query.error || null,
                                    exito: req.query.exito || null
                                });
                            });
                        });
                    });
                });
            });
        });
    });
};

exports.registrarMedicion = (req, res) => {
    const ninoId = req.params.id;
    const { peso_kg, altura_cm, fecha } = req.body;
    if (!peso_kg || !altura_cm) {
        return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Peso y altura son obligatorios'));
    }
    const fechaFinal = fecha || fechaLocalISO();
    conexion.query(
        'INSERT INTO mediciones (nino_id, peso_kg, altura_cm, fecha, registrado_por) VALUES (?, ?, ?, ?, ?)',
        [ninoId, peso_kg, altura_cm, fechaFinal, req.session.usuario.id],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Error al guardar'));
            }
            res.redirect('/enfermeria/' + ninoId + '?exito=' + encodeURIComponent('Medición registrada'));
        }
    );
};

exports.registrarVisita = (req, res) => {
    const ninoId = req.params.id;
    const { motivo, peso_kg, altura_cm, temperatura, tratamiento, medicamento, llamo_padres } = req.body;
    if (!motivo) {
        return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('El motivo es obligatorio'));
    }
    const llamo = llamo_padres === 'on' ? 1 : 0;
    const datos = [motivo, peso_kg || null, altura_cm || null, temperatura || null,
                   tratamiento || null, medicamento || null, llamo, req.session.usuario.id];
    const ok = (msg) => res.redirect('/enfermeria/' + ninoId + '?exito=' + encodeURIComponent(msg));
    const fallo = (err) => {
        console.error(err);
        res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Error al guardar'));
    };

    // ¿Está dentro de enfermería con una visita abierta (la creada al enviarlo)?
    conexion.query('SELECT visita_id FROM enfermeria_estado WHERE nino_id = ? AND dentro = 1 AND visita_id IS NOT NULL', [ninoId], (errE, estado) => {
        if (!errE && estado.length > 0) {
            return conexion.query(
                `UPDATE enfermeria_visitas SET motivo = ?, peso_kg = ?, altura_cm = ?, temperatura = ?,
                        tratamiento = ?, medicamento = ?, llamo_padres = ?, responsable_id = ? WHERE id = ?`,
                [...datos, estado[0].visita_id],
                (err) => err ? fallo(err) : ok('Atención registrada en la visita actual')
            );
        }
        conexion.query(
            `INSERT INTO enfermeria_visitas (motivo, peso_kg, altura_cm, temperatura, tratamiento, medicamento, llamo_padres, responsable_id, nino_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [...datos, ninoId],
            (err) => err ? fallo(err) : ok('Visita registrada')
        );
    });
};

exports.actualizarHistorialMedico = (req, res) => {
    const ninoId = req.params.id;
    const { tipo_sangre, alergias, discapacidades } = req.body;
    conexion.query('SELECT id FROM historial_medico WHERE nino_id = ?', [ninoId], (err, results) => {
        if (err) return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Error'));

        if (results.length > 0) {
            conexion.query(
                'UPDATE historial_medico SET tipo_sangre = ?, alergias = ?, discapacidades = ? WHERE nino_id = ?',
                [tipo_sangre || null, alergias || null, discapacidades || null, ninoId],
                (err2) => {
                    if (err2) return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Error al guardar'));
                    res.redirect('/enfermeria/' + ninoId + '?exito=' + encodeURIComponent('Historial médico actualizado'));
                }
            );
        } else {
            conexion.query(
                'INSERT INTO historial_medico (nino_id, tipo_sangre, alergias, discapacidades) VALUES (?, ?, ?, ?)',
                [ninoId, tipo_sangre || null, alergias || null, discapacidades || null],
                (err2) => {
                    if (err2) return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Error al guardar'));
                    res.redirect('/enfermeria/' + ninoId + '?exito=' + encodeURIComponent('Historial médico registrado'));
                }
            );
        }
    });
};

exports.ingresar = (req, res) => {
    const ninoId = req.params.id; // <-- AHORA TOMAMOS EL ID DE LA URL
    const { motivo } = req.body;

    if (!motivo) {
        return res.redirect('/ninos?error=' + encodeURIComponent('Debes indicar el motivo'));
    }

    conexion.query(`SELECT n.estado, (SELECT ee.dentro FROM enfermeria_estado ee WHERE ee.nino_id = n.id AND ee.dentro = 1 LIMIT 1) AS dentro
                      FROM ninos n WHERE n.id = ?`, [ninoId], (errV, filas) => {
    if (errV) {
        console.error(errV);
        return res.redirect('/ninos?error=' + encodeURIComponent('Error al enviar a enfermería: ' + errV.message));
    }
    if (filas.length === 0 || filas[0].estado !== 'activo') {
        return res.redirect('/ninos?error=' + encodeURIComponent('Solo se pueden enviar a enfermería niños activos'));
    }
    if (Number(filas[0].dentro) === 1) {
        return res.redirect('/ninos?error=' + encodeURIComponent('El niño ya está en enfermería'));
    }

    conexion.query(
        'INSERT INTO enfermeria_visitas (nino_id, motivo, responsable_id) VALUES (?, ?, ?)',
        [ninoId, motivo, req.session.usuario.id],
        (err, result) => {
            if (err) {
                console.error(err);
                return res.redirect('/ninos?error=' + encodeURIComponent('Error al enviar a enfermería'));
            }
            const visitaId = result.insertId;

            conexion.query(
                `INSERT INTO enfermeria_estado (nino_id, visita_id, dentro, entro_en) 
                 VALUES (?, ?, 1, NOW()) 
                 ON DUPLICATE KEY UPDATE visita_id = ?, dentro = 1, entro_en = NOW(), salio_en = NULL`,
                [ninoId, visitaId, visitaId],
                (err2) => {
                    if (err2) {
                        console.error(err2);
                        return res.redirect('/ninos?error=' + encodeURIComponent('Error al actualizar estado de enfermería'));
                    }
                    res.redirect('/ninos?exito=' + encodeURIComponent('Niño enviado a enfermería'));
                }
            );
        }
    );
    });
};

exports.liberar = (req, res) => {
    const ninoId = req.params.id;
    conexion.query(
        'UPDATE enfermeria_estado SET dentro = 0, salio_en = NOW() WHERE nino_id = ? AND dentro = 1',
        [ninoId],
        (err, resultado) => {
            if (err) {
                console.error(err);
                return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('Error al liberar al niño'));
            }
            if (!resultado || resultado.affectedRows === 0) {
                return res.redirect('/enfermeria/' + ninoId + '?error=' + encodeURIComponent('El niño no estaba en enfermería'));
            }
            conexion.query(
                `UPDATE enfermeria_visitas v INNER JOIN enfermeria_estado ee ON ee.visita_id = v.id
                 SET v.liberado = 1, v.liberado_en = NOW() WHERE ee.nino_id = ?`, [ninoId], () => {
                    res.redirect('/enfermeria?exito=' + encodeURIComponent('Niño liberado y regresado a su aula'));
                });
        }
    );
};