-- =========================================
-- BASE DE DATOS GUARDERÍA EL CUBO
-- Script completo e idempotente (no borra datos)
-- =========================================

-- ---------- TABLAS BASE (las que ya tenías) ----------

CREATE TABLE IF NOT EXISTS usuarios (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    usuario VARCHAR(50) NOT NULL UNIQUE,
    email VARCHAR(150) NULL,
    password VARCHAR(255) NOT NULL,
    rol ENUM('admin','encargado','enfermero','registro','miembro') NOT NULL DEFAULT 'miembro',
    activo TINYINT(1) NOT NULL DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS aulas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(50) NOT NULL,
    edad_min_meses INT NOT NULL,
    edad_max_meses INT NOT NULL,
    encargado_id INT NULL,
    FOREIGN KEY (encargado_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS tutores (
    id INT AUTO_INCREMENT PRIMARY KEY,
    usuario_id INT NULL UNIQUE,
    nombre VARCHAR(150) NOT NULL,
    curp VARCHAR(30) NULL,
    telefono VARCHAR(20) NULL,
    direccion VARCHAR(255) NULL,
    foto VARCHAR(255) NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ninos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(150) NOT NULL,
    fecha_nacimiento DATE NOT NULL,
    curp VARCHAR(30) NULL,
    foto VARCHAR(255) NULL,
    aula_id INT NULL,
    estado ENUM('activo','baja','expulsado') NOT NULL DEFAULT 'activo',
    motivo_baja TEXT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (aula_id) REFERENCES aulas(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS ninos_tutores (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    tutor_id INT NOT NULL,
    rol ENUM('padre','madre','tutor','abuelo','abuela','tio','tia','otro') NOT NULL DEFAULT 'tutor',
    puede_recoger TINYINT(1) NOT NULL DEFAULT 1,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (tutor_id) REFERENCES tutores(id) ON DELETE CASCADE,
    UNIQUE KEY unico_nino_tutor (nino_id, tutor_id)
);

CREATE TABLE IF NOT EXISTS historial_medico (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL UNIQUE,
    tipo_sangre VARCHAR(5) NULL,
    alergias TEXT NULL,
    discapacidades TEXT NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS registros_entrada (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    tutor_id INT NOT NULL,
    tipo ENUM('entrada','salida') NOT NULL,
    enfermo TINYINT(1) DEFAULT 0,
    trajo_medicina TINYINT(1) DEFAULT 0,
    observaciones TEXT NULL,
    foto_lesion VARCHAR(255) NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (tutor_id) REFERENCES tutores(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS incidencias (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    tipo ENUM('raspon','moreton','corte','golpe','caida','fiebre','otro') NOT NULL,
    descripcion TEXT NULL,
    foto VARCHAR(255) NULL,
    responsable_id INT NOT NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (responsable_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS observaciones (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    encargado_id INT NOT NULL,
    texto TEXT NOT NULL,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (encargado_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS pagos (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    semana DATE NOT NULL,
    pagado TINYINT(1) DEFAULT 0,
    monto DECIMAL(10,2) DEFAULT 0,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE
);

-- ---------- TABLAS QUE EL CÓDIGO USA Y FALTABAN ----------

CREATE TABLE IF NOT EXISTS actividades (
    id INT AUTO_INCREMENT PRIMARY KEY,
    aula_id INT NOT NULL,
    encargado_id INT NOT NULL,
    tipo VARCHAR(80) NOT NULL,
    descripcion TEXT NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (aula_id) REFERENCES aulas(id) ON DELETE CASCADE,
    FOREIGN KEY (encargado_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS comedor (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    fecha DATE NOT NULL,
    comio ENUM('no','poco','todo','todo_y_mas') NOT NULL,
    observaciones TEXT NULL,
    registrado_por INT NOT NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE CASCADE,
    UNIQUE KEY unico_comedor_dia (nino_id, fecha)
);

CREATE TABLE IF NOT EXISTS mediciones (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    peso_kg DECIMAL(5,2) NOT NULL,
    altura_cm DECIMAL(5,2) NOT NULL,
    fecha DATE NOT NULL,
    registrado_por INT NOT NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS enfermeria_visitas (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    motivo VARCHAR(255) NOT NULL,
    peso_kg DECIMAL(5,2) NULL,
    altura_cm DECIMAL(5,2) NULL,
    temperatura DECIMAL(4,1) NULL,
    tratamiento TEXT NULL,
    medicamento VARCHAR(255) NULL,
    responsable_id INT NOT NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    liberado TINYINT(1) DEFAULT 0,
    liberado_en TIMESTAMP NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (responsable_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS solicitudes (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tipo ENUM('cambio_aula','revision_enfermeria','cambio_ayudante') NOT NULL,
    nino_id INT NOT NULL,
    solicitante_id INT NOT NULL,
    destinatario_id INT NOT NULL,
    motivo TEXT NOT NULL,
    estado ENUM('pendiente','aprobada','rechazada') NOT NULL DEFAULT 'pendiente',
    respuesta TEXT NULL,
    creada_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    resuelta_en TIMESTAMP NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (solicitante_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (destinatario_id) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS solicitudes_material (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    material VARCHAR(150) NOT NULL,
    entregado TINYINT(1) DEFAULT 0,
    fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    fecha_entrega TIMESTAMP NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS cobros_ayudante (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    monto DECIMAL(10,2) NOT NULL,
    motivo VARCHAR(255) NULL,
    pagado TINYINT(1) DEFAULT 0,
    registrado_por INT NOT NULL,
    fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS incidencias_empleados (
    id INT AUTO_INCREMENT PRIMARY KEY,
    empleado_id INT NOT NULL,
    tipo ENUM('no_llego','no_apto','accidente','otro') NOT NULL,
    descripcion TEXT NULL,
    registrado_por INT NOT NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (empleado_id) REFERENCES usuarios(id) ON DELETE CASCADE,
    FOREIGN KEY (registrado_por) REFERENCES usuarios(id) ON DELETE CASCADE
);

-- ---------- TABLAS NUEVAS PARA LOS CAMBIOS QUE PEDISTE ----------

-- Catálogo de actividades fijas (solo admin)
CREATE TABLE IF NOT EXISTS actividades_catalogo (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(120) NOT NULL,
    descripcion TEXT NULL,
    duracion_horas DECIMAL(4,2) NULL,
    edad_min_meses INT NULL,
    edad_max_meses INT NULL,
    activo TINYINT(1) NOT NULL DEFAULT 1,
    creado_por INT NOT NULL,
    creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (creado_por) REFERENCES usuarios(id) ON DELETE CASCADE
);

-- Registro de actividades aplicadas a un aula (y a cada niño)
CREATE TABLE IF NOT EXISTS actividades_registro (
    id INT AUTO_INCREMENT PRIMARY KEY,
    actividad_catalogo_id INT NOT NULL,
    aula_id INT NOT NULL,
    aplicado_por INT NOT NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (actividad_catalogo_id) REFERENCES actividades_catalogo(id) ON DELETE CASCADE,
    FOREIGN KEY (aula_id) REFERENCES aulas(id) ON DELETE CASCADE,
    FOREIGN KEY (aplicado_por) REFERENCES usuarios(id) ON DELETE CASCADE
);

-- Detalle: qué niño hizo / no hizo la actividad
CREATE TABLE IF NOT EXISTS actividades_detalle (
    id INT AUTO_INCREMENT PRIMARY KEY,
    registro_id INT NOT NULL,
    nino_id INT NOT NULL,
    hizo TINYINT(1) NOT NULL DEFAULT 1,
    motivo_no VARCHAR(60) NULL, -- 'ausente' | 'enfermeria' | 'otro'
    FOREIGN KEY (registro_id) REFERENCES actividades_registro(id) ON DELETE CASCADE,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE
);

-- Historial de ayudantes/tutores dados de baja (no se borran)
CREATE TABLE IF NOT EXISTS tutores_historial (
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
);

-- Apartado / reserva de lugar
CREATE TABLE IF NOT EXISTS apartados (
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
);

-- Catálogo fijo de materiales
CREATE TABLE IF NOT EXISTS materiales_catalogo (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nombre VARCHAR(80) NOT NULL UNIQUE,
    activo TINYINT(1) NOT NULL DEFAULT 1
);

INSERT IGNORE INTO materiales_catalogo (nombre) VALUES
('Pañales'), ('Toallitas'), ('Biberón'), ('Leche'), ('Cambio de ropa'),
('Cobija'), ('Jabón'), ('Shampoo'), ('Pomada'), ('Otro');

-- Material solicitado por niño (checkboxes)
CREATE TABLE IF NOT EXISTS material_nino (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    material_id INT NOT NULL,
    solicitado TINYINT(1) NOT NULL DEFAULT 1,
    trajo TINYINT(1) NOT NULL DEFAULT 0,
    actualizado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (material_id) REFERENCES materiales_catalogo(id) ON DELETE CASCADE,
    UNIQUE KEY unico_nino_material (nino_id, material_id)
);

-- Llamadas al DIF
CREATE TABLE IF NOT EXISTS llamadas_dif (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL,
    llamada_por INT NOT NULL,
    motivo TEXT NOT NULL,
    descripcion TEXT NULL,
    fecha_hora TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (llamada_por) REFERENCES usuarios(id) ON DELETE CASCADE
);

-- Estado de enfermería activo (para saber quién está dentro ahora)
CREATE TABLE IF NOT EXISTS enfermeria_estado (
    id INT AUTO_INCREMENT PRIMARY KEY,
    nino_id INT NOT NULL UNIQUE,
    visita_id INT NULL,
    dentro TINYINT(1) NOT NULL DEFAULT 1,
    entro_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    salio_en TIMESTAMP NULL,
    FOREIGN KEY (nino_id) REFERENCES ninos(id) ON DELETE CASCADE,
    FOREIGN KEY (visita_id) REFERENCES enfermeria_visitas(id) ON DELETE SET NULL
);

-- ---------- COLUMNAS QUE FALTAN EN TABLAS EXISTENTES ----------
-- MySQL no tiene ADD COLUMN IF NOT EXISTS, así que usamos un procedure seguro

DROP PROCEDURE IF EXISTS add_column_if_missing;
DELIMITER $$
CREATE PROCEDURE add_column_if_missing(
    IN tabla VARCHAR(64),
    IN columna VARCHAR(64),
    IN definicion VARCHAR(255)
)
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = tabla
          AND COLUMN_NAME = columna
    ) THEN
        SET @sql = CONCAT('ALTER TABLE ', tabla, ' ADD COLUMN ', columna, ' ', definicion);
        PREPARE stmt FROM @sql;
        EXECUTE stmt;
        DEALLOCATE PREPARE stmt;
    END IF;
END$$
DELIMITER ;

CALL add_column_if_missing('ninos', 'es_no_nato', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_column_if_missing('ninos', 'nombre_madre', 'VARCHAR(150) NULL');
CALL add_column_if_missing('ninos', 'curp_madre', 'VARCHAR(30) NULL');
CALL add_column_if_missing('ninos', 'reservado', 'TINYINT(1) NOT NULL DEFAULT 0');
CALL add_column_if_missing('ninos', 'fecha_reserva_fin', 'DATE NULL');
CALL add_column_if_missing('pagos', 'mes', 'DATE NULL');

-- Índices útiles
CREATE INDEX IF NOT EXISTS idx_ninos_nombre ON ninos(nombre);
CREATE INDEX IF NOT EXISTS idx_ninos_aula ON ninos(aula_id);
CREATE INDEX IF NOT EXISTS idx_pagos_nino_mes ON pagos(nino_id, mes);
CREATE INDEX IF NOT EXISTS idx_comedor_nino_fecha ON comedor(nino_id, fecha);
CREATE INDEX IF NOT EXISTS idx_act_det_nino ON actividades_detalle(nino_id);

DROP PROCEDURE IF EXISTS add_column_if_missing;

-- ---------- REPARACIONES (seguras de ejecutar varias veces) ----------
-- Los bebés no natos no tienen fecha de nacimiento: la columna debe aceptar NULL
ALTER TABLE ninos MODIFY fecha_nacimiento DATE NULL;

-- Niños insertados a mano (p.ej. desde la extensión de VS Code) con estado vacío o NULL
-- no aparecían en las páginas porque todas filtran por estado = 'activo'
UPDATE ninos SET estado = 'activo' WHERE estado IS NULL OR TRIM(estado) = '';
UPDATE ninos SET es_no_nato = 0 WHERE es_no_nato IS NULL;
UPDATE ninos SET reservado = 0 WHERE reservado IS NULL;

-- Niños que apuntan a un aula que ya no existe -> quedan "sin aula"
UPDATE ninos n LEFT JOIN aulas a ON a.id = n.aula_id
SET n.aula_id = NULL
WHERE n.aula_id IS NOT NULL AND a.id IS NULL;

-- ---------- USUARIO ADMIN POR DEFECTO ----------
-- Contraseña: ABCD1234 (hash bcrypt)
-- Si ya existe galaxy.danmachi, no hace nada (INSERT IGNORE)
INSERT IGNORE INTO usuarios (name, usuario, email, password, rol, activo)
VALUES (
  'Galaxy Admin',
  'galaxy.danmachi',
  'admin@guarderia.local',
  '$2b$10$8K1p/a0dL1LXMIgoEDFrwOfgqw7Qq8Qq8Qq8Qq8Qq8Qq8Qq8Qq8Q', -- se reemplaza abajo con hash real
  'admin',
  1
);

-- Nota: el hash de arriba es placeholder. Ejecuta esto en Node para generar el real:
-- node -e "console.log(require('bcryptjs').hashSync('ABCD1234', 10))"
-- y reemplaza el valor en el INSERT.