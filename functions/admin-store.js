const { toReservationAvailability } = require('./reservation-availability');
const { RESERVATION_LIMITS, reservationLimitFor } = require('./reservation-limits');

const INITIAL_ENVIRONMENTS = [
    {
        id: 'biblioteca',
        nome: 'Biblioteca',
        descricao: 'Sala climatizada, iluminação ambiente e capacidade para 15 pessoas.',
        capacidade: 15,
        imagem: 'imagens/biblioteca.jpeg',
        informacoes: ['Sala climatizada', 'Iluminação ambiente', 'Capacidade: 15 pessoas'],
        recursos: ['Internet banda larga', 'Mesas redondas grandes', 'Cadeiras confortáveis', 'Acervo de livros', 'Suporte humano']
    },
    {
        id: 'sala-01',
        nome: 'Sala 01',
        descricao: 'Sala climatizada, iluminação ambiente e capacidade para 30 pessoas.',
        capacidade: 30,
        imagem: 'imagens/sala01.jpeg',
        informacoes: ['Sala climatizada', 'Iluminação ambiente', 'Capacidade: 30 pessoas'],
        recursos: ['Internet banda larga', 'Mesa para docente', 'Cadeiras', 'Data Show', 'Tela de projeção', 'Quadro branco', 'Caixa de som']
    },
    {
        id: 'sala-02',
        nome: 'Sala 02',
        descricao: 'Sala climatizada, iluminação ambiente e capacidade para 30 pessoas.',
        capacidade: 30,
        imagem: 'imagens/sala02.jpeg',
        informacoes: ['Sala climatizada', 'Iluminação ambiente', 'Capacidade: 30 pessoas'],
        recursos: ['Internet banda larga', 'Mesa para docente', 'Cadeiras', 'Data Show', 'Tela de projeção', 'Quadro branco', 'Caixa de som']
    },
    {
        id: 'sala-de-reuniao',
        nome: 'Sala de Reunião',
        descricao: 'Sala climatizada, iluminação ambiente e capacidade para 10 pessoas.',
        capacidade: 10,
        imagem: 'imagens/salareuniao.jpeg',
        informacoes: ['Sala climatizada', 'Iluminação ambiente', 'Capacidade: 10 pessoas'],
        recursos: ['Internet banda larga', 'Mesas grande', 'Cadeiras confortáveis', 'Data Show', 'Tela de projeção', 'Caixa de som']
    },
    {
        id: 'laboratorio-de-informatica',
        nome: 'Laboratório de Informática',
        descricao: 'Sala climatizada, iluminação ambiente e capacidade para 20 pessoas.',
        capacidade: 20,
        imagem: 'imagens/salainformatica.jpeg',
        informacoes: ['Sala climatizada', 'Iluminação ambiente', 'Capacidade: 20 pessoas'],
        recursos: ['Internet banda larga', 'Computadores', 'Mesas', 'Cadeiras', 'Equipamentos multimídia']
    }
].map((environment) => ({
    ...environment,
    nomeNormalizado: environment.nome.toLocaleLowerCase('pt-BR'),
    abertura: '08:00',
    fechamento: '18:00',
    diasDisponiveis: [0, 1, 2, 3, 4, 5, 6],
    ativo: true
}));

class StoreError extends Error {
    constructor(statusCode, message) {
        super(message);
        this.statusCode = statusCode;
    }
}

function documentId(value) {
    if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(value)) {
        throw new StoreError(400, 'Identificador inválido.');
    }
    return value;
}

function requiredText(value, label, maxLength) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
        throw new StoreError(400, `${label} é obrigatório e deve ter até ${maxLength} caracteres.`);
    }
    return value.trim();
}

