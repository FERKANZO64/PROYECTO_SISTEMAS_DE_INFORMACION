const bcrypt = require('bcryptjs');
const conexion = require('../database/db');

exports.listar = (req, res) => {
    const esAdmin = req.session.usuario.rol === 'admin';
    const sql = esAdmin
        ? 'SELECT id, name, usuario, email, rol, activo FROM usuarios ORDER BY rol, usuario'
        : 'SELECT id, name, usuario, email, rol, activo FROM usuarios WHERE id = ?';
    const params = esAdmin ? [] : [req.session.usuario.id];

    conexion.query(sql, params, (err, results) => {
        if (err) {
            console.error(err);
            return res.render('usuarios', {
                usuarios: [], usuarioActual: req.session.usuario, esAdmin,
                error: 'Error al obtener usuarios', exito: null
            });
        }
        res.render('usuarios', {
            usuarios: results,
            usuarioActual: req.session.usuario,
            esAdmin,
            error: req.query.error || null,
            exito: req.query.exito || null
        });
    });
};

exports.mostrarCrear = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/usuarios?error=' + encodeURIComponent('Solo el admin puede crear usuarios'));
    }
    res.render('usuarios/crear', { error: req.query.error || null });
};

exports.crear = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/usuarios?error=' + encodeURIComponent('Solo el admin puede crear usuarios'));
    }

    const { name, usuario, email, password, rol } = req.body;

    if (!name || !usuario || !password || !rol) {
        return res.redirect('/usuarios/crear?error=' + encodeURIComponent('Nombre, usuario, contraseña y rol son obligatorios'));
    }
    if (password.length < 6) {
        return res.redirect('/usuarios/crear?error=' + encodeURIComponent('La contraseña debe tener al menos 6 caracteres'));
    }

    conexion.query('SELECT * FROM usuarios WHERE usuario = ?', [usuario], async (err, results) => {
        if (err) return res.redirect('/usuarios/crear?error=' + encodeURIComponent('Error'));
        if (results.length > 0) {
            return res.redirect('/usuarios/crear?error=' + encodeURIComponent('Ese nombre de usuario ya existe'));
        }

        const hash = await bcrypt.hash(password, 10);

        conexion.query(
            'INSERT INTO usuarios (name, usuario, email, password, rol) VALUES (?, ?, ?, ?, ?)',
            [name, usuario, email || null, hash, rol],
            (err2) => {
                if (err2) {
                    console.error(err2);
                    return res.redirect('/usuarios/crear?error=' + encodeURIComponent('Error al crear usuario'));
                }
                res.redirect('/usuarios?exito=' + encodeURIComponent('Usuario creado'));
            }
        );
    });
};

exports.mostrarEditar = (req, res) => {
    const id = req.params.id;
    const esAdmin = req.session.usuario.rol === 'admin';

    if (!esAdmin && parseInt(id) !== req.session.usuario.id) {
        return res.redirect('/usuarios?error=' + encodeURIComponent('Solo puedes editar tu perfil'));
    }

    conexion.query('SELECT id, name, usuario, email, rol, activo FROM usuarios WHERE id = ?', [id], (err, results) => {
        if (err || results.length === 0) {
            return res.redirect('/usuarios?error=' + encodeURIComponent('Usuario no encontrado'));
        }
        res.render('editarUsuario', {
            usuario: results[0],
            usuarioActual: req.session.usuario,
            esAdmin,
            error: req.query.error || null
        });
    });
};

exports.editar = (req, res) => {
    const id = req.params.id;
    const { name, usuario, email, password, rol, activo } = req.body;
    const esAdmin = req.session.usuario.rol === 'admin';

    if (!esAdmin && parseInt(id) !== req.session.usuario.id) {
        return res.redirect('/usuarios?error=' + encodeURIComponent('Sin permiso'));
    }
    if (!name || !usuario) {
        return res.redirect(`/usuarios/editar/${id}?error=` + encodeURIComponent('Nombre y usuario obligatorios'));
    }

    conexion.query('SELECT id FROM usuarios WHERE usuario = ? AND id != ?', [usuario, id], async (err, results) => {
        if (err) return res.redirect(`/usuarios/editar/${id}?error=` + encodeURIComponent('Error'));
        if (results.length > 0) {
            return res.redirect(`/usuarios/editar/${id}?error=` + encodeURIComponent('Ese usuario ya existe'));
        }

        let sql = 'UPDATE usuarios SET name = ?, usuario = ?, email = ?';
        const params = [name, usuario, email || null];

        if (password && password.length >= 6) {
            const hash = await bcrypt.hash(password, 10);
            sql += ', password = ?';
            params.push(hash);
        }
        if (esAdmin) {
            if (rol) { sql += ', rol = ?'; params.push(rol); }
            if (activo !== undefined) { sql += ', activo = ?'; params.push(activo === 'on' ? 1 : 0); }
        }
        sql += ' WHERE id = ?';
        params.push(id);

        conexion.query(sql, params, (err2) => {
            if (err2) {
                console.error(err2);
                return res.redirect(`/usuarios/editar/${id}?error=` + encodeURIComponent('Error al actualizar'));
            }
            if (parseInt(id) === req.session.usuario.id) {
                req.session.usuario.name = name;
                req.session.usuario.usuario = usuario;
                req.session.usuario.email = email;
            }
            res.redirect('/usuarios?exito=' + encodeURIComponent('Usuario actualizado'));
        });
    });
};

exports.eliminar = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/usuarios?error=' + encodeURIComponent('Solo admin'));
    }
    const id = req.params.id;
    if (parseInt(id) === req.session.usuario.id) {
        return res.redirect('/usuarios?error=' + encodeURIComponent('No puedes eliminarte a ti mismo'));
    }
    conexion.query('DELETE FROM usuarios WHERE id = ?', [id], (err) => {
        if (err) return res.redirect('/usuarios?error=' + encodeURIComponent('Error al eliminar'));
        res.redirect('/usuarios?exito=' + encodeURIComponent('Usuario eliminado'));
    });
};

exports.toggleActivo = (req, res) => {
    if (req.session.usuario.rol !== 'admin') {
        return res.redirect('/usuarios?error=' + encodeURIComponent('Solo admin'));
    }
    const id = req.params.id;
    if (parseInt(id) === req.session.usuario.id) {
        return res.redirect('/usuarios?error=' + encodeURIComponent('No puedes desactivarte'));
    }
    conexion.query('UPDATE usuarios SET activo = NOT activo WHERE id = ?', [id], (err) => {
        if (err) return res.redirect('/usuarios?error=' + encodeURIComponent('Error'));
        res.redirect('/usuarios?exito=' + encodeURIComponent('Estado actualizado'));
    });
};