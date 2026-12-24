# Real USPTO records

Exact bytes cut from official USPTO files, each a single `<case-file>`. Tests read some; the rest are kept because
each shows a shape that is hard to find again. Add a case the
same way; never rebuild one from our database.

| Record | Mark | From | Position | Why it is here |
| --- | --- | --- | --- | --- |
| `annual-2025-full-tx-60146682.xml` |  | `apc18840407-20251231-01.zip` | 136470 | full application observation shape |
| `annual-2025-large-class025-tx-74668071.xml` | GUESS JEANS | `apc18840407-20251231-16.zip` | 1107 | authentic 3,669,744-byte record; explicit primary Class 025 and GUESS JEANS mark text |
| `annual-2025-largest-record-tx-85951867.xml` | IWATCH | `apc18840407-20251231-49.zip` | 67098 | authentic 10,948,464-byte artifact-maximum record; 26,496 repeated Madrid history events; non-Class 025 record validates before persistence selection |
| `annual-2025-malformed-class-date-tx-74800000.xml` | GRIGIOPERLA | `apc18840407-20251231-16.zip` | 70301 | explicit primary Class 025 and GRIGIOPERLA mark text; five-digit optional class status-date normalizes to null |
| `annual-2025-post-metadata-to-date-tx-67341029.xml` |  | `apc18840407-20251231-05.zip` | 12294 | transaction date after official generation to-date; status-only observation shape |
| `annual-2025-repeated-international-codes-tx-71060608.xml` | SARGENT | `apc18840407-20251231-05.zip` | 16137 | explicit primary Class 025 and SARGENT mark text; one classification repeats international-code 006 and 020 |
| `annual-2025-sparse-tx-70165419.xml` |  | `apc18840407-20251231-05.zip` | 13192 | sparse observation with statements and classifications; missing mark and owner groups |
| `annual-2025-status-only-tx-60000001.xml` |  | `apc18840407-20251231-01.zip` | 1 | status-only observation shape; missing mark, owner, classification, and goods groups |
| `annual-status-only-tx-60172053.xml` |  | `apc18840407-20241231-02.zip` | 1 | status-only annual TX; present empty correspondent; missing mark, owner, classification, and goods groups |
| `cancellation-evidence-85017257.xml` |  | `apc240914.zip` | 4935 | status 710; CANCELLED SEC. 8 (6-YR) event; class status 2 |
| `daily-ib-72269147.xml` |  | `apc240925.zip` | 1 | daily IB action; full application groups |
| `daily-ib-sparse-85127660.xml` |  | `apc240925.zip` | 7 | daily IB action; sparse observation with statements, classifications, and owners; missing mark identification |
| `daily-na-98763166.xml` |  | `apc240925.zip` | 202 | daily NA action; new-application shape |
| `goods-after-replacement-75932504.xml` |  | `apc240925.zip` | 25948 | later daily TX; classification group replacement; goods text with brackets, double parentheses, and asterisks |
| `goods-before-replacement-75932504.xml` |  | `apc240914.zip` | 7456 | earlier daily TX; classification group before replacement |
| `publication-after-79366581.xml` |  | `apc240925.zip` | 22251 | status 686 after status 774; PUBLISHED FOR OPPOSITION event; four-class replacement omits prior class 025 |
| `publication-before-79366581.xml` |  | `apc240914.zip` | 4041 | status 774 before publication; five-class classification group |
| `registration-evidence-98423838.xml` |  | `apc240914.zip` | 1829 | status 700; registration date and number; REGISTERED-PRINCIPAL REGISTER event |
| `revival-after-98186103.xml` |  | `apc240925.zip` | 20094 | status 616 after status 602; petition-to-revive event evidence |
| `revival-before-98186103.xml` |  | `apc240914.zip` | 5288 | status 602 before revival |

`prologs/application-v2-current.xml` is the header of a real daily file.