function validateEnvironment(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new StoreError(400, 'Dados do ambiente inválidos.');
    }
    const nome = requiredText(input.nome, 'Nome', 100);
    const descricao = requiredText(input.descricao, 'Descrição', 500);
    const capacidade = Number(input.capacidade);
    if (!Number.isInteger(capacidade) || capacidade < 1 || capacidade > 10000) {
        throw new StoreError(400, 'Capacidade deve ser um número inteiro entre 1 e 10000.');
    }
    const imagem = requiredText(input.imagem, 'Imagem', 1000);
    const netlifyImage = /^\/\.netlify\/functions\/environment-images\?key=[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|webp)$/i.test(imagem);
    if (!/^imagens\/[A-Za-z0-9._ -]+$/.test(imagem) &&
        !(imagem.startsWith('https://') && !/[\s"'<>]/.test(imagem)) &&
        !netlifyImage) {
        throw new StoreError(400, 'A imagem deve ser um caminho existente, URL HTTPS ou imagem enviada pelo sistema.');
    }
    const abertura = input.abertura;
    const fechamento = input.fechamento;
    if (!validTime(abertura) || !validTime(fechamento) || abertura >= fechamento) {
        throw new StoreError(400, 'Informe horários válidos, com fechamento posterior à abertura.');
    }
    if (!Array.isArray(input.diasDisponiveis) ||
        input.diasDisponiveis.some((day) => !Number.isInteger(day) || day < 0 || day > 6)) {
        throw new StoreError(400, 'Selecione dias de funcionamento válidos.');
    }
    const list = (value, label) => {
        if (!Array.isArray(value) || value.length > 30 ||
            value.some((entry) => typeof entry !== 'string' || !entry.trim() || entry.length > 160)) {
            throw new StoreError(400, `${label} deve conter até 30 itens de no máximo 160 caracteres.`);
        }
        return value.map((entry) => entry.trim());
    };
    if (typeof input.ativo !== 'boolean') {
        throw new StoreError(400, 'A disponibilidade do ambiente é inválida.');
    }
    return {
        nome,
        descricao,
        capacidade,
        imagem,
        informacoes: list(input.informacoes, 'Informações'),
        recursos: list(input.recursos, 'Recursos'),
        abertura,
        fechamento,
        diasDisponiveis: [...new Set(input.diasDisponiveis)].sort(),
        ativo: input.ativo
    };
}

function validTime(value) {
    return typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
}

function intersectsLunchBreak(start, end) {
    return timeToMinutes(start) < 13 * 60 && timeToMinutes(end) > 12 * 60;
}

function outsideInstitutionalHours(start, end, opening = '08:00', closing = '18:00') {
    const morningClose = closing < '12:00' ? closing : '12:00';
    const afternoonOpening = opening > '13:00' ? opening : '13:00';
    return !(
        (start >= opening && end <= morningClose) ||
        (start >= afternoonOpening && end <= closing)
    );
}

function intervalForReservation(reservation) {
    let start = reservation.dataInicio;
    let end = reservation.dataFim;
    if (start && end) {
        const startMatch = String(start).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
        const endMatch = String(end).match(/^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/);
        if (startMatch && endMatch) {
            return { date: startMatch[1], start: startMatch[2], end: endMatch[2] };
        }
    }
    if (reservation.dataReserva && validTime(reservation.horaInicio) && validTime(reservation.horaFim)) {
        return {
            date: reservation.dataReserva,
            start: reservation.horaInicio,
            end: reservation.horaFim
        };
    }
    const match = String(reservation.data || '').match(
        /(\d{2})\/(\d{2})\/(\d{4})\s+das\s+(\d{2}:\d{2})\s+às\s+(\d{2}:\d{2})/
    );
    if (!match) return null;
    return {
        date: `${match[3]}-${match[2]}-${match[1]}`,
        start: match[4],
        end: match[5]
    };
}

function fullDaySegments() {
    return [
        { horaInicio: '08:00', horaFim: '12:00' },
        { horaInicio: '13:00', horaFim: '18:00' }
    ];
}

function isFullDayReservation(reservation) {
    return Array.isArray(reservation.segmentos) &&
        reservation.segmentos.length === 2 &&
        reservation.segmentos[0]?.horaInicio === '08:00' &&
        reservation.segmentos[0]?.horaFim === '12:00' &&
        reservation.segmentos[1]?.horaInicio === '13:00' &&
        reservation.segmentos[1]?.horaFim === '18:00';
}

function intervalsForReservation(reservation) {
    const base = intervalForReservation(reservation);
    if (!base) return [];
    if (!Array.isArray(reservation.segmentos) || !reservation.segmentos.length) return [base];

    const segments = reservation.segmentos.map((segment) => ({
        date: base.date,
        start: segment.horaInicio,
        end: segment.horaFim
    }));
    if (segments.some((segment) => !validTime(segment.start) ||
        !validTime(segment.end) || segment.start >= segment.end ||
        intersectsLunchBreak(segment.start, segment.end))) {
        return [base];
    }
    return segments;
}

function reservationOverlapsSegments(reservation, date, candidateSegments) {
    if (reservationStatus(reservation) !== 'ativa') return false;
    return intervalsForReservation(reservation).some((interval) =>
        interval.date === date && candidateSegments.some((segment) =>
            timeToMinutes(segment.horaInicio) < timeToMinutes(interval.end) &&
            timeToMinutes(segment.horaFim) > timeToMinutes(interval.start)
        )
    );
}

function maximumOverlappingReservations(reservationsToCheck, date, candidateSegments) {
    let maximum = 0;
    candidateSegments.forEach((segment) => {
        const overlapping = reservationsToCheck.filter((reservation) =>
            reservationOverlapsSegments(reservation, date, [segment])
        ).length;
        maximum = Math.max(maximum, overlapping);
    });
    return maximum;
}

function reservationStatus(reservation, now = Date.now()) {
    const status = String(reservation.status || reservation.situacao || '').toLocaleLowerCase('pt-BR');
    if (reservation.canceladoEm ||
        ['cancelada', 'cancelado', 'cancelled', 'canceled'].includes(status)) {
        return 'cancelada';
    }
    if (['concluida', 'concluída', 'concluído', 'concluido',
        'completed', 'finalizada', 'finalizado'].includes(status)) {
        return 'concluida';
    }
    const interval = intervalForReservation(reservation);
    if (!interval) return 'ativa';
    const end = institutionalTime(interval.date, interval.end);
    return Number.isFinite(end) && end <= now ? 'concluida' : 'ativa';
}

function institutionalTime(date, time) {
    const offsetMinutes = Number(process.env.TECHAGENDA_TIMEZONE_OFFSET_MINUTES ?? 180);
    const safeOffset = Number.isInteger(offsetMinutes) && Math.abs(offsetMinutes) <= 840
        ? offsetMinutes
        : 180;
    const [year, month, day] = date.split('-').map(Number);
    const [hours, minutes] = time.split(':').map(Number);
    return Date.UTC(year, month - 1, day, hours, minutes) + safeOffset * 60 * 1000;
}

function validDate(value) {
    return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
        Number.isFinite(new Date(`${value}T00:00:00Z`).getTime()) &&
        new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
}

function assertGoogleUser(decoded) {
    if (!decoded || typeof decoded.uid !== 'string' || !decoded.uid ||
        decoded.firebase?.sign_in_provider !== 'google.com') {
        throw new StoreError(403, 'Entre com uma conta Google para gerenciar suas reservas.');
    }
}

function normalizeEmail(value) {
    return typeof value === 'string' ? value.trim().toLocaleLowerCase('en-US') : '';
}

function isGoogleProvider(user) {
    return Array.isArray(user?.providerData) &&
        user.providerData.some((provider) => provider.providerId === 'google.com');
}

function serialize(value) {
    if (value && typeof value.toDate === 'function') return value.toDate().toISOString();
    if (value instanceof Date) return value.toISOString();
    if (Array.isArray(value)) return value.map(serialize);
    if (value && typeof value === 'object') {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, serialize(item)]));
    }
    return value;
}

