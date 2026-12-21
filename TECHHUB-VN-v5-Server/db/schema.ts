import { sqliteTable, text, integer, primaryKey, index, type AnySQLiteColumn } from 'drizzle-orm/sqlite-core';
export const users = sqliteTable('users', { id: text('id').primaryKey(), name: text('name').notNull(), bio: text('bio').notNull().default(''), interests: text('interests').notNull().default(''), sellerStatus: text('seller_status').notNull().default('none'), createdAt: text('created_at').notNull() });
export const entities = sqliteTable('entities', { id: text('id').primaryKey(), kind: text('kind').notNull(), owner: text('owner').notNull().references(() => users.id), title: text('title').notNull(), body: text('body').notNull(), category: text('category').notNull(), payload: text('payload').notNull().default('{}'), status: text('status').notNull().default('visible'), createdAt: text('created_at').notNull() }, t => [index('entities_kind_time').on(t.kind, t.createdAt), index('entities_owner').on(t.owner)]);
export const comments = sqliteTable('comments', { id: text('id').primaryKey(), entity: text('entity').notNull().references(() => entities.id), owner: text('owner').notNull().references(() => users.id), body: text('body').notNull(), createdAt: text('created_at').notNull(), replyTo: text('reply_to').references((): AnySQLiteColumn => comments.id) }, t => [index('comments_entity_time').on(t.entity, t.createdAt)]);
export const links = sqliteTable('links', { owner: text('owner').notNull().references(() => users.id), target: text('target').notNull(), kind: text('kind').notNull(), createdAt: text('created_at').notNull() }, t => [primaryKey({ columns: [t.owner, t.target, t.kind] })]);
export const progress = sqliteTable('progress', { owner: text('owner').notNull().references(() => users.id), lesson: text('lesson').notNull(), createdAt: text('created_at').notNull() }, t => [primaryKey({ columns: [t.owner, t.lesson] })]);
export const orders = sqliteTable('orders', { id: text('id').primaryKey(), owner: text('owner').notNull().references(() => users.id), items: text('items').notNull(), total: integer('total').notNull(), recipient: text('recipient').notNull(), phone: text('phone').notNull(), address: text('address').notNull(), status: text('status').notNull().default('created'), events: text('events').notNull().default('[]'), createdAt: text('created_at').notNull() }, t => [index('orders_owner_time').on(t.owner, t.createdAt)]);
export const reports = sqliteTable('reports', { id: text('id').primaryKey(), owner: text('owner').notNull().references(() => users.id), target: text('target').notNull(), reason: text('reason').notNull(), status: text('status').notNull().default('pending'), resolution: text('resolution').notNull().default(''), appeal: text('appeal').notNull().default(''), createdAt: text('created_at').notNull() }, t => [index('reports_owner_status').on(t.owner, t.status)]);
export const audit = sqliteTable('audit', { id: text('id').primaryKey(), actor: text('actor').notNull(), action: text('action').notNull(), target: text('target').notNull(), reason: text('reason').notNull(), createdAt: text('created_at').notNull() });

export const exchangeItems = sqliteTable('exchange_items', {
    id: text('id').primaryKey().notNull(),
    owner: text('owner').notNull().references(() => users.id),
    title: text('title').notNull(),
    description: text('description').notNull(),
    wanted: text('wanted').notNull().default(''),
    status: text('status', { enum: ['open', 'exchanged', 'withdrawn'] }).notNull().default('open'),
    createdAt: text('created_at').notNull(),
}, t => [index('exchange_items_status_time').on(t.status, t.createdAt), index('exchange_items_owner').on(t.owner)]);

export const exchanges = sqliteTable('exchanges', {
    id: text('id').primaryKey().notNull(),
    offeredItem: text('offered_item').notNull().references(() => exchangeItems.id),
    requestedItem: text('requested_item').notNull().references(() => exchangeItems.id),
    proposer: text('proposer').notNull().references(() => users.id),
    recipient: text('recipient').notNull().references(() => users.id),
    proposerAccepted: integer('proposer_accepted', { mode: 'boolean' }).notNull().default(false),
    recipientAccepted: integer('recipient_accepted', { mode: 'boolean' }).notNull().default(false),
    status: text('status', { enum: ['pending', 'agreed', 'cancelled'] }).notNull().default('pending'),
    updatedAt: text('updated_at').notNull(),
}, t => [
    index('exchanges_proposer_time').on(t.proposer, t.updatedAt),
    index('exchanges_recipient_time').on(t.recipient, t.updatedAt),
    index('exchanges_offered_status').on(t.offeredItem, t.status),
    index('exchanges_requested_status').on(t.requestedItem, t.status),
]);

export const exchangeMessages = sqliteTable('exchange_messages', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    exchangeId: text('exchange_id').notNull().references(() => exchanges.id),
    sender: text('sender').notNull().references(() => users.id),
    body: text('body').notNull(),
    createdAt: text('created_at').notNull(),
}, t => [index('exchange_messages_thread').on(t.exchangeId, t.id)]);
