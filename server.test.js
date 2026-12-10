const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');
const { createAdminServer } = require('./server');

const adminToken = {
    uid: 'uid-admin',
    email: 'centrotec.apc@gmail.com',
    email_verified: true,
    firebase: { sign_in_provider: 'google.com' }
};

function createAuth() {
    return {
        async verifyIdToken(token, checkRevoked) {
            assert.equal(checkRevoked, true);
            if (token === 'google-admin') return adminToken;
            if (token === 'google-user') {
                return {
                    uid: 'uid-user',
                    email: 'user@example.com',
                    email_verified: true,
                    firebase: { sign_in_provider: 'google.com' }
                };
            }
            throw Object.assign(new Error('invalid token'), { code: 'auth/invalid-id-token' });
        }
    };
}

async function withServer(server, operation) {
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    try {
        await operation(baseUrl);
    } finally {
        await new Promise((resolve, reject) => server.close((error) =>
            error ? reject(error) : resolve()
        ));
    }
}

async function establishAdminSession(baseUrl, idToken = 'google-admin', cookie) {
    const response = await fetch(`${baseUrl}/api/admin/session`, {
        method: 'POST',
        headers: {
            Origin: baseUrl,
            'Content-Type': 'application/json',
            ...(cookie ? { Cookie: cookie } : {})
        },
        body: JSON.stringify({ idToken })
    });
    return { response, cookie: response.headers.get('set-cookie')?.split(';')[0] };
}

async function validateAdminSession(baseUrl, idToken, cookie) {
    return fetch(`${baseUrl}/api/admin/session`, {
        method: 'POST',
        headers: {
            Origin: baseUrl,
            'Content-Type': 'application/json',
            ...(cookie ? { Cookie: cookie } : {})
        },
        body: JSON.stringify({ idToken, validateOnly: true })
    });
}

