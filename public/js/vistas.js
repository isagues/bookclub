// Las pantallas: reciben el estado y devuelven el HTML.
import { chapterName, chapterShort, cleanBook, findChapter, isDone, isReference, readGoal, readGroup } from './logic.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const boton = (st, act, t, mas = '') => `<button type="button" class="line" data-act="${act}"${mas}${st.ocupado ? ' disabled' : ''}>${t}</button>`;
const enlace = (act, t, mas = '') => `<button type="button" class="link" data-act="${act}"${mas}>${t}</button>`;
const campo = (id, rotulo, valor, mas = '') => `<div class="field"><label for="${id}">${rotulo}</label><input id="${id}" value="${esc(valor)}" ${mas}></div>`;
const cta = (st, t) => `<button class="cta"${st.ocupado ? ' disabled' : ''}>${st.ocupado ? 'Un momento…' : t}</button>`;
const atrasA = (r) => `<a class="back" href="#/${r}" aria-label="Volver"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg></a>`;

function pagina(st, { titulo, sub = '', tapa = '', atras = false, tab = '' }, cuerpo) {
  const nav = tab ? `<nav aria-label="Secciones">${[['', 'Lecturas'], ...(st.datos.yo.admin ? [['usuarios', `Usuarios${st.datos.nuevos ? ` <span class="dot" aria-label="${st.datos.nuevos} nuevos">${st.datos.nuevos}</span>` : ''}`]] : []), ['cuenta', 'Mi cuenta']].map(([r, t]) => `<a href="#/${r}"${r === tab || (tab === 'lecturas' && !r) ? ' aria-current="page"' : ''}>${t}</a>`).join('')}</nav>` : '';
  const arriba = atras !== false || st.sinRed ? `<div class="top">${atras !== false ? atrasA(atras) : '<span></span>'}${st.sinRed ? '<span>Sin conexión</span>' : ''}</div>` : '';
  return `<div class="screen"><header class="${tapa ? 'covered' : ''}">${arriba}${tapa}<div><h1${titulo.length > 45 ? ' class="long"' : ''}>${esc(titulo)}</h1>${sub ? `<p>${esc(sub)}</p>` : ''}</div></header><main><p class="error" role="status">${esc(st.aviso)}</p>${cuerpo}</main>${nav}</div>`;
}
const portada = (st, l, cls) => (l.portada && !st.sinTapa.has(l.id) ? `<img class="${cls}" data-lectura="${l.id}" src="/api/portada?id=${encodeURIComponent(l.id)}" alt="">` : '');

// ---- entrar ----
export function entrar(st) {
  if (st.duenio) return pagina(st, { titulo: 'Bookclub' }, `<form data-form="duenio">${campo('clave', 'Clave de Cloudflare', '', 'type="password" autocomplete="current-password" required')}${campo('nombre', 'Tu nombre (la primera vez)', st.nombre, 'maxlength="30" autocomplete="given-name"')}${cta(st, 'Entrar')}</form><div class="foot">${enlace('duenio', 'Tengo un código')}</div>`);
  const i = st.invita;
  if (i && i.tipo !== 'invita') return pagina(st, { titulo: `Hola, ${i.de}` }, `<form data-form="codigo"><p>Este link es tuyo: abre tu cuenta en este celu. Sirve una sola vez.</p>${cta(st, 'Entrar')}</form>`);
  if (i && !i.cuentas) return pagina(st, { titulo: i.titulo || 'Bookclub', sub: `${i.de} te invitó` }, `<p>Para sumarte necesitás una cuenta. Si ya tenés, entrá con tu código y abrí la invitación de nuevo.</p><p>Si no, pedísela a quien administra Bookclub.</p><div class="foot">${enlace('olvidar', 'Tengo un código')}</div>`);
  if (i) return pagina(st, { titulo: i.titulo || 'Bookclub', sub: i.titulo ? `${i.de} te invitó a leerlo juntos` : `${i.de} te invitó` }, `<form data-form="codigo">${campo('nombre', '¿Cómo te llamás?', st.nombre, 'required maxlength="30" autocomplete="given-name"')}${cta(st, 'Sumarme')}</form>`);
  return pagina(st, { titulo: 'Bookclub', sub: 'Por dónde va cada uno en el libro que leen juntos.' }, `<form data-form="buscar">${campo('codigo', 'Tu código', '', 'required autocomplete="off" autocapitalize="characters" spellcheck="false"')}${cta(st, 'Seguir')}</form><div class="foot">${enlace('duenio', 'Administro Bookclub')}</div>`);
}

