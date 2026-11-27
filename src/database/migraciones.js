// Migraciones automáticas: se ejecutan al iniciar el servidor.
// Son idempotentes (se pueden correr mil veces): solo crean lo que falta.
// Existen porque la BD real no tenía varias tablas que el código usa
// (enfermeria_estado, llamadas_dif, tutores_historial, apartados) y por eso
// fallaban enfermería y actividades.

const TABLAS = [
    `CREATE TABLE IF NOT EXISTS enfermeria_estado (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nino_id INT NOT NULL UNIQUE,
        visita_id INT NULL,
        dentro TINYINT(1) NOT NULL DEFAULT 1,
        entro_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        salio_en TIMESTAMP NULL,
        FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
        FOREIGN KEY (visita_id) REFERENCES enfermeria_visitas(id) ON DELETE SET NULL
    )`,
    `CREATE TABLE IF NOT EXISTS llamadas_dif (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nino_id INT NOT NULL,
        llamada_por INT NOT NULL,
        motivo TEXT NOT NULL,
        descripcion TEXT NULL,
        fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
        FOREIGN KEY (llamada_por) REFERENCES usuarios(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS tutores_historial (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nino_id INT NOT NULL,
        tutor_id INT NOT NULL,
        rol VARCHAR(20) NOT NULL,
        accion ENUM('baja','cambio') NOT NULL,
        motivo TEXT NULL,
        registrado_por INT NOT NULL,
        fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
        FOREIGN KEY (tutor_id) REFERENCES tutores(id) ON DELETE CASCADE,
        FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE CASCADE
    )`,
    `CREATE TABLE IF NOT EXISTS apartados (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nino_id INT NOT NULL,
        aula_id INT NOT NULL,
        fecha_inicio DATE NOT NULL,
        fecha_fin DATE NOT NULL,
        activo TINYINT(1) NOT NULL DEFAULT 1,
        registrado_por INT NOT NULL,
        FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
        FOREIGN KEY (aula_id) REFERENCES aulas(id) ON DELETE CASCADE,
        FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE CASCADE
    )`,
    // HU-04: documentos (CURP, INE, acta...) de niños y tutores
    `CREATE TABLE IF NOT EXISTS documentos (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nino_id INT NOT NULL,
        tutor_id INT NULL,
        tipo VARCHAR(40) NOT NULL,
        archivo VARCHAR(255) NOT NULL,
        nombre_original VARCHAR(255) NULL,
        subido_por INT NOT NULL,
        fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
        FOREIGN KEY (tutor_id) REFERENCES tutores(id) ON DELETE CASCADE,
        FOREIGN KEY (subido_por) REFERENCES usuarios(id) ON DELETE CASCADE
    )`,
    // Historial de altas, bajas, expulsiones y reincorporaciones de cada niño
    `CREATE TABLE IF NOT EXISTS ninos_estados (
        id INT AUTO_INCREMENT PRIMARY KEY,
        nino_id INT NOT NULL,
        accion ENUM('alta','baja','expulsion','reincorporacion') NOT NULL,
        motivo TEXT NULL,
        registrado_por INT NULL,
        fecha TIMESTAMP NULL DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
        FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE SET NULL
    )`
];

// [tabla, columna, definición]
const COLUMNAS = [
    ['ninos', 'es_no_nato', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['ninos', 'nombre_madre', 'VARCHAR(150) NULL'],
    ['ninos', 'curp_madre', 'VARCHAR(30) NULL'],
    ['ninos', 'reservado', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['ninos', 'fecha_reserva_fin', 'DATE NULL'],
    ['ninos', 'fecha_baja', 'TIMESTAMP NULL'],
    ['pagos', 'mes', 'DATE NULL'],
    ['registros_entrada', 'lesion', 'VARCHAR(30) NULL'],          // HU-12
    ['incidencias', 'registrado_por', 'INT NULL'],                 // HU-15
    ['enfermeria_visitas', 'llamo_padres', 'TINYINT(1) NOT NULL DEFAULT 0'], // HU-18
    ['enfermeria_visitas', 'liberado', 'TINYINT(1) NOT NULL DEFAULT 0'],
    ['enfermeria_visitas', 'liberado_en', 'TIMESTAMP NULL']
];

const REPARACIONES = [
    // Los no natos no tienen fecha de nacimiento
    `ALTER TABLE ninos MODIFY fecha_nacimiento DATE NULL`,
    `UPDATE ninos SET es_no_nato = 0 WHERE es_no_nato IS NULL`,
    `UPDATE ninos SET reservado = 0 WHERE reservado IS NULL`,
    // El historial de tutores también registra cuando un tutor se vincula ('alta')
    `ALTER TABLE tutores_historial MODIFY accion ENUM('alta','baja','cambio') NOT NULL`,
    // Niños que ya existían: su alta es la fecha en que se registraron
    `INSERT INTO ninos_estados (nino_id, accion, motivo, fecha)
     SELECT n.id, 'alta', 'Registro inicial', n.created_at FROM ninos n
     WHERE NOT EXISTS (SELECT 1 FROM ninos_estados e WHERE e.nino_id = n.id)`,
    // Niños que ya estaban de baja/expulsados antes de existir este historial
    `INSERT INTO ninos_estados (nino_id, accion, motivo, fecha)
     SELECT n.id, IF(n.estado = 'baja', 'baja', 'expulsion'), n.motivo_baja, n.fecha_baja FROM ninos n
     WHERE n.estado IN ('baja','expulsado')
       AND NOT EXISTS (SELECT 1 FROM ninos_estados e WHERE e.nino_id = n.id AND e.accion IN ('baja','expulsion'))`
];

function q(conexion, sql, params = []) {
    return new Promise((resolve, reject) => {
        conexion.query(sql, params, (err, res) => err ? reject(err) : resolve(res));
    });
}

async function ejecutarMigraciones(conexion) {
    for (const sql of TABLAS) {
        try { await q(conexion, sql); }
        catch (e) { console.error('[migraciones] Error creando tabla:', e.message); }
    }
    for (const [tabla, columna, def] of COLUMNAS) {
        try {
            const existe = await q(conexion,
                `SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?`,
                [tabla, columna]);
            if (existe.length === 0) {
                await q(conexion, `ALTER TABLE \`${tabla}\` ADD COLUMN \`${columna}\` ${def}`);
                console.log(`[migraciones] Columna agregada: ${tabla}.${columna}`);
            }
        } catch (e) { console.error(`[migraciones] Error en ${tabla}.${columna}:`, e.message); }
    }
    for (const sql of REPARACIONES) {
        try { await q(conexion, sql); }
        catch (e) { console.error('[migraciones] Error en reparación:', e.message); }
    }
    console.log('Migraciones verificadas ✅');
}

module.exports = { ejecutarMigraciones };
