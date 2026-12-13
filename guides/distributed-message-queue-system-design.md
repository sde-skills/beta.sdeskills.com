---
layout: page
title: "Design a Distributed Message Queue: System Design Interview Guide"
description: A distributed message queue system design for interviews, covering acks, visibility timeouts, delivery semantics, polling, partitions and tested Python.
background: '/img/bg-presenters.jpg'
permalink: /guides/distributed-message-queue-system-design
---
{% include join-cta.html %}

{% include top-video.html id="lgWoHhsccWM" start=1462 title="Design a Distributed Message Queue: System Design Interview Guide" %}

"Design a distributed message queue" is a common system design interview question. Producers send messages,
consumers read them later, and the queue sits in between so neither side has to wait for the other. The hard
parts are never losing a message, not handing the same message to two consumers at once, deciding what
happens when a consumer dies mid-work, and scaling one busy queue past one machine. This guide follows the
order that works in an interview, with links into a recorded two-hour SDE Skills group deep dive.

## 1. Start with why: decoupling

Before requirements, the session asked why you would put a queue between two services at all. With direct
calls, a producer can send more than the consumer is ready for. With a queue, the producer drops off a
message and the consumer **reads at the rate it can handle**.
([session clip at 7:22](https://www.youtube.com/watch?v=lgWoHhsccWM&t=442s))
The second reason: the producer and consumer do not have to be up at the same time. If the receiver is down,
the queue holds the message.
([session clip at 4:12](https://www.youtube.com/watch?v=lgWoHhsccWM&t=252s))

Say both out loud. They become your two main promises: **async processing** and **durability**.

## 2. Pick the queue model: competing consumers

There are two shapes, and you should name which one you are building:

- **Competing consumers (a work queue).** Many consumers do the same job. Each message goes to **one** of
  them, and once it is processed, nobody else needs it.
  ([session clip at 89:47](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5387s))
- **Log with consumer groups.** Every group reads every message and tracks its own position. The session
  explicitly ruled this out to keep the scope small: no consumer groups and no per-consumer offsets, the
  way Kafka does it. ([session clip at 12:20](https://www.youtube.com/watch?v=lgWoHhsccWM&t=740s))

The session built the first kind, using a cloud queue service (SQS) as its mental model. Section 11 comes
back to the log shape, because it showed up again late in the session as an alternative.

## 3. Requirements

**Functional**

- Create a queue, send a message, receive a message, acknowledge (delete) a message.
- Multiple producers and multiple consumers per queue.
- **Delete only on ack.** If the consumer acknowledges, delete the message. If not, it gets another chance.
  ([session clip at 15:29](https://www.youtube.com/watch?v=lgWoHhsccWM&t=929s))
- **Max receive count.** After about three failed attempts, move the message to a **dead-letter queue**.
  ([session clip at 17:00](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1020s))
- **Configurable visibility timeout**, for example 30 or 60 seconds, set by whoever creates the queue.
  ([session clip at 19:08](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1148s))
- **Retention.** Messages nobody consumes cannot live forever. The session capped it at **14 days**.
  ([session clip at 19:52](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1192s))
- **Max message size**, such as **256 KB**.
  ([session clip at 21:09](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1269s))
- Out of scope for version one: batch reads ("give me ten messages at a time"), monitoring, priority and
  strict ordering. ([session clip at 37:52](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2272s))

**Non-functional**

- **Durability is a must.** If a node restarts, no message is lost.
  ([session clip at 42:14](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2534s))
- **Low latency.** A message should be readable soon after it is sent, in single or double digit
  milliseconds. ([session clip at 42:46](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2566s))
- **Highly available**, which, without an ordering promise, lets the system be eventually consistent.
  ([session clip at 43:35](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2615s))

## 4. Estimate the scale

The session did not do full capacity math, so this table is our own worked example. Use it to show the
interviewer which number drives the design: **bytes stored if consumers fall behind**.

| What | Math | Result |
|---|---|---|
| Write throughput | 10,000 messages/s x 4 KB | 40 MB/s |
| Data per day, if nothing is consumed | 40 MB/s x 86,400 s | about 3.5 TB |
| Worst case at 14-day retention | 3.5 TB x 14 | about 48 TB |
| With 3 replicas | 48 TB x 3 | about 145 TB |
| One full queue, 1 million messages at 256 KB | 1,000,000 x 256 KB | about 256 GB |

In steady state most messages are acked within seconds, so real storage is far smaller. But you must plan
for the backlog, because a stopped consumer is exactly the case a queue exists for. See
[back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for the
method.

## 5. APIs

```
POST   /queues                          {"name": "orders", "visibility_sec": 30, "max_receives": 3,
                                         "retention_days": 14} -> {"queue_id": "q_42"}
POST   /queues/{id}/messages            {"body": "..."} -> {"message_id": "m_1001"}
GET    /queues/{id}/messages?wait=20    -> {"message_id": "m_1001", "receipt": "r_abc", "body": "..."}
DELETE /queues/{id}/messages/{receipt}  (ack)
POST   /queues/{id}/messages/{receipt}/extend   {"seconds": 60}
```

The session's high-level design started with exactly this split: an **admin service** where producers
create queues and get queue info back, and a service to submit and read messages.
([session clip at 53:58](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3238s))
Authentication was mentioned (admins create queues, publishers only publish), then parked as not core.
([session clip at 56:23](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3383s))

Note that **ack takes a receipt, not a message id**. The receipt names one specific delivery. Section 6
shows why that matters.

## 6. Delivery: the queue does not delete your message until you ack

This is the heart of the design. When a consumer receives a message, the queue does **not** delete it. It
hides it for a while. ([session clip at 18:12](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1092s))

Someone asked the right question: why make it invisible instead of deleting it?
([session clip at 24:22](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1462s))
The answer: take a bank transaction. If the queue deletes the message on read and the consumer crashes
halfway, the message is gone. So the message stays stored, hidden for the **visibility timeout**, until the
consumer confirms it is done. If no ack arrives in time, the message becomes visible again and another
consumer picks it up.

Three details make this work:

- **Positive acks only.** A consumer that gets a bad message can simply not ack it. Only an ack means done.
  ([session clip at 91:42](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5502s))
- **"Give me more time."** A slow consumer can extend the timeout before it runs out.
  ([session clip at 26:33](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1593s))
  The session made this part of an ack component that does two things: acknowledge, and get more time.
  ([session clip at 94:37](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5677s))
  It also suggested **capping how many times** a consumer can extend.
  ([session clip at 95:55](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5755s))
- **Store a timestamp, not a flag.** An "invisible" flag needs some other process to flip it back. Storing
  **when it was last read** (or when it becomes visible) needs nothing: a message is visible if that time
  has passed. ([session clip at 87:35](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5255s))
  On ack, soft delete, and let a **cleanup process** remove acked, expired and dead-lettered rows later.
  ([session clip at 88:40](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5320s))

### An in-memory queue with visibility timeout and ack

This sketch is one queue on one machine. It keeps `visible_at` per message, hands out a receipt per
delivery, dead-letters after `max_receives`, and drops messages past retention. The clock is injectable so
you can test timeouts without waiting.

```python
import itertools
import time


class Queue:
    """One queue: messages stay stored until a consumer acks them."""

    def __init__(self, visibility=30, max_receives=3, retention=14 * 86400,
                 clock=time.monotonic):
        self.visibility, self.max_receives = visibility, max_receives
        self.retention, self.clock = retention, clock
        self.msgs = {}                    # id -> [body, sent_at, visible_at, receives]
        self.dead_letters = []
        self.ids = itertools.count(1)

    def send(self, body):
        now = self.clock()
        msg_id = next(self.ids)
        self.msgs[msg_id] = [body, now, now, 0]
        return msg_id

    def receive(self):
        """Hand out the oldest visible message, or None. Hiding it is the lease."""
        now = self.clock()
        for msg_id in sorted(self.msgs):  # best effort: oldest first
            body, sent_at, visible_at, receives = self.msgs[msg_id]
            if now - sent_at >= self.retention:
                del self.msgs[msg_id]                 # expired, never acked
            elif visible_at <= now:
                if receives >= self.max_receives:     # too many tries
                    self.dead_letters.append(self.msgs.pop(msg_id)[0])
                    continue
                self.msgs[msg_id][2] = now + self.visibility
                self.msgs[msg_id][3] += 1
                receipt = (msg_id, receives + 1)      # changes on every delivery
                return receipt, body
        return None

    def _live(self, receipt):
        msg_id, attempt = receipt
        m = self.msgs.get(msg_id)
        return m if m and m[3] == attempt and m[2] > self.clock() else None

    def ack(self, receipt):
        """Delete only if this receipt still holds the lease."""
        if self._live(receipt):
            del self.msgs[receipt[0]]
            return True
        return False

    def extend(self, receipt, seconds):
        """'Give me more time': push the message's visible_at forward."""
        m = self._live(receipt)
        if m:
            m[2] = self.clock() + seconds
        return bool(m)
```

(Tested with a fake clock: a message received and not acked reappears after the timeout with a new
receipt, the old receipt's ack is rejected, `extend` keeps it hidden, a message is dead-lettered after
`max_receives` deliveries, and expired messages are dropped. A randomized test with 300 runs checked that
every message is acked exactly once through a live receipt and none are lost.)

The receipt check is the subtle part. Without it, a slow first consumer could ack and delete a message that
a second consumer is in the middle of processing.

## 7. Delivery semantics: at-least-once and idempotency

- **At-most-once:** delete on read. Fast, but a consumer crash loses the message. The session rejected this
  because the bank-transaction case cannot lose messages.
- **At-least-once:** delete on ack. Nothing is lost, but a message can be processed twice. This is what the
  session chose.
- **Exactly-once:** what everyone wants, and the session kept coming back to it. It was parked early as a
  design decision ([session clip at 22:12](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1332s)), then
  revisited at the end (section 10).

Why duplicates happen: a consumer takes a message, is slow, and the timeout passes. The queue hands the
message to a second consumer. Then the first one finishes and acks.
([session clip at 91:57](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5517s))
The session's answer: in a distributed system, the **consumer knows a message can arrive more than once**.
([session clip at 92:53](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5573s))
So consumers must be **idempotent**: processing a message twice has the same effect as once.
([session clip at 93:24](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5604s))

In practice, put a unique id in each message and have the consumer record processed ids (or use a
conditional write keyed by that id) so a repeat becomes a no-op. "Exactly-once processing" in real systems
usually means at-least-once delivery plus idempotent consumers.

## 8. Ordering: best effort, not a promise

The session chose **no ordering guarantee** for version one. The reason is worth repeating in an interview:
on a single machine FIFO is easy, but a scaled system has **multiple front ends and multiple back ends**,
and race conditions mean nearby messages can swap. Preserving order costs performance and changes the whole
design. ([session clip at 46:49](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2809s))
Queues that do offer FIFO typically give it **lower throughput and higher cost**, because one reader has to
deliver in sequence. ([session clip at 48:15](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2895s))
If an application needs order, it can add **sequence numbers** and handle them at the receiver.
([session clip at 51:14](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3074s))

"No guarantee" does not mean "random", though. The session pushed back on that: nobody would use a queue
that always delivers out of order, so **try oldest first**.
([session clip at 82:14](https://www.youtube.com/watch?v=lgWoHhsccWM&t=4934s))
A sort key on send time (section 9) gives that for free.

The standard middle ground: **order per key**. Hash a key, like an order id, to a partition, and keep one
partition in order. Section 11 shows it.

## 9. Storage: database rows or an append-only log

The session first proposed a NoSQL store. Then someone asked: why a database at all, why not an
**append-only log file**? ([session clip at 71:38](https://www.youtube.com/watch?v=lgWoHhsccWM&t=4298s))
The answer: a plain log is great for writes, but this queue needs per-message state: visibility, retry
counts and the 14-day retention. A database makes those easy.
If you do use a log, split it into fixed-size **segments** so old ones can be rolled over and deleted.
([session clip at 73:29](https://www.youtube.com/watch?v=lgWoHhsccWM&t=4409s))

The session's two tables ([session clip at 74:37](https://www.youtube.com/watch?v=lgWoHhsccWM&t=4477s)):

| Table | Key columns |
|---|---|
| `queues` | queue_id, name, status, visibility_sec, max_receives, retention_days |
| `messages` | **queue_id (partition key)**, **sent_at + message_id (sort key)**, body, visible_at, receive_count, expires_at, deleted |

**Partition by queue id, sort by timestamp.** The session put the queue id as the partition key so all reads
for one queue hit the same place, with the timestamp as the sort key so rows come out oldest first.
([session clip at 78:30](https://www.youtube.com/watch?v=lgWoHhsccWM&t=4710s))

Receive is then: find the first row in this queue where `visible_at <= now` and not deleted, and
**conditionally** update its `visible_at` and `receive_count`. The condition (only if `visible_at` is still
what you read) stops two servers from leasing the same row at once.

The trade-off to name: a log is what high-throughput systems use, because appends are cheap and consumers
just track an offset. Per-message state like visibility timeouts is what pushes you toward rows. Many real
systems combine both: an append-only log on disk, plus a small in-memory index of in-flight messages.

## 10. Replication and leader/follower

For durability, the session proposed a **single leader** taking all writes, with **followers as read
replicas**. ([session clip at 99:40](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5980s))
Then it found the catch. A receive is a write: it updates the message's last-read time on the leader. If
that update has not reached a follower yet, and the next receive reads from that follower, the **same
message goes out twice**, during its "invisible" window.
([session clip at 106:55](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6415s))

Two answers came up:

- **Accept it.** It is replication lag, and the design already promised at-least-once with idempotent
  consumers. ([session clip at 107:52](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6472s))
- **Use the leader for everything** if you want to get closer to exactly-once.
  ([session clip at 108:58](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6538s))
  A **quorum** design was mentioned as another option.
  ([session clip at 110:42](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6642s))

The standard answer for a queue: **receives go to the partition's leader**, because a receive changes
state. Followers exist for durability and failover, not for serving receives. Ack a send only after the
write reaches a majority of replicas, so a leader crash does not lose acknowledged messages.

## 11. Partitions and consumer offsets

Late in the session, an attendee asked: if tracking per-message status is complicated, why not split the
queue into **partitions, each read by one consumer**? Then nobody shares state.
([session clip at 96:29](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5789s))
The pushback: if one consumer is much faster than another, a fixed split wastes capacity.
([session clip at 96:54](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5814s))
That is the real trade-off between the two models. A work queue balances load per message. A partitioned
log gives cheap reads, replay and per-key order, but a slow consumer only slows its own partitions.

### A partitioned log with consumer offsets

Here nothing is deleted on read. Each consumer group commits the next offset it wants per partition. A
crash before commit means the same records come back, which is at-least-once again.

```python
import zlib


class PartitionedLog:
    """Append-only partitions. Consumers track an offset, nothing is deleted on read."""

    def __init__(self, partitions=4):
        self.parts = [[] for _ in range(partitions)]
        self.committed = {}                       # (group, partition) -> next offset

    def produce(self, key, value):
        p = zlib.crc32(key.encode()) % len(self.parts)   # same key, same partition
        self.parts[p].append((key, value))
        return p, len(self.parts[p]) - 1          # (partition, offset)

    def poll(self, group, partition, max_records=10):
        start = self.committed.get((group, partition), 0)
        return start, self.parts[partition][start:start + max_records]

    def commit(self, group, partition, next_offset):
        """Commit after processing. A crash before this means a replay."""
        self.committed[(group, partition)] = next_offset
```

(Tested: two groups each read all 30 records independently with per-key order kept, polling without
commit returns the same records again, and 200 random runs read every record exactly once when committing
after each batch.)

Retention in a log is just deleting whole old segments, which is much cheaper than deleting rows.

## 12. Consumers: push, periodic polling or long polling

How does a consumer find out there is a message? The session proposed a **pull** model.
([session clip at 57:56](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3476s))
The case against push: if the consumer is not ready, push keeps sending anyway. With pull, the consumer
asks only when it can take more. ([session clip at 60:40](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3640s))

Then the key comparison. ([session clip at 61:24](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3684s))

- **Periodic polling:** the client asks, the server answers "nothing" right away, and the client tries again
  later. Simple, but wasteful when the queue is empty, and adds up to one poll interval of delay.
- **Long polling:** the client asks, and the server **holds the request open** until a message arrives or a
  wait time runs out. Then the client immediately asks again. Fewer empty responses and near-instant
  delivery. ([session clip at 59:08](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3548s))

The cost of long polling is one open connection per waiting consumer. The session debated using a
persistent raw TCP connection with a custom protocol instead, to skip repeated handshakes.
([session clip at 63:40](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3820s))
An open connection does not need a thread, since event-loop servers hold many cheaply. But for a service
used by outside customers, only ports **80 and 443** reliably get through, so HTTPS with long polling wins.
([session clip at 65:11](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3911s))
For internal services, RPC over a persistent connection is a fine choice.

## 13. Back-pressure and limits

A queue absorbs bursts, but it cannot be infinite. The session debated a **cap on queue size**. One side:
a cap goes against the point of a queue. The other: without one, a single noisy queue with no consumer can
fill the shared cluster. ([session clip at 31:24](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1884s))
Where they landed: messages are not silently dropped before retention ends. If the queue is full, **the
sender gets an error**. That is different from **throttling**, which limits send rate.
([session clip at 32:25](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1945s))
Limits also protect against a rogue producer writing nonstop.
([session clip at 36:31](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2191s))

A good interview answer layers these:

- **Per-queue quotas** on size or bytes, and **per-producer rate limits**. Reject with a "retry later" error.
- **Pull-based consumers**, so consumers are never overrun.
- **In-flight limits.** The session clarified that in-flight messages are those received but not yet
  deleted. ([session clip at 36:57](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2217s))
  Capping them per consumer stops one consumer from leasing everything.
- **Alert on queue depth and oldest-message age**, the two signals that consumers are falling behind.

## 14. Scaling and hot partitions

Partitioning by queue id works until **one queue gets most of the traffic**. The session raised range-based
partitioning and immediately asked: how do you handle the hot partition?
([session clip at 101:44](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6104s))
Even a single queue can outgrow one partition, so the partition key needs something on top of the queue id.
([session clip at 103:22](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6202s))
Ideas from the session:

- **Split partitions dynamically** when one passes a size threshold.
  ([session clip at 105:03](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6303s))
- **Add a time bucket** to the key, such as one-minute buckets, and roll them off after retention.
  ([session clip at 105:55](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6355s))
- **Salting:** add a small random suffix to the key so one queue spreads across several partitions.
  ([session clip at 117:10](https://www.youtube.com/watch?v=lgWoHhsccWM&t=7030s))

The trade-off: spreading a queue across partitions kills any ordering inside it, and a receive now has to
check several partitions. That is fine here because ordering was already out of scope.

## 15. Wrap up

Walk one message end to end: send, replicate, receive with a lease, process, ack, cleanup. Then cover the
failure paths: consumer crash (timeout, redelivery), poison message (dead-letter queue), leader crash
(failover, majority-acked writes). The session closed by naming what to check at the end of an interview:
**bottlenecks, single points of failure, and which requirements you covered**.
([session clip at 116:43](https://www.youtube.com/watch?v=lgWoHhsccWM&t=7003s))
Mention what you skipped: batch receive, priority queues, delayed messages, FIFO queues, fan-out to many
subscribers, encryption and monitoring.

## Watch the full session

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/lgWoHhsccWM" title="System Design Session - Deep dive - Design Distributed Message Queue" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [7:22](https://www.youtube.com/watch?v=lgWoHhsccWM&t=442s) Why a queue: producers and consumers at their own pace
- [17:00](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1020s) Three attempts, then a dead-letter queue
- [24:22](https://www.youtube.com/watch?v=lgWoHhsccWM&t=1462s) Why messages go invisible instead of deleted
- [46:49](https://www.youtube.com/watch?v=lgWoHhsccWM&t=2809s) Why ordering makes the design harder
- [61:24](https://www.youtube.com/watch?v=lgWoHhsccWM&t=3684s) Periodic polling vs long polling
- [71:38](https://www.youtube.com/watch?v=lgWoHhsccWM&t=4298s) Database or append-only log?
- [92:53](https://www.youtube.com/watch?v=lgWoHhsccWM&t=5573s) Duplicates and idempotent consumers
- [106:55](https://www.youtube.com/watch?v=lgWoHhsccWM&t=6415s) Replication lag delivers a message twice

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}),
browse our [resources]({{ '/resources' | relative_url }}), or try the
[job scheduler design]({{ '/guides/job-scheduler-system-design' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
