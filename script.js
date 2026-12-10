// ==========================================
// TECHAGENDA - SISTEMA DE AGENDAMENTO DE AMBIENTES
// ==========================================

// Armazenamento local e em memória
let reservas = [];
let todasAsReservas = [...reservas]; // Cache em memória das reservas confirmadas no servidor
let reservasOcupadas = [];
let ambientesUnsubscribe = null;
let limitesAgendamentos = {};
let disponibilidadeCarregada = false;
let usuarioLogado = null;
let minhasReservas = [];
let abaMinhasReservasAtiva = 'agendadas';
let reservaEdicaoAdmin = false;
let reservaEdicaoAdminId = null;
let reservaDetalhesAdminId = null;
let focoAnteriorDetalhesReserva = null;
let seletorReservaAberto = null;
let dialogoTechAgendaAtivo = null;
let loginGoogleEmAndamento = false;
let estadoInicialAutenticacaoRecebido = false;
let usuarioEstavaAutenticado = false;
let secaoPendenteAposLogin = window.sessionStorage.getItem('techagenda:pending-section');
window.techAgendaFirebaseAdmin = false;
window.techAgendaNetlifyAdminSession = false;
window.techAgendaAdminSession = false;
window.techAgendaBackend = document.querySelector(
    'meta[name="techagenda-backend"]'
)?.content || 'netlify';
const perfisEmCarregamento = new Map();
const MAX_IMAGE_UPLOAD_BYTES = 4 * 1024 * 1024;
let ambientePreviewObjectUrl = null;

// Expediente padrão de funcionamento do Centro Tecnológico (CT)
const CONFIG_CT = {
    horaAbertura: "08:00",
    horaFechamento: "18:00",
    intervaloMinutos: 60, // Granularidade dos slots da grade
    limiteAntecedenciaDias: 60
};

const CONFIG_CONTATO_CT = {
    whatsappNumero: '5598984349975'
};

function configurarContatoCT() {
    const link = document.getElementById('link-whatsapp-ct');
    if (!link) return;
    link.href = `https://wa.me/${CONFIG_CONTATO_CT.whatsappNumero}`;
}

function configurarDialogoTechAgenda() {
    const modal = document.getElementById('modalDialogoTechAgenda');
    if (!modal) return;

    document.getElementById('dialogo-techagenda-fechar')
        ?.addEventListener('click', () => fecharDialogoTechAgenda(false));
    document.getElementById('dialogo-techagenda-cancelar')
        ?.addEventListener('click', () => fecharDialogoTechAgenda(false));
    document.getElementById('dialogo-techagenda-confirmar')
        ?.addEventListener('click', () => fecharDialogoTechAgenda(true));
    modal.addEventListener('click', (event) => {
        if (event.target === modal && dialogoTechAgendaAtivo?.cancelavel) {
            fecharDialogoTechAgenda(false);
        }
    });
    document.addEventListener('keydown', lidarComTecladoDialogoTechAgenda);
}

function mostrarDialogoTechAgenda({
    tipo = 'informacao',
    titulo,
    mensagem,
    detalhes = [],
    cancelavel = false,
    textoCancelar = 'Voltar',
    textoConfirmar = 'OK',
    icone = null,
    mostrarLogo = false,
    restaurarFoco = true
}) {
    const modal = document.getElementById('modalDialogoTechAgenda');
    if (!modal) {
        console.error('O diálogo personalizado do TechAgenda não está disponível.');
        return Promise.resolve(false);
    }

    if (dialogoTechAgendaAtivo) fecharDialogoTechAgenda(false);

    const cabecalho = document.getElementById('dialogo-techagenda-cabecalho');
    const iconeElemento = document.getElementById('dialogo-techagenda-icone');
    const tituloElemento = document.getElementById('dialogo-techagenda-titulo');
    const mensagemElemento = document.getElementById('dialogo-techagenda-mensagem');
    const detalhesElemento = document.getElementById('dialogo-techagenda-detalhes');
    const fechar = document.getElementById('dialogo-techagenda-fechar');
    const cancelar = document.getElementById('dialogo-techagenda-cancelar');
    const confirmar = document.getElementById('dialogo-techagenda-confirmar');
    const logo = document.getElementById('dialogo-techagenda-logo');
    const aparencias = {
        sucesso: { icone: '✓', classe: 'is-success' },
        erro: { icone: '!', classe: 'is-error' },
        aviso: { icone: '!', classe: 'is-warning' },
        informacao: { icone: 'i', classe: 'is-info' }
    };
    const aparencia = aparencias[tipo] || aparencias.informacao;

    tituloElemento.textContent = titulo;
    mensagemElemento.textContent = mensagem;
    iconeElemento.className = `icone-sucesso-circulo dialogo-techagenda-icon ${aparencia.classe}`;
    iconeElemento.replaceChildren();
    if (icone === 'instalar') {
        const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        svg.setAttribute('viewBox', '0 0 24 24');
        svg.setAttribute('aria-hidden', 'true');
        svg.setAttribute('focusable', 'false');
        svg.classList.add('dialogo-techagenda-install-icon');
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M12 3v11m0 0 4-4m-4 4-4-4M5 15v5h14v-5');
        svg.appendChild(path);
        iconeElemento.replaceChildren(svg);
    } else {
        iconeElemento.textContent = aparencia.icone;
    }
    if (logo) logo.hidden = !mostrarLogo;
    cabecalho.className = 'modal-header modal-header-sucesso';
    fechar.setAttribute('aria-label', 'Fechar diálogo');
    cancelar.textContent = textoCancelar;
    cancelar.hidden = !cancelavel;
    confirmar.textContent = cancelavel ? textoConfirmar : 'OK';
    detalhesElemento.replaceChildren();
    (Array.isArray(detalhes) ? detalhes : []).forEach(([rotulo, valor]) => {
        const item = document.createElement('div');
        item.className = 'resumo-item';
        const label = document.createElement('span');
        label.textContent = rotulo;
        const value = document.createElement('strong');
        value.textContent = valor || '';
        item.append(label, value);
        detalhesElemento.appendChild(item);
    });
    detalhesElemento.hidden = !detalhesElemento.childElementCount;
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');

    return new Promise((resolve) => {
        dialogoTechAgendaAtivo = {
            modal,
            cancelavel,
            resolver: resolve,
            focoAnterior: document.activeElement,
            restaurarFoco
        };
        (cancelavel ? cancelar : confirmar).focus();
    });
}

function fecharDialogoTechAgenda(resultado) {
    if (!dialogoTechAgendaAtivo) return;
    const dialogo = dialogoTechAgendaAtivo;
    dialogoTechAgendaAtivo = null;
    dialogo.modal.style.display = 'none';
    dialogo.modal.setAttribute('aria-hidden', 'true');
    if (dialogo.restaurarFoco &&
        dialogo.focoAnterior?.isConnected &&
        dialogo.focoAnterior !== document.body) {
        dialogo.focoAnterior.focus({ preventScroll: true });
    }
    dialogo.resolver(resultado);
}

function lidarComTecladoDialogoTechAgenda(event) {
    if (!dialogoTechAgendaAtivo) return;
    if (event.key === 'Escape' && dialogoTechAgendaAtivo.cancelavel) {
        event.preventDefault();
        fecharDialogoTechAgenda(false);
        return;
    }
    if (event.key !== 'Tab') return;

    const botoes = [...dialogoTechAgendaAtivo.modal.querySelectorAll(
        'button:not([hidden]):not(:disabled)'
    )];
    if (!botoes.length) return;
    const primeiro = botoes[0];
    const ultimo = botoes[botoes.length - 1];
    if (event.shiftKey && document.activeElement === primeiro) {
        event.preventDefault();
        ultimo.focus();
    } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primeiro.focus();
    }
}

function detalhesReservaDialogo(reserva) {
    const intervalo = extrairIntervaloReserva(reserva);
    const data = reserva.dataReserva || intervalo?.dataStr;
    const horaInicio = reserva.horaInicio || intervalo?.horaInicio;
    const horaFim = reserva.horaFim || intervalo?.horaFim;
    return [
        ['Ambiente:', reserva.ambiente || 'Não informado'],
        ['Data:', formatarDataBR(data) || reserva.data || 'Não informada'],
        ['Horário:', horaInicio && horaFim ? `${horaInicio} às ${horaFim}` : 'Não informado']
    ];
}

// Dados detalhados dos ambientes disponíveis
const dadosSalas = {
    "Biblioteca": {
        capacidade: "15 pessoas",
        foto: "imagens/biblioteca.jpeg",
        info: ["Sala climatizada", "Iluminação ambiente", "Capacidade: 15 pessoas"],
        recursos: ["Internet banda larga", "Mesas redondas grandes", "Cadeiras confortáveis", "Acervo de livros", "Suporte humano"]
    },
    "Sala 01": {
        capacidade: "30 pessoas",
        foto: "imagens/sala01.jpeg",
        info: ["Sala climatizada", "Iluminação ambiente", "Capacidade: 30 pessoas"],
        recursos: ["Internet banda larga", "Mesa para docente", "Cadeiras", "Data Show", "Tela de projeção", "Quadro branco", "Caixa de som"]
    },
    "Sala 02": {
        capacidade: "30 pessoas",
        foto: "imagens/sala02.jpeg",
        info: ["Sala climatizada", "Iluminação ambiente", "Capacidade: 30 pessoas"],
        recursos: ["Internet banda larga", "Mesa para docente", "Cadeiras", "Data Show", "Tela de projeção", "Quadro branco", "Caixa de som"]
    },
    "Sala de Reunião": {
        capacidade: "10 pessoas",
        foto: "imagens/salareuniao.jpeg",
        info: ["Sala climatizada", "Iluminação ambiente", "Capacidade: 10 pessoas"],
        recursos: ["Internet banda larga", "Mesas grande", "Cadeiras confortáveis", "Data Show", "Tela de projeção", "Caixa de som"]
    },
    "Laboratório de Informática": {
        capacidade: "20 pessoas",
        foto: "imagens/salainformatica.jpeg",
        info: ["Sala climatizada", "Iluminação ambiente", "Capacidade: 20 pessoas"],
        recursos: ["Internet banda larga", "Computadores", "Mesas", "Cadeiras", "Equipamentos multimídia"]
    }
};

let ambientesCadastrados = Object.entries(dadosSalas).map(([nome, sala]) => ({
    id: nome.toLocaleLowerCase('pt-BR').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
    nome,
    descricao: sala.info.join(', '),
    capacidade: Number.parseInt(sala.capacidade, 10),
    imagem: sala.foto,
    informacoes: sala.info,
    recursos: sala.recursos,
    abertura: '08:00',
    fechamento: '18:00',
    diasDisponiveis: [0, 1, 2, 3, 4, 5, 6],
    ativo: true,
    nomesAnteriores: []
}));

// ==========================================
// INICIALIZAÇÃO DA APLICAÇÃO
// ==========================================

window.addEventListener('DOMContentLoaded', () => {
    configurarDialogoTechAgenda();
    configurarInstalacaoPwa();
    configurarContatoCT();
    const adminPanelAtLoad = isNetlifyAdminPanelRoute();
    atualizarInterfaceUsuario();
    configurarFiltrosLista();
    configurarAbasMinhasReservas();
    configurarSeletoresReservaPersonalizados();
    configurarUploadImagemAmbiente();
    renderizarAmbientes();
    atualizarOpcoesAmbiente();
    if (!adminPanelAtLoad) carregarAmbientesPublicos();
    carregarReservasDisponibilidade();
    window.addEventListener('focus', carregarReservasDisponibilidade);
    window.addEventListener('focus', carregarAmbientesPublicos);
    document.addEventListener('visibilitychange', () => {
        if (!document.hidden) carregarReservasDisponibilidade();
    });
    if (!window.firebaseAuthApi || !window.firebaseAuth) {
        console.error("Firebase Authentication não foi inicializado.");
        mostrarErroAutenticacao("Não foi possível iniciar o Firebase Authentication. Verifique a conexão e a configuração.");
        if (isAdminRoute()) {
            if (isNetlifyAdminPanelRoute()) {
                encerrarSessaoAdminServidor(true).catch((error) => {
                    console.error('Erro ao encerrar a sessão administrativa:', error);
                });
            }
            window.location.replace('/?login=google');
        }
    } else {
        window.firebaseAuthApi.onAuthStateChanged(window.firebaseAuth, async (firebaseUser) => {
            const loginRecemConcluido = detectarLoginRecente(firebaseUser);
            if (!firebaseUser) {
                const hadAdminSession = window.techAgendaNetlifyAdminSession ||
                    window.techAgendaAdminSession;
                const adminPanelRoute = isNetlifyAdminPanelRoute();
                sincronizarEstadoAutenticacao(firebaseUser);
                if (hadAdminSession || adminPanelRoute) {
                    encerrarSessaoAdminServidor(true).catch((error) => {
                        console.error('Erro ao encerrar a sessão administrativa:', error);
                    });
                }
                if (adminPanelRoute) {
                    window.location.replace('/?login=google');
                    return;
                }
                atualizarVisibilidadeMenuAdmin(false);
                atualizarInterfaceUsuario();
                if (document.getElementById('minhas-reservas')?.style.display !== 'none') {
                    showSection('home');
                }
                if (isAdminRoute()) {
                    document.documentElement.style.visibility = '';
                    mostrarPainelAdminBloqueado("Entre com sua conta Google para acessar a administração.");
                    realizarLoginGoogle();
                } else if (document.getElementById('administracao')?.style.display !== 'none') {
                    showSection('home');
                }
                return;
            }

            try {
                const adminPanelRoute = isNetlifyAdminPanelRoute();
                if (adminPanelRoute) {
                    let isAdmin;
                    try {
                        isAdmin = await iniciarSessaoAdminServidor(firebaseUser, true);
                    } catch (error) {
                        if (error.status === 401) {
                            try {
                                await window.firebaseAuthApi.signOut(window.firebaseAuth);
                            } catch (signOutError) {
                                console.error("Erro ao encerrar uma sessão Google inválida:", signOutError);
                            }
                            window.location.replace('/?login=google');
                            return;
                        }
                        throw error;
                    }
                    if (!isAdmin) {
                        window.location.replace('/');
                        return;
                    }
                    window.techAgendaNetlifyAdminSession =
                        window.techAgendaBackend === 'netlify';
                    window.techAgendaAdminSession =
                        window.techAgendaBackend === 'local';
                    window.techAgendaFirebaseAdmin = false;
                    document.documentElement.classList.remove('admin-panel-pending');
                    atualizarVisibilidadeMenuAdmin(true);
                    atualizarInterfaceUsuario();
                    liberarPainelAdmin();
                    showSection('administracao');
                    obterOuCriarPerfil(firebaseUser).then((perfil) => {
                        usuarioLogado = perfil;
                        atualizarInterfaceUsuario();
                    }).catch((error) => {
                        console.error("Erro ao carregar o perfil autenticado:", error);
                    });
                    return;
                }

                const perfilPromise = obterOuCriarPerfil(firebaseUser).then(
                    (perfil) => ({ perfil }),
                    (error) => ({ error })
                );
                let isAdmin = false;
                try {
                    isAdmin = await iniciarSessaoAdminServidor(firebaseUser);
                } catch (error) {
                    if (error.status === 401) {
                        try {
                            await window.firebaseAuthApi.signOut(window.firebaseAuth);
                        } catch (signOutError) {
                            console.error("Erro ao encerrar uma sessão Google inválida:", signOutError);
                        }
                        window.location.replace('/?login=google');
                        return;
                    }
                    console.error("Não foi possível validar o acesso administrativo no servidor:", error);
                }
                if (isAdmin) {
                    const openUserReservations = secaoPendenteAposLogin === 'minhas-reservas' ||
                        window.sessionStorage.getItem('techagenda:pending-section') === 'minhas-reservas';
                    window.techAgendaNetlifyAdminSession =
                        window.techAgendaBackend === 'netlify';
                    window.techAgendaAdminSession =
                        window.techAgendaBackend === 'local';
                    window.techAgendaFirebaseAdmin = false;
                    atualizarVisibilidadeMenuAdmin(true);
                    atualizarInterfaceUsuario();
                    liberarPainelAdmin();
                    if (loginRecemConcluido) {
                        secaoPendenteAposLogin = null;
                        window.sessionStorage.removeItem('techagenda:pending-section');
                        showSection('lista');
                    } else if (openUserReservations) {
                        secaoPendenteAposLogin = null;
                        window.sessionStorage.removeItem('techagenda:pending-section');
                        showSection('minhas-reservas');
                    } else {
                        showSection('lista');
                    }
                    perfilPromise.then(({ perfil, error }) => {
                        if (error) {
                            console.error("Erro ao carregar o perfil autenticado:", error);
                            return;
                        }
                        usuarioLogado = perfil;
                        atualizarInterfaceUsuario();
                    });
                    return;
                }

                const resultadoPerfil = await perfilPromise;
                if (resultadoPerfil.error) throw resultadoPerfil.error;
                usuarioLogado = resultadoPerfil.perfil;
                window.techAgendaNetlifyAdminSession = false;
                window.techAgendaAdminSession = false;
                window.techAgendaFirebaseAdmin = false;
                atualizarVisibilidadeMenuAdmin(false);
                atualizarInterfaceUsuario();
                try {
                    await apiReservasUsuario('linkPending', {}, firebaseUser);
                } catch (error) {
                    console.error('Não foi possível vincular as reservas pendentes deste usuário:', error);
                    await mostrarDialogoTechAgenda({
                        tipo: 'aviso',
                        titulo: 'Reservas pendentes',
                        mensagem: 'Não foi possível vincular suas reservas pendentes nesta tentativa. Atualize a página ou tente novamente mais tarde.'
                    });
                }
                if (secaoPendenteAposLogin === 'minhas-reservas' ||
                    window.sessionStorage.getItem('techagenda:pending-section') === 'minhas-reservas') {
                    secaoPendenteAposLogin = null;
                    window.sessionStorage.removeItem('techagenda:pending-section');
                    showSection('minhas-reservas');
                }
            } catch (error) {
                console.error("Erro ao validar o acesso administrativo:", error);
                usuarioLogado = null;
                window.techAgendaFirebaseAdmin = false;
                window.techAgendaNetlifyAdminSession = false;
                window.techAgendaAdminSession = false;
                atualizarVisibilidadeMenuAdmin(false);
                atualizarInterfaceUsuario();
                if (isNetlifyAdminPanelRoute()) {
                    document.documentElement.classList.remove('admin-panel-pending');
                    mostrarPainelAdminBloqueado("Não foi possível validar sua conta administrativa.");
                } else {
                    mostrarErroAutenticacao("Não foi possível carregar seu perfil. Verifique a conexão e tente entrar novamente.");
                }
            }
        });
    }
    if (new URLSearchParams(window.location.search).get('login') === 'google') {
        realizarLoginGoogle();
    }
    if (!adminPanelAtLoad) {
        garantirDataInicialReserva();
        trocarFotoReserva();
        carregarGradeHorarios();
    }
});

function isAdminRoute() {
    return ['/admin', '/admin/painel'].includes(window.location.pathname.replace(/\/+$/, ''));
}

function isNetlifyAdminPanelRoute() {
    return window.location.pathname.replace(/\/+$/, '') === '/admin/painel';
}

function temAcessoAdministrativo() {
    return window.techAgendaAdminSession === true ||
        window.techAgendaFirebaseAdmin === true ||
        window.techAgendaNetlifyAdminSession === true;
}