test('protege URLs administrativas e remove o login por usuário e senha', async () => {
    const server = createAdminServer();
    await withServer(server, async (baseUrl) => {
        const directPanel = await fetch(`${baseUrl}/admin/painel`, { redirect: 'manual' });
        assert.equal(directPanel.status, 303);
        assert.equal(directPanel.headers.get('location'), '/?login=google');

        const adminPath = await fetch(`${baseUrl}/admin`, { redirect: 'manual' });
        assert.equal(adminPath.status, 303);
        assert.equal(adminPath.headers.get('location'), '/?login=google');
        assert.equal((await fetch(`${baseUrl}/admin`, {
            method: 'POST',
            redirect: 'manual'
        })).status, 404);

        const home = await fetch(baseUrl);
        const html = await home.text();
        assert.equal(home.status, 200);
        assert.match(html, /name="techagenda-backend" content="local"/);
        assert.match(html, /Carregando painel administrativo\.\.\./);
        assert.doesNotMatch(html, /Tipo de usuário|cad-tipo|Administrador<\/option>/);
        assert.match(html, /<span id="texto-usuario-topo">Entrar<\/span>/);
        assert.doesNotMatch(html, /id="modalLogin"|Entrar no Sistema/);

        assert.equal((await fetch(`${baseUrl}/api/admin/dashboard`)).status, 401);
        const noToken = await fetch(`${baseUrl}/api/admin/session`, {
            method: 'POST',
            headers: { Origin: baseUrl, 'Content-Type': 'application/json' },
            body: '{}'
        });
        assert.equal(noToken.status, 401);

        const styles = await fetch(`${baseUrl}/admin.css`);
        assert.equal(styles.status, 200);
        assert.match(styles.headers.get('content-type'), /text\/css/);
        const manifest = await fetch(`${baseUrl}/manifest.webmanifest`);
        assert.equal(manifest.status, 200);
        assert.match(manifest.headers.get('content-type'), /application\/manifest\+json/);
        assert.match(await manifest.text(), /"name":\s*"TechAgenda"/);

        const serviceWorker = await fetch(`${baseUrl}/service-worker.js`);
        assert.equal(serviceWorker.status, 200);
        assert.match(serviceWorker.headers.get('content-type'), /javascript/);
        assert.match(await serviceWorker.text(), /\/api\//);

        const pwaIcon = await fetch(`${baseUrl}/imagens/pwa-icon-192.png`);
        assert.equal(pwaIcon.status, 200);
        assert.match(pwaIcon.headers.get('content-type'), /image\/png/);
        assert.equal((await fetch(`${baseUrl}/server.js`)).status, 404);
    });
});

test('somente o ID Token Google do UID autorizado cria sessão e libera o painel', async () => {
    const dashboard = {
        ambientes: [],
        reservas: [],
        resumo: { ambientes: 0, reservas: 0, ativas: 0 }
    };
    let adminReservationInput;
    let adminReservationActor;
    const server = createAdminServer({
        adminUid: 'uid-admin',
        firebaseAuth: createAuth(),
        firebaseStore: {
            async getDashboard() { return dashboard; },
            async listReservations() { return [{ id: 'reservation-1', usuario: 'Ana' }]; },
            async createAdminReservation(input, actor) {
                adminReservationInput = input;
                adminReservationActor = actor;
                return { id: 'admin-created-reservation' };
            }
        }
    });
    await withServer(server, async (baseUrl) => {
        const commonLogin = await establishAdminSession(baseUrl, 'google-user');
        assert.equal(commonLogin.response.status, 403);
        assert.match(commonLogin.response.headers.get('set-cookie'), /Max-Age=0/);
        assert.equal((await fetch(`${baseUrl}/api/admin/reservas`, {
            headers: { Cookie: commonLogin.cookie || '' }
        })).status, 401);

        assert.equal((await validateAdminSession(baseUrl, 'google-admin')).status, 401);
        assert.equal((await validateAdminSession(baseUrl, 'google-user')).status, 403);
        const noSession = await fetch(`${baseUrl}/api/admin/dashboard`);
        assert.equal(noSession.status, 401);
        assert.equal((await fetch(`${baseUrl}/api/admin/reservas`)).status, 401);

        const { response, cookie } = await establishAdminSession(baseUrl);
        assert.equal(response.status, 200);
        assert.match(response.headers.get('set-cookie'), /HttpOnly/);
        assert.match(response.headers.get('set-cookie'), /SameSite=Strict/);
        assert.equal((await validateAdminSession(baseUrl, 'google-admin', cookie)).status, 200);

        const revalidation = await establishAdminSession(baseUrl, 'google-admin', cookie);
        assert.equal(revalidation.response.status, 200);
        assert.equal(revalidation.response.headers.get('set-cookie'), null);
        assert.equal(revalidation.cookie, undefined);

        const panel = await fetch(`${baseUrl}/admin/painel`, {
            headers: { Cookie: cookie }
        });
        assert.equal(panel.status, 200);
        const panelHtml = await panel.text();
        assert.match(panelHtml, /name="techagenda-backend" content="local"/);
        assert.match(panelHtml, /Carregando painel administrativo\.\.\./);

        const protectedDashboard = await fetch(`${baseUrl}/api/admin/dashboard`, {
            headers: { Cookie: cookie }
        });
        assert.equal(protectedDashboard.status, 200);
        assert.deepEqual(await protectedDashboard.json(), dashboard);
        const protectedReservations = await fetch(`${baseUrl}/api/admin/reservas`, {
            headers: { Cookie: cookie }
        });
        assert.equal(protectedReservations.status, 200);
        assert.deepEqual(await protectedReservations.json(), [
            { id: 'reservation-1', usuario: 'Ana' }
        ]);
        const reservationInput = {
            ambienteId: 'biblioteca',
            dataReserva: '2026-11-20',
            horaInicio: '10:00',
            horaFim: '11:00',
            responsavelEmail: 'person@example.com'
        };
        const deniedCreation = await fetch(`${baseUrl}/api/admin/reservas`, {
            method: 'POST',
            headers: {
                Origin: baseUrl,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(reservationInput)
        });
        assert.equal(deniedCreation.status, 401);
        const adminCreation = await fetch(`${baseUrl}/api/admin/reservas`, {
            method: 'POST',
            headers: {
                Origin: baseUrl,
                Cookie: cookie,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(reservationInput)
        });
        assert.equal(adminCreation.status, 201);
        assert.deepEqual(await adminCreation.json(), { id: 'admin-created-reservation' });
        assert.deepEqual(adminReservationInput, reservationInput);
        assert.equal(adminReservationActor, 'uid-admin');

        const logout = await fetch(`${baseUrl}/api/admin/logout`, {
            method: 'POST',
            headers: { Origin: baseUrl, Cookie: cookie }
        });
        assert.equal(logout.status, 200);
        assert.match(logout.headers.get('set-cookie'), /Max-Age=0/);
        assert.equal((await fetch(`${baseUrl}/api/admin/dashboard`, {
            headers: { Cookie: cookie }
        })).status, 401);
        assert.equal((await validateAdminSession(baseUrl, 'google-admin', cookie)).status, 401);
        assert.equal((await fetch(`${baseUrl}/admin/painel`, {
            headers: { Cookie: cookie },
            redirect: 'manual'
        })).status, 303);
    });
});

test('recusa corpos JSON acima do limite antes de executar a operação administrativa', async () => {
    let operationCalled = false;
    const server = createAdminServer({
        adminUid: 'uid-admin',
        firebaseAuth: createAuth(),
        firebaseStore: {
            async saveEnvironment() {
                operationCalled = true;
            }
        }
    });
    await withServer(server, async (baseUrl) => {
        const { response, cookie } = await establishAdminSession(baseUrl);
        assert.equal(response.status, 200);
        const oversized = await fetch(`${baseUrl}/api/admin/ambientes`, {
            method: 'POST',
            headers: {
                Cookie: cookie,
                Origin: baseUrl,
                'Content-Type': 'application/json'
            },
            body: 'x'.repeat(128 * 1024 + 1)
        });
        assert.equal(oversized.status, 413);
        assert.match((await oversized.json()).error, /excede o limite/);
        assert.equal(operationCalled, false);
    });
});

test('o botão Entrar inicia a autenticação sem modal intermediário', () => {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const styles = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8');

    assert.match(html, /id="btn-status-usuario" onclick="alternarAutenticacaoUsuario\(\)"/);
    assert.doesNotMatch(html, /id="modalLogin"|Entrar no Sistema|Continuar com Google/);
    assert.match(html, /id="menu-lista" hidden/);
    assert.match(html, /id="btn-confirmacao-lista"[^>]*hidden/);
    assert.match(html, /Carregando painel administrativo\.\.\./);
    assert.match(html, /admin-panel-pending/);
    assert.doesNotMatch(html, /Tipo de usuário|cad-tipo|value="Administrador"/);
    assert.doesNotMatch(script, /selecionarTipoUsuario|claims\.admin/);
    assert.match(script, /iniciarSessaoAdminServidor/);
    assert.match(script, /getIdToken\(\)/);
    assert.match(script, /history\.replaceState\(null, '', '\/admin\/painel'\)/);
    assert.match(styles, /html\.admin-panel-pending \.admin-panel-loading/);
    assert.match(script, /sectionId === 'lista' && !temAcessoAdministrativo\(\)/);
});

test('login Google impede pop-ups simultâneos e informa o cancelamento', async () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('async function realizarLoginGoogle(');
    const end = script.indexOf('async function sairDaConta(', start);
    assert.ok(start >= 0 && end > start, 'encontrou a implementação de login Google');

    let popupCalls = 0;
    let rejectPopup;
    let popupResult = new Promise((resolve, reject) => {
        rejectPopup = reject;
    });
    const dialogs = [];
    const browser = {
        loginGoogleEmAndamento: false,
        window: {
            firebaseAuth: {},
            firebaseAuthApi: {
                browserLocalPersistence: 'local',
                async setPersistence() {},
                GoogleAuthProvider: function GoogleAuthProvider() {},
                signInWithPopup() {
                    popupCalls += 1;
                    return popupResult;
                }
            },
            db: {},
            firestore: {}
        },
        console: { error() {} },
        mostrarErroAutenticacao(message) {
            dialogs.push(message);
            return Promise.resolve();
        }
    };
    const login = vm.runInNewContext(
        `${script.slice(start, end)}; realizarLoginGoogle;`,
        browser
    );

    const firstAttempt = login();
    const secondAttempt = login();
    await new Promise(setImmediate);
    assert.equal(popupCalls, 1);

    rejectPopup(Object.assign(new Error('closed'), { code: 'auth/popup-closed-by-user' }));
    await Promise.all([firstAttempt, secondAttempt]);
    assert.deepEqual(dialogs, ['A janela do Google foi fechada antes de concluir o login.']);
    assert.equal(browser.loginGoogleEmAndamento, false);

    popupResult = Promise.resolve();
    await login();
    assert.equal(popupCalls, 2);
});

test('a lista de reservas exige acesso administrativo', async () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('async function atualizarTabela()');
    const end = script.indexOf('function configurarFiltrosLista()', start);
    assert.ok(start >= 0 && end > start, 'encontrou a atualização administrativa da lista');
    assert.match(script.slice(start, end), /if \(!temAcessoAdministrativo\(\)\)/);
    assert.match(script.slice(start, end), /apiNetlifyAdmin\('listReservations'\)/);
    assert.match(script.slice(start, end), /\/api\/admin\/reservas/);
    assert.doesNotMatch(script, /public-reservations/);
    const atualizarTabela = vm.runInNewContext(
        `${script.slice(start, end)}; atualizarTabela;`,
        {
            temAcessoAdministrativo: () => false,
            atualizarVisibilidadeMenuAdmin() {},
            showSection() {},
            document: {
                querySelector(selector) {
                    if (selector === '.nav-links li') return null;
                    throw new Error('A consulta protegida não deve ser acessada.');
                }
            }
        }
    );

    await atualizarTabela();
});

test('abre a Lista ao autenticar ou restaurar sessão administrativa na página inicial', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function detectarLoginRecente(');
    const end = script.indexOf('async function carregarReservasDisponibilidade(', start);
    assert.ok(start >= 0 && end > start, 'encontrou a detecção de login recente');
    const detectarLoginRecente = vm.runInNewContext(
        `let estadoInicialAutenticacaoRecebido = false;
        let usuarioEstavaAutenticado = false;
        ${script.slice(start, end)}
        detectarLoginRecente;`
    );

    assert.equal(detectarLoginRecente({ uid: 'uid-admin-restaurado' }), false);
    assert.equal(detectarLoginRecente({ uid: 'uid-admin-restaurado' }), false);

    const novaSessao = vm.runInNewContext(
        `let estadoInicialAutenticacaoRecebido = false;
        let usuarioEstavaAutenticado = false;
        ${script.slice(start, end)}
        detectarLoginRecente;`
    );
    assert.equal(novaSessao(null), false);
    assert.equal(novaSessao({ uid: 'uid-admin' }), true);

    const authCheck = script.indexOf('isAdmin = await iniciarSessaoAdminServidor(firebaseUser);');
    const adminBranchStart = script.indexOf('if (isAdmin) {', authCheck);
    const adminBranchEnd = script.indexOf('const resultadoPerfil = await perfilPromise;', adminBranchStart);
    const adminBranch = script.slice(adminBranchStart, adminBranchEnd);
    assert.ok(authCheck >= 0 && adminBranchStart > authCheck && adminBranchEnd > adminBranchStart);
    assert.match(adminBranch, /if \(loginRecemConcluido\)[\s\S]*?showSection\('lista'\)/);
    assert.match(adminBranch, /else if \(openUserReservations\)[\s\S]*?showSection\('minhas-reservas'\)[\s\S]*?else\s*\{\s*showSection\('lista'\);/);
    assert.doesNotMatch(adminBranch, /history\.replaceState/);
    const adminRouteStart = script.indexOf('if (adminPanelRoute) {');
    const adminRouteEnd = script.indexOf('const perfilPromise = obterOuCriarPerfil(firebaseUser)', adminRouteStart);
    assert.match(script.slice(adminRouteStart, adminRouteEnd), /showSection\('administracao'\)/);
    const showSectionStart = script.indexOf('function showSection(');
    const showSectionEnd = script.indexOf('// Atalho do botão "Agendar"', showSectionStart);
    assert.match(script.slice(showSectionStart, showSectionEnd), /sectionId === 'administracao' && temAcessoAdministrativo\(\)[\s\S]*?replaceState\(null, '', '\/admin\/painel'\)/);
    assert.match(script.slice(showSectionStart, showSectionEnd), /isNetlifyAdminPanelRoute\(\)[\s\S]*?replaceState\(null, '', '\/'\)/);
    const commonBranchEnd = script.indexOf('} catch (error) {', adminBranchEnd);
    assert.doesNotMatch(script.slice(adminBranchEnd, commonBranchEnd), /showSection\('lista'\)/);
});

test('filtro da Lista inicia na data de Fortaleza e aceita data manual ou vazia', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const dateStart = script.indexOf('function obterDataAtualCentroTecnologico(');
    const dateEnd = script.indexOf('async function atualizarTabela(', dateStart);
    assert.ok(dateStart >= 0 && dateEnd > dateStart, 'encontrou os helpers de data da Lista');

    const filter = { value: '' };
    class FixedDate extends Date {
        constructor(...args) {
            super(...(args.length ? args : ['2026-12-08T02:30:00.000Z']));
        }
    }
    const dates = vm.runInNewContext(
        `${script.slice(dateStart, dateEnd)}
        ({ obterDataAtualCentroTecnologico, definirDataInicialFiltroLista });`,
        {
            Date: FixedDate,
            Intl,
            document: { getElementById: () => filter }
        }
    );
    assert.equal(dates.obterDataAtualCentroTecnologico(new Date('2026-12-08T02:30:00.000Z')), '2026-12-07');
    dates.definirDataInicialFiltroLista();
    assert.equal(filter.value, '2026-12-07');

    const configureStart = script.indexOf('function configurarFiltrosLista(');
    const configureEnd = script.indexOf('function situacaoReservaLista(', configureStart);
    const renderStart = script.indexOf('function renderizarListaReservas(', configureEnd);
    const renderEnd = script.indexOf('function criarLinhaReservaLista(', renderStart);
    const reservations = [
        { usuario: 'Ana', ambiente: 'Biblioteca', data: '2026-12-07', situacao: 'ativa' },
        { usuario: 'Bruno', ambiente: 'Sala 01', data: '2026-12-08', situacao: 'ativa' },
        { usuario: 'Carla', ambiente: 'Biblioteca', data: '2026-12-08', situacao: 'cancelada' },
        { usuario: 'Daniel', ambiente: 'Sala 01', data: '2026-12-06', situacao: 'concluida' }
    ];
    const dateButtons = ['-1', '1'].map((offset) => ({
        dataset: { listDateOffset: offset },
        disabled: false,
        addEventListener(type, handler) { this.listeners[type] = handler; },
        listeners: {}
    }));
    const controls = {
        'lista-pesquisa': {
            value: '',
            addEventListener(type, handler) { this.listeners[type] = handler; },
            listeners: {}
        },
        'lista-filtro-ambiente': {
            value: '',
            addEventListener(type, handler) { this.listeners[type] = handler; },
            listeners: {}
        },
        'lista-filtro-data': {
            value: '',
            disabled: false,
            listeners: {},
            addEventListener(type, handler) { this.listeners[type] = handler; }
        },
        'lista-filtro-situacao': {
            value: '',
            addEventListener(type, handler) { this.listeners[type] = handler; },
            listeners: {}
        },
        'lista-exibir-todas': {
            checked: false,
            addEventListener(type, handler) { this.listeners[type] = handler; },
            listeners: {}
        },
        'lista-resultado-count': {}
    };
    const tbody = {
        children: [],
        replaceChildren() { this.children = []; },
        appendChild(row) { this.children.push(row); },
        insertRow() {
            const row = {
                cells: [],
                insertCell() {
                    const cell = {};
                    this.cells.push(cell);
                    return cell;
                }
            };
            this.children.push(row);
            return row;
        }
    };
    const list = vm.runInNewContext(
        `let todasAsReservas = ${JSON.stringify(reservations)};
        ${script.slice(dateStart, dateEnd)}
        ${script.slice(configureStart, configureEnd)}
        ${script.slice(renderStart, renderEnd)}
        ({ configurarFiltrosLista, renderizarListaReservas });`,
        {
            document: {
                querySelector: () => tbody,
                getElementById: (id) => controls[id],
                querySelectorAll: (selector) => selector === '[data-list-date-offset]' ? dateButtons : []
            },
            extrairIntervaloReserva(reserva) {
                return {
                    dataStr: reserva.data,
                    inicio: new Date(`${reserva.data}T10:00:00-03:00`)
                };
            },
            situacaoReservaLista: (reserva) => reserva.situacao,
            criarLinhaReservaLista: (reserva) => ({ reserva })
        }
    );
    list.configurarFiltrosLista();
    assert.equal(controls['lista-filtro-data'].disabled, false);

    controls['lista-filtro-data'].value = '2026-12-08';
    controls['lista-filtro-data'].listeners.change();
    assert.deepEqual(tbody.children.map((row) => row.reserva.usuario), ['Bruno', 'Carla']);

    controls['lista-filtro-data'].value = '2026-01-01';
    dateButtons[0].listeners.click();
    assert.equal(controls['lista-filtro-data'].value, '2025-12-31');
    dateButtons[1].listeners.click();
    assert.equal(controls['lista-filtro-data'].value, '2026-01-01');

    controls['lista-filtro-data'].value = '2026-12-07';
    controls['lista-filtro-ambiente'].value = 'Biblioteca';
    controls['lista-pesquisa'].value = 'Carla';
    controls['lista-filtro-situacao'].value = 'cancelada';
    controls['lista-exibir-todas'].checked = true;
    controls['lista-exibir-todas'].listeners.change();
    assert.equal(controls['lista-filtro-data'].disabled, true);
    assert.deepEqual(dateButtons.map((button) => button.disabled), [true, true]);
    assert.deepEqual(tbody.children.map((row) => row.reserva.usuario), ['Carla']);
    assert.equal(controls['lista-resultado-count'].textContent, 'Exibindo 1 de 4 reservas');

    controls['lista-pesquisa'].value = '';
    controls['lista-filtro-ambiente'].value = '';
    controls['lista-filtro-situacao'].value = '';
    list.renderizarListaReservas();
    assert.deepEqual(tbody.children.map((row) => row.reserva.usuario),
        ['Daniel', 'Ana', 'Bruno', 'Carla']);
    assert.equal(controls['lista-resultado-count'].textContent, 'Exibindo 4 de 4 reservas');

    controls['lista-exibir-todas'].checked = false;
    controls['lista-exibir-todas'].listeners.change();
    assert.equal(controls['lista-filtro-data'].disabled, false);
    assert.deepEqual(dateButtons.map((button) => button.disabled), [false, false]);
    assert.equal(controls['lista-filtro-data'].value, '2026-12-07');
    assert.deepEqual(tbody.children.map((row) => row.reserva.usuario), ['Ana']);

    const openList = script.slice(script.indexOf("if (sectionId === 'lista') {"));
    const updateStart = script.indexOf('async function atualizarTabela()');
    const updateEnd = script.indexOf('function configurarFiltrosLista()', updateStart);
    assert.match(openList, /definirDataInicialFiltroLista\(\);\s*atualizarTabela\(\);/);
    assert.doesNotMatch(script.slice(updateStart, updateEnd), /definirDataInicialFiltroLista/);
});

test('colunas da Lista mantêm ordem e rótulos responsivos com motivo no responsável', () => {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const tableStart = html.indexOf('<table id="tabela-reservas"');
    const tableEnd = html.indexOf('</table>', tableStart);
    const headers = [...html.slice(tableStart, tableEnd).matchAll(/<th scope="col">([^<]+)<\/th>/g)]
        .map((match) => match[1]);
    assert.deepEqual(headers, ['Ambiente', 'Responsável', 'Data e horário', 'Situação']);
    assert.match(html, /data-list-date-offset="-1" aria-label="Dia anterior"/);
    assert.match(html, /data-list-date-offset="1" aria-label="Próximo dia"/);
    assert.match(html, /id="lista-exibir-todas" type="checkbox"/);

    const rowStart = script.indexOf('function criarLinhaReservaLista(');
    const rowEnd = script.indexOf('function abrirModalConfirmacao(', rowStart);
    assert.ok(rowStart >= 0 && rowEnd > rowStart, 'encontrou o renderizador das linhas');
    const createRow = vm.runInNewContext(
        `${script.slice(rowStart, rowEnd)}; criarLinhaReservaLista;`,
        {
            document: {
                createElement(tagName) {
                    return {
                        tagName,
                        children: [],
                        dataset: {},
                        appendChild(child) { this.children.push(child); },
                        append(...children) { this.children.push(...children); },
                        setAttribute() {}
                    };
                },
                createTextNode(textContent) { return { textContent }; }
            },
            extrairIntervaloReserva: () => ({
                inicio: new Date('2026-12-08T10:00:00.000Z'),
                horaInicio: '07:00',
                horaFim: '08:00'
            }),
            situacaoReservaLista: () => 'ativa'
        }
    );
    const row = createRow({
        ambiente: 'Biblioteca',
        usuario: 'Ana',
        motivo: 'Estudo em grupo'
    });
    assert.deepEqual(Array.from(row.children, (cell) => cell.dataset.label), headers);
    assert.equal(row.children[1].children[1].textContent, 'Estudo em grupo');
    assert.match(html, /id="mobile-nav-lista"[^>]*data-mobile-section="lista"/);
    assert.match(html, /id="mobile-nav-admin"[^>]*data-mobile-section="administracao"/);
    assert.doesNotMatch(html, /mobile-admin-menu/);
    assert.match(fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8'),
        /mobile-nav-item\.active/);
});

test('menu distingue papéis após autorização e restaura opções comuns ao sair', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function atualizarVisibilidadeMenuAdmin(');
    const end = script.indexOf('function mostrarPainelAdminBloqueado(', start);
    assert.ok(start >= 0 && end > start, 'encontrou a atualização do menu por papel');

    const ids = [
        'menu-admin',
        'menu-lista',
        'menu-minhas-reservas',
        'menu-falar',
        'mobile-nav-lista',
        'mobile-nav-admin',
        'mobile-nav-minhas-reservas',
        'mobile-nav-falar',
        'btn-confirmacao-lista'
    ];
    const items = Object.fromEntries(ids.map((id) => [id, { hidden: false }]));
    const atualizarMenu = vm.runInNewContext(
        `${script.slice(start, end)}; atualizarVisibilidadeMenuAdmin;`,
        { document: { getElementById: (id) => items[id] || null } }
    );

    atualizarMenu(true);
    for (const id of ['menu-minhas-reservas', 'menu-falar', 'mobile-nav-minhas-reservas', 'mobile-nav-falar']) {
        assert.equal(items[id].hidden, true, `${id} fica oculto para administradores`);
    }
    for (const id of ['menu-admin', 'menu-lista', 'mobile-nav-lista', 'mobile-nav-admin']) {
        assert.equal(items[id].hidden, false, `${id} fica visível para administradores`);
    }

    atualizarMenu(false);
    for (const id of ['menu-minhas-reservas', 'menu-falar', 'mobile-nav-minhas-reservas', 'mobile-nav-falar']) {
        assert.equal(items[id].hidden, false, `${id} volta para usuários comuns`);
    }
    for (const id of ['menu-admin', 'menu-lista', 'mobile-nav-lista', 'mobile-nav-admin']) {
        assert.equal(items[id].hidden, true, `${id} fica oculto para usuários comuns`);
    }

    const backendCheck = script.indexOf('isAdmin = await iniciarSessaoAdminServidor(firebaseUser);');
    const adminDecision = script.indexOf('if (isAdmin) {', backendCheck);
    assert.ok(backendCheck >= 0 && adminDecision > backendCheck);
    assert.ok(script.indexOf('atualizarVisibilidadeMenuAdmin(true)', adminDecision) > adminDecision);
});

test('parser de reservas entende o formato de data usado pelo backend', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function extrairIntervaloReserva(res)');
    const end = script.indexOf('// Verifica se um determinado período', start);
    assert.ok(start >= 0 && end > start, 'encontrou o parser dos intervalos');
    const extrairIntervaloReserva = vm.runInNewContext(
        `${script.slice(start, end)}; extrairIntervaloReserva;`
    );

    const interval = extrairIntervaloReserva({
        data: '20/11/2026 das 08:00 às 09:00'
    });

    assert.equal(interval.dataStr, '2026-11-20');
    assert.equal(interval.horaInicio, '08:00');
    assert.equal(interval.horaFim, '09:00');
});

