const bcrypt = require('bcryptjs');
const conexion = require('../database/db');
const { toId, normalizarNino, fechaLocalISO } = require('../utils/helpers');
const { rutaPublica } = require('../middlewares/upload');
const { filtroAula } = require('../middlewares/accesoNino');
const { registrarTutor, registrarEstado, revisarAccesoTutores } = require('../utils/historial');

const MAX_TUTORES = 6; // HU-03: padres, tutor + 3 ayudantes

// HU-06: el niño debe tener entre 30 días y 4 años
function validarEdad(fechaNacimiento) {
    const nac = new Date(fechaNacimiento + 'T00:00:00');
    if (isNaN(nac)) return 'Fecha de nacimiento inválida';
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const dias = Math.floor((hoy - nac) / 86400000);
    if (dias < 30) return 'El niño debe tener al menos 30 días de nacido';
    const cuatroAnios = new Date(nac); cuatroAnios.setFullYear(cuatroAnios.getFullYear() + 4);
    if (hoy > cuatroAnios) return 'El niño no puede tener más de 4 años';
    return null;
}

// HU-33: el lugar se puede apartar hasta 4 meses antes de la llegada
function validarLlegada(fechaLlegada) {
    if (!fechaLlegada) return 'Indica la fecha de llegada para apartar el lugar';
    const llegada = new Date(fechaLlegada + 'T00:00:00');
    if (isNaN(llegada)) return 'Fecha de llegada inválida';
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    const limite = new Date(hoy); limite.setMonth(limite.getMonth() + 4);
    if (llegada < hoy) return 'La fecha de llegada no puede ser en el pasado';
    if (llegada > limite) return 'Solo se puede apartar lugar con máximo 4 meses de anticipación';
    return null;
}

// HU-31: un niño dado de baja/expulsado es solo de consulta
function exigirActivo(id, res, urlError, cb) {
    conexion.query('SELECT estado FROM ninos WHERE id = ?', [id], (err, r) => {
        if (err || r.length === 0) return res.redirect('/ninos?error=' + encodeURIComponent('Niño no encontrado'));
        if (r[0].estado !== 'activo') {
            return res.redirect(urlError + '?error=' + encodeURIComponent('El niño está dado de baja/expulsado: solo consulta. Reincorpóralo para modificarlo.'));
        }
        cb();
    });
}

function edadEnMeses(fechaNacimiento) {
    if (!fechaNacimiento) return 0;
    const hoy = new Date();
    const nac = new Date(fechaNacimiento);
    let meses = (hoy.getFullYear() - nac.getFullYear()) * 12;
    meses += hoy.getMonth() - nac.getMonth();
    if (hoy.getDate() < nac.getDate()) meses--;
    return meses;
}

function parseTutoresFromBody(body) {
    const tutores = [];
    const tipos = body.tutor_tipo ? [].concat(body.tutor_tipo) : [];
    const nombres = body.tutor_nombre ? [].concat(body.tutor_nombre) : [];
    const ids = body.tutor_id ? [].concat(body.tutor_id) : [];
    const rols = body.tutor_rol ? [].concat(body.tutor_rol) : [];
    const recogers = body.tutor_puede_recoger ? [].concat(body.tutor_puede_recoger) : [];
    const telefonos = body.tutor_telefono ? [].concat(body.tutor_telefono) : [];
    const curps = body.tutor_curp ? [].concat(body.tutor_curp) : [];
    const usuarios = body.tutor_usuario ? [].concat(body.tutor_usuario) : [];
    const passwords = body.tutor_password ? [].concat(body.tutor_password) : [];

    for (let i = 0; i < tipos.length; i++) {
        const tipo = tipos[i];
        if (!tipo) continue;

        const entry = {
            tipo,
            nombre: nombres[i] || '',
            id: toId(ids[i]),
            rol: rols[i] || 'tutor',
            // Si el formulario es antiguo y no manda el campo, se asume que sí puede recoger
            puedeRecoger: recogers[i] === undefined ? true : (recogers[i] === 'on' || recogers[i] === '1'),
            telefono: telefonos[i] || '',
            curp: curps[i] || '',
            usuario: usuarios[i] || '',
            password: passwords[i] || ''
        };
        if (tipo === 'nuevo' && entry.nombre.trim() && entry.usuario.trim() && entry.password) {
            tutores.push(entry);
        } else if (tipo === 'existente' && entry.id) {
            tutores.push(entry);
        }
    }
    return tutores;
}

