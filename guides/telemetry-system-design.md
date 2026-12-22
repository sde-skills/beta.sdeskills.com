---
layout: page
title: "Design a Metrics Monitoring (Telemetry) System: System Design Interview Guide"
seo_title: "Telemetry System Design: Metrics Monitoring Interview Guide"
description: A step-by-step telemetry and metrics monitoring system design for interviews, covering requirements, ingestion with queues, time-series storage, rollups, sliding-window alerts and scaling, with tested Python code and two free SDE Skills session recordings.
background: '/img/bg-presenters.jpg'
permalink: /guides/telemetry-system-design
---
{% include join-cta.html %}

{% include top-video.html id="ucF8Ax3Yveg" start=3979 title="Design a Metrics Monitoring (Telemetry) System: System Design Interview Guide" %}

"Design a telemetry system" (or "design a system that monitors metrics") is a common system design interview
question. Servers send numbers like CPU use, memory and error counts. You store them, draw graphs, and page
someone when a number goes bad. The hard parts are the write volume, keeping storage small, and alerting
without false alarms. This guide follows the order that works in an interview, with links into two recorded
SDE Skills sessions: a group deep dive and a mock interview.

## 1. Metrics, not logs

Say this first: **metrics are numbers over time, logs are text**. Both sessions drew this line early.
([session clip at 5:24](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=324s))
A log line can be anything. A metric is a name, a few labels, a timestamp and a number. For metrics you
almost never need every raw value. You need **aggregates**: min, max, average, count and a percentile such
as p90. ([session clip at 7:41](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=461s))

That one fact shapes the whole design. Aggregates are small, so storage stays cheap and graphs load fast.

## 2. Requirements

**Functional**

- Accept metric data points from many internal services.
- Let a team define an alert: a metric, a **min and max** threshold, and who to notify. In the mock, the
  interviewer made clear that going *below* a range matters too.
  ([session clip at 4:16](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=256s))
- Show graphs of a metric over a time range.
- Send the alert to a notification system that already exists. Do not design it.
  ([session clip at 12:19](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=739s))

**Non-functional**

- About **100,000 data points per second**. Both sessions used this number.
  ([session clip at 3:06](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=186s))
- Graphs can be a few minutes behind. In the deep dive, a five-minute delay for reads was fine.
  ([session clip at 3:53](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=233s))
- Alerts should be near real time. ([session clip at 10:43](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=643s))
- Highly available. Losing a single data point is fine. Losing the whole pipeline is not.

Keep requirements short. In the mock, the panel noted that the candidate spent about 17 minutes on them and
suggested 5 to 10. ([session clip at 108:50](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=6530s))

## 3. Estimate the scale

The 100,000 per second figure comes from the sessions. The rest of this table is our own worked example,
with round numbers, not figures from the videos.

| What | Math | Result |
|---|---|---|
| Points per day | 100,000 x 86,400 | about 8.6 billion |
| Raw size per point | timestamp + value + series id | about 20 bytes |
| Raw data per day | 8.6B x 20 bytes | about 170 GB |
| 1-minute rollups | one row per series per minute | much smaller if a series sends every few seconds |
| 1-hour rollups | 60 times fewer rows than 1-minute | tiny, keep for a year or more |