// ---- conectar Amazon ----
const IMPLICA = '<p class="muted">Bookclub queda como un Kindle más en tu cuenta. Puede ver tus libros, tus notas y por dónde vas. No tiene tu contraseña, y lo cortás cuando quieras desde los dispositivos de Amazon. No es una vía oficial de Amazon: puede dejar de andar.</p>';
export function conectar(st) {
  const c = st.conexion;
  let cuerpo;
  if (c?.manual) {
    cuerpo = `<ol><li>${c.direccion ? `<a class="line ext" href="${esc(c.direccion)}" target="_blank" rel="noopener noreferrer">Abrir Amazon</a>` : 'Preparando…'}<br>Entrá con la cuenta de tu Kindle.</li><li>Vas a terminar en una página que dice que no existe. Es lo esperado: copiá su dirección completa.</li></ol>
      <form data-form="direccion"><div class="field"><label for="direccion">Pegala acá</label><textarea id="direccion" rows="4" required autocomplete="off" spellcheck="false">${esc(st.direccion)}</textarea></div>${cta(st, 'Conectar')}</form><div class="foot">${enlace('codigo', 'Usar un código')}</div>`;
  } else if (c?.traer) {
    cuerpo = `<p>En Hábitos, abrí <b>Lectura</b>, <b>Opciones</b>, <b>Pasar a Bookclub</b> y escribí este código:</p><p class="code">${esc(c.traer)}</p><p class="muted">Sirve una vez, durante 15 minutos. Al volver acá sigue solo.</p><div class="foot">${enlace('volver', 'Volver')}</div>`;
  } else if (c?.codigo) {
    cuerpo = `<p>Abrí la página de Amazon, entrá con la cuenta de tu Kindle y escribí este código:</p><p class="code" aria-label="Código ${esc(c.codigo.split('').join(' '))}">${esc(c.codigo)}</p>
      <a class="line ext" href="https://www.amazon.com/code" target="_blank" rel="noopener noreferrer">Abrir amazon.com/code</a><p class="muted">Esperando a Amazon… Al volver acá sigue solo.</p><div class="foot">${enlace('codigo', 'Otro código')}${enlace('manual', 'No me funciona')}</div>`;
  } else cuerpo = `${IMPLICA}<button type="button" class="cta" data-act="codigo"${st.ocupado ? ' disabled' : ''}>${st.ocupado ? 'Un momento…' : 'Conectar'}</button><div class="foot">${enlace('manual', 'Conectar de otra forma')}${enlace('traer', 'Traer de Hábitos')}</div>`;
  return pagina(st, { titulo: 'Conectá tu Kindle', tab: 'cuenta' }, cuerpo);
}

const panel = (st, para, texto) => (st.invitacion?.para === para ? `<div class="pick"><p>${texto}</p><p class="url">${esc(st.invitacion.url)}</p><button type="button" class="line" data-act="compartir">Compartir</button></div>` : '');

