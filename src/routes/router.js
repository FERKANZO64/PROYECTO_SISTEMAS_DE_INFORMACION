const express = require('express');
const router = express.Router();

require('../database/db');

const authController = require('../controllers/authController');
const usuarioController = require('../controllers/usuarioController');
const aulaController = require('../controllers/aulaController');
const tutorController = require('../controllers/tutorController');
const ninoController = require('../controllers/ninoController');
const miembroController = require('../controllers/miembroController');
const registroController = require('../controllers/registroController');
const incidenciaController = require('../controllers/incidenciaController');
const observacionController = require('../controllers/observacionController');
const enfermeriaController = require('../controllers/enfermeriaController');
const actividadController = require('../controllers/actividadController');
const comedorController = require('../controllers/comedorController');
const solicitudController = require('../controllers/solicitudController');
const pagoController = require('../controllers/pagoController');
const materialController = require('../controllers/materialController');
const cobroAyudanteController = require('../controllers/cobroAyudanteController');
const reporteController = require('../controllers/reporteController');
const { estaLogueado, tieneRol } = require('../middlewares/auth');
const { subirUno } = require('../middlewares/upload');
const ninoActivo = require('../middlewares/ninoActivo');
const { accesoNino } = require('../middlewares/accesoNino');
const PERSONAL = ['encargado', 'enfermero', 'registro'];
const empleadoController = require('../controllers/empleadoController');

// PÚBLICAS
router.get('/', (req, res) => {
    if (req.session.usuario) return res.redirect('/dashboard');
    res.redirect('/login');
});
router.get('/login', authController.mostrarLogin);
router.post('/login', authController.login);
router.get('/logout', authController.logout);

// DASHBOARD
router.get('/dashboard', estaLogueado, (req, res, next) => {
    if (req.session.usuario.rol === 'miembro') return res.redirect('/mis-ninos');
    next();
}, authController.dashboard);

// USUARIOS
router.get('/usuarios', estaLogueado, tieneRol(...PERSONAL), usuarioController.listar);
router.get('/usuarios/crear', estaLogueado, tieneRol(), usuarioController.mostrarCrear);
router.post('/usuarios/crear', estaLogueado, tieneRol(), usuarioController.crear);
router.get('/usuarios/editar/:id', estaLogueado, tieneRol(...PERSONAL), usuarioController.mostrarEditar);
router.post('/usuarios/editar/:id', estaLogueado, tieneRol(...PERSONAL), usuarioController.editar);
router.get('/usuarios/eliminar/:id', estaLogueado, tieneRol(), usuarioController.eliminar);
router.get('/usuarios/toggle/:id', estaLogueado, tieneRol(), usuarioController.toggleActivo);

// AULAS
router.get('/aulas', estaLogueado, tieneRol(), aulaController.listar);
router.get('/aulas/crear', estaLogueado, tieneRol(), aulaController.mostrarCrear);
router.post('/aulas/crear', estaLogueado, tieneRol(), aulaController.crear);
router.get('/aulas/editar/:id', estaLogueado, tieneRol(), aulaController.mostrarEditar);
router.post('/aulas/editar/:id', estaLogueado, tieneRol(), aulaController.editar);
router.get('/aulas/eliminar/:id', estaLogueado, tieneRol(), aulaController.eliminar);

// TUTORES
router.get('/tutores', estaLogueado, tieneRol('registro', 'encargado'), tutorController.listar);
router.get('/tutores/crear', estaLogueado, tieneRol('registro', 'encargado'), tutorController.mostrarCrear);
router.post('/tutores/crear', estaLogueado, tieneRol('registro', 'encargado'), subirUno('foto', () => '/tutores/crear'), tutorController.crear);
router.get('/tutores/editar/:id', estaLogueado, tieneRol('registro', 'encargado'), tutorController.mostrarEditar);
router.post('/tutores/editar/:id', estaLogueado, tieneRol('registro', 'encargado'), subirUno('foto', req => '/tutores/editar/' + req.params.id), tutorController.editar);
router.get('/tutores/eliminar/:id', estaLogueado, tieneRol('registro', 'encargado'), tutorController.eliminar);
router.get('/api/tutores/buscar', estaLogueado, tieneRol('registro', 'encargado'), tutorController.buscarApi);
router.post('/api/tutores/crear', estaLogueado, tieneRol('registro', 'encargado'), tutorController.crearApi);