Two things follow. The system is **write-heavy**: every server writes all day, and people read a graph only
now and then. And raw data must expire. Keep raw points for a few days, 1-minute rollups for weeks, and
1-hour rollups for a long time. This is called **downsampling**.
See [back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for
the method.

## 4. The data model: name your metric

A common slip in the mock: the first table had a metric id and a value, but no metric **name**. The
interviewer asked, "what would I query for?"
([session clip at 19:29](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=1169s))

An audience member then explained how real metrics look. They are **multi-dimensional**: a name plus labels
for environment, service, machine and process.
([session clip at 58:28](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=3508s))

```
cpu_usage{env="prod", service="checkout", host="m1"}  1733650000  87.5
```

| Table | Key columns |
|---|---|
| `series` | series_id, metric name, labels (env, service, host) |
| `points` | series_id, timestamp, value. Kept only a few days. |
| `rollups` | series_id, bucket start, resolution (1m, 1h), min, max, sum, count, p90 |
| `alert_rules` | rule_id, metric name, label filter, min, max, window, owner, notify list |

Each unique name plus label set is one **series**. Warn about labels like user_id or request_id. They
create millions of series and blow up storage. This is called **high cardinality**.

## 5. APIs

```
POST /metrics          [{"name": "cpu_usage", "labels": {...}, "ts": 1733650000, "value": 87.5}, ...]
POST /alerts           {"metric": "cpu_usage", "labels": {"env": "prod"}, "min": 0, "max": 90,
                        "window_min": 5, "notify": ["team-checkout"]}
GET  /query?metric=cpu_usage&env=prod&from=...&to=...&step=1m   -> points for a graph
```

The deep dive started with a simple JSON post with a category and a value.
([session clip at 15:22](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=922s))
Note that `POST /metrics` takes a **batch**. That matters for the next step.

## 6. Getting data in: push, pull and batching

**Batch on the client.** If every request to a service also makes a metrics call, the metrics system must be
as big as all of your services combined. Since a few minutes of delay is fine, a local agent can collect
points and send them once a minute. ([session clip at 34:24](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2064s))
An agent can also **sample**: send only some of the requests, as long as the error rate is still correct.
([session clip at 35:55](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2155s))

**Push or pull?** Both sessions raised it.

- **Push:** services send data to you. Easy to add new services. But if a service dies, it just goes
  quiet.
- **Pull:** your collectors scrape each service on a timer. In the mock, the candidate switched to pull
  because if a service goes down, a push design would never notice.
  ([session clip at 31:12](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=1872s))
  The interviewer then asked: how does the collector find a brand new service? The answer is **service
  discovery**: services register themselves, and collectors read that list. Do not ask teams to add rows
  to a table by hand. ([session clip at 94:19](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=5659s))

Either way, add a **"no data" alert**. If half the expected points are missing for five minutes, page
someone. ([session clip at 77:02](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=4622s))

**Wire format.** The deep dive debated a compact binary format over UDP, since losing a point is fine.
Others argued that a public API is easier to adopt with JSON, and both still need a schema.
([session clip at 46:32](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2792s))
A fair interview answer: JSON over HTTP for outside teams, a binary format between your own services.

## 7. High-level design

1. **Agents or collectors** gather points and send batches to a **load balancer** and stateless
   **ingestion servers**.
2. Ingestion servers check the batch and write it to a **message queue**, partitioned by series. The queue
   absorbs spikes. ([session clip at 41:14](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2474s))
3. **Workers** read from the queue, write raw points to a **time-series database**, and build rollups.
4. An **alert evaluator** reads the same stream and checks rules.
5. A **query service** serves graphs. It reads rollups for long ranges and raw points for short ones.

Keep the write path and the read path separate, so a heavy dashboard query can never slow down ingestion.
([session clip at 51:04](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=3064s))

**Why a time-series database?** Data always arrives in time order, is almost never updated, and is read in
time ranges. A time-series store packs points by series and time and compresses them very well. Workers
should write **big batches**, a few minutes at a time, and be able to restart from a checkpoint if they fail.
([session clip at 47:19](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2839s))

## 8. Alerting with a sliding window

Do not page on one bad point. One CPU spike is normal. The deep dive used a rule like "CPU above 90% for
5 minutes" and walked a sliding window minute by minute.
([session clip at 71:41](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=4301s))
Some minutes have no data, and some have duplicates, so the rule must handle both.
([session clip at 72:26](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=4346s))

The code below fires when `need` of the last `window` minutes have an average outside the range. It drops
points that arrive too late to matter, and it only reports a **change** (firing or resolved), so the
on-call person gets one page, not one every minute.

```python
from collections import defaultdict


class WindowAlert:
    """Alert when `need` of the last `window` minutes have an average outside [low, high]."""

    def __init__(self, low, high, window=5, need=4):
        self.low, self.high = low, high
        self.window, self.need = window, need
        self.minutes = defaultdict(lambda: [0.0, 0])   # minute -> [sum, count]
        self.latest = None                             # newest minute seen
        self.on = False                                # is the alert firing now?

    def add(self, ts_seconds, value):
        """Feed one data point. Returns "FIRING", "RESOLVED" or None (no change)."""
        minute = ts_seconds // 60
        if self.latest is not None and minute <= self.latest - self.window:
            return None                                # too late to matter, drop it
        bucket = self.minutes[minute]
        bucket[0] += value
        bucket[1] += 1
        self.latest = minute if self.latest is None else max(self.latest, minute)
        for m in [m for m in self.minutes if m <= self.latest - self.window]:
            del self.minutes[m]                        # minute left the window
        bad = sum(1 for total, n in self.minutes.values()
                  if not self.low <= total / n <= self.high)
        now_on = bad >= self.need                      # a missing minute never counts as bad
        if now_on == self.on:
            return None                                # no change, so no new page
        self.on = now_on
        return "FIRING" if now_on else "RESOLVED"
```

(Tested on 3,000 random streams with late and duplicate points: the output matched a brute-force recount
every time. Example: with a 0 to 90 range and 4 of 5 minutes, CPU readings 50, 95, 97, 60, 96, 98, 99, 40
fire once at the sixth reading and resolve once at the eighth.)

Where do rules live? In an **alert rules table**, loaded into each evaluator's memory.
([session clip at 67:50](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=4070s))
When a rule fires, send the notification **first**, then write the alert record. The page is the urgent
part. ([session clip at 44:26](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=2666s))

## 9. Scaling

- **Don't scan the whole table every minute.** The mock's first design had a monitor service reread every
  metric on a timer. The interviewer pushed on this, and the candidate
  agreed it does not scale. ([session clip at 47:37](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=2857s))
  Check rules **on the stream** as data arrives instead.
  ([session clip at 98:07](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=5887s))
- **Partition by metric or series.** Each stream processor owns some metrics and keeps their windows in
  memory. The queue buffers bursts, which is why graphs may be two or three minutes old.
  ([session clip at 64:39](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=3879s))
- **Pre-aggregate only what people use.** Roll up CPU per environment if that is what alerts and
  dashboards read. Store raw data so new questions can still be answered later.
  ([session clip at 66:09](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=3969s))
- **Assign work without a single point of failure.** Hash series ids to evaluator instances, and let a
  coordinator move work when an instance dies. The candidate reached this after weighing two options.
  ([session clip at 38:14](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=2294s))
- **Shard storage by series and time.** Recent data is hot, older data can move to cheaper disks.

## 10. Wrap up

Check each requirement off. Then name what you skipped: dashboards, anomaly detection, logs and traces, and
access control on who can see which metrics. If the interviewer wants a warm-up, the panel suggested a
smaller version of the same problem: keep the max of a stream of numbers, then make it distributed.
([session clip at 101:55](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=6115s))

## Watch the full sessions

**Telemetry deep dive: ingestion, queues, time-series storage and sliding-window alerts**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/ucF8Ax3Yveg" title="System Design Deep Dive - Design a Telemetry System - 1 Oct 2020" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [3:06](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=186s) Requirements: 100,000 points per second, five-minute delay is fine
- [7:41](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=461s) Metrics need aggregates, not raw values
- [34:24](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2064s) Batch on the client instead of one call per request
- [41:14](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2474s) Queue plus workers, split by metric type
- [46:32](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2792s) Binary format, UDP and micro-batches
- [49:34](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=2974s) Why a time-series database
- [66:19](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=3979s) How alerting works
- [71:41](https://www.youtube.com/watch?v=ucF8Ax3Yveg&t=4301s) Sliding window: CPU above 90% for five minutes

**Mock interview: design a system that monitors metrics**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/SqrwjAmQXG8" title="System Design Mock Interview - Design a system that monitors metrics - 17th Apr, 2021" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [1:59](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=119s) The problem: ingest metrics and alert, not logging
- [19:29](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=1169s) Your metric needs a name
- [31:12](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=1872s) Switching from push to pull
- [47:37](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=2857s) Why scanning every metric every minute fails
- [58:28](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=3508s) Multi-dimensional metrics and pre-aggregates
- [64:39](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=3879s) Scaling stream processing
- [91:59](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=5519s) Interviewer feedback: single points of failure, queues, sharding
- [111:50](https://www.youtube.com/watch?v=SqrwjAmQXG8&t=6710s) The missing capacity math

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}), or
try the [rate limiter design]({{ '/guides/rate-limiter-system-design' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