test('os seletores personalizados usam dinamicamente o expediente e mantêm término posterior', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const dateStart = script.indexOf('function normalizarDataReserva(value)');
    const timeStart = script.indexOf('function normalizarHoraReserva(value)', dateStart);
    const limitsStart = script.indexOf('function limitesHoraReserva(input)', timeStart);
    const readDateStart = script.indexOf('function lerDataReserva()', limitsStart);
    assert.ok(dateStart >= 0 && timeStart > dateStart && limitsStart > timeStart);
    assert.ok(readDateStart > limitsStart, 'encontrou a leitura dos limites');

    const elements = {
        'select-ambiente': { value: 'Biblioteca' },
        'hora-inicio': { value: '19:00' }
    };
    const environments = [{
        nome: 'Biblioteca',
        abertura: '08:00',
        fechamento: '22:00'
    }];
    const context = {
        document: { getElementById: (id) => elements[id] || null },
        ambientesCadastrados: environments
    };
    vm.runInNewContext(
        `${script.slice(dateStart, timeStart)}\n${script.slice(timeStart, limitsStart)}\n${script.slice(limitsStart, readDateStart)}; ({ normalizarDataReserva, normalizarHoraReserva, limitesHoraReserva });`,
        context
    );
    const helpers = context;

    assert.equal(helpers.normalizarDataReserva('20/11/2026'), '2026-11-20');
    assert.equal(helpers.normalizarDataReserva('20112026'), '2026-11-20');
    assert.equal(helpers.normalizarDataReserva('31/02/2026'), '');
    assert.equal(helpers.normalizarHoraReserva('14:37'), '14:37');
    assert.equal(helpers.normalizarHoraReserva('1437'), '14:37');
    assert.equal(helpers.normalizarHoraReserva('24:00'), '');
    assert.equal(helpers.limitesHoraReserva({ id: 'hora-inicio' }).max, '21:59');
    assert.equal(helpers.limitesHoraReserva({ id: 'hora-fim' }).min, '19:01');
    assert.equal(helpers.limitesHoraReserva({ id: 'hora-fim' }).max, '22:00');
    environments[0].fechamento = '18:00';
    assert.equal(helpers.limitesHoraReserva({ id: 'hora-inicio' }).max, '17:59');
});