// NIÑOS
router.get('/ninos', estaLogueado, tieneRol('registro', 'encargado', 'enfermero'), ninoController.listar);
router.get('/ninos/crear', estaLogueado, tieneRol('registro', 'encargado'), ninoController.menuRegistro);
router.get('/ninos/crear-nacido', estaLogueado, tieneRol('registro', 'encargado'), ninoController.mostrarCrearNacido);
router.post('/ninos/crear-nacido', estaLogueado, tieneRol('registro', 'encargado'), subirUno('foto', () => '/ninos/crear-nacido'), ninoController.crearNacido);
router.get('/ninos/crear-no-nato', estaLogueado, tieneRol('registro', 'encargado'), ninoController.mostrarCrearNoNato);
router.post('/ninos/crear-no-nato', estaLogueado, tieneRol('registro', 'encargado'), ninoController.crearNoNato);
router.get('/ninos/editar/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), ninoController.mostrarEditar);
router.post('/ninos/editar/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), subirUno('foto', req => '/ninos/editar/' + req.params.id), ninoController.editar);
router.get('/ninos/historial/:id', estaLogueado, tieneRol(), ninoController.verHistorialCompleto);
router.get('/ninos/:id', estaLogueado, tieneRol('registro', 'encargado', 'enfermero'), accesoNino(), ninoController.detalle);
router.post('/ninos/:id/historial', estaLogueado, tieneRol('registro', 'enfermero', 'encargado'), accesoNino(), ninoController.guardarHistorial);
router.post('/ninos/:id/baja', estaLogueado, tieneRol(), ninoController.darDeBaja);
router.post('/ninos/:id/expulsar', estaLogueado, tieneRol(), ninoController.expulsar);
router.post('/ninos/:id/reincorporar', estaLogueado, tieneRol(), ninoController.reincorporar);
router.post('/ninos/:id/documentos', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), subirUno('archivo', req => '/ninos/' + req.params.id), ninoController.subirDocumento);
router.post('/ninos/:id/documentos/:docId/eliminar', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), ninoController.eliminarDocumento);
router.post('/ninos/:id/dif', estaLogueado, tieneRol('encargado', 'registro', 'enfermero'), accesoNino(), ninoController.registrarLlamadaDif);
router.get('/api/ninos/buscar', estaLogueado, tieneRol(...PERSONAL), ninoController.buscarApi);

// REGISTROS
router.get('/registros', estaLogueado, tieneRol('registro', 'encargado', 'enfermero'), registroController.index);
router.get('/registros/historial/:id', estaLogueado, accesoNino(), registroController.historialNino);
router.get('/registros/:id/:tipo', estaLogueado, tieneRol('registro', 'encargado', 'enfermero'), accesoNino(), registroController.mostrarForm);
router.post('/registros/:id/:tipo', estaLogueado, tieneRol('registro', 'encargado', 'enfermero'), accesoNino(), subirUno('foto_lesion', req => '/registros/' + req.params.id + '/' + req.params.tipo), ninoActivo, registroController.guardar);

// INCIDENCIAS
router.get('/incidencias', estaLogueado, tieneRol('encargado', 'enfermero'), incidenciaController.listar);
router.get('/incidencias/crear', estaLogueado, tieneRol('encargado'), incidenciaController.mostrarCrear);
router.post('/incidencias/crear', estaLogueado, tieneRol('encargado'), subirUno('foto', () => '/incidencias/crear'), accesoNino(req => req.body.nino_id), incidenciaController.crear);
router.get('/incidencias/eliminar/:id', estaLogueado, tieneRol(), incidenciaController.eliminar);

// OBSERVACIONES
router.get('/observaciones', estaLogueado, tieneRol('encargado', 'enfermero'), observacionController.listar);
router.get('/observaciones/crear', estaLogueado, tieneRol('encargado'), observacionController.mostrarCrear);
router.post('/observaciones/crear', estaLogueado, tieneRol('encargado'), accesoNino(req => req.body.nino_id), observacionController.crear);
router.get('/observaciones/eliminar/:id', estaLogueado, tieneRol(), observacionController.eliminar);

// ENFERMERÍA
router.get('/enfermeria', estaLogueado, tieneRol('enfermero', 'encargado'), enfermeriaController.index);
router.get('/enfermeria/:id', estaLogueado, tieneRol('enfermero', 'encargado'), accesoNino(), enfermeriaController.detalleNino);
router.post('/enfermeria/:id/medicion', estaLogueado, tieneRol('enfermero'), accesoNino(), ninoActivo, enfermeriaController.registrarMedicion);
router.post('/enfermeria/:id/visita', estaLogueado, tieneRol('enfermero'), accesoNino(), ninoActivo, enfermeriaController.registrarVisita);
router.post('/enfermeria/:id/historial-medico', estaLogueado, tieneRol('enfermero', 'encargado'), accesoNino(), ninoActivo, enfermeriaController.actualizarHistorialMedico);
router.post('/enfermeria/:id/ingresar', estaLogueado, tieneRol('encargado', 'registro', 'enfermero'), accesoNino(), ninoActivo, enfermeriaController.ingresar);
router.post('/enfermeria/:id/liberar', estaLogueado, tieneRol('enfermero', 'admin'), accesoNino(), enfermeriaController.liberar);

