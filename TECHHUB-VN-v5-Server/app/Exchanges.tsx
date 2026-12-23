'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, ArrowLeftRight, MessageCircle, Plus, Send } from 'lucide-react';
import type { ExchangeBoard, ExchangeCommand, ExchangeItem, ExchangeSummary, ExchangeThread } from '../lib/exchange';

const exchangeStatus = { pending: 'Đang trao đổi', agreed: 'Đã chốt đổi đồ', cancelled: 'Đã đóng' };
const itemStatus = { open: 'Đang mở', exchanged: 'Đã chốt đổi', withdrawn: 'Đã gỡ' };
const time = new Intl.DateTimeFormat('vi-VN', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Asia/Ho_Chi_Minh' });

async function exchangeRequest<T>(query = '', options?: RequestInit): Promise<T> {
    const response = await fetch('/api/exchanges' + query, { cache: 'no-store', ...options });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'Không thể tải dữ liệu đổi đồ.');
    return data;
}

function useExchangeData<T>(query: string, revision: number, live = true) {
    const [result, setResult] = useState<{ query: string; data?: T; error?: string }>();
    useEffect(() => {
        const controller = new AbortController();
        let timer: ReturnType<typeof setTimeout>;
        async function load() {
            try {
                const data = await exchangeRequest<T>(query, { signal: controller.signal });
                if (!controller.signal.aborted) setResult({ query, data });
            } catch (error) {
                if (!controller.signal.aborted) setResult({ query, error: error instanceof Error ? error.message : 'Không tải được dữ liệu.' });
            } finally {
                if (live && !controller.signal.aborted) timer = setTimeout(load, 5000);
            }
        }
        void load();
        return () => { controller.abort(); clearTimeout(timer); };
    }, [query, revision, live]);
    return result?.query === query ? result : undefined;
}

function fields(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    return new FormData(event.currentTarget);
}

