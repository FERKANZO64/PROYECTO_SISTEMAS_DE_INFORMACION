const conexion = require('../database/db');
const { filtroAula } = require('../middlewares/accesoNino');
const { rutaPublica } = require('../middlewares/upload');

exports.index = (req, res) => {
    const fa = filtroAula(req.session.usuario); // encargado: solo sus aulas
    const sql = `
        SELECT n.id, n.nombre, a.nombre AS aula_nombre,
               TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses,
               (SELECT tipo FROM registros_entrada
                WHERE nino_id = n.id AND DATE(fecha_hora) = CURDATE()
                ORDER BY fecha_hora DESC LIMIT 1) AS ultimo_tipo
        FROM ninos n
        LEFT JOIN aulas a ON a.id = n.aula_id
        WHERE n.estado = 'activo' ${fa.sql}
        ORDER BY n.nombre
    `;
    conexion.query(sql, fa.params, (err, ninos) => {
        if (err) {
            return res.render('registros/index', { ninos: [], error: 'Error al obtener niños', exito: null, hoy: new Date() });
        }
        res.render('registros/index', {
            ninos,
            error: req.query.error || null,
            exito: req.query.exito || null,
            hoy: new Date()
        });
    });
};

exports.mostrarForm = (req, res) => {
    const ninoId = req.params.id;
    const tipo = req.params.tipo;

    if (tipo !== 'entrada' && tipo !== 'salida') {
        return res.redirect('/registros?error=' + encodeURIComponent('Tipo inválido'));
    }

    conexion.query(`
        SELECT n.*, a.nombre AS aula_nombre,
               TIMESTAMPDIFF(MONTH, n.fecha_nacimiento, CURDATE()) AS edad_meses
        FROM ninos n LEFT JOIN aulas a ON a.id = n.aula_id
        WHERE n.id = ? AND n.estado = 'activo'
    `, [ninoId], (err, ninos) => {
        if (err || ninos.length === 0) {
            return res.redirect('/registros?error=' + encodeURIComponent('Niño no encontrado o inactivo'));
        }

        const nino = ninos[0];

        conexion.query(`
            SELECT tipo FROM registros_entrada 
            WHERE nino_id = ? AND DATE(fecha_hora) = CURDATE() 
            ORDER BY fecha_hora DESC LIMIT 1
        `, [ninoId], (err2, ultimo) => {
            const ultimoTipo = (err2 || ultimo.length === 0) ? null : ultimo[0].tipo;

            if (tipo === 'entrada' && ultimoTipo === 'entrada') {
                return res.redirect('/registros?error=' + encodeURIComponent('El niño ya está DENTRO.'));
            }
            if (tipo === 'salida' && (ultimoTipo === 'salida' || ultimoTipo === null)) {
                return res.redirect('/registros?error=' + encodeURIComponent('El niño NO está dentro.'));
            }

            let materiales = [];
            const sqlMateriales = `
                SELECT m.id, m.nombre 
                FROM material_nino mn
                INNER JOIN materiales_catalogo m ON m.id = mn.material_id
                WHERE mn.nino_id = ? AND mn.solicitado = 1
            `;

            const cargarTutores = () => {
                conexion.query(`
                    SELECT t.*, nt.rol, nt.puede_recoger
                    FROM tutores t
                    INNER JOIN ninos_tutores nt ON nt.tutor_id = t.id
                    WHERE nt.nino_id = ? AND nt.puede_recoger = 1
                    ORDER BY nt.rol, t.nombre
                `, [ninoId], (err3, tutores) => {
                    if (err3 || tutores.length === 0) {
                        return res.redirect('/registros?error=' + encodeURIComponent('Este niño no tiene tutores autorizados'));
                    }
                    res.render('registros/form', {
                        nino, tutores, tipo, materiales,
                        error: req.query.error || null
                    });
                });
            };

            if (tipo === 'entrada') {
                conexion.query(sqlMateriales, [ninoId], (errMat, mats) => {
                    if (!errMat && mats) materiales = mats;
                    cargarTutores();
                });
            } else {
                cargarTutores();
            }
        });
    });
};

