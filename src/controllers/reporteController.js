const conexion = require('../database/db');
const { primerDiaMesISO } = require('../utils/helpers');

exports.index = (req, res) => {
    const hoy = new Date();
    const mesActual = primerDiaMesISO(hoy);

    const sqlPendientes = `
        SELECT n.id, n.nombre, a.nombre AS aula_nombre, p.pagado, p.monto
        FROM ninos n
        LEFT JOIN aulas a ON a.id = n.aula_id
        LEFT JOIN pagos p ON p.nino_id = n.id AND p.mes = ?
        WHERE n.estado = 'activo' AND (p.pagado IS NULL OR p.pagado = 0)
        ORDER BY a.nombre, n.nombre
    `;
    const sqlPorAula = `
        SELECT a.nombre AS aula_nombre, COUNT(n.id) AS total
        FROM aulas a
        LEFT JOIN ninos n ON n.aula_id = a.id AND n.estado = 'activo'
        GROUP BY a.id
        ORDER BY a.edad_min_meses
    `;
    const sqlBajas = `
        SELECT id, nombre, estado, motivo_baja, created_at
        FROM ninos
        WHERE estado IN ('baja', 'expulsado')
        ORDER BY created_at DESC
        LIMIT 50
    `;

    conexion.query('SELECT COUNT(*) AS total FROM ninos WHERE estado = "activo"', (err1, activos) => {
        conexion.query('SELECT COUNT(*) AS total FROM ninos WHERE estado = "baja"', (err2, bajas) => {
            conexion.query('SELECT COUNT(*) AS total FROM ninos WHERE estado = "expulsado"', (err3, expulsados) => {
                // AHORA SUMAMOS POR MES, NO POR SEMANA
                conexion.query('SELECT IFNULL(SUM(monto),0) AS total FROM pagos WHERE mes = ? AND pagado = 1', [mesActual], (err4, ingresos) => {
                    conexion.query(sqlPendientes, [mesActual], (err5, pendientes) => {
                        conexion.query(sqlPorAula, (err6, porAula) => {
                            conexion.query(sqlBajas, (err7, bajasList) => {
                                res.render('reportes/index', {
                                    mesActual,
                                    totalActivos: activos ? activos[0].total : 0,
                                    totalBajas: bajas ? bajas[0].total : 0,
                                    totalExpulsados: expulsados ? expulsados[0].total : 0,
                                    ingresosMes: ingresos ? ingresos[0].total : 0,
                                    pendientes: err5 ? [] : pendientes,
                                    porAula: err6 ? [] : porAula,
                                    bajasList: err7 ? [] : bajasList,
                                    error: req.query.error || null,
                                    exito: req.query.exito || null
                                });
                            });
                        });
                    });
                });
            });
        });
    });
};