function atualizarVisibilidadeMenuAdmin(visible) {
    ['menu-admin', 'menu-lista', 'mobile-nav-lista', 'mobile-nav-admin']
        .forEach((id) => {
            const item = document.getElementById(id);
            if (item) item.hidden = !visible;
        });
    ['menu-minhas-reservas', 'menu-falar', 'mobile-nav-minhas-reservas', 'mobile-nav-falar']
        .forEach((id) => {
            const item = document.getElementById(id);
            if (item) item.hidden = visible;
        });
    const listButton = document.getElementById('btn-confirmacao-lista');
    if (listButton) listButton.hidden = !visible;
    const responsibleField = document.getElementById('campo-email-responsavel');
    const responsibleEmail = document.getElementById('email-responsavel');
    if (responsibleField) {
        responsibleField.hidden = !visible;
        responsibleField.style.display = visible ? '' : 'none';
    }
    if (responsibleEmail) {
        responsibleEmail.required = visible;
        if (!visible) responsibleEmail.value = '';
    }
}

function mostrarPainelAdminBloqueado(mensagem) {
    document.querySelectorAll('.view').forEach((view) => {
        view.style.display = view.id === 'administracao' ? 'block' : 'none';
    });
    document.querySelectorAll('#administracao .admin-dashboard-header, #administracao .admin-stats, #administracao .admin-panel-card')
        .forEach((element) => {
            element.hidden = true;
            element.style.display = 'none';
        });
    const status = document.getElementById('admin-status');
    if (status) {
        status.textContent = mensagem;
        status.className = 'admin-status erro';
        status.hidden = false;
    }
}

function liberarPainelAdmin() {
    document.querySelectorAll('#administracao .admin-dashboard-header, #administracao .admin-stats, #administracao .admin-panel-card')
        .forEach((element) => {
            element.hidden = false;
            element.style.display = '';
        });
}

async function chamarFuncaoFirebase(nome, dados = {}, exigeLogin = true) {
    const api = window.firebaseFunctionsApi;
    if (!window.firebaseFunctions || !api || (exigeLogin && !window.firebaseAuth?.currentUser)) {
        throw new Error(exigeLogin
            ? 'Entre com sua conta Google para continuar.'
            : 'A integração com o Firebase não está disponível.');
    }
    const callable = api.httpsCallable(window.firebaseFunctions, nome);
    const resultado = await callable(dados);
    return resultado.data;
}

async function iniciarSessaoAdminServidor(firebaseUser, validarSessaoExistente = false) {
    const isLocal = window.techAgendaBackend === 'local';
    const endpoint = isLocal
        ? '/api/admin/session'
        : '/.netlify/functions/admin-session';
    const idToken = await firebaseUser.getIdToken();
    const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken, validateOnly: validarSessaoExistente })
    });
    const result = await response.json().catch(() => ({}));
    if (response.status === 403) return false;
    if (!response.ok) {
        throw Object.assign(
            new Error(result.error || 'Não foi possível validar sua conta Google no servidor.'),
            { status: response.status }
        );
    }
    return result.authenticated === true;
}

async function encerrarSessaoAdminServidor(keepalive = false) {
    const endpoint = window.techAgendaBackend === 'local'
        ? '/api/admin/logout'
        : '/.netlify/functions/admin-logout';
    const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        keepalive,
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
    });
    if (!response.ok) throw new Error('Não foi possível encerrar a sessão administrativa.');
}

function sincronizarEstadoAutenticacao(firebaseUser) {
    if (!firebaseUser) {
        usuarioLogado = null;
        reservas = [];
        todasAsReservas = [];
        window.techAgendaFirebaseAdmin = false;
        window.techAgendaNetlifyAdminSession = false;
        window.techAgendaAdminSession = false;
        atualizarVisibilidadeMenuAdmin(false);
    }
    atualizarInterfaceUsuario();
}

function detectarLoginRecente(firebaseUser) {
    const loginRecemConcluido = estadoInicialAutenticacaoRecebido &&
        !usuarioEstavaAutenticado &&
        Boolean(firebaseUser);
    estadoInicialAutenticacaoRecebido = true;
    usuarioEstavaAutenticado = Boolean(firebaseUser);
    return loginRecemConcluido;
}

async function carregarReservasDisponibilidade() {
    const endpoint = window.techAgendaBackend === 'local'
        ? '/api/reservation-availability'
        : '/.netlify/functions/reservation-availability';
    try {
        const response = await fetch(endpoint, {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json' },
            body: '{}'
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) {
            throw new Error(result.error || `Falha ao carregar disponibilidade (${response.status}).`);
        }
        if (!result || !Array.isArray(result.reservas) ||
            !result.limites || typeof result.limites !== 'object') {
            throw new Error('A resposta do servidor não contém dados de disponibilidade válidos.');
        }
        reservasOcupadas = result.reservas;
        limitesAgendamentos = result.limites;
        disponibilidadeCarregada = true;
        carregarGradeHorarios();
    } catch (error) {
        console.error('Erro ao carregar horários ocupados:', error);
        carregarGradeHorarios();
    }
}

async function apiNetlifyAdmin(action, data = {}) {
    if (!window.techAgendaNetlifyAdminSession) {
        throw new Error('Sessão administrativa inválida ou expirada.');
    }
    const response = await fetch('/.netlify/functions/admin-api', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, ...data })
    });
    const body = await response.json().catch(() => ({}));
    if (response.status === 401) {
        window.location.assign('/?login=google');
        throw new Error(body.error || 'Sessão administrativa inválida ou expirada.');
    }
    if (!response.ok) throw new Error(body.error || `Falha ao executar a operação (${response.status}).`);
    return body;
}

async function apiJson(url, options = {}) {
    const method = (options.method || 'GET').toUpperCase();
    const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);
    const response = await fetch(url, {
        credentials: 'same-origin',
        ...options,
        headers: {
            ...(options.body || isMutation ? { 'Content-Type': 'application/json' } : {}),
            ...options.headers
        }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.error || `Falha ao acessar o servidor (${response.status}).`);
    return body;
}

async function apiReservasUsuario(
    action,
    data = {},
    authenticatedUser = window.firebaseAuth?.currentUser
) {
    const firebaseUser = authenticatedUser;
    if (!firebaseUser) throw new Error('Entre com sua conta Google para gerenciar suas reservas.');
    const token = await firebaseUser.getIdToken();
    const endpoint = window.techAgendaBackend === 'local'
        ? '/api/user/reservas'
        : '/.netlify/functions/user-reservations';
    const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({ action, ...data })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(result.error || `Não foi possível gerenciar a reserva (${response.status}).`);
    }
    return result;
}

async function consultarDisponibilidadeAtualizada() {
    const endpoint = window.techAgendaBackend === 'local'
        ? '/api/reservation-availability'
        : '/.netlify/functions/reservation-availability';
    const response = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || !Array.isArray(result.reservas) ||
        !result.limites || typeof result.limites !== 'object') {
        throw new Error(result.error || 'Não foi possível consultar a disponibilidade atual do ambiente.');
    }
    return result;
}

function normalizarAmbiente(data) {
    return {
        ...data,
        nome: data.nome || 'Ambiente',
        descricao: data.descricao || '',
        capacidade: Number(data.capacidade) || 0,
        imagem: data.imagem || 'imagens/biblioteca.jpeg',
        informacoes: Array.isArray(data.informacoes) ? data.informacoes : [],
        recursos: Array.isArray(data.recursos) ? data.recursos : [],
        abertura: data.abertura || '08:00',
        fechamento: data.fechamento || '18:00',
        diasDisponiveis: Array.isArray(data.diasDisponiveis) ? data.diasDisponiveis : [0, 1, 2, 3, 4, 5, 6],
        ativo: data.ativo !== false,
        nomesAnteriores: Array.isArray(data.nomesAnteriores) ? data.nomesAnteriores : []
    };
}

async function carregarAmbientesPublicos() {
    try {
        let ambientes;
        if (window.firestore?.onSnapshot && window.db) {
            if (ambientesUnsubscribe) return;
            ambientesUnsubscribe = window.firestore.onSnapshot(
                window.firestore.collection(window.db, 'ambientes'),
                (snapshot) => {
                    ambientesCadastrados = snapshot.docs.map((ambiente) => normalizarAmbiente({
                        id: ambiente.id,
                        ...ambiente.data()
                    }));
                    renderizarAmbientes();
                    atualizarOpcoesAmbiente();
                    trocarFotoReserva();
                    carregarGradeHorarios();
                },
                (error) => {
                    ambientesUnsubscribe = null;
                    console.warn('Não foi possível acompanhar as alterações nos ambientes:', error);
                }
            );
            return;
        }
        if (window.firestore && window.db) {
            const snapshot = await window.firestore.getDocs(window.firestore.collection(window.db, 'ambientes'));
            ambientes = snapshot.docs.map((ambiente) => ({
                id: ambiente.id,
                ...ambiente.data()
            }));
        } else {
            ambientes = await apiJson('/api/ambientes');
        }
        if (!ambientes.length) return;
        ambientesCadastrados = ambientes.map(normalizarAmbiente);
        renderizarAmbientes();
        atualizarOpcoesAmbiente();
        trocarFotoReserva();
        carregarGradeHorarios();
    } catch (error) {
        console.warn("Catálogo compartilhado indisponível; mantendo ambientes existentes nesta sessão:", error);
    }
}

function atualizarOpcoesAmbiente() {
    const selectAmbiente = document.getElementById('select-ambiente');
    const filtroAmbiente = document.getElementById('filtro-reserva-ambiente');
    const nomeAtual = selectAmbiente?.value;
    const ativos = ambientesCadastrados.filter((ambiente) => ambiente.ativo);
    if (selectAmbiente) {
        selectAmbiente.replaceChildren();
        ativos.forEach((ambiente) => {
            const option = document.createElement('option');
            option.value = ambiente.nome;
            option.textContent = ambiente.nome;
            selectAmbiente.appendChild(option);
        });
        if (ativos.some((ambiente) => ambiente.nome === nomeAtual)) {
            selectAmbiente.value = nomeAtual;
        }
        selectAmbiente.disabled = ativos.length === 0;
        const botaoReserva = document.getElementById('btn-agendar-reserva');
        if (botaoReserva) botaoReserva.disabled = ativos.length === 0;
    }
    if (filtroAmbiente) {
        const filtroAtual = filtroAmbiente.value;
        filtroAmbiente.replaceChildren(new Option('Todos', ''));
        ambientesCadastrados.forEach((ambiente) => {
            filtroAmbiente.add(new Option(ambiente.nome, ambiente.id));
        });
        filtroAmbiente.value = filtroAtual;
    }
}

function urlImagemAmbiente(source) {
    if (typeof source !== 'string' || !source) return '';
    return source.startsWith('imagens/') ? `/${source}` : source;
}

function renderizarAmbientes() {
    const grid = document.getElementById('grid-ambientes');
    if (!grid) return;
    grid.replaceChildren();
    const ativos = ambientesCadastrados.filter((ambiente) => ambiente.ativo);
    if (!ativos.length) {
        const vazio = document.createElement('p');
        vazio.className = 'catalogo-vazio';
        vazio.textContent = 'Nenhum ambiente está disponível para agendamento no momento.';
        grid.appendChild(vazio);
        return;
    }
    ativos.forEach((ambiente) => {
        const card = document.createElement('article');
        card.className = 'card';
        const image = document.createElement('img');
        image.src = urlImagemAmbiente(ambiente.imagem);
        image.alt = ambiente.nome;
        image.loading = 'lazy';
        const body = document.createElement('div');
        body.className = 'card-body';
        const title = document.createElement('h3');
        title.textContent = ambiente.nome;
        const description = document.createElement('p');
        description.className = 'environment-description';
        description.textContent = ambiente.descricao;
        const buttons = document.createElement('div');
        buttons.className = 'buttons';
        const infoButton = document.createElement('button');
        infoButton.className = 'btn-info';
        infoButton.type = 'button';
        infoButton.textContent = 'Informações';
        infoButton.addEventListener('click', () => abrirInformacao(ambiente.id));
        const bookingButton = document.createElement('button');
        bookingButton.className = 'btn-primary';
        bookingButton.type = 'button';
        bookingButton.textContent = 'Agendar';
        bookingButton.addEventListener('click', () => abrirReserva(ambiente.nome));
        buttons.append(infoButton, bookingButton);
        body.append(title, description, buttons);
        card.append(image, body);
        grid.appendChild(card);
    });
}

function mostrarStatusAdmin(mensagem, tipo = 'erro') {
    const status = document.getElementById('admin-status');
    if (!status) return;
    status.textContent = mensagem;
    status.className = `admin-status ${tipo}`;
    status.hidden = !mensagem;
}

function formatarIntervaloNotificacao(intervalo) {
    if (!intervalo) return '—';
    const data = intervalo.dataReserva || intervalo.date;
    const inicio = intervalo.horaInicio || intervalo.start;
    const fim = intervalo.horaFim || intervalo.end;
    return `${formatarDataBR(data)} das ${inicio} às ${fim}`;
}

function renderizarNotificacoesAdmin(notificacoes = []) {
    const list = document.getElementById('admin-notifications-list');
    const count = document.getElementById('admin-notification-count');
    if (!list || !count) return;
    const unreadCount = notificacoes.filter((item) => !item.lida).length;
    count.textContent = unreadCount > 99 ? '99+' : String(unreadCount);
    count.hidden = unreadCount === 0;
    list.replaceChildren();

    if (!notificacoes.length) {
        const empty = document.createElement('p');
        empty.className = 'admin-notification-empty';
        empty.textContent = 'Nenhuma notificação recebida.';
        list.appendChild(empty);
        return;
    }

    notificacoes.forEach((notification) => {
        const item = document.createElement('article');
        item.className = `admin-notification-item${notification.lida ? ' lida' : ''}`;
        const heading = document.createElement('h3');
        heading.textContent = notification.tipo === 'reserva_cancelada'
            ? 'Reserva cancelada'
            : 'Reserva alterada';
        const description = document.createElement('p');
        description.textContent = `${notification.responsavel} • ${notification.ambiente}`;
        const previous = document.createElement('p');
        previous.textContent = `Antes: ${formatarIntervaloNotificacao(notification.anterior)}`;
        const next = document.createElement('p');
        next.textContent = notification.novo
            ? `Depois: ${formatarIntervaloNotificacao(notification.novo)}`
            : 'Depois: reserva cancelada';
        item.append(heading, description, previous, next);
        if (!notification.lida) {
            const markRead = document.createElement('button');
            markRead.type = 'button';
            markRead.className = 'admin-action-button';
            markRead.textContent = 'Marcar como lida';
            markRead.addEventListener('click', () => marcarNotificacaoAdminComoLida(notification.id));
            item.appendChild(markRead);
        }
        list.appendChild(item);
    });
}

function toggleAdminNotifications() {
    const panel = document.getElementById('admin-notifications-panel');
    const button = document.querySelector('.admin-notification-toggle');
    if (!panel || !button) return;
    panel.hidden = !panel.hidden;
    button.setAttribute('aria-expanded', String(!panel.hidden));
}

async function marcarNotificacaoAdminComoLida(id) {
    try {
        if (window.techAgendaNetlifyAdminSession) {
            await apiNetlifyAdmin('markAdminNotificationRead', { id });
        } else {
            await apiJson(`/api/admin/notificacoes/${encodeURIComponent(id)}/lida`, {
                method: 'PATCH',
                body: '{}'
            });
        }
        await carregarPainelAdmin();
    } catch (error) {
        mostrarStatusAdmin(error.message);
    }
}

async function carregarPainelAdmin() {
    if (!temAcessoAdministrativo()) return;
    try {
        liberarPainelAdmin();
        mostrarStatusAdmin('Carregando dados administrativos...', 'carregando');
        const dashboard = window.techAgendaNetlifyAdminSession
            ? await apiNetlifyAdmin('dashboard')
            : window.techAgendaAdminSession
                ? await apiJson('/api/admin/dashboard')
                : await chamarFuncaoFirebase('adminDashboard');
        ambientesCadastrados = dashboard.ambientes.map(normalizarAmbiente);
        todasAsReservas = dashboard.reservas;
        reservasOcupadas = dashboard.reservas.map((reservation) => ({
            ambienteId: reservation.ambienteId,
            ambiente: reservation.ambiente,
            status: reservation.status,
            dataReserva: reservation.dataReserva,
            horaInicio: reservation.horaInicio,
            horaFim: reservation.horaFim,
            segmentos: reservation.segmentos,
            dataInicio: reservation.dataInicio,
            dataFim: reservation.dataFim
        }));
        document.getElementById('admin-total-ambientes').textContent = dashboard.resumo.ambientes;
        document.getElementById('admin-total-reservas').textContent = dashboard.resumo.reservas;
        document.getElementById('admin-reservas-ativas').textContent = dashboard.resumo.ativas;
        renderizarNotificacoesAdmin(dashboard.notificacoes || []);
        atualizarOpcoesAmbiente();
        renderizarAmbientes();
        renderizarTabelaAdminAmbientes();
        renderizarTabelaAdminReservas();
        trocarFotoReserva();
        carregarGradeHorarios();
        mostrarStatusAdmin('', 'sucesso');
    } catch (error) {
        mostrarStatusAdmin(error.message);
    }
}

function renderizarTabelaAdminAmbientes() {
    const tbody = document.getElementById('admin-tbody-ambientes');
    if (!tbody) return;
    tbody.replaceChildren();
    if (!ambientesCadastrados.length) {
        const row = tbody.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 5;
        cell.textContent = 'Nenhum ambiente cadastrado.';
        return;
    }
    ambientesCadastrados.forEach((ambiente) => {
        const row = tbody.insertRow();
        [ambiente.nome, `${ambiente.capacidade} pessoas`,
            `${ambiente.abertura}–${ambiente.fechamento} • ${formatarDias(ambiente.diasDisponiveis)}`,
            ambiente.ativo ? 'Ativo' : 'Desativado'].forEach((value) => {
            row.insertCell().textContent = value;
        });
        const actions = row.insertCell();
        const edit = document.createElement('button');
        edit.className = 'admin-action-button';
        edit.type = 'button';
        edit.textContent = 'Editar';
        edit.addEventListener('click', () => editarAmbienteAdmin(ambiente.id));
        const remove = document.createElement('button');
        remove.className = 'admin-action-button danger';
        remove.type = 'button';
        remove.textContent = 'Excluir';
        remove.addEventListener('click', () => excluirAmbienteAdmin(ambiente.id, ambiente.nome));
        actions.append(edit, remove);
    });
}

function formatarDias(days) {
    const nomes = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    return days.map((day) => nomes[day]).join(', ') || 'Sem dias';
}

