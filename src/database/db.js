const mysql = require('mysql2');
require('dotenv').config();

const conexion = mysql.createConnection({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_DATABASE,
    port: process.env.DB_PORT || 3306
});

// Zona horaria de Node en formato "+HH:MM" (en México: "-06:00").
// MySQL en Docker corre en UTC: sin esto, para la BD "hoy" (CURDATE) cambiaba
// a las 18:00 hora de México y los niños que entraron temprano aparecían como
// ausentes en las actividades de la tarde.
function offsetLocal() {
    const min = -new Date().getTimezoneOffset();
    const signo = min >= 0 ? '+' : '-';
    const abs = Math.abs(min);
    return `${signo}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
}

conexion.connect((error) => {
    if (error) {
        console.log('Error de conexión con DB: ' + error);
        return;
    }
    console.log('Base de datos conectada ✅');
    conexion.query('SET time_zone = ?', [offsetLocal()], (errTz) => {
        if (errTz) console.error('No se pudo ajustar la zona horaria de MySQL:', errTz.message);
    });
    require('./migraciones').ejecutarMigraciones(conexion);
});

module.exports = conexion;
