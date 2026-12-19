# Prompt v3 on the dev2 set

`python3 evals/score.py --prompt v3 --split dev2`: 49 labels (`evals/data/labels.jsonl`, guide version 2) against v3's stored answers. Comparison rules: `evals/compare.py`. The stack isn't filtered: items the guide leaves out count against the model. No failed reads.

Accuracy is the share of listings where the whole field matches the label. For the list fields, precision is the share of the model's items that are in the label, and recall the share of the label's items the model found. A failed read adds the label's items to recall's count and none to precision's.

| Field | Accuracy | Precision | Recall |
|---|---|---|---|
| Level | 98% (48/49) |  |  |
| Role family | 94% (46/49) |  |  |
| Cities | 94% (46/49) | 94% (60/64) | 98% (60/61) |
| Languages | 92% (45/49) | 97% (59/61) | 97% (59/61) |
| Stack | 71% (35/49) | 95% (140/147) | 86% (140/163) |
| Grad years | 100% (49/49) |  |  |
| Visa | 98% (48/49) |  |  |

Target (build plan): at least 90% on level and role family. Met. A dev set is for comparing prompts: the target counts on the test set.

## By listing language and by country

Accuracy per group, with listings right / listings in the group. The language is the one the listing is written in (the label's); the country is the listing's in the sample. A group under 20 listings is marked "too small": one listing moves its score by more than 5 points, so it can't be compared with the other groups or between prompts.

### By listing language

| Field | en (36) | de (12, too small) | fr (1, too small) |
|---|---|---|---|
| Level | 100% (36/36) | 92% (11/12) | 100% (1/1) |
| Role family | 92% (33/36) | 100% (12/12) | 100% (1/1) |
| Cities | 94% (34/36) | 92% (11/12) | 100% (1/1) |
| Languages | 94% (34/36) | 83% (10/12) | 100% (1/1) |
| Stack | 69% (25/36) | 75% (9/12) | 100% (1/1) |
| Grad years | 100% (36/36) | 100% (12/12) | 100% (1/1) |
| Visa | 97% (35/36) | 100% (12/12) | 100% (1/1) |

### By country

| Field | DE (25) | FR (16, too small) | ES (4, too small) | GB (3, too small) | NL (1, too small) |
|---|---|---|---|---|---|
| Level | 96% (24/25) | 100% (16/16) | 100% (4/4) | 100% (3/3) | 100% (1/1) |
| Role family | 92% (23/25) | 94% (15/16) | 100% (4/4) | 100% (3/3) | 100% (1/1) |
| Cities | 96% (24/25) | 88% (14/16) | 100% (4/4) | 100% (3/3) | 100% (1/1) |
| Languages | 92% (23/25) | 94% (15/16) | 75% (3/4) | 100% (3/3) | 100% (1/1) |
| Stack | 76% (19/25) | 62% (10/16) | 75% (3/4) | 67% (2/3) | 100% (1/1) |
| Grad years | 100% (25/25) | 100% (16/16) | 100% (4/4) | 100% (3/3) | 100% (1/1) |
| Visa | 100% (25/25) | 100% (16/16) | 75% (3/4) | 100% (3/3) | 100% (1/1) |

## Misses

Label, then v3's answer.

### Level (1)

- job 8280: other · junior

### Role family (3)

- job 5921: growth_gtm · fde_solutions
- job 8759: other · ai
- job 9998: other · swe

### Cities (3)

- job 5640: Paris, Levallois-Perret · Paris, Levallois
- job 8457: Paris · Paris, Barcelona, Warsaw
- job 9040: none · Munich

### Languages (4)

- job 3600: es, fr · en, es, fr
- job 8280: none · de
- job 8457: en · none
- job 9039: de, en · de

### Stack (14)

- job 2394: Python, Java, C++ · Python, Java, C++, Databricks
- job 3547: Python, SQL, PQL, LangChain, pandas, pydantic, scikit-learn, PyTorch, LlamaIndex, SAP, Oracle, Celonis · SQL, Python, LangChain, pandas, pydantic, sklearn, PyTorch, LlamaIndex, SAP, Oracle
- job 5640: Rails, TypeScript, Java, Python, Kotlin, Swift, React Native, Claude Code · Ruby on Rails, TypeScript, Java, Python, Kotlin, Swift, React Native
- job 6259: Java, Python, Bash, JavaScript, Go, Foundry, Apollo · Java, Python, JavaScript, Go
- job 7873: Salesforce, Outreach, Zapier, n8n · Salesforce, Outreach, Zapier
- job 8457: SQL · none
- job 8696: Looker, HubSpot, Google Ads, Meta Ads, TikTok Ads, Zapier, n8n · Google Ads, Meta Ads, TikTok Ads, Looker, HubSpot, Claude, Zapier, n8n
- job 8759: Python, SQL, Git, Claude, Claude Code, Cursor, MCP, Linear, Salesforce, HubSpot · Python, SQL, Git, Notion, Salesforce, HubSpot
- job 8842: none · MacBook
- job 9378: ContentStack, Confluence, Miro · ContentStack
- job 9998: Python, Bash · Python
- job 11775: Python, SQL, dbt, Airflow, BigQuery, Google Cloud, Terraform, Cloud Run, Cloud Composer, Fivetran, Hightouch, Elementary, Git, Salesforce, NetSuite, Gong · Python, SQL, dbt, Airflow, Terraform, BigQuery, Cloud Run, Fivetran, Hightouch, Elementary, Salesforce, NetSuite, Gong, Slack, Git
- job 11777: Salesforce, Claude, Gemini · Salesforce
- job 11807: n8n, Metabase, SQL, Python, Zapier · Metabase, n8n, SQL, Python

### Grad years (0)

None.

### Visa (1)

- job 11703: no · not_stated