exports.guardar = (req, res) => {
    const ninoId = req.params.id;
    const tipo = req.params.tipo;

    if (tipo !== 'entrada' && tipo !== 'salida') {
        return res.redirect('/registros?error=' + encodeURIComponent('Tipo inválido'));
    }

    const { tutor_id, enfermo, trajo_medicina, observaciones, documento_curp_nino, documento_curp_tutor, documento_ine_tutor, materiales_traidos, lesion } = req.body;
    const LESIONES = ['ninguna', 'lesion', 'moreton', 'raspon', 'otro'];
    const lesionFinal = LESIONES.includes(lesion) && lesion !== 'ninguna' ? lesion : null;
    const fotoLesion = rutaPublica(req.file);

    if (!tutor_id) {
        return res.redirect(`/registros/${ninoId}/${tipo}?error=` + encodeURIComponent('Debes marcar quién entrega o recoge'));
    }

    conexion.query('SELECT id FROM ninos_tutores WHERE nino_id = ? AND tutor_id = ? AND puede_recoger = 1', [ninoId, tutor_id], (err, results) => {
        if (err || results.length === 0) {
            return res.redirect(`/registros/${ninoId}/${tipo}?error=` + encodeURIComponent('Ese tutor no está autorizado'));
        }

        const estaEnfermo = enfermo === 'on' ? 1 : 0;
        const trajoMed = trajo_medicina === 'on' ? 1 : 0;

        if (tipo === 'entrada' && estaEnfermo && !trajoMed) {
            return res.redirect(`/registros/${ninoId}/entrada?error=` + encodeURIComponent('Llegó enfermo sin medicina. NO se puede recibir.'));
        }

        const validarMateriales = (callback) => {
            if (tipo !== 'entrada') return callback(true);
            conexion.query(`SELECT m.id FROM material_nino mn INNER JOIN materiales_catalogo m ON m.id = mn.material_id WHERE mn.nino_id = ? AND mn.solicitado = 1`, [ninoId], (errMats, matsRequeridos) => {
                if (errMats || matsRequeridos.length === 0) return callback(true);
                const traidos = materiales_traidos ? [].concat(materiales_traidos) : [];
                for (let m of matsRequeridos) {
                    if (!traidos.includes(String(m.id))) return callback(false);
                }
                callback(true);
            });
        };

        validarMateriales((materialesOk) => {
            if (!materialesOk) {
                return res.redirect(`/registros/${ninoId}/entrada?error=` + encodeURIComponent('Faltan materiales. NO se puede ACEPTAR la ENTRADA si no trajo los MATERIALES NECESARIOS.'));
            }

            const docs = [];
            if (documento_curp_nino === 'on') docs.push('CURP niño');
            if (documento_curp_tutor === 'on') docs.push('CURP tutor');
            if (documento_ine_tutor === 'on') docs.push('INE tutor');
            const obsFinal = [observaciones || '', docs.length > 0 ? 'Docs: ' + docs.join(', ') : ''].filter(Boolean).join(' | ') || null;

            conexion.query(`INSERT INTO registros_entrada (nino_id, tutor_id, tipo, enfermo, trajo_medicina, observaciones, lesion, foto_lesion, fecha_hora) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NOW())`, [ninoId, tutor_id, tipo, estaEnfermo, trajoMed, obsFinal, lesionFinal, fotoLesion], (err2) => {
                if (err2) {
                    console.error(err2);
                    return res.redirect(`/registros/${ninoId}/${tipo}?error=` + encodeURIComponent('Error al guardar'));
                }
                
                // LA CORRECCION: Si es entrada y hay materiales traidos, los desmarcamos de "solicitado"
                if (tipo === 'entrada' && materiales_traidos) {
                    const traidos = [].concat(materiales_traidos);
                    if (traidos.length > 0) {
                        conexion.query(`UPDATE material_nino SET solicitado = 0, trajo = 1 WHERE nino_id = ? AND material_id IN (?)`, [ninoId, traidos], () => {});
                    }
                }

                res.redirect('/registros?exito=' + encodeURIComponent(`${tipo === 'entrada' ? 'Entrada' : 'Salida'} registrada`));
            });
        });
    });
};

exports.historialNino = (req, res) => {
    const ninoId = req.params.id;
    const userId = req.session.usuario.id;
    const rol = req.session.usuario.rol;

    const consultar = () => {
        conexion.query(`
            SELECT re.*, t.nombre AS tutor_nombre, nt.rol AS tutor_rol
            FROM registros_entrada re
            INNER JOIN tutores t ON t.id = re.tutor_id
            LEFT JOIN ninos_tutores nt ON nt.nino_id = re.nino_id AND nt.tutor_id = re.tutor_id
            WHERE re.nino_id = ?
            ORDER BY re.fecha_hora DESC LIMIT 100
        `, [ninoId], (err, registros) => {
            if (err) registros = [];
            res.render('registros/historial', { registros, ninoId, error: req.query.error || null, exito: req.query.exito || null });
        });
    };

    if (rol === 'miembro') {
        conexion.query('SELECT id FROM tutores WHERE usuario_id = ?', [userId], (err, tr) => {
            if (err || tr.length === 0) return res.redirect('/mis-ninos?error=' + encodeURIComponent('Sin permiso'));
            conexion.query('SELECT id FROM ninos_tutores WHERE nino_id = ? AND tutor_id = ?', [ninoId, tr[0].id], (err2, v) => {
                if (err2 || v.length === 0) return res.redirect('/mis-ninos?error=' + encodeURIComponent('No tienes acceso a este niño'));
                consultar();
            });
        });
    } else {
        consultar();
    }
};