// ---- lecturas ----
// La meta se nombra por el número del capítulo. Si solo tiene título, va el porcentaje: el título puede contar de más.
const ARTICULO = { C: 'terminar el c', P: 'terminar el p', E: 'terminar el e', I: 'terminar la i' };
const metaEn = (l, m) => { const c = chapterShort(l.meta.nombre); return l.meta.fin ? 'el final' : !c ? `el ${Math.round(m.meta)}%` : /^Parte/.test(c) ? c.replace('P', 'terminar la p') : ARTICULO[c[0]] + c.slice(1); };
const metaCorta = (l, m) => { const c = chapterShort(l.meta.nombre); return l.meta.fin ? 'el final' : c ? c[0].toLowerCase() + c.slice(1) : `${Math.round(m.meta)}%`; };
function veredicto(l, yo) {
  const m = l.miembros.find((x) => x.id === yo.id), r = readGroup(m.pct, l.miembros.filter((x) => x.id !== yo.id && !x.pausa)), o = l.miembros.find((x) => x.id === r.id);
  if (r.type === 'done') return l.miembros.every((x) => x.pausa || isDone(x.pct)) ? ['¡Lo terminaron!', ''] : ['Lo terminaste', `Faltan ${nombres(l.miembros.filter((x) => !x.pausa && !isDone(x.pct)))}.`];
  if (l.meta && m.pct != null) {
    const g = readGoal(m, l.miembros.filter((x) => x !== m && !x.pausa));
    if (g.type === 'go') return ['Podés seguir', `Hasta ${metaEn(l, m)}.`];
    if (g.type === 'all') return ['¡Llegaron todos!', `Leyeron hasta ${metaEn(l, m)}.`];
    if (g.type === 'solo') return ['Llegaste a la meta', `Leíste hasta ${metaEn(l, m)}.`];
    return ['Llegaste a la meta', !g.faltan.length ? `Todavía no hay avance de ${nombres(g.sin)}.` : `Esperá a ${nombres(g.faltan)}${g.faltan.length === 1 ? `, le falta ${Math.max(1, Math.round(g.faltan[0].meta - g.faltan[0].pct))}%` : ''}.`];
  }
  const cap = o && chapterName(o.capitulo), hasta = /^Capítulo [^:]/.test(cap ?? '') ? cap.replace('C', 'el c') : `“${o?.capitulo}”`;
  return {
    unknown: m.elegido ? ['Falta tu avance', 'Abrí el libro en tu Kindle y sincronizalo por wifi.'] : ['Falta tu libro', 'Elegí tu copia para empezar.'],
    alone: ['Podés seguir', l.miembros.length > 1 ? 'Todavía no hay avance de los demás.' : 'Invitá a alguien para leerlo juntos.'],
    even: ['Podés seguir', 'Van a la par.'],
    behind: ['Podés seguir', o?.capitulo && o.capitulo !== m.capitulo ? `Hasta ${hasta}, donde va ${o.nombre}.` : `${o?.nombre} va ${r.by}% adelante.`],
    ahead: ['Podés seguir', `Le llevás ${r.by}% a ${o?.nombre}.`],
    wait: [`Esperá a ${o?.nombre}`, `Le llevás ${r.by}%.`],
  }[r.type];
}
const nombres = (ms) => ms.map((x) => x.nombre).join(' y ').replace(/ y (?=.* y )/g, ', ');
const terminada = (l) => l.miembros.every((x) => x.pausa || isDone(x.pct)) && l.miembros.some((x) => isDone(x.pct));
const pct = (x) => (x.pct == null ? '–' : Math.round(x.pct) + '%');

export function lecturas(st) {
  const { lecturas: ls, yo } = st.datos, tarjeta = (l) => `<a class="card" href="#/l/${l.id}">${portada(st, l, 'thumb') || '<span class="thumb"></span>'}<span class="grow"><span class="h3">${esc(l.titulo)}</span><b>${esc(veredicto(l, yo)[0])}</b><span class="muted">${l.miembros.map((x) => `${esc(x.nombre)} ${pct(x)}`).join(' · ')}</span></span></a>`;
  const curso = ls.filter((l) => !terminada(l)), fin = ls.filter(terminada);
  return pagina(st, { titulo: 'Lecturas', tab: 'lecturas' }, `${ls.length ? `<div>${curso.map(tarjeta).join('')}</div>` : '<p>Todavía no tenés ninguna. Elegí un libro de tu Kindle y después invitá a quien quieras.</p>'}
    <div class="stack"><a class="line ext" href="#/nueva">Nueva lectura</a></div>${fin.length ? `<h2 class="area">Terminadas</h2><div>${fin.map(tarjeta).join('')}</div>` : ''}`);
}

