const { createPool } = require("./db");

const DEFAULT_TABLE = "priority_queue_items";

function assertValidTableName(tableName) {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(tableName)) {
    throw new Error("Invalid table name");
  }
}

function normalizePriority(priority) {
  const numberPriority = Number(priority);
  if (!Number.isFinite(numberPriority)) {
    throw new Error("Priority must be a finite number");
  }
  return numberPriority;
}

function toQueueItem(row) {
  return {
    id: row.id,
    value: row.value,
    priority: Number(row.priority),
    createdAt: row.created_at instanceof Date ? row.created_at.toISOString() : row.created_at,
    updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at
  };
}

class BinaryHeap {
  constructor(compare) {
    this.items = [];
    this.positions = new Map();
    this.compare = compare;
  }

  size() {
    return this.items.length;
  }

  has(id) {
    return this.positions.has(id);
  }

  peek() {
    return this.items[0] || null;
  }

  build(items) {
    this.items = items.slice();
    this.positions.clear();

    for (let i = 0; i < this.items.length; i += 1) {
      this.positions.set(this.items[i].id, i);
    }

    for (let i = Math.floor(this.items.length / 2) - 1; i >= 0; i -= 1) {
      this.bubbleDown(i);
    }
  }

  insert(item) {
    if (this.has(item.id)) {
      throw new Error(`Item with id "${item.id}" already exists`);
    }

    this.items.push(item);
    this.positions.set(item.id, this.items.length - 1);
    this.bubbleUp(this.items.length - 1);
  }

  remove(id) {
    const index = this.positions.get(id);
    if (index === undefined) {
      return null;
    }

    const removedItem = this.items[index];
    const lastItem = this.items.pop();
    this.positions.delete(id);

    if (index < this.items.length) {
      this.items[index] = lastItem;
      this.positions.set(lastItem.id, index);
      this.rebalance(index);
    }

    return removedItem;
  }

  update(item) {
    const index = this.positions.get(item.id);
    if (index === undefined) {
      throw new Error(`Item with id "${item.id}" does not exist`);
    }

    this.items[index] = item;
    this.rebalance(index);
  }

  rebalance(index) {
    const parentIndex = Math.floor((index - 1) / 2);
    if (index > 0 && this.compare(this.items[index], this.items[parentIndex])) {
      this.bubbleUp(index);
    } else {
      this.bubbleDown(index);
    }
  }

  bubbleUp(index) {
    let currentIndex = index;

    while (currentIndex > 0) {
      const parentIndex = Math.floor((currentIndex - 1) / 2);

      if (!this.compare(this.items[currentIndex], this.items[parentIndex])) {
        break;
      }

      this.swap(currentIndex, parentIndex);
      currentIndex = parentIndex;
    }
  }

  bubbleDown(index) {
    let currentIndex = index;

    while (true) {
      const leftIndex = currentIndex * 2 + 1;
      const rightIndex = currentIndex * 2 + 2;
      let bestIndex = currentIndex;

      if (leftIndex < this.items.length && this.compare(this.items[leftIndex], this.items[bestIndex])) {
        bestIndex = leftIndex;
      }

      if (rightIndex < this.items.length && this.compare(this.items[rightIndex], this.items[bestIndex])) {
        bestIndex = rightIndex;
      }

      if (bestIndex === currentIndex) {
        break;
      }

      this.swap(currentIndex, bestIndex);
      currentIndex = bestIndex;
    }
  }

  swap(firstIndex, secondIndex) {
    const firstItem = this.items[firstIndex];
    const secondItem = this.items[secondIndex];

    this.items[firstIndex] = secondItem;
    this.items[secondIndex] = firstItem;
    this.positions.set(secondItem.id, firstIndex);
    this.positions.set(firstItem.id, secondIndex);
  }
}

class PersistentPriorityQueue {
  constructor({ pool, tableName = DEFAULT_TABLE, closePoolOnEnd = true } = {}) {
    assertValidTableName(tableName);

    this.pool = pool || createPool();
    this.tableName = tableName;
    this.closePoolOnEnd = closePoolOnEnd;
    this.itemsById = new Map();

    this.minHeap = new BinaryHeap((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority < b.priority;
      }
      if (a.createdAt !== b.createdAt) {
        return a.createdAt < b.createdAt;
      }
      return a.id < b.id;
    });

