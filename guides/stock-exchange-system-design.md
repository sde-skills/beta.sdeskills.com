---
layout: page
title: "Design a Stock Exchange: System Design Interview Guide"
description: A step-by-step stock exchange system design for interviews, covering limit orders, the order book, price-time priority, partial fills, fairness, durability and hot stocks, with tested Python matching code and a free SDE Skills mock interview recording.
background: '/img/bg-presenters.jpg'
permalink: /guides/stock-exchange-system-design
---
{% include join-cta.html %}

{% include top-video.html id="AOD2qPiMmH8" start=3879 title="Design a Stock Exchange: System Design Interview Guide" %}

"Design a stock exchange" is a hard system design interview question. Buyers and sellers send orders, and
the exchange matches them. It sounds like two queues. It is not. Every match must give the best price, in a
fair order, with nothing lost and nothing done twice. This guide follows a recorded SDE Skills mock
interview, including the parts that went wrong, with links to the key moments.

## 1. Clarify the order type first

The interviewer asked for a system where people can buy and sell stocks.
([session clip at 1:30](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=90s))
Then came the most important question: which **order type**?

- **Market order:** buy or sell now, at whatever price is available.
- **Limit order:** buy at this price **or lower**, or sell at this price **or higher**. If no one matches,
  the order waits. ([session clip at 55:35](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=3335s))

In the mock the two got mixed up, and the candidate designed for limit orders. Later the interviewer said
market orders would have been the simpler path.
([session clip at 69:11](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4151s))
Lesson: when a question uses domain words, repeat the definition back before you design. Limit orders are
the more complete answer, so this guide covers them. Market orders are a special case.

Also ask **who the clients are**. Exchanges serve brokers and trading firms, not people with phones. Checking
a person's account balance is mostly the broker's job.
([session clip at 70:42](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4242s))

## 2. Requirements

**Functional**

- Place a limit buy or sell order for a stock (a symbol), with a price and a quantity.
- **Partial fills:** a buy for 50 shares can fill 10 now and wait for the rest.
  ([session clip at 9:16](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=556s))
- Orders last for the trading day. Whatever is left expires at the close.
  ([session clip at 6:10](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=370s))
- Cancel an order. Tell clients when their orders fill.
- Listing new stocks is out of scope.

**Non-functional**

- **Strongly consistent.** A share is never sold twice.
  ([session clip at 6:55](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=415s))
- **Fair.** No client gets an edge from being bigger. Orders at the same price fill in the order they
  arrived. ([session clip at 7:42](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=462s))
- About **60,000 orders per second**, with low latency, across fewer than 1,000 symbols.
  ([session clip at 18:32](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=1112s))

## 3. Estimate the scale

The candidate used 60,000 orders a second and a 10-hour trading day.
([session clip at 38:32](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=2312s))
The first three rows follow the candidate's math. The rest is our own worked example.

| What | Math | Result |
|---|---|---|
| Orders per day | 60,000 x 3,600 x 10 | about 2.2 billion |
| Bytes per order row | customer, symbol, quantity, price at 4 bytes each | 16 bytes |
| Data per day | 2.2B x 16 bytes | about 35 GB |
| Per year (worked example) | about 250 trading days | about 9 TB |
| Average per symbol (worked example) | 60,000 / 1,000 | 60 orders a second |
| Hot symbol (worked example) | 100x average on news day | 6,000 orders a second |