const hora = (f) => { const d = new Date(f), dia = (x) => new Date(x).toDateString(), h = d.toLocaleTimeString('es-AR', { hour: '2-digit', minute: '2-digit', hour12: false }); return dia(f) === dia(Date.now()) ? `hoy a las ${h}` : dia(f) === dia(Date.now() - 864e5) ? `ayer a las ${h}` : `el ${d.getDate()}/${d.getMonth() + 1} a las ${h}`; };
const leyo = (f) => (Date.now() - f < 1728e5 ? `leyó ${hora(f).replace(' a las', '')}` : `leyó el ${new Date(f).getDate()}/${new Date(f).getMonth() + 1}`);
function persona(x) {
  const dice = !x.conectado ? 'Falta que conecte su Kindle' : !x.elegido ? 'Falta que elija su copia' : x.pct == null ? 'Sin avance sincronizado' : x.llego && !isDone(x.pct) ? 'Llegó' : chapterName(x.capitulo);
  return `<div class="reader${x.pausa ? ' paused' : ''}"><div class="sum"><b>${esc(x.nombre)}</b><b>${pct(x)}</b></div><i><b style="width:${x.pct ?? 0}%"></b>${x.meta ? `<em style="left:${x.meta}%"></em>` : ''}</i><div class="sum muted"><span>${esc(dice)}${x.pausa ? ' · en pausa' : ''}${x.falla ? ' · no se pudo actualizar' : ''}</span><span>${x.fecha ? leyo(x.fecha) : ''}</span></div></div>`;
}
export function lectura(st, id) {
  const l = st.datos.lecturas.find((x) => x.id === id), { yo } = st.datos;
  if (!l) return pagina(st, { titulo: 'Lecturas', tab: 'lecturas' }, '<p>Esa lectura ya no está.</p><div class="stack"><a class="line ext" href="#/">Ver mis lecturas</a></div>');
  const m = l.miembros.find((x) => x.id === yo.id), [dice, detalle] = veredicto(l, yo), otros = l.miembros.filter((x) => x !== m).sort((a, b) => a.pausa - b.pausa || (b.pct ?? -1) - (a.pct ?? -1));
  const inv = panel(st, id, `Mandale este link. Sirve una semana${yo.admin ? ' y para una sola cuenta nueva' : ', para quienes ya tienen cuenta'}.`);
  const puede = (x) => x === m || l.mia;
  const ops = st.opciones ? `<div class="stack">${l.miembros.filter(puede).map((x) => boton(st, 'pausar', x.pausa ? `${x === m ? 'Volver a leer' : `Esperar de nuevo a ${esc(x.nombre)}`}` : x === m ? 'Poner en pausa: que no me esperen' : `No esperar a ${esc(x.nombre)}`, ` data-id="${x.id}" data-v="${x.pausa ? '' : 1}"`)).join('')}
      <a class="line ext" href="#/copia/${l.id}">Cambiar mi copia</a>${l.mia ? (st.corrige ? `<form class="fix" data-form="corregir">${campo('titulo', 'Título', l.titulo, 'required maxlength="200" autocomplete="off"')}${campo('autor', 'Autor', l.autor, 'maxlength="120" autocomplete="off"')}${cta(st, 'Guardar')}</form>` : boton(st, 'corregir', 'Corregir título y autor')) : ''}${boton(st, 'diagnostico', 'Copiar diagnóstico')}${st.confirma ? `<p>${l.mia && st.confirma === 'borrar' ? 'Se borra para todos.' : 'Vas a dejar de ver esta lectura.'}</p>${boton(st, st.confirma, 'Sí, seguro')}` : `${boton(st, 'preguntar', 'Salir de la lectura', ' data-v="salir"')}${l.mia && otros.length ? boton(st, 'preguntar', 'Borrar la lectura', ' data-v="borrar"') : ''}`}</div>` : '';
  const falta = !yo.conectado ? '<div class="stack"><a class="line ext" href="#/conectar">Conectar mi Kindle</a></div>' : !m.elegido ? `<div class="stack"><a class="line ext" href="#/copia/${l.id}">Elegir mi copia</a></div>` : '';
  const curso = m.elegido && yo.conectado && !terminada(l), llegaron = l.miembros.filter((x) => x.llego).length, sigue = l.meta && m.llego && l.miembros.every((x) => x.pausa || x === m || x.llego);
  const aMeta = (t, cls) => `<a class="${cls}" href="#/meta/${l.id}">${t}</a>`;
  const meta = terminada(l) ? '' : !l.meta ? (curso ? `<div class="stack">${aMeta('Poner una meta', 'line ext')}</div>` : '')
    : sigue && curso ? `<div class="stack">${aMeta('Elegir la próxima meta', 'cta ext')}</div>`
      : `<div class="goal"><i></i><p><b>Meta: ${esc(metaCorta(l, m))}</b><span class="muted">${llegaron ? `Llegó ${llegaron} de ${l.miembros.length}` : [!l.meta.fin && chapterShort(l.meta.nombre) && `${Math.round(m.meta)}%`, l.meta.de && `la puso ${esc(l.meta.de)}`].filter(Boolean).join(' · ')}</span></p>${curso ? aMeta('Cambiar', 'link') : ''}</div>`;
  return pagina(st, { titulo: l.titulo, sub: l.autor, tapa: portada(st, l, 'cover'), atras: '', tab: 'lecturas' }, `<div class="verdict"><h2>${esc(dice)}</h2>${detalle ? `<p>${esc(detalle)}</p>` : ''}</div>${falta}${sigue ? meta : ''}${[m, ...otros].map(persona).join('')}${sigue ? '' : meta}
    <div class="stack">${l.cuando ? `<p class="muted">Actualizado ${hora(l.cuando)}.</p>` : ''}${boton(st, 'actualizar', st.ocupado ? 'Actualizando…' : 'Actualizar')}</div>${inv}
    <div class="foot">${enlace('invitar', 'Invitar')}${enlace('opciones', 'Opciones', ` aria-expanded="${st.opciones}"`)}</div>${ops}`);
}

