# AI Challenge 06 — Checklist đối chiếu yêu cầu

> Đối chiếu từng yêu cầu trong [AI_Challenge_06.md](AI_Challenge_06.md) với phần đã triển khai.
> Cập nhật: 2026-06-14 · `npm test` → 24/24 pass · `npm run build` → OK.

## 1. Input

| # | Yêu cầu | Trạng thái | Bằng chứng |
|---|---|---|---|
| 1.1 | Policy JSON: annual limit | ✅ | [data/policy.json](src/data/policy.json), `benefitPool()` [rules/limits.ts](src/engine/rules/limits.ts) |
| 1.2 | Policy JSON: per-visit sub-limits | ✅ | `perVisitCap()` [rules/limits.ts](src/engine/rules/limits.ts) |
| 1.3 | Policy JSON: copay percentage | ✅ | `computeCopay()` [rules/costSharing.ts](src/engine/rules/costSharing.ts) |
| 1.4 | Policy JSON: deductible | ✅ | `deductibleTake()` [rules/costSharing.ts](src/engine/rules/costSharing.ts), schema [policySchema.ts](src/schemas/policySchema.ts) |
| 1.5 | Policy JSON: waiting periods | ✅ | `coveredFromMs()` [rules/waiting.ts](src/engine/rules/waiting.ts) |
| 1.6 | 20 medical expenses đúng format đề | ✅ | [data/expenses.json](src/data/expenses.json) — 20 records |
| 1.7 | Expenses phủ mọi scenario rule | ✅ | bảng mapping [README.md](README.md#the-20-expense-dataset) |

## 2. Output per expense

| # | Field bắt buộc | Có | Ghi chú |
|---|---|---|---|
| 2.1 | `expense_id` | ✅ | |
| 2.2 | `submitted_amount` | ✅ | |
| 2.3 | `covered_amount` | ✅ | |
| 2.4 | `copay_amount` | ✅ | |
| 2.5 | `member_pays` | ✅ | |
| 2.6 | `decision` | ✅ | `COVERED` / `PARTIALLY_COVERED` / `DENIED` |
| 2.7 | `reason` (human-readable) | ✅ | [reasons.ts](src/engine/reasons.ts) |
| 2.8 | `remaining_annual_limit` | ✅ | |
| 2.9 | `remaining_visit_limit` | ✅ | |
| + | `deductible_amount` (bổ sung) | ➕ | thêm so với đề, để minh bạch dòng tiền |

## 3. Requirements (mục Requirements của đề)

| # | Yêu cầu | Trạng thái | Bằng chứng |
|---|---|---|---|
| 3.1 | Annual limits, per-visit sub-limits, copay (% **và** fixed), deductibles, waiting periods | ✅ | pipeline 10 bước [calculator.ts](src/engine/calculator.ts) |
| 3.2 | Xử lý expenses **theo thứ tự thời gian** (claim trước tiêu hao limit của claim sau) | ✅ | sort `date` → tie-break `expense_id`, fold state [calculator.ts:73](src/engine/calculator.ts:73) |
| 3.3 | Denied/reduced → nêu **reason cụ thể** | ✅ | [reasons.ts](src/engine/reasons.ts) |
| 3.4 | Summary số dư còn lại per benefit sau khi xử lý | ✅ | `buildSummary()` [calculator.ts:293](src/engine/calculator.ts:293) |
| 3.5 | **≥10 unit tests** (normal, copay, limit exhaustion, waiting period, shared limit) | ✅ | 20 unit + 4 integration = **24** [\_\_tests\_\_/](src/engine/__tests__/) |
| 3.6 | Calculator là **reusable module**, không phải script hardcode | ✅ | `adjudicateExpenses()` pure, không import React, validate zod ở biên |

## 4. Evaluation criteria

| # | Tiêu chí | Trạng thái | Bằng chứng |
|---|---|---|---|
| 4.1 | Tính đúng coverage cho cả 20 expense | ✅ | integration test deep-equal [expected-outputs.json](src/data/expected-outputs.json) |
| 4.2 | Giải thích rõ ràng từng quyết định | ✅ | `reason` mỗi result |
| 4.3 | Edge cases: overlapping benefits, zero remaining balance, partial coverage | ✅ | xem [PLAN.md §1.4](PLAN.md), test tương ứng |
| 4.4 | Test coverage cho core logic | ✅ | test chạy trên engine (pure), không cần test UI |
| 4.5 | Code modular & reusable | ✅ | engine tách `schemas/` `engine/rules/` `reasons.ts` |

## 5. Submission

| # | Yêu cầu | Trạng thái | Ghi chú |
|---|---|---|---|
| 5.1 | Policy JSON | ✅ | [data/policy.json](src/data/policy.json) |
| 5.2 | Expense data | ✅ | [data/expenses.json](src/data/expenses.json) |
| 5.3 | Expected outputs | ✅ | [data/expected-outputs.json](src/data/expected-outputs.json) |
| 5.4 | Test results | ✅ | `npm test` → 24/24 pass |
| 5.5 | Push lên GitHub repository | ⬜ | **chưa push** — thư mục hiện chưa phải git repo |
| 5.6 | Estimate timeline | ✅ | [PLAN.md §4](PLAN.md) — ~3.5–4h |

## 6. Việc còn lại trước khi nộp

- [ ] Push project lên GitHub (mục 5.5)
- [ ] (Tùy chọn) Pin version dependency trong [package.json](package.json) thay cho `"latest"` để reproducible — hiện đã có `package-lock.json` nên tạm chấp nhận được.

---

**Kết luận:** Toàn bộ yêu cầu kỹ thuật ✅ hoàn thành. Chỉ còn bước thủ tục **push GitHub**.