test('Dia inteiro preenche os períodos, pode ser desmarcado e rejeita ambientes incompatíveis', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function alternarDiaInteiro()');
    const end = script.indexOf('// Chamado ao alterar a data', start);
    assert.ok(start >= 0 && end > start, 'encontrou o seletor de dia inteiro');

    const elements = {
        'btn-dia-inteiro': {
            pressed: 'false',
            getAttribute() { return this.pressed; },
            setAttribute(name, value) { if (name === 'aria-pressed') this.pressed = value; }
        },
        'hora-inicio': { value: '', removeAttribute() {} },
        'hora-fim': { value: '', removeAttribute() {} },
        'select-ambiente': { value: 'Biblioteca' }
    };
    const calls = { alert: '', grade: 0, validation: 0 };
    const environment = {
        nome: 'Biblioteca',
        ativo: true,
        abertura: '08:00',
        fechamento: '22:00',
        diasDisponiveis: [0, 1, 2, 3, 4, 5, 6]
    };
    const toggle = vm.runInNewContext(`${script.slice(start, end)}; alternarDiaInteiro;`, {
        document: { getElementById: (id) => elements[id] || null },
        ambientesCadastrados: [environment],
        lerDataReserva: () => '2026-11-20',
        getHojeFormatado: () => '2026-11-17',
        sincronizarCamposLegados() {},
        limparAlertaReserva() {},
        carregarGradeHorarios() { calls.grade += 1; },
        aoMudarHorarioManual() { calls.validation += 1; },
        mostrarAlertaReserva(_type, message) { calls.alert = message; },
        Date
    });
    toggle();

    assert.equal(elements['btn-dia-inteiro'].pressed, 'true');
    assert.equal(elements['hora-inicio'].value, '08:00');
    assert.equal(elements['hora-fim'].value, '18:00');
    assert.equal(calls.validation, 1);
    toggle();
    assert.equal(elements['btn-dia-inteiro'].pressed, 'false');
    assert.equal(elements['hora-inicio'].value, '');
    assert.equal(elements['hora-fim'].value, '');

    environment.abertura = '09:00';
    toggle();
    assert.equal(elements['btn-dia-inteiro'].pressed, 'false');
    assert.match(calls.alert, /não comporta o período do dia inteiro/);
});