function editarAmbienteAdmin(id) {
    const ambiente = ambientesCadastrados.find((item) => item.id === id);
    if (!ambiente) return;
    document.getElementById('admin-ambiente-id').value = ambiente.id;
    document.getElementById('admin-ambiente-nome').value = ambiente.nome;
    document.getElementById('admin-ambiente-descricao').value = ambiente.descricao;
    document.getElementById('admin-ambiente-capacidade').value = ambiente.capacidade;
    document.getElementById('admin-ambiente-imagem-arquivo').value = '';
    mostrarPreviaImagemAmbiente(ambiente.imagem, 'Foto atual');
    document.getElementById('admin-ambiente-informacoes').value = ambiente.informacoes.join('\n');
    document.getElementById('admin-ambiente-recursos').value = ambiente.recursos.join('\n');
    document.getElementById('admin-ambiente-abertura').value = ambiente.abertura;
    document.getElementById('admin-ambiente-fechamento').value = ambiente.fechamento;
    document.getElementById('admin-ambiente-ativo').checked = ambiente.ativo;
    document.querySelectorAll('input[name="admin-dia"]').forEach((checkbox) => {
        checkbox.checked = ambiente.diasDisponiveis.includes(Number(checkbox.value));
    });
    document.getElementById('form-admin-ambiente').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function limparFormularioAmbiente() {
    const form = document.getElementById('form-admin-ambiente');
    if (!form) return;
    form.reset();
    document.getElementById('admin-ambiente-id').value = '';
    document.getElementById('admin-ambiente-imagem').value = '';
    limparPreviaImagemAmbiente();
    document.getElementById('admin-ambiente-abertura').value = '08:00';
    document.getElementById('admin-ambiente-fechamento').value = '18:00';
    document.querySelectorAll('input[name="admin-dia"]').forEach((checkbox) => {
        checkbox.checked = true;
    });
    document.getElementById('admin-ambiente-ativo').checked = true;
}

function configurarUploadImagemAmbiente() {
    const input = document.getElementById('admin-ambiente-imagem-arquivo');
    if (!input) return;
    input.addEventListener('change', () => {
        const file = input.files && input.files[0];
        if (!file) return;
        const error = validarArquivoImagemAmbiente(file);
        const message = document.getElementById('admin-ambiente-imagem-erro');
        if (error) {
            input.value = '';
            message.textContent = error;
            message.hidden = false;
            restaurarPreviaImagemAmbiente();
            return;
        }
        message.textContent = '';
        message.hidden = true;
        if (ambientePreviewObjectUrl) URL.revokeObjectURL(ambientePreviewObjectUrl);
        ambientePreviewObjectUrl = URL.createObjectURL(file);
        mostrarPreviaImagemAmbiente(ambientePreviewObjectUrl, file.name, true);
    });
}

function validarArquivoImagemAmbiente(file) {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedTypes.includes(file.type)) {
        return 'Escolha uma imagem JPG, PNG ou WebP.';
    }
    if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
        return 'A imagem deve ter no máximo 4 MB.';
    }
    return '';
}

function mostrarPreviaImagemAmbiente(source, label, isObjectUrl = false) {
    const preview = document.getElementById('admin-ambiente-imagem-previa');
    if (!preview) return;
    if (ambientePreviewObjectUrl && !isObjectUrl) {
        URL.revokeObjectURL(ambientePreviewObjectUrl);
        ambientePreviewObjectUrl = null;
    }
    document.getElementById('admin-ambiente-imagem').value = isObjectUrl
        ? document.getElementById('admin-ambiente-imagem').value
        : source || '';
    preview.src = urlImagemAmbiente(source);
    preview.hidden = !source;
    document.getElementById('admin-ambiente-imagem-nome').textContent = source
        ? label
        : 'Nenhuma imagem selecionada';
}

function restaurarPreviaImagemAmbiente() {
    const imagePath = document.getElementById('admin-ambiente-imagem').value;
    mostrarPreviaImagemAmbiente(imagePath, imagePath ? 'Foto atual' : '');
}

function limparPreviaImagemAmbiente() {
    const preview = document.getElementById('admin-ambiente-imagem-previa');
    if (ambientePreviewObjectUrl) {
        URL.revokeObjectURL(ambientePreviewObjectUrl);
        ambientePreviewObjectUrl = null;
    }
    preview.removeAttribute('src');
    preview.hidden = true;
    document.getElementById('admin-ambiente-imagem-nome').textContent = 'Nenhuma imagem selecionada';
    const error = document.getElementById('admin-ambiente-imagem-erro');
    error.textContent = '';
    error.hidden = true;
}

async function enviarImagemAmbiente(file) {
    const response = await fetch('/.netlify/functions/environment-images', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': file.type },
        body: file
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
        throw new Error(result.error || 'Não foi possível enviar a imagem. Tente novamente.');
    }
    return result.image;
}

async function salvarAmbienteAdmin(event) {
    event.preventDefault();
    const id = document.getElementById('admin-ambiente-id').value;
    const imageInput = document.getElementById('admin-ambiente-imagem-arquivo');
    const imageFile = imageInput.files && imageInput.files[0];
    const saveButton = document.querySelector('#form-admin-ambiente button[type="submit"]');
    if (saveButton) {
        saveButton.disabled = true;
        saveButton.textContent = imageFile ? 'Enviando imagem...' : 'Salvando...';
    }
    try {
        if (imageFile) {
            const imageError = validarArquivoImagemAmbiente(imageFile);
            if (imageError) throw new Error(imageError);
        }
        let imagem = document.getElementById('admin-ambiente-imagem').value;
        if (!imagem && !imageFile) {
            throw new Error('Escolha uma imagem para este ambiente.');
        }
        if (imageFile) {
            if (!window.techAgendaNetlifyAdminSession) {
                throw new Error('O envio de imagens exige uma sessão administrativa do Netlify.');
            }
            imagem = await enviarImagemAmbiente(imageFile);
            document.getElementById('admin-ambiente-imagem').value = imagem;
            imageInput.value = '';
            mostrarPreviaImagemAmbiente(imagem, 'Imagem enviada');
            if (saveButton) saveButton.textContent = 'Salvando...';
        }
        const data = {
            nome: document.getElementById('admin-ambiente-nome').value,
            descricao: document.getElementById('admin-ambiente-descricao').value,
            capacidade: Number(document.getElementById('admin-ambiente-capacidade').value),
            imagem,
            informacoes: document.getElementById('admin-ambiente-informacoes').value.split('\n').map((item) => item.trim()).filter(Boolean),
            recursos: document.getElementById('admin-ambiente-recursos').value.split('\n').map((item) => item.trim()).filter(Boolean),
            abertura: document.getElementById('admin-ambiente-abertura').value,
            fechamento: document.getElementById('admin-ambiente-fechamento').value,
            diasDisponiveis: [...document.querySelectorAll('input[name="admin-dia"]:checked')].map((checkbox) => Number(checkbox.value)),
            ativo: document.getElementById('admin-ambiente-ativo').checked
        };
        if (window.techAgendaNetlifyAdminSession) {
            await apiNetlifyAdmin('saveEnvironment', { id: id || null, data });
        } else if (window.techAgendaAdminSession) {
            await apiJson(id ? `/api/admin/ambientes/${encodeURIComponent(id)}` : '/api/admin/ambientes', {
                method: id ? 'PUT' : 'POST',
                body: JSON.stringify(data)
            });
        } else {
            await chamarFuncaoFirebase('saveEnvironment', { id: id || null, data });
        }
        limparFormularioAmbiente();
        await carregarPainelAdmin();
        mostrarStatusAdmin('Ambiente salvo com sucesso.', 'sucesso');
    } catch (error) {
        mostrarStatusAdmin(error.message);
    } finally {
        if (saveButton) {
            saveButton.disabled = false;
            saveButton.textContent = 'Salvar ambiente';
        }
    }
}

async function excluirAmbienteAdmin(id, nome) {
    const confirmado = await mostrarDialogoTechAgenda({
        tipo: 'aviso',
        titulo: 'Excluir ambiente?',
        mensagem: `Excluir o ambiente "${nome}"? Esta ação não pode ser desfeita.`,
        cancelavel: true,
        textoCancelar: 'Voltar',
        textoConfirmar: 'Excluir ambiente'
    });
    if (!confirmado) return;
    try {
        if (window.techAgendaNetlifyAdminSession) {
            await apiNetlifyAdmin('deleteEnvironment', { id });
        } else if (window.techAgendaAdminSession) {
            await apiJson(`/api/admin/ambientes/${encodeURIComponent(id)}`, { method: 'DELETE' });
        } else {
            await chamarFuncaoFirebase('deleteEnvironment', { id });
        }
        await carregarPainelAdmin();
        mostrarStatusAdmin('Ambiente excluído com sucesso.', 'sucesso');
    } catch (error) {
        mostrarStatusAdmin(error.message);
    }
}

function statusReservaAdmin(reserva) {
    if (['ativa', 'concluida', 'cancelada'].includes(reserva.situacao)) return reserva.situacao;
    if (reserva.status === 'cancelada' || reserva.status === 'cancelled') return 'cancelada';
    const intervalo = extrairIntervaloReserva(reserva);
    if (!intervalo) return 'ativa';
    return intervalo.fim <= new Date() ? 'concluida' : 'ativa';
}

function reservaAdminPodeModificar(reserva) {
    if (!reserva?.id) return false;
    const intervalo = extrairIntervaloReserva(reserva);
    return Boolean(statusReservaAdmin(reserva) === 'ativa' &&
        intervalo?.inicio && intervalo.inicio > new Date());
}

function abrirDetalhesReservaAdmin(id, focoAnteriorOverride = null) {
    const reserva = todasAsReservas.find((item) => item.id === id);
    const modal = document.getElementById('modalDetalhesReservaAdmin');
    if (!reserva || !modal) return;

    reservaDetalhesAdminId = id;
    focoAnteriorDetalhesReserva = focoAnteriorOverride || document.activeElement;
    const intervalo = extrairIntervaloReserva(reserva);
    const status = statusReservaAdmin(reserva);
    const statusText = {
        ativa: 'Agendada',
        concluida: 'Concluída',
        cancelada: 'Cancelada'
    }[status];
    document.getElementById('detalhes-reserva-ambiente').textContent =
        reserva.ambiente || 'Não informado';
    document.getElementById('detalhes-reserva-responsavel').textContent =
        reserva.usuario || 'Não informado';
    document.getElementById('detalhes-reserva-email').textContent = reserva.usuarioEmail || '';
    document.getElementById('detalhes-reserva-email-item').hidden = !reserva.usuarioEmail;
    document.getElementById('detalhes-reserva-data').textContent =
        formatarDataBR(reserva.dataReserva || intervalo?.dataStr) || reserva.data || 'Não informada';
    document.getElementById('detalhes-reserva-horario').textContent =
        intervalo ? `${intervalo.horaInicio} às ${intervalo.horaFim}` : 'Não informado';
    document.getElementById('detalhes-reserva-motivo').textContent =
        reserva.motivo || 'Não informado';
    document.getElementById('detalhes-reserva-situacao').textContent = statusText;
    const podeModificar = reservaAdminPodeModificar(reserva);
    document.getElementById('detalhes-reserva-alterar').hidden = !podeModificar;
    document.getElementById('detalhes-reserva-cancelar').hidden = !podeModificar;
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    modal.querySelector('.close-modal')?.focus();
}

function fecharDetalhesReservaAdmin(restaurarFoco = true) {
    const modal = document.getElementById('modalDetalhesReservaAdmin');
    if (!modal) return;
    modal.style.display = 'none';
    modal.setAttribute('aria-hidden', 'true');
    reservaDetalhesAdminId = null;
    if (restaurarFoco && focoAnteriorDetalhesReserva?.isConnected) {
        focoAnteriorDetalhesReserva.focus({ preventScroll: true });
    }
}

function focarResultadoListaReservas() {
    document.getElementById('lista-resultado-count')?.focus({ preventScroll: true });
}

function alterarReservaSelecionadaAdmin() {
    if (reservaDetalhesAdminId) abrirEdicaoReservaUsuario(reservaDetalhesAdminId, true);
}

function cancelarReservaSelecionadaAdmin() {
    const id = reservaDetalhesAdminId;
    if (!id) return;
    const focoAnterior = focoAnteriorDetalhesReserva;
    fecharDetalhesReservaAdmin(false);
    cancelarReservaAdmin(id, {
        reabrirDetalhesAoVoltar: true,
        focoAnterior
    });
}

function renderizarTabelaAdminReservas() {
    const tbody = document.getElementById('admin-tbody-reservas');
    if (!tbody) return;
    const ambienteId = document.getElementById('filtro-reserva-ambiente').value;
    const date = document.getElementById('filtro-reserva-data').value;
    const user = document.getElementById('filtro-reserva-usuario').value.trim().toLocaleLowerCase('pt-BR');
    const status = document.getElementById('filtro-reserva-status').value;
    const ambientesFiltro = ambientesCadastrados.find((item) => item.id === ambienteId);
    const filtered = todasAsReservas.filter((reserva) => {
        const interval = extrairIntervaloReserva(reserva);
        if (ambienteId && reserva.ambienteId !== ambienteId &&
            reserva.ambiente !== ambientesFiltro?.nome &&
            !ambientesFiltro?.nomesAnteriores.includes(reserva.ambiente)) return false;
        if (date && (reserva.dataReserva || interval?.dataStr) !== date) return false;
        if (user && !`${reserva.usuario || ''} ${reserva.usuarioEmail || ''}`.toLocaleLowerCase('pt-BR').includes(user)) return false;
        return !status || statusReservaAdmin(reserva) === status;
    });

    tbody.replaceChildren();
    if (!filtered.length) {
        const row = tbody.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 5;
        cell.textContent = 'Nenhuma reserva corresponde aos filtros.';
        return;
    }
    filtered.sort((left, right) => {
        const a = extrairIntervaloReserva(left)?.inicio?.getTime() || 0;
        const b = extrairIntervaloReserva(right)?.inicio?.getTime() || 0;
        return b - a;
    }).forEach((reserva) => {
        const row = tbody.insertRow();
        [
            `${reserva.usuario || 'Usuário'}${reserva.usuarioEmail ? `\n${reserva.usuarioEmail}` : ''}`,
            reserva.ambiente || '',
            reserva.data || '',
            reserva.motivo || '',
            statusReservaAdmin(reserva)
        ].forEach((value, index) => {
            const cell = row.insertCell();
            cell.textContent = value;
            if (index === 0 && reserva.usuarioEmail) cell.className = 'admin-user-cell';
        });
    });
}

async function cancelarReservaAdmin(id, {
    reabrirDetalhesAoVoltar = false,
    focoAnterior = null
} = {}) {
    const reserva = todasAsReservas.find((item) => item.id === id);
    const confirmado = await mostrarDialogoTechAgenda({
        tipo: 'aviso',
        titulo: 'Cancelar reserva?',
        mensagem: 'Você está cancelando a reserva de outro usuário. O horário ficará disponível novamente.',
        detalhes: reserva ? detalhesReservaDialogo(reserva) : [],
        cancelavel: true,
        textoCancelar: 'Voltar',
        textoConfirmar: 'Confirmar cancelamento',
        restaurarFoco: false
    });
    if (!confirmado) {
        if (reabrirDetalhesAoVoltar) {
            abrirDetalhesReservaAdmin(id, focoAnterior);
        }
        return;
    }
    try {
        if (window.techAgendaNetlifyAdminSession) {
            await apiNetlifyAdmin('cancelReservation', { id });
        } else if (window.techAgendaAdminSession) {
            await apiJson(`/api/admin/reservas/${encodeURIComponent(id)}/cancelar`, { method: 'PATCH' });
        } else {
            await chamarFuncaoFirebase('cancelReservation', { id });
        }
        await carregarPainelAdmin();
        await atualizarTabela();
        fecharDetalhesReservaAdmin(false);
        focarResultadoListaReservas();
        await mostrarDialogoTechAgenda({
            tipo: 'sucesso',
            titulo: 'Reserva cancelada',
            mensagem: 'A reserva foi cancelada e o horário está disponível novamente.'
        });
    } catch (error) {
        await mostrarDialogoTechAgenda({
            tipo: 'erro',
            titulo: 'Não foi possível cancelar a reserva',
            mensagem: error.message
        });
    }
}

async function excluirReservaAdmin(id) {
    const reserva = todasAsReservas.find((item) => item.id === id);
    const confirmado = await mostrarDialogoTechAgenda({
        tipo: 'aviso',
        titulo: 'Excluir reserva?',
        mensagem: 'Excluir permanentemente este registro de reserva? Esta ação não pode ser desfeita.',
        detalhes: reserva ? detalhesReservaDialogo(reserva) : [],
        cancelavel: true,
        textoCancelar: 'Voltar',
        textoConfirmar: 'Excluir reserva'
    });
    if (!confirmado) return;
    try {
        if (window.techAgendaNetlifyAdminSession) {
            await apiNetlifyAdmin('deleteReservation', { id });
        } else if (window.techAgendaAdminSession) {
            await apiJson(`/api/admin/reservas/${encodeURIComponent(id)}`, { method: 'DELETE' });
        } else {
            await chamarFuncaoFirebase('deleteReservation', { id });
        }
        await carregarPainelAdmin();
        await atualizarTabela();
        mostrarStatusAdmin('Registro de reserva excluído.', 'sucesso');
    } catch (error) {
        mostrarStatusAdmin(error.message);
    }
}

// ==========================================
// GERENCIAMENTO DE NAVEGAÇÃO E INTERFACE
// ==========================================

function mostrarStatusReservasUsuario(mensagem, erro = false) {
    const status = document.getElementById('user-reservations-status');
    if (!status) return;
    status.textContent = mensagem;
    status.className = `user-reservations-status${erro ? ' erro' : ''}`;
}

function reservaUsuarioEhFutura(reservation, agora = new Date()) {
    if (!reservation.dataReserva || !reservation.horaInicio) return false;
    const start = new Date(`${reservation.dataReserva}T${reservation.horaInicio}:00`);
    return Number.isFinite(start.getTime()) && start > agora;
}

function categoriaReservaUsuario(reservation, agora = new Date()) {
    if (reservation.situacao === 'cancelada') return 'canceladas';
    if (reservation.situacao === 'concluida') return 'concluidas';
    if (reservation.situacao === 'ativa' && reservaUsuarioEhFutura(reservation, agora)) {
        return 'agendadas';
    }
    return null;
}

function configurarAbasMinhasReservas() {
    const tabs = document.getElementById('user-reservations-tabs');
    if (!tabs) return;

    tabs.addEventListener('click', (event) => {
        const button = event.target.closest('[data-user-reservation-category]');
        if (!button || !tabs.contains(button)) return;
        selecionarAbaMinhasReservas(button.dataset.userReservationCategory);
    });

    tabs.addEventListener('keydown', (event) => {
        const buttons = [...tabs.querySelectorAll('[data-user-reservation-category]')];
        const currentIndex = buttons.indexOf(document.activeElement);
        if (currentIndex < 0) return;

        let nextIndex;
        if (event.key === 'ArrowRight') nextIndex = (currentIndex + 1) % buttons.length;
        else if (event.key === 'ArrowLeft') nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
        else if (event.key === 'Home') nextIndex = 0;
        else if (event.key === 'End') nextIndex = buttons.length - 1;
        else return;

        event.preventDefault();
        selecionarAbaMinhasReservas(buttons[nextIndex].dataset.userReservationCategory, true);
    });
}

function selecionarAbaMinhasReservas(category, focar = false) {
    const tabs = document.getElementById('user-reservations-tabs');
    const selectedTab = tabs?.querySelector(`[data-user-reservation-category="${category}"]`);
    if (!selectedTab) return;
    abaMinhasReservasAtiva = category;

    tabs.querySelectorAll('[data-user-reservation-category]').forEach((button) => {
        const selected = button === selectedTab;
        button.classList.toggle('active', selected);
        button.setAttribute('aria-selected', String(selected));
        button.tabIndex = selected ? 0 : -1;
    });
    document.getElementById('user-reservations-list')?.setAttribute('aria-labelledby', selectedTab.id);
    if (focar) selectedTab.focus();
    renderizarMinhasReservas();
}