function guardarTutoresDeNino(ninoId, tutores, callback) {
    if (tutores.length === 0) return callback(null, []);
    let pendientes = tutores.length;
    let errorFinal = null;
    const vinculados = [];
    const terminar = () => { pendientes--; if (pendientes === 0) callback(errorFinal, vinculados); };

    tutores.forEach(t => {
        const insertarVinculo = (tutorId) => {
            conexion.query('INSERT IGNORE INTO ninos_tutores (nino_id, tutor_id, rol, puede_recoger) VALUES (?, ?, ?, ?)',
                [ninoId, tutorId, t.rol, t.puedeRecoger ? 1 : 0],
                (err) => {
                    if (err && !errorFinal) errorFinal = err;
                    if (!err) vinculados.push({ tutorId: Number(tutorId), rol: t.rol, puedeRecoger: t.puedeRecoger ? 1 : 0 });
                    terminar();
                });
        };

        if (t.tipo === 'nuevo') {
            bcrypt.hash(t.password || 'temporal123', 10).then(hash => {
                conexion.query('INSERT INTO usuarios (name, usuario, password, rol) VALUES (?, ?, ?, ?)',
                    [t.nombre.trim(), t.usuario, hash, 'miembro'],
                    (err, resUser) => {
                        if (err) {
                            if (!errorFinal) errorFinal = err;
                            return terminar();
                        }
                        conexion.query('INSERT INTO tutores (usuario_id, nombre, curp, telefono) VALUES (?, ?, ?, ?)',
                            [resUser.insertId, t.nombre.trim(), t.curp || null, t.telefono || null],
                            (err2, resTutor) => {
                                if (err2) {
                                    if (!errorFinal) errorFinal = err2;
                                    return terminar();
                                }
                                insertarVinculo(resTutor.insertId);
                            });
                    });
            });
        } else {
            insertarVinculo(t.id);
        }
    });
}

exports.listar = (req, res) => {
    const usuario = req.session.usuario;
    const esAdmin = usuario.rol === 'admin';
    const esEncargado = usuario.rol === 'encargado';

    let sqlAulas = `
        SELECT a.*, u.name AS encargado_nombre 
        FROM aulas a 
        LEFT JOIN usuarios u ON u.id = a.encargado_id
    `;
    const paramsAulas = [];
    if (esEncargado) {
        sqlAulas += ' WHERE a.encargado_id = ?';
        paramsAulas.push(usuario.id);
    }
    sqlAulas += ' ORDER BY a.edad_min_meses';

    conexion.query(sqlAulas, paramsAulas, (errAulas, aulas) => {
        if (errAulas) {
            console.error('[ninos.listar] Error al obtener aulas:', errAulas.message);
            aulas = [];
        }

        // Normalizamos el ID del aula a número y preparamos un Map id -> aula
        const aulasNorm = aulas.map(a => ({ ...a, id: toId(a.id), ninos: [] }));
        const mapaAulas = new Map(aulasNorm.map(a => [a.id, a]));

        // Se trae TODO niño que no esté dado de baja/expulsado (incluye estado NULL o vacío).
        // a.id AS aula_existe permite saber si su aula realmente existe.
        const sqlNinos = (conEnfermeria) => `
            SELECT n.*,
                   TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses,
                   a.id AS aula_existe
                   ${conEnfermeria ? ', (SELECT ee.dentro FROM enfermeria_estado ee WHERE ee.nino_id = n.id AND ee.dentro = 1 LIMIT 1) AS en_enfermeria' : ', 0 AS en_enfermeria'}
            FROM ninos n
            LEFT JOIN aulas a ON a.id = n.aula_id
            WHERE n.estado IS NULL OR TRIM(n.estado) = '' OR n.estado = 'activo'
            ORDER BY n.nombre
        `;

        const procesar = (ninos) => {
            const ninosNorm = ninos.map(n => {
                const nino = normalizarNino(n);
                nino.aula_existe = toId(n.aula_existe);
                return nino;
            });

            const sinAula = [];
            ninosNorm.forEach(n => {
                const aula = n.aula_id !== null ? mapaAulas.get(n.aula_id) : null;
                if (aula) {
                    aula.ninos.push(n);
                } else if (!n.aula_existe && !esEncargado) {
                    // No tiene aula, o su aula fue eliminada
                    sinAula.push(n);
                }
                // Si el aula existe pero no está en la lista (encargado viendo otras aulas) no se muestra
            });

            aulasNorm.forEach(aula => {
                aula.total = aula.ninos.length;
                aula.capacidad = 15;
                aula.alerta = aula.total >= 15 ? 'llena' : (aula.total >= 10 ? 'casi_llena' : null);
            });

            const render = (inactivos) => res.render('ninos/lista', {
                aulas: aulasNorm,
                sinAula,
                inactivos,
                esAdmin,
                esEncargado,
                error: req.query.error || null,
                exito: req.query.exito || null
            });
            if (!esAdmin) return render([]);
            conexion.query(`
                SELECT n.id, n.nombre, n.estado, n.motivo_baja, n.fecha_baja, a.nombre AS aula_nombre,
                       (SELECT COUNT(*) FROM ninos_estados e WHERE e.nino_id = n.id AND e.accion = 'baja') AS veces_baja,
                       (SELECT COUNT(*) FROM ninos_estados e WHERE e.nino_id = n.id AND e.accion = 'expulsion') AS veces_expulsion,
                       (SELECT COUNT(*) FROM ninos_estados e WHERE e.nino_id = n.id AND e.accion = 'reincorporacion') AS veces_reincorporacion,
                       TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses
                FROM ninos n LEFT JOIN aulas a ON a.id = n.aula_id
                WHERE n.estado IN ('baja', 'expulsado')
                ORDER BY n.estado, n.nombre`, (errIn, inactivos) => {
                if (errIn) console.error('[ninos.listar] Error al obtener bajas:', errIn.message);
                render(errIn ? [] : inactivos);
            });
        };

        conexion.query(sqlNinos(true), (errNinos, ninos) => {
            if (!errNinos) return procesar(ninos);

            console.error('[ninos.listar] Error al obtener niños:', errNinos.message);
            // Si falla (p.ej. no existe la tabla enfermeria_estado) reintentamos sin ese dato
            conexion.query(sqlNinos(false), (errNinos2, ninos2) => {
                if (errNinos2) {
                    console.error('[ninos.listar] Error al obtener niños (reintento):', errNinos2.message);
                    return procesar([]);
                }
                procesar(ninos2);
            });
        });
    });
};

