const conexion = require('../database/db');

// Listar todas las incidencias de empleados
exports.listarIncidencias = (req, res) => {
    const sql = `
        SELECT ie.*, u.name AS empleado_nombre, u.rol AS empleado_rol, r.name AS registrador_nombre
        FROM incidencias_empleados ie
        INNER JOIN usuarios u ON u.id = ie.empleado_id
        INNER JOIN usuarios r ON r.id = ie.registrado_por
        ORDER BY ie.fecha_hora DESC
    `;
    conexion.query(sql, (err, incidencias) => {
        if (err) {
            console.error(err);
            return res.render('empleados/incidencias_lista', { incidencias: [], error: 'Error al cargar', exito: null });
        }
        res.render('empleados/incidencias_lista', {
            incidencias,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

// Mostrar formulario de nueva incidencia
exports.mostrarCrearIncidencia = (req, res) => {
    // Traemos a todos los empleados (admin, encargados, enfermeros, registro) menos a los miembros
    conexion.query("SELECT id, name, rol FROM usuarios WHERE rol != 'miembro' AND activo = 1 ORDER BY name", (err, empleados) => {
        res.render('empleados/incidencias_form', {
            empleados: err ? [] : empleados,
            error: req.query.error || null
        });
    });
};

// Guardar incidencia
exports.crearIncidencia = (req, res) => {
    const { empleado_id, tipo, descripcion } = req.body;

    if (!empleado_id || !tipo) {
        return res.redirect('/empleados/incidencias/crear?error=' + encodeURIComponent('Empleado y tipo son obligatorios'));
    }

    conexion.query(
        'INSERT INTO incidencias_empleados (empleado_id, tipo, descripcion, registrado_por) VALUES (?, ?, ?, ?)',
        [empleado_id, tipo, descripcion || null, req.session.usuario.id],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect('/empleados/incidencias/crear?error=' + encodeURIComponent('Error al guardar'));
            }
            res.redirect('/empleados/incidencias?exito=' + encodeURIComponent('Incidencia de empleado registrada'));
        }
    );
};