function renderizarMinhasReservas() {
    const list = document.getElementById('user-reservations-list');
    if (!list) return;
    list.replaceChildren();
    const counts = { agendadas: 0, canceladas: 0, concluidas: 0 };
    const categorias = new Map();
    const agora = new Date();
    minhasReservas.forEach((reservation) => {
        const category = categoriaReservaUsuario(reservation, agora);
        if (category) {
            counts[category] += 1;
            categorias.set(reservation, category);
        }
    });
    Object.entries(counts).forEach(([category, count]) => {
        const countElement = document.getElementById(`user-reservations-count-${category}`);
        if (countElement) countElement.textContent = String(count);
    });

    const reservations = minhasReservas.filter((reservation) =>
        categorias.get(reservation) === abaMinhasReservasAtiva
    );
    if (!reservations.length) {
        const empty = document.createElement('p');
        empty.className = 'user-reservations-empty';
        empty.textContent = 'Você não possui reservas nesta categoria.';
        list.appendChild(empty);
        return;
    }

    reservations.forEach((reservation) => {
        const card = document.createElement('article');
        card.className = 'user-reservation-card';
        const heading = document.createElement('div');
        heading.className = 'user-reservation-heading';
        const title = document.createElement('h2');
        title.textContent = reservation.ambiente || 'Ambiente';
        const status = document.createElement('span');
        status.className = `user-reservation-status-badge ${reservation.situacao}`;
        status.textContent = {
            ativa: 'Agendada',
            concluida: 'Encerrada',
            cancelada: 'Cancelada'
        }[reservation.situacao] || 'Agendada';
        heading.append(title, status);

        const date = document.createElement('p');
        date.textContent = `Data e horário: ${formatarDataBR(reservation.dataReserva)} • ${reservation.horaInicio} às ${reservation.horaFim}`;
        const reason = document.createElement('p');
        reason.textContent = `Motivo: ${reservation.motivo || 'Agendamento de ambiente'}`;
        card.append(heading, date, reason);

        if (abaMinhasReservasAtiva === 'agendadas' && reservaUsuarioEhFutura(reservation)) {
            const actions = document.createElement('div');
            actions.className = 'user-reservation-actions';
            const editButton = document.createElement('button');
            editButton.type = 'button';
            editButton.className = 'admin-action-button';
            editButton.textContent = 'Alterar reserva';
            editButton.addEventListener('click', () => abrirEdicaoReservaUsuario(reservation.id));
            const cancelButton = document.createElement('button');
            cancelButton.type = 'button';
            cancelButton.className = 'admin-action-button danger';
            cancelButton.textContent = 'Cancelar reserva';
            cancelButton.addEventListener('click', () => cancelarReservaUsuario(reservation));
            actions.append(editButton, cancelButton);
            card.appendChild(actions);
        }
        list.appendChild(card);
    });
}

async function carregarMinhasReservas() {
    mostrarStatusReservasUsuario('Carregando suas reservas...');
    try {
        const result = await apiReservasUsuario('list');
        if (!Array.isArray(result)) throw new Error('O servidor retornou uma lista de reservas inválida.');
        minhasReservas = result;
        mostrarStatusReservasUsuario('');
        renderizarMinhasReservas();
    } catch (error) {
        minhasReservas = [];
        renderizarMinhasReservas();
        mostrarStatusReservasUsuario(error.message, true);
    }
}

function abrirEdicaoReservaUsuario(id, administrador = false) {
    const reservation = (administrador ? todasAsReservas : minhasReservas)
        .find((item) => item.id === id);
    const editavel = administrador
        ? reservaAdminPodeModificar(reservation)
        : reservation?.situacao === 'ativa' && reservaUsuarioEhFutura(reservation);
    if (!reservation || !editavel) {
        mostrarStatusReservasUsuario('Somente reservas futuras e ativas podem ser alteradas.', true);
        return;
    }
    reservaEdicaoAdmin = administrador;
    reservaEdicaoAdminId = administrador ? id : null;
    if (administrador) fecharDetalhesReservaAdmin(false);
    const interval = extrairIntervaloReserva(reservation);
    document.getElementById('editar-reserva-id').value = reservation.id;
    document.getElementById('editar-reserva-data').value =
        reservation.dataReserva || interval?.dataStr || '';
    document.getElementById('editar-reserva-data').min = getHojeFormatado();
    document.getElementById('editar-reserva-inicio').value =
        reservation.horaInicio || interval?.horaInicio || '';
    document.getElementById('editar-reserva-fim').value =
        reservation.horaFim || interval?.horaFim || '';
    const environment = ambientesCadastrados.find((item) =>
        item.id === reservation.ambienteId || item.nome === reservation.ambiente
    );
    const startInput = document.getElementById('editar-reserva-inicio');
    const endInput = document.getElementById('editar-reserva-fim');
    const updateTimeLimits = () => {
        const opening = environment?.abertura || '08:00';
        const closing = environment?.fechamento || '18:00';
        const closeMinutes = Number(closing.slice(0, 2)) * 60 + Number(closing.slice(3, 5));
        const minStart = Number(opening.slice(0, 2)) * 60 + Number(opening.slice(3, 5));
        const latestStart = Math.max(minStart, closeMinutes - 1);
        const currentStart = startInput.value || opening;
        const startMinutes = Number(currentStart.slice(0, 2)) * 60 + Number(currentStart.slice(3, 5));
        const minEnd = Math.min(closeMinutes, Math.max(minStart, startMinutes + 1));
        const format = (minutes) =>
            `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
        startInput.min = opening;
        startInput.max = format(latestStart);
        endInput.min = format(minEnd);
        endInput.max = closing;
    };
    startInput.onchange = updateTimeLimits;
    updateTimeLimits();
    const status = document.getElementById('editar-reserva-status');
    status.textContent = '';
    status.classList.remove('erro');
    const modal = document.getElementById('modalEditarReservaUsuario');
    modal.style.display = 'flex';
    modal.setAttribute('aria-hidden', 'false');
    document.getElementById('editar-reserva-data').focus();
}

function fecharEdicaoReservaUsuario(retornarParaDetalhes = true) {
    const modal = document.getElementById('modalEditarReservaUsuario');
    if (modal) {
        modal.style.display = 'none';
        modal.setAttribute('aria-hidden', 'true');
    }
    const idDetalhes = reservaEdicaoAdminId;
    const retornar = reservaEdicaoAdmin && retornarParaDetalhes && idDetalhes;
    reservaEdicaoAdmin = false;
    reservaEdicaoAdminId = null;
    if (retornar) abrirDetalhesReservaAdmin(idDetalhes, focoAnteriorDetalhesReserva);
}

async function salvarEdicaoReservaUsuario(event) {
    event.preventDefault();
    const reservation = (reservaEdicaoAdmin ? todasAsReservas : minhasReservas).find((item) =>
        item.id === document.getElementById('editar-reserva-id').value
    );
    if (!reservation) return;
    const data = {
        dataReserva: document.getElementById('editar-reserva-data').value,
        horaInicio: document.getElementById('editar-reserva-inicio').value,
        horaFim: document.getElementById('editar-reserva-fim').value
    };
    const reservaDiaInteiro = reservation.diaInteiro === true ||
        (Array.isArray(reservation.segmentos) &&
            reservation.segmentos.length === 2 &&
            reservation.segmentos[0].horaInicio === '08:00' &&
            reservation.segmentos[0].horaFim === '12:00' &&
            reservation.segmentos[1].horaInicio === '13:00' &&
            reservation.segmentos[1].horaFim === '18:00');
    data.diaInteiro = reservaDiaInteiro &&
        data.horaInicio === '08:00' && data.horaFim === '18:00';
    const status = document.getElementById('editar-reserva-status');
    const submit = event.currentTarget.querySelector('button[type="submit"]');
    status.textContent = 'Consultando disponibilidade atual...';
    status.classList.remove('erro');
    submit.disabled = true;
    try {
        const availability = await consultarDisponibilidadeAtualizada();
        const environment = ambientesCadastrados.find((item) =>
            item.id === reservation.ambienteId || item.nome === reservation.ambiente
        );
        const environmentId = reservation.ambienteId || environment?.id || '';
        const limit = Number(availability.limites[environmentId]) || 1;
        const sameEnvironment = (item) => (
            environmentId && item.ambienteId
                ? item.ambienteId === environmentId
                : item.ambiente === reservation.ambiente
        );
        const oldInterval = extrairIntervaloReserva(reservation);
        const ownAvailabilityIndex = availability.reservas.findIndex((item) =>
            sameEnvironment(item) &&
            item.dataReserva === (reservation.dataReserva || oldInterval?.dataStr) &&
            item.horaInicio === (reservation.horaInicio || oldInterval?.horaInicio) &&
            item.horaFim === (reservation.horaFim || oldInterval?.horaFim)
        );
        const candidateSegments = data.diaInteiro
            ? [{ horaInicio: '08:00', horaFim: '12:00' }, { horaInicio: '13:00', horaFim: '18:00' }]
            : [{ horaInicio: data.horaInicio, horaFim: data.horaFim }];
        const occupied = Math.max(...candidateSegments.map((candidate) =>
            availability.reservas.filter((item, index) => {
                if (index === ownAvailabilityIndex || !sameEnvironment(item) ||
                    item.status === 'cancelada' ||
                    item.dataReserva !== data.dataReserva) return false;
                const intervals = Array.isArray(item.segmentos) && item.segmentos.length
                    ? item.segmentos
                    : [{ horaInicio: item.horaInicio, horaFim: item.horaFim }];
                return intervals.some((interval) =>
                    candidate.horaInicio < interval.horaFim &&
                    candidate.horaFim > interval.horaInicio
                );
            }).length
        ));
        if (occupied >= limit) {
            throw new Error('O horário escolhido não está mais disponível para este ambiente.');
        }
        status.textContent = 'Salvando alteração...';
        if (reservaEdicaoAdmin) {
            if (window.techAgendaNetlifyAdminSession) {
                await apiNetlifyAdmin('updateReservation', { id: reservation.id, data });
            } else if (window.techAgendaAdminSession) {
                await apiJson(`/api/admin/reservas/${encodeURIComponent(reservation.id)}`, {
                    method: 'PUT',
                    body: JSON.stringify(data)
                });
            } else {
                await chamarFuncaoFirebase('updateAdminReservation', {
                    id: reservation.id,
                    data
                });
            }
            reservaEdicaoAdmin = false;
            reservaEdicaoAdminId = null;
            fecharEdicaoReservaUsuario(false);
            await carregarPainelAdmin();
            await atualizarTabela();
            await carregarReservasDisponibilidade();
            focarResultadoListaReservas();
            await mostrarDialogoTechAgenda({
                tipo: 'sucesso',
                titulo: 'Reserva alterada',
                mensagem: 'A data e o horário da reserva foram atualizados com sucesso.'
            });
        } else {
            await apiReservasUsuario('update', { id: reservation.id, data });
            fecharEdicaoReservaUsuario();
            await carregarMinhasReservas();
            await carregarReservasDisponibilidade();
        }
    } catch (error) {
        status.textContent = error.message;
        status.classList.add('erro');
    } finally {
        submit.disabled = false;
    }
}

async function cancelarReservaUsuario(reservation) {
    const confirmado = await mostrarDialogoTechAgenda({
        tipo: 'aviso',
        titulo: 'Cancelar reserva?',
        mensagem: 'Deseja cancelar esta reserva?',
        detalhes: detalhesReservaDialogo(reservation),
        cancelavel: true,
        textoCancelar: 'Voltar',
        textoConfirmar: 'Confirmar cancelamento'
    });
    if (!confirmado) return;
    try {
        await apiReservasUsuario('cancel', { id: reservation.id });
        await carregarMinhasReservas();
        await carregarReservasDisponibilidade();
    } catch (error) {
        mostrarStatusReservasUsuario(error.message, true);
    }
}

function showSection(sectionId, element) {
    if (sectionId === 'minhas-reservas' && !window.firebaseAuth?.currentUser) {
        secaoPendenteAposLogin = 'minhas-reservas';
        window.sessionStorage.setItem('techagenda:pending-section', secaoPendenteAposLogin);
        realizarLoginGoogle();
        return;
    }
    if (sectionId === 'lista' && !temAcessoAdministrativo()) {
        atualizarVisibilidadeMenuAdmin(false);
        showSection('home', document.getElementById('menu-ambientes'));
        return;
    }
    if (sectionId === 'administracao' && !temAcessoAdministrativo()) {
        mostrarPainelAdminBloqueado(window.firebaseAuth?.currentUser
            ? "Esta conta Google não está autorizada como administradora."
            : "Entre com sua conta Google para acessar a administração.");
        if (!window.firebaseAuth?.currentUser) realizarLoginGoogle();
        return;
    }
    if (sectionId === 'administracao' && temAcessoAdministrativo()) {
        if (!isNetlifyAdminPanelRoute()) {
            window.history.replaceState(null, '', '/admin/painel');
        }
    } else if (isNetlifyAdminPanelRoute()) {
        window.history.replaceState(null, '', '/');
    }

    // 1. Esconde todas as seções
    document.querySelectorAll('.view').forEach(v => v.style.display = 'none');
    
    // 2. Mostra a seção clicada
    const secaoAlvo = document.getElementById(sectionId);
    if (secaoAlvo) {
        secaoAlvo.style.display = 'block';
    }

    // Sincroniza a navegação lateral e a barra inferior sem duplicar o fluxo de seções.
    const menuIds = {
        home: 'menu-ambientes',
        reserva: 'menu-reserva',
        'minhas-reservas': 'menu-minhas-reservas',
        lista: 'menu-lista',
        falarComCt: 'menu-falar',
        administracao: 'menu-admin'
    };
    document.querySelectorAll('.nav-links li, .mobile-bottom-nav [data-mobile-section]')
        .forEach((item) => {
            item.classList.remove('active');
            item.removeAttribute('aria-current');
        });
    if (element?.matches('.nav-links li')) element.classList.add('active');
    document.getElementById(menuIds[sectionId])?.classList.add('active');
    const mobileSectionButton = [...document.querySelectorAll('[data-mobile-section]')]
        .find((button) => button.dataset.mobileSection === sectionId);
    if (mobileSectionButton) {
        mobileSectionButton.classList.add('active');
        mobileSectionButton.setAttribute('aria-current', 'page');
    }
    // 4. Se for a tela de reserva, atualiza a grade de disponibilidade
    if (sectionId === 'reserva') {
        garantirDataInicialReserva();
        carregarGradeHorarios();
    }
    if (sectionId === 'lista') {
        definirDataInicialFiltroLista();
        atualizarTabela();
    }
    if (sectionId === 'minhas-reservas') {
        carregarMinhasReservas();
    }
    if (sectionId === 'administracao' && temAcessoAdministrativo()) {
        carregarPainelAdmin();
    }

    // 5. Se estiver no celular, fecha o menu lateral após clicar
    if (window.innerWidth <= 768) {
        const sidebar = document.getElementById('sidebar');
        if (sidebar) sidebar.classList.remove('active');
    }
}

// Atalho do botão "Agendar" do card da aba Ambientes
function abrirReserva(nomeAmbiente) {
    const ambiente = ambientesCadastrados.find((item) => item.nome === nomeAmbiente);
    if (!ambiente || !ambiente.ativo) {
        mostrarDialogoTechAgenda({
            tipo: 'aviso',
            titulo: 'Ambiente indisponível',
            mensagem: 'Este ambiente está temporariamente indisponível.'
        });
        return;
    }
    const selectAmbiente = document.getElementById('select-ambiente');
    if (selectAmbiente) {
        selectAmbiente.value = nomeAmbiente;
    }
    
    trocarFotoReserva();
    garantirDataInicialReserva();
    showSection('reserva');
    carregarGradeHorarios();
    
    // Rola suavemente até o topo da tela
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function trocarFotoReserva() {
    const selectAmbiente = document.getElementById('select-ambiente');
    const imagem = document.getElementById('img-ambiente-reserva');
    const badgeInfo = document.getElementById('badge-ambiente-info');
    
    if (!selectAmbiente || !imagem) return;
    
    const ambiente = ambientesCadastrados.find((item) => item.nome === selectAmbiente.value);
    const sala = ambiente || dadosSalas[selectAmbiente.value] || dadosSalas["Biblioteca"];
    const foto = ambiente ? ambiente.imagem : sala.foto;
    imagem.src = urlImagemAmbiente(foto || "imagens/biblioteca.jpeg");
    
    if (badgeInfo) {
        const capacidade = ambiente ? `${ambiente.capacidade} pessoas` : sala.capacidade;
        badgeInfo.innerText = `${selectAmbiente.value} • Capacidade: ${capacidade || 'Espaço climatizado'}`;
    }
    if (ambiente) {
        const labelInicio = document.querySelector('label[for="hora-inicio"]');
        const labelFim = document.querySelector('label[for="hora-fim"]');
        if (labelInicio) labelInicio.textContent = `Início (${ambiente.abertura} - ${ambiente.fechamento})`;
        if (labelFim) labelFim.textContent = `Término (${ambiente.abertura} - ${ambiente.fechamento})`;
        const expediente = document.querySelector('.horario-expediente-chip span');
        if (expediente) expediente.textContent = `🕒 Expediente: ${ambiente.abertura} às ${ambiente.fechamento}`;
    }
}

function toggleMenu() {
    const sidebar = document.getElementById('sidebar');
    if (sidebar) sidebar.classList.toggle('active');
}

function configurarInstalacaoPwa() {
    const installButton = document.getElementById('btn-instalar-app');
    if (!installButton) return;

    let installPromptEvent = null;
    const userAgent = navigator.userAgent || '';
    const isIosDevice = /iPad|iPhone|iPod/.test(userAgent) ||
        (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches ||
        navigator.standalone === true;
    const isAdminPanel = window.location.pathname.replace(/\/+$/, '') === '/admin/painel';
    const updateInstallButton = () => {
        installButton.hidden = isAdminPanel || isInstalled();
    };

    window.addEventListener('beforeinstallprompt', (event) => {
        event.preventDefault();
        installPromptEvent = event;
        updateInstallButton();
    });
    window.addEventListener('appinstalled', () => {
        installPromptEvent = null;
        installButton.hidden = true;
    });
    const displayMode = window.matchMedia('(display-mode: standalone)');
    displayMode.addEventListener?.('change', updateInstallButton);
    installButton.addEventListener('click', async () => {
        if (isInstalled()) {
            updateInstallButton();
            return;
        }

        const promptEvent = installPromptEvent;
        const hasPrompt = Boolean(promptEvent);
        let mensagem = 'Instale o TechAgenda no seu dispositivo e acesse o sistema de agendamentos diretamente pela tela inicial.';
        let textoConfirmar = 'Instalar';
        if (!hasPrompt) {
            textoConfirmar = 'Entendi';
            const isSafari = /safari/i.test(userAgent) &&
                !/chrome|crios|android|fxios|firefox|edg|opr/i.test(userAgent);
            if (isIosDevice && isSafari) {
                mensagem = 'No Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.';
            } else if (isIosDevice) {
                mensagem = 'Para instalar no iPhone ou iPad, abra esta página no Safari, toque em Compartilhar e escolha “Adicionar à Tela de Início”.';
            } else if (/android/i.test(userAgent)) {
                mensagem = 'No menu do navegador, escolha “Instalar app” ou “Adicionar à tela inicial”. Se nenhuma opção estiver disponível, tente novamente em um navegador compatível.';
            } else {
                mensagem = 'No menu do navegador ou na barra de endereço, procure “Instalar TechAgenda” ou “Instalar aplicativo”. Se essa opção não estiver disponível, tente novamente em um navegador compatível.';
            }
        }

        const confirmado = await mostrarDialogoTechAgenda({
            tipo: 'informacao',
            titulo: 'Instalar aplicativo?',
            mensagem,
            cancelavel: true,
            textoCancelar: 'Cancelar',
            textoConfirmar,
            icone: 'instalar',
            mostrarLogo: true
        });
        if (!confirmado || !hasPrompt || isInstalled()) {
            updateInstallButton();
            return;
        }

        if (installPromptEvent === promptEvent) {
            installPromptEvent = null;
            updateInstallButton();
            try {
                const promptResult = promptEvent.prompt();
                const choice = await promptEvent.userChoice;
                await promptResult;
                if (choice.outcome !== 'accepted') updateInstallButton();
            } catch (error) {
                console.error('Não foi possível iniciar a instalação do TechAgenda:', error);
                await mostrarDialogoTechAgenda({
                    tipo: 'aviso',
                    titulo: 'Instalação indisponível',
                    mensagem: 'Não foi possível iniciar a instalação agora. Tente novamente pelo menu do navegador.'
                });
                updateInstallButton();
            }
        }
    });

    updateInstallButton();
    if ('serviceWorker' in navigator &&
        (window.location.protocol === 'https:' ||
            window.location.hostname === 'localhost' ||
            window.location.hostname === '127.0.0.1')) {
        navigator.serviceWorker.register('/service-worker.js')
            .catch((error) => console.error('Não foi possível registrar o service worker do TechAgenda:', error));
    }
}

// ==========================================
// MÓDULO DE RESERVA: DATAS, HORÁRIOS E GRADE DINÂMICA
// ==========================================

// Retorna a data de hoje no formato YYYY-MM-DD local
function getHojeFormatado() {
    const hoje = new Date();
    const ano = hoje.getFullYear();
    const mes = String(hoje.getMonth() + 1).padStart(2, '0');
    const dia = String(hoje.getDate()).padStart(2, '0');
    return `${ano}-${mes}-${dia}`;
}

// Converte YYYY-MM-DD para DD/MM/YYYY
function formatarDataBR(dataStr) {
    if (!dataStr) return "";
    const partes = dataStr.split('-');
    if (partes.length === 3) {
        return `${partes[2]}/${partes[1]}/${partes[0]}`;
    }
    return dataStr;
}

function normalizarDataReserva(value) {
    const text = String(value || '').trim();
    const iso = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const br = text.match(/^(\d{2})\/(\d{2})\/(\d{4})$/) ||
        text.match(/^(\d{2})(\d{2})(\d{4})$/);
    const ano = iso ? iso[1] : br?.[3];
    const mes = iso ? iso[2] : br?.[2];
    const dia = iso ? iso[3] : br?.[1];
    if (!ano || !mes || !dia) return '';
    const date = new Date(Date.UTC(Number(ano), Number(mes) - 1, Number(dia)));
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== `${ano}-${mes}-${dia}`) {
        return '';
    }
    return `${ano}-${mes}-${dia}`;
}

function normalizarHoraReserva(value) {
    const text = String(value || '').trim();
    const digits = text.match(/^(\d{3,4})$/);
    const match = text.match(/^(\d{1,2}):([0-5]\d)$/) ||
        (digits && [`${digits[1]}:`, digits[1].padStart(4, '0').slice(0, 2), digits[1].padStart(4, '0').slice(2)]);
    if (!match || Number(match[1]) > 23) return '';
    return `${String(Number(match[1])).padStart(2, '0')}:${match[2]}`;
}

function limitesHoraReserva(input) {
    const selectAmbiente = typeof document === 'undefined'
        ? null
        : document.getElementById('select-ambiente');
    const ambiente = typeof ambientesCadastrados === 'undefined'
        ? null
        : ambientesCadastrados.find((item) => item.nome === selectAmbiente?.value);
    const abertura = ambiente?.abertura || '08:00';
    const fechamento = ambiente?.fechamento || '18:00';
    const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));
    const fromMinutes = (minutes) =>
        `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    const minimum = toMinutes(abertura);
    const maximum = toMinutes(fechamento);
    if (input.id === 'hora-inicio') {
        return { min: abertura, max: fromMinutes(Math.max(minimum, maximum - 1)) };
    }
    const startInput = typeof document === 'undefined'
        ? null
        : document.getElementById('hora-inicio');
    const selectedStart = normalizarHoraReserva(startInput?.value || '');
    const minimumEnd = selectedStart
        ? Math.max(minimum, toMinutes(selectedStart) + 1)
        : minimum;
    return {
        min: fromMinutes(Math.min(minimumEnd, maximum)),
        max: fechamento
    };
}

function lerDataReserva() {
    return normalizarDataReserva(document.getElementById('data-reserva')?.value);
}

function criarBotaoSeletor(texto, className, onClick, ariaLabel) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = texto;
    if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
    button.addEventListener('click', onClick);
    return button;
}

