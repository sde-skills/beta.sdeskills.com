---
layout: page
title: "Design an Airline Reservation System: System Design Interview Guide"
description: A step-by-step flight booking system design for interviews, covering requirements, estimation, search, seat holds, double booking, payments and sharding, with tested SQL and two free SDE Skills mock interview recordings.
background: '/img/bg-presenters.jpg'
permalink: /guides/airline-reservation-system-design
---
{% include join-cta.html %}

{% include top-video.html id="GATcy7P1LGE" start=5572 title="Design an Airline Reservation System: System Design Interview Guide" %}

"Design an airline reservation system" (or a flight booking system) is a popular system design interview
question. It looks like a simple website: search flights, pick a seat, pay. The hard part is that two people
must never get the same seat, while search stays fast for everyone else. This guide follows the order that
works in an interview, with links into two recorded SDE Skills mock interviews.

## 1. Ask which system you are building

The first question decides the whole design: **is this one airline's own booking site, or an aggregator**
that searches many airlines?

- **One airline:** you own the flight and seat data. Seat locking and double booking are your problem.
  ([session clip at 2:21](https://www.youtube.com/watch?v=GATcy7P1LGE&t=141s))
- **Aggregator:** each airline owns its data and exposes an API. Your problems are fan-out, slow partner
  APIs and stale data. ([session clip at 2:21](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=141s))

Most of this guide covers the single-airline version. Section 8 covers the aggregator.

Also ask what you can treat as done. In both mocks the interviewer said login and payments already exist as
APIs, and a third-party payment provider is fine.
([session clip at 3:06](https://www.youtube.com/watch?v=GATcy7P1LGE&t=186s))

## 2. Requirements

**Functional**

- Search flights by origin, destination and date.
- See available seats and pick one or more.
- Book and pay. Either all seats in a booking succeed, or none do.
- Cancel a booking.
- Later (optional): email or SMS confirmation, analytics, partner airlines, connecting flights.

**Non-functional**

- Highly available, low latency search. Users come from around the world.
- **No double booking.** A seat is sold once.
- Booking data must never be lost.

Write down what is out of scope (payments, login, hotels, cabs). One viewer pointed out this short list saves
arguments later. ([session clip at 80:35](https://www.youtube.com/watch?v=GATcy7P1LGE&t=4835s))

## 3. Estimate the scale, then use the numbers

The interviewer in the first mock gave these numbers on purpose:
([session clip at 7:37](https://www.youtube.com/watch?v=GATcy7P1LGE&t=457s))

| What | Given or math | Result |
|---|---|---|
| Searches per day | given | 100,000 |
| Searches per second | 100,000 / 86,400 | about 1 to 2 (plan for 10x peaks) |
| Bookings per day | given | 1,000 |
| Flights per day | given | 100, with 250 seats each |
| Seat rows per year | 100 x 250 x 365 | about 9 million |

The point of this table is not the math. It is what you do with it. The interviewer said later that he made the
data small so it would fit on one machine, and wanted to hear **why you would still use more than one**:
([session clip at 87:32](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5252s))

- **Durability.** Booking data is money. Replicate it so one disk failure loses nothing.
- **No single point of failure.** One server going down should not stop sales.
- **Request load, not just data size.** Small data with 100,000 requests a second still needs many servers.
  ([session clip at 89:03](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5343s))

Saying "the data fits on one box, so I start with one primary and replicas, and shard later" is a strong
answer for a new airline on a budget. See
[back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for the method.

## 4. High-level design

Draw this early. Feedback in both mocks said the same thing: get boxes on the board before deep dives.
([session clip at 59:55](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3595s))

1. **Client** (web first) talks to a **load balancer** over HTTPS.
2. **API gateway / app servers** handle auth checks and route requests. The load balancer only spreads traffic.
   ([session clip at 95:08](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5708s))
3. **Search service** reads flight and seat counts from read replicas and a cache.
4. **Booking service** holds seats, calls the payment service, and confirms bookings on the primary database.
5. **Payment service** wraps the third-party payment API.
6. **Message queue** carries "booking confirmed" and "booking cancelled" events to notifications, analytics
   and cache updates.

## 5. APIs

```
GET  /flights?from=BLR&to=DEL&date=2026-12-24        -> list of flights with fare and seats left
GET  /flights/{flight_id}/seats                       -> seat map with AVAILABLE / HELD / BOOKED
POST /holds    {"flight_id": "...", "seats": ["14C", "14D"]}   -> {"hold_id": "...", "expires_at": "..."}
POST /bookings {"hold_id": "...", "payment_token": "..."}      -> {"booking_id": "...", "status": "CONFIRMED"}
DELETE /bookings/{booking_id}                         -> cancel and release seats
```

Splitting **hold** from **book** is the key idea. It is what lets you show a "seats held for 10 minutes"
timer.

## 6. Data model

Several reviewers said the mock would have gone better with tables on the board, because the schema drives
the questions about locking and sharding.
([session clip at 74:29](https://www.youtube.com/watch?v=GATcy7P1LGE&t=4469s))

| Table | Key columns |
|---|---|
| `flights` | flight_id, flight_number, origin, destination, departs_at, arrives_at, aircraft_type |
| `seats` | flight_id, seat_no, class, fare, status (AVAILABLE, HELD, BOOKED), hold_id, hold_expires_at |
| `bookings` | booking_id, user_id, flight_id, seats, status (PENDING, CONFIRMED, CANCELLED), payment_ref |
| `users` | user_id, name, email, saved passengers |

A relational database is a good fit. The data is structured, and booking needs transactions.

## 7. Seat holds and double booking (the core of the question)

This is where interviewers push hardest, and it was the part reviewers called the "meaty piece" of the first
mock. ([session clip at 58:24](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3504s))

**Search can be stale, booking cannot.** Showing "3 seats left" when there are 2 is fine. Selling the same seat
twice is not. So the search path is available and eventually consistent. The booking path is strongly
consistent. ([session clip at 93:00](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5572s))

**Hold the seat with one conditional write.** No read-then-write. The database checks and updates in one
step, so only one request can win:

```sql
-- Hold a seat for 10 minutes. Succeeds only if the seat is free or its old hold expired.
UPDATE seats
SET status = 'HELD', hold_id = :hold_id, hold_expires_at = :now + 600
WHERE flight_id = :flight AND seat_no = :seat
  AND (status = 'AVAILABLE' OR (status = 'HELD' AND hold_expires_at < :now));
-- 1 row updated: you have the seat. 0 rows: someone else does.

-- After payment succeeds: confirm only if this hold is still yours and not expired.
UPDATE seats SET status = 'BOOKED'
WHERE flight_id = :flight AND seat_no = :seat
  AND status = 'HELD' AND hold_id = :hold_id AND hold_expires_at >= :now;
```

(Tested: 50 concurrent holds on one seat give exactly one winner, a new hold works after the old one expires,
and an expired hold cannot confirm.)

For a booking with several seats, hold them all **in one transaction**. If any seat fails, roll back. A family
of four should not end up with three seats. ([session clip at 64:28](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3868s))

**Know the words.** Reviewers noted the candidate mixed up isolation and consistency.
([session clip at 61:27](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3687s))

- **Isolation** is about two transactions on the same database not stepping on each other. Seat locking is
  an isolation problem.
- **Consistency** (in CAP terms) is about replicas agreeing. It matters once data is copied across machines.
- **Pessimistic locking** (`SELECT ... FOR UPDATE`) blocks others while you work. Simple, but slow if holds
  last minutes.
- **Optimistic locking** lets transactions run, then fails the loser at commit time, for example with a
  version column or the conditional update above.
  ([session clip at 63:43](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3823s))

**Releasing expired holds.** Because the hold has an expiry time, a seat frees itself even if the user closes
the tab. Add a small background job that resets old holds to AVAILABLE and updates the "seats left" count.
The mock's audience discussed this timer pattern and a status workflow of pending, confirmed and cancelled.
([session clip at 108:58](https://www.youtube.com/watch?v=GATcy7P1LGE&t=6538s))

**Payment.** Hold seats, then charge. If payment fails, release the hold. If payment succeeds but the confirm
write fails (the hold expired), refund automatically. Use an idempotency key on the payment call so a retry
never charges twice.

## 8. The aggregator version

In the second mock, the system searches about 2,000 airlines for 10,000 users a second.
([session clip at 7:41](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=461s))

- **Do not call every airline per search.** Keep a route table (airline, origin, destination, date) filled
  by a background job, and only call airlines that fly the route.
  ([session clip at 24:47](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=1487s))
- **Set timeouts on partner calls.** With 50 airline calls per search, a few will be slow. Return what you
  have, then fill in the rest. ([session clip at 92:23](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=5543s))
- **Decide how stale is OK.** An hourly job can miss a new route for an hour. Seat counts change fast, so cache
  them briefly, and do not trust a cached "2 seats left".
  ([session clip at 52:25](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=3145s))
- **Two-phase commit will not work** across a payment provider and an airline you do not own. Put a hold on
  the card, book with the airline, then capture the charge, or refund on failure.
  ([session clip at 22:26](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=1346s))

## 9. Search, caching and indexes

Search filters are structured: origin, destination, date, maybe class and price. A reviewer asked if a
full-text search engine was needed here. Usually not. A composite database index on (origin, destination,
date) plus read replicas and a cache handles it.
([session clip at 78:19](https://www.youtube.com/watch?v=GATcy7P1LGE&t=4699s))

Cache popular routes and seat counts with a short time to live. When a booking is confirmed or cancelled,
publish an event so the cache entry is updated or dropped.
([session clip at 97:25](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5845s))

## 10. Scaling and sharding

- **Replication scales reads, not writes.** Every write must reach every replica.
- **Sharding scales writes.** Pick a key so one request touches one shard.
  ([session clip at 98:58](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5938s))
- Shard `seats` and `bookings` by **flight_id**. All holds for a flight hit one shard, so the conditional
  update stays a single-shard transaction.
- Shard flight search data by **route (origin, destination)** so one search reads one shard.
  ([session clip at 99:45](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5985s))
- Users can be sharded by user_id. Use a lookup from booking_id to flight_id for "my trips".

## 11. Wrap up

Go back to the requirements and check each one off. Then mention what you would add with time: overbooking
rules, dynamic pricing, waitlists, connecting flights, notifications, and monitoring for failed payments and
expired holds.

## Watch the full mock interviews

**Design an airline reservation system: CAP, seat locking, replication vs sharding**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/GATcy7P1LGE" title="System Design Mock Interview - Design Airline Reservation System" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [2:21](https://www.youtube.com/watch?v=GATcy7P1LGE&t=141s) Single airline or aggregator?
- [7:37](https://www.youtube.com/watch?v=GATcy7P1LGE&t=457s) Traffic, bookings and flight counts
- [13:47](https://www.youtube.com/watch?v=GATcy7P1LGE&t=827s) Can it be both available and consistent?
- [25:17](https://www.youtube.com/watch?v=GATcy7P1LGE&t=1517s) High-level design for search
- [33:11](https://www.youtube.com/watch?v=GATcy7P1LGE&t=1991s) Booking flow and payment
- [53:00](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3180s) Two users booking the same seat
- [61:27](https://www.youtube.com/watch?v=GATcy7P1LGE&t=3687s) Feedback: isolation vs consistency, optimistic locking
- [87:32](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5252s) Interviewer: why distribute data that fits on one machine
- [93:00](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5572s) Search should be available, booking should be consistent
- [98:58](https://www.youtube.com/watch?v=GATcy7P1LGE&t=5938s) Replication scales reads, sharding scales writes
- [107:27](https://www.youtube.com/watch?v=GATcy7P1LGE&t=6447s) How "seat held for 5 minutes" timers work

**Design a flight aggregation service: partner APIs, caching and stale data**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/ueYS2E5rm6E" title="System Design Mock Interview - Design an Airline Aggregation Service" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [2:21](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=141s) The problem: search many airlines at once
- [20:09](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=1209s) Payment and booking must both succeed or both fail
- [24:47](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=1487s) Don't call 2,000 airlines per search
- [37:08](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=2228s) Sharding with consistent hashing
- [40:10](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=2410s) What to cache and when it expires
- [50:54](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=3054s) Slow and failing airline APIs
- [69:25](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=4165s) Feedback: adding a cache before knowing the problem
- [77:52](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=4672s) The four phases of a design interview
- [90:04](https://www.youtube.com/watch?v=ueYS2E5rm6E&t=5404s) Interviewer: staleness, two-phase commit, SQL vs NoSQL

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}), or
see [what system design interviewers look for]({{ '/guides/what-system-design-interviewers-look-for' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
