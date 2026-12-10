---
layout: page
title: "Design a Distributed Job Scheduler: System Design Interview Guide"
description: A step-by-step job scheduler system design for interviews, covering polling for due jobs, queues, retries, idempotency and leader election, with tested Python.
background: '/img/bg-presenters.jpg'
permalink: /guides/job-scheduler-system-design
---
{% include join-cta.html %}

{% include top-video.html id="Zs4O-Oo5aTc" start=1988 title="Design a Distributed Job Scheduler: System Design Interview Guide" %}

"Design a job scheduler" (or "design a task scheduler") is a common system design interview question. Users
hand you a script and a schedule, such as "every weekday at 8 AM", and your system runs it on time, on some
machine. The hard parts are finding due jobs without scanning everything, running each job once even when
machines die, and keeping the scheduler from becoming a single point of failure. This guide follows the
order that works in an interview, with links into two recorded SDE Skills sessions: a group design session
and a mock interview.

## 1. Pin down what a "job" is

The group session started with "design a cron job", then renamed it to a **job scheduler**: you give it
your code, a script or an API call, and it runs it on your schedule.
([session clip at 4:42](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=282s))
To keep it concrete, the group settled on **a bash script that takes a few minutes or more to run**.
([session clip at 7:51](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=471s))

The mock interview shows what happens when this step goes badly. The candidate assumed users pick from tasks
that already exist. The interviewer had to restate that users **submit new tasks**, and the system runs
them at the given time, once or on repeat.
([session clip at 3:52](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=232s))
In the feedback, the interviewer named this as the main thing an interviewer would not like.
([session clip at 57:34](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3454s))

## 2. Requirements

**Functional**

- Submit a job: a script, a schedule, a timeout and a retry limit.
- One-time or recurring schedules, from "every five minutes" to "Monday to Friday, every five minutes".
  ([session clip at 13:45](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=825s))
- Pause, edit and delete jobs, such as "stop this task from next week".
  ([session clip at 6:44](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=404s))
- Each run happens on **one machine**.
  ([session clip at 21:40](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1300s))
- A job that does not finish within its timeout counts as failed and is retried, about **three times**.
  ([session clip at 19:39](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1179s))
- Users can see each run's status and get told about failures.

**Non-functional**

- **Small delays are fine, lost jobs are not.** When many jobs fire at once, a delay of a minute or two is
  acceptable. ([session clip at 15:22](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=922s))
- **Always accept new jobs.** Running a few seconds late is fine, but submitting a job should always work.
  ([session clip at 9:03](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=543s))
- **No single point of failure** in the scheduler.
- Scale: the group session used **0.1 new jobs per second** and an **average run of one hour**.
  ([session clip at 22:07](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1327s))
  The mock used **100 to 1,000 requests per minute**.
  ([session clip at 5:55](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=355s))

## 3. Estimate the scale

The key number is **how many jobs run at the same time**: start rate times average run time. The group
session did this math and landed on about **360 machines**.
([session clip at 25:20](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1520s))
The first row follows the session. The rest is our own worked example, not figures from the videos.

| What | Math | Result |
|---|---|---|
| Concurrent runs (group session) | 0.1 per second x 3,600 seconds | about 360 |
| Starts per second (mock, high end) | 1,000 per minute / 60 | about 17 |
| Concurrent runs (mock, high end) | 17 x 3,600 seconds | about 60,000 |
| Run history rows per day | 17 x 86,400 | about 1.4 million |

