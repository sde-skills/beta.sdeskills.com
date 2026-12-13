---
layout: page
title: "LeetCode 215 QuickSelect: Kth Largest Element in O(n), Python"
description: What QuickSelect is, how it evolves from QuickSort, why it averages O(n), and a tested Python solution for LeetCode 215 Kth Largest Element in an Array, with a free video walkthrough.
background: '/img/bg-leetcode.jpg'
permalink: /guides/quickselect-kth-largest-element
---
{% include join-cta.html %}

{% include top-video.html id="u0-KiwDcTlQ" start=0 title="LeetCode 215 QuickSelect: Kth Largest Element in O(n), Python" %}

**QuickSelect** finds the k-th smallest (or largest) element without sorting the whole array. It is the
standard answer to **LeetCode 215: Kth Largest Element in an Array** and shows up in "top k" and median problems.

## From QuickSort to QuickSelect

QuickSort picks a pivot, **partitions** the array so smaller values are left of the pivot and larger values are
right of it, then recurses into **both** sides.

After one partition the pivot sits at its final sorted position `p`. If you only need the element at sorted index
`target`, you only have to look at **one** side:

- `p == target`: done, the pivot is the answer.
- `p < target`: the answer is to the right, so continue there.
- `p > target`: the answer is to the left.

Dropping one side each round makes the average cost n + n/2 + n/4 + ... = **O(n)**, instead of QuickSort's
O(n log n). The worst case is O(n^2) when pivots are consistently bad, which a **random pivot** makes very
unlikely.

## Python solution (LeetCode 215)

```python
import random

def findKthLargest(nums: list[int], k: int) -> int:
    target = len(nums) - k          # k-th largest = index n-k in ascending order
    lo, hi = 0, len(nums) - 1
    while True:
        pivot = nums[random.randint(lo, hi)]  # random pivot avoids the O(n^2) worst case
        lt, i, gt = lo, lo, hi      # three-way partition: < pivot | == pivot | > pivot
        while i <= gt:
            if nums[i] < pivot:
                nums[lt], nums[i] = nums[i], nums[lt]
                lt += 1
                i += 1
            elif nums[i] > pivot:
                nums[i], nums[gt] = nums[gt], nums[i]
                gt -= 1
            else:
                i += 1
        if target < lt:             # answer is among the smaller values
            hi = lt - 1
        elif target > gt:           # answer is among the larger values
            lo = gt + 1
        else:                       # target falls in the block equal to the pivot
            return pivot
```

Average O(n) time, O(1) extra space. It modifies the input array; copy it first if that matters.

## Why many duplicates make QuickSelect slow

The textbook (Lomuto) partition splits the range into "smaller than the pivot" and "everything else". If many
values are equal, say `[1] * 100000`, every pivot is 1, nothing is smaller, and each round removes only one
element. That is n + (n - 1) + ... = **O(n^2)**, and LeetCode 215 allows 100,000 elements, so it can time out.

The **three-way partition** above (the "Dutch national flag" split) groups all values equal to the pivot in the
middle. If the target index lands in that block, the pivot is the answer, so an array of identical values
finishes in a single pass. In our test, 10,000 equal values took about 0.9 s with the two-way version and
about 0.001 s with the three-way version, and both gave the same answers on 20,000 random small arrays.

## QuickSelect vs a heap

| Approach | Time | Space | When to use |
|---|---|---|---|
| Sort | O(n log n) | O(1) to O(n) | Simplest; fine for small inputs |
| Min-heap of size k | O(n log k) | O(k) | Streaming data, or k much smaller than n |
| QuickSelect | O(n) average | O(1) | One-off query on an array in memory |

In an interview, mention the heap first as the safe answer, then offer QuickSelect as the optimization.

## Video walkthrough

From an SDE Skills session (6,000+ views): how QuickSelect evolves from QuickSort.

<div class="embed-responsive embed-responsive-16by9 mb-3">
  <iframe class="embed-responsive-item" src="https://www.youtube-nocookie.com/embed/u0-KiwDcTlQ" title="What is QuickSelect? Evolve from QuickSort Algorithm" loading="lazy" allowfullscreen></iframe>
</div>

## Practice with others, free

SDE Skills is a volunteer-run 501(c)(3) nonprofit with free daily LeetCode practice on Zoom. See the
[schedule]({{ '/programs' | relative_url }}) and the [free DSA practice sheet]({{ '/guides/dsa-practice-sheet' | relative_url }}),
which uses QuickSelect in its heaps and selection week.

<p>
  <a class="btn btn-primary mt-2" href="https://www.sdeskills.com/zoom">Join a session on Zoom</a>
  <a class="btn btn-outline-primary mt-2" href="https://www.sdeskills.com/discord">Join our free Discord</a>
</p>