// Elegir la meta: los capítulos de mi copia con el porcentaje donde termina cada uno, o porcentajes si el libro no trae índice.
export function opcionesMeta(caps) {
  return [...(caps.length ? caps.map((c, i) => ({ id: 'c' + i, ...c })) : Array.from({ length: 19 }, (_, i) => ({ id: 'p' + (i + 1) * 5, nombre: '', desde: i * 5, hasta: (i + 1) * 5 }))), { id: 'p100', nombre: '', desde: 100, hasta: 100, fin: true }];
}
// La que aparece marcada: la meta actual si falta llegar; si no, lo primero que no leyó nadie.
export function metaInicial(l, yo, caps) {
  const ops = opcionesMeta(caps), m = l.miembros.find((x) => x.id === yo), max = Math.max(0, ...l.miembros.map((x) => x.pct ?? 0));
  const actual = l.meta && !m.llego && ops.find((o) => Math.abs(o.hasta - m.meta) < 0.01);
  return (actual || ops.find((o) => o.hasta > max + 1.5) || ops.at(-1)).id;
}
export function meta(st, id) {
  const l = st.datos.lecturas.find((x) => x.id === id), { yo } = st.datos, cab = { titulo: '¿Hasta dónde leen?', atras: 'l/' + id };
  if (!l) return lectura(st, id);
  if (!st.caps) return pagina(st, cab, `<p>${st.aviso ? '' : 'Buscando los capítulos…'}</p>`);
  const m = l.miembros.find((x) => x.id === yo.id), ops = opcionesMeta(st.caps), elegida = ops.find((o) => o.id === st.meta), leyendo = new Map();
  for (const x of l.miembros) { // por dónde va cada uno, en los capítulos de mi copia
    if (x.pct == null || isDone(x.pct)) continue;
    const c = (x.capitulo && findChapter(ops, x.capitulo, x.pct)) || ops.find((o) => x.pct < o.hasta) || ops.at(-1);
    leyendo.set(c, x === m ? [...(leyendo.get(c) ?? []), 'vos'] : [x.nombre, ...(leyendo.get(c) ?? [])]);
  }
  let ocultos = false;
  const nombre = (o) => {
    if (o.fin) return 'Hasta el final';
    if (!o.nombre) return `Hasta el ${o.hasta}%`;
    const corto = chapterShort(o.nombre), largo = chapterName(o.nombre).replace(/^Capítulo: /, '');
    if (!st.titulos && o.desde > (m.pct ?? 0) && corto.toLowerCase() !== largo.toLowerCase() && !/^chapter \S+$/i.test(largo)) { ocultos = true; return corto || 'Título oculto'; }
    return largo;
  };
  const fila = (o) => { const van = leyendo.get(o); return `<button type="button" class="chap${o.hasta <= (m.pct ?? 0) ? ' read' : ''}${van ? ' here' : ''}" data-act="marcar" data-id="${o.id}" aria-pressed="${o === elegida}"><span><b>${esc(nombre(o))}</b>${van ? `<small>${van.length === 1 && van[0] === 'vos' ? 'Vas' : `${esc(nombres(van.map((n) => ({ nombre: n }))))} ${van.length > 1 ? 'van' : 'va'}`} por acá</small>` : ''}</span>${o === elegida ? '<span class="tag">Meta</span>' : ''}${o.nombre ? `<b>${Math.round(o.hasta)}%</b>` : ''}</button>`; };
  const filas = ops.map(fila).join(''), falta = Math.round(elegida.hasta - (m.pct ?? 0));
  const boton = elegida.fin ? 'Leer hasta el final' : `Leer hasta el ${chapterShort(elegida.nombre).match(/^Capítulo (.+)/)?.[1] ?? Math.round(elegida.hasta) + '%'}`;
  return pagina(st, { ...cab, sub: st.caps.length ? 'Hasta terminar el capítulo que elijas.' : 'Este libro no trae la lista de capítulos.' }, `<div class="chaps">${filas}</div>
    <div class="sticky"><div class="sum"><p>${falta > 0 ? `Te falta ${falta}%.` : 'Ya lo leíste.'}</p>${ocultos ? enlace('titulos', 'Mostrar títulos') : ''}</div><button type="button" class="cta" data-act="ponermeta"${st.ocupado ? ' disabled' : ''}>${st.ocupado ? 'Un momento…' : boton}</button>${l.meta ? enlace('sinmeta', 'Leer sin meta') : ''}</div>`);
}

