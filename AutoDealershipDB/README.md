# Automotive Dealership Management System

CSCI 485, Fall 2026 · Seyram Quashigah · 666575790 · F26N02

A MongoDB database for one car dealership, Harewood Auto Group: vehicles, customers, salespeople, sales and service history.

## Environment

- MongoDB Atlas (`AutoCluster`, MongoDB 8.0), database `autoDealershipDB`
- mongosh 2.x

## Collections

| Collection | Documents |
| --- | ---: |
| dealerships | 1 |
| vehicles | 292 |
| customers | 181 |
| salespeople | 5 |
| sales | 141 |
| serviceRecords | 1,118 |
| **Total** | **1,738** |

## Folder structure

```text
AutoDealershipDB/
├── README.md
├── database/
│   ├── indexes/
│   │   └── indexes.js
│   ├── sample_data/
│   │   ├── customers.json
│   │   ├── dealerships.json
│   │   ├── sales.json
│   │   ├── salespeople.json
│   │   ├── serviceRecords.json
│   │   └── vehicles.json
│   └── schemas/
│       └── validators.js
└── queries/
    ├── lib.js
    ├── aggregations/
    │   ├── P6_results_2026-12-01.md
    │   ├── pipeline_P6_top_salesperson.js
    │   └── pipelines_P1-P5.js
    ├── analysis/
    │   └── read_queries.js
    └── basic_CRUD/
        ├── crud_completion_Q19-Q29.js
        └── write_queries.js
```

## How to run

In mongosh, from this folder:

```javascript
use autoDealershipDB

// 1. Schema and indexes
load("database/schemas/validators.js"); applyValidators()
load("database/indexes/indexes.js")

// 2. Read queries and pipelines
load("queries/lib.js")
load("queries/analysis/read_queries.js")
load("queries/aggregations/pipelines_P1-P5.js")
load("queries/aggregations/pipeline_P6_top_salesperson.js")

// 3. Write queries (change data)
ALLOW_WRITES = true
load("queries/basic_CRUD/write_queries.js")
load("queries/basic_CRUD/crud_completion_Q19-Q29.js")
```

## Queries

| ID | Type | Description |
| --- | --- | --- |
| Q1–Q8, Q14, Q17, Q18 | Read | Inventory search, purchase and service history, customer lookup, sales by date |
| Q9–Q13, Q15, Q16 | Write | Prices, sales, customers, services, staff, new vehicles |
| Q19–Q29 | CRUD | Create, read, update and delete for every collection |
| P1–P6 | Aggregation | Monthly revenue, salesperson ranking, best sellers, price bands, service costs, top salesperson |

Text search: `db.serviceRecords.find({ $text: { $search: "brake" } })`

## AI assistance

Claude Code (Anthropic) was used to generate the synthetic sample data for the
Automotive Dealership Management System. The generated data was used to populate the six collections and support CRUD operations, aggregation pipelines and schema validation.
