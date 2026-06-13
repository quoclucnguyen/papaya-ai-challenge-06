# AI Challenge 06 — Policy Benefits Calculator: Phân tích & Plan triển khai

> Đề bài: `pumpkin/AI_Engineering_Challenges/AI_Challenge_06.md`.
> Công nghệ chọn: **ReactJS** (Vite + TypeScript + Vitest), nhất quán với challenge-04/05.
> Tài liệu này chỉ là **plan** — chưa có code.

---

## 1. Phân tích bài toán

### 1.1. Bản chất bài toán

Đây là bài toán **claims adjudication engine**: nhận `(policy JSON, danh sách expenses)`
→ trả về quyết định bồi thường cho từng expense + summary hạn mức còn lại.

Điểm khác biệt quan trọng so với challenge-05 (chỉ *hiển thị* policy):

1. **Tính toán có trạng thái (stateful)**: expenses phải xử lý **theo thứ tự thời gian**,
   claim trước tiêu hao hạn mức ảnh hưởng claim sau. Engine không phải hàm map độc lập
   trên từng expense, mà là một **fold/reduce** mang state (hạn mức còn lại, số visit đã
   dùng, deductible đã trả) qua từng expense.
2. **Đầu ra phải giải thích được**: mỗi quyết định cần `reason` human-readable, nêu đúng
   rule nào đã áp dụng / từ chối.
3. **Yêu cầu kiến trúc tường minh trong đề**: *"must be a reusable function/module, not a
   script with hardcoded data"* + *"at least 10 unit tests"* → engine phải là pure module
   tách khỏi UI và dữ liệu mẫu.

### 1.2. Các rule phải xử lý

| Rule | Tác động | Trạng thái cần theo dõi |
|---|---|---|
| Exclusion (diagnosis bị loại trừ) | DENIED toàn bộ | không |
| Waiting period | DENIED nếu `date < effective_date + waiting_period_days` | không |
| Per-visit sub-limit | Cắt phần vượt `limit_per_visit`; hết lượt visit → DENIED | số visit đã dùng/năm |
| Deductible | Member tự trả trước một khoản; phần còn lại mới xét copay | deductible đã tích lũy trong năm |
| Copay (percentage **và** fixed) | Member trả x% hoặc số tiền cố định mỗi lần | không |
| Annual limit | Cắt theo hạn mức năm còn lại của benefit; = 0 → DENIED | hạn mức đã tiêu theo benefit |

### 1.3. Quyết định thiết kế khó nhất: thứ tự áp dụng rule (pipeline)

Đề **không quy định** thứ tự deductible/copay/limit — đây là chỗ dễ sai nhất và phải
chốt trước khi viết code (lý do chính khiến test-first có giá trị, xem §3). Pipeline tôi
chọn, theo thông lệ ngành bảo hiểm sức khỏe:

```
expense
  │ 1. Exclusion check ──────────────── DENIED (excluded)
  │ 2. Waiting period check ─────────── DENIED (waiting period)
  │ 3. Benefit/sub-benefit tồn tại? ─── DENIED (not covered)
  │ 4. Visit count còn lượt? ────────── DENIED (visit limit exhausted)
  │ 5. eligible = min(amount, per-visit sub-limit)
  │ 6. eligible -= phần deductible còn thiếu trong năm (member trả)
  │ 7. copay = eligible × % (hoặc fixed)  → member trả
  │ 8. covered = min(eligible − copay, remaining annual limit)
  ▼
covered_amount, member_pays = amount − covered
decision: COVERED | PARTIALLY_COVERED | DENIED
```

- Bước 1–4 là **hard-deny** (covered = 0, có reason cụ thể).
- Bước 5–8 là **reduce** — nếu covered < amount thì `PARTIALLY_COVERED`, reason phải nói
  rõ bị cắt bởi rule nào (có thể nhiều rule cùng lúc: vd vừa copay vừa chạm annual limit).
- `remaining annual limit = 0` trước khi xử lý → DENIED (limit exhausted) thay vì
  PARTIALLY_COVERED với covered = 0. Edge case này đề chấm riêng ("zero remaining balance").

### 1.4. Edge cases đề yêu cầu chấm

- **Overlapping benefits**: một expense khớp nhiều benefit → quy ước match theo
  `benefit_type` + `sub_benefit` (exact), nếu nhiều ứng viên thì chọn benefit cụ thể nhất;
  ghi rõ quy ước trong README.
- **Zero remaining balance**: annual limit vừa cạn đúng lúc → claim sau DENIED.
- **Partial coverage**: remaining limit < expense → trả phần còn lại, reason nói rõ.
- **Cùng ngày nhiều expense**: cần tie-break ổn định (sort theo `date`, rồi `expense_id`)
  để kết quả deterministic — đề yêu cầu nộp "expected outputs" nên tính deterministic là bắt buộc.
