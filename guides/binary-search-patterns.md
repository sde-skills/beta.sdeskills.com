---
layout: page
title: "Binary Search Patterns for LeetCode: First Index, Last Index and Search on the Answer"
description: "Learn binary search patterns for coding interviews: a lower bound template, first and last position (LeetCode 34), and binary search on the answer (LeetCode 1011), with tested Python and free session videos from SDE Skills."
background: '/img/bg-leetcode.jpg'
permalink: /guides/binary-search-patterns
---
{% include join-cta.html %}

{% include top-video.html id="xUu2Y4So1q8" start=1416 title="Binary Search Patterns for LeetCode" %}

Binary search is not only "find a number in a sorted array". In interviews it shows up in three shapes:

1. **Find a boundary:** the first index where a condition becomes true (lower bound).
2. **Find the first or last match:** keep searching after you find the target (LeetCode 34).
3. **Search on the answer:** the array is not sorted, but the answer space is (LeetCode 1011).

If you can say "everything to the left fails and everything to the right passes", you can binary search it.

## The lower bound template

Search a half-open range `[lo, hi)`. If `nums[mid]` is too small, the answer is to the right of `mid`;
otherwise `mid` might be the answer, so keep it.

```python
def lower_bound(nums, target):
    lo, hi = 0, len(nums)
    while lo < hi:
        mid = (lo + hi) // 2
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid
    return lo          # first index with nums[i] >= target (len(nums) if none)
```

This runs in **O(log n)** time and O(1) space. Two rules keep it from looping forever: the loop is `lo < hi`,
and the side that does not keep `mid` must move past it (`lo = mid + 1`).
([why the +1 matters, session at 46:27](https://www.youtube.com/watch?v=xUu2Y4So1q8&t=2787s))

## Example 1: First and last position of an element (LeetCode 34)

When you find the target, do not stop. Record it, then keep searching left for the first index or right
for the last one. ([session clip at 28:03](https://www.youtube.com/watch?v=xUu2Y4So1q8&t=1683s))

```python
def searchRange(nums, target):
    def find(bias_left):
        lo, hi, ans = 0, len(nums) - 1, -1
        while lo <= hi:
            mid = (lo + hi) // 2
            if nums[mid] == target:
                ans = mid                 # record it, keep going
                if bias_left:
                    hi = mid - 1
                else:
                    lo = mid + 1
            elif nums[mid] < target:
                lo = mid + 1
            else:
                hi = mid - 1
        return ans
    return [find(True), find(False)]

# searchRange([5, 7, 7, 8, 8, 10], 8) -> [3, 4]
# searchRange([5, 7, 7, 8, 8, 10], 6) -> [-1, -1]
```

Two searches of O(log n) each is still **O(log n)**.

## Example 2: Capacity to ship packages within D days (LeetCode 1011)

The weights are not sorted, but the capacity is: if a capacity works, every bigger capacity also works.
So binary search the capacity between `max(weights)` (must carry the heaviest package) and `sum(weights)`
(ship everything in one day). ([session clip at 55:47](https://www.youtube.com/watch?v=xUu2Y4So1q8&t=3347s))

```python
def shipWithinDays(weights, days):
    def days_needed(cap):
        d, load = 1, 0
        for w in weights:
            if load + w > cap:            # start a new day
                d += 1
                load = 0
            load += w
        return d

    lo, hi = max(weights), sum(weights)
    while lo < hi:
        mid = (lo + hi) // 2
        if days_needed(mid) <= days:
            hi = mid                      # works: try smaller
        else:
            lo = mid + 1                  # too small: go bigger
    return lo

# shipWithinDays([1,2,3,4,5,6,7,8,9,10], 5) -> 15
```

Each check is O(n) and there are O(log(sum)) checks, so the total is **O(n log(sum of weights))**.
The same shape solves Koko Eating Bananas (875), Split Array Largest Sum (410) and Minimum Days to Make
Bouquets (1482).

## Common mistakes

- **Stopping at the first match** when the question asks for the first or last position.
- **`lo = mid` with `while lo < hi`**, which can loop forever when two items are left.
- **Wrong search space** on "search on the answer" problems: the low end must be a value that could work.
- **Not testing the edges:** an empty array, a target smaller than everything, and a target bigger than everything.

## Video walkthroughs

**Binary search: first and last position, then capacity to ship packages (SDE Skills coding session)**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/xUu2Y4So1q8" title="Coding Practice Sessions - Binary Search" loading="lazy" allowfullscreen></iframe>
</div>

**Shortest Distance to a Character (LeetCode 821): binary search and two passes**

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/NFAewtPfLuk" title="Shortest Distance to a Character (LeetCode 821)" loading="lazy" allowfullscreen></iframe>
</div>

## Practice with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free daily LeetCode practice on Zoom. See the
[schedule]({{ '/programs' | relative_url }}), the
[free DSA practice sheet]({{ '/guides/dsa-practice-sheet' | relative_url }}) and the
[sliding window guide]({{ '/guides/sliding-window-technique' | relative_url }}).

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
</p>
