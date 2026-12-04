# Challenge tab — 1-phase package (checked 28 Nov 2026)

The landing **Challenge** tab is WMT's official **1-phase** package. Prices and the percentages below are the only Challenge figures on the page. They live in `packages/challenge/data.json` (`challengeTarget`, `dailyLoss`, `maxLoss`) and `site.config.json` (`maxSplit`). The page says "target", not the official "profit target" label, because the content check rejects the word "profit".

## Cited from the package table

Same 1-phase block on [wemastertrade.com](https://wemastertrade.com/) and [wemastertrade-mena.com/en/](https://wemastertrade-mena.com/en/) (heading "How the 1-Phase Package Works" / "Prop Trading Rules & Benefits" → 1-Phase). Each size has a Phase 1 column and a Funded column. Read from the page HTML on 28 Nov 2026:

| | $10K | $25K | $50K |
|---|---|---|---|
| One-time fee (Phase 1) | $45 | $115 | $225 |
| Daily loss limit | 3% | 3% | 3% |
| Max loss | 6% | 6% | 6% |
| Target | 10% in Phase 1, none when funded | same | same |
| Reward share | none in Phase 1, 90% when funded | same | same |
| Leverage | 1:100 in Phase 1, up to 1:100 when funded | same | same |
| Swap | Free swap | Free swap | Free swap |

Also on those pages: one evaluation, then the funding stage, with no second evaluation. "Why choose The 1-Phase Package" lists weekend and overnight holding, free swap, and news trading. The comparison block calls it the lowest-cost option for beginners.

The landing cards state the fee, the one target, the two loss limits, and the funded reward share. They do not state leverage, free swap, weekend holding, or news trading.

Sizes stay $10K / $25K / $50K. The $100K row is only on the 2-phase block, which this tab no longer sells.

## Checked and left off the page

These were looked up on 28 Nov 2026 and are **not** stated on the landing, the FAQ, or the bot scripts, because they are not confirmed for the 1-phase package:

- **Fee refund.** [faq.wemastertrade.com](https://faq.wemastertrade.com/en_gb/is-there-a-100-refund-policy-for-the-challenge-fee/) and [faq.wemastertrade-mena.com](https://faq.wemastertrade-mena.com/is-there-a-100-refund-policy-for-the-challenge-fee/) still say "Full refund if you achieve at least 6% profit." They do not say this is the 1-phase package (its target is 10%, and the old Phase 2 target was 6%). The 1-phase table has no refund row. [Refund and cancellation](https://faq.wemastertrade.com/refund-and-cancellation/) and the [terms](https://faq.wemastertrade.com/terms-and-conditions/) say the one-time fee is not refunded once trading has started. The old "fee refunded at 6%" line was removed.
- **Reset discount.** [The reset FAQ](https://faq.wemastertrade.com/is-there-a-reset-discount-if-i-fail-in-phase-1-or-phase-2/) says a 30% discount on a new challenge if the account fails in Phase 1 or Phase 2. That wording is the 2-phase program. It is not repeated on the 1-phase table.
- **Minimum trading days.** Not on the 1-phase table or the "How the 1-Phase Package Works" section. The [package comparison](https://wemastertrade-mena.com/en/package-comparison/) "no minimum days" rows are the Instant programs (51010, 510Zero, Customize), not this Challenge.
- **Time limit.** Not on the 1-phase table or the how-it-works section.
- **Reward share during the evaluation.** The 1-phase table says reward share is N/A in Phase 1. A separate comparison sentence says "Reward sharing from the challenge phase and 90% rate after evaluating" and does not give a percentage. The page follows the table: it only says up to 90% when funded.
- **Consistency rules.** Not on the public 1-phase table.

Farsi and Amharic Challenge wording is a draft. A native speaker should review it before launch. See [language-research.md](language-research.md).
