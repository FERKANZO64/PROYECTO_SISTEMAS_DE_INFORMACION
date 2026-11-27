const conexion = require('../database/db');

// ==========================================
// CATÁLOGO DE ACTIVIDADES (Solo Admin)
// ==========================================
exports.listarCatalogo = (req, res) => {
    const esAdmin = req.session.usuario.rol === 'admin';
    const esEncargado = req.session.usuario.rol === 'encargado';

    conexion.query('SELECT * FROM actividades_catalogo WHERE activo = 1 ORDER BY nombre', (err, actividades) => {
        if (err) {
            console.error(err);
            actividades = [];
        }

        // HU-26: qué actividades se realizaron, en qué aula y con qué niños
        let sqlAplicadas = `
            SELECT ar.id, ar.fecha_hora, ac.nombre AS actividad_nombre, a.nombre AS aula_nombre,
                   u.name AS aplicado_por_nombre,
                   SUM(ad.hizo = 1) AS total_hizo,
                   SUM(ad.hizo = 0 AND ad.motivo_no = 'ausente') AS total_ausentes,
                   SUM(ad.hizo = 0 AND ad.motivo_no = 'enfermeria') AS total_enfermeria
            FROM actividades_registro ar
            INNER JOIN actividades_catalogo ac ON ac.id = ar.actividad_catalogo_id
            INNER JOIN aulas a ON a.id = ar.aula_id
            INNER JOIN usuarios u ON u.id = ar.aplicado_por
            LEFT JOIN actividades_detalle ad ON ad.registro_id = ar.id
        `;
        const params = [];
        if (esEncargado) { sqlAplicadas += ' WHERE a.encargado_id = ?'; params.push(req.session.usuario.id); }
        sqlAplicadas += ' GROUP BY ar.id, ar.fecha_hora, ac.nombre, a.nombre, u.name ORDER BY ar.fecha_hora DESC LIMIT 30';

        conexion.query(sqlAplicadas, params, (err2, aplicadas) => {
            if (err2) { console.error('[actividades] Error al obtener aplicadas:', err2.message); aplicadas = []; }
            const ids = aplicadas.map(a => a.id);
            const render = (detalles) => {
                aplicadas.forEach(a => { a.ninos = detalles.filter(d => Number(d.registro_id) === Number(a.id)); });
                res.render('actividades/catalogo', {
                    actividades,
                    aplicadas,
                    esAdmin,
                    error: req.query.error || null,
                    exito: req.query.exito || null
                });
            };
            if (ids.length === 0) return render([]);
            conexion.query(`
                SELECT ad.registro_id, ad.hizo, ad.motivo_no, n.id AS nino_id, n.nombre
                FROM actividades_detalle ad INNER JOIN ninos n ON n.id = ad.nino_id
                WHERE ad.registro_id IN (?) ORDER BY n.nombre`, [ids], (err3, detalles) => {
                if (err3) console.error('[actividades] Error al obtener detalle:', err3.message);
                render(err3 ? [] : detalles);
            });
        });
    });
};

exports.mostrarCrearCatalogo = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/actividades?error=' + encodeURIComponent('Solo el admin puede crear actividades en el catálogo'));
    }
    res.render('actividades/catalogo_form', { error: req.query.error || null });
};

exports.crearCatalogo = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/actividades?error=' + encodeURIComponent('Solo el admin puede crear actividades'));
    }

    const { nombre, descripcion, duracion_horas, edad_min_meses, edad_max_meses } = req.body;

    if (!nombre) {
        return res.redirect('/actividades/crear?error=' + encodeURIComponent('El nombre es obligatorio'));
    }

    // Si el usuario deja vacío el número, lo guardamos como null para evitar errores
    const duracion = duracion_horas ? parseFloat(duracion_horas) : null;
    const minEdad = edad_min_meses ? parseInt(edad_min_meses) : null;
    const maxEdad = edad_max_meses ? parseInt(edad_max_meses) : null;

    conexion.query(
        'INSERT INTO actividades_catalogo (nombre, descripcion, duracion_horas, edad_min_meses, edad_max_meses, creado_por) VALUES (?, ?, ?, ?, ?, ?)',
        [nombre, descripcion || null, duracion, minEdad, maxEdad, req.session.usuario.id],
        (err) => {
            if (err) {
                console.error("Error al crear actividad:", err);
                return res.redirect('/actividades/crear?error=' + encodeURIComponent('Error al crear actividad: ' + err.message));
            }
            res.redirect('/actividades?exito=' + encodeURIComponent('Actividad agregada al catálogo'));
        }
    );
};

exports.eliminarCatalogo = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/actividades?error=' + encodeURIComponent('Solo admin'));
    }
    conexion.query('UPDATE actividades_catalogo SET activo = 0 WHERE id = ?', [req.params.id], (err) => {
        if (err) return res.redirect('/actividades?error=' + encodeURIComponent('Error'));
        res.redirect('/actividades?exito=' + encodeURIComponent('Actividad eliminada del catálogo'));
    });
};

