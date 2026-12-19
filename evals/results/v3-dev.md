# Prompt v3 on the dev set

`python3 evals/score.py --prompt v3 --split dev`: 50 labels (`evals/data/labels.jsonl`, guide version 2) against v3's stored answers. Comparison rules: `evals/compare.py`. The stack isn't filtered: items the guide leaves out count against the model. No failed reads.

Accuracy is the share of listings where the whole field matches the label. For the list fields, precision is the share of the model's items that are in the label, and recall the share of the label's items the model found. A failed read adds the label's items to recall's count and none to precision's.

| Field | Accuracy | Precision | Recall |
|---|---|---|---|
| Level | 96% (48/50) |  |  |
| Role family | 96% (48/50) |  |  |
| Cities | 96% (48/50) | 99% (68/69) | 97% (68/70) |
| Languages | 98% (49/50) | 98% (52/53) | 100% (52/52) |
| Stack | 72% (36/50) | 93% (125/135) | 86% (125/145) |
| Grad years | 98% (49/50) |  |  |
| Visa | 98% (49/50) |  |  |

Target (build plan): at least 90% on level and role family. Met. A dev set is for comparing prompts: the target counts on the test set.

## By listing language and by country

Accuracy per group, with listings right / listings in the group. The language is the one the listing is written in (the label's); the country is the listing's in the sample. A group under 20 listings is marked "too small": one listing moves its score by more than 5 points, so it can't be compared with the other groups or between prompts.

### By listing language

| Field | en (42) | de (5, too small) | fr (3, too small) |
|---|---|---|---|
| Level | 95% (40/42) | 100% (5/5) | 100% (3/3) |
| Role family | 98% (41/42) | 80% (4/5) | 100% (3/3) |
| Cities | 95% (40/42) | 100% (5/5) | 100% (3/3) |
| Languages | 98% (41/42) | 100% (5/5) | 100% (3/3) |
| Stack | 71% (30/42) | 80% (4/5) | 67% (2/3) |
| Grad years | 98% (41/42) | 100% (5/5) | 100% (3/3) |
| Visa | 98% (41/42) | 100% (5/5) | 100% (3/3) |

### By country

| Field | DE (10, too small) | ES (10, too small) | FR (10, too small) | GB (10, too small) | NL (10, too small) |
|---|---|---|---|---|---|
| Level | 90% (9/10) | 90% (9/10) | 100% (10/10) | 100% (10/10) | 100% (10/10) |
| Role family | 80% (8/10) | 100% (10/10) | 100% (10/10) | 100% (10/10) | 100% (10/10) |
| Cities | 90% (9/10) | 100% (10/10) | 90% (9/10) | 100% (10/10) | 100% (10/10) |
| Languages | 100% (10/10) | 90% (9/10) | 100% (10/10) | 100% (10/10) | 100% (10/10) |
| Stack | 90% (9/10) | 60% (6/10) | 70% (7/10) | 50% (5/10) | 90% (9/10) |
| Grad years | 100% (10/10) | 100% (10/10) | 100% (10/10) | 90% (9/10) | 100% (10/10) |
| Visa | 100% (10/10) | 100% (10/10) | 90% (9/10) | 100% (10/10) | 100% (10/10) |

## Misses

Label, then v3's answer.

### Level (2)

- job 3957: other · intern
- job 5428: other · junior

### Role family (2)

- job 3957: ai · swe
- job 8277: other · growth_gtm

### Cities (2)

- job 3957: Munich, London · Munich
- job 8836: Paris, Boulogne-Billancourt · Paris, Boulogne Billancourt

### Languages (1)

- job 1394: none · en

### Stack (14)

- job 1658: Cloudflare · none
- job 3551: Python, SQL, PQL, Celonis, LangChain, pandas, Pydantic, scikit-learn, PyTorch, LlamaIndex, SAP, Oracle · SQL, Python, LangChain, pandas, pydantic, sklearn, PyTorch, LlamaIndex, SAP, Oracle
- job 5428: LinkedIn Sales Navigator, Demandbase, Sumble · Demandbase
- job 5750: Okta, Jamf, Jira · Google Workspace, Okta, Jamf, Slack, Jira
- job 6014: Figma, Cursor, Claude Code · Figma, Cursor
- job 6451: Java, Scala, Rust, Python, Apache Spark, Apache DataFusion, Apache Iceberg, Apache Comet, Velox, Apache Arrow, Apache Parquet, C++, C, Gradle, Cargo, GitHub · Java, Scala, Rust, Python, Apache Spark, Apache DataFusion, Apache Comet, Velox, Apache Iceberg, Apache Arrow, Apache Parquet, Gradle, Cargo
- job 6688: SQL, Amplitude, Google Analytics, Mixpanel · SQL, Amplitude, GA4, Mixpanel
- job 8726: Salesforce, LinkedIn Sales Navigator, Lemlist, Claude · Salesforce, Claude, Lemlist
- job 8802: none · LC-MS, PCR, Golden Gate, Gibson, MoClo
- job 8817: Google Analytics, Google Search Console · Google Analytics, Search Console
- job 9003: Salesforce, Make · Salesforce
- job 10358: Jira, Confluence, Appian, UiPath · Jira, Confluence
- job 11321: Python, PyTorch, TensorFlow, Git, Linux · Python, TensorFlow, PyTorch, Git
- job 11418: Python, Linux, OpenFOAM, LS-DYNA, COMSOL, Abaqus, Fluent, STAR-CCM+, PowerFlow, NekRS, TAU, CODA, JaxFluids · Python, OpenFOAM, LS-DYNA, COMSOL, Abaqus, Fluent, STAR-CCM+, PowerFlow, NekRS, JaxFluids

### Grad years (1)

- job 6014: not stated · 2027

### Visa (1)

- job 6560: no · not_stated