test('a grade mostra somente manhã e tarde e não oferece o horário de almoço', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function carregarGradeHorarios()');
    const end = script.indexOf('// Ao clicar em um slot livre', start);
    const normalizeStart = script.indexOf('function normalizarDataReserva(value)');
    const normalizeEnd = script.indexOf('function normalizarHoraReserva(value)', normalizeStart);
    const readDateStart = script.indexOf('function lerDataReserva()', normalizeEnd);
    const readDateEnd = script.indexOf('function criarBotaoSeletor', readDateStart);
    assert.ok(start >= 0 && end > start, 'encontrou a renderização da grade');
    assert.ok(normalizeStart >= 0 && normalizeEnd > normalizeStart, 'encontrou a normalização da data');
    assert.ok(readDateStart >= 0 && readDateEnd > readDateStart, 'encontrou a leitura da data');

    const elements = {
        'container-grade-turnos': { scrollTop: 0, innerHTML: '' },
        'data-reserva': { value: '2026-11-20' },
        'select-ambiente': { value: 'Biblioteca' },
        'texto-data-selecionada': {},
        'titulo-grade-disponibilidade': {},
        'hora-inicio': { value: '' },
        'hora-fim': { value: '' }
    };
    const environment = {
        id: 'biblioteca',
        nome: 'Biblioteca',
        ativo: true,
        diasDisponiveis: [5],
        abertura: '08:00',
        fechamento: '18:00'
    };
    const context = {
        document: { getElementById: (id) => elements[id] || null },
        ambientesCadastrados: [environment],
        Date,
        getHojeFormatado: () => '2026-11-17',
        formatarDataBR: (date) => date,
        horaEmMinutos: (time) => {
            const [hours, minutes] = time.split(':').map(Number);
            return hours * 60 + minutes;
        },
        minutosEmHora: (minutes) =>
            `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`,
        disponibilidadeCarregada: true,
        limitesAgendamentos: { biblioteca: 15 },
        contarReservasSobrepostas: () => 3,
        verificarConflito: () => null
    };
    vm.runInNewContext(
        `${script.slice(normalizeStart, normalizeEnd)}\n${script.slice(readDateStart, readDateEnd)}\n${script.slice(start, end)}; carregarGradeHorarios;`,
        context
    );
    const render = context.carregarGradeHorarios;

    render();

    const html = elements['container-grade-turnos'].innerHTML;
    assert.equal((html.match(/class="bloco-turno"/g) || []).length, 2);
    assert.match(html, /Turno da Manhã/);
    assert.match(html, /Turno da Tarde/);
    assert.doesNotMatch(html, /Intervalo \/ Transição/);
    assert.doesNotMatch(html, /data-inicio="12:00"[^>]*data-fim="13:00"/);
    assert.match(html, /12 de 15 vagas disponíveis/);
    environment.fechamento = '22:00';
    render();
    assert.match(elements['container-grade-turnos'].innerHTML, /data-inicio="19:00"[^>]*data-fim="20:00"/);
    assert.match(elements['container-grade-turnos'].innerHTML, /data-inicio="21:00"[^>]*data-fim="22:00"/);
    assert.match(script, /if \(!diaInteiro && reservaCruzaIntervaloAlmoco\(horaInicio, horaFim\)\)/);
});