- **Copay fixed > eligible amount**: covered = 0 nhưng không phải DENIED — cần định nghĩa
  rõ (tôi chọn: decision = DENIED với reason "copay exceeds eligible amount"… hoặc
  PARTIALLY_COVERED covered=0; sẽ chốt bằng một test case tường minh).

### 1.5. Schema dữ liệu — kế thừa zod từ challenge-05

Challenge-05 đã chuyển sang **zod**: schema runtime ở
[schemas/policySchema.ts](../challenge-05/src/schemas/policySchema.ts), types TypeScript
suy ra qua `z.infer` ([types/policy.ts](../challenge-05/src/types/policy.ts)), và
`validatePolicy()` dùng `safeParse` trả lỗi human-readable. Challenge-06 kế thừa nguyên
pattern này — **single source of truth là zod schema**, không viết tay interface song song.

- **Policy**: copy `policySchema` từ challenge-05 rồi **mở rộng bằng `.extend()`**:
  - `deductible` (annual, per benefit hoặc toàn policy) — schema ch-05 chưa có.
  - Copay fixed: `copayRuleSchema` của ch-05 đã là record số mở (`fixed_amount`,
    `max_per_visit` đã dùng trong UI ch-05) → **không cần đổi shape**, chỉ cần engine
    đọc đúng các khóa `percentage` / `fixed_amount`.
  - `plan.effective_date` đã có nhưng đang **optional** → ch-06 siết thành **bắt buộc**
    (mốc tính waiting period) bằng `.refine()` hoặc override field.
- **Expenses**: viết mới `expenseSchema` (zod): `expense_id`, `date` (ISO, validate bằng
  refine), `benefit_type`, `sub_benefit`, `amount` (nonnegative finite), `diagnosis`,
  `provider`. 20 records phủ đủ 6 nhóm scenario: covered bình thường, partially (copay),
  denied (waiting period), denied (exclusion), denied (limit exhausted), partially
  (remaining limit < amount) — cộng thêm các edge case §1.4.
- **Validation tại biên engine**: `adjudicateExpenses()` `safeParse` cả policy lẫn
  expenses trước khi tính — engine là module tái sử dụng nên phải tự bảo vệ input,
  không tin UI; lỗi schema trả về dạng có cấu trúc để UI hiển thị.
- **Expenses**: 20 records theo format đề, thiết kế có chủ đích phủ đủ 6 nhóm scenario:
  covered bình thường, partially (copay), denied (waiting period), denied (exclusion),
  denied (limit exhausted), partially (remaining limit < amount) — cộng thêm các edge case §1.4.
- **Expected outputs**: file JSON kết quả kỳ vọng cho cả 20 expenses (đề yêu cầu nộp kèm)
  — đồng thời dùng làm **integration test fixture**.

---

## 2. Kiến trúc

```
answers/challenge-06/
├── src/
│   ├── schemas/                 ← zod schemas — single source of truth (pattern ch-05)
│   │   ├── policySchema.ts      # extend từ ch-05: + deductible, effective_date bắt buộc
│   │   ├── expenseSchema.ts     # validate expense input (date ISO, amount ≥ 0)
│   │   └── resultSchema.ts      # shape output per-expense — dùng verify expected-outputs.json
│   ├── engine/                  ← PURE TypeScript, KHÔNG import React
│   │   ├── types.ts             # z.infer từ schemas + AdjudicationResult, EngineState
│   │   ├── calculator.ts        # adjudicateExpenses(policy, expenses) → results + summary
│   │   │                        #   (safeParse input tại biên trước khi tính)
│   │   ├── rules/               # mỗi rule 1 module nhỏ: exclusion, waiting, limits, copay, deductible
│   │   └── reasons.ts           # sinh câu giải thích human-readable
│   ├── engine/__tests__/        # Vitest — unit test per rule + integration 20 expenses
│   ├── data/
│   │   ├── policy.json
│   │   ├── expenses.json        # 20 expenses
│   │   └── expected-outputs.json
│   ├── components/              # UI: bảng kết quả, summary panel, JSON input
│   └── App.tsx
├── PLAN.md (file này)
└── README.md                    # quy ước pipeline, cách chạy, test results
```

Nguyên tắc then chốt: **engine là pure function, UI chỉ là consumer**. React app load
policy/expenses (mặc định từ `data/`, cho phép paste JSON khác — tái dùng pattern
`validatePolicy()` + `safeParse` của ch-05 để báo lỗi schema thân thiện), gọi
`adjudicateExpenses()`, render bảng kết quả + summary. Điều này thỏa cả 2 yêu cầu
"reusable module" và "test coverage of core logic" — test chạy trên engine, không cần
test UI.

---

## 3. Unit test trước (test-first) có cần thiết không?

**Kết luận: không bắt buộc về mặt đề bài, nhưng với bài này tôi đánh giá là NÊN —
test-first cho riêng phần engine, không TDD phần UI.** Lý do:

### Vì sao NÊN với engine