exports.menuRegistro = (req, res) => { res.render('ninos/menu_registro'); };

exports.mostrarCrearNacido = (req, res) => {
    conexion.query('SELECT id, nombre, edad_min_meses, edad_max_meses FROM aulas ORDER BY edad_min_meses', (err, aulas) => {
        res.render('ninos/form_nacido', { aulas: err ? [] : aulas, error: req.query.error || null });
    });
};

exports.crearNacido = (req, res) => {
    const { nombre, fecha_nacimiento, curp, aula_id, apartar_lugar, fecha_llegada } = req.body;
    const volver = (msg) => res.redirect('/ninos/crear-nacido?error=' + encodeURIComponent(msg));
    if (!nombre || !fecha_nacimiento) return volver('Nombre y fecha son obligatorios');
    const errEdad = validarEdad(fecha_nacimiento);
    if (errEdad) return volver(errEdad);
    const tutoresInput = parseTutoresFromBody(req.body);
    if (tutoresInput.length < 1) return volver('ES OBLIGATORIO registrar al menos 1 tutor');
    if (tutoresInput.length > MAX_TUTORES) return volver(`Máximo ${MAX_TUTORES} tutores por niño`);

    const aulaFinal = toId(aula_id);
    const esReservado = apartar_lugar === 'on' ? 1 : 0;
    let fechaFinReserva = null;
    if (esReservado) {
        if (!aulaFinal) return volver('Para apartar lugar debes elegir un aula');
        const errLlegada = validarLlegada(fecha_llegada);
        if (errLlegada) return volver(errLlegada);
        fechaFinReserva = fecha_llegada;
    }
    const foto = rutaPublica(req.file);

    conexion.query('INSERT INTO ninos (nombre, fecha_nacimiento, curp, aula_id, es_no_nato, foto, reservado, fecha_reserva_fin) VALUES (?, ?, ?, ?, 0, ?, ?, ?)',
        [nombre, fecha_nacimiento, curp || null, aulaFinal, foto, esReservado, fechaFinReserva],
        (err, result) => {
            if (err) { console.error(err); return volver('Error al crear niño'); }
            const ninoId = result.insertId;
            if (esReservado) {
                conexion.query('INSERT INTO apartados (nino_id, aula_id, fecha_inicio, fecha_fin, registrado_por) VALUES (?, ?, CURDATE(), ?, ?)',
                    [ninoId, aulaFinal, fechaFinReserva, req.session.usuario.id],
                    (errAp) => { if (errAp) console.error('[apartados]', errAp.message); });
            }
            registrarEstado(ninoId, 'alta', 'Registro inicial', req.session.usuario.id);
            guardarTutoresDeNino(ninoId, tutoresInput, (err2, vinculados) => {
                vinculados.forEach(v => registrarTutor(ninoId, v.tutorId, v.rol, 'alta', 'Registrado con el niño', req.session.usuario.id));
                revisarAccesoTutores(vinculados.map(v => v.tutorId));
                if (err2) return res.redirect('/ninos/' + ninoId + '?error=' + encodeURIComponent('Niño creado, error al vincular tutores: ' + err2.message));
                res.redirect('/ninos/' + ninoId + '?exito=' + encodeURIComponent('Niño y tutores registrados. Puedes subir sus documentos abajo.'));
            });
        });
};

