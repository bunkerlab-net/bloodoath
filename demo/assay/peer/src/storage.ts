// Records in memory, so that Credo runs without Askar. After `tests/InMemoryStorageService.ts` of Credo 0.7.5
// (Apache-2.0), shortened, and with `$not`.
import {
  type AgentContext,
  type BaseRecord,
  type BaseRecordConstructor,
  type DependencyManager,
  InjectionSymbols,
  JsonTransformer,
  type Module,
  type Query,
  type QueryOptions,
  RecordDuplicateError,
  RecordNotFoundError,
  type StorageService,
  StorageVersionRecord,
} from '@credo-ts/core'

// biome-ignore lint/suspicious/noExplicitAny: Credo's own types say so
type AnyRecord = BaseRecord<any, any, any>
type Stored = { value: Record<string, unknown>; tags: Record<string, unknown>; type: string; id: string }

const matches = (tags: Record<string, unknown>, query: Query<AnyRecord>): boolean => {
  const { $and, $or, $not, ...simple } = query as Record<string, unknown>
  if ($and && !($and as Query<AnyRecord>[]).every((one) => matches(tags, one))) return false
  if ($or && !($or as Query<AnyRecord>[]).some((one) => matches(tags, one))) return false
  if ($not && matches(tags, $not as Query<AnyRecord>)) return false
  return Object.entries(simple).every(([name, wanted]) => {
    if (wanted === undefined) return true
    const own = tags[name]
    return Array.isArray(wanted) ? Array.isArray(own) && wanted.every((one) => own.includes(one)) : own === wanted
  })
}

class MemoryStorage implements StorageService<AnyRecord> {
  readonly supportsCursorPagination = false
  readonly #contexts = new Map<string, Map<string, Stored>>()

  #records(context: AgentContext) {
    const id = context.contextCorrelationId
    const known = this.#contexts.get(id)
    if (known) return known
    const own = new Map<string, Stored>()
    this.#contexts.set(id, own)
    // Credo refuses to start on storage that does not name its version.
    this.#put(context, new StorageVersionRecord({ storageVersion: StorageVersionRecord.frameworkStorageVersion }))
    return own
  }

  #thaw(stored: Stored, kind: BaseRecordConstructor<AnyRecord>) {
    const record = JsonTransformer.fromJSON<AnyRecord>(stored.value, kind)
    record.id = stored.id
    record.replaceTags(stored.tags)
    return record
  }

  #put(context: AgentContext, record: AnyRecord) {
    record.updatedAt = new Date()
    const { _tags, ...value } = JsonTransformer.toJSON(record)
    this.#records(context).set(record.id, { value, id: record.id, type: record.type, tags: record.getTags() })
  }

  #found(context: AgentContext, id: string, type: string) {
    const stored = this.#records(context).get(id)
    if (!stored || stored.type !== type) throw new RecordNotFoundError(`record with id ${id} not found.`, { recordType: type })
    return stored
  }

  async save(context: AgentContext, record: AnyRecord) {
    if (this.#records(context).has(record.id))
      throw new RecordDuplicateError(`Record with id ${record.id} already exists`, { recordType: record.type })
    this.#put(context, record)
  }

  async update(context: AgentContext, record: AnyRecord) {
    this.#found(context, record.id, record.type)
    this.#put(context, record)
  }

  async delete(context: AgentContext, record: AnyRecord) {
    this.#found(context, record.id, record.type)
    this.#records(context).delete(record.id)
  }

  async deleteById(context: AgentContext, kind: BaseRecordConstructor<AnyRecord>, id: string) {
    this.#found(context, id, kind.type)
    this.#records(context).delete(id)
  }

  async getById(context: AgentContext, kind: BaseRecordConstructor<AnyRecord>, id: string) {
    return this.#thaw(this.#found(context, id, kind.type), kind)
  }

  async getAll(context: AgentContext, kind: BaseRecordConstructor<AnyRecord>) {
    return this.findByQuery(context, kind, {})
  }

  async findByQuery(context: AgentContext, kind: BaseRecordConstructor<AnyRecord>, query: Query<AnyRecord>, options?: QueryOptions) {
    const all = [...this.#records(context).values()].filter((one) => one.type === kind.type && matches(one.tags, query))
    const from = options?.offset ?? 0
    return all.slice(from, options?.limit === undefined ? undefined : from + options.limit).map((one) => this.#thaw(one, kind))
  }
}

/** The storage as a module of an agent. */
export class MemoryStorageModule implements Module {
  register(manager: DependencyManager) {
    manager.registerInstance(InjectionSymbols.StorageService, new MemoryStorage())
  }
}