function configurarSeletoresReservaPersonalizados() {
    const dateInput = document.getElementById('data-reserva');
    const timeInputs = [
        document.getElementById('hora-inicio'),
        document.getElementById('hora-fim')
    ].filter(Boolean);

    [dateInput, ...timeInputs].filter(Boolean).forEach((input) => {
        input.addEventListener('click', () => abrirSeletorReserva(input));
        input.addEventListener('keydown', (event) => {
            if (event.key === 'Escape' && seletorReservaAberto) {
                event.preventDefault();
                fecharSeletorReserva();
            } else if (['Enter', 'ArrowDown'].includes(event.key)) {
                event.preventDefault();
                abrirSeletorReserva(input);
            }
        });
    });

    document.addEventListener('pointerdown', (event) => {
        if (!seletorReservaAberto) return;
        if (event.target !== seletorReservaAberto.input &&
            !seletorReservaAberto.popup.contains(event.target)) {
            fecharSeletorReserva();
        }
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && seletorReservaAberto) {
            fecharSeletorReserva();
        }
    });
    window.addEventListener('resize', posicionarSeletorReserva);
    window.addEventListener('scroll', posicionarSeletorReserva, true);
}

function abrirSeletorReserva(input) {
    if (seletorReservaAberto?.input === input) {
        fecharSeletorReserva();
        return;
    }
    fecharSeletorReserva();
    const isDate = input.id === 'data-reserva';
    const popup = isDate ? criarCalendarioReserva(input) : criarRelogioReserva(input);
    document.body.appendChild(popup);
    popup.querySelectorAll('.custom-time-wheel').forEach((wheel) => {
        wheel.scrollTop = Number(wheel.dataset.selectedIndex) * Number(wheel.dataset.rowHeight);
    });
    seletorReservaAberto = { input, popup };
    input.setAttribute('aria-expanded', 'true');
    posicionarSeletorReserva();
}

function posicionarSeletorReserva() {
    if (!seletorReservaAberto) return;
    const { input, popup } = seletorReservaAberto;
    const bounds = input.getBoundingClientRect();
    const width = Math.min(input.id === 'data-reserva' ? 340 : 380, window.innerWidth - 24);
    const left = Math.max(12, Math.min(bounds.left, window.innerWidth - width - 12));
    popup.style.width = `${width}px`;
    const height = popup.offsetHeight;
    const top = bounds.bottom + height + 10 <= window.innerHeight
        ? bounds.bottom + 8
        : Math.max(8, bounds.top - height - 8);
    popup.style.left = `${left}px`;
    popup.style.top = `${top}px`;
}

function fecharSeletorReserva() {
    if (!seletorReservaAberto) return;
    const { input, popup } = seletorReservaAberto;
    input.setAttribute('aria-expanded', 'false');
    popup.remove();
    seletorReservaAberto = null;
}