Picking 17 due jobs a second is easy. The expensive part is **running** them, so the worker fleet must
scale on its own. Use the average for timeouts too: the interviewer pointed out that a job running 24 hours
when the average is one is probably stuck.
([session clip at 58:29](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3509s))
See [back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for
the method.

## 4. APIs

```
POST   /jobs       {"name": "nightly-cleanup", "script_url": "...", "schedule": "*/5 * * * 1-5",
                    "timeout_sec": 3600, "max_retries": 3, "notify": "team@example.com"} -> {"job_id": "j_123"}
PATCH  /jobs/{id}  {"schedule": "...", "status": "PAUSED"}
DELETE /jobs/{id}
GET    /jobs/{id}/runs?from=...&to=...    -> runs with status
```

The group session listed add, remove, edit and suspend.
([session clip at 30:18](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1818s))
In the mock, the interviewer pointed out that the **system** should generate the job id, not the user.
([session clip at 15:12](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=912s))
Return it so the user can pause or delete the job later, and take a contact for failure notices, much like
cron's mail-to setting. ([session clip at 105:03](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6303s))

## 5. The data model: split schedules from runs

The group session's table had a job id, the script, the frequency, a status (ready or suspended) and the
user id. ([session clip at 31:35](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1895s))
After the mock, an audience member suggested a cleaner shape: one table for **what and when**, another for
**each run**. ([session clip at 111:26](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6686s))
That also fixes a gap the interviewer called out: there was nowhere to keep the retry count.
([session clip at 61:43](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3703s))

| Table | Key columns |
|---|---|
| `jobs` | job_id, owner, script_url, schedule, timezone, timeout_sec, max_retries, status, **next_run_time** |
| `runs` | (job_id, scheduled_time), attempt, worker_id, state, started_at, ended_at, log_url |

**Index `next_run_time`** for active jobs, because the scheduler's main question is "what is due now?". And
key each run by `(job_id, scheduled_time)`. That pair is unique per run, which you will use for
deduplication later.

## 6. Finding due jobs: store next_run_time and poll

The group session's first idea was to compare each job's frequency with its last run time. Someone asked:
does that mean hitting the database every second?
([session clip at 76:07](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4567s))
The better idea from the same session: when the scheduler fires a job, it **computes the next fire time and
saves only that**. ([session clip at 77:09](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4629s))
"What is due?" becomes a cheap indexed query:

```sql
SELECT job_id, next_run_time FROM jobs
WHERE status = 'ACTIVE' AND next_run_time <= now() + interval '1 minute'
ORDER BY next_run_time LIMIT 500;
```

**Look ahead in small windows.** The session proposed polling once a minute, taking everything due in the
next 60 seconds, and sending each to the queue with a **delivery delay**, so a job due in 30 seconds shows up
in 30 seconds. ([session clip at 80:59](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4859s))
In the mock's discussion, the same pattern came up with a longer window, plus a key benefit: if the queue is
lost, rebuild it from the database.
([session clip at 107:22](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6442s))

**Do not expand a recurring job far ahead.** The interviewer asked whether a daily job for a year means 365
tasks up front. ([session clip at 39:18](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=2358s))
Keep **one pending occurrence per job**. Short windows make pausing easy too: the next poll sees the job is
paused. ([session clip at 102:32](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6152s))
For anything already queued, put only a **reference** to the job in the message, so the worker reads its
latest state before running. ([session clip at 113:33](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6813s))

### Computing the next run with a min-heap

Inside one scheduler process, a **min-heap keyed by next run time** keeps the earliest job on top. The mock
candidate described the same idea: tasks kept sorted by run time.
([session clip at 41:37](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=2497s))
The code computes the next run for a schedule like cron's `*/N` minutes on chosen weekdays, and yields due
runs in order.

```python
import heapq
from datetime import datetime, timedelta


def next_run(after, every, days=range(7)):
    """First time strictly after `after` whose minute is a multiple of `every`
    (1 to 60), on an allowed weekday (Monday is 0). Like cron's */every."""
    t = after.replace(second=0, microsecond=0) + timedelta(minutes=1)
    for _ in range(24 * 8):                       # look at most 8 days ahead
        if t.weekday() in days:
            m = -(-t.minute // every) * every     # round the minute up
            if m < 60:
                return t.replace(minute=m)
        t = t.replace(minute=0) + timedelta(hours=1)
    raise ValueError("schedule never matches")


def due_runs(jobs, start, end):
    """jobs: {job_id: (every, days)}. Yields (run_time, job_id) in time order."""
    heap = [(next_run(start, *spec), job_id) for job_id, spec in jobs.items()]
    heapq.heapify(heap)                           # earliest next run on top
    while heap and heap[0][0] <= end:
        due, job_id = heapq.heappop(heap)
        yield due, job_id                         # real system: enqueue (job_id, due)
        heapq.heappush(heap, (next_run(due, *jobs[job_id]), job_id))
```

(Tested: `next_run` matched a minute-by-minute brute force on 20,000 random cases, and `due_runs` matched a
brute-force listing on 300 random job sets. Example: from Friday 2026-12-11 at 23:50, a 15-minute daily job
fires Saturday at 00:00, 00:15 and 00:30, while a 30-minute weekday job next fires Monday at 00:00.)

The next run is computed from the **scheduled** time, not the wall clock, so runs do not drift. If the
scheduler was down, decide on purpose whether to run missed occurrences or skip ahead. Most systems skip, or
run only the latest one, to avoid a burst.

## 7. High-level design

1. **API service** stores jobs and computes the first `next_run_time`.
2. **Scheduler** polls for due jobs, writes a `runs` row, sends a message to the **queue**, and moves
   `next_run_time` forward.
3. **Queue** buffers work. In the group session, worker machines pull from it.
   ([session clip at 33:37](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2017s))
4. **Workers** run the script with a timeout and report the result.
5. **Run history and notifications.** Results feed metrics and dashboards
   ([session clip at 36:01](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2161s)), and a notification
   service tells users about failures.

The pattern to name: **separate scheduling from execution**. The scheduler decides *when*. Workers just run
what they are given. ([session clip at 110:57](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6657s))
If jobs need different machines, such as streaming versus batch work, use a queue per worker pool.
([session clip at 32:08](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=1928s))

## 8. Workers, timeouts and the failure workflow

The group session called this the most important part: what if a job fails, or a worker dies?
([session clip at 38:12](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2292s))

**Visibility timeout.** When a worker takes a message, the queue hides it for about the job's timeout. If
the worker finishes, it deletes the message. If the worker dies, the message reappears for another worker.
([session clip at 37:31](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2251s))
The queue counts deliveries, and after the limit moves the message to a **dead-letter queue** for people to
look at. ([session clip at 47:00](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2820s))

**Long jobs.** If a healthy job runs past the timeout, the message reappears and a second worker starts the
same job. ([session clip at 49:28](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2968s))
The session chose a hard rule: at the timeout, kill and retry. A softer option was raised too: a job still
working near the limit **extends its visibility timeout**.
([session clip at 58:54](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=3534s))
That is a **heartbeat**, the standard fix: workers renew a lease every minute or so, and only an expired
lease means the worker is gone.

**Overlapping runs.** If an hourly run is slow, should the next one start? The session suggested a flag so a
job does not start while its last run is still going.
([session clip at 71:31](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4291s))
Make it a per-job setting: allow, skip or wait.

## 9. At-least-once delivery and idempotency

A worker can finish a job and die before reporting success. The queue sees no acknowledgment and hands the
job to someone else. ([session clip at 40:36](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2436s))
So the honest guarantee is **at least once**.

The group's answer: jobs should be **idempotent**, so running one twice gives the same result as once, and
that is mostly the job owner's duty.
([session clip at 41:56](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2516s))
The mock's audience agreed: ask whether jobs are idempotent. A cleanup script can safely run twice. A job
that sends text messages cannot.
([session clip at 78:16](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=4696s))

The scheduler can still help. Pass the run id `(job_id, scheduled_time)` to the job so it can skip work it
already did. And before starting, the worker does a **conditional update** on the run row, from QUEUED to
RUNNING. If another worker already holds it, drop the duplicate.

## 10. Retries with backoff

Do not retry instantly. The group session suggested waiting longer each time, such as 10 seconds, then 30.
([session clip at 55:44](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=3344s))
The standard form is **exponential backoff with jitter**: wait about base x 2^attempt plus a random amount,
up to a cap, so failed jobs do not all retry at once. Treat failures differently:

- **Worker or network failure:** always retry. It is not the job's fault.
- **Job exited with an error:** retry only if the owner allows it. One mock comment suggested letting users
  pick the retry strategy per job. ([session clip at 81:24](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=4884s))
- **Timeout:** kill, count an attempt, and after the limit, dead-letter and notify.

## 11. Avoiding double scheduling

One scheduler is a single point of failure: even monthly patching would stop every job.
([session clip at 34:15](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2055s))
The group then asked about multiple schedulers reading the same table, and warned that their clocks may not
agree. ([session clip at 68:47](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4127s))
Three standard options:

1. **One leader with a lease.** Schedulers compete for a lease in a coordination service, and only the holder
   polls. If it dies, the lease expires and a standby takes over. In the mock, the interviewer questioned a
   master and slave design for a service that should scale, since every restart means another election.
   ([session clip at 59:50](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3590s))
2. **Many schedulers, row claims.** Each one runs the due-jobs query with `FOR UPDATE SKIP LOCKED`, or claims
   with compare-and-set: `UPDATE jobs SET next_run_time = :next WHERE job_id = :id AND next_run_time = :due`.
   Only one update succeeds.
3. **Partition the jobs.** Hash job ids to schedulers, and let a coordinator move partitions when one dies.

In every option, a unique constraint on `(job_id, scheduled_time)` in `runs` is the last line of defense:
a second insert for the same run fails.

## 12. Scaling and monitoring

- **Scale workers on queue depth.** The group session described a component that watches the queue and adds
  or removes workers. ([session clip at 62:41](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=3761s))
- **Hot minutes.** Many jobs are set for the top of the hour or midnight. Let the queue absorb the spike.
- **The database.** Shard `jobs` by job id if needed, and move old `runs` rows to cheaper storage.

**Monitor the scheduler itself.** Who notices if it stops? One audience member described a monitor that
watches the poller and pages on-call.
([session clip at 94:57](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=5697s))
Track **scheduling lag** (now minus the oldest overdue `next_run_time`), queue depth, success and failure
rates, retries and dead-letter count. The mock's feedback noted that candidates should touch on testing and
monitoring at the end. ([session clip at 53:45](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3225s))

## 13. Wrap up

Walk one job end to end: submit, poll, queue, run, retry, report. Then map each requirement back to a
component, as one reviewer advised.
([session clip at 55:17](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3317s))
Mention what you skipped: job dependencies, priorities, per-job resource limits, time zones and daylight
saving time.

## Watch the full sessions

**Group session: design a job scheduler**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/Zs4O-Oo5aTc" title="System Design Session - Design a Job Scheduler" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [22:07](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=1327s) Scale: 0.1 jobs per second, one-hour runs
- [33:37](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2017s) Scheduler, queue and workers
- [37:31](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2251s) Visibility timeout and three retries
- [40:36](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2436s) The job finished but the worker died
- [49:28](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=2968s) Jobs that run past the timeout
- [77:09](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4629s) Store only the next fire time
- [80:59](https://www.youtube.com/watch?v=Zs4O-Oo5aTc&t=4859s) Poll once a minute, enqueue with a delay

**Mock interview: design a task scheduler**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/LvtHvJAiO-M" title="SDE Skills Mock Interview - Task Scheduler Design" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [3:52](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=232s) The question: run user tasks at a set time
- [39:18](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=2358s) Create 365 tasks up front?
- [57:34](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=3454s) Interviewer feedback
- [78:16](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=4696s) Are the jobs idempotent?
- [107:22](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6442s) Poll every minute, rebuild the queue from the database
- [111:26](https://www.youtube.com/watch?v=LvtHvJAiO-M&t=6686s) Separate task schedule from task execution

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}), or
try the [telemetry system design]({{ '/guides/telemetry-system-design' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
