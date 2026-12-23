import type { DatabaseSync } from 'node:sqlite';
import { z } from 'zod';
import { HttpError, readBody, type Identity } from './server';

const id = z.string().uuid();
const message = z.string().trim().min(1).max(2000);
const command = z.discriminatedUnion('action', [
    z.object({ action: z.literal('list'), title: z.string().trim().min(1).max(120),
        description: z.string().trim().min(1).max(2000), wanted: z.string().trim().max(200) }).strict(),
    z.object({ action: z.literal('withdraw'), item: id }).strict(),
    z.object({ action: z.literal('propose'), offered: id, requested: id, body: message }).strict(),
    z.object({ action: z.literal('message'), exchange: id, body: message }).strict(),
    z.object({ action: z.literal('accept'), exchange: id }).strict(),
    z.object({ action: z.literal('revokeAcceptance'), exchange: id }).strict(),
    z.object({ action: z.literal('cancel'), exchange: id }).strict(),
]);

export type ExchangeCommand = z.infer<typeof command>;
export type ExchangeItem = {
    id: string;
    owner: string;
    owner_name: string;
    title: string;
    description: string;
    wanted: string;
    status: 'open' | 'exchanged' | 'withdrawn';
};
export type ExchangeSummary = {
    id: string;
    offered_item: string;
    requested_item: string;
    proposer: string;
    recipient: string;
    proposer_name: string;
    recipient_name: string;
    proposer_accepted: 0 | 1;
    recipient_accepted: 0 | 1;
    offered_title: string;
    requested_title: string;
    offered_description: string;
    requested_description: string;
    status: 'pending' | 'agreed' | 'cancelled';
};
export type ExchangeMessage = { id: number; sender: string; body: string; created_at: string };
export type ExchangeBoard = { me: string; items: ExchangeItem[]; exchanges: ExchangeSummary[] };
export type ExchangeThread = {
    exchange: ExchangeSummary;
    messages: ExchangeMessage[];
    before: number | null;
    bothSpoke: boolean;
};

const selectExchange = `
    SELECT e.*, p.name AS proposer_name, r.name AS recipient_name,
           offered.title AS offered_title, requested.title AS requested_title,
           offered.description AS offered_description, requested.description AS requested_description
    FROM exchanges e JOIN users p ON p.id=e.proposer JOIN users r ON r.id=e.recipient
    JOIN exchange_items offered ON offered.id=e.offered_item
    JOIN exchange_items requested ON requested.id=e.requested_item
`;
const pageSize = 40;