function criarCalendarioReserva(input) {
    const popup = document.createElement('div');
    popup.id = 'reserva-date-picker';
    popup.className = 'custom-reservation-picker custom-reservation-calendar';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', 'Selecionar data da reserva');

    const isoDate = normalizarDataReserva(input.value) || getHojeFormatado();
    const [year, month] = isoDate.split('-').map(Number);
    const state = { year, month: month - 1 };

    function render() {
        popup.replaceChildren();
        const header = document.createElement('div');
        header.className = 'custom-picker-header';
        const previous = criarBotaoSeletor('‹', 'custom-picker-nav', () => {
            state.month -= 1;
            if (state.month < 0) {
                state.month = 11;
                state.year -= 1;
            }
            render();
        }, 'Mês anterior');
        const title = document.createElement('h3');
        title.textContent = new Intl.DateTimeFormat('pt-BR', {
            month: 'long',
            year: 'numeric'
        }).format(new Date(state.year, state.month, 1));
        const next = criarBotaoSeletor('›', 'custom-picker-nav', () => {
            state.month += 1;
            if (state.month > 11) {
                state.month = 0;
                state.year += 1;
            }
            render();
        }, 'Próximo mês');
        header.append(previous, title, next);

        const grid = document.createElement('div');
        grid.className = 'custom-calendar-grid';
        grid.setAttribute('role', 'grid');
        ['S', 'T', 'Q', 'Q', 'S', 'S', 'D'].forEach((day, index) => {
            const weekday = document.createElement('span');
            weekday.className = 'custom-calendar-weekday';
            weekday.textContent = day;
            weekday.setAttribute('aria-label', [
                'Segunda-feira', 'Terça-feira', 'Quarta-feira',
                'Quinta-feira', 'Sexta-feira', 'Sábado', 'Domingo'
            ][index]);
            grid.appendChild(weekday);
        });

        const firstDay = new Date(state.year, state.month, 1);
        const offset = (firstDay.getDay() + 6) % 7;
        const daysInMonth = new Date(state.year, state.month + 1, 0).getDate();
        const selectedDate = normalizarDataReserva(input.value);
        const minimumDate = getHojeFormatado();
        for (let index = 0; index < 42; index += 1) {
            const dayNumber = index - offset + 1;
            const isCurrentMonth = dayNumber >= 1 && dayNumber <= daysInMonth;
            const dayDate = new Date(state.year, state.month, dayNumber);
            const value = `${dayDate.getFullYear()}-${String(dayDate.getMonth() + 1).padStart(2, '0')}-${String(dayDate.getDate()).padStart(2, '0')}`;
            const button = criarBotaoSeletor(
                String(dayDate.getDate()),
                `custom-calendar-day${isCurrentMonth ? '' : ' outside-month'}${value === selectedDate ? ' selected' : ''}`,
                () => {
                    input.value = formatarDataBR(value);
                    input.removeAttribute('aria-invalid');
                    fecharSeletorReserva();
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            );
            button.disabled = !isCurrentMonth || value < minimumDate;
            button.setAttribute('aria-label', formatarDataBR(value));
            if (value === selectedDate) button.setAttribute('aria-pressed', 'true');
            grid.appendChild(button);
        }

        const footer = document.createElement('div');
        footer.className = 'custom-picker-footer';
        footer.appendChild(criarBotaoSeletor('Fechar', 'custom-picker-link', () =>
            fecharSeletorReserva()
        ));
        footer.appendChild(criarBotaoSeletor('Hoje', 'custom-picker-link', () => {
            input.value = formatarDataBR(getHojeFormatado());
            input.removeAttribute('aria-invalid');
            fecharSeletorReserva();
            input.dispatchEvent(new Event('change', { bubbles: true }));
        }));
        popup.append(header, grid, footer);
    }

    render();
    return popup;
}

function criarRelogioReserva(input) {
    const popup = document.createElement('div');
    popup.id = 'reserva-time-picker';
    popup.className = 'custom-reservation-picker custom-reservation-time-picker';
    popup.setAttribute('role', 'dialog');
    popup.setAttribute('aria-label', `Selecionar horário de ${input.id === 'hora-inicio' ? 'início' : 'término'}`);

    const valorAtual = normalizarHoraReserva(input.value);
    const limits = limitesHoraReserva(input);
    const state = {
        hora: valorAtual ? Number(valorAtual.slice(0, 2)) : Number(limits.min.slice(0, 2)),
        minuto: valorAtual ? Number(valorAtual.slice(3, 5)) : Number(limits.min.slice(3, 5)),
        alterado: false
    };
    state.hora = Math.max(
        Number(limits.min.slice(0, 2)),
        Math.min(Number(limits.max.slice(0, 2)), state.hora)
    );
    state.minuto = limitarMinuto(state.minuto, state.hora);

    const rowHeight = 44;
    const hourValues = Array.from({ length: 24 }, (_, index) => index);
    const minuteValues = [
        59,
        ...Array.from({ length: 60 }, (_, index) => index),
        0
    ];
    const header = document.createElement('div');
    header.className = 'custom-time-header';
    const selectedTime = document.createElement('strong');
    const closeButton = criarBotaoSeletor('×', 'custom-picker-close', () => fecharSeletorReserva(), 'Fechar');
    header.append(selectedTime, closeButton);

    const columns = document.createElement('div');
    columns.className = 'custom-time-columns';
    const hourWheel = criarRoda('hora', 'Horas', hourValues);
    const minuteWheel = criarRoda('minuto', 'Minutos', minuteValues);
    columns.append(hourWheel.column, minuteWheel.column);

    const footer = document.createElement('div');
    footer.className = 'custom-picker-footer';
    const apply = criarBotaoSeletor('Aplicar horário', 'custom-picker-apply', () => {
        if (!state.alterado) return;
        input.value = `${String(state.hora).padStart(2, '0')}:${String(state.minuto).padStart(2, '0')}`;
        document.getElementById('btn-dia-inteiro')?.setAttribute('aria-pressed', 'false');
        input.removeAttribute('aria-invalid');
        fecharSeletorReserva();
        input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    apply.disabled = true;
    footer.appendChild(apply);

    function limitesMinuto(hour) {
        let min = 0;
        let max = 59;
        if (input.id === 'hora-inicio' && hour === Number(limits.max.slice(0, 2))) {
            max = Number(limits.max.slice(3, 5));
        }
        if (input.id === 'hora-fim' && hour === Number(limits.min.slice(0, 2))) {
            min = Number(limits.min.slice(3, 5));
        }
        if (input.id === 'hora-fim' && hour === Number(limits.max.slice(0, 2))) {
            max = Number(limits.max.slice(3, 5));
        }
        return { min, max };
    }

    function limitarMinuto(minute, hour = state.hora) {
        const range = limitesMinuto(hour);
        return Math.max(range.min, Math.min(range.max, minute));
    }

    function indiceRoda(kind, value) {
        return kind === 'minuto' ? value + 1 : value;
    }

    function atualizarRoda(wheel, values, value, behavior = 'smooth') {
        const index = indiceRoda(wheel.dataset.kind, value);
        if (index >= 0) {
            wheel.dataset.selectedIndex = String(index);
            wheel.scrollTo({ top: index * rowHeight, behavior });
        }
    }

    function atualizarVisual() {
        selectedTime.textContent = `${String(state.hora).padStart(2, '0')}:${String(state.minuto).padStart(2, '0')}`;
        apply.disabled = !state.alterado;
        const minHour = Number(limits.min.slice(0, 2));
        const maxHour = Number(limits.max.slice(0, 2));
        hourWheel.options.forEach((option, index) => {
            const value = Number(option.dataset.value);
            const selected = index === state.hora;
            const disabled = value < minHour || value > maxHour;
            option.classList.toggle('selected', selected);
            option.classList.toggle('disabled', disabled);
            option.setAttribute('aria-selected', String(selected));
            option.setAttribute('aria-disabled', String(disabled));
        });
        const minuteRange = limitesMinuto(state.hora);
        minuteWheel.options.forEach((option, index) => {
            const value = Number(option.dataset.value);
            const selected = index === indiceRoda('minuto', state.minuto);
            const disabled = value < minuteRange.min || value > minuteRange.max;
            option.classList.toggle('selected', selected);
            option.classList.toggle('disabled', disabled);
            option.setAttribute('aria-selected', String(selected));
            option.setAttribute('aria-disabled', String(disabled));
        });
    }

    function selecionarValor(kind, value, explicit = false, sourceIndex = null) {
        const previousHour = state.hora;
        const previousMinute = state.minuto;
        if (kind === 'hora') {
            state.hora = Math.max(
                Number(limits.min.slice(0, 2)),
                Math.min(Number(limits.max.slice(0, 2)), value)
            );
            state.minuto = limitarMinuto(state.minuto);
        } else {
            state.minuto = limitarMinuto(value);
        }
        state.alterado = state.alterado || explicit ||
            previousHour !== state.hora || previousMinute !== state.minuto;
        atualizarVisual();
        const isWrappedMinute = kind === 'minuto' &&
            (sourceIndex === 0 || sourceIndex === minuteValues.length - 1);
        atualizarRoda(
            kind === 'hora' ? hourWheel.element : minuteWheel.element,
            kind === 'hora' ? hourValues : minuteValues,
            kind === 'hora' ? state.hora : state.minuto,
            isWrappedMinute ? 'auto' : 'smooth'
        );
        if (previousMinute !== state.minuto) {
            atualizarRoda(minuteWheel.element, minuteValues, state.minuto, 'auto');
        }
        if (previousHour !== state.hora) {
            atualizarRoda(hourWheel.element, hourValues, state.hora);
        }
    }

    function criarRoda(kind, label, values) {
        const column = document.createElement('section');
        column.className = 'custom-time-column';
        const heading = document.createElement('h3');
        heading.textContent = label;
        const shell = document.createElement('div');
        shell.className = 'custom-time-wheel-shell';
        const wheel = document.createElement('div');
        wheel.className = 'custom-time-wheel';
        wheel.tabIndex = 0;
        wheel.setAttribute('role', 'listbox');
        wheel.setAttribute('aria-label', label);
        wheel.dataset.kind = kind;
        wheel.dataset.rowHeight = String(rowHeight);

        const spacerTop = document.createElement('span');
        spacerTop.className = 'custom-time-wheel-spacer';
        spacerTop.setAttribute('aria-hidden', 'true');
        wheel.appendChild(spacerTop);
        const options = values.map((value, index) => {
            const option = document.createElement('div');
            option.className = 'custom-time-wheel-option';
            option.textContent = String(value).padStart(2, '0');
            option.dataset.value = String(value);
            option.dataset.index = String(index);
            option.setAttribute('role', 'option');
            option.setAttribute('aria-posinset', String(index + 1));
            option.setAttribute('aria-setsize', String(values.length));
            option.addEventListener('click', () => selecionarValor(kind, value, true, index));
            wheel.appendChild(option);
            return option;
        });
        const spacerBottom = document.createElement('span');
        spacerBottom.className = 'custom-time-wheel-spacer';
        spacerBottom.setAttribute('aria-hidden', 'true');
        wheel.appendChild(spacerBottom);

        const selectionBand = document.createElement('span');
        selectionBand.className = 'custom-time-wheel-selection';
        selectionBand.setAttribute('aria-hidden', 'true');
        shell.append(wheel, selectionBand);
        column.append(heading, shell);

        let settleTimer;
        wheel.addEventListener('scroll', () => {
            clearTimeout(settleTimer);
            settleTimer = setTimeout(() => {
                const index = Math.max(0, Math.min(
                    values.length - 1,
                    Math.round(wheel.scrollTop / rowHeight)
                ));
                selecionarValor(kind, values[index], false, index);
            }, 120);
        }, { passive: true });

        wheel.addEventListener('keydown', (event) => {
            if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) return;
            event.preventDefault();
            const currentValue = kind === 'hora' ? state.hora : state.minuto;
            let value;
            let targetIndex;
            if (event.key === 'Home') {
                value = kind === 'hora' ? Number(limits.min.slice(0, 2)) : limitesMinuto(state.hora).min;
                targetIndex = indiceRoda(kind, value);
            } else if (event.key === 'End') {
                value = kind === 'hora' ? Number(limits.max.slice(0, 2)) : limitesMinuto(state.hora).max;
                targetIndex = indiceRoda(kind, value);
            } else {
                targetIndex = Math.max(0, Math.min(
                    values.length - 1,
                    indiceRoda(kind, currentValue) + (event.key === 'ArrowUp' ? -1 : 1)
                ));
                value = values[targetIndex];
            }
            if (kind === 'minuto') value = limitarMinuto(value);
            selecionarValor(kind, value, true, targetIndex);
        });

        let dragStart = null;
        let dragMoved = false;
        const movePointer = (event) => {
            if (!dragStart) return;
            if (!dragMoved && Math.abs(event.clientY - dragStart.y) > 3) {
                dragMoved = true;
                wheel.classList.add('dragging');
            }
            if (dragMoved) {
                wheel.scrollTop = dragStart.scrollTop - (event.clientY - dragStart.y);
                event.preventDefault();
            }
        };
        const endPointer = (event) => {
            if (!dragStart) return;
            const wasMoved = dragMoved;
            dragStart = null;
            dragMoved = false;
            wheel.classList.remove('dragging');
            if (wheel.hasPointerCapture(event.pointerId)) {
                wheel.releasePointerCapture(event.pointerId);
            }
            if (!wasMoved && event.type === 'pointerup') {
                const option = document.elementFromPoint(event.clientX, event.clientY)
                    ?.closest('.custom-time-wheel-option');
                if (option && wheel.contains(option) && !option.classList.contains('disabled')) {
                    selecionarValor(kind, Number(option.dataset.value), true, Number(option.dataset.index));
                }
            }
        };
        wheel.addEventListener('pointerdown', (event) => {
            if (event.pointerType !== 'mouse' || event.button !== 0) return;
            dragStart = { y: event.clientY, scrollTop: wheel.scrollTop };
            wheel.setPointerCapture(event.pointerId);
        });
        wheel.addEventListener('pointermove', movePointer);
        wheel.addEventListener('pointerup', endPointer);
        wheel.addEventListener('pointercancel', endPointer);

        const selectedValue = kind === 'hora' ? state.hora : state.minuto;
        wheel.dataset.selectedIndex = String(indiceRoda(kind, selectedValue));
        return { column, element: wheel, options };
    }

    popup.append(header, columns, footer);
    atualizarVisual();
    return popup;
}

// Inicializa a data no campo e mantém datas anteriores a hoje indisponíveis no calendário
function garantirDataInicialReserva() {
    const inputData = document.getElementById('data-reserva');
    if (!inputData) return;

    const hoje = getHojeFormatado();
    inputData.dataset.min = hoje;

    const dataAtual = normalizarDataReserva(inputData.value);
    inputData.value = formatarDataBR(dataAtual && dataAtual >= hoje ? dataAtual : hoje);
}

// Chamado ao trocar o ambiente no select da tela de Reserva
function aoMudarAmbiente() {
    trocarFotoReserva();
    const ambiente = ambientesCadastrados.find((item) =>
        item.nome === document.getElementById('select-ambiente')?.value
    );
    const diaInteiro = document.getElementById('btn-dia-inteiro');
    if (diaInteiro?.getAttribute('aria-pressed') === 'true' &&
        (!ambiente || ambiente.abertura > '08:00' || ambiente.fechamento < '18:00')) {
        diaInteiro.setAttribute('aria-pressed', 'false');
        document.getElementById('hora-inicio').value = '';
        document.getElementById('hora-fim').value = '';
        mostrarAlertaReserva(
            'erro',
            'Este ambiente não comporta o período do dia inteiro, das 08:00 às 18:00.'
        );
    } else {
        limparAlertaReserva();
    }
    carregarGradeHorarios();
    aoMudarHorarioManual();
}

function alternarDiaInteiro() {
    const button = document.getElementById('btn-dia-inteiro');
    const inputInicio = document.getElementById('hora-inicio');
    const inputFim = document.getElementById('hora-fim');
    const dataReserva = lerDataReserva() || getHojeFormatado();
    const ambiente = ambientesCadastrados.find((item) =>
        item.nome === document.getElementById('select-ambiente')?.value
    );
    if (!button || !inputInicio || !inputFim) return;

    if (button.getAttribute('aria-pressed') === 'true') {
        button.setAttribute('aria-pressed', 'false');
        inputInicio.value = '';
        inputFim.value = '';
        sincronizarCamposLegados(dataReserva, '', '');
        limparAlertaReserva();
        carregarGradeHorarios();
        return;
    }

    const diaSemana = new Date(`${dataReserva}T00:00:00`).getDay();
    if (!ambiente || !ambiente.ativo || ambiente.abertura > '08:00' ||
        ambiente.fechamento < '18:00' || !ambiente.diasDisponiveis.includes(diaSemana)) {
        mostrarAlertaReserva(
            'erro',
            'Este ambiente não comporta o período do dia inteiro, das 08:00 às 18:00.'
        );
        return;
    }

    button.setAttribute('aria-pressed', 'true');
    inputInicio.value = '08:00';
    inputFim.value = '18:00';
    inputInicio.removeAttribute('aria-invalid');
    inputFim.removeAttribute('aria-invalid');
    sincronizarCamposLegados(dataReserva, '08:00', '18:00');
    aoMudarHorarioManual();
}

// Chamado ao alterar a data no date picker
function aoMudarData() {
    const inputData = document.getElementById('data-reserva');
    if (!inputData) return;

    const hoje = getHojeFormatado();
    const data = normalizarDataReserva(inputData.value);
    if (!data) {
        inputData.setAttribute('aria-invalid', 'true');
        mostrarAlertaReserva("erro", "Informe uma data válida no formato DD/MM/AAAA.");
    } else if (data < hoje) {
        mostrarAlertaReserva("erro", "⚠️ Não é permitido agendar em datas passadas. A data foi redefinida para hoje.");
        inputData.value = formatarDataBR(hoje);
        inputData.removeAttribute('aria-invalid');
    } else {
        inputData.value = formatarDataBR(data);
        inputData.removeAttribute('aria-invalid');
        limparAlertaReserva();
    }

    carregarGradeHorarios();
}

// Chamado ao alterar manualmente hora de início ou término
function reservaCruzaIntervaloAlmoco(horaInicio, horaFim) {
    return horaInicio < '13:00' && horaFim > '12:00';
}

function aoMudarHorarioManual() {
    const inputInicio = document.getElementById('hora-inicio');
    const inputFim = document.getElementById('hora-fim');
    const inputData = document.getElementById('data-reserva');
    const selectAmbiente = document.getElementById('select-ambiente');

    if (!inputInicio || !inputFim) return;

    const horaInicio = normalizarHoraReserva(inputInicio.value);
    const horaFim = normalizarHoraReserva(inputFim.value);
    const diaInteiro = document.getElementById('btn-dia-inteiro')
        ?.getAttribute('aria-pressed') === 'true';
    if ((inputInicio.value && !horaInicio) || (inputFim.value && !horaFim)) {
        inputInicio.setAttribute('aria-invalid', String(Boolean(inputInicio.value && !horaInicio)));
        inputFim.setAttribute('aria-invalid', String(Boolean(inputFim.value && !horaFim)));
        mostrarAlertaReserva("erro", "Informe os horários no formato HH:MM.");
        atualizarDestaqueSlots(inputInicio.value, inputFim.value);
        return;
    }
    inputInicio.value = horaInicio;
    inputFim.value = horaFim;
    const limiteInicio = limitesHoraReserva(inputInicio);
    const limiteFim = limitesHoraReserva(inputFim);
    if ((horaInicio && (horaInicio < limiteInicio.min || horaInicio > limiteInicio.max)) ||
        (horaFim && (horaFim < limiteFim.min || horaFim > limiteFim.max))) {
        inputInicio.setAttribute('aria-invalid', String(Boolean(
            horaInicio && (horaInicio < limiteInicio.min || horaInicio > limiteInicio.max)
        )));
        inputFim.setAttribute('aria-invalid', String(Boolean(
            horaFim && (horaFim < limiteFim.min || horaFim > limiteFim.max)
        )));
        mostrarAlertaReserva("erro", "O horário deve respeitar os limites do campo selecionado.");
        atualizarDestaqueSlots(horaInicio, horaFim);
        return;
    }
    inputInicio.removeAttribute('aria-invalid');
    inputFim.removeAttribute('aria-invalid');
    const dataReserva = inputData ? (lerDataReserva() || getHojeFormatado()) : getHojeFormatado();
    const ambiente = selectAmbiente ? selectAmbiente.value : "Biblioteca";
    const ambienteConfig = ambientesCadastrados.find((item) => item.nome === ambiente);
    const horaAbertura = ambienteConfig?.abertura || '08:00';
    const horaFechamento = ambienteConfig?.fechamento || '18:00';

    // Sincroniza campos ocultos legados
    sincronizarCamposLegados(dataReserva, horaInicio, horaFim);

    if (!horaInicio || !horaFim) {
        atualizarDestaqueSlots(horaInicio, horaFim);
        return;
    }

    // 1. Validação de horário de término anterior ou igual ao início
    if (horaFim <= horaInicio) {
        mostrarAlertaReserva("erro", "⚠️ O horário de término deve ser posterior ao horário de início.");
        atualizarDestaqueSlots(horaInicio, horaFim);
        return;
    }

    if (!diaInteiro && reservaCruzaIntervaloAlmoco(horaInicio, horaFim)) {
        mostrarAlertaReserva("erro", "O horário de almoço (12h às 13h) não pode ser reservado.");
        atualizarDestaqueSlots(horaInicio, horaFim);
        return;
    }

    // 2. Validação de horário fora do expediente configurado para o ambiente
    if (horaInicio < horaAbertura || horaFim > horaFechamento) {
        mostrarAlertaReserva("aviso", `🕒 Este ambiente funciona das ${horaAbertura} às ${horaFechamento}. Escolha dentro do expediente.`);
        atualizarDestaqueSlots(horaInicio, horaFim);
        return;
    }
    if (ambienteConfig && !ambienteConfig.diasDisponiveis.includes(new Date(`${dataReserva}T00:00:00`).getDay())) {
        mostrarAlertaReserva("aviso", "Este ambiente não funciona na data selecionada.");
        atualizarDestaqueSlots(horaInicio, horaFim);
        return;
    }

    // 3. Validação de horário no passado se a data for hoje
    const agora = new Date();
    const dataHoje = getHojeFormatado();
    if (dataReserva === dataHoje) {
        const [hIni, mIni] = horaInicio.split(':').map(Number);
        const dataHoraIni = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), hIni, mIni);
        if (dataHoraIni <= agora) {
            mostrarAlertaReserva("aviso", "⚠️ O horário de início selecionado já passou. Por favor, escolha um horário futuro.");
            atualizarDestaqueSlots(horaInicio, horaFim);
            return;
        }
    }

    // 4. Verificação em tempo real de conflito com reservas existentes
    const segmentos = diaInteiro
        ? [{ horaInicio: '08:00', horaFim: '12:00' }, { horaInicio: '13:00', horaFim: '18:00' }]
        : [{ horaInicio, horaFim }];
    const conflito = segmentos.map((segment) =>
        verificarConflito(ambiente, dataReserva, segment.horaInicio, segment.horaFim)
    ).find(Boolean);
    if (conflito) {
        mostrarAlertaReserva("erro", conflito.mensagem);
    } else {
        limparAlertaReserva();
    }

    atualizarDestaqueSlots(horaInicio, horaFim);
}

// Sincroniza os inputs antigos com IDs 'data-inicio' e 'data-fim' para compatibilidade total
function sincronizarCamposLegados(data, horaInicio, horaFim) {
    const legacyInicio = document.getElementById('data-inicio');
    const legacyFim = document.getElementById('data-fim');
    if (legacyInicio && data && horaInicio) {
        legacyInicio.value = `${data}T${horaInicio}`;
    }
    if (legacyFim && data && horaFim) {
        legacyFim.value = `${data}T${horaFim}`;
    }
}

// Exibe mensagem dinâmica de feedback/alerta no formulário
function mostrarAlertaReserva(tipo, mensagem) {
    const alerta = document.getElementById('alerta-reserva');
    if (!alerta) return;

    alerta.className = `alerta-reserva ${tipo}`;
    alerta.textContent = mensagem;
    alerta.style.display = 'flex';
}

function limparAlertaReserva() {
    const alerta = document.getElementById('alerta-reserva');
    if (!alerta) return;
    alerta.style.display = 'none';
    alerta.innerHTML = '';
}

// Extrai e normaliza intervalo { inicio: Date, fim: Date, dataStr, horaInicio, horaFim } de qualquer formato de reserva
function extrairIntervaloReserva(res) {
    let inicio = null;
    let fim = null;

    if (res.dataInicio && res.dataFim) {
        inicio = new Date(res.dataInicio);
        fim = new Date(res.dataFim);
    } else if (res.dataOrdenacao) {
        if (typeof res.dataOrdenacao.toDate === 'function') {
            inicio = res.dataOrdenacao.toDate();
        } else if (res.dataOrdenacao instanceof Date) {
            inicio = res.dataOrdenacao;
        } else {
            inicio = new Date(res.dataOrdenacao);
        }
    }

    // Se possui string formatada "DD/MM/YYYY ... HH:mm ... até ... DD/MM/YYYY ... HH:mm"
    if (res.data && typeof res.data === 'string') {
        const partes = res.data.split(' até ');
        if (partes.length === 2) {
            const regex = /(\d{2})\/(\d{2})\/(\d{4}).*?(\d{2}):(\d{2})/;
            const m1 = partes[0].match(regex);
            const m2 = partes[1].match(regex);
            if (m1 && m2) {
                inicio = new Date(Number(m1[3]), Number(m1[2]) - 1, Number(m1[1]), Number(m1[4]), Number(m1[5]));
                fim = new Date(Number(m2[3]), Number(m2[2]) - 1, Number(m2[1]), Number(m2[4]), Number(m2[5]));
            }
        } else {
            const match = res.data.match(
                /(\d{2})\/(\d{2})\/(\d{4})\s+das\s+(\d{2}:\d{2})\s+às\s+(\d{2}:\d{2})/
            );
            if (match) {
                inicio = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]),
                    Number(match[4].slice(0, 2)), Number(match[4].slice(3, 5)));
                fim = new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1]),
                    Number(match[5].slice(0, 2)), Number(match[5].slice(3, 5)));
            }
        }
    }

    if (inicio && !isNaN(inicio)) {
        if (!fim || isNaN(fim)) {
            // Duração padrão estimada de 1 hora se não houver horário de término registrado
            fim = new Date(inicio.getTime() + 60 * 60 * 1000);
        }
        return {
            inicio,
            fim,
            dataStr: `${inicio.getFullYear()}-${String(inicio.getMonth() + 1).padStart(2, '0')}-${String(inicio.getDate()).padStart(2, '0')}`,
            horaInicio: `${String(inicio.getHours()).padStart(2, '0')}:${String(inicio.getMinutes()).padStart(2, '0')}`,
            horaFim: `${String(fim.getHours()).padStart(2, '0')}:${String(fim.getMinutes()).padStart(2, '0')}`,
            usuario: res.usuario || "Usuário",
            ambiente: res.ambiente
        };
    }

    return null;
}

function intervalosParaDisponibilidade(reserva) {
    const base = extrairIntervaloReserva(reserva);
    if (!base) return [];
    if (!Array.isArray(reserva.segmentos) || !reserva.segmentos.length) return [base];
    const validSegments = reserva.segmentos.filter((segment) =>
        /^([01]\d|2[0-3]):[0-5]\d$/.test(segment?.horaInicio || '') &&
        /^([01]\d|2[0-3]):[0-5]\d$/.test(segment?.horaFim || '') &&
        segment.horaInicio < segment.horaFim
    );
    if (validSegments.length !== reserva.segmentos.length) return [base];
    return validSegments.map((segment) => {
            const [year, month, day] = base.dataStr.split('-').map(Number);
            const [startHour, startMinute] = segment.horaInicio.split(':').map(Number);
            const [endHour, endMinute] = segment.horaFim.split(':').map(Number);
            const start = new Date(year, month - 1, day, startHour, startMinute);
            const end = new Date(year, month - 1, day, endHour, endMinute);
            return {
                ...base,
                inicio: start,
                fim: end,
                horaInicio: segment.horaInicio,
                horaFim: segment.horaFim
            };
        });
}

// Verifica se um determinado período de agendamento sobrepõe alguma reserva já existente
function verificarConflito(ambiente, dataReserva, horaInicio, horaFim) {
    if (!ambiente || !dataReserva || !horaInicio || !horaFim) return null;

    const configuracaoAmbiente = ambientesCadastrados.find((room) => room.nome === ambiente);
    if (!configuracaoAmbiente) return null;
    const limite = Number.isInteger(limitesAgendamentos[configuracaoAmbiente.id])
        ? limitesAgendamentos[configuracaoAmbiente.id]
        : 1;
    const sobreposicoes = contarReservasSobrepostas(
        configuracaoAmbiente, dataReserva, horaInicio, horaFim
    );
    if (sobreposicoes < limite) return null;
    return {
        mensagem: limite === 1
            ? 'Este horário já está ocupado.'
            : 'O horário está lotado. Escolha outro período.'
    };
}

function contarReservasSobrepostas(configuracaoAmbiente, dataReserva, horaInicio, horaFim) {
    const [hIni, mIni] = horaInicio.split(':').map(Number);
    const [hFim, mFim] = horaFim.split(':').map(Number);
    const [ano, mes, dia] = dataReserva.split('-').map(Number);
    const novoInicio = new Date(ano, mes - 1, dia, hIni, mIni, 0);
    const novoFim = new Date(ano, mes - 1, dia, hFim, mFim, 0);
    const nomesAssociados = [configuracaoAmbiente.nome, ...(configuracaoAmbiente.nomesAnteriores || [])];
    return reservasOcupadas.filter((item) => {
        if (['cancelada', 'concluida', 'concluída', 'concluído', 'concluido',
            'completed', 'finalizada', 'finalizado'].includes(String(item.status).toLocaleLowerCase('pt-BR')) ||
            (item.ambienteId !== configuracaoAmbiente.id && !nomesAssociados.includes(item.ambiente))) return false;
        return intervalosParaDisponibilidade(item).some((interval) =>
            interval.dataStr === dataReserva &&
            novoInicio < interval.fim && novoFim > interval.inicio
        );
    }).length;
}

// ==========================================
// RENDERIZAÇÃO DA GRADE DINÂMICA DE HORÁRIOS
// ==========================================

