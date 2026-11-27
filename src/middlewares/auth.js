const conexion = require('../database/db');

exports.estaLogueado = (req, res, next) => {
    if (!req.session.usuario) {
        return res.redirect('/login?error=' + encodeURIComponent('Debes iniciar sesión'));
    }
    // Se revisa en cada petición que la cuenta siga activa: si a un tutor lo
    // quitaron de sus niños (o el admin desactivó la cuenta), pierde el acceso
    // aunque ya tuviera la sesión abierta.
    conexion.query('SELECT activo, rol FROM usuarios WHERE id = ?', [req.session.usuario.id], (err, r) => {
        if (err) {
            console.error('[auth] Error al validar la sesión:', err.message);
            return next();
        }
        if (r.length === 0 || !Number(r[0].activo)) {
            const msg = 'Tu cuenta ya no tiene acceso al sistema';
            if (typeof req.session.destroy === 'function') {
                return req.session.destroy(() => {
                    res.clearCookie('SESION', { path: '/' });
                    res.redirect('/login?error=' + encodeURIComponent(msg));
                });
            }
            return res.redirect('/login?error=' + encodeURIComponent(msg));
        }
        // Si el admin le cambió el rol, se actualiza en la sesión
        req.session.usuario.rol = r[0].rol;
        next();
    });
};

exports.tieneRol = (...rolesPermitidos) => {
    return (req, res, next) => {
        if (!req.session.usuario) {
            return res.redirect('/login?error=' + encodeURIComponent('Debes iniciar sesión'));
        }
        if (!rolesPermitidos.includes(req.session.usuario.rol) && req.session.usuario.rol !== 'admin') {
            return res.redirect('/dashboard?error=' + encodeURIComponent('No tienes permiso para acceder aquí'));
        }
        next();
    };
};