// ACTIVIDADES
router.get('/actividades', estaLogueado, tieneRol('encargado', 'enfermero'), actividadController.listarCatalogo);
router.get('/actividades/crear', estaLogueado, tieneRol(), actividadController.mostrarCrearCatalogo);
router.post('/actividades/crear', estaLogueado, tieneRol(), actividadController.crearCatalogo);
router.get('/actividades/eliminar/:id', estaLogueado, tieneRol(), actividadController.eliminarCatalogo);
router.get('/actividades/aplicar', estaLogueado, tieneRol('encargado'), actividadController.mostrarAplicar);
router.post('/actividades/aplicar', estaLogueado, tieneRol('encargado'), actividadController.aplicar);

// COMEDOR
router.get('/comedor', estaLogueado, tieneRol('encargado', 'enfermero'), comedorController.index);
router.post('/comedor/:id', estaLogueado, tieneRol('encargado', 'enfermero'), accesoNino(), ninoActivo, comedorController.registrar);
router.get('/comedor/historial/:id', estaLogueado, tieneRol('encargado', 'enfermero'), accesoNino(), comedorController.historial);

// SOLICITUDES
router.get('/solicitudes', estaLogueado, tieneRol('encargado', 'enfermero'), solicitudController.listar);
router.get('/solicitudes/crear', estaLogueado, tieneRol('encargado'), solicitudController.mostrarCrear);
router.post('/solicitudes/crear', estaLogueado, tieneRol('encargado'), accesoNino(req => req.body.nino_id), solicitudController.crear);
router.post('/solicitudes/cambio-aula', estaLogueado, tieneRol('encargado'), solicitudController.crearCambioAula);
router.post('/solicitudes/:id/resolver', estaLogueado, tieneRol('encargado', 'enfermero'), solicitudController.resolver);

// PAGOS
router.get('/pagos', estaLogueado, tieneRol('registro', 'encargado'), pagoController.index);
router.post('/pagos/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), ninoActivo, pagoController.togglePago);
router.get('/pagos/historial/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), pagoController.historial);

// MATERIAL
router.get('/material', estaLogueado, tieneRol('registro', 'encargado'), materialController.listarAsignacion);
router.get('/material/asignar/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), materialController.mostrarAsignar);
router.post('/material/asignar/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), ninoActivo, materialController.guardarAsignacion);
router.get('/material/entregado/:id', estaLogueado, tieneRol('registro', 'encargado'), materialController.marcarEntregado);
router.get('/material/eliminar/:id', estaLogueado, tieneRol(), materialController.eliminar);

// COBROS AYUDANTE
router.get('/cobros-ayudante', estaLogueado, tieneRol('registro', 'encargado'), cobroAyudanteController.listar);
router.get('/cobros-ayudante/crear', estaLogueado, tieneRol('registro', 'encargado'), cobroAyudanteController.mostrarCrear);
router.get('/cobros-ayudante/api/tutores/:id', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(), cobroAyudanteController.obtenerTutoresNino);
router.post('/cobros-ayudante/crear', estaLogueado, tieneRol('registro', 'encargado'), accesoNino(req => req.body.nino_id), cobroAyudanteController.crear);
router.get('/cobros-ayudante/pagado/:id', estaLogueado, tieneRol('registro', 'encargado'), cobroAyudanteController.marcarPagado);
router.get('/cobros-ayudante/eliminar/:id', estaLogueado, tieneRol(), cobroAyudanteController.eliminar);

// REPORTES
router.get('/reportes', estaLogueado, tieneRol(), reporteController.index); // solo admin

// MIEMBRO
router.get('/mis-ninos', estaLogueado, tieneRol('miembro'), miembroController.misNinos);
router.get('/mis-ninos/:id/historial', estaLogueado, tieneRol('miembro'), ninoController.verHistorialCompleto);

// INCIDENCIAS DE EMPLEADOS
router.get('/empleados/incidencias', estaLogueado, tieneRol('encargado', 'registro', 'enfermero'), empleadoController.listarIncidencias);
router.get('/empleados/incidencias/crear', estaLogueado, tieneRol('encargado', 'registro', 'enfermero'), empleadoController.mostrarCrearIncidencia);
router.post('/empleados/incidencias/crear', estaLogueado, tieneRol('encargado', 'registro', 'enfermero'), empleadoController.crearIncidencia);

module.exports = router;