function carregarGradeHorarios() {
    const container = document.getElementById('container-grade-turnos');
    const inputData = document.getElementById('data-reserva');
    const selectAmbiente = document.getElementById('select-ambiente');
    const textoData = document.getElementById('texto-data-selecionada');
    const tituloGrade = document.getElementById('titulo-grade-disponibilidade');

    if (!container || !inputData || !selectAmbiente) return;

    // Preserva a posição de rolagem para que a navegação não dê saltos ao clicar em um card
    const scrollPosAnterior = container.scrollTop;

    const ambiente = selectAmbiente.value;
    const dataReserva = lerDataReserva() || getHojeFormatado();

    if (textoData) {
        textoData.innerText = `${formatarDataBR(dataReserva)} • ${ambiente}`;
    }
    if (tituloGrade) {
        tituloGrade.innerText = `Disponibilidade - ${ambiente}`;
    }

    const ambienteConfig = ambientesCadastrados.find((item) => item.nome === ambiente);
    if (!ambienteConfig || !ambienteConfig.ativo) {
        container.innerHTML = '<p class="catalogo-vazio">Este ambiente não está disponível.</p>';
        return;
    }
    if (!disponibilidadeCarregada) {
        container.innerHTML = '<p class="catalogo-vazio">Não foi possível carregar a disponibilidade. Tente novamente.</p>';
        return;
    }
    const diaSemana = new Date(`${dataReserva}T00:00:00`).getDay();
    if (!ambienteConfig.diasDisponiveis.includes(diaSemana)) {
        container.innerHTML = '<p class="catalogo-vazio">Este ambiente não funciona na data selecionada.</p>';
        return;
    }
    const minutoInicial = Math.max(horaEmMinutos(ambienteConfig.abertura), 8 * 60);
    const minutoFinal = horaEmMinutos(ambienteConfig.fechamento);
    const grupos = [
        { nome: '🌅 Turno da Manhã', slots: [] },
        { nome: '🌇 Turno da Tarde', slots: [] }
    ];
    for (let inicio = minutoInicial; inicio + 60 <= minutoFinal; inicio += 60) {
        const slot = { inicio: minutosEmHora(inicio), fim: minutosEmHora(inicio + 60) };
        if (inicio < 13 * 60 && inicio + 60 > 12 * 60) continue;
        const grupo = inicio < 12 * 60 ? grupos[0] : grupos[1];
        grupo.slots.push(slot);
    }
    const turnos = grupos.filter((grupo) => grupo.slots.length).map((grupo) => ({
        ...grupo,
        horario: `${grupo.slots[0].inicio} às ${grupo.slots[grupo.slots.length - 1].fim}`
    }));

    const inputInicio = document.getElementById('hora-inicio');
    const inputFim = document.getElementById('hora-fim');
    const horaInicioSel = inputInicio ? inputInicio.value : '';
    const horaFimSel = inputFim ? inputFim.value : '';

    const agora = new Date();
    const dataHoje = getHojeFormatado();
    const eHoje = (dataReserva === dataHoje);

    let html = '';

    turnos.forEach(turno => {
        html += `
            <div class="bloco-turno">
                <div class="titulo-turno">
                    <span>${turno.nome}</span>
                    <span class="badge-turno-horario">${turno.horario}</span>
                </div>
                <div class="grid-slots">
        `;

        turno.slots.forEach(slot => {
            const [hIni, mIni] = slot.inicio.split(':').map(Number);
            const [hFim, mFim] = slot.fim.split(':').map(Number);
            const [ano, mes, dia] = dataReserva.split('-').map(Number);

            const dtSlotIni = new Date(ano, mes - 1, dia, hIni, mIni, 0);
            const dtSlotFim = new Date(ano, mes - 1, dia, hFim, mFim, 0);

            let status = 'disponivel';
            let labelTag = 'Livre';
            let detalheTexto = 'Disponível';
            let disabled = '';
            let onClickAttr = `onclick="selecionarSlotGrade('${slot.inicio}', '${slot.fim}')"`;

            // 1. Checa se o horário já passou hoje
            if (eHoje && dtSlotFim <= agora) {
                status = 'passado';
                labelTag = 'Encerrado';
                detalheTexto = 'Horário passado';
                disabled = 'disabled';
                onClickAttr = '';
            } else {
                // 2. Checa se está ocupado por agendamento existente
                const conflito = verificarConflito(ambiente, dataReserva, slot.inicio, slot.fim);
                if (conflito) {
                    status = 'ocupado';
                    const limite = Number.isInteger(limitesAgendamentos[ambienteConfig.id])
                        ? limitesAgendamentos[ambienteConfig.id]
                        : 1;
                    labelTag = limite === 1 ? 'Reservado' : 'Lotado';
                    detalheTexto = limite === 1 ? 'Horário ocupado' : 'Lotado';
                    disabled = 'disabled';
                    onClickAttr = '';
                } else {
                    const limite = Number.isInteger(limitesAgendamentos[ambienteConfig.id])
                        ? limitesAgendamentos[ambienteConfig.id]
                        : 1;
                    if (limite > 1) {
                        const reservasNoSlot = contarReservasSobrepostas(
                            ambienteConfig, dataReserva, slot.inicio, slot.fim
                        );
                        detalheTexto = `${limite - reservasNoSlot} de ${limite} vagas disponíveis`;
                        labelTag = 'Vagas';
                    }
                    if (horaInicioSel && horaFimSel && horaFimSel > horaInicioSel) {
                        const [hSelIni, mSelIni] = horaInicioSel.split(':').map(Number);
                        const [hSelFim, mSelFim] = horaFimSel.split(':').map(Number);
                        const dtSelIni = new Date(ano, mes - 1, dia, hSelIni, mSelIni, 0);
                        const dtSelFim = new Date(ano, mes - 1, dia, hSelFim, mSelFim, 0);

                        if (dtSlotIni < dtSelFim && dtSlotFim > dtSelIni) {
                            status = 'selecionado';
                            labelTag = 'Selecionado';
                            if (limite === 1) detalheTexto = 'Horário escolhido';
                        }
                    }
                }
            }

            html += `
                <button type="button" 
                        class="slot-btn ${status}" 
                        id="slot-${slot.inicio.replace(':', '')}" 
                        data-inicio="${slot.inicio}" 
                        data-fim="${slot.fim}"
                        ${disabled} 
                        ${onClickAttr}>
                    <div class="slot-hora">🕒 ${slot.inicio} às ${slot.fim}</div>
                    <div class="slot-status">
                        <span>${detalheTexto}</span>
                        <span class="slot-tag ${status === 'disponivel' ? 'livre' : (status === 'ocupado' ? 'reservado' : (status === 'selecionado' ? 'ativo' : 'passado'))}">${labelTag}</span>
                    </div>
                </button>
            `;
        });

        html += `
                </div>
            </div>
        `;
    });

    container.innerHTML = html;
    container.scrollTop = scrollPosAnterior;
}

// Ao clicar em um slot livre na grade, preenche os inputs automaticamente
function selecionarSlotGrade(inicioStr, fimStr) {
    const inputInicio = document.getElementById('hora-inicio');
    const inputFim = document.getElementById('hora-fim');
    const inputData = document.getElementById('data-reserva');

    if (inputInicio && inputFim) {
        document.getElementById('btn-dia-inteiro')?.setAttribute('aria-pressed', 'false');
        inputInicio.value = inicioStr;
        inputFim.value = fimStr;

        const dataReserva = inputData ? (lerDataReserva() || getHojeFormatado()) : getHojeFormatado();
        sincronizarCamposLegados(dataReserva, inicioStr, fimStr);

        limparAlertaReserva();
        carregarGradeHorarios();
    }
}

// Atualiza o destaque visual dos botões de slot conforme os inputs mudam
function atualizarDestaqueSlots(horaInicio, horaFim) {
    carregarGradeHorarios();
}

// ==========================================
// FLUXO DE SALVAMENTO DE RESERVAS COM VALIDAÇÃO
// ==========================================

async function salvarReserva() {
    // 1. Verificação de autenticação
    const firebaseUser = window.firebaseAuth && window.firebaseAuth.currentUser;
    if (!firebaseUser || !usuarioLogado || usuarioLogado.uid !== firebaseUser.uid) {
        realizarLoginGoogle();
        return;
    }

    const selectAmbiente = document.getElementById('select-ambiente');
    const inputMotivo = document.getElementById('motivo');
    const inputData = document.getElementById('data-reserva');
    const inputInicio = document.getElementById('hora-inicio');
    const inputFim = document.getElementById('hora-fim');
    const adminCreation = temAcessoAdministrativo();
    const inputResponsavel = document.getElementById('email-responsavel');

    const ambiente = selectAmbiente ? selectAmbiente.value : "Biblioteca";
    const motivo = inputMotivo ? inputMotivo.value.trim() : "";
    const dataReserva = inputData ? lerDataReserva() : "";
    const horaInicio = inputInicio ? inputInicio.value : "";
    const horaFim = inputFim ? inputFim.value : "";
    const diaInteiro = document.getElementById('btn-dia-inteiro')
        ?.getAttribute('aria-pressed') === 'true';
    const responsavelEmail = adminCreation && inputResponsavel
        ? inputResponsavel.value.trim().toLowerCase()
        : '';
    const ambienteConfig = ambientesCadastrados.find((item) => item.nome === ambiente);

    if (adminCreation && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(responsavelEmail) ||
        responsavelEmail.length > 254)) {
        mostrarAlertaReserva("erro", "Informe um e-mail válido para o responsável.");
        return;
    }
    if (adminCreation && responsavelEmail ===
        String(firebaseUser.email || usuarioLogado.email || '').trim().toLowerCase()) {
        mostrarAlertaReserva("erro", "Não é permitido realizar uma reserva para a própria conta administrativa.");
        return;
    }

    // 2. Validação de preenchimento dos campos obrigatórios
    if (!ambienteConfig || !ambienteConfig.ativo || !dataReserva || !horaInicio || !horaFim) {
        mostrarAlertaReserva("erro", "⚠️ Por favor, preencha a data e os horários de início e término!");
        return;
    }

    const limiteInicio = limitesHoraReserva(inputInicio);
    const limiteFim = limitesHoraReserva(inputFim);
    if (horaInicio < limiteInicio.min || horaInicio > limiteInicio.max ||
        horaFim < limiteFim.min || horaFim > limiteFim.max) {
        mostrarAlertaReserva("erro", "O horário deve respeitar os limites do campo selecionado.");
        return;
    }

    // 3. Validação de data no passado
    const hoje = getHojeFormatado();
    if (dataReserva < hoje) {
        mostrarAlertaReserva("erro", "⚠️ Não é permitido agendar em datas passadas.");
        return;
    }

    // 4. Validação de término posterior ao início
    if (horaFim <= horaInicio) {
        mostrarAlertaReserva("erro", "⚠️ O horário de término deve ser posterior ao horário de início!");
        return;
    }

    if (!diaInteiro && reservaCruzaIntervaloAlmoco(horaInicio, horaFim)) {
        mostrarAlertaReserva("erro", "O horário de almoço (12h às 13h) não pode ser reservado.");
        return;
    }

    if (horaInicio < ambienteConfig.abertura || horaFim > ambienteConfig.fechamento) {
        mostrarAlertaReserva("erro", `🕒 Horário inválido: este ambiente funciona das ${ambienteConfig.abertura} às ${ambienteConfig.fechamento}.`);
        return;
    }
    if (diaInteiro && (ambienteConfig.abertura > '08:00' || ambienteConfig.fechamento < '18:00')) {
        mostrarAlertaReserva("erro", "Este ambiente não comporta o período do dia inteiro, das 08:00 às 18:00.");
        return;
    }

    if (!ambienteConfig.diasDisponiveis.includes(new Date(`${dataReserva}T00:00:00`).getDay())) {
        mostrarAlertaReserva("erro", "Este ambiente não funciona na data selecionada.");
        return;
    }

    // 6. Se a data for hoje, valida se o horário não passou
    const agora = new Date();
    if (dataReserva === hoje) {
        const [hIni, mIni] = horaInicio.split(':').map(Number);
        const dataHoraIni = new Date(agora.getFullYear(), agora.getMonth(), agora.getDate(), hIni, mIni);
        if (dataHoraIni <= agora) {
            mostrarAlertaReserva("erro", "⚠️ O horário de início selecionado já passou no dia de hoje!");
            return;
        }
    }

    // 7. Validação estrita de conflito com reservas existentes
    const segmentos = diaInteiro
        ? [{ horaInicio: '08:00', horaFim: '12:00' }, { horaInicio: '13:00', horaFim: '18:00' }]
        : [{ horaInicio, horaFim }];
    const conflito = segmentos.map((segment) =>
        verificarConflito(ambiente, dataReserva, segment.horaInicio, segment.horaFim)
    ).find(Boolean);
    if (conflito) {
        mostrarAlertaReserva("erro", conflito.mensagem);
        return;
    }

    // Prepara os dados para salvar
    const inicioISO = `${dataReserva}T${horaInicio}:00`;
    const fimISO = `${dataReserva}T${horaFim}:00`;
    const dataFormatada = `${formatarDataBR(dataReserva)} das ${horaInicio} às ${horaFim}`;

    const novaReserva = {
        usuario: adminCreation ? responsavelEmail : usuarioLogado.nome,
        usuarioEmail: adminCreation ? responsavelEmail : (usuarioLogado.email || firebaseUser.email || ''),
        usuarioUid: adminCreation ? null : firebaseUser.uid,
        ambienteId: ambienteConfig.id,
        ambiente: ambiente,
        motivo: motivo || "Agendamento de ambiente",
        data: dataFormatada,
        dataInicio: inicioISO,
        dataFim: fimISO,
        dataReserva: dataReserva,
        horaInicio: horaInicio,
        horaFim: horaFim,
        ...(diaInteiro ? {
            diaInteiro: true,
            segmentos: [
                { horaInicio: '08:00', horaFim: '12:00' },
                { horaInicio: '13:00', horaFim: '18:00' }
            ]
        } : {}),
        dataOrdenacao: new Date(inicioISO),
        criadoEm: new Date().toISOString()
    };

    const btnAgendar = document.getElementById('btn-agendar-reserva');
    if (btnAgendar) {
        btnAgendar.disabled = true;
        btnAgendar.innerText = "Salvando Agendamento...";
    }

    try {
        const reservationData = {
            ambienteId: ambienteConfig.id,
            dataReserva,
            horaInicio,
            horaFim,
            motivo,
            ...(diaInteiro ? { diaInteiro: true } : {}),
            ...(adminCreation ? { responsavelEmail } : {})
        };
        let savedReservation;
        if (adminCreation && window.techAgendaBackend === 'local') {
            savedReservation = await apiJson('/api/admin/reservas', {
                method: 'POST',
                body: JSON.stringify(reservationData)
            });
        } else if (adminCreation) {
            savedReservation = await apiNetlifyAdmin('createReservationForUser', {
                data: reservationData
            });
        } else {
            const token = await firebaseUser.getIdToken();
            const endpoint = window.techAgendaBackend === 'local'
                ? '/api/reservas'
                : '/.netlify/functions/reservations';
            savedReservation = await apiJson(endpoint, {
                method: 'POST',
                headers: { Authorization: `Bearer ${token}` },
                body: JSON.stringify(reservationData)
            });
        }
        novaReserva.id = savedReservation.id;

        // Atualiza o cache em memória somente após a confirmação no servidor.
        reservas.push(novaReserva);
        todasAsReservas.push(novaReserva);
        reservasOcupadas.push({
            ambienteId: novaReserva.ambienteId,
            ambiente: novaReserva.ambiente,
            status: 'ativa',
            dataReserva: novaReserva.dataReserva,
            horaInicio: novaReserva.horaInicio,
            horaFim: novaReserva.horaFim,
            segmentos: novaReserva.segmentos
        });

        // Limpa formulário
        if (inputMotivo) inputMotivo.value = "";
        if (inputInicio) inputInicio.value = "";
        if (inputFim) inputFim.value = "";
        document.getElementById('btn-dia-inteiro')?.setAttribute('aria-pressed', 'false');
        if (adminCreation && inputResponsavel) inputResponsavel.value = "";
        limparAlertaReserva();

        // Atualiza a tabela de reservas e a grade
        await atualizarTabela();
        carregarGradeHorarios();

        // Exibe modal de feedback de confirmação
        abrirModalConfirmacao(novaReserva);

    } catch (e) {
        console.error("Erro ao salvar reserva: ", e);
        mostrarAlertaReserva("erro", e.message || "Não foi possível salvar a reserva. Ela não foi confirmada; tente novamente.");
    } finally {
        if (btnAgendar) {
            btnAgendar.disabled = false;
            btnAgendar.innerText = "Agendar Ambiente";
        }
    }
}

function horaEmMinutos(hora) {
    const [horas, minutos] = hora.split(':').map(Number);
    return horas * 60 + minutos;
}

function minutosEmHora(total) {
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function escaparHTML(value) {
    return String(value).replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[character]);
}

// Formatação legível de data para exibição
function formataData(dataString) {
    const d = new Date(dataString);
    if (isNaN(d)) return dataString;
    return d.toLocaleString('pt-BR').replace(',', ' -');
}

// ==========================================
// ATUALIZAÇÃO DA TABELA DE RESERVAS (ABA LISTA)
// ==========================================

function obterDataAtualCentroTecnologico(agora = new Date()) {
    const partes = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Fortaleza',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
    }).formatToParts(agora);
    const data = Object.fromEntries(partes.map(({ type, value }) => [type, value]));
    return `${data.year}-${data.month}-${data.day}`;
}

function definirDataInicialFiltroLista() {
    const filtroData = document.getElementById('lista-filtro-data');
    if (filtroData) filtroData.value = obterDataAtualCentroTecnologico();
}

function deslocarDataFiltroLista(dias) {
    const filtroData = document.getElementById('lista-filtro-data');
    if (!filtroData || filtroData.disabled || !filtroData.value || !Number.isInteger(dias)) return;

    const [ano, mes, dia] = filtroData.value.split('-').map(Number);
    const data = new Date(Date.UTC(ano, mes - 1, dia + dias));
    filtroData.value = [
        data.getUTCFullYear(),
        String(data.getUTCMonth() + 1).padStart(2, '0'),
        String(data.getUTCDate()).padStart(2, '0')
    ].join('-');
    renderizarListaReservas();
}

async function atualizarTabela() {
    if (!temAcessoAdministrativo()) {
        atualizarVisibilidadeMenuAdmin(false);
        showSection('home', document.querySelector('.nav-links li'));
        return;
    }
    const tbody = document.querySelector('#tabela-reservas tbody');
    if (!tbody) return;

    tbody.innerHTML = "<tr><td class='reservation-list-empty' colspan='4'>Carregando reservas...</td></tr>";

    try {
        let listaDocs;
        if (window.techAgendaNetlifyAdminSession) {
            listaDocs = await apiNetlifyAdmin('listReservations');
        } else if (window.techAgendaAdminSession) {
            const response = await apiJson('/api/admin/reservas', { method: 'GET' });
            listaDocs = await response.json();
        } else {
            listaDocs = await chamarFuncaoFirebase('adminReservations');
        }
        if (!Array.isArray(listaDocs)) {
            throw new Error('A resposta do servidor não contém uma lista de reservas válida.');
        }
        todasAsReservas = listaDocs;
        reservas = [...listaDocs];
        reservasOcupadas = listaDocs.map((reservation) => ({
            ambienteId: reservation.ambienteId,
            ambiente: reservation.ambiente,
            status: reservation.status,
            dataReserva: reservation.dataReserva,
            horaInicio: reservation.horaInicio,
            horaFim: reservation.horaFim,
            segmentos: reservation.segmentos,
            dataInicio: reservation.dataInicio,
            dataFim: reservation.dataFim
        }));
        atualizarResumoLista(listaDocs);
        atualizarFiltroAmbientesLista(listaDocs);
        renderizarListaReservas(listaDocs);
    } catch (error) {
        console.error('Erro ao buscar reservas administrativas no Firestore:', error);
        todasAsReservas = [];
        reservas = [];
        atualizarResumoLista([]);
        atualizarFiltroAmbientesLista([]);
        tbody.replaceChildren();
        const row = tbody.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 4;
        cell.className = 'reservation-list-empty';
        cell.textContent = error.message || 'Não foi possível carregar as reservas. Tente novamente mais tarde.';
        const resultCount = document.getElementById('lista-resultado-count');
        if (resultCount) resultCount.textContent = 'Reservas indisponíveis no momento.';
    }
}