export function Exchanges() {
    const [tab, setTab] = useState<'board' | 'threads'>('board');
    const [selected, setSelected] = useState('');
    const [listing, setListing] = useState(false);
    const [requested, setRequested] = useState<ExchangeItem | null>(null);
    const [revision, setRevision] = useState(0);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const boardResult = useExchangeData<ExchangeBoard>('', revision);
    const board = boardResult?.data;
    const mine = board?.items.filter(item => item.owner === board.me) ?? [];
    const others = board?.items.filter(item => item.owner !== board.me) ?? [];
    const eligible = mine.filter(item => item.status === 'open');

    async function mutate(command: ExchangeCommand) {
        setError('');
        setBusy(true);
        try {
            return await exchangeRequest<{ id: string }>('', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(command),
            });
        } catch (error) {
            setError(error instanceof Error ? error.message : 'Không thực hiện được thao tác.');
        } finally {
            setRevision(previous => previous + 1);
            setBusy(false);
        }
    }

    function openThread(id: string) {
        setSelected(id);
        setTab('threads');
        setRequested(null);
        setError('');
    }

    return <div className="exchange-page">
        <div className="pagehead">
            <div><h1>Đổi đồ trực tiếp</h1><p>Đổi món của bạn lấy món của thành viên khác. Hai bên nhắn tin riêng và cùng xác nhận, không cần thanh toán.</p></div>
            <button className="primary" disabled={busy} onClick={() => {
                setTab('board'); setListing(true); setRequested(null); setError('');
            }}><Plus size={17} /> Đăng món để đổi</button>
        </div>
        <nav className="exchange-tabs" aria-label="Khu đổi đồ">
            <button className={'chip ' + (tab === 'board' ? 'active' : '')} aria-pressed={tab === 'board'} disabled={busy}
                onClick={() => { setTab('board'); setError(''); }}><ArrowLeftRight size={16} /> Món để đổi</button>
            <button className={'chip ' + (tab === 'threads' ? 'active' : '')} aria-pressed={tab === 'threads'} disabled={busy}
                onClick={() => { setTab('threads'); setError(''); }}><MessageCircle size={16} /> Cuộc đổi của tôi</button>
        </nav>
        {(error || boardResult?.error) && <div className="alert" role="alert">{error || boardResult?.error}</div>}
        {!boardResult && <p className="muted" role="status">Đang tải khu đổi đồ…</p>}
        {tab === 'board' && <>
            {listing && <section className="card exchange-panel" aria-labelledby="exchange-listing">
                <h2 id="exchange-listing">Đăng món để đổi</h2>
                <form onSubmit={async event => {
                    const form = fields(event);
                    const result = await mutate({ action: 'list', title: String(form.get('title')),
                        description: String(form.get('description')), wanted: String(form.get('wanted')) });
                    if (result) setListing(false);
                }}>
                    <label className="field"><span>Tên món</span><input name="title" autoFocus required maxLength={120} /></label>
                    <label className="field"><span>Mô tả và tình trạng</span><textarea name="description" required maxLength={2000} rows={3} /></label>
                    <label className="field"><span>Món muốn đổi lấy (không bắt buộc)</span><input name="wanted" maxLength={200} /></label>
                    <div className="exchange-actions">
                        <button className="primary" disabled={busy}>Đăng món</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => { setListing(false); setError(''); }}>Đóng</button>
                    </div>
                </form>
            </section>}
            {requested && <section className="card exchange-panel" aria-labelledby="exchange-proposal" key={requested.id}>
                <h2 id="exchange-proposal">Đề nghị đổi lấy {requested.title}</h2>
                {eligible.length ? <form onSubmit={async event => {
                    const form = fields(event);
                    const result = await mutate({ action: 'propose', offered: String(form.get('offered')),
                        requested: requested.id, body: String(form.get('body')) });
                    if (result) openThread(result.id);
                }}>
                    <label className="field"><span>Món bạn đem đổi</span><select name="offered" required autoFocus defaultValue="">
                        <option value="" disabled>Chọn món của bạn</option>
                        {eligible.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
                    </select></label>
                    <label className="field"><span>Tin nhắn mở đầu</span><textarea name="body" rows={3} required maxLength={2000} /></label>
                    <div className="exchange-actions">
                        <button className="primary" disabled={busy}>Gửi đề nghị đổi</button>
                        <button type="button" className="secondary" disabled={busy} onClick={() => { setRequested(null); setError(''); }}>Đóng</button>
                    </div>
                </form> : <p className="muted">Bạn cần đăng một món của mình trước khi gửi đề nghị.</p>}
            </section>}
            {board && <>
                <section aria-labelledby="exchange-available">
                    <h2 id="exchange-available">Món từ cộng đồng</h2>
                    {others.length ? <div className="exchange-grid">{others.map(item => <ItemCard key={item.id} item={item}>
                        <button className="secondary" disabled={busy} onClick={() => {
                            setRequested(item); setListing(!eligible.length); setError('');
                        }}>Đề nghị đổi</button>
                    </ItemCard>)}</div> : <div className="empty"><p>Chưa có món từ thành viên khác.</p></div>}
                </section>
                {mine.length > 0 && <section aria-labelledby="exchange-own">
                    <h2 id="exchange-own">Món của bạn</h2>
                    <div className="exchange-grid">{mine.map(item => <ItemCard key={item.id} item={item}>
                        <span className="badge">{itemStatus[item.status]}</span>
                        {item.status === 'open' && <button className="textbutton" disabled={busy} onClick={() => {
                            if (window.confirm('Gỡ món này và đóng các đề nghị đang mở cho món đó?'))
                                void mutate({ action: 'withdraw', item: item.id });
                        }}>Gỡ món</button>}
                    </ItemCard>)}</div>
                </section>}
            </>}
        </>}
        {tab === 'threads' && board && (selected
            ? <Conversation key={selected} id={selected} me={board.me} busy={busy} revision={revision} mutate={mutate}
                back={() => { setSelected(''); setError(''); }} />
            : <section aria-labelledby="exchange-threads">
                <h2 id="exchange-threads">Cuộc đổi của tôi</h2>
                <div className="exchange-thread-list">{board.exchanges.map(exchange =>
                    <button className="card exchange-thread-link" key={exchange.id} onClick={() => openThread(exchange.id)}>
                        <span><strong>{exchange.offered_title} ↔ {exchange.requested_title}</strong>
                            <small>{partner(exchange, board.me)}</small></span>
                        <span className="badge">{exchangeStatus[exchange.status]}</span>
                    </button>)}</div>
                {!board.exchanges.length && <div className="empty"><p>Bạn chưa có đề nghị đổi đồ.</p></div>}
            </section>)}
    </div>;
}

function partner(exchange: ExchangeSummary, me: string) {
    return exchange.proposer === me ? exchange.recipient_name : exchange.proposer_name;
}

function ItemCard({ item, children }: { item: ExchangeItem; children: ReactNode }) {
    return <article className="card exchange-panel exchange-item">
        <div><h3>{item.title}</h3><small>{item.owner_name}</small></div>
        <p className="exchange-copy">{item.description}</p>
        {item.wanted && <p className="muted">Muốn đổi lấy: {item.wanted}</p>}
        <div className="exchange-actions">{children}</div>
    </article>;
}