exports.mostrarCrearNoNato = (req, res) => {
    conexion.query('SELECT id, nombre, edad_min_meses, edad_max_meses FROM aulas ORDER BY edad_min_meses', (err, aulas) => {
        res.render('ninos/form_no_nato', { aulas: err ? [] : aulas, error: req.query.error || null });
    });
};

exports.crearNoNato = (req, res) => {
    const { nombre_madre, curp_madre, nombre_bebe, aula_id, fecha_llegada } = req.body;
    const volver = (msg) => res.redirect('/ninos/crear-no-nato?error=' + encodeURIComponent(msg));
    if (!nombre_madre || !curp_madre) return volver('El nombre y CURP de la madre son obligatorios');
    const nombreFinalBebe = nombre_bebe && nombre_bebe.trim() !== '' ? nombre_bebe : 'Bebé en Gestación';
    const aulaFinal = toId(aula_id);
    let reservado = 0, fechaFin = null;
    if (aulaFinal) {
        const errLlegada = validarLlegada(fecha_llegada);
        if (errLlegada) return volver(errLlegada);
        reservado = 1; fechaFin = fecha_llegada;
    }
    conexion.query(`INSERT INTO ninos (nombre, es_no_nato, nombre_madre, curp_madre, estado, aula_id, reservado, fecha_reserva_fin)
                      VALUES (?, 1, ?, ?, 'activo', ?, ?, ?)`,
        [nombreFinalBebe, nombre_madre, curp_madre, aulaFinal, reservado, fechaFin],
        (err, result) => {
            if (err) { console.error(err); return volver('Error al registrar bebé no nato: ' + err.message); }
            registrarEstado(result.insertId, 'alta', 'Registro como bebé en gestación', req.session.usuario.id);
            if (reservado) {
                conexion.query('INSERT INTO apartados (nino_id, aula_id, fecha_inicio, fecha_fin, registrado_por) VALUES (?, ?, CURDATE(), ?, ?)',
                    [result.insertId, aulaFinal, fechaFin, req.session.usuario.id],
                    (errAp) => { if (errAp) console.error('[apartados]', errAp.message); });
            }
            res.redirect('/ninos?exito=' + encodeURIComponent(reservado ? 'Bebé en gestación registrado con lugar apartado' : 'Bebé en gestación registrado correctamente'));
        });
};

exports.detalle = (req, res) => {
    const id = req.params.id;
    conexion.query(`SELECT n.*, a.nombre AS aula_nombre, TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses FROM ninos n LEFT JOIN aulas a ON a.id = n.aula_id WHERE n.id = ?`, [id], (err, ninos) => {
        if (err || ninos.length === 0) return res.redirect('/ninos?error=' + encodeURIComponent('Niño no encontrado'));
        const nino = normalizarNino(ninos[0]);
        conexion.query(`SELECT t.*, nt.rol, nt.puede_recoger FROM tutores t INNER JOIN ninos_tutores nt ON nt.tutor_id = t.id WHERE nt.nino_id = ? ORDER BY nt.rol, t.nombre`, [id], (err2, tutores) => {
            if (err2) tutores = [];
            conexion.query('SELECT * FROM historial_medico WHERE nino_id = ?', [id], (err3, historial) => {
                const historialMedico = (!err3 && historial.length > 0) ? historial[0] : null;
                conexion.query(`SELECT d.*, u.name AS registrado_nombre FROM llamadas_dif d INNER JOIN usuarios u ON u.id = d.llamada_por WHERE d.nino_id = ? ORDER BY d.fecha_hora DESC`, [id], (err4, llamadasDif) => {
                    if (err4) console.error('[ninos.detalle] DIF:', err4.message);
                    // HU-04: documentos del niño y de sus tutores
                    conexion.query(`SELECT doc.*, t.nombre AS tutor_nombre, u.name AS subido_por_nombre
                                      FROM documentos doc
                                      LEFT JOIN tutores t ON t.id = doc.tutor_id
                                      INNER JOIN usuarios u ON u.id = doc.subido_por
                                      WHERE doc.nino_id = ? ORDER BY doc.fecha DESC`, [id], (err5, documentos) => {
                        if (err5) console.error('[ninos.detalle] documentos:', err5.message);
                        res.render('ninos/detalle', {
                            nino, tutores, historialMedico,
                            llamadasDif: err4 ? [] : llamadasDif,
                            documentos: err5 ? [] : documentos,
                            esAdmin: req.session.usuario.rol === 'admin',
                            error: req.query.error || null, exito: req.query.exito || null
                        });
                    });
                });
            });
        });
    });
};

