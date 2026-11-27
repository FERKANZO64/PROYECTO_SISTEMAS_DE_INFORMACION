// Permisos por módulo. El ADMIN puede entrar a TODO; el personal solo a lo
// que aparece en "roles". Estas mismas listas se usan en el router (tieneRol)
// y en el menú lateral, para que el menú solo muestre lo que cada rol puede abrir.

const PERSONAL = ['encargado', 'enfermero', 'registro'];

const MENU = [
    { key: 'dashboard',     href: '/dashboard',             texto: '🏠 Inicio',               roles: PERSONAL },
    { key: 'usuarios',      href: '/usuarios',              texto: '👥 Usuarios',             roles: PERSONAL }, // el personal solo ve/edita su propio perfil
    { key: 'aulas',         href: '/aulas',                 texto: '🏫 Aulas',                roles: [] },
    { key: 'tutores',       href: '/tutores',               texto: '👨‍👩‍👧 Tutores',             roles: ['registro', 'encargado'] },
    { key: 'ninos',         href: '/ninos',                 texto: '🧒 Niños',                roles: ['registro', 'encargado', 'enfermero'] },
    { key: 'registros',     href: '/registros',             texto: '📝 Entradas/Salidas',     roles: ['registro', 'encargado', 'enfermero'] },
    { key: 'incidencias',   href: '/incidencias',           texto: '⚠️ Incidencias',          roles: ['encargado', 'enfermero'] },
    { key: 'observaciones', href: '/observaciones',         texto: '📋 Observaciones',        roles: ['encargado', 'enfermero'] },
    { key: 'enfermeria',    href: '/enfermeria',            texto: '🩺 Enfermería',           roles: ['enfermero', 'encargado'] },
    { key: 'actividades',   href: '/actividades',           texto: '🎨 Actividades',          roles: ['encargado', 'enfermero'] },
    { key: 'comedor',       href: '/comedor',               texto: '🍽️ Comedor',              roles: ['encargado', 'enfermero'] },
    { key: 'solicitudes',   href: '/solicitudes',           texto: '📩 Solicitudes',          roles: ['encargado', 'enfermero'] },
    { key: 'pagos',         href: '/pagos',                 texto: '💵 Pagos',                roles: ['registro', 'encargado'] },
    { key: 'material',      href: '/material',              texto: '📦 Material',             roles: ['registro', 'encargado'] },
    { key: 'cobros-ayudante', href: '/cobros-ayudante',     texto: '💸 Cobros ayudante',      roles: ['registro', 'encargado'] },
    { key: 'reportes',      href: '/reportes',              texto: '📊 Reportes',             roles: [] },
    { key: 'empleados',     href: '/empleados/incidencias', texto: '👔 Incidencias Personal', roles: ['encargado', 'registro', 'enfermero'] }
];

const MENU_MIEMBRO = [{ key: 'mis-ninos', href: '/mis-ninos', texto: '🧒 Mis niños' }];

function menuPara(rol) {
    if (rol === 'miembro') return MENU_MIEMBRO;
    if (rol === 'admin') return MENU;
    return MENU.filter(m => m.roles.includes(rol));
}

/** Roles (además del admin) que pueden entrar al módulo `key`. */
function rolesDe(key) {
    const m = MENU.find(x => x.key === key);
    return m ? m.roles : [];
}

module.exports = { MENU, menuPara, rolesDe, PERSONAL };
