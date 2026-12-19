# Prompt v2 on the dev set

`python3 evals/score.py --prompt v2 --split dev`: 50 labels (`evals/data/labels.jsonl`, guide version 2) against v2's stored answers. Comparison rules: `evals/compare.py`. The stack isn't filtered: items the guide leaves out count against the model. Failed reads, wrong on every field: job 6014.

Accuracy is the share of listings where the whole field matches the label. For the list fields, precision is the share of the model's items that are in the label, and recall the share of the label's items the model found. A failed read adds the label's items to recall's count and none to precision's.

| Field | Accuracy | Precision | Recall |
|---|---|---|---|
| Level | 96% (48/50) |  |  |
| Role family | 92% (46/50) |  |  |
| Cities | 90% (45/50) | 100% (63/63) | 90% (63/70) |
| Languages | 92% (46/50) | 95% (52/55) | 100% (52/52) |
| Stack | 60% (30/50) | 86% (108/125) | 74% (108/145) |
| Grad years | 96% (48/50) |  |  |
| Visa | 94% (47/50) |  |  |

Target (build plan): at least 90% on level and role family. Met. A dev set is for comparing prompts: the target counts on the test set.

## By listing language and by country

Accuracy per group, with listings right / listings in the group. The language is the one the listing is written in (the label's); the country is the listing's in the sample. A group under 20 listings is marked "too small": one listing moves its score by more than 5 points, so it can't be compared with the other groups or between prompts.

### By listing language

| Field | en (42) | de (5, too small) | fr (3, too small) |
|---|---|---|---|
| Level | 95% (40/42) | 100% (5/5) | 100% (3/3) |
| Role family | 93% (39/42) | 80% (4/5) | 100% (3/3) |
| Cities | 90% (38/42) | 100% (5/5) | 67% (2/3) |
| Languages | 90% (38/42) | 100% (5/5) | 100% (3/3) |
| Stack | 60% (25/42) | 60% (3/5) | 67% (2/3) |
| Grad years | 95% (40/42) | 100% (5/5) | 100% (3/3) |
| Visa | 93% (39/42) | 100% (5/5) | 100% (3/3) |

### By country

| Field | DE (10, too small) | ES (10, too small) | FR (10, too small) | GB (10, too small) | NL (10, too small) |
|---|---|---|---|---|---|
| Level | 100% (10/10) | 90% (9/10) | 100% (10/10) | 90% (9/10) | 100% (10/10) |
| Role family | 80% (8/10) | 100% (10/10) | 100% (10/10) | 80% (8/10) | 100% (10/10) |
| Cities | 90% (9/10) | 90% (9/10) | 80% (8/10) | 90% (9/10) | 100% (10/10) |
| Languages | 100% (10/10) | 80% (8/10) | 100% (10/10) | 80% (8/10) | 100% (10/10) |
| Stack | 70% (7/10) | 60% (6/10) | 50% (5/10) | 50% (5/10) | 70% (7/10) |
| Grad years | 100% (10/10) | 100% (10/10) | 100% (10/10) | 90% (9/10) | 90% (9/10) |
| Visa | 100% (10/10) | 90% (9/10) | 90% (9/10) | 90% (9/10) | 100% (10/10) |

## Misses

Label, then v2's answer.

### Level (2)

- job 5428: other · junior
- job 6014: graduate · failed read

### Role family (4)

- job 3957: ai · swe
- job 5750: other · swe
- job 6014: product · failed read
- job 8277: other · growth_gtm

### Cities (5)

- job 3957: Munich, London · Munich
- job 5689: Paris, Levallois-Perret · Levallois-Perret
- job 6014: London · failed read
- job 8268: Barcelona, Frankfurt, Ahmedabad, Shanghai, Taipei · Barcelona, Frankfurt am Main
- job 8836: Paris, Boulogne-Billancourt · Paris

### Languages (4)

- job 1394: none · en
- job 5428: en · en, es
- job 6014: none · failed read
- job 10562: none · en

### Stack (20)

- job 1658: Cloudflare · none
- job 3551: Python, SQL, PQL, Celonis, LangChain, pandas, Pydantic, scikit-learn, PyTorch, LlamaIndex, SAP, Oracle · SQL, Python, LangChain, pandas, pydantic, sklearn, PyTorch
- job 4375: none · Excel, Google Sheets
- job 5428: LinkedIn Sales Navigator, Demandbase, Sumble · LinkedIn Sales Navigator, Demandbase
- job 5750: Okta, Jamf, Jira · Google Workspace, Okta, Jamf, Slack, Jira
- job 5910: none · LinkedIn
- job 6014: Figma, Cursor, Claude Code · failed read
- job 6451: Java, Scala, Rust, Python, Apache Spark, Apache DataFusion, Apache Iceberg, Apache Comet, Velox, Apache Arrow, Apache Parquet, C++, C, Gradle, Cargo, GitHub · Java, Scala, Rust, Python, Apache Spark, Apache DataFusion, Apache Comet, Velox, Apache Iceberg, Apache Arrow, Apache Parquet, Gradle, Cargo
- job 6688: SQL, Amplitude, Google Analytics, Mixpanel · SQL
- job 7913: C#, .NET, React, TypeScript, PostgreSQL, Google Cloud, Docker, Kubernetes, Terraform, RabbitMQ, CircleCI · C#, .NET Core, React, TypeScript, PostgreSQL, Google Cloud Platform, Docker, Kubernetes, Terraform, RabbitMQ, CircleCI
- job 8213: HubSpot, Aircall, Claude · HubSpot, Aircall, Claude, Notion
- job 8277: none · Excel
- job 8707: Claude, Codex, Linux, ChatGPT · Linux
- job 8726: Salesforce, LinkedIn Sales Navigator, Lemlist, Claude · Salesforce, Claude, Google Sheets, Excel
- job 8802: none · PCR, LC-MS
- job 8817: Google Analytics, Google Search Console · none
- job 9003: Salesforce, Make · Excel, Google Sheets, Make, Salesforce
- job 9981: none · Google Slides, Notion
- job 11321: Python, PyTorch, TensorFlow, Git, Linux · Python, TensorFlow, PyTorch, Git
- job 11418: Python, Linux, OpenFOAM, LS-DYNA, COMSOL, Abaqus, Fluent, STAR-CCM+, PowerFlow, NekRS, TAU, CODA, JaxFluids · Python, Linux

### Grad years (2)

- job 2267: not stated · 2027
- job 6014: not stated · failed read

### Visa (3)

- job 4671: no · not_stated
- job 6014: not_stated · failed read
- job 6560: no · not_stated
