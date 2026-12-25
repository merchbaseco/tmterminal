# Glossary

Words that mean something specific here. Use them in code, tickets and prose.

## Searching

- **Multi**: searches the whole phrase as typed. The default.
- **Split**: searches every run of neighboring words in the phrase, each as an exact mark.
- **Wildcard**: `*` stands for any text. Punctuation counts, unlike in the other two.
- **Exact**: the mark equals the query. **Partial**: the mark contains it.
- **Singular**: plural words also match their singular, on both sides.
- **Screen** (Check Text on the website): which marks that aren't dead appear in a text. Each mark once per text.
- **Text Match**: the same with positions, as JavaScript string offsets. HTTP `match` only.
- **Bulk Check**: exact and partial counts of marks that aren't dead for each of many phrases. It reports; it never calls a
  phrase safe.
- **Data Version**: a number that changes when visible data changes, so paging can notice.

## Loading

- **Source Artifact**: one USPTO file, by product and filename.
- **Coverage Group**: files covering the same dates, such as one yearly set.
- **Processing Disposition**: `required`; `deferred`, waiting on a broader set; or `covered` by one.
- **Blocked**: the file was never obtained and needs a person.
- **Needs attention**: the file was read, but something in it couldn't be used.
- **Source Transaction Date**: the USPTO date on a record. It alone decides which version is newer.
- **Trademark Recency**: that date for every serial seen, stored mark or not.
- **Tracked Classes**: the classes whose marks we store. Today only 025.
- **Latest Processed**: the newest file date loaded. It doesn't promise that every earlier day is in.