// ==========================================
// APLICAR ACTIVIDADES (Admin y Encargado)
// ==========================================
exports.mostrarAplicar = (req, res) => {
    const esAdmin = req.session.usuario.rol === 'admin';
    const userId = req.session.usuario.id;

    conexion.query('SELECT id, nombre, edad_min_meses, edad_max_meses FROM actividades_catalogo WHERE activo = 1 ORDER BY nombre', (err, actividades) => {
        if (err) actividades = [];

        let sqlAulas = 'SELECT id, nombre FROM aulas';
        const params = [];
        if (!esAdmin) {
            sqlAulas += ' WHERE encargado_id = ?';
            params.push(userId);
        }
        sqlAulas += ' ORDER BY edad_min_meses';

        conexion.query(sqlAulas, params, (err2, aulas) => {
            res.render('actividades/aplicar', {
                actividades,
                aulas: err2 ? [] : aulas,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
        });
    });
};

exports.aplicar = (req, res) => {
    const { actividad_id, aula_id } = req.body;
    const userId = req.session.usuario.id;

    if (!actividad_id || !aula_id) {
        return res.redirect('/actividades/aplicar?error=' + encodeURIComponent('Debes seleccionar actividad y aula'));
    }

    // Un encargado solo puede aplicar actividades en sus propias aulas
    conexion.query('SELECT id, encargado_id FROM aulas WHERE id = ?', [aula_id], (errAula, aulas) => {
        if (errAula || aulas.length === 0) {
            return res.redirect('/actividades/aplicar?error=' + encodeURIComponent('Aula no encontrada'));
        }
        if (req.session.usuario.rol === 'encargado' && Number(aulas[0].encargado_id) !== Number(userId)) {
            return res.redirect('/actividades/aplicar?error=' + encodeURIComponent('Solo puedes aplicar actividades en tus aulas'));
        }

        // Estado de cada niño del aula HOY:
        //  - ultimo_tipo: último movimiento de entrada/salida del día
        //  - en_enfermeria: si está dentro de enfermería en este momento
        const sqlNinos = `
            SELECT n.id,
                   (SELECT re.tipo FROM registros_entrada re
                     WHERE re.nino_id = n.id AND DATE(re.fecha_hora) = CURDATE()
                     ORDER BY re.fecha_hora DESC, re.id DESC LIMIT 1) AS ultimo_tipo,
                   (SELECT ee.dentro FROM enfermeria_estado ee
                     WHERE ee.nino_id = n.id AND ee.dentro = 1 LIMIT 1) AS en_enfermeria
            FROM ninos n
            WHERE n.aula_id = ? AND n.estado = 'activo' AND IFNULL(n.es_no_nato, 0) = 0
        `;

        conexion.query(sqlNinos, [aula_id], (errNinos, ninos) => {
            if (errNinos) {
                console.error('[actividades.aplicar] Error al consultar niños:', errNinos.message);
                return res.redirect('/actividades/aplicar?error=' + encodeURIComponent('Error al consultar los niños del aula: ' + errNinos.message));
            }

            conexion.query(
                'INSERT INTO actividades_registro (actividad_catalogo_id, aula_id, aplicado_por) VALUES (?, ?, ?)',
                [actividad_id, aula_id, userId],
                (err, result) => {
                    if (err) {
                        console.error(err);
                        return res.redirect('/actividades/aplicar?error=' + encodeURIComponent('Error al registrar actividad'));
                    }
                    if (ninos.length === 0) {
                        return res.redirect('/actividades?exito=' + encodeURIComponent('Actividad registrada (pero no había niños en el aula)'));
                    }

                    const registroId = result.insertId;
                    let hicieron = 0, ausentes = 0, enfermeria = 0;
                    const filas = ninos.map(n => {
                        if (Number(n.en_enfermeria) === 1) { enfermeria++; return [registroId, n.id, 0, 'enfermeria']; }
                        if (n.ultimo_tipo !== 'entrada') { ausentes++; return [registroId, n.id, 0, 'ausente']; }
                        hicieron++;
                        return [registroId, n.id, 1, null];
                    });

                    conexion.query(
                        'INSERT INTO actividades_detalle (registro_id, nino_id, hizo, motivo_no) VALUES ?',
                        [filas],
                        (errDetalle) => {
                            if (errDetalle) {
                                console.error('Error detalle:', errDetalle);
                                return res.redirect('/actividades?error=' + encodeURIComponent('La actividad se registró pero falló el detalle por niño'));
                            }
                            res.redirect('/actividades?exito=' + encodeURIComponent(
                                `Actividad registrada: ${hicieron} la hicieron, ${ausentes} ausentes, ${enfermeria} en enfermería`));
                        }
                    );
                }
            );
        });
    });
};
