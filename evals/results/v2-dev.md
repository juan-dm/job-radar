# Prompt v2 on the dev set

`python3 evals/score.py --prompt v2 --split dev`: 50 labels (`evals/data/labels.jsonl`, guide version 2) against v2's stored answers. Comparison rules: `evals/compare.py`. The stack isn't filtered: items the guide leaves out count against the model. Failed reads, wrong on every field: job 6014.

Accuracy is the share of listings where the whole field matches the label. For the list fields, precision is the share of the model's items that are in the label, and recall the share of the label's items the model found. A failed read adds the label's items to recall's count and none to precision's.

| Field | Accuracy | Precision | Recall | en (42) | de (5) | fr (3) |
|---|---|---|---|---|---|---|
| Level | 96% (48/50) |  |  | 95% | 100% | 100% |
| Role family | 92% (46/50) |  |  | 93% | 80% | 100% |
| Cities | 90% (45/50) | 100% (63/63) | 90% (63/70) | 90% | 100% | 67% |
| Languages | 92% (46/50) | 95% (52/55) | 100% (52/52) | 90% | 100% | 100% |
| Stack | 60% (30/50) | 86% (108/125) | 74% (108/145) | 60% | 60% | 67% |
| Grad years | 96% (48/50) |  |  | 95% | 100% | 100% |
| Visa | 94% (47/50) |  |  | 93% | 100% | 100% |

Target (build plan): at least 90% on level and role family. Met.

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
