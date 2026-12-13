---
layout: page
title: "Design a Hospital Bed Booking System: System Design Interview Guide"
description: "A step-by-step hospital bed booking system design for interviews: availability search, holds with expiry, double booking and consistency, with tested Python."
background: '/img/bg-presenters.jpg'
permalink: /guides/hospital-bed-booking-system-design
---
{% include join-cta.html %}

{% include top-video.html id="T8cxY1slBBI" start=1427 title="Design a Hospital Bed Booking System: System Design Interview Guide" %}

"Design a hospital bed booking platform" is a booking question in disguise. A hospital has branches, wards
and beds, and people want to reserve one. It looks small. The hard part is not traffic, it is correctness:
two people must never get the same bed for the same night, and a half-finished booking must not lock a bed
forever. This guide follows a recorded SDE Skills mock interview, with links to the key moments, including
the audience feedback that pointed out what was missing.

## 1. Clarify the scope

The interviewer asked for a platform to book and reserve hospital beds.
([session clip at 0:37](https://www.youtube.com/watch?v=T8cxY1slBBI&t=37s))
The candidate asked good questions early, and the answers shaped everything after:

- **One hospital, several branches.** Searching for a hospital really means picking a branch.
  ([session clip at 2:24](https://www.youtube.com/watch?v=T8cxY1slBBI&t=144s))
- **One bed tier** for simplicity, and the same price at every branch.
  ([session clip at 1:46](https://www.youtube.com/watch?v=T8cxY1slBBI&t=106s))
- **Payments go through a third party.** You call it, you do not build it.
  ([session clip at 3:17](https://www.youtube.com/watch?v=T8cxY1slBBI&t=197s))

One more question is worth asking, and the audience raised it after the mock: **who actually books?** In
many hospitals a patient does not book a bed from a phone. Staff at a check-in desk do it.
([session clip at 58:48](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3528s))
That changes the load, the clients, and even where the servers live. Ask it in the first five minutes.

## 2. Users and roles

Name the roles up front so the API and permissions follow from them:

| Role | What they do |
|---|---|
| Patient or family member | Search branches, hold a bed, pay, cancel |
| Front desk staff | Book on behalf of a patient, check in, check out, extend a stay |
| Ward or bed manager | Mark beds out of service for cleaning or repair |
| Admin | Add branches, wards and beds, set prices |

The session treated the client as a web or mobile app using one set of APIs.
([session clip at 26:19](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1579s))
Later, the discussion concluded that the real user is often a receptionist, which means far fewer clients.
([session clip at 62:37](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3757s))
A good design supports both.

## 3. Requirements

**Functional**

- Search branches and see available beds for a date range.
- Reserve a bed, pay, and get a booking id. Cancel a booking.
  ([session clip at 11:34](https://www.youtube.com/watch?v=T8cxY1slBBI&t=694s))
- Extend a stay. The candidate noticed that hospital stays often have no known end date, because the
  doctor decides. ([session clip at 9:49](https://www.youtube.com/watch?v=T8cxY1slBBI&t=589s))
- Notify the patient when a booking is confirmed, about to expire, or cancelled.

**Non-functional**

- **Consistency first.** A bed is never given to two people. The candidate chose CP from the CAP theorem.
  ([session clip at 6:00](https://www.youtube.com/watch?v=T8cxY1slBBI&t=360s))
- **Little downtime and horizontally scalable.**
  ([session clip at 7:03](https://www.youtube.com/watch?v=T8cxY1slBBI&t=423s))
- **Modest scale.** The candidate assumed about **1,000 transactions per minute**, and the interviewer said
  even that was high for a hospital. ([session clip at 17:18](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1038s))
  Latency target: under 100 ms. ([session clip at 17:51](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1071s))
- **Privacy.** Booking records sit next to patient data. One reviewer suggested saying that health privacy
  rules apply and calling them out of scope, so the interviewer knows you know.
  ([session clip at 49:28](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2968s))

## 4. Estimate the scale

The first row follows the session. The rest is our own worked example, not figures from the video.

| What | Math | Result |
|---|---|---|
| Bookings per second (session) | 1,000 per minute / 60 | about 17 |
| Beds (worked example) | 3 branches x 500 beds | 1,500 |
| Bed-days per year (worked example) | 1,500 x 365 | about 550,000 rows |
| Search reads (worked example) | 10 searches per booking | about 170 per second |

Every number here is small. One server and one database could handle it. That is the point the audience
made in feedback: ask how many reads and writes to expect **before** adding load balancers and caches.
([session clip at 36:49](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2209s))
The scaling risk is not volume, it is **contention**: many people wanting the last bed at once. See
[back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for the
method.

## 5. APIs

```
GET    /branches/{id}/availability?from=2026-12-14&to=2026-12-17&ward_type=general
                                         -> [{"ward_id": "...", "free_beds": 4, "price": ...}]
POST   /holds        {"branch_id": "...", "ward_id": "...", "from": "...", "to": "...",
                      "idempotency_key": "..."}       -> {"hold_id": "...", "bed_id": "...", "expires_at": "..."}
POST   /holds/{id}/confirm   {"payment_token": "..."} -> {"booking_id": "...", "status": "CONFIRMED"}
POST   /bookings/{id}/extend {"to": "..."}
DELETE /bookings/{id}                                 -> {"status": "CANCELLED"}
```

The session's reserve API took a hospital id, a bed number and a date range.
([session clip at 9:14](https://www.youtube.com/watch?v=T8cxY1slBBI&t=554s))
It returned a **reservation id**, which the cancel call uses.
([session clip at 11:50](https://www.youtube.com/watch?v=T8cxY1slBBI&t=710s))
Two changes help. Let the client pick a **ward and date range**, and let the server pick the exact bed, so
users do not fight over bed numbers. And add an **idempotency key**, so a retried request after a timeout
does not create a second hold. One reviewer also suggested showing the JSON body of the reserve call.
([session clip at 47:25](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2845s))

## 6. Data model

The candidate used three tables: hospitals (with a branch id), beds (with a hospital id and a price), and
reservations (with the bed, dates and metadata).
([session clip at 14:38](https://www.youtube.com/watch?v=T8cxY1slBBI&t=878s))
A slightly fuller version:

| Table | Key columns |
|---|---|
| `branches` | branch_id, name, city, timezone |
| `wards` | ward_id, branch_id, type (general, ICU, maternity), price_per_day |
| `beds` | bed_id, ward_id, label, status (ACTIVE, CLEANING, OUT_OF_SERVICE) |
| `bookings` | booking_id, bed_id, patient_ref, start_date, end_date, state (HELD, CONFIRMED, CANCELLED, EXPIRED), hold_expires_at, idempotency_key |

Keep `patient_ref` as an id into a separate, access-controlled patient service. The booking system should
not copy medical details. One reviewer noted that patient and payment tables were left out; mention them,
then keep them out of the core path.
([session clip at 47:01](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2821s))

**Use a relational database.** The candidate chose one because it gives transactions and the data is small.
([session clip at 13:35](https://www.youtube.com/watch?v=T8cxY1slBBI&t=815s))
([session clip at 13:52](https://www.youtube.com/watch?v=T8cxY1slBBI&t=832s))
Index `bookings` by `(bed_id, start_date)`.

## 7. Availability search

"Is bed B free from the 14th to the 17th?" is an **interval overlap** check. Treat dates as half-open
ranges, `[start, end)`, so a patient who leaves on the 17th frees the bed for someone arriving the 17th.
Two ranges overlap when `start_a < end_b and start_b < end_a`.

A bed is busy if any booking on it overlaps and is either **confirmed** or **held and not yet expired**:

```sql
SELECT b.bed_id FROM beds b
WHERE b.ward_id = :ward AND b.status = 'ACTIVE'
  AND NOT EXISTS (
    SELECT 1 FROM bookings k
    WHERE k.bed_id = b.bed_id
      AND k.start_date < :to AND :from < k.end_date
      AND (k.state = 'CONFIRMED' OR (k.state = 'HELD' AND k.hold_expires_at > now())))
LIMIT 1;
```

For open-ended stays, store a planned end date and extend it, rather than a null end that blocks the bed
forever.

## 8. Preventing double booking

The interviewer's key question: there is one bed left, and two people try to book it at the same moment.
What happens? ([session clip at 28:48](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1728s))
The candidate answered that the database transaction would **lock the row**, so only one wins.
([session clip at 29:10](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1750s))
The interviewer pushed again: two people click at the same time.
([session clip at 29:30](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1770s))
In the feedback, the interviewer explained that repeating a question means there is more to say.
([session clip at 53:21](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3201s))

"The database handles it" is only true if you say **how**. A plain read, then write, is a race: both
requests read "free", both insert. Three standard fixes:

1. **Lock, then check.** In one transaction, `SELECT ... FROM beds WHERE bed_id = :id FOR UPDATE`, run the
   overlap query, then insert. The second request waits for the lock, then sees the first booking.
2. **Let the database reject overlaps.** Some databases support an exclusion constraint on
   `(bed_id, date range)`. Or store one row per bed per night with a unique key on `(bed_id, night)`. A
   second insert for the same night fails, no matter how the requests interleave.
3. **Optimistic version check.** Keep a version number on the bed, and update with
   `WHERE version = :seen`. If zero rows change, someone else won; retry with another bed.

Also block duplicates from the same person. An audience member suggested disabling the button while the
request is in flight. ([session clip at 54:53](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3293s))
That helps, but the idempotency key is what makes it safe on the server.

## 9. Holds with expiry

The candidate's strongest idea was a **two-step booking**: a **soft reserve** that holds the bed for about
**10 minutes**, then payment, then a **hard reserve**.
([session clip at 24:16](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1456s))
([session clip at 24:57](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1497s))
If payment does not succeed in time, the hold is dropped and the bed is free again.
([session clip at 33:21](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2001s))

In the data model, a hold is just a booking row in state `HELD` with `hold_expires_at`. You do not need a
timer to free it: every availability check ignores expired holds, and a cleanup job marks them `EXPIRED`
later. The code below shows the rules. It keeps bookings in memory; in a real system the same checks run
inside one database transaction with a lock.

```python
import itertools


class BedLedger:
    """Bookings for one ward. A hold blocks a bed until it expires or is confirmed."""

    def __init__(self, hold_seconds=600):
        self.hold_seconds = hold_seconds
        self.bookings = {}                 # booking_id -> dict(bed, start, end, state, expires)
        self.ids = itertools.count(1)

    def _blocks(self, b, now):
        """A booking blocks its bed if confirmed, or held and not yet expired."""
        return b["state"] == "CONFIRMED" or (b["state"] == "HELD" and b["expires"] > now)

    def is_free(self, bed, start, end, now):
        """Days are [start, end): checking out on day 5 frees the bed for day 5."""
        return not any(
            b["bed"] == bed and self._blocks(b, now)
            and b["start"] < end and start < b["end"]      # the two ranges overlap
            for b in self.bookings.values()
        )

    def hold(self, bed, start, end, now):
        """Returns a booking id, or None if the bed is taken for any of those days."""
        if start >= end or not self.is_free(bed, start, end, now):
            return None
        booking_id = next(self.ids)
        self.bookings[booking_id] = {"bed": bed, "start": start, "end": end,
                                     "state": "HELD", "expires": now + self.hold_seconds}
        return booking_id

    def confirm(self, booking_id, now):
        """Turn a live hold into a booking. Fails if the hold already expired."""
        b = self.bookings.get(booking_id)
        if b is None or b["state"] != "HELD" or b["expires"] <= now:
            return False
        b["state"] = "CONFIRMED"
        return True

    def cancel(self, booking_id):
        b = self.bookings.get(booking_id)
        if b is None or b["state"] == "CANCELLED":
            return False
        b["state"] = "CANCELLED"
        return True
```

(Tested: 3,000 random runs of holds, confirms and cancels matched a simple day-by-day model, and no two
live bookings on a bed ever overlapped. Example: a hold on bed B1 for days 3 to 6 blocks a request for days
5 to 7, allows days 6 to 8, and a confirm 700 seconds later fails because the 600-second hold expired.)

**Does a hold fit a hospital?** An audience member argued it may not: if payment fails, a hospital keeps
the bed and retries the payment or bills later, rather than giving the bed away.
([session clip at 82:09](https://www.youtube.com/watch?v=T8cxY1slBBI&t=4929s))
Both are valid. Raise the trade-off: holds suit self-service booking, while staff bookings can confirm
right away and track unpaid accounts separately.

**Fairness under contention.** If three people want the last bed, the audience suggested a queue in front
of the reserve step, so requests are served first come, first served instead of by who clicked fastest.
([session clip at 75:27](https://www.youtube.com/watch?v=T8cxY1slBBI&t=4527s))
The interviewer had another angle in mind: a queue lets you allocate by **medical priority**, not just
arrival time. ([session clip at 54:02](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3242s))

## 10. Consistency vs availability

Split the system in two. **Booking writes must be consistent**: if the primary database is down, refuse
new bookings rather than risk giving a bed twice. **Search reads can be slightly stale**: showing "4 free
beds" when there are 3 is fine, because the booking step checks again under a lock. The audience reached
the same split: reservations in a relational database, availability and caches in something faster.
([session clip at 79:28](https://www.youtube.com/watch?v=T8cxY1slBBI&t=4768s))

During the open discussion, participants agreed that the requirement leaned toward consistency over
availability. ([session clip at 57:45](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3465s))

## 11. High-level design

1. **Clients** (patient app, front desk app) call a **load balancer** in front of stateless **app servers**.
   ([session clip at 20:02](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1202s))
2. **Booking service** runs holds, confirms and cancels in database transactions.
3. **Payment service** calls the third-party processor and returns a token used to confirm.
4. **Relational database**: one primary for writes, replicas for reads.
   ([session clip at 30:52](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1852s))
5. **Cache** for availability reads. ([session clip at 22:57](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1377s))
6. **Message queue** for side effects. The candidate used one for cancellations: free the bed, publish an
   event, and let a refund service handle the money.
   ([session clip at 25:44](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1544s))
7. **Notification service**, fed by the same events. The candidate named this as a missing piece in the
   self-assessment. ([session clip at 35:55](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2155s))

One reviewer warned that naming a heavy streaming platform invites questions about its internals; a simple
queue is enough at this scale. ([session clip at 44:36](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2676s))

## 12. Notifications

Send notifications **after** the transaction commits, from events, never inside the booking transaction. A
slow email provider must not hold a database lock. Use the booking id as an idempotency key so a retried
event does not send two texts. Typical events: hold created (with expiry time), booking confirmed, hold
about to expire, cancelled, refund issued. Keep messages generic and leave medical details out of them.

## 13. Scaling and caching availability

- **Stateless app servers** scale out behind the load balancer.
- **Cache availability counts per ward and date**, with a short time to live, and delete the entry when a
  booking changes. Reviewers asked how the cache stays correct with a consistency requirement.
  ([session clip at 41:02](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2462s))
  The answer: the cache is only for browsing. The booking step always checks the primary database.
- **Replica lag** has the same answer. Read search results from replicas, but run holds and confirms on the
  primary. ([session clip at 41:24](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2484s))
- **Shard by branch** if you ever need to. A booking never spans branches, so each branch's beds can live
  together. The candidate's layer in front of the database was meant for exactly this kind of future
  partitioning. ([session clip at 32:14](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1934s))

## 14. Failure handling

- **App server dies mid-request.** The client gets an error and retries with the same idempotency key, so
  no duplicate hold is made. ([session clip at 31:29](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1889s))
- **Database primary fails.** Fail over to a replica. Bookings pause briefly; that is the cost of choosing
  consistency. ([session clip at 31:05](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1865s))
- **A whole data center fails.** The candidate proposed app servers in two data centers, each with its own
  load balancer. ([session clip at 27:28](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1648s))
- **Payment times out.** Ask the processor for the result using the same payment key before retrying. If
  payment succeeded after the hold expired, either re-hold the bed or refund automatically.
- **The hospital loses its internet link.** The audience debated keeping a local server at each branch so
  admissions still work. ([session clip at 63:32](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3812s))
  This is a real trade-off for hospitals; mention it.

## 15. Monitoring

The candidate suggested tracking queries per second and using it to add or remove servers and power
dashboards. ([session clip at 28:08](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1688s))
Also track: hold-to-confirm rate, holds expired, failed confirms due to conflicts, booking latency, payment
errors, replica lag, and free beds per ward. Alert when a ward reaches zero free beds, since that is a
signal for staff, not just engineers.

## 16. Wrap up, and lessons from the feedback

Walk one booking end to end: search, hold, pay, confirm, notify. Then mention what you skipped: security
and access control (call it out of scope unless asked), bed transfers, and billing.
([session clip at 81:02](https://www.youtube.com/watch?v=T8cxY1slBBI&t=4862s))

The interviewer's main feedback was about **listening**. The candidate followed a fixed plan, and when the
interviewer asked a question, asked to finish first. That used up the time the interviewer wanted for
caching and replication. ([session clip at 51:15](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3075s))
The audience agreed: give a one-line answer right away, then continue.
([session clip at 45:23](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2723s))

## Watch the full mock interview

**Design a hospital bed booking platform: holds, double booking and consistency**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/T8cxY1slBBI" title="System Design Mock Interview - Design a Hospital Bed Booking platform" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [0:37](https://www.youtube.com/watch?v=T8cxY1slBBI&t=37s) The question: a hospital bed booking platform
- [6:00](https://www.youtube.com/watch?v=T8cxY1slBBI&t=360s) Consistency first
- [13:35](https://www.youtube.com/watch?v=T8cxY1slBBI&t=815s) Why a relational database
- [24:16](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1456s) Soft reserve for 10 minutes, then pay
- [28:48](https://www.youtube.com/watch?v=T8cxY1slBBI&t=1728s) Two people, one bed
- [36:49](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2209s) Ask about reads and writes first
- [41:02](https://www.youtube.com/watch?v=T8cxY1slBBI&t=2462s) Caches, replicas and stale data
- [51:15](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3075s) Interviewer feedback
- [58:48](https://www.youtube.com/watch?v=T8cxY1slBBI&t=3528s) What if only staff can book?
- [75:27](https://www.youtube.com/watch?v=T8cxY1slBBI&t=4527s) A queue for fairness

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}), or
try the [airline reservation design]({{ '/guides/airline-reservation-system-design' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