export async function handleExchange(request: Request, db: DatabaseSync, user: Identity | null, origin: string) {
    if (!user) throw new HttpError(401, 'Bạn cần đăng nhập lại.');

    const params = new URL(request.url).searchParams;
    if (request.method === 'GET') {
        if (params.has('exchange')) {
            const exchange = findExchange(db, id.parse(params.get('exchange')), user.id);
            const before = params.has('before')
                ? z.coerce.number().int().positive().max(Number.MAX_SAFE_INTEGER).parse(params.get('before'))
                : Number.MAX_SAFE_INTEGER;
            const rows = db.prepare(`
                SELECT id,sender,body,created_at FROM exchange_messages
                WHERE exchange_id=? AND id<? ORDER BY id DESC LIMIT ?
            `).all(exchange.id, before, pageSize + 1) as ExchangeMessage[];
            const messages = rows.slice(0, pageSize).reverse();
            return { exchange, messages, before: rows.length > pageSize ? messages[0].id : null,
                bothSpoke: bothSpoke(db, exchange) } satisfies ExchangeThread;
        }

        const items = db.prepare(`
            SELECT i.*, u.name AS owner_name FROM exchange_items i JOIN users u ON u.id=i.owner
            WHERE i.status='open' OR i.owner=? ORDER BY i.created_at DESC,i.id
        `).all(user.id) as ExchangeItem[];
        const exchanges = db.prepare(`${selectExchange}
            WHERE e.proposer=? OR e.recipient=? ORDER BY e.updated_at DESC,e.id
        `).all(user.id, user.id) as ExchangeSummary[];
        return { me: user.id, items, exchanges } satisfies ExchangeBoard;
    }

    if (request.headers.get('origin') !== origin) throw new HttpError(403, 'Nguồn yêu cầu không hợp lệ.');
    if (request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
        throw new HttpError(415, 'Yêu cầu JSON.');
    const raw = new TextDecoder().decode(await readBody(request, 16000));
    let body: unknown;
    try {
        body = JSON.parse(raw);
    } catch {
        throw new HttpError(400, 'JSON không hợp lệ.');
    }
    const action = command.parse(body);
    const now = new Date().toISOString();

    db.exec('BEGIN IMMEDIATE');
    try {
        const result = writeExchange(db, user, action, now);
        db.exec('COMMIT');
        return result;
    } catch (error) {
        db.exec('ROLLBACK');
        throw error;
    }
}

function findExchange(db: DatabaseSync, exchangeId: string, userId: string) {
    const exchange = db.prepare(`${selectExchange} WHERE e.id=? AND (e.proposer=? OR e.recipient=?)`)
        .get(exchangeId, userId, userId) as ExchangeSummary | undefined;
    if (!exchange) throw new HttpError(404, 'Không tìm thấy cuộc đổi đồ.');
    return exchange;
}

function bothSpoke(db: DatabaseSync, exchange: ExchangeSummary) {
    const result = db.prepare(`
        SELECT EXISTS (SELECT 1 FROM exchange_messages WHERE exchange_id=? AND sender=?)
           AND EXISTS (SELECT 1 FROM exchange_messages WHERE exchange_id=? AND sender=?) AS ready
    `).get(exchange.id, exchange.proposer, exchange.id, exchange.recipient);
    return result?.ready === 1;
}

function addMessage(db: DatabaseSync, exchange: string, sender: string, body: string, now: string) {
    db.prepare('INSERT INTO exchange_messages(exchange_id,sender,body,created_at) VALUES(?,?,?,?)')
        .run(exchange, sender, body, now);
}

function closeOtherOffers(db: DatabaseSync, now: string, first: string, second: string) {
    db.prepare(`
        UPDATE exchanges SET status='cancelled',updated_at=? WHERE status='pending'
        AND (offered_item IN (?,?) OR requested_item IN (?,?))
    `).run(now, first, second, first, second);
}

function writeExchange(db: DatabaseSync, user: Identity, action: ExchangeCommand, now: string) {
    switch (action.action) {
        case 'list': {
            const item = crypto.randomUUID();
            db.prepare('INSERT OR IGNORE INTO users(id,name,created_at) VALUES(?,?,?)').run(user.id, user.name, now);
            db.prepare('INSERT INTO exchange_items(id,owner,title,description,wanted,created_at) VALUES(?,?,?,?,?,?)')
                .run(item, user.id, action.title, action.description, action.wanted, now);
            return { id: item };
        }
        case 'withdraw': {
            const change = db.prepare("UPDATE exchange_items SET status='withdrawn' WHERE id=? AND owner=? AND status='open'")
                .run(action.item, user.id);
            if (!change.changes) throw new HttpError(404, 'Không tìm thấy món đang mở của bạn.');
            closeOtherOffers(db, now, action.item, action.item);
            return { id: action.item };
        }
        case 'propose': {
            const item = db.prepare('SELECT owner,status FROM exchange_items WHERE id=?');
            const offered = item.get(action.offered);
            const requested = item.get(action.requested);
            if (!offered || offered.owner !== user.id || !requested || requested.owner === user.id)
                throw new HttpError(400, 'Hãy chọn một món của bạn và một món của thành viên khác.');
            if (offered.status !== 'open' || requested.status !== 'open')
                throw new HttpError(409, 'Một trong hai món đã đóng đề nghị đổi.');
            const existing = db.prepare(`
                SELECT id FROM exchanges WHERE status='pending'
                    AND ((offered_item=? AND requested_item=?) OR (offered_item=? AND requested_item=?))
            `).get(action.offered, action.requested, action.requested, action.offered);
            if (existing) return { id: String(existing.id) };

            const exchange = crypto.randomUUID();
            db.prepare('INSERT INTO exchanges(id,offered_item,requested_item,proposer,recipient,updated_at) VALUES(?,?,?,?,?,?)')
                .run(exchange, action.offered, action.requested, user.id, requested.owner, now);
            addMessage(db, exchange, user.id, action.body, now);
            return { id: exchange };
        }
        case 'message': {
            const exchange = findExchange(db, action.exchange, user.id);
            if (exchange.status === 'cancelled') throw new HttpError(409, 'Cuộc đổi đồ này đã đóng.');
            addMessage(db, exchange.id, user.id, action.body, now);
            db.prepare('UPDATE exchanges SET updated_at=? WHERE id=?').run(now, exchange.id);
            return { id: exchange.id };
        }
        case 'cancel': {
            const exchange = findExchange(db, action.exchange, user.id);
            if (exchange.status === 'cancelled') return { id: exchange.id };
            if (exchange.status !== 'pending') throw new HttpError(409, 'Hai bên đã chốt đổi đồ.');
            db.prepare("UPDATE exchanges SET status='cancelled',updated_at=? WHERE id=?").run(now, exchange.id);
            return { id: exchange.id };
        }
        case 'revokeAcceptance': {
            const exchange = findExchange(db, action.exchange, user.id);
            if (exchange.status !== 'pending') throw new HttpError(409, 'Chỉ có thể rút lại đồng ý khi đề nghị chưa chốt.');
            // A participant may revoke only their own consent, without cancelling the conversation.
            const proposer = user.id === exchange.proposer ? 0 : exchange.proposer_accepted;
            const recipient = user.id === exchange.recipient ? 0 : exchange.recipient_accepted;
            if (proposer !== exchange.proposer_accepted || recipient !== exchange.recipient_accepted) {
                db.prepare('UPDATE exchanges SET proposer_accepted=?,recipient_accepted=?,updated_at=? WHERE id=?')
                    .run(proposer, recipient, now, exchange.id);
            }
            return { id: exchange.id };
        }
        case 'accept': {
            const exchange = findExchange(db, action.exchange, user.id);
            if (exchange.status === 'agreed') return { id: exchange.id };
            if (exchange.status !== 'pending') throw new HttpError(409, 'Cuộc đổi đồ này đã đóng.');
            if (!bothSpoke(db, exchange)) throw new HttpError(409, 'Cả hai bên cần nhắn tin trước khi xác nhận.');
            const proposer = user.id === exchange.proposer || exchange.proposer_accepted === 1;
            const recipient = user.id === exchange.recipient || exchange.recipient_accepted === 1;
            const agreed = proposer && recipient;
            db.prepare('UPDATE exchanges SET proposer_accepted=?,recipient_accepted=?,status=?,updated_at=? WHERE id=?')
                .run(Number(proposer), Number(recipient), agreed ? 'agreed' : 'pending', now, exchange.id);
            if (agreed) {
                const { offered_item: offered, requested_item: requested } = exchange;
                const change = db.prepare("UPDATE exchange_items SET status='exchanged' WHERE status='open' AND id IN (?,?)")
                    .run(offered, requested);
                if (change.changes !== 2) throw new HttpError(409, 'Một trong hai món đã đóng đề nghị đổi.');
                closeOtherOffers(db, now, offered, requested);
            }
            return { id: exchange.id };
        }
    }
}
