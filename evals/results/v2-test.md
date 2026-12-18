# Prompt v2 on the test set

`python3 evals/score.py --prompt v2 --split test`: 124 labels (`evals/data/labels.jsonl`, guide version 2) against v2's stored answers. Comparison rules: `evals/compare.py`. The stack isn't filtered: items the guide leaves out count against the model. No failed reads.

Accuracy is the share of listings where the whole field matches the label. For the list fields, precision is the share of the model's items that are in the label, and recall the share of the label's items the model found. A failed read adds the label's items to recall's count and none to precision's.

| Field | Accuracy | Precision | Recall |
|---|---|---|---|
| Level | 94% (117/124) |  |  |
| Role family | 89% (110/124) |  |  |
| Cities | 96% (119/124) | 99% (151/153) | 97% (151/155) |
| Languages | 91% (113/124) | 94% (145/154) | 98% (145/148) |
| Stack | 69% (86/124) | 86% (252/294) | 79% (252/321) |
| Grad years | 98% (122/124) |  |  |
| Visa | 99% (123/124) |  |  |

Target (build plan): at least 90% on level and role family. Met on: Level.

## By listing language and by country

Accuracy per group, with listings right / listings in the group. The language is the one the listing is written in (the label's); the country is the listing's in the sample. A group under 20 listings is marked "too small": one listing moves its score by more than 5 points, so it can't be compared with the other groups or between prompts.

### By listing language

| Field | en (89) | de (21) | fr (14, too small) |
|---|---|---|---|
| Level | 96% (85/89) | 95% (20/21) | 86% (12/14) |
| Role family | 92% (82/89) | 67% (14/21) | 100% (14/14) |
| Cities | 99% (88/89) | 95% (20/21) | 79% (11/14) |
| Languages | 92% (82/89) | 95% (20/21) | 79% (11/14) |
| Stack | 69% (61/89) | 76% (16/21) | 64% (9/14) |
| Grad years | 98% (87/89) | 100% (21/21) | 100% (14/14) |
| Visa | 99% (88/89) | 100% (21/21) | 100% (14/14) |

### By country

| Field | DE (40) | FR (40) | GB (18, too small) | ES (15, too small) | NL (11, too small) |
|---|---|---|---|---|---|
| Level | 98% (39/40) | 90% (36/40) | 94% (17/18) | 93% (14/15) | 100% (11/11) |
| Role family | 80% (32/40) | 92% (37/40) | 100% (18/18) | 80% (12/15) | 100% (11/11) |
| Cities | 95% (38/40) | 92% (37/40) | 100% (18/18) | 100% (15/15) | 100% (11/11) |
| Languages | 95% (38/40) | 82% (33/40) | 89% (16/18) | 100% (15/15) | 100% (11/11) |
| Stack | 70% (28/40) | 60% (24/40) | 89% (16/18) | 80% (12/15) | 55% (6/11) |
| Grad years | 100% (40/40) | 98% (39/40) | 94% (17/18) | 100% (15/15) | 100% (11/11) |
| Visa | 100% (40/40) | 100% (40/40) | 94% (17/18) | 100% (15/15) | 100% (11/11) |

## Misses

Label, then v2's answer.

### Level (7)

- job 375: junior · other
- job 3595: graduate · intern
- job 5710: junior · other
- job 6565: junior · other
- job 8458: other · junior
- job 8804: other · intern
- job 9640: junior · other

### Role family (14)

- job 3595: other · growth_gtm
- job 3597: growth_gtm · fde_solutions
- job 3762: other · growth_gtm
- job 6557: data · growth_gtm
- job 8271: other · growth_gtm
- job 8273: other · growth_gtm
- job 8804: other · growth_gtm
- job 8814: growth_gtm · other
- job 8816: growth_gtm · other
- job 9027: other · growth_gtm
- job 9480: other · growth_gtm
- job 9622: other · growth_gtm
- job 9640: other · growth_gtm
- job 11605: other · growth_gtm

### Cities (5)

- job 5639: Paris, Levallois-Perret · Levallois-Perret
- job 5643: Paris, Levallois-Perret · Levallois-Perret
- job 8674: Paris · Paris, Lille
- job 9027: Munich · none
- job 9211: Parsdorf · Munich

### Languages (11)

- job 1069: none · en
- job 1395: none · en
- job 5669: none · fr
- job 6053: none · en
- job 6119: none · en
- job 6565: none · fr
- job 8458: en · none
- job 8691: en · fr
- job 8804: none · en
- job 8839: none · de
- job 10149: de, en · de

### Stack (38)

- job 3548: Python, SQL, PQL, LangChain, pandas, pydantic, scikit-learn, PyTorch, LlamaIndex, SAP, Oracle · Python, SQL, LangChain, pandas, pydantic, sklearn, PyTorch
- job 3555: Python, SQL, PQL, Celonis, PyTorch, LangChain, pandas, pydantic, scikit-learn, LlamaIndex, SAP, Oracle · SQL, Python, LangChain, pandas, PyTorch
- job 3596: Python, SQL, Salesforce, Monday.com, n8n, Zapier, Make · Python, SQL, Salesforce, Slack, Google Workspace, Monday.com
- job 3597: SQL, Celonis · SQL
- job 4269: SQL · Excel, SQL
- job 4824: C++, JavaScript, Python, Java, GitHub Copilot, ChatGPT, Claude · C++, JavaScript, Python, Java
- job 5639: Asana, Meta Business Suite, Hootsuite, Adobe Creative Suite, Figma, Canva, CapCut · Asana, Hootsuite, Figma, Canva, Capcut
- job 5710: Workday, PeopleDoc, SIIT · Workday
- job 5746: none · Excel
- job 6553: Claude · none
- job 6557: SQL, Python, JavaScript, Salesforce, Segment, Braze · Salesforce, Segment, Braze, Meta, SQL, Python, JavaScript
- job 7889: Pigment, Anaplan, Adaptive Planning, Board, Power BI, Tableau, SQL · Excel, Google Sheets, SQL, Power BI, Tableau
- job 7920: n8n, Zapier, Make, Workato, Power Automate, Python, SQL, JavaScript, Pigment, HiBob, Lever · n8n, Zapier, Make, Workato, Power Automate, SQL, Python, JavaScript
- job 8411: n8n, Make, Zapier, SQL, Python · Excel, Google Sheets, n8n, Make, Zapier, SQL, Python
- job 8414: HubSpot, RevenueHero, Fathom · HubSpot, RevenueHero, Fathom, Slack, Notion
- job 8416: HubSpot, RevenueHero, Fathom · HubSpot, RevenueHero, Fathom, Slack, Notion
- job 8417: HubSpot, RevenueHero, Fathom · HubSpot, RevenueHero, Fathom, Slack, Notion
- job 8674: TypeScript, Node.js, Ruby on Rails, Vue.js, React, React Native, PostgreSQL, DynamoDB, AWS, SQL, Jest, RSpec · Node.js, TypeScript, Ruby on Rails, Vue.js, React, React Native, PostgreSQL, DynamoDB, AWS, Jest, RSpec
- job 8720: HubSpot, Clay, PhantomBuster, LinkedIn Sales Navigator, lemlist, CapCut, Premiere Pro, DaVinci Resolve, After Effects, Figma, Canva, Python · CapCut, Premiere Pro, DaVinci Resolve, Clay, PhantomBuster, Sales Navigator, lemlist, HubSpot, After Effects, Figma, Canva, Python
- job 8727: PlayPlay, lemlist, LinkedIn Sales Navigator, Claude · Lemlist, Claude
- job 8778: SQL · SQL, Meta, TikTok, Google, Apple Search Ads
- job 8803: Python, PyTorch, SAM, DINO, CVAT, Benchling, Linux, Git, Docker, Codex, Claude Code · Python, PyTorch, Linux, Git, Docker
- job 8839: CapCut, Canva · CapCut, Canlar, MacBook
- job 8931: none · Hilti, Würth
- job 9052: Zendesk, CloudTalk, Claude, Make, HubSpot · Zendesk, CloudTalk, Claude, Make, Excel, HubSpot
- job 9211: Confluence, Jira, Canva, Figma · MS Office, Confluence, Jira, Canva, Figma
- job 9216: Python, Git, SQL, Jama, Polarion, Cameo, Capella, Enterprise Architect, DOORS, Flow · Python, Git, SQL, REST
- job 9290: Python, Siemens NX · Python, Excel, NX
- job 9314: Python, TypeScript, JavaScript, React, Vue.js, Git, Linux, Docker, Claude Code, Cursor · Python, TypeScript, JavaScript, React, Vue.js, Git, Linux, Docker
- job 9331: Siemens NX, Ansys CFX, Ansys Mechanical, Ansys Thermal · Siemens NX, Ansys CFX, Mechanical, Thermal
- job 9480: Salesforce, SAP, SQL, Claude, ChatGPT, Copilot · Excel, Google Sheets, SQL, Salesforce, SAP, Claude, ChatGPT, Copilot
- job 9836: Salesforce, Salesloft, Outreach, LinkedIn Sales Navigator · Salesforce, Salesloft, Outreach, LinkedIn
- job 9881: Claude Code, Cursor, HubSpot, Google Analytics, Mixpanel, JavaScript, HTML, Claude, n8n, Webflow, Figma, Linear, GitHub, Asana · Claude, Cursor, HTML, JavaScript, GA4, Mixpanel, HubSpot, n8n, Webflow, Figma, Linear, GitHub, Asana, Claude Code
- job 9931: Microsoft Dynamics 365 Business Central · Excel, PowerPoint, Microsoft Dynamics 365 Business Central
- job 10010: HubSpot · Excel, Google Sheets, HubSpot
- job 10456: none · Excel
- job 11214: Ashby · Ashby, LinkedIn
- job 11420: Python, Linux, OpenFOAM, SU2, FreeCAD, OpenCourant, SolidWorks, CATIA, Fluent, Abaqus, LS-DYNA, STAR-CCM+, Cadence, Synopsys, Siemens EDA · Python, Linux

### Grad years (2)

- job 1395: not stated · 2027
- job 1961: not stated · 2027

### Visa (1)

- job 6117: no · not_stated