function Conversation({ id, me, busy, revision, mutate, back }: {
    id: string; me: string; busy: boolean; revision: number;
    mutate: (action: ExchangeCommand) => Promise<{ id: string } | undefined>; back: () => void;
}) {
    const [before, setBefore] = useState<number | null>(null);
    const [draft, setDraft] = useState('');
    const query = '?exchange=' + id + (before === null ? '' : '&before=' + before);
    const result = useExchangeData<ExchangeThread>(query, revision, before === null);
    const thread = result?.data;
    const exchange = thread?.exchange;
    const proposer = exchange?.proposer === me;
    const myAcceptance = proposer ? exchange?.proposer_accepted : exchange?.recipient_accepted;
    const theirAcceptance = proposer ? exchange?.recipient_accepted : exchange?.proposer_accepted;
    const log = useRef<HTMLOListElement>(null);
    const followLatest = useRef(true);
    const lastMessage = thread?.messages.at(-1)?.id;
    useEffect(() => {
        if (before === null && followLatest.current && log.current) log.current.scrollTop = log.current.scrollHeight;
    }, [before, lastMessage]);

    function showMessages(cursor: number | null) {
        followLatest.current = cursor === null;
        setBefore(cursor);
    }

    return <section className="card exchange-panel exchange-conversation" aria-labelledby="exchange-conversation">
        <button className="textbutton" disabled={busy} onClick={back}><ArrowLeft size={16} /> Các cuộc đổi</button>
        {result?.error && <div className="alert" role="alert">{result.error}</div>}
        {!result && <p role="status" className="muted">Đang tải cuộc trò chuyện…</p>}
        {thread && exchange && <>
            <h2 id="exchange-conversation">Trò chuyện với {partner(exchange, me)}</h2>
            <div className="exchange-terms">
                <div><small>Món của bạn</small><strong>{proposer ? exchange.offered_title : exchange.requested_title}</strong>
                    <p className="exchange-copy">{proposer ? exchange.offered_description : exchange.requested_description}</p></div>
                <div><small>Món bạn nhận</small><strong>{proposer ? exchange.requested_title : exchange.offered_title}</strong>
                    <p className="exchange-copy">{proposer ? exchange.requested_description : exchange.offered_description}</p></div>
            </div>
            <div className="exchange-actions">
                {thread.before !== null && <button className="secondary" onClick={() => showMessages(thread.before)}>Tin cũ hơn</button>}
                {before !== null && <button className="secondary" onClick={() => showMessages(null)}>Về tin mới nhất</button>}
            </div>
            <ol className="exchange-messages" role="log" aria-label="Tin nhắn riêng" tabIndex={0} ref={log}
                onScroll={event => {
                    const { scrollHeight, scrollTop, clientHeight } = event.currentTarget;
                    followLatest.current = scrollHeight - scrollTop - clientHeight < 24;
                }}>
                {thread.messages.map(message => <li key={message.id} className={message.sender === me ? 'from-me' : ''}>
                    <small>{message.sender === me ? 'Bạn' : partner(exchange, me)} · {time.format(new Date(message.created_at))}</small>
                    <p>{message.body}</p>
                </li>)}
            </ol>
            {exchange.status !== 'cancelled' && before === null && <form onSubmit={async event => {
                event.preventDefault();
                if (await mutate({ action: 'message', exchange: id, body: draft })) setDraft('');
            }}>
                <label className="field"><span>Tin nhắn riêng</span><textarea rows={2} value={draft} onChange={event => setDraft(event.target.value)}
                    required maxLength={2000} disabled={busy} /></label>
                <button className="primary" disabled={busy || !draft.trim()}><Send size={15} /> Gửi tin nhắn</button>
            </form>}
            <div className="exchange-confirmation">
                <strong role="status">{exchangeStatus[exchange.status]}</strong>
                {exchange.status === 'pending' && before === null && <>
                    <p className="muted">{!thread.bothSpoke ? 'Cả hai bên cần nhắn tin trước khi xác nhận.'
                        : myAcceptance ? 'Bạn đã đồng ý. Bạn có thể rút lại trước khi người kia xác nhận.'
                        : theirAcceptance ? 'Người kia đã đồng ý. Bạn có thể xác nhận để chốt.'
                        : 'Cả hai bên cần đồng ý để chốt cuộc đổi.'}</p>
                    <div className="exchange-actions">
                        {myAcceptance ? <button className="secondary" disabled={busy}
                            onClick={() => void mutate({ action: 'revokeAcceptance', exchange: id })}>Rút lại đồng ý</button>
                            : <button className="primary" disabled={busy || !thread.bothSpoke}
                                onClick={() => void mutate({ action: 'accept', exchange: id })}>Đồng ý đổi đồ</button>}
                        <button className="secondary" disabled={busy} onClick={() => {
                            if (window.confirm('Đóng đề nghị đổi đồ này?')) void mutate({ action: 'cancel', exchange: id });
                        }}>Hủy đề nghị</button>
                    </div>
                </>}
                {exchange.status === 'agreed' && <p className="muted">Hai bên đã đồng ý. Hãy dùng cuộc trò chuyện để hẹn bàn giao hai món.</p>}
            </div>
        </>}
    </section>;
}