// Elegir un libro de los propios: para una lectura nueva o para decir cuál es mi copia.
export function elegir(st, lecturaId) {
  return pagina(st, { titulo: lecturaId ? '¿Cuál es tu copia?' : '¿Qué van a leer?', atras: lecturaId ? 'l/' + lecturaId : '', tab: 'lecturas' }, !st.libros ? `<p>${st.aviso ? '' : 'Buscando en tu Kindle…'}</p>` : `<div class="field"><label for="filtro">Buscar</label><input id="filtro" type="search" value="${esc(st.filtro)}" autocomplete="off"></div>
    <div id="lista">${filas(st)}</div>`);
}
// Primero los que leyó último, como los manda el servidor. Los diccionarios salen solo si se los busca.
const plano = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export function filas(st) {
  const q = plano(st.filtro.trim()), ls = st.libros.map((x) => ({ ...x, ...cleanBook(x.titulo, x.autor), original: x.titulo })).filter((l) => (q ? plano(`${l.titulo} ${l.autor} ${l.original}`).includes(q) : !isReference(l.titulo)));
  const año = new Date().getFullYear(), cuando = (f) => { const d = new Date(f); return `${d.getDate()}/${d.getMonth() + 1}${d.getFullYear() === año ? '' : `/${String(d.getFullYear()).slice(2)}`}`; };
  // Si Amazon no manda la fecha de lectura, llega un 1.
  const dato = (l) => (l.leido > 1 ? `leído ${cuando(l.leido)}` : l.leido ? 'empezado' : l.agregado ? `sumado ${cuando(l.agregado)}` : '');
  const mas = ls.length > st.cuantos || (!q && st.siguiente != null) ? `<div class="stack">${boton(st, 'mas', st.ocupado ? 'Buscando…' : 'Ver más')}</div>` : '';
  return ls.slice(0, st.cuantos).map((l) => `<button type="button" class="row" data-act="elegir" data-id="${esc(l.id)}"${st.ocupado ? ' disabled' : ''}><span class="h3">${esc(l.titulo)}</span>${l.autor || dato(l) ? `<span class="sum muted"><span>${esc(l.autor)}</span><span>${dato(l)}</span></span>` : ''}</button>`).join('') + mas || `<p>${q ? 'No encontré ese libro.' : 'No hay libros en tu Kindle.'} Si lo mandaste recién, probá en unos minutos.</p>`;
}