test('identificação pós-login exibe Usuário sem alterar o tipo interno do perfil', () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function atualizarInterfaceUsuario()');
    const end = script.indexOf('function abrirInformacao', start);
    assert.ok(start >= 0 && end > start, 'encontrou a atualização do usuário no topo');

    const text = {};
    const icon = {};
    const avatar = { removeAttribute() {} };
    const statusButton = { style: {} };
    const browser = {
        window: { innerWidth: 1024 },
        document: {
            getElementById(id) {
                return {
                    'texto-usuario-topo': text,
                    'icone-login-topo': icon,
                    'avatar-usuario-topo': avatar,
                    'btn-status-usuario': statusButton
                }[id] || null;
            }
        },
        isNetlifyAdminPanelRoute: () => false,
        usuarioLogado: {
            nome: 'Ana Silva',
            tipo: 'Aluno',
            fotoURL: ''
        }
    };
    const atualizarInterfaceUsuario = vm.runInNewContext(
        `${script.slice(start, end)}; atualizarInterfaceUsuario;`,
        browser
    );

    atualizarInterfaceUsuario();

    assert.equal(text.innerText, 'Ana (Usuário) | Sair');
    assert.equal(browser.usuarioLogado.tipo, 'Aluno');
});

test('sincroniza logout Google, revoga sessão administrativa e restaura botão Entrar', async () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const getFunction = (name, nextName) => {
        const start = script.indexOf(`function ${name}(`);
        const syncDeclaration = nextName === 'apiNetlifyAdmin'
            ? `async function ${nextName}(`
            : `function ${nextName}(`;
        const end = script.indexOf(syncDeclaration, start);
        assert.ok(start >= 0 && end > start, `encontrou ${name}`);
        return script.slice(start, end);
    };
    const getAsyncFunction = (name, nextName) => {
        const start = script.indexOf(`async function ${name}(`);
        const end = script.indexOf(`function ${nextName}(`, start);
        assert.ok(start >= 0 && end > start, `encontrou ${name}`);
        return script.slice(start, end);
    };
    const statusButton = { style: { display: 'none' } };
    const label = {};
    const icon = {};
    const avatar = { removeAttribute(name) { this.removedAttribute = name; } };
    const adminMenu = {};
    const order = [];
    const dialogs = [];
    const browser = {
        window: {
            innerWidth: 1024,
            techAgendaFirebaseAdmin: false,
            techAgendaNetlifyAdminSession: true,
            techAgendaAdminSession: false,
            techAgendaBackend: 'netlify',
            location: {
                pathname: '/admin/painel',
                replace(destination) {
                    this.destination = destination;
                    this.pathname = '/';
                }
            },
            firebaseAuth: { currentUser: { uid: 'uid-admin' } },
            firebaseAuthApi: {
                async signOut(auth) {
                    order.push('google-signout');
                    auth.currentUser = null;
                }
            }
        },
        document: {
            getElementById(id) {
                return {
                    'texto-usuario-topo': label,
                    'icone-login-topo': icon,
                    'avatar-usuario-topo': avatar,
                    'btn-status-usuario': statusButton,
                    'menu-admin': adminMenu
                }[id] || null;
            }
        },
        usuarioLogado: {
            uid: 'uid-admin',
            nome: 'Administradora',
            tipo: 'Aluno',
            fotoURL: 'https://example.test/avatar.png'
        },
        async encerrarSessaoAdminServidor() {
            order.push('server-session-revoked');
        },
        async mostrarDialogoTechAgenda(options) {
            dialogs.push(options);
            return true;
        },
        atualizarVisibilidadeMenuAdmin(visible) {
            adminMenu.hidden = !visible;
        },
        alert(message) {
            throw new Error(message);
        },
        console
    };
    const source = [
        getFunction('isAdminRoute', 'isNetlifyAdminPanelRoute'),
        getFunction('isNetlifyAdminPanelRoute', 'temAcessoAdministrativo'),
        getAsyncFunction('sairDaConta', 'atualizarInterfaceUsuario'),
        getFunction('sincronizarEstadoAutenticacao', 'apiNetlifyAdmin'),
        getFunction('atualizarInterfaceUsuario', 'abrirInformacao'),
        'sairDaConta;'
    ].join('\n');
    const logout = vm.runInNewContext(source, browser);

    await logout();

    assert.deepEqual(order, ['server-session-revoked', 'google-signout']);
    assert.equal(dialogs.length, 1);
    assert.equal(dialogs[0].titulo, 'Encerrar sessão?');
    assert.equal(dialogs[0].textoConfirmar, 'Sim, sair');
    assert.equal(dialogs[0].cancelavel, true);
    assert.equal(browser.usuarioLogado, null);
    assert.equal(browser.window.techAgendaNetlifyAdminSession, false);
    assert.equal(browser.window.techAgendaAdminSession, false);
    assert.equal(browser.window.techAgendaFirebaseAdmin, false);
    assert.equal(adminMenu.hidden, true);
    assert.equal(label.innerText, 'Entrar');
    assert.equal(statusButton.hidden, false);
    assert.equal(statusButton.style.display, '');
    assert.equal(icon.hidden, false);
    assert.equal(avatar.hidden, true);
    assert.equal(browser.window.location.destination, '/?login=google');
});