exports.mostrarEditar = (req, res) => {
    const id = req.params.id;
    conexion.query('SELECT * FROM ninos WHERE id = ?', [id], (err, results) => {
        if (err || results.length === 0) return res.redirect('/ninos?error=' + encodeURIComponent('Niño no encontrado'));
        const nino = results[0];
        if (Number(nino.es_no_nato) === 1) return res.redirect('/ninos?error=' + encodeURIComponent('No puedes editar un bebé no nato desde aquí.'));
        if (nino.estado !== 'activo') return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('El niño está dado de baja/expulsado: solo consulta. Un admin debe reincorporarlo para editarlo.'));
        conexion.query('SELECT id, nombre, edad_min_meses, edad_max_meses FROM aulas ORDER BY edad_min_meses', (err2, aulas) => {
            conexion.query(`SELECT t.*, nt.rol, nt.puede_recoger FROM tutores t INNER JOIN ninos_tutores nt ON nt.tutor_id = t.id WHERE nt.nino_id = ?`, [id], (err3, tutores) => {
                res.render('ninos/form_editar', { nino: nino, aulas: err2 ? [] : aulas, tutoresDelNino: err3 ? [] : tutores, error: req.query.error || null, exito: req.query.exito || null });
            });
        });
    });
};

exports.editar = (req, res) => {
    const id = req.params.id;
    const { nombre, fecha_nacimiento, curp, aula_id } = req.body;
    const volver = (msg) => res.redirect(`/ninos/editar/${id}?error=` + encodeURIComponent(msg));
    if (!nombre || !fecha_nacimiento) return volver('Nombre y fecha son obligatorios');
    const errEdad = validarEdad(fecha_nacimiento);
    if (errEdad) return volver(errEdad);
    const tutoresInput = parseTutoresFromBody(req.body);
    if (tutoresInput.length < 1) return volver('Debe tener al menos 1 tutor vinculado');
    if (tutoresInput.length > MAX_TUTORES) return volver(`Máximo ${MAX_TUTORES} tutores por niño`);
    const aulaFinal = toId(aula_id);
    const foto = rutaPublica(req.file);

    exigirActivo(id, res, '/ninos/' + id, () => {
        const sql = foto
            ? 'UPDATE ninos SET nombre = ?, fecha_nacimiento = ?, curp = ?, aula_id = ?, foto = ? WHERE id = ?'
            : 'UPDATE ninos SET nombre = ?, fecha_nacimiento = ?, curp = ?, aula_id = ? WHERE id = ?';
        const params = foto
            ? [nombre, fecha_nacimiento, curp || null, aulaFinal, foto, id]
            : [nombre, fecha_nacimiento, curp || null, aulaFinal, id];
        conexion.query(sql, params, (err) => {
            if (err) { console.error(err); return volver('Error al actualizar'); }
            conexion.query('SELECT tutor_id, rol, puede_recoger FROM ninos_tutores WHERE nino_id = ?', [id], (errAnt, anteriores) => {
            if (errAnt) return res.redirect(`/ninos/${id}?error=` + encodeURIComponent('Error al leer tutores actuales'));
            conexion.query('DELETE FROM ninos_tutores WHERE nino_id = ?', [id], (err2) => {
                if (err2) return res.redirect(`/ninos/${id}?error=` + encodeURIComponent('Error al actualizar tutores'));
                guardarTutoresDeNino(id, tutoresInput, (err3, nuevos) => {
                    const uid = req.session.usuario.id;
                    const mapaNuevos = new Map(nuevos.map(v => [v.tutorId, v]));
                    const mapaAnt = new Map(anteriores.map(a => [Number(a.tutor_id), a]));
                    // Quitados del niño -> pierden el acceso (si no tienen otros niños)
                    anteriores.forEach(a => {
                        if (!mapaNuevos.has(Number(a.tutor_id))) registrarTutor(id, a.tutor_id, a.rol, 'baja', 'Quitado de los tutores del niño', uid);
                    });
                    nuevos.forEach(v => {
                        const ant = mapaAnt.get(v.tutorId);
                        if (!ant) return registrarTutor(id, v.tutorId, v.rol, 'alta', 'Agregado como tutor', uid);
                        const cambios = [];
                        if (ant.rol !== v.rol) cambios.push(`parentesco: ${ant.rol} → ${v.rol}`);
                        if (Number(ant.puede_recoger) !== v.puedeRecoger) cambios.push(v.puedeRecoger ? 'ahora PUEDE recoger' : 'ya NO puede recoger');
                        if (cambios.length) registrarTutor(id, v.tutorId, v.rol, 'cambio', cambios.join(', '), uid);
                    });
                    revisarAccesoTutores([...mapaAnt.keys(), ...mapaNuevos.keys()]);
                    if (err3) return res.redirect(`/ninos/${id}?error=` + encodeURIComponent('Error guardando tutores: ' + err3.message));
                    res.redirect('/ninos/' + id + '?exito=' + encodeURIComponent('Datos del niño y tutores actualizados'));
                });
            });
            });
        });
    });
};