    this.maxHeap = new BinaryHeap((a, b) => {
      if (a.priority !== b.priority) {
        return a.priority > b.priority;
      }
      if (a.createdAt !== b.createdAt) {
        return a.createdAt < b.createdAt;
      }
      return a.id < b.id;
    });
  }

  static async create(options = {}) {
    const queue = new PersistentPriorityQueue(options);
    await queue.initialize();
    return queue;
  }

  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS ${this.tableName} (
        id TEXT PRIMARY KEY,
        value JSONB NOT NULL,
        priority DOUBLE PRECISION NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);

    const result = await this.pool.query(`
      SELECT id, value, priority, created_at, updated_at
      FROM ${this.tableName}
      ORDER BY created_at ASC, id ASC
    `);

    const items = result.rows.map(toQueueItem);
    this.itemsById.clear();

    for (const item of items) {
      this.itemsById.set(item.id, item);
    }

    this.minHeap.build(items);
    this.maxHeap.build(items);
  }

  async insert(id, value, priority) {
    if (!id || typeof id !== "string") {
      throw new Error("id must be a non-empty string");
    }

    if (this.itemsById.has(id)) {
      throw new Error(`Item with id "${id}" already exists`);
    }

    const normalizedPriority = normalizePriority(priority);
    const result = await this.pool.query(
      `
      INSERT INTO ${this.tableName} (id, value, priority)
      VALUES ($1, $2, $3)
      RETURNING id, value, priority, created_at, updated_at
      `,
      [id, JSON.stringify(value), normalizedPriority]
    );

    const item = toQueueItem(result.rows[0]);
    this.itemsById.set(item.id, item);
    this.minHeap.insert(item);
    this.maxHeap.insert(item);

    return item;
  }

  async extract_min() {
    return this.extractFromHeap(this.minHeap);
  }

  async extract_max() {
    return this.extractFromHeap(this.maxHeap);
  }

  peek(type = "min") {
    if (type !== "min" && type !== "max") {
      throw new Error('peek type must be either "min" or "max"');
    }

    const item = type === "min" ? this.minHeap.peek() : this.maxHeap.peek();
    return item ? { ...item } : null;
  }

  async update(id, newPriority, newValue) {
    const existingItem = this.itemsById.get(id);
    if (!existingItem) {
      throw new Error(`Item with id "${id}" does not exist`);
    }

    const normalizedPriority = normalizePriority(newPriority);
    const shouldUpdateValue = arguments.length >= 3;

    const result = await this.pool.query(
      `
      UPDATE ${this.tableName}
      SET priority = $2,
          value = CASE WHEN $3::BOOLEAN THEN $4::JSONB ELSE value END,
          updated_at = NOW()
      WHERE id = $1
      RETURNING id, value, priority, created_at, updated_at
      `,
      [id, normalizedPriority, shouldUpdateValue, JSON.stringify(newValue)]
    );

    const updatedItem = toQueueItem(result.rows[0]);
    this.itemsById.set(id, updatedItem);
    this.minHeap.update(updatedItem);
    this.maxHeap.update(updatedItem);

    return updatedItem;
  }

  async delete(id) {
    const item = this.itemsById.get(id);
    if (!item) {
      return null;
    }

    await this.pool.query(`DELETE FROM ${this.tableName} WHERE id = $1`, [id]);
    this.itemsById.delete(id);
    this.minHeap.remove(id);
    this.maxHeap.remove(id);

    return item;
  }

  is_empty() {
    return this.itemsById.size === 0;
  }

  size() {
    return this.itemsById.size;
  }

  async close() {
    if (this.closePoolOnEnd) {
      await this.pool.end();
    }
  }

  async extractFromHeap(heap) {
    const item = heap.peek();
    if (!item) {
      return null;
    }

    await this.pool.query(`DELETE FROM ${this.tableName} WHERE id = $1`, [item.id]);
    this.itemsById.delete(item.id);
    this.minHeap.remove(item.id);
    this.maxHeap.remove(item.id);

    return item;
  }
}

module.exports = PersistentPriorityQueue;

if (require.main === module) {
  (async () => {
    const queue = await PersistentPriorityQueue.create();

    try {
      await queue.insert("task-a", { name: "Task A" }, 5);
      await queue.insert("task-b", { name: "Task B" }, 2);
      await queue.insert("task-c", { name: "Task C" }, 8);

      console.log("peek min:", queue.peek("min"));
      console.log("peek max:", queue.peek("max"));
      console.log("extract min:", await queue.extract_min());
      console.log("extract max:", await queue.extract_max());
      console.log("is empty:", queue.is_empty());
    } catch (error) {
      console.error(error.message);
    } finally {
      await queue.close();
    }
  })();
}