test('confirma antes de abrir o prompt oficial de instalação e mantém o botão até a instalação real', async () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function configurarInstalacaoPwa()');
    const end = script.indexOf('\nfunction ', start + 1);
    assert.ok(start >= 0 && end > start, 'encontrou a configuração da instalação PWA');

    const listeners = {};
    const buttonListeners = {};
    const dialogs = [];
    const button = {
        hidden: true,
        addEventListener(type, listener) {
            buttonListeners[type] = listener;
        }
    };
    let confirmDialog;
    const browser = {
        window: {
            location: { pathname: '/', protocol: 'https:', hostname: 'techagenda.test' },
            addEventListener(type, listener) {
                listeners[type] = listener;
            },
            matchMedia() {
                return { matches: false, addEventListener() {} };
            }
        },
        navigator: {
            userAgent: 'Mozilla/5.0 (Linux; Android 14) Chrome/120.0.0.0 Mobile Safari/537.36',
            platform: 'Linux armv8l',
            maxTouchPoints: 0
        },
        document: {
            getElementById(id) {
                return id === 'btn-instalar-app' ? button : null;
            }
        },
        mostrarDialogoTechAgenda(options) {
            dialogs.push(options);
            return new Promise((resolve) => {
                confirmDialog = resolve;
            });
        },
        console
    };
    const configure = vm.runInNewContext(
        `${script.slice(start, end)}; configurarInstalacaoPwa;`,
        browser
    );
    configure();

    let prevented = false;
    let promptCalls = 0;
    listeners.beforeinstallprompt({
        preventDefault() {
            prevented = true;
        },
        prompt() {
            promptCalls += 1;
            return Promise.resolve();
        },
        userChoice: Promise.resolve({ outcome: 'accepted' })
    });
    assert.equal(prevented, true);
    assert.equal(button.hidden, false);

    const cancelledInstall = buttonListeners.click();
    await new Promise(setImmediate);
    assert.equal(promptCalls, 0);
    assert.equal(dialogs[0].titulo, 'Instalar aplicativo?');
    assert.equal(dialogs[0].textoCancelar, 'Cancelar');
    assert.equal(dialogs[0].textoConfirmar, 'Instalar');
    assert.equal(dialogs[0].icone, 'instalar');
    assert.equal(dialogs[0].mostrarLogo, true);
    assert.match(dialogs[0].mensagem, /Instale o TechAgenda no seu dispositivo/);
    confirmDialog(false);
    await cancelledInstall;
    assert.equal(promptCalls, 0);

    const confirmedInstall = buttonListeners.click();
    await new Promise(setImmediate);
    assert.equal(promptCalls, 0);
    confirmDialog(true);
    await confirmedInstall;
    assert.equal(promptCalls, 1);
    assert.equal(button.hidden, false);

    listeners.appinstalled();
    assert.equal(button.hidden, true);
});

