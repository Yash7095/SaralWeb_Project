# Persistent Priority Queue

This project implements a persistent priority queue in JavaScript using Node.js, PostgreSQL, and binary heaps.

The main implementation is in `module.js`, as required by the assignment.

## What It Supports

- `insert(id, value, priority)` adds a new item.
- `extract_min()` removes and returns the item with the smallest priority.
- `extract_max()` removes and returns the item with the largest priority.
- `peek(type)` returns the current min or max item without removing it. Use `peek("min")` or `peek("max")`.
- `update(id, newPriority, newValue)` changes an item's priority and optionally its value.
- `delete(id)` removes a specific item.
- `is_empty()` returns `true` when the queue has no items.

## Implementation Note

The queue keeps two binary heaps in memory:

- A min heap for fast `peek("min")` and `extract_min()`.
- A max heap for fast `peek("max")` and `extract_max()`.

Each item is also stored in PostgreSQL. When the program starts, it loads all saved rows from PostgreSQL and rebuilds both heaps. Every write operation, such as insert, update, delete, extract min, and extract max, updates PostgreSQL first and then updates the in-memory heaps.

This makes the queue persistent: items remain available after the program stops and starts again.

## Time Complexity

- `insert`: O(log n)
- `extract_min`: O(log n)
- `extract_max`: O(log n)
- `peek`: O(1)
- `update`: O(log n)
- `delete`: O(log n)
- `is_empty`: O(1)

## Setup

Install dependencies:

```bash
npm install
```

Create the database and table using `init.sql`.

Example using `psql`:

```bash
psql -U postgres -c "CREATE DATABASE priority_queue_db;"
psql -U postgres -d priority_queue_db -f init.sql
```

If your PostgreSQL username, password, host, or database name are different, set environment variables:

```bash
PGHOST=localhost
PGPORT=5432
PGDATABASE=priority_queue_db
PGUSER=postgres
PGPASSWORD=postgres
```

## Usage

```javascript
const PersistentPriorityQueue = require("./module");

(async () => {
  const queue = await PersistentPriorityQueue.create();

  await queue.insert("task-a", { name: "Task A" }, 5);
  await queue.insert("task-b", { name: "Task B" }, 2);
  await queue.insert("task-c", { name: "Task C" }, 8);

  console.log(queue.peek("min"));
  console.log(queue.peek("max"));

  console.log(await queue.extract_min());
  console.log(await queue.extract_max());

  await queue.update("task-a", 1, { name: "Task A updated" });
  await queue.delete("task-a");

  console.log(queue.is_empty());

  await queue.close();
})();
```

You can also run the demo:

```bash
npm start
```

## Real-World Use Cases

Priority queues are commonly used in:

- Task schedulers, where urgent tasks should run first.
- Hospital triage systems, where critical patients need faster attention.
- Network routing algorithms, such as Dijkstra's shortest path algorithm.
- Job processing systems, where paid or high-priority jobs are processed before normal jobs.
- Event simulation systems, where the next event is selected by timestamp or priority.