1. **Đề bài đã bắt buộc ≥10 unit tests + expected outputs cho 20 expenses.** Tức là
   trước sau gì cũng phải viết test và phải tự tay tính kết quả kỳ vọng. Viết chúng
   *trước* không tốn thêm công — chỉ là đổi thứ tự — nhưng đổi lại được executable spec.
2. **Điểm rủi ro lớn nhất là thứ tự pipeline (§1.3), không phải code.** Viết test case
   với con số kỳ vọng cụ thể (vd: amount 2500, deductible còn 500, copay 20%, annual
   limit còn 1500 → covered bao nhiêu?) **ép mình chốt rule trước khi code**. Nếu code
   trước rồi mới test, rất dễ rơi vào bẫy "test khớp với code sai" — tự suy expected từ
   chính implementation, mất hoàn toàn giá trị verify.
3. **Bài toán stateful, hồi quy cao**: sửa rule deductible rất dễ làm lệch kết quả của
   chuỗi claim phía sau (vì state tích lũy). Bộ test viết sẵn là lưới an toàn khi chỉnh
   từng rule.
4. **Phù hợp tiêu chí chấm AI workflow**: đề đánh giá *"direct the AI tool effectively"*.
   Cách hiệu quả nhất để điều khiển AI viết logic tính toán là đưa nó bộ test làm hợp
   đồng — AI gen code, test verify, sai thì AI sửa theo test. Không có test trước thì
   không có cách nào khách quan để biết code AI sinh ra đúng hay "trông có vẻ đúng".
5. **Engine là pure function** — input/output rõ ràng, không mock, không I/O → chi phí
   viết test gần như bằng 0, là trường hợp lý tưởng nhất của test-first.

### Giới hạn — chỗ KHÔNG cần test-first

- **UI React**: chỉ là tầng hiển thị kết quả engine, không chứa logic tính toán →
  verify bằng mắt/preview là đủ, viết UI test là over-engineering cho scope 2–4h.
- **Không viết hết 100% test trước khi có dòng code nào**: nếu khóa cứng toàn bộ test
  khi API engine chưa ổn định sẽ phải sửa test hàng loạt. Cách làm: chốt **types + chữ
  ký hàm** trước → viết test **theo từng rule** (red → green từng rule một) → cuối cùng
  integration test trên 20 expenses.

### Danh sách test tối thiểu (≥10, bám yêu cầu đề)

1. Covered toàn phần, không copay/deductible
2. Copay percentage
3. Copay fixed
4. Deductible trừ trước copay (thứ tự pipeline)
5. Deductible tích lũy qua nhiều claim (năm chỉ trả 1 lần đủ)
6. Per-visit sub-limit cắt phần vượt
7. Visit count cạn → DENIED
8. Waiting period → DENIED (gồm case biên: đúng ngày hết waiting period)
9. Exclusion → DENIED
10. Annual limit: nhiều expense cùng tiêu một limit, claim sau bị partial
11. Annual limit = 0 → DENIED (limit exhausted)
12. Sort chronological: input không theo thứ tự ngày vẫn ra kết quả đúng
13. Validation tại biên: policy/expense JSON sai schema (thiếu `effective_date`, amount
    âm, date không phải ISO) → engine trả lỗi có cấu trúc, không throw/không tính sai
14. Integration: 20 expenses → khớp `expected-outputs.json` (parse qua `resultSchema`
    để chắc fixture cũng đúng shape)

---

## 4. Các bước triển khai & timeline ước tính

| # | Bước | Sản phẩm | Ước tính |
|---|---|---|---|
| 1 | Chốt zod schemas: extend `policySchema` ch-05 (+deductible, effective_date bắt buộc), viết mới `expenseSchema`/`resultSchema`, types qua `z.infer` + chữ ký API engine | `schemas/`, `types.ts`, policy.json nháp | 30′ |
| 2 | Viết tài liệu quy ước pipeline (§1.3) vào README | README phần "Rules" | 15′ |
| 3 | **Test-first từng rule** → implement engine (exclusion → waiting → visit limit → deductible → copay → annual limit → reason builder) | `engine/` + 12+ unit tests xanh | 75–90′ |
| 4 | Thiết kế 20 expenses phủ đủ scenario + tự tính expected outputs | `expenses.json`, `expected-outputs.json` + integration test | 30′ |
| 5 | UI React: bảng kết quả per-expense (màu theo decision), summary panel hạn mức còn lại, ô paste JSON | `App.tsx`, components | 45′ |
| 6 | README hoàn chỉnh (cách chạy, test results, quy ước), polish, đẩy GitHub | README, repo | 30′ |

**Tổng: ~3.5–4h** — khớp khung "Intermediate · 2–4 hours" của đề.

### Thứ tự quan trọng

Bước 3 và 4 cố tình **trước** bước 5: UI chỉ được viết khi engine đã xanh toàn bộ test.
Nếu làm ngược (UI trước), việc debug logic qua giao diện chậm hơn nhiều so với chạy
`vitest watch`.