Real rows also need an order id, a timestamp and a status, so plan for a few times more. The last two rows
matter most. Average load per symbol is small. The danger is **one hot stock**. More on that in section 8.
See [back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for
the method.

## 4. APIs

```
POST   /orders        {"client_order_id": "...", "symbol": "ABC", "side": "BUY",
                       "price": 101.25, "qty": 50}           -> {"order_id": "...", "status": "ACCEPTED"}
DELETE /orders/{id}                                          -> {"status": "CANCELLED", "qty_left": 40}
GET    /orders/{id}                                          -> status, filled qty, average price
stream /executions                                           -> fills as they happen
```

The mock used separate buy and sell calls with a symbol, quantity, price and customer id.
([session clip at 9:16](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=556s))
Add a **client_order_id**. Section 7 explains why.

## 5. The first design, and why it broke

The candidate put orders into a **buy queue and a sell queue per symbol**. A matcher polled both queues
every few seconds, took 50 orders from each and looked for pairs.
([session clip at 12:22](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=742s))
The interviewer asked how this gives the **best price** to both sides.
([session clip at 25:25](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=1525s))

The panel then found real problems.
([session clip at 65:24](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=3924s))

- **Missed matches.** The best seller may be order 51, which the matcher never looked at.
- **Too much work.** Comparing 50 buys with 50 sells is 2,500 checks, for every symbol, every second.
- **Broken fairness.** A partly filled order that goes back into a queue goes to the back and loses its
  place. ([session clip at 74:32](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4472s))
- **Delay.** Polling adds seconds to every trade.

One reviewer asked the key question: why poll at all? Keep the orders in a structure sorted for matching,
like **two heaps**. ([session clip at 67:39](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4059s))
The candidate agreed that a store of resting orders would have worked better than a queue.
([session clip at 71:28](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4288s))

## 6. The order book and price-time priority

Each symbol has an **order book**: the buy orders (bids) and sell orders (asks) that are waiting.
An audience member described the rule: sort by **best price first, then by arrival time**.
([session clip at 75:18](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4518s))
This is called **price-time priority**, and it is how fairness and best price live together.

- Bids: highest price on top. Asks: lowest price on top. Ties go to the older order.
- A new buy matches the top ask while the ask price is at or below the buy price. Then the next ask.
- Whatever is left of the new order rests in the book.
- The trade happens at the **resting** order's price, so the order that waited sets the price.

```python
import heapq
import itertools


class OrderBook:
    """Limit order book for one stock: best price first, then first come, first served."""

    def __init__(self):
        self.bids = []                 # (-price, seq, order_id): highest price on top
        self.asks = []                 # (price, seq, order_id): lowest price on top
        self.live = {}                 # order_id -> [side, price, qty_left]
        self.seen = set()              # every order_id ever accepted
        self.seq = itertools.count()   # arrival order, used to break price ties

    def submit(self, order_id, side, price, qty):
        """Match a new limit order. Returns trades as (buy_id, sell_id, price, qty)."""
        if order_id in self.seen:
            return []                  # a retry of an order we already have: do nothing
        self.seen.add(order_id)
        book = self.asks if side == "BUY" else self.bids
        trades = []
        while qty and book:
            _, _, rest_id = book[0]
            rest = self.live.get(rest_id)
            if rest is None:           # cancelled earlier, clean it up now
                heapq.heappop(book)
                continue
            rest_price = rest[1]
            if (side == "BUY" and rest_price > price) or (side == "SELL" and rest_price < price):
                break                  # best price on the other side doesn't cross
            fill = min(qty, rest[2])
            buy_id, sell_id = (order_id, rest_id) if side == "BUY" else (rest_id, order_id)
            trades.append((buy_id, sell_id, rest_price, fill))   # trade at the resting price
            qty -= fill
            rest[2] -= fill
            if rest[2] == 0:
                heapq.heappop(book)
                del self.live[rest_id]
        if qty:                        # what is left waits in the book
            self.live[order_id] = [side, price, qty]
            own = self.bids if side == "BUY" else self.asks
            heapq.heappush(own, (-price if side == "BUY" else price, next(self.seq), order_id))
        return trades

    def cancel(self, order_id):
        """Cancel what is left of an order. The heap entry is skipped later."""
        return self.live.pop(order_id, None) is not None
```

(Tested on 2,000 random order streams with partial fills, cancels and repeated order ids: every trade
matched a slow sort-everything version. Example: sells of 30 at 101, 20 at 100 and 10 at 100, then a buy
of 45 at 101, fills 20 at 100, 10 at 100, then 15 at 101.)

A partly filled order keeps its place, because only its quantity changes. Each match costs about
O(log n), not 2,500 comparisons. Use integer prices (cents or ticks) in a real system, never floats.

## 7. Durability, no lost orders, no double fills

The book lives in memory for speed. So what happens when the machine dies?
([session clip at 77:38](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4658s))
The audience raised the same worry about the queue design: a worker reads an order and dies, so the order
is either lost or processed twice. ([session clip at 48:42](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=2922s))
The candidate's fix was an **order id** checked before processing.
([session clip at 50:15](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=3015s))

A standard way to make this solid:

1. **Gateway** checks the order and gives it a sequence number. This is the official arrival order.
2. It appends the order to a durable, replicated **event log** before matching.
3. The **matching engine** for that symbol reads the log in order and updates the book. One thread per
   symbol, so there are no locks and no races.
4. Trades go back to the log. Downstream services read them: trade storage, fill notifications, market
   data and settlement.
5. A **standby engine** reads the same log and keeps an identical book. If the main one dies, the standby
   takes over. A new engine can rebuild any book by replaying the day's log.

The client_order_id from section 4 makes retries safe. If a broker times out and sends the same order
again, the engine sees the id and ignores it, as the `seen` set does in the code.

## 8. Fairness, balance checks and hot stocks

**Check money before the order enters.** A reviewer pointed out that checking the balance only at match
time wastes the matcher's time on orders that can never settle.
([session clip at 79:10](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4750s))
Do risk checks at the gateway.

**One fair door.** The interviewer's idea of fairness: everyone enters through one entry point, so no one
gains by connecting first or finding a side door. Throttle clients that abuse it.
([session clip at 92:05](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=5525s))

**Hot stocks.** What if a new listing gets huge demand?
([session clip at 88:20](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=5300s))
You cannot split one symbol's book across machines without breaking the order of arrival. Instead:

- Shard by symbol. Many quiet symbols share a machine.
- Give a hot symbol its own machine and core.
- Keep the matching step tiny. Notifications, storage and market data all happen after, off the log.

That last point matches the panel's main feedback: the matcher in the mock did too much. Give it one job.
([session clip at 84:31](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=5071s))

## 9. Wrap up

Walk one order end to end: gateway, log, match, trade, fill notice. Then mention what you skipped: market
data feeds, opening and closing auctions, circuit breakers that pause a falling stock, and settlement.
The interviewer's own feedback was to **ask about scale first**, then design.
([session clip at 82:13](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4933s))

## Watch the full mock interview

**Design a stock exchange: limit orders, matching, fairness and durability**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/AOD2qPiMmH8" title="System Design Mock Interview - Design stock exchange system - May 15th, 2021" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [1:30](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=90s) The question: buy and sell stocks
- [7:42](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=462s) Fairness as a requirement
- [12:22](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=742s) Buy and sell queues per symbol
- [25:25](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=1525s) How do you get the best price?
- [33:10](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=1990s) Estimation: 60,000 orders a second
- [48:42](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=2922s) What if a worker dies mid-order?
- [65:24](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=3924s) Why polling 50 orders misses matches
- [75:18](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=4518s) Sort by price, then time
- [88:20](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=5300s) Hot stocks and new listings
- [92:05](https://www.youtube.com/watch?v=AOD2qPiMmH8&t=5525s) What fairness really means at an exchange

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}), or
try the [airline reservation design]({{ '/guides/airline-reservation-system-design' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