exports.guardarHistorial = (req, res) => {
    const id = req.params.id;
    const { tipo_sangre, alergias, discapacidades } = req.body;
    exigirActivo(id, res, '/ninos/' + id, () =>
    conexion.query('SELECT id FROM historial_medico WHERE nino_id = ?', [id], (err, results) => {
        if (err) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error'));
        if (results.length > 0) {
            conexion.query('UPDATE historial_medico SET tipo_sangre = ?, alergias = ?, discapacidades = ? WHERE nino_id = ?',
                [tipo_sangre || null, alergias || null, discapacidades || null, id],
                (err2) => { if (err2) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error al guardar')); res.redirect('/ninos/' + id + '?exito=' + encodeURIComponent('Historial médico actualizado')); });
        } else {
            conexion.query('INSERT INTO historial_medico (nino_id, tipo_sangre, alergias, discapacidades) VALUES (?, ?, ?, ?)',
                [id, tipo_sangre || null, alergias || null, discapacidades || null],
                (err2) => { if (err2) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error al guardar')); res.redirect('/ninos/' + id + '?exito=' + encodeURIComponent('Historial médico registrado')); });
        }
    }));
};

exports.darDeBaja = (req, res) => {
    const id = req.params.id;
    const { motivo } = req.body;
    conexion.query("UPDATE ninos SET estado = 'baja', motivo_baja = ?, fecha_baja = NOW() WHERE id = ? AND estado = 'activo'", [motivo || null, id], (err, r) => {
        if (err) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error'));
        if (r.affectedRows === 0) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('El niño no está activo'));
        conexion.query('UPDATE enfermeria_estado SET dentro = 0, salio_en = NOW() WHERE nino_id = ? AND dentro = 1', [id], () => {});
        registrarEstado(id, 'baja', motivo, req.session.usuario.id);
        res.redirect('/ninos?exito=' + encodeURIComponent('Niño dado de baja'));
    });
};

exports.expulsar = (req, res) => {
    const id = req.params.id;
    const { motivo } = req.body;
    if (!motivo) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Debes indicar el motivo'));
    conexion.query("UPDATE ninos SET estado = 'expulsado', motivo_baja = ?, fecha_baja = NOW() WHERE id = ? AND estado = 'activo'", [motivo, id], (err, r) => {
        if (err) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error'));
        if (r.affectedRows === 0) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('El niño no está activo'));
        conexion.query('UPDATE enfermeria_estado SET dentro = 0, salio_en = NOW() WHERE nino_id = ? AND dentro = 1', [id], () => {});
        registrarEstado(id, 'expulsion', motivo, req.session.usuario.id);
        res.redirect('/ninos?exito=' + encodeURIComponent('Niño expulsado'));
    });
};

// Admin: regresar a un niño dado de baja / expulsado a estado activo
exports.reincorporar = (req, res) => {
    const id = req.params.id;
    conexion.query('SELECT id, estado, aula_id FROM ninos WHERE id = ?', [id], (err, r) => {
        if (err || r.length === 0) return res.redirect('/ninos?error=' + encodeURIComponent('Niño no encontrado'));
        if (r[0].estado === 'activo') return res.redirect('/ninos?error=' + encodeURIComponent('El niño ya está activo'));
        const aulaId = r[0].aula_id;
        const activar = (aulaFinal, aviso) => {
            conexion.query("UPDATE ninos SET estado = 'activo', motivo_baja = NULL, fecha_baja = NULL, aula_id = ? WHERE id = ?", [aulaFinal, id], (err2) => {
                if (err2) { console.error(err2); return res.redirect('/ninos?error=' + encodeURIComponent('Error al reincorporar')); }
                registrarEstado(id, 'reincorporacion', aviso || null, req.session.usuario.id);
                res.redirect('/ninos/editar/' + id + '?exito=' + encodeURIComponent('Niño reincorporado. ' + aviso + 'Ya puedes editar su información.'));
            });
        };
        if (!aulaId) return activar(null, '');
        // Si su aula anterior ya está llena, se reincorpora sin aula
        conexion.query("SELECT COUNT(*) AS total FROM ninos WHERE aula_id = ? AND estado = 'activo'", [aulaId], (err3, c) => {
            if (!err3 && c[0].total >= 15) return activar(null, 'Su aula anterior está llena, quedó sin aula asignada. ');
            activar(aulaId, '');
        });
    });
};

// HU-04: subir documento (CURP, INE, acta...) del niño o de uno de sus tutores
exports.subirDocumento = (req, res) => {
    const id = req.params.id;
    const { tipo, tutor_id } = req.body;
    if (!req.file) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Selecciona un archivo'));
    if (!tipo) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Indica el tipo de documento'));
    exigirActivo(id, res, '/ninos/' + id, () => {
        conexion.query('INSERT INTO documentos (nino_id, tutor_id, tipo, archivo, nombre_original, subido_por) VALUES (?, ?, ?, ?, ?, ?)',
            [id, toId(tutor_id), tipo, rutaPublica(req.file), req.file.originalname, req.session.usuario.id],
            (err) => {
                if (err) { console.error(err); return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error al guardar documento')); }
                res.redirect('/ninos/' + id + '?exito=' + encodeURIComponent('Documento subido'));
            });
    });
};

exports.eliminarDocumento = (req, res) => {
    const { id, docId } = req.params;
    exigirActivo(id, res, '/ninos/' + id, () => {
        conexion.query('DELETE FROM documentos WHERE id = ? AND nino_id = ?', [docId, id], (err) => {
            if (err) return res.redirect('/ninos/' + id + '?error=' + encodeURIComponent('Error al eliminar documento'));
            res.redirect('/ninos/' + id + '?exito=' + encodeURIComponent('Documento eliminado'));
        });
    });
};

exports.buscarApi = (req, res) => {
    const q = req.query.q || '';
    if (q.length < 2) return res.json([]);
    const fa = filtroAula(req.session.usuario);
    const sql = `SELECT n.id, n.nombre, n.es_no_nato, TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad FROM ninos n WHERE (n.nombre LIKE ? OR n.id = ?) AND n.estado = 'activo' ${fa.sql} LIMIT 10`;
    conexion.query(sql, ['%' + q + '%', isNaN(q) ? 0 : q, ...fa.params], (err, results) => { if (err) return res.json([]); res.json(results); });
};

exports.registrarLlamadaDif = (req, res) => {
    const ninoId = req.params.id;
    const { motivo, descripcion } = req.body;
    
    if (!motivo) {
        return res.redirect(`/ninos/${ninoId}?error=` + encodeURIComponent('Debes indicar el motivo de la llamada al DIF'));
    }
    
    exigirActivo(ninoId, res, '/ninos/' + ninoId, () =>
    conexion.query(
        'INSERT INTO llamadas_dif (nino_id, llamada_por, motivo, descripcion) VALUES (?, ?, ?, ?)',
        [ninoId, req.session.usuario.id, motivo, descripcion || null],
        (err) => {
            if (err) {
                console.error("Error al registrar DIF:", err);
                return res.redirect(`/ninos/${ninoId}?error=` + encodeURIComponent('Error al registrar llamada al DIF'));
            }
            res.redirect(`/ninos/${ninoId}?exito=` + encodeURIComponent('Llamada al DIF registrada correctamente'));
        }
    ));
};

exports.verHistorialCompleto = (req, res) => {
    const ninoId = req.params.id;
    const usuario = req.session.usuario;
    if (usuario.rol === 'miembro') {
        // Un padre/tutor solo puede ver a sus propios niños
        conexion.query(`SELECT 1 FROM ninos_tutores nt INNER JOIN tutores t ON t.id = nt.tutor_id
                                 WHERE nt.nino_id = ? AND t.usuario_id = ?`, [ninoId, usuario.id], (errM, r) => {
            if (errM || r.length === 0) return res.redirect('/mis-ninos?error=' + encodeURIComponent('No tienes acceso a este niño'));
            cargarHistorialCompleto(req, res, ninoId, true);
        });
        return;
    }
    cargarHistorialCompleto(req, res, ninoId, false);
};

function cargarHistorialCompleto(req, res, ninoId, esMiembro) {
    conexion.query('SELECT n.*, a.nombre AS aula_nombre, TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses FROM ninos n LEFT JOIN aulas a ON a.id = n.aula_id WHERE n.id = ?', [ninoId], (err, ninos) => {
        if (err || ninos.length === 0) return res.redirect('/ninos?error=' + encodeURIComponent('Niño no encontrado'));
        const nino = ninos[0];
        const consultas = {
            tutores: 'SELECT t.*, nt.rol, nt.puede_recoger FROM tutores t INNER JOIN ninos_tutores nt ON nt.tutor_id = t.id WHERE nt.nino_id = ?',
            historial: 'SELECT * FROM historial_medico WHERE nino_id = ?',
            observaciones: 'SELECT o.*, u.name AS encargado_nombre FROM observaciones o INNER JOIN usuarios u ON u.id = o.encargado_id WHERE o.nino_id = ? ORDER BY o.fecha DESC',
            comedor: 'SELECT c.*, u.name AS registrado_nombre FROM comedor c INNER JOIN usuarios u ON u.id = c.registrado_por WHERE c.nino_id = ? ORDER BY c.fecha DESC',
            registros: 'SELECT r.*, t.nombre AS tutor_nombre FROM registros_entrada r INNER JOIN tutores t ON t.id = r.tutor_id WHERE r.nino_id = ? ORDER BY r.fecha_hora DESC',
            enfermeria: 'SELECT v.*, u.name AS responsable_nombre FROM enfermeria_visitas v INNER JOIN usuarios u ON u.id = v.responsable_id WHERE v.nino_id = ? ORDER BY v.fecha_hora DESC',
            actividades: 'SELECT ad.*, ac.nombre AS actividad_nombre, ar.fecha_hora FROM actividades_detalle ad INNER JOIN actividades_registro ar ON ar.id = ad.registro_id INNER JOIN actividades_catalogo ac ON ac.id = ar.actividad_catalogo_id WHERE ad.nino_id = ? ORDER BY ar.fecha_hora DESC',
            pagos: 'SELECT * FROM pagos WHERE nino_id = ? ORDER BY mes DESC',
            dif: 'SELECT d.*, u.name AS registrado_nombre FROM llamadas_dif d INNER JOIN usuarios u ON u.id = d.llamada_por WHERE d.nino_id = ? ORDER BY d.fecha_hora DESC',
            incidencias: 'SELECT i.*, u.name AS responsable_nombre FROM incidencias i INNER JOIN usuarios u ON u.id = i.responsable_id WHERE i.nino_id = ? ORDER BY i.fecha_hora DESC',
            mediciones: 'SELECT * FROM mediciones WHERE nino_id = ? ORDER BY fecha DESC',
            tutoresHistorial: 'SELECT th.*, t.nombre AS tutor_nombre, u.name AS registrado_nombre FROM tutores_historial th INNER JOIN tutores t ON t.id = th.tutor_id LEFT JOIN usuarios u ON u.id = th.registrado_por WHERE th.nino_id = ? ORDER BY th.fecha DESC, th.id DESC',
            estados: 'SELECT e.*, u.name AS registrado_nombre FROM ninos_estados e LEFT JOIN usuarios u ON u.id = e.registrado_por WHERE e.nino_id = ? ORDER BY (e.fecha IS NULL), e.fecha, e.id'
        };
        const resultados = {};
        let pendientes = Object.keys(consultas).length;
        Object.keys(consultas).forEach(key => {
            conexion.query(consultas[key], [ninoId], (errQ, rows) => {
                if (errQ) console.error('[historial] ' + key + ':', errQ.message);
                resultados[key] = errQ ? [] : rows;
                pendientes--;
                if (pendientes === 0) {
                    res.render('ninos/historial', { nino: normalizarNino(nino), esMiembro, esAdmin: req.session.usuario.rol === 'admin', incidencias: resultados.incidencias, mediciones: resultados.mediciones, tutoresHistorial: resultados.tutoresHistorial, estados: resultados.estados, tutores: resultados.tutores, historialMedico: resultados.historial.length > 0 ? resultados.historial[0] : null, observaciones: resultados.observaciones, comedor: resultados.comedor, registros: resultados.registros, enfermeria: resultados.enfermeria, actividades: resultados.actividades, pagos: resultados.pagos, dif: resultados.dif });
                }
            });
        });
    });
}
