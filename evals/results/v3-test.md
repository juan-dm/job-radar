# Prompt v3 on the test set

`python3 evals/score.py --prompt v3 --split test`: 124 labels (`evals/data/labels.jsonl`, guide version 2) against v3's stored answers. Comparison rules: `evals/compare.py`. The stack isn't filtered: items the guide leaves out count against the model. No failed reads.

Accuracy is the share of listings where the whole field matches the label. For the list fields, precision is the share of the model's items that are in the label, and recall the share of the label's items the model found. A failed read adds the label's items to recall's count and none to precision's.

| Field | Accuracy | Precision | Recall |
|---|---|---|---|
| Level | 95% (118/124) |  |  |
| Role family | 87% (108/124) |  |  |
| Cities | 98% (121/124) | 97% (155/159) | 100% (155/155) |
| Languages | 95% (118/124) | 97% (146/150) | 99% (146/148) |
| Stack | 81% (100/124) | 96% (268/279) | 83% (268/321) |
| Grad years | 99% (123/124) |  |  |
| Visa | 100% (124/124) |  |  |

Target (build plan): at least 90% on level and role family. Met on: Level.

## By listing language and by country

Accuracy per group, with listings right / listings in the group. The language is the one the listing is written in (the label's); the country is the listing's in the sample. A group under 20 listings is marked "too small": one listing moves its score by more than 5 points, so it can't be compared with the other groups or between prompts.

### By listing language

| Field | en (89) | de (21) | fr (14, too small) |
|---|---|---|---|
| Level | 97% (86/89) | 95% (20/21) | 86% (12/14) |
| Role family | 89% (79/89) | 76% (16/21) | 93% (13/14) |
| Cities | 99% (88/89) | 100% (21/21) | 86% (12/14) |
| Languages | 96% (85/89) | 95% (20/21) | 93% (13/14) |
| Stack | 78% (69/89) | 95% (20/21) | 79% (11/14) |
| Grad years | 99% (88/89) | 100% (21/21) | 100% (14/14) |
| Visa | 100% (89/89) | 100% (21/21) | 100% (14/14) |

### By country

| Field | DE (40) | FR (40) | GB (18, too small) | ES (15, too small) | NL (11, too small) |
|---|---|---|---|---|---|
| Level | 98% (39/40) | 92% (37/40) | 89% (16/18) | 100% (15/15) | 100% (11/11) |
| Role family | 80% (32/40) | 90% (36/40) | 94% (17/18) | 80% (12/15) | 100% (11/11) |
| Cities | 98% (39/40) | 95% (38/40) | 100% (18/18) | 100% (15/15) | 100% (11/11) |
| Languages | 98% (39/40) | 88% (35/40) | 100% (18/18) | 100% (15/15) | 100% (11/11) |
| Stack | 90% (36/40) | 70% (28/40) | 83% (15/18) | 80% (12/15) | 82% (9/11) |
| Grad years | 100% (40/40) | 100% (40/40) | 94% (17/18) | 100% (15/15) | 100% (11/11) |
| Visa | 100% (40/40) | 100% (40/40) | 100% (18/18) | 100% (15/15) | 100% (11/11) |

## Misses

Label, then v3's answer.

### Level (6)

- job 375: junior · other
- job 6053: junior · intern
- job 6502: junior · other
- job 6565: junior · other
- job 8271: junior · other
- job 8804: other · intern

### Role family (16)

- job 3595: other · fde_solutions
- job 3597: growth_gtm · fde_solutions
- job 3762: other · growth_gtm
- job 4269: data · other
- job 5629: growth_gtm · fde_solutions
- job 6453: swe · ai
- job 6557: data · growth_gtm
- job 7920: ai · other
- job 8271: other · growth_gtm
- job 8273: other · growth_gtm
- job 8814: growth_gtm · other
- job 8816: growth_gtm · other
- job 9640: other · growth_gtm
- job 10308: other · swe
- job 10327: other · swe
- job 11605: other · growth_gtm

### Cities (3)

- job 8674: Paris · Paris, Lille, Barcelona
- job 8691: Paris · Paris, Lille
- job 9211: Parsdorf · Parsdorf, Munich

### Languages (6)

- job 1069: none · en
- job 1395: none · en
- job 8458: en · none
- job 8691: en · none
- job 8804: none · en
- job 8839: none · de

### Stack (24)

- job 1624: none · Confluence, Notion
- job 1961: TypeScript, JavaScript, Go, Rust, C, C++, Python · TypeScript, JavaScript, Go, Rust, C, Python
- job 3548: Python, SQL, PQL, LangChain, pandas, pydantic, scikit-learn, PyTorch, LlamaIndex, SAP, Oracle · SQL, Python, LangChain, pandas, pydantic, sklearn, PyTorch, LlamaIndex, SAP, Oracle
- job 3555: Python, SQL, PQL, Celonis, PyTorch, LangChain, pandas, pydantic, scikit-learn, LlamaIndex, SAP, Oracle · SQL, Python, LangChain, pandas, pydantic, sklearn, PyTorch, SAP, Oracle
- job 3596: Python, SQL, Salesforce, Monday.com, n8n, Zapier, Make · Python, SQL, Salesforce, Monday.com
- job 3597: SQL, Celonis · SQL
- job 4824: C++, JavaScript, Python, Java, GitHub Copilot, ChatGPT, Claude · C++, JavaScript, Python, Java
- job 5639: Asana, Meta Business Suite, Hootsuite, Adobe Creative Suite, Figma, Canva, CapCut · Asana, Hootsuite, Figma, Canva
- job 5710: Workday, PeopleDoc, SIIT · Workday
- job 6553: Claude · none
- job 6557: SQL, Python, JavaScript, Salesforce, Segment, Braze · Salesforce, Segment, Braze, Meta, SQL, Python, JavaScript
- job 7889: Pigment, Anaplan, Adaptive Planning, Board, Power BI, Tableau, SQL · Power BI, Tableau, SQL
- job 7920: n8n, Zapier, Make, Workato, Power Automate, Python, SQL, JavaScript, Pigment, HiBob, Lever · n8n, Zapier, Make, Workato, Power Automate, SQL, Python, JavaScript, HiBob, Lever
- job 8411: n8n, Make, Zapier, SQL, Python · Excel, n8n, Make, Zapier, SQL, Python
- job 8720: HubSpot, Clay, PhantomBuster, LinkedIn Sales Navigator, lemlist, CapCut, Premiere Pro, DaVinci Resolve, After Effects, Figma, Canva, Python · HubSpot, Figma, Canva, After Effects, Premiere Pro, DaVinci Resolve
- job 8727: PlayPlay, lemlist, LinkedIn Sales Navigator, Claude · Lemlist, Claude
- job 8803: Python, PyTorch, SAM, DINO, CVAT, Benchling, Linux, Git, Docker, Codex, Claude Code · Python, PyTorch, SAM, DINO, CVAT, Linux, git, Docker, Benchling
- job 8931: none · Hilti, Würth
- job 9216: Python, Git, SQL, Jama, Polarion, Cameo, Capella, Enterprise Architect, DOORS, Flow · Python, Git, SQL, REST
- job 9290: Python, Siemens NX · Python, NX
- job 9314: Python, TypeScript, JavaScript, React, Vue.js, Git, Linux, Docker, Claude Code, Cursor · Python, TypeScript, JavaScript, React, Vue.js, Git, Linux, Docker
- job 9331: Siemens NX, Ansys CFX, Ansys Mechanical, Ansys Thermal · Siemens NX, Ansys CFX
- job 9881: Claude Code, Cursor, HubSpot, Google Analytics, Mixpanel, JavaScript, HTML, Claude, n8n, Webflow, Figma, Linear, GitHub, Asana · Claude, Cursor, HTML, JavaScript, GA4, Mixpanel, HubSpot, n8n, Webflow, Figma, Linear, GitHub, Asana, Claude Code
- job 11420: Python, Linux, OpenFOAM, SU2, FreeCAD, OpenCourant, SolidWorks, CATIA, Fluent, Abaqus, LS-DYNA, STAR-CCM+, Cadence, Synopsys, Siemens EDA · Python, Linux, OpenFOAM, SU2, FreeCAD, SolidWorks, CATIA, Fluent, Abaqus, LS-DYNA

### Grad years (1)

- job 6119: 2025-2026 · not stated

### Visa (0)

None.