export function cuenta(st) {
  const { yo } = st.datos, seguro = (que, t, aviso) => (st.confirma === que ? `<p>${aviso}</p>${boton(st, que, 'Sí, seguro')}` : boton(st, 'preguntar', t, ` data-v="${que}"`));
  return pagina(st, { titulo: yo.nombre, tab: 'cuenta' }, `<div class="block"><h2>Mi Kindle</h2>${yo.conectado ? `<p>Conectado.</p><div class="stack">${seguro('desconectar', 'Desconectar', 'Se borra la conexión. Después quitá “Bookclub” de los dispositivos en tu cuenta de Amazon.')}</div>` : '<div class="stack"><a class="line ext" href="#/conectar">Conectar</a></div>'}</div>
    <div class="block"><h2>Entrar en otro celu</h2><p>O en la app instalada, si te pide entrar de nuevo.</p>${st.celu ? `<p class="code">${esc(st.celu)}</p><p class="muted">Sirve una vez, durante 15 minutos.</p>` : `<div class="stack">${boton(st, 'celu', 'Crear un código')}</div>`}</div>
    ${yo.rescate ? `<p class="muted">Quien administra creó un link para entrar a tu cuenta ${hora(yo.rescate)}.</p>` : ''}
    <div class="block"><div class="stack">${boton(st, 'cerrar', 'Cerrar sesión')}${seguro('borrarme', 'Borrar mi cuenta', 'Se borran tu cuenta, tu conexión y tus lecturas.')}</div></div>`);
}

// ---- usuarios: solo quien administra ----
const dia = (f) => { const d = new Date(f); return `${d.getDate()}/${d.getMonth() + 1}`; };
export function usuarios(st) {
  const us = st.usuarios, ls = st.datos.lecturas.filter((l) => !terminada(l));
  const dice = (u) => (!u.entro ? `Todavía no entró${u.link ? ` · su link vence el ${dia(u.link)}` : ' · su link venció'}` : `${u.conectado ? 'Kindle conectado' : 'Sin Kindle conectado'} · ${u.lecturas === 1 ? '1 lectura' : `${u.lecturas} lecturas`}${u.visto ? ` · entró ${hora(u.visto)}` : ''}`);
  const fila = (u) => `<div class="user"><div class="sum"><span class="h3">${esc(u.nombre)}</span>${u.nuevo ? '<span class="tag">Nuevo</span>' : ''}</div><p class="muted">${dice(u)}</p>
    <div class="acts">${enlace('link', u.entro ? 'Mandar link de recuperación' : 'Reenviar link', ` data-id="${u.id}"`)}${st.confirma === 'quitar:' + u.id ? enlace('quitar', 'Sí, borrar su cuenta', ` data-id="${u.id}"`) : enlace('preguntar', 'Quitar', ` data-v="quitar:${u.id}"`)}</div>
    ${panel(st, u.id, `${u.entro ? 'Abre su cuenta en otro celu' : `Es el link de ${esc(u.nombre)}`}. Sirve una vez, durante 14 días. Mandáselo en privado.`)}</div>`;
  return pagina(st, { titulo: 'Usuarios', tab: 'usuarios' }, `<form data-form="agregar">${campo('nuevo', 'Agregar a alguien', '', 'required maxlength="30" autocomplete="off" placeholder="Su nombre"')}
    ${ls.length ? `<div class="field"><label for="sumar">Sumarlo a una lectura</label><select id="sumar"><option value="">Ninguna por ahora</option>${ls.map((l) => `<option value="${l.id}">${esc(l.titulo)}</option>`).join('')}</select></div>` : ''}${cta(st, 'Crear su link')}</form>
    ${!us ? '<p>Cargando…</p>' : us.length ? `<div class="users">${us.map(fila).join('')}</div>` : '<p>Todavía no hay nadie más.</p>'}`);
}
