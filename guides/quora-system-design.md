---
layout: page
title: "Design Quora (a Q&A Site): System Design Interview Guide"
description: A step-by-step Quora system design for interviews, covering requirements, estimation, the post and vote data model, search autocomplete with a prefix tree and top-K ranking, sharding, with tested Python code and a free SDE Skills mock interview recording.
background: '/img/bg-presenters.jpg'
permalink: /guides/quora-system-design
---
{% include join-cta.html %}

{% include top-video.html id="LPO9rttyeNU" start=4066 title="Design Quora (a Q&A Site): System Design Interview Guide" %}

"Design Quora" (or any question and answer site) is a system design interview question that looks easy. Post a
question, post an answer, vote. The interesting part is usually **search**: showing the top five matching
questions as the user types, ranked by popularity that changes every second. This guide follows the order that
worked in a recorded SDE Skills mock interview, with links to the key moments.

## 1. Requirements

Agree on a small version 1 and park the rest. In the mock, the candidate listed features and the interviewer
sorted them into v1 and v2. ([session clip at 1:36](https://www.youtube.com/watch?v=LPO9rttyeNU&t=96s))

**Functional (v1)**

- Post a question.
- Answer a question.
- Upvote and downvote questions and answers.
- Search questions, with **autocomplete**: the top five suggestions as you type.
  ([session clip at 5:28](https://www.youtube.com/watch?v=LPO9rttyeNU&t=328s))

**Later (v2)**

- Comments on answers, a personal feed, topics, and "related questions" next to the one you opened.
  ([session clip at 3:57](https://www.youtube.com/watch?v=LPO9rttyeNU&t=237s))

**Non-functional**

- Highly available and low latency, especially for search.
- Reliable: a posted answer is never lost.
- Eventual consistency is fine. If a vote count is a few seconds behind, nobody is hurt.
  ([session clip at 4:43](https://www.youtube.com/watch?v=LPO9rttyeNU&t=283s))

Say **why** you picked availability over consistency. A reviewer noted that the interviewer should have asked,
and that a good candidate explains it without being asked.
([session clip at 65:25](https://www.youtube.com/watch?v=LPO9rttyeNU&t=3925s))

## 2. Estimate the scale

The candidate started from 300 million monthly users and made a sharp point: most people read, very few post.
([session clip at 7:44](https://www.youtube.com/watch?v=LPO9rttyeNU&t=464s)) The table below rounds the rest
with our own example numbers (for instance, 5 searches per user a day), so treat them as a worked example, not
figures from the mock.

| What | Math | Result |
|---|---|---|
| Daily active users | 300M monthly / about 30 | about 10 million |
| Users who post | 1% of daily users | about 100,000 a day |
| Searches per day | 10M x 5 | 50 million |
| Searches per second | 50M / 86,400 | about 600 (plan for peaks of 3x) |
| Autocomplete calls | about 5 keystrokes per search | about 3,000 per second |
| Text stored per year | posts x a few KB | a few TB, images go to blob storage |

Two things follow. The system is **read-heavy**, so caching and read replicas matter. And autocomplete
multiplies search traffic, because a request can go out on every keystroke.
([session clip at 30:51](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1851s))
See [back-of-the-envelope estimation]({{ '/guides/back-of-the-envelope-estimation' | relative_url }}) for the
method.

## 3. High-level design

1. **Clients** talk to a **load balancer** and stateless **app servers**.
2. A **post service** handles questions, answers and votes, backed by the main database.
3. A separate **search service** owns the search index and autocomplete. It reads from the posts data but is
   scaled on its own. ([session clip at 16:16](https://www.youtube.com/watch?v=LPO9rttyeNU&t=976s))
4. Images are resized and stored in **blob storage**, with only a link in the database.
5. A **message queue** carries "new post" and "vote" events to the search service and to analytics.

## 4. APIs

```
POST /questions                {"title": "...", "body": "..."}            -> {"post_id": "..."}
POST /questions/{id}/answers   {"body": "..."}                            -> {"post_id": "..."}
POST /posts/{id}/votes         {"value": 1 or -1}
GET  /questions/{id}           -> question, top answers, vote counts
GET  /autocomplete?q=sys       -> top 5 question titles
GET  /search?q=system+design   -> ranked list of questions
```

## 5. Data model

The candidate used **one posts table** for questions, answers and comments, with a **parent_id** to link them.
An answer's parent is a question. A comment's parent is an answer. The interviewer liked this once the
parent link was added. ([session clip at 20:05](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1205s))

| Table | Key columns |
|---|---|
| `posts` | post_id, type (QUESTION, ANSWER, COMMENT), parent_id, user_id, title (questions only), body, created_at, vote_score |
| `votes` | post_id, user_id, value (+1 or -1), created_at. Primary key (post_id, user_id) so one vote per user. |
| `users` | user_id, name, reputation |

A reviewer raised a good point: if votes live only in their own table, every page load must count them. Keep
a **denormalized vote_score** on the post and update it asynchronously from the vote events.
([session clip at 58:30](https://www.youtube.com/watch?v=LPO9rttyeNU&t=3510s))

**Which database?** The candidate picked a relational database, and the reviewers agreed that is a fine default.
The data is structured and the queries are simple. Do not jump to NoSQL because it sounds modern. Pick it only
for a clear reason you can say out loud.
([session clip at 89:12](https://www.youtube.com/watch?v=LPO9rttyeNU&t=5352s))

## 6. Autocomplete: the deep dive

This is where the interviewer steered the mock, and where most of the signal came from.
([session clip at 26:14](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1574s))

**Step 1: a prefix tree (trie) over question titles.** Each character typed walks one level down. All titles
under that node match the prefix. ([session clip at 31:38](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1898s))

**Step 2: rank by popularity.** The first idea was to fetch every match and sort by votes in the database on
each keystroke. The interviewer pushed back: that is slow, and the counts keep changing.
([session clip at 37:46](https://www.youtube.com/watch?v=LPO9rttyeNU&t=2266s))
The candidate then added a map from post_id to click count.
([session clip at 43:07](https://www.youtube.com/watch?v=LPO9rttyeNU&t=2587s))

**Step 3: keep only the top five.** Sorting all matches is still the bottleneck. Use a heap to keep the top K.
([session clip at 46:58](https://www.youtube.com/watch?v=LPO9rttyeNU&t=2818s))
Go one step further and **store the top K at every trie node**. Then a lookup is just a walk down the
prefix, with no sorting at read time:

```python
import heapq


class Node:
    __slots__ = ("children", "top")

    def __init__(self):
        self.children = {}
        self.top = []                      # up to K (score, question_id), best first


class Autocomplete:
    """Prefix tree over question titles. Each node keeps its own top-K list."""

    def __init__(self, k=5):
        self.k = k
        self.root = Node()
        self.score = {}                    # question_id -> popularity score
        self.title = {}                    # question_id -> lowercased title

    def add(self, qid, title, score=0):
        self.title[qid] = title.lower()
        self.update(qid, score)

    def update(self, qid, score):
        """Called by the batch job with fresh scores (votes, clicks)."""
        self.score[qid] = score
        node = self.root
        for ch in self.title[qid]:
            node = node.children.setdefault(ch, Node())
            ranked = [(s, q) for s, q in node.top if q != qid] + [(score, qid)]
            node.top = heapq.nlargest(self.k, ranked)

    def suggest(self, prefix):
        node = self.root
        for ch in prefix.lower():
            node = node.children.get(ch)
            if node is None:
                return []
        return [q for _, q in node.top]    # O(length of prefix), no sorting at read time
```

(Tested on 2,000 titles and 3,000 random score increases: `suggest()` matched a brute-force sort for every
prefix tried. A score that goes down can leave a node's list short, so rebuild the trie on a schedule.)

**Step 4: don't update on every vote.** Updating the trie on each click is expensive, and the system is
eventually consistent anyway. Collect vote and click events, and apply them in batches, or only when a
score moves past a threshold. ([session clip at 61:35](https://www.youtube.com/watch?v=LPO9rttyeNU&t=3695s))
A common setup: build a fresh trie offline every few minutes and swap it in.

**Step 5: cache and reduce calls.** Cache results for short, popular prefixes. On the client, wait about
100 ms after the last keystroke before sending a request (debounce).

## 7. Autocomplete is not the same as search

The audience discussion made a clear split that is worth saying in the interview.
([session clip at 68:31](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4111s))

- **Autocomplete** suggests a query or title from a prefix. It uses the trie above.
- **Full search** runs after the user presses enter. It matches words anywhere in the title, using an
  **inverted index**: a map from each word to the list of post_ids that contain it.
  ([session clip at 78:25](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4705s))

To make full search better, normalize words first: lowercase, remove stop words, and use **stemming** so
"running" also matches "run". ([session clip at 79:57](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4797s))

## 8. Scaling

- **Posts database:** add read replicas for the read-heavy load. Shard by question_id, and store answers on
  the same shard as their question (use the question's id as the shard key), so one page load reads one
  shard. A reviewer warned that sharding by user_id makes "show this question and its answers" slow.
  ([session clip at 76:08](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4568s))
- **Trie:** too big for one machine at scale. Shard it by prefix, but beware that "s" is much bigger than
  "x". Split hot prefixes further, and replicate each shard.
  ([session clip at 63:52](https://www.youtube.com/watch?v=LPO9rttyeNU&t=3832s))
- **Hidden writes:** the site looks read-heavy, but every vote and click also updates counters, the top-K
  lists and the index. Batching, as in step 4, keeps those writes cheap.
  ([session clip at 76:54](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4614s))
- **Inverted index:** partition it by document (each shard indexes some posts) or by term (each shard owns
  some words). Document partitioning is simpler to update.

## 9. Wrap up

Check each requirement off. With time left, mention the v2 items: a personal feed, topics, and related
questions. One idea from the mock: model "related" links as a graph of questions.
([session clip at 72:19](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4339s))
Also mention spam and abuse checks, rate limiting on posting (see
[how to design a rate limiter]({{ '/guides/rate-limiter-system-design' | relative_url }})), and a cache for
hot question pages.

## Watch the full mock interview

**Design Quora: data model, autocomplete with a trie, top-K ranking**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/LPO9rttyeNU" title="System Design Mock Interview - Design Quora - July 24th, 2021" loading="lazy" allowfullscreen></iframe>
</div>

Key moments:

- [1:36](https://www.youtube.com/watch?v=LPO9rttyeNU&t=96s) Functional requirements, v1 vs v2
- [5:28](https://www.youtube.com/watch?v=LPO9rttyeNU&t=328s) Search needs autocomplete with top five results
- [7:44](https://www.youtube.com/watch?v=LPO9rttyeNU&t=464s) Estimation: only 1% of users post
- [16:16](https://www.youtube.com/watch?v=LPO9rttyeNU&t=976s) High-level design with a separate search service
- [17:47](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1067s) Post, answer and vote schemas, parent_id
- [23:10](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1390s) Why a relational database
- [30:51](https://www.youtube.com/watch?v=LPO9rttyeNU&t=1851s) A request per keystroke and a prefix tree
- [37:46](https://www.youtube.com/watch?v=LPO9rttyeNU&t=2266s) Why sorting in the database on every keystroke is slow
- [44:38](https://www.youtube.com/watch?v=LPO9rttyeNU&t=2678s) Walking through the trie and click-count map
- [46:58](https://www.youtube.com/watch?v=LPO9rttyeNU&t=2818s) Using a heap for the top five
- [61:35](https://www.youtube.com/watch?v=LPO9rttyeNU&t=3695s) Feedback: batch popularity updates, shard the trie
- [68:31](https://www.youtube.com/watch?v=LPO9rttyeNU&t=4111s) Autocomplete vs full search, inverted index
- [89:12](https://www.youtube.com/watch?v=LPO9rttyeNU&t=5352s) Justify your database choice

## Practice system design with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free weekly system design sessions and mock interviews
on Zoom. See the [schedule]({{ '/programs' | relative_url }}), read
[how to prepare for a system design interview]({{ '/guides/system-design-interview-prep' | relative_url }}), or
try the [URL shortener design]({{ '/guides/url-shortener-system-design' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
</p>
