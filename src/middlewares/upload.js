// Subida de archivos (fotos de niños/tutores, documentos, fotos de lesiones).
// Se guardan en src/public/uploads y se sirven como /uploads/<archivo>.
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const DIR = path.join(__dirname, '..', 'public', 'uploads');
fs.mkdirSync(DIR, { recursive: true });

const EXTENSIONES = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf'];

const storage = multer.diskStorage({
    destination: DIR,
    filename: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        cb(null, Date.now() + '-' + crypto.randomBytes(6).toString('hex') + ext);
    }
});

const upload = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB
    fileFilter: (req, file, cb) => {
        const ext = path.extname(file.originalname).toLowerCase();
        if (EXTENSIONES.includes(ext)) return cb(null, true);
        cb(new Error('Solo se permiten imágenes (jpg, png, gif, webp) o PDF'));
    }
});

/** Ruta pública de un archivo subido, o null si no se subió nada. */
function rutaPublica(file) {
    return file ? '/uploads/' + file.filename : null;
}

/**
 * Envuelve upload.single(campo) para que un error de subida (archivo muy grande,
 * tipo no permitido) regrese a la página con mensaje en vez de tronar el servidor.
 * redirigir(req) debe devolver la URL a la que se regresa en caso de error.
 */
function subirUno(campo, redirigir) {
    const mw = upload.single(campo);
    return (req, res, next) => {
        mw(req, res, (err) => {
            if (err) {
                const destino = redirigir(req);
                const sep = destino.includes('?') ? '&' : '?';
                return res.redirect(destino + sep + 'error=' + encodeURIComponent('Archivo: ' + err.message));
            }
            next();
        });
    };
}

module.exports = { upload, subirUno, rutaPublica };
