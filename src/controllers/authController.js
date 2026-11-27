const bcrypt = require('bcryptjs');
const conexion = require('../database/db');

exports.mostrarLogin = (req, res) => {
    res.render('login', {
        error: req.query.error || null,
        exito: req.query.exito || null
    });
};

exports.login = (req, res) => {
    const { usuario, password } = req.body;

    if (!usuario || !password) {
        return res.redirect('/login?error=' + encodeURIComponent('Todos los campos son obligatorios'));
    }

    conexion.query('SELECT * FROM usuarios WHERE usuario = ?', [usuario], async (err, results) => {
        if (err) {
            console.error(err);
            return res.redirect('/login?error=' + encodeURIComponent('Error en el servidor'));
        }

        if (results.length === 0) {
            return res.redirect('/login?error=' + encodeURIComponent('Usuario o contraseña incorrectos'));
        }

        const u = results[0];

        if (!u.activo) {
            return res.redirect('/login?error=' + encodeURIComponent('Tu cuenta está desactivada'));
        }

        const coincide = await bcrypt.compare(password, u.password);

        if (!coincide) {
            return res.redirect('/login?error=' + encodeURIComponent('Usuario o contraseña incorrectos'));
        }

        req.session.usuario = {
            id: u.id,
            name: u.name,
            usuario: u.usuario,
            email: u.email,
            rol: u.rol
        };

        res.redirect('/dashboard');
    });
};

exports.dashboard = (req, res) => {
    if (!req.session.usuario) {
        return res.redirect('/login?error=' + encodeURIComponent('Debes iniciar sesión'));
    }
    res.render('dashboard', {
        usuario: req.session.usuario,
        error: req.query.error || null,
        exito: req.query.exito || null
    });
};

exports.logout = (req, res) => {
    req.session.destroy(() => {
        res.clearCookie('SESION', { path: '/' });
        res.redirect('/login?exito=' + encodeURIComponent('Sesión cerrada'));
    });
};