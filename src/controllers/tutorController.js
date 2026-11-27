const bcrypt = require('bcryptjs');
const conexion = require('../database/db');
const { rutaPublica } = require('../middlewares/upload');

exports.listar = (req, res) => {
    conexion.query(`
        SELECT t.*, u.usuario AS usuario_login
        FROM tutores t
        LEFT JOIN usuarios u ON u.id = t.usuario_id
        ORDER BY t.nombre
    `, (err, tutores) => {
        if (err) {
            console.error(err);
            return res.render('tutores/lista', { tutores: [], error: 'Error', exito: null });
        }
        res.render('tutores/lista', {
            tutores,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.mostrarCrear = (req, res) => {
    res.render('tutores/form', { tutor: null, error: req.query.error || null });
};

exports.crear = (req, res) => {
    const { nombre, curp, telefono, direccion, usuario, password } = req.body;

    if (!nombre || !usuario || !password) {
        return res.redirect('/tutores/crear?error=' + encodeURIComponent('Nombre, usuario y contraseña son obligatorios'));
    }
    if (password.length < 6) {
        return res.redirect('/tutores/crear?error=' + encodeURIComponent('La contraseña debe tener al menos 6 caracteres'));
    }

    conexion.query('SELECT id FROM usuarios WHERE usuario = ?', [usuario], async (err, results) => {
        if (err) return res.redirect('/tutores/crear?error=' + encodeURIComponent('Error'));
        if (results.length > 0) {
            return res.redirect('/tutores/crear?error=' + encodeURIComponent('Ese usuario ya existe'));
        }

        const hash = await bcrypt.hash(password, 10);

        conexion.query(
            'INSERT INTO usuarios (name, usuario, password, rol) VALUES (?, ?, ?, ?)',
            [nombre, usuario, hash, 'miembro'],
            (err2, result) => {
                if (err2) {
                    console.error(err2);
                    return res.redirect('/tutores/crear?error=' + encodeURIComponent('Error al crear usuario'));
                }
                conexion.query(
                    'INSERT INTO tutores (usuario_id, nombre, curp, telefono, direccion, foto) VALUES (?, ?, ?, ?, ?, ?)',
                    [result.insertId, nombre, curp || null, telefono || null, direccion || null, rutaPublica(req.file)],
                    (err3) => {
                        if (err3) {
                            console.error(err3);
                            return res.redirect('/tutores/crear?error=' + encodeURIComponent('Error al crear tutor'));
                        }
                        res.redirect('/tutores?exito=' + encodeURIComponent('Tutor registrado. Usuario: ' + usuario));
                    }
                );
            }
        );
    });
};

exports.mostrarEditar = (req, res) => {
    conexion.query(`
        SELECT t.*, u.usuario AS usuario_login
        FROM tutores t LEFT JOIN usuarios u ON u.id = t.usuario_id
        WHERE t.id = ?
    `, [req.params.id], (err, results) => {
        if (err || results.length === 0) {
            return res.redirect('/tutores?error=' + encodeURIComponent('Tutor no encontrado'));
        }
        res.render('tutores/form', {
            tutor: results[0],
            error: req.query.error || null
        });
    });
};

exports.editar = (req, res) => {
    const id = req.params.id;
    const { nombre, curp, telefono, direccion } = req.body;
    const foto = rutaPublica(req.file);
    conexion.query(
        foto ? 'UPDATE tutores SET nombre = ?, curp = ?, telefono = ?, direccion = ?, foto = ? WHERE id = ?'
             : 'UPDATE tutores SET nombre = ?, curp = ?, telefono = ?, direccion = ? WHERE id = ?',
        foto ? [nombre, curp || null, telefono || null, direccion || null, foto, id]
             : [nombre, curp || null, telefono || null, direccion || null, id],
        (err) => {
            if (err) {
                console.error(err);
                return res.redirect(`/tutores/editar/${id}?error=` + encodeURIComponent('Error'));
            }
            res.redirect('/tutores?exito=' + encodeURIComponent('Tutor actualizado'));
        }
    );
};

exports.eliminar = (req, res) => {
    const id = req.params.id;
    conexion.query('SELECT COUNT(*) AS total FROM ninos_tutores WHERE tutor_id = ?', [id], (err, results) => {
        if (err) return res.redirect('/tutores?error=' + encodeURIComponent('Error'));
        if (results[0].total > 0) {
            return res.redirect('/tutores?error=' + encodeURIComponent('Tutor vinculado a niños'));
        }
        conexion.query('SELECT usuario_id FROM tutores WHERE id = ?', [id], (err2, r2) => {
            const uid = r2 && r2[0] ? r2[0].usuario_id : null;
            conexion.query('DELETE FROM tutores WHERE id = ?', [id], (err3) => {
                if (err3) return res.redirect('/tutores?error=' + encodeURIComponent('Error'));
                if (uid) {
                    conexion.query('UPDATE usuarios SET activo = 0 WHERE id = ?', [uid], () => {
                        res.redirect('/tutores?exito=' + encodeURIComponent('Tutor eliminado y usuario desactivado'));
                    });
                } else {
                    res.redirect('/tutores?exito=' + encodeURIComponent('Tutor eliminado'));
                }
            });
        });
    });
};

exports.buscarApi = (req, res) => {
    const q = req.query.q || '';
    const excluir = req.query.excluir ? req.query.excluir.split(',').map(n => parseInt(n)).filter(Boolean) : [];

    let sql = 'SELECT id, nombre, curp, telefono FROM tutores WHERE nombre LIKE ?';
    const params = ['%' + q + '%'];
    if (excluir.length > 0) {
        sql += ' AND id NOT IN (' + excluir.map(() => '?').join(',') + ')';
        params.push(...excluir);
    }
    sql += ' ORDER BY nombre LIMIT 20';

    conexion.query(sql, params, (err, results) => {
        if (err) return res.json([]);
        res.json(results);
    });
};

exports.crearApi = (req, res) => {
    const { nombre, telefono, curp, usuario, password } = req.body;
    if (!nombre || !usuario || !password) {
        return res.status(400).json({ error: 'Nombre, usuario y contraseña obligatorios' });
    }
    if (password.length < 6) {
        return res.status(400).json({ error: 'Contraseña mínimo 6 caracteres' });
    }
    conexion.query('SELECT id FROM usuarios WHERE usuario = ?', [usuario], async (err, results) => {
        if (err) return res.status(500).json({ error: 'Error' });
        if (results.length > 0) return res.status(400).json({ error: 'Ese usuario ya existe' });

        const hash = await bcrypt.hash(password, 10);
        conexion.query(
            'INSERT INTO usuarios (name, usuario, password, rol) VALUES (?, ?, ?, ?)',
            [nombre, usuario, hash, 'miembro'],
            (err2, result) => {
                if (err2) return res.status(500).json({ error: 'Error al crear usuario' });
                conexion.query(
                    'INSERT INTO tutores (usuario_id, nombre, curp, telefono) VALUES (?, ?, ?, ?)',
                    [result.insertId, nombre, curp || null, telefono || null],
                    (err3, result2) => {
                        if (err3) return res.status(500).json({ error: 'Error al crear tutor' });
                        res.json({ id: result2.insertId, nombre, curp, telefono });
                    }
                );
            }
        );
    });
};