async function queryReservationsByNames(transaction, reservations, names) {
    const queries = [];
    for (let index = 0; index < names.length; index += 30) {
        queries.push(transaction.get(
            reservations.where('ambiente', 'in', names.slice(index, index + 30))
        ));
    }
    const snapshots = await Promise.all(queries);
    return snapshots.flatMap((snapshot) => snapshot.docs);
}

function createAdminStore({ db, auth, FieldValue, adminUid = process.env.ADMIN_UID }) {
    const environments = db.collection('ambientes');
    const reservations = db.collection('reservas');
    const auditLogs = db.collection('adminAuditoria');
    const adminNotifications = db.collection('adminNotifications');
    let seedPromise;

    async function seedExistingEnvironments() {
        if (!seedPromise) {
            seedPromise = Promise.all(INITIAL_ENVIRONMENTS.map(async (environment) => {
                const ref = environments.doc(environment.id);
                await db.runTransaction(async (transaction) => {
                    const snapshot = await transaction.get(ref);
                    if (snapshot.exists) return;
                    const existingEnvironments = await transaction.get(environments);
                    const normalizedName = environment.nome.toLocaleLowerCase('pt-BR');
                    const alreadyRegistered = existingEnvironments.docs.some((doc) => {
                        const existing = doc.data();
                        const existingName = existing.nomeNormalizado ||
                            (typeof existing.nome === 'string'
                                ? existing.nome.toLocaleLowerCase('pt-BR')
                                : '');
                        return existingName === normalizedName;
                    });
                    if (alreadyRegistered) return;
                    transaction.create(ref, {
                        ...environment,
                        criadoEm: FieldValue.serverTimestamp(),
                        atualizadoEm: FieldValue.serverTimestamp(),
                        atualizadoPor: 'migração inicial'
                    });
                });
            })).catch((error) => {
                seedPromise = null;
                throw error;
            });
        }
        return seedPromise;
    }

    async function listEnvironments(includeInactive = false) {
        await seedExistingEnvironments();
        const snapshot = await environments.get();
        const items = snapshot.docs.map((doc) => ({ id: doc.id, ...serialize(doc.data()) }));
        return items
            .filter((item) => includeInactive || item.ativo !== false)
            .sort((left, right) => left.nome.localeCompare(right.nome, 'pt-BR'));
    }

    async function listPublicEnvironments() {
        const items = await listEnvironments(false);
        const publicFields = [
            'id', 'nome', 'descricao', 'capacidade', 'imagem', 'informacoes',
            'recursos', 'abertura', 'fechamento', 'diasDisponiveis', 'ativo',
            'nomesAnteriores'
        ];
        return items.map((item) => Object.fromEntries(
            publicFields.filter((field) => item[field] !== undefined).map((field) => [field, item[field]])
        ));
    }

    async function listReservations() {
        const reservationSnapshot = await reservations.get();
        const reservationItems = reservationSnapshot.docs.map((doc) => ({
            id: doc.id,
            ...serialize(doc.data())
        }));
        const now = Date.now();
        return reservationItems.map((item) => ({
            ...item,
            situacao: reservationStatus(item, now)
        }));
    }

    async function listReservationAvailability() {
        const [reservationSnapshot, environmentSnapshot] = await Promise.all([
            reservations.select(
                'ambienteId',
                'ambiente',
                'status',
                'situacao',
                'canceladoEm',
                'dataReserva',
                'horaInicio',
                'horaFim',
                'dataInicio',
                'dataFim',
                'data',
                'segmentos'
            ).get(),
            environments.select('nome').get()
        ]);
        const limits = Object.fromEntries([
            ...Object.entries(RESERVATION_LIMITS),
            ...environmentSnapshot.docs.map((doc) =>
                [doc.id, reservationLimitFor(doc.id, doc.data().nome)]
            )
        ]);
        return {
            reservas: reservationSnapshot.docs.map((doc) =>
                toReservationAvailability(serialize(doc.data()))
            ),
            limites: limits
        };
    }

    async function getDashboard() {
        const [environmentItems, reservationsWithStatus, notifications] = await Promise.all([
            listEnvironments(true),
            listReservations(),
            listAdminNotifications()
        ]);
        return {
            ambientes: environmentItems,
            reservas: reservationsWithStatus,
            notificacoes: notifications,
            resumo: {
                ambientes: environmentItems.length,
                reservas: reservationsWithStatus.length,
                ativas: reservationsWithStatus.filter((item) => item.situacao === 'ativa').length
            }
        };
    }

    function auditEntry(actor, action, entity, entityId, details) {
        return {
            ator: actor,
            acao: action,
            entidade: entity,
            entidadeId: entityId,
            detalhes: serialize(details),
            criadoEm: FieldValue.serverTimestamp()
        };
    }

    async function saveEnvironment(input, id, actor) {
        const data = validateEnvironment(input);
        const ref = id ? environments.doc(documentId(id)) : environments.doc();
        const now = FieldValue.serverTimestamp();
        const auditRef = auditLogs.doc();
        await db.runTransaction(async (transaction) => {
            const existing = id ? await transaction.get(ref) : null;
            if (id && !existing.exists) throw new StoreError(404, 'Ambiente não encontrado.');
            const currentData = existing ? existing.data() : null;
            const [duplicates, legacyDuplicates] = await Promise.all([
                transaction.get(environments.where('nomeNormalizado', '==', data.nome.toLocaleLowerCase('pt-BR'))),
                transaction.get(environments.where('nome', '==', data.nome))
            ]);
            const matchingIds = new Set([...duplicates.docs, ...legacyDuplicates.docs].map((doc) => doc.id));
            if ([...matchingIds].some((duplicateId) => duplicateId !== ref.id)) {
                throw new StoreError(409, 'Já existe um ambiente com esse nome.');
            }
            const saved = {
                ...data,
                nomesAnteriores: [...new Set([
                    ...(currentData?.nomesAnteriores || []),
                    ...(currentData && currentData.nome !== data.nome ? [currentData.nome] : [])
                ])],
                nomeNormalizado: data.nome.toLocaleLowerCase('pt-BR'),
                atualizadoEm: now,
                atualizadoPor: actor
            };
            if (!id) saved.criadoEm = now;
            transaction.set(ref, saved, { merge: true });
            transaction.create(auditRef, auditEntry(actor, id ? 'ambiente_atualizado' : 'ambiente_criado', 'ambiente', ref.id, {
                anterior: currentData,
                novo: data
            }));
        });
        return { id: ref.id, ...data };
    }

    async function deleteEnvironment(id, actor) {
        const ref = environments.doc(documentId(id));
        const auditRef = auditLogs.doc();
        const reservationsById = reservations.where('ambienteId', '==', id);
        await db.runTransaction(async (transaction) => {
            const [environmentSnapshot, idMatches] = await Promise.all([
                transaction.get(ref),
                transaction.get(reservationsById)
            ]);
            if (!environmentSnapshot.exists) throw new StoreError(404, 'Ambiente não encontrado.');
            const references = new Map();
            idMatches.docs.forEach((doc) => references.set(doc.id, doc.data()));
            const names = [...new Set([
                environmentSnapshot.data().nome,
                ...(environmentSnapshot.data().nomesAnteriores || [])
            ])];
            const nameMatches = await queryReservationsByNames(transaction, reservations, names);
            nameMatches.forEach((doc) => references.set(doc.id, doc.data()));
            const hasActiveReservations = [...references.values()].some((reservation) =>
                reservationStatus(reservation) === 'ativa'
            );
            if (hasActiveReservations) {
                throw new StoreError(409, 'Não é possível excluir um ambiente com reservas ativas. Desative-o ou cancele as reservas primeiro.');
            }
            transaction.delete(ref);
            transaction.create(auditRef, auditEntry(actor, 'ambiente_excluido', 'ambiente', id, environmentSnapshot.data()));
        });
    }

    async function cancelReservation(id, actor) {
        await assertAdminActor(actor);
        const ref = reservations.doc(documentId(id));
        const auditRef = auditLogs.doc();
        const notificationRef = adminNotifications.doc();
        await db.runTransaction(async (transaction) => {
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists) throw new StoreError(404, 'Reserva não encontrada.');
            const reservation = snapshot.data();
            const interval = intervalForReservation(reservation);
            if (reservationStatus(reservation) !== 'ativa' || !interval ||
                institutionalTime(interval.date, interval.start) <= Date.now()) {
                throw new StoreError(409, 'Somente reservas futuras e ativas podem ser canceladas.');
            }
            transaction.update(ref, {
                status: 'cancelada',
                canceladoEm: FieldValue.serverTimestamp(),
                canceladoPorUid: actor
            });
            transaction.create(auditRef, auditEntry(actor, 'reserva_cancelada', 'reserva', id, reservation));
            transaction.create(notificationRef, {
                tipo: 'reserva_cancelada',
                reservaId: ref.id,
                responsavel: reservation.usuario || reservation.usuarioEmail || 'Usuário',
                ambiente: reservation.ambiente || '',
                anterior: interval,
                novo: null,
                lida: false,
                criadoEm: FieldValue.serverTimestamp()
            });
        });
    }

    async function assertAdminActor(actor) {
        if (!adminUid || actor !== adminUid) {
            throw new StoreError(403, 'Esta conta não tem permissão para gerenciar reservas.');
        }
        const user = await auth.getUser(actor);
        if (user.disabled || normalizeEmail(user.email) !== 'centrotec.apc@gmail.com' ||
            user.emailVerified !== true || !isGoogleProvider(user)) {
            throw new StoreError(403, 'Esta conta não tem permissão para gerenciar reservas.');
        }
    }

    async function deleteReservation(id, actor) {
        const ref = reservations.doc(documentId(id));
        const auditRef = auditLogs.doc();
        await db.runTransaction(async (transaction) => {
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists) throw new StoreError(404, 'Reserva não encontrada.');
            transaction.delete(ref);
            transaction.create(auditRef, auditEntry(actor, 'reserva_excluida', 'reserva', id, snapshot.data()));
        });
    }

    async function listUserReservations(idToken) {
        const decoded = await auth.verifyIdToken(idToken, true);
        assertGoogleUser(decoded);
        const snapshot = await reservations.where('usuarioUid', '==', decoded.uid).get();
        return snapshot.docs.map((doc) => {
            const reservation = serialize(doc.data());
            return {
                id: doc.id,
                ambienteId: reservation.ambienteId || '',
                ambiente: reservation.ambiente || '',
                motivo: reservation.motivo || '',
                dataReserva: intervalForReservation(reservation)?.date || '',
                horaInicio: intervalForReservation(reservation)?.start || '',
                horaFim: intervalForReservation(reservation)?.end || '',
                diaInteiro: isFullDayReservation(reservation),
                situacao: reservationStatus(reservation),
                data: reservation.data || ''
            };
        }).sort((left, right) =>
            `${left.dataReserva}T${left.horaInicio}`.localeCompare(`${right.dataReserva}T${right.horaInicio}`)
        );
    }

    async function updateUserReservation(id, input, idToken) {
        const decoded = await auth.verifyIdToken(idToken, true);
        assertGoogleUser(decoded);
        return saveReservationUpdate(id, input, {
            ownerUid: decoded.uid,
            ownerEmail: normalizeEmail(decoded.email),
            ownerName: decoded.name || decoded.email
        });
    }

    async function updateAdminReservation(id, input, actor) {
        await assertAdminActor(actor);
        return saveReservationUpdate(id, input, { actor });
    }

    async function saveReservationUpdate(id, input, options) {
        const reservationRef = reservations.doc(documentId(id));
        if (!input || typeof input !== 'object' || Array.isArray(input) ||
            !validDate(input.dataReserva) || !validTime(input.horaInicio) ||
            !validTime(input.horaFim) || input.horaInicio >= input.horaFim) {
            throw new StoreError(400, 'Data e horário da reserva inválidos.');
        }
        const isFullDay = input.diaInteiro === true;
        if (isFullDay && (input.horaInicio !== '08:00' || input.horaFim !== '18:00')) {
            throw new StoreError(400, 'A reserva de dia inteiro deve ser das 08:00 às 18:00.');
        }
        const candidateSegments = isFullDay
            ? fullDaySegments()
            : [{ horaInicio: input.horaInicio, horaFim: input.horaFim }];
        if (!isFullDay && intersectsLunchBreak(input.horaInicio, input.horaFim)) {
            throw new StoreError(400, 'O horário de almoço (12:00 às 13:00) não pode ser reservado.');
        }
        const now = Date.now();
        const newStart = institutionalTime(input.dataReserva, input.horaInicio);
        if (newStart <= now || newStart > now + 60 * 24 * 60 * 60 * 1000) {
            throw new StoreError(400, 'Escolha um horário futuro dentro dos próximos 60 dias.');
        }

        const notificationRef = adminNotifications.doc();
        const auditRef = options.actor ? auditLogs.doc() : null;
        await db.runTransaction(async (transaction) => {
            const reservationSnapshot = await transaction.get(reservationRef);
            if (!reservationSnapshot.exists ||
                (!options.actor && reservationSnapshot.data().usuarioUid !== options.ownerUid)) {
                throw new StoreError(404, 'Reserva não encontrada.');
            }
            const reservation = reservationSnapshot.data();
            const oldInterval = intervalForReservation(reservation);
            if (reservationStatus(reservation) !== 'ativa' || !oldInterval ||
                institutionalTime(oldInterval.date, oldInterval.start) <= Date.now()) {
                throw new StoreError(409, 'Somente reservas futuras e ativas podem ser alteradas.');
            }
            const environmentId = documentId(reservation.ambienteId);
            const environmentRef = environments.doc(environmentId);
            const environmentSnapshot = await transaction.get(environmentRef);
            if (!environmentSnapshot.exists || environmentSnapshot.data().ativo === false) {
                throw new StoreError(409, 'Este ambiente está temporariamente indisponível.');
            }
            const environment = environmentSnapshot.data();
            const day = new Date(`${input.dataReserva}T00:00:00Z`).getUTCDay();
            if (!Array.isArray(environment.diasDisponiveis) ||
                !environment.diasDisponiveis.includes(day) ||
                input.horaInicio < environment.abertura || input.horaFim > environment.fechamento) {
                throw new StoreError(409, 'O horário está fora da disponibilidade do ambiente.');
            }
            if (candidateSegments.some((segment) =>
                outsideInstitutionalHours(
                    segment.horaInicio,
                    segment.horaFim,
                    environment.abertura,
                    environment.fechamento
                )
            )) {
                throw new StoreError(409, 'O horário está fora da disponibilidade do ambiente.');
            }

            const datesToLock = [...new Set([oldInterval.date, input.dataReserva])];
            const lockRefs = datesToLock.map((date) =>
                db.collection('agendaLocks').doc(`reservas_${date.replace(/-/g, '')}`)
            );
            const environmentNames = [...new Set([
                environment.nome,
                ...(environment.nomesAnteriores || [])
            ])];
            const byEnvironmentId = reservations.where('ambienteId', '==', environmentId);
            const ownerUid = options.actor ? reservation.usuarioUid : options.ownerUid;
            const userEmail = options.actor
                ? normalizeEmail(reservation.usuarioEmail)
                : options.ownerEmail;
            const byUser = ownerUid ? reservations.where('usuarioUid', '==', ownerUid) : null;
            const byUserEmail = userEmail
                ? reservations.where('usuarioEmail', '==', userEmail)
                : null;
            const [locks, idMatches, userMatches, emailMatches, nameMatches] = await Promise.all([
                Promise.all(lockRefs.map((ref) => transaction.get(ref))),
                transaction.get(byEnvironmentId),
                byUser ? transaction.get(byUser) : Promise.resolve({ docs: [] }),
                byUserEmail ? transaction.get(byUserEmail) : Promise.resolve({ docs: [] }),
                queryReservationsByNames(transaction, reservations, environmentNames)
            ]);
            const existing = new Map();
            [...idMatches.docs, ...nameMatches].forEach((doc) => existing.set(doc.id, doc.data()));
            const userConflict = [...userMatches.docs, ...emailMatches.docs].some((doc) =>
                doc.id !== reservationRef.id &&
                reservationOverlapsSegments(doc.data(), input.dataReserva, candidateSegments)
            );
            if (userConflict) {
                throw new StoreError(409, 'Você já possui uma reserva ativa que se sobrepõe a este horário.');
            }
            const otherReservations = [...existing.entries()]
                .filter(([reservationId]) => reservationId !== reservationRef.id)
                .map(([, item]) => item);
            if (maximumOverlappingReservations(
                otherReservations,
                input.dataReserva,
                candidateSegments
            ) >= reservationLimitFor(environmentId, environment.nome)) {
                throw new StoreError(409, 'O horário não está disponível ou o limite de reservas simultâneas foi atingido.');
            }

            const data = {
                dataReserva: input.dataReserva,
                horaInicio: input.horaInicio,
                horaFim: input.horaFim,
                dataInicio: `${input.dataReserva}T${input.horaInicio}:00`,
                dataFim: `${input.dataReserva}T${input.horaFim}:00`,
                data: `${formatDate(input.dataReserva)} das ${input.horaInicio} às ${input.horaFim}`,
                dataOrdenacao: new Date(newStart),
                atualizadoEm: FieldValue.serverTimestamp()
            };
            if (options.actor) data.atualizadoPorUid = options.actor;
            if (isFullDay || Array.isArray(reservation.segmentos)) {
                data.segmentos = candidateSegments;
            }
            transaction.update(reservationRef, data);
            lockRefs.forEach((ref, index) => {
                const lock = locks[index];
                transaction.set(ref, {
                    dataReserva: datesToLock[index],
                    atualizadoEm: FieldValue.serverTimestamp(),
                    revisao: (lock.exists ? Number(lock.data().revisao) || 0 : 0) + 1
                });
            });
            transaction.create(notificationRef, {
                tipo: 'reserva_alterada',
                reservaId: reservationRef.id,
                responsavel: reservation.usuario || options.ownerName ||
                    reservation.usuarioEmail || 'Usuário',
                ambiente: reservation.ambiente || environment.nome,
                anterior: oldInterval,
                novo: {
                    dataReserva: input.dataReserva,
                    horaInicio: input.horaInicio,
                    horaFim: input.horaFim
                },
                lida: false,
                criadoEm: FieldValue.serverTimestamp()
            });
            if (auditRef) {
                transaction.create(auditRef, auditEntry(options.actor, 'reserva_alterada', 'reserva', id, {
                    anterior: oldInterval,
                    novo: {
                        dataReserva: input.dataReserva,
                        horaInicio: input.horaInicio,
                        horaFim: input.horaFim
                    }
                }));
            }
        });
        return { ok: true };
    }

    async function cancelUserReservation(id, idToken) {
        const decoded = await auth.verifyIdToken(idToken, true);
        assertGoogleUser(decoded);
        const reservationRef = reservations.doc(documentId(id));
        const notificationRef = adminNotifications.doc();
        await db.runTransaction(async (transaction) => {
            const snapshot = await transaction.get(reservationRef);
            if (!snapshot.exists || snapshot.data().usuarioUid !== decoded.uid) {
                throw new StoreError(404, 'Reserva não encontrada.');
            }
            const reservation = snapshot.data();
            const interval = intervalForReservation(reservation);
            if (reservationStatus(reservation) !== 'ativa' || !interval ||
                institutionalTime(interval.date, interval.start) <= Date.now()) {
                throw new StoreError(409, 'Somente reservas futuras e ativas podem ser canceladas.');
            }
            transaction.update(reservationRef, {
                status: 'cancelada',
                canceladoEm: FieldValue.serverTimestamp()
            });
            transaction.create(notificationRef, {
                tipo: 'reserva_cancelada',
                reservaId: reservationRef.id,
                responsavel: reservation.usuario || decoded.name || decoded.email || 'Usuário',
                ambiente: reservation.ambiente || '',
                anterior: interval,
                novo: null,
                lida: false,
                criadoEm: FieldValue.serverTimestamp()
            });
        });
        return { ok: true };
    }

    async function listAdminNotifications() {
        const snapshot = await adminNotifications.get();
        return snapshot.docs.map((doc) => {
            const item = serialize(doc.data());
            return {
                id: doc.id,
                tipo: item.tipo || '',
                reservaId: item.reservaId || '',
                responsavel: item.responsavel || 'Usuário',
                ambiente: item.ambiente || '',
                anterior: item.anterior || null,
                novo: item.novo || null,
                lida: item.lida === true,
                criadoEm: item.criadoEm || null
            };
        }).sort((left, right) =>
            new Date(right.criadoEm || 0).getTime() - new Date(left.criadoEm || 0).getTime()
        ).slice(0, 50);
    }

    async function markAdminNotificationRead(id) {
        const ref = adminNotifications.doc(documentId(id));
        await db.runTransaction(async (transaction) => {
            const snapshot = await transaction.get(ref);
            if (!snapshot.exists) throw new StoreError(404, 'Notificação não encontrada.');
            transaction.update(ref, {
                lida: true,
                lidaEm: FieldValue.serverTimestamp()
            });
        });
        return { ok: true };
    }

    async function createReservation(input, idToken) {
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
            throw new StoreError(400, 'Dados da reserva inválidos.');
        }
        if (Object.hasOwn(input, 'responsavelEmail')) {
            throw new StoreError(403, 'Somente a sessão administrativa pode reservar para outra pessoa.');
        }
        const decoded = await auth.verifyIdToken(idToken);
        return createReservationForOwner(input, {
            uid: decoded.uid,
            email: normalizeEmail(decoded.email),
            name: decoded.name || decoded.email || 'Usuário'
        });
    }

    async function createAdminReservation(input, creatorUid) {
        if (!input || typeof input !== 'object' || Array.isArray(input)) {
            throw new StoreError(400, 'Dados da reserva inválidos.');
        }
        if (!adminUid || creatorUid !== adminUid) {
            throw new StoreError(403, 'Esta conta não tem permissão para reservar em nome de terceiros.');
        }
        const recipientEmail = requiredText(input.responsavelEmail, 'E-mail do responsável', 254)
            .toLocaleLowerCase('en-US');
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipientEmail)) {
            throw new StoreError(400, 'Informe um e-mail válido para o responsável.');
        }

        const creator = await auth.getUser(creatorUid);
        if (creator.disabled || normalizeEmail(creator.email) !== 'centrotec.apc@gmail.com' ||
            creator.emailVerified !== true || !isGoogleProvider(creator)) {
            throw new StoreError(403, 'Esta conta não tem permissão para reservar em nome de terceiros.');
        }
        if (recipientEmail === normalizeEmail(creator.email)) {
            throw new StoreError(400, 'Não é permitido realizar uma reserva para a própria conta administrativa.');
        }

        let recipient = null;
        try {
            recipient = await auth.getUserByEmail(recipientEmail);
        } catch (error) {
            if (error.code !== 'auth/user-not-found') throw error;
        }
        if (recipient && (
            recipient.disabled ||
            normalizeEmail(recipient.email) !== recipientEmail ||
            recipient.emailVerified !== true ||
            !isGoogleProvider(recipient)
        )) {
            throw new StoreError(409, 'O e-mail informado já está associado a uma conta que não pode receber reservas.');
        }
        if (recipient?.uid === creatorUid) {
            throw new StoreError(400, 'Não é permitido realizar uma reserva para a própria conta administrativa.');
        }

        return createReservationForOwner(input, {
            uid: recipient?.uid || null,
            email: recipientEmail,
            name: recipient?.displayName || recipientEmail,
            creatorUid,
            pending: !recipient
        });
    }

    async function createReservationForOwner(input, owner) {
        const ambienteId = documentId(input.ambienteId);
        const dataReserva = input.dataReserva;
        const horaInicio = input.horaInicio;
        const horaFim = input.horaFim;
        const isFullDay = input.diaInteiro === true;
        const validDate = typeof dataReserva === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dataReserva) &&
            Number.isFinite(new Date(`${dataReserva}T00:00:00Z`).getTime()) &&
            new Date(`${dataReserva}T00:00:00Z`).toISOString().slice(0, 10) === dataReserva;
        if (!validDate ||
            !validTime(horaInicio) || !validTime(horaFim) || horaInicio >= horaFim) {
            throw new StoreError(400, 'Data e horário da reserva inválidos.');
        }
        if (isFullDay && (horaInicio !== '08:00' || horaFim !== '18:00')) {
            throw new StoreError(400, 'A reserva de dia inteiro deve ser das 08:00 às 18:00.');
        }
        const candidateSegments = isFullDay
            ? fullDaySegments()
            : [{ horaInicio, horaFim }];
        if (!isFullDay && intersectsLunchBreak(horaInicio, horaFim)) {
            throw new StoreError(400, 'O horário de almoço (12:00 às 13:00) não pode ser reservado.');
        }
        const motivo = typeof input.motivo === 'string' ? input.motivo.trim().slice(0, 1000) : '';
        const environmentRef = environments.doc(ambienteId);
        const environmentSnapshot = await environmentRef.get();
        if (!environmentSnapshot.exists) throw new StoreError(404, 'Ambiente não encontrado.');
        const environment = environmentSnapshot.data();
        if (!environment.ativo) throw new StoreError(409, 'Este ambiente está temporariamente indisponível.');
        const day = new Date(`${dataReserva}T00:00:00Z`).getUTCDay();
        if (!Array.isArray(environment.diasDisponiveis) || !environment.diasDisponiveis.includes(day) ||
            horaInicio < environment.abertura || horaFim > environment.fechamento) {
            throw new StoreError(400, 'O horário está fora da disponibilidade do ambiente.');
        }
        if (candidateSegments.some((segment) =>
            outsideInstitutionalHours(
                segment.horaInicio,
                segment.horaFim,
                environment.abertura,
                environment.fechamento
            )
        )) {
            throw new StoreError(400, 'O horário está fora da disponibilidade do ambiente.');
        }
        const now = new Date();
        const start = institutionalTime(dataReserva, horaInicio);
        if (start <= now.getTime() || start > now.getTime() + 60 * 24 * 60 * 60 * 1000) {
            throw new StoreError(400, 'Escolha um horário futuro dentro dos próximos 60 dias.');
        }

        const lockRef = db.collection('agendaLocks').doc(`reservas_${dataReserva.replace(/-/g, '')}`);
        const byId = reservations.where('ambienteId', '==', ambienteId);
        const byUser = owner.uid
            ? reservations.where('usuarioUid', '==', owner.uid)
            : null;
        const byUserEmail = owner.email
            ? reservations.where('usuarioEmail', '==', owner.email)
            : null;
        const reservationRef = reservations.doc();
        await db.runTransaction(async (transaction) => {
            const environmentCurrent = await transaction.get(environmentRef);
            if (!environmentCurrent.exists || !environmentCurrent.data().ativo) {
                throw new StoreError(409, 'Este ambiente está temporariamente indisponível.');
            }
            const currentEnvironment = environmentCurrent.data();
            if (!Array.isArray(currentEnvironment.diasDisponiveis) ||
                !currentEnvironment.diasDisponiveis.includes(day) ||
                horaInicio < currentEnvironment.abertura || horaFim > currentEnvironment.fechamento) {
                throw new StoreError(409, 'A disponibilidade deste ambiente foi alterada. Atualize a página e tente novamente.');
            }
            if (candidateSegments.some((segment) =>
                outsideInstitutionalHours(
                    segment.horaInicio,
                    segment.horaFim,
                    currentEnvironment.abertura,
                    currentEnvironment.fechamento
                )
            )) {
                throw new StoreError(409, 'A disponibilidade deste ambiente foi alterada. Atualize a página e tente novamente.');
            }
            const environmentNames = [...new Set([
                currentEnvironment.nome,
                ...(currentEnvironment.nomesAnteriores || [])
            ])];
            const [lock, idMatches, userMatches, emailMatches] = await Promise.all([
                transaction.get(lockRef),
                transaction.get(byId),
                byUser ? transaction.get(byUser) : Promise.resolve({ docs: [] }),
                byUserEmail ? transaction.get(byUserEmail) : Promise.resolve({ docs: [] })
            ]);
            const nameMatches = await queryReservationsByNames(transaction, reservations, environmentNames);
            const existing = new Map();
            [...nameMatches, ...idMatches.docs].forEach((doc) => existing.set(doc.id, doc.data()));
            const userConflict = [...userMatches.docs, ...emailMatches.docs]
                .some((doc) => reservationOverlapsSegments(
                    doc.data(),
                    dataReserva,
                    candidateSegments
                ));
            if (userConflict) {
                throw new StoreError(409, 'Você já possui uma reserva ativa que se sobrepõe a este horário.');
            }
            const reservationLimit = reservationLimitFor(ambienteId, currentEnvironment.nome);
            if (maximumOverlappingReservations(
                [...existing.values()],
                dataReserva,
                candidateSegments
            ) >= reservationLimit) {
                throw new StoreError(409, 'O limite de reservas simultâneas deste ambiente foi atingido.');
            }
            transaction.set(lockRef, {
                dataReserva,
                atualizadoEm: FieldValue.serverTimestamp(),
                revisao: (lock.exists ? Number(lock.data().revisao) || 0 : 0) + 1
            });
            const inicio = `${dataReserva}T${horaInicio}:00`;
            const fim = `${dataReserva}T${horaFim}:00`;
            const reservation = {
                usuario: owner.name,
                usuarioEmail: owner.email,
                usuarioUid: owner.uid,
                ambienteId,
                ambiente: currentEnvironment.nome,
                motivo: motivo || 'Agendamento de ambiente',
                data: `${formatDate(dataReserva)} das ${horaInicio} às ${horaFim}`,
                dataInicio: inicio,
                dataFim: fim,
                dataReserva,
                horaInicio,
                horaFim,
                dataOrdenacao: new Date(start),
                criadoEm: FieldValue.serverTimestamp(),
                status: 'ativa'
            };
            if (isFullDay) reservation.segmentos = candidateSegments;
            if (owner.creatorUid) {
                reservation.criadoPorUid = owner.creatorUid;
                reservation.vinculacaoPendente = owner.pending;
                if (!owner.pending) reservation.vinculadoEm = FieldValue.serverTimestamp();
            }
            transaction.create(reservationRef, reservation);
        });
        return { id: reservationRef.id };
    }

    async function linkPendingReservations(idToken) {
        const decoded = await auth.verifyIdToken(idToken, true);
        assertGoogleUser(decoded);
        const email = normalizeEmail(decoded.email);
        if (decoded.email_verified !== true || !email ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new StoreError(403, 'É necessário entrar com uma conta Google que tenha e-mail verificado.');
        }

        const user = await auth.getUser(decoded.uid);
        if (user.disabled || user.emailVerified !== true ||
            normalizeEmail(user.email) !== email || !isGoogleProvider(user)) {
            throw new StoreError(403, 'Não foi possível confirmar o e-mail verificado desta conta Google.');
        }
        const profileRef = db.collection('usuarios').doc(decoded.uid);
        const pendingForEmail = reservations.where('usuarioEmail', '==', email);
        const linkedAt = FieldValue.serverTimestamp();
        let linkedCount = 0;

        await db.runTransaction(async (transaction) => {
            const [matchingReservations, profileSnapshot] = await Promise.all([
                transaction.get(pendingForEmail),
                transaction.get(profileRef)
            ]);
            const pending = matchingReservations.docs.filter((doc) => {
                const reservation = doc.data();
                return reservation.criadoPorUid === adminUid &&
                    reservation.vinculacaoPendente === true &&
                    (reservation.usuarioUid == null || reservation.usuarioUid === decoded.uid);
            });
            if (pending.length > 450) {
                throw new StoreError(409, 'Há muitas reservas pendentes para vincular em uma única operação. Contate o Centro Tecnológico.');
            }

            const profileName = profileSnapshot.exists
                ? profileSnapshot.data().nome
                : '';
            const displayName = user.displayName || profileName || decoded.name || email;
            pending.forEach((doc) => transaction.update(doc.ref || reservations.doc(doc.id), {
                usuario: displayName,
                usuarioEmail: email,
                usuarioUid: decoded.uid,
                vinculacaoPendente: false,
                vinculadoEm: linkedAt
            }));
            linkedCount = pending.length;
        });
        return { vinculadas: linkedCount };
    }

    return {
        cancelUserReservation,
        cancelReservation,
        createAdminReservation,
        createReservation,
        deleteEnvironment,
        deleteReservation,
        getDashboard,
        listAdminNotifications,
        listReservationAvailability,
        listReservations,
        listUserReservations,
        listPublicEnvironments,
        listEnvironments,
        linkPendingReservations,
        markAdminNotificationRead,
        saveEnvironment,
        updateAdminReservation,
        updateUserReservation
    };
}

function timeToMinutes(time) {
    const [hours, minutes] = time.split(':').map(Number);
    return hours * 60 + minutes;
}

function formatDate(value) {
    const [year, month, day] = value.split('-');
    return `${day}/${month}/${year}`;
}

module.exports = {
    createAdminStore,
    INITIAL_ENVIRONMENTS,
    intersectsLunchBreak,
    outsideInstitutionalHours,
    reservationStatus,
    StoreError,
    validateEnvironment
};