function configurarFiltrosLista() {
    const search = document.getElementById('lista-pesquisa');
    const environment = document.getElementById('lista-filtro-ambiente');
    const date = document.getElementById('lista-filtro-data');
    const status = document.getElementById('lista-filtro-situacao');
    const showAll = document.getElementById('lista-exibir-todas');
    [search, environment, date, status].forEach((control) => {
        if (!control) return;
        control.addEventListener('input', () => renderizarListaReservas());
        control.addEventListener('change', () => renderizarListaReservas());
    });
    document.querySelectorAll('[data-list-date-offset]').forEach((button) => {
        button.addEventListener('click', () => {
            deslocarDataFiltroLista(Number(button.dataset.listDateOffset));
        });
    });
    if (showAll) {
        showAll.addEventListener('change', () => {
            if (date) date.disabled = showAll.checked;
            document.querySelectorAll('[data-list-date-offset]').forEach((button) => {
                button.disabled = showAll.checked;
            });
            renderizarListaReservas();
        });
        if (date) date.disabled = showAll.checked;
        document.querySelectorAll('[data-list-date-offset]').forEach((button) => {
            button.disabled = showAll.checked;
        });
    }

    const tbody = document.querySelector('#tabela-reservas tbody');
    tbody?.addEventListener?.('click', (event) => {
        const row = event.target.closest('tr[data-reservation-id]');
        if (row && tbody.contains(row)) abrirDetalhesReservaAdmin(row.dataset.reservationId);
    });
    tbody?.addEventListener?.('keydown', (event) => {
        const row = event.target.closest('tr[data-reservation-id]');
        if (!row || !tbody.contains(row) || !['Enter', ' '].includes(event.key)) return;
        event.preventDefault();
        abrirDetalhesReservaAdmin(row.dataset.reservationId);
    });

    const detailsModal = document.getElementById('modalDetalhesReservaAdmin');
    const editModal = document.getElementById('modalEditarReservaUsuario');
    detailsModal?.addEventListener?.('click', (event) => {
        if (event.target === detailsModal) fecharDetalhesReservaAdmin();
    });
    editModal?.addEventListener?.('click', (event) => {
        if (event.target === editModal) fecharEdicaoReservaUsuario();
    });
    document.addEventListener?.('keydown', (event) => {
        const activeModal = [detailsModal, editModal]
            .find((modal) => modal?.style.display === 'flex');
        if (!activeModal) return;
        if (event.key === 'Escape') {
            event.preventDefault();
            if (activeModal === detailsModal) fecharDetalhesReservaAdmin();
            else fecharEdicaoReservaUsuario();
            return;
        }
        if (event.key !== 'Tab') return;
        const focusable = [...activeModal.querySelectorAll(
            'button:not([hidden]):not(:disabled), input:not([type="hidden"]):not(:disabled)'
        )];
        if (!focusable.length) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        }
    });
}

function situacaoReservaLista(reserva, agora = new Date()) {
    const status = String(reserva.status || reserva.situacao || '').toLocaleLowerCase('pt-BR');
    if (reserva.canceladoEm || ['cancelada', 'cancelado', 'cancelled', 'canceled'].includes(status)) {
        return 'cancelada';
    }
    if (['concluida', 'concluído', 'concluido', 'completed', 'finalizada', 'finalizado'].includes(status)) {
        return 'concluida';
    }
    const intervalo = extrairIntervaloReserva(reserva);
    return intervalo && intervalo.fim <= agora ? 'concluida' : 'ativa';
}

function atualizarResumoLista(lista) {
    const counts = { ativa: 0, concluida: 0, cancelada: 0 };
    const agora = new Date();
    lista.forEach((reserva) => {
        counts[situacaoReservaLista(reserva, agora)] += 1;
    });
    const values = {
        'lista-total-reservas': lista.length,
        'lista-reservas-ativas': counts.ativa,
        'lista-reservas-concluidas': counts.concluida,
        'lista-reservas-canceladas': counts.cancelada
    };
    Object.entries(values).forEach(([id, value]) => {
        const element = document.getElementById(id);
        if (element) element.textContent = value;
    });
}

function atualizarFiltroAmbientesLista(lista) {
    const select = document.getElementById('lista-filtro-ambiente');
    if (!select) return;
    const currentValue = select.value;
    const names = [...new Set(lista.map((reserva) => reserva.ambiente).filter(Boolean))]
        .sort((left, right) => left.localeCompare(right, 'pt-BR'));
    select.replaceChildren(new Option('Todos os ambientes', ''));
    names.forEach((name) => select.add(new Option(name, name)));
    if (names.includes(currentValue)) select.value = currentValue;
}

function renderizarListaReservas(lista = todasAsReservas) {
    const tbody = document.querySelector('#tabela-reservas tbody');
    if (!tbody) return;
    const search = document.getElementById('lista-pesquisa')?.value.trim().toLocaleLowerCase('pt-BR') || '';
    const environment = document.getElementById('lista-filtro-ambiente')?.value || '';
    const date = document.getElementById('lista-filtro-data')?.value || '';
    const status = document.getElementById('lista-filtro-situacao')?.value || '';
    const showAll = document.getElementById('lista-exibir-todas')?.checked || false;
    const now = new Date();
    const filtered = lista.filter((reserva) => {
        const matchesSearch = `${reserva.usuario || ''} ${reserva.ambiente || ''}`
            .toLocaleLowerCase('pt-BR').includes(search);
        if (!matchesSearch || (environment && reserva.ambiente !== environment)) return false;
        const interval = extrairIntervaloReserva(reserva);
        if (!showAll && date && interval?.dataStr !== date) return false;
        return !status || situacaoReservaLista(reserva, now) === status;
    }).sort((left, right) => {
        const startA = extrairIntervaloReserva(left)?.inicio?.getTime() || 0;
        const startB = extrairIntervaloReserva(right)?.inicio?.getTime() || 0;
        return startA - startB;
    });

    tbody.replaceChildren();
    if (!filtered.length) {
        const row = tbody.insertRow();
        const cell = row.insertCell();
        cell.colSpan = 4;
        cell.className = 'reservation-list-empty';
        cell.textContent = lista.length
            ? 'Nenhuma reserva corresponde aos filtros selecionados.'
            : 'Nenhuma reserva cadastrada até o momento.';
    } else {
        filtered.forEach((reserva) => tbody.appendChild(criarLinhaReservaLista(reserva, now)));
    }
    const resultCount = document.getElementById('lista-resultado-count');
    if (resultCount) {
        resultCount.textContent = `Exibindo ${filtered.length} de ${lista.length} ${lista.length === 1 ? 'reserva' : 'reservas'}`;
    }
}

function criarLinhaReservaLista(reserva, agora) {
    const row = document.createElement('tr');
    if (reserva.id) {
        row.dataset.reservationId = reserva.id;
        row.tabIndex = 0;
        row.setAttribute('role', 'button');
        row.setAttribute('aria-haspopup', 'dialog');
        row.setAttribute('aria-label', `Ver detalhes da reserva de ${reserva.ambiente || 'ambiente'} por ${reserva.usuario || 'usuário'}`);
    }
    const interval = extrairIntervaloReserva(reserva);
    const status = situacaoReservaLista(reserva, agora);
    const environment = document.createElement('td');
    environment.dataset.label = 'Ambiente';
    const environmentName = document.createElement('span');
    environmentName.className = 'reservation-list-environment';
    environmentName.textContent = reserva.ambiente || 'Ambiente não informado';
    environment.appendChild(environmentName);

    const user = document.createElement('td');
    user.dataset.label = 'Responsável';
    const userName = document.createElement('strong');
    userName.className = 'reservation-list-user';
    userName.textContent = reserva.usuario || 'Usuário';
    user.appendChild(userName);
    if (reserva.motivo) {
        const reason = document.createElement('small');
        reason.className = 'reservation-list-reason';
        reason.textContent = reserva.motivo;
        user.appendChild(reason);
    }

    const schedule = document.createElement('td');
    schedule.dataset.label = 'Data e horário';
    if (interval) {
        const dateText = document.createElement('strong');
        dateText.className = 'reservation-list-date';
        dateText.textContent = interval.inicio.toLocaleDateString('pt-BR', {
            day: '2-digit',
            month: 'short',
            year: 'numeric'
        });
        const timeText = document.createElement('span');
        timeText.className = 'reservation-list-time';
        timeText.textContent = `${interval.horaInicio} – ${interval.horaFim}`;
        schedule.append(dateText, timeText);
    } else {
        const dateText = document.createElement('span');
        dateText.className = 'reservation-list-date';
        dateText.textContent = reserva.data || 'Data não informada';
        schedule.appendChild(dateText);
    }

    const situation = document.createElement('td');
    situation.dataset.label = 'Situação';
    const badge = document.createElement('span');
    badge.className = `reservation-status-badge ${status}`;
    const dot = document.createElement('span');
    dot.className = 'reservation-status-dot';
    dot.setAttribute('aria-hidden', 'true');
    badge.append(dot, document.createTextNode({
        ativa: 'Agendada',
        concluida: 'Concluída',
        cancelada: 'Cancelada'
    }[status]));
    situation.appendChild(badge);
    row.append(environment, user, schedule, situation);
    return row;
}

// ==========================================
// MODAL DE CONFIRMAÇÃO DE AGENDAMENTO
// ==========================================

function abrirModalConfirmacao(reserva) {
    const modal = document.getElementById('modalConfirmacaoReserva');
    const detalhes = document.getElementById('resumo-reserva-detalhes');

    if (!modal || !detalhes) {
        mostrarDialogoTechAgenda({
            tipo: 'sucesso',
            titulo: 'Agendamento Realizado!',
            mensagem: `Agendamento de ${reserva.ambiente} realizado com sucesso.`
        });
        return;
    }

    detalhes.replaceChildren();
    const itens = [
        ["Ambiente:", reserva.ambiente],
        ["Data e Horário:", reserva.data],
        ["Responsável:", reserva.usuario]
    ];
    if (reserva.motivo) itens.push(["Motivo:", reserva.motivo]);
    itens.forEach(([rotulo, valor]) => {
        const item = document.createElement('div');
        item.className = 'resumo-item';
        const textoRotulo = document.createElement('span');
        textoRotulo.textContent = rotulo;
        const textoValor = document.createElement('strong');
        textoValor.textContent = valor || "";
        item.append(textoRotulo, textoValor);
        detalhes.appendChild(item);
    });

    modal.style.display = 'flex';
}

function fecharModalConfirmacao() {
    const modal = document.getElementById('modalConfirmacaoReserva');
    if (modal) modal.style.display = 'none';
}

function irParaListaReservas() {
    fecharModalConfirmacao();
    showSection('lista');
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ==========================================
// AUTENTICAÇÃO GOOGLE E PERFIL DO USUÁRIO
// ==========================================

function alternarAutenticacaoUsuario() {
    if (usuarioLogado) {
        sairDaConta();
        return;
    }

    realizarLoginGoogle();
}

function mostrarErroAutenticacao(mensagem) {
    return mostrarDialogoTechAgenda({
        tipo: 'erro',
        titulo: 'Erro na autenticação',
        mensagem
    });
}

function obterOuCriarPerfil(firebaseUser) {
    if (perfisEmCarregamento.has(firebaseUser.uid)) {
        return perfisEmCarregamento.get(firebaseUser.uid);
    }

    const promessaPerfil = (async () => {
        const referencia = window.firestore.doc(window.db, "usuarios", firebaseUser.uid);
        const documento = await window.firestore.getDoc(referencia);
        const dadosExistentes = documento.exists() ? documento.data() : {};
        const tiposValidos = ["Aluno", "Professor"];
        const perfil = {
            uid: firebaseUser.uid,
            nome: firebaseUser.displayName || dadosExistentes.nome || "Usuário",
            email: firebaseUser.email || dadosExistentes.email || "",
            fotoURL: firebaseUser.photoURL || dadosExistentes.fotoURL || "",
            tipo: tiposValidos.includes(dadosExistentes.tipo)
                ? dadosExistentes.tipo
                : "Aluno"
        };
        const dadosParaSalvar = {
            ...perfil,
            atualizadoEm: window.firestore.serverTimestamp()
        };
        if (!documento.exists()) {
            dadosParaSalvar.criadoEm = window.firestore.serverTimestamp();
        }
        await window.firestore.setDoc(referencia, dadosParaSalvar, { merge: true });
        return perfil;
    })().finally(() => perfisEmCarregamento.delete(firebaseUser.uid));

    perfisEmCarregamento.set(firebaseUser.uid, promessaPerfil);
    return promessaPerfil;
}

async function realizarLoginGoogle() {
    if (loginGoogleEmAndamento) return;
    loginGoogleEmAndamento = true;

    try {
        const api = window.firebaseAuthApi;
        if (!api || !window.firebaseAuth || !window.db || !window.firestore) {
            throw new Error("Firebase Authentication ou Firestore não foi inicializado.");
        }
        await api.setPersistence(window.firebaseAuth, api.browserLocalPersistence);
        const provedor = new api.GoogleAuthProvider();
        await api.signInWithPopup(window.firebaseAuth, provedor);
    } catch (error) {
        console.error("Erro ao autenticar com Google:", error);
        const mensagens = {
            "auth/popup-closed-by-user": "A janela do Google foi fechada antes de concluir o login.",
            "auth/popup-blocked": "O navegador bloqueou a janela do Google. Permita pop-ups e tente novamente.",
            "auth/unauthorized-domain": "Este domínio não está autorizado no Firebase Authentication.",
            "auth/operation-not-allowed": "O provedor Google ainda não foi habilitado no Firebase Console.",
            "permission-denied": "O Firebase recusou o acesso ao perfil. Verifique as regras do Firestore."
        };
        await mostrarErroAutenticacao(mensagens[error.code] || "Não foi possível entrar com Google. Verifique sua conexão e a configuração do Firebase.");
    } finally {
        loginGoogleEmAndamento = false;
    }
}

async function sairDaConta() {
    const confirmado = await mostrarDialogoTechAgenda({
        tipo: 'informacao',
        titulo: 'Encerrar sessão?',
        mensagem: 'Deseja encerrar sua sessão atual?',
        cancelavel: true,
        textoCancelar: 'Cancelar',
        textoConfirmar: 'Sim, sair'
    });
    if (!confirmado) return;

    try {
        if (window.techAgendaNetlifyAdminSession || window.techAgendaAdminSession) {
            await encerrarSessaoAdminServidor();
        }
        await window.firebaseAuthApi.signOut(window.firebaseAuth);
        if (isAdminRoute()) {
            window.location.replace('/?login=google');
        }
        if (!window.firebaseAuth.currentUser) {
            sincronizarEstadoAutenticacao(null);
        }
    } catch (error) {
        console.error("Erro ao sair da conta Google:", error);
        await mostrarDialogoTechAgenda({
            tipo: 'erro',
            titulo: 'Erro ao encerrar sessão',
            mensagem: 'Não foi possível encerrar a sessão. Tente novamente.'
        });
    }
}

function atualizarInterfaceUsuario() {
    const textoTopo = document.getElementById('texto-usuario-topo');
    const iconeLogin = document.getElementById('icone-login-topo');
    const avatar = document.getElementById('avatar-usuario-topo');
    if (!textoTopo) return;
    const botaoStatus = document.getElementById('btn-status-usuario');
    if (botaoStatus) {
        const adminPanelRoute = isNetlifyAdminPanelRoute();
        botaoStatus.hidden = adminPanelRoute;
        botaoStatus.style.display = adminPanelRoute ? 'none' : '';
    }
    
    if (usuarioLogado) {
        const primeiroNome = usuarioLogado.nome.split(' ')[0];
        const tipoExibido = usuarioLogado.tipo === 'Aluno' ? 'Usuário' : usuarioLogado.tipo;
        if (window.innerWidth <= 768) {
            textoTopo.innerText = `${primeiroNome} | Sair`;
        } else {
            textoTopo.innerText = `${primeiroNome} (${tipoExibido}) | Sair`;
        }
        if (iconeLogin) iconeLogin.hidden = true;
        if (avatar) {
            avatar.hidden = !usuarioLogado.fotoURL;
            avatar.src = usuarioLogado.fotoURL || "";
            avatar.title = usuarioLogado.nome;
        }
        if (botaoStatus) botaoStatus.title = `Sair da conta de ${usuarioLogado.nome}`;
    } else {
        textoTopo.innerText = "Entrar";
        if (iconeLogin) iconeLogin.hidden = false;
        if (avatar) {
            avatar.hidden = true;
            avatar.removeAttribute('src');
        }
        if (botaoStatus) botaoStatus.title = "Entrar com Google";
    }
}

// ==========================================
// GERENCIAMENTO DE MODAIS DE INFORMAÇÃO
// ==========================================

function abrirInformacao(nomeSala) {
    const modal = document.getElementById('modalInformacao');
    const ambiente = ambientesCadastrados.find((item) => item.id === nomeSala || item.nome === nomeSala);

    const modalTitulo = document.getElementById('modalTitulo');
    if (modalTitulo) modalTitulo.innerText = ambiente?.nome || nomeSala;
    
    const listaInfo = document.getElementById('listaInfo');
    const listaRecursos = document.getElementById('listaRecursos');
    
    if (listaInfo) {
        listaInfo.replaceChildren();
        (ambiente?.informacoes || dadosSalasFallback(nomeSala).info).forEach((item) => {
            const listItem = document.createElement('li');
            listItem.textContent = item;
            listaInfo.appendChild(listItem);
        });
    }
    if (listaRecursos) {
        listaRecursos.replaceChildren();
        (ambiente?.recursos || dadosSalasFallback(nomeSala).recursos).forEach((item) => {
            const listItem = document.createElement('li');
            listItem.textContent = item;
            listaRecursos.appendChild(listItem);
        });
    }

    if (modal) modal.style.display = 'flex';
}

function dadosSalasFallback(name) {
    const ambiente = ambientesCadastrados.find((item) => item.nome === name);
    return ambiente ? { info: ambiente.informacoes, recursos: ambiente.recursos } : {
        info: ['Informações do ambiente indisponíveis.'],
        recursos: []
    };
}

function fecharModal() {
    const modal = document.getElementById('modalInformacao');
    if (modal) modal.style.display = 'none';
}

// Evento global para fechar modais ao clicar no fundo
window.onclick = function(event) {
    const modalInfo = document.getElementById('modalInformacao');
    const modalConfirmacao = document.getElementById('modalConfirmacaoReserva');
    
    if (event.target === modalInfo) {
        fecharModal();
    }
    if (event.target === modalConfirmacao) {
        fecharModalConfirmacao();
    }
};