test('mostra instruções manuais em navegadores sem beforeinstallprompt e oculta se já instalado', async () => {
    const script = fs.readFileSync(path.join(__dirname, 'script.js'), 'utf8');
    const start = script.indexOf('function configurarInstalacaoPwa()');
    const end = script.indexOf('\nfunction ', start + 1);
    const listeners = {};
    const buttonListeners = {};
    const dialogs = [];
    const button = {
        hidden: true,
        addEventListener(type, listener) {
            buttonListeners[type] = listener;
        }
    };
    let confirmDialog;
    const browser = {
        window: {
            location: { pathname: '/', protocol: 'https:', hostname: 'techagenda.test' },
            addEventListener(type, listener) {
                listeners[type] = listener;
            },
            matchMedia() {
                return { matches: false, addEventListener() {} };
            }
        },
        navigator: {
            userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1',
            platform: 'iPhone',
            maxTouchPoints: 5
        },
        document: {
            getElementById(id) {
                return id === 'btn-instalar-app' ? button : null;
            }
        },
        mostrarDialogoTechAgenda(options) {
            dialogs.push(options);
            return new Promise((resolve) => {
                confirmDialog = resolve;
            });
        },
        console
    };
    const configure = vm.runInNewContext(
        `${script.slice(start, end)}; configurarInstalacaoPwa;`,
        browser
    );
    configure();
    assert.equal(button.hidden, false);

    const manualInstructions = buttonListeners.click();
    await new Promise(setImmediate);
    assert.equal(dialogs[0].titulo, 'Instalar aplicativo?');
    assert.match(dialogs[0].mensagem, /Safari.*Compartilhar.*Adicionar à Tela de Início/);
    assert.equal(dialogs[0].textoConfirmar, 'Entendi');
    confirmDialog(true);
    await manualInstructions;

    const installedBrowser = {
        ...browser,
        window: {
            ...browser.window,
            matchMedia() {
                return { matches: true, addEventListener() {} };
            }
        }
    };
    const installedButton = {
        hidden: false,
        addEventListener(type, listener) {
            buttonListeners[type] = listener;
        }
    };
    installedBrowser.document = {
        getElementById(id) {
            return id === 'btn-instalar-app' ? installedButton : null;
        }
    };
    vm.runInNewContext(
        `${script.slice(start, end)}; configurarInstalacaoPwa();`,
        installedBrowser
    );
    assert.equal(installedButton.hidden